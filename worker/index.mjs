import {initialProducts, printerProducts} from './products.mjs';
import {assets} from './assets.mjs';

const catalogKey = 'catalog.json';
const categories = new Set(['desk', 'gifts', 'parts', 'auto', 'fdm', 'resin', ...importedCategories.map(category => category.slug)]);
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const videoTypes = new Set(['video/mp4', 'video/webm']);
const maxBody = 26 * 1024 * 1024;
const json = (body, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
const error = (message, status = 400) => json({error: message}, status);

function owner(request, env) {
  const email = request.headers.get('oai-authenticated-user-email');
  return Boolean(request.headers.get('oai-authenticated-user-id') && email && env.CATALOG_OWNER_EMAIL &&
    email.toLowerCase() === env.CATALOG_OWNER_EMAIL.trim().toLowerCase());
}

async function readCatalog(bucket) {
  const object = bucket ? await bucket.get(catalogKey) : null;
  const saved = object ? await object.json() : initialProducts.map(product => ({
    ...product, images: ['/'+product.id+'.webp'], videos: []
  }));
  const previous = Array.isArray(saved) ? saved : saved.products;
  const revision = object?.etag ?? null;
  const ids = new Set(previous.map(product => product.id));
  const currentProducts = Array.isArray(saved)
    ? [...previous, ...printerProducts.filter(product => !ids.has(product.id))]
    : previous;
  const products = saved.importedCatalogAdded ? currentProducts : [...currentProducts, ...importedProducts.filter(product => !ids.has(product.id))];
  if (saved.printerPhotosAdded && saved.printerPricesAdded) return {products, revision};
  const defaults = new Map(printerProducts.map(product => [product.id, product]));
  return {
    products: products.map(product => {
      const original = defaults.get(product.id);
      if (original?.name !== product.name) return product;
      return {
        ...product,
        images: !saved.printerPhotosAdded && !product.images.length ? original.images : product.images,
        price: !saved.printerPricesAdded ? original.price : product.price
      };
    }),
    revision
  };
}

async function writeCatalog(bucket, products, revision) {
  return bucket.put(catalogKey, JSON.stringify({products, printerPhotosAdded: true, printerPricesAdded: true, importedCatalogAdded: true}), {
    onlyIf: revision ? {etagMatches: revision} : {etagDoesNotMatch: '*'},
    httpMetadata: {contentType: 'application/json'}
  });
}

async function deleteRemovedMedia(bucket, previous, kept = []) {
  const keys = [...previous.images, ...previous.videos]
    .filter(path => path.startsWith('/media/') && !kept.includes(path))
    .map(path => path.slice(1));
  if (keys.length) await bucket.delete(keys).catch(() => {});
}

function listKept(form, field, previous) {
  const values = JSON.parse(String(form.get(field) ?? '[]'));
  if (!Array.isArray(values) || values.some(value => !previous.includes(value))) throw new Error('ملفات غير صالحة.');
  return [...new Set(values)];
}

async function editCatalog(request, bucket, id) {
  const current = await readCatalog(bucket);
  const previous = current.products.find(product => product.id === id);
  if (id && !previous) return error('هاد المنتج تحذف أو ما بقاش موجود.', 404);
  const revision = request.headers.get('X-Catalog-Revision');
  if (revision !== (current.revision ?? 'initial')) return error('الكتالوج تبدّل. حدّث الصفحة قبل الحفظ.', 409);
  if (request.method === 'DELETE') {
    if (!previous) return error('المنتج غير موجود.', 404);
    const saved = await writeCatalog(bucket, current.products.filter(product => product !== previous), current.revision);
    if (!saved) return error('الكتالوج تبدّل. حدّث الصفحة.', 409);
    await deleteRemovedMedia(bucket, previous);
    return json({ok: true});
  }
  if (Number(request.headers.get('content-length')) > maxBody) return error('حجم الملفات كبير. الحد للطلب الواحد 25 ميغابايت.', 413);

  let form;
  let images;
  let videos;
  try {
    form = await request.formData();
    images = listKept(form, 'keepImages', previous?.images ?? []);
    videos = listKept(form, 'keepVideos', previous?.videos ?? []);
  } catch {
    return error('تعذّر قراءة بيانات المنتج.');
  }
  const name = String(form.get('name') ?? '').trim();
  const description = String(form.get('description') ?? '').trim();
  const category = String(form.get('category'));
  const specs = {...previous?.specs};
  for (const field of ['sku','mat','dims','compat']) {
    if (!form.has('spec-'+field)) continue;
    const value = String(form.get('spec-'+field)).trim();
    if (value.length > 100) return error('راجع طول مواصفات المنتج.');
    if (value) specs[field] = value;
    else delete specs[field];
  }
  const translations = {};
  for (const [code, suffix] of [['fr','Fr'], ['en','En']]) {
    const localizedName = String(form.get('name'+suffix) ?? '').trim();
    const localizedDescription = String(form.get('description'+suffix) ?? '').trim();
    if (localizedName.length > 80 || localizedDescription.length > 500) {
      return error('راجع طول اسم المنتج والوصف المترجم.');
    }
    if (localizedName || localizedDescription) translations[code] = {name: localizedName, description: localizedDescription};
  }
  const rawPrice = String(form.get('price') ?? '').trim().replace(',', '.');
  if (!name || name.length > 80 || description.length > 500 || !categories.has(category)) {
    return error('راجع اسم المنتج والوصف والفئة.');
  }
  if (rawPrice && (!/^\d{1,7}(\.\d{1,2})?$/.test(rawPrice) || Number(rawPrice) <= 0)) {
    return error('دخل ثمن صالح بالدرهم أو خليه فارغ لعرض السعر حسب الطلب.');
  }

  const uploads = [
    ...form.getAll('images').filter(file => file instanceof File && file.size).map(file => ({file, list: images, types: imageTypes, limit: 5})),
    ...form.getAll('videos').filter(file => file instanceof File && file.size).map(file => ({file, list: videos, types: videoTypes, limit: 20}))
  ];
  if (images.length + uploads.filter(upload => upload.list === images).length > 6 ||
      videos.length + uploads.filter(upload => upload.list === videos).length > 3) {
    return error('الحد لكل منتج 6 صور و3 فيديوهات.');
  }
  if (uploads.some(({file, types, limit}) => !types.has(file.type) || file.size > limit * 1024 * 1024) ||
      uploads.reduce((sum, {file}) => sum + file.size, 0) > 25 * 1024 * 1024) {
    return error('راجع نوع وحجم الملفات. الحد 5 ميغابايت للصورة و20 للفيديو و25 للمجموع.');
  }

  const written = [];
  let committed = false;
  try {
    for (const {file, list} of uploads) {
      const key = 'media/'+crypto.randomUUID();
      await bucket.put(key, await file.arrayBuffer(), {httpMetadata: {contentType: file.type}});
      written.push(key);
      list.push('/'+key);
    }
    const product = {id: id || crypto.randomUUID(), name, description, category, price: rawPrice ? Number(rawPrice) : null, images, videos, translations, ...(Object.keys(specs).length ? {specs} : {})};
    const products = id ? current.products.map(item => item.id === id ? product : item) : [...current.products, product];
    const saved = await writeCatalog(bucket, products, current.revision);
    if (!saved) return error('الكتالوج تبدّل. حدّث الصفحة قبل الحفظ.', 409);
    committed = true;
    if (previous) await deleteRemovedMedia(bucket, previous, [...images, ...videos]);
    return json({ok: true, id: product.id});
  } finally {
    if (!committed && written.length) await bucket.delete(written).catch(() => {});
  }
}

function byteRange(header, size) {
  let offset = 0;
  let end = size - 1;
  if (header) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(header);
    if (!match || (!match[1] && !match[2])) return null;
    if (match[1]) {
      offset = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else {
      offset = Math.max(0, size - Number(match[2]));
    }
  }
  return offset <= end ? {offset, end} : null;
}

function invalidRange(size) {
  return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */'+size}});
}

function serveVideo(request, encoded) {
  const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
  const header = request.headers.get('Range');
  const range = byteRange(header, bytes.length);
  if (!range) return invalidRange(bytes.length);
  const {offset, end} = range;
  const headers = new Headers({
    'Content-Type': 'video/mp4',
    'Content-Length': String(end - offset + 1),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff'
  });
  if (header) headers.set('Content-Range', 'bytes '+offset+'-'+end+'/'+bytes.length);
  return new Response(request.method === 'HEAD' ? null : bytes.subarray(offset, end + 1), {
    status: header ? 206 : 200, headers
  });
}

async function readMedia(request, bucket, key) {
  if (!bucket) return new Response('Not found', {status: 404});
  const metadata = await bucket.head(key);
  if (!metadata) return new Response('Not found', {status: 404});
  const header = request.headers.get('Range');
  const range = byteRange(header, metadata.size);
  if (!range) return invalidRange(metadata.size);
  const {offset, end} = range;
  const headers = new Headers({
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    'Content-Length': String(end - offset + 1)
  });
  metadata.writeHttpMetadata(headers);
  if (header) headers.set('Content-Range', 'bytes '+offset+'-'+end+'/'+metadata.size);
  const object = request.method === 'HEAD' ? null : await bucket.get(key, header ? {range: {offset, length: end - offset + 1}} : undefined);
  if (!object && request.method !== 'HEAD') return new Response('Not found', {status: 404});
  return new Response(object?.body, {status: header ? 206 : 200, headers});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const readable = request.method === 'GET' || request.method === 'HEAD';
    const canManage = Boolean(env.BUCKET) && owner(request, env);
    try {
      const detail = /^\/(?:([a-z]{2})\/)?product\/([a-z0-9-]+)\/?$/.exec(path);
      if (readable && detail && (!detail[1] || ['fr', 'en'].includes(detail[1]))) {
        const {products} = await readCatalog(env.BUCKET);
        return renderProductPage(products.find(product => product.id === detail[2]), detail[1] ?? 'ar', request.method);
      }
      if (path === '/api/catalog' && request.method === 'GET') {
        const catalog = await readCatalog(env.BUCKET);
        return json({...catalog, canManage});
      }
      if (path.startsWith('/api/admin/')) {
        if (!canManage || request.headers.get('Origin') !== url.origin) return error('الدخول للإدارة خاص بصاحب المتجر.', 403);
        const match = /^\/api\/admin\/products(?:\/([a-z0-9-]+))?$/.exec(path);
        if (match && ['POST','DELETE'].includes(request.method)) {
          return await editCatalog(request, env.BUCKET, match[1]);
        }
      }
      if (readable && /^\/media\/[a-f0-9-]{36}$/.test(path)) return await readMedia(request, env.BUCKET, path.slice(1));
      if (path === '/admin' && !canManage) return new Response('الدخول للإدارة خاص بصاحب المتجر.', {status: 403, headers: {'Content-Type':'text/plain; charset=utf-8'}});
      const asset = Object.hasOwn(assets, path) ? assets[path] : null;
      if (readable && asset) {
        if (asset[0] === 'video/mp4') return serveVideo(request, asset[1]);
        return new Response(request.method === 'HEAD' ? null : Uint8Array.from(atob(asset[1]), char => char.charCodeAt(0)), {
          headers: {'Content-Type': asset[0], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff'}
        });
      }
      return new Response('Not found', {status: 404});
    } catch {
      return error('تعذّر تنفيذ العملية. حاول مرة أخرى.', 500);
    }
  }
};
