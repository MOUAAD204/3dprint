const productPageLabels = {
  ar: {back:'رجوع للمنتجات', details:'وصف المنتج', order:'اطلب عبر واتساب', media:'صور وفيديوهات', noDescription:'تواصل معنا عبر واتساب لمعرفة تفاصيل المنتج.', ask:'السلام عليكم، بغيت نعرف تفاصيل هاد المنتج:', want:'السلام عليكم، بغيت نطلب هاد المنتج:', missing:'هاد المنتج ما بقاش متاح.'},
  fr: {back:'Retour aux produits', details:'Description du produit', order:'Commander sur WhatsApp', media:'Photos et vidéos', noDescription:'Contactez-nous sur WhatsApp pour connaître les détails.', ask:'Bonjour, je voudrais en savoir plus sur ce produit :', want:'Bonjour, je souhaite commander ce produit :', missing:'Ce produit est introuvable.'},
  en: {back:'Back to products', details:'Product description', order:'Order on WhatsApp', media:'Photos and videos', noDescription:'Contact us on WhatsApp for product details.', ask:'Hello, I would like more details about this product:', want:'Hello, I would like to order this product:', missing:'This product could not be found.'}
};

function escapeProductHtml(value) {
  const entities = {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'};
  return String(value).replace(/[&<>"']/g, char => entities[char]);
}

function productPath(code, id) {
  return (code === 'ar' ? '' : '/'+code)+'/product/'+encodeURIComponent(id);
}

function renderProductPage(product, code, method) {
  const e = escapeProductHtml;
  const language = productPageLanguages[code];
  const labels = productPageLabels[code];
  const dictionary = productPageDictionaries[code];
  const t = value => Object.hasOwn(dictionary, value) ? dictionary[value] : value;
  const home = language.path;
  const printer = product && ['fdm', 'resin'].includes(product.category);
  const back = home+(printer ? '#printers' : '#products');
  const display = field => product.translations?.[code]?.[field] || t(product[field]);
  const name = product ? display('name') : labels.missing;
  const description = product ? display('description') || labels.noDescription : labels.missing;
  const title = e(name+' | Print3D');
  const localeNames = {ar:'العربية', fr:'Français', en:'English'};
  const switcher = Object.entries(productPageLanguages).map(([key, item]) =>
    '<a href="'+(product ? productPath(key, product.id) : item.path)+'" lang="'+key+'" hreflang="'+key+'"'+(key === code ? ' aria-current="page"' : '')+'>'+localeNames[key]+'</a>'
  ).join('');
  const canonical = product ? productPageOrigin+productPath(code, product.id) : '';
  const alternatives = product ? Object.keys(productPageLanguages).map(key =>
    '<link rel="alternate" hreflang="'+key+'" href="'+productPageOrigin+productPath(key, product.id)+'">'
  ).join('') : '';
  const price = product?.price != null
    ? new Intl.NumberFormat(language.locale, {maximumFractionDigits:2, numberingSystem:'latn'}).format(product.price)+' '+t('درهم')
    : t('الثمن عند الاستفسار');
  const message = product ? [product.price == null ? labels.ask : labels.want, name, product.price == null ? '' : price, canonical].filter(Boolean).join('\n') : '';
  const whatsapp = 'https://wa.me/212609628369?text='+encodeURIComponent(message);
  const pictures = (product?.images ?? []).map((source, i) =>
    '<a class="detail-photo" href="'+e(source)+'" target="_blank" rel="noopener"><img src="'+e(source)+'" alt="'+e(name+' · '+t('صورة')+' '+(i+1))+'"'+(i ? ' loading="lazy"' : '')+'></a>'
  );
  const videos = (product?.videos ?? []).map(source =>
    '<video controls playsinline preload="none" src="'+e(source)+'" aria-label="'+e(t('فيديو')+' '+name)+'"></video>'
  );
  const hasGallery = pictures.length || videos.length;
  const specLabels = {
    ar:{sku:'المرجع',mat:'المادة',dims:'الأبعاد',compat:'التوافق'},
    fr:{sku:'Référence',mat:'Matériau',dims:'Dimensions',compat:'Compatibilité'},
    en:{sku:'Reference',mat:'Material',dims:'Dimensions',compat:'Compatibility'}
  }[code];
  const specs = product?.specs ? '<dl class="detail-specs">'+Object.entries(specLabels)
    .filter(([key]) => product.specs[key])
    .map(([key,label]) => '<div><dt>'+e(label)+'</dt><dd><bdi>'+e(product.specs[key])+'</bdi></dd></div>').join('')+'</dl>' : '';

  const body = product ? `
    <article class="product-detail${hasGallery ? ' has-gallery' : ''}">
      <div class="detail-info">
        <h1><bdi>${e(name)}</bdi></h1>
        <p class="price">${e(price)}</p>
        ${printer ? '<p class="detail-availability">'+e(t('التوفّر حسب الطلب'))+'</p>' : ''}
        <h2>${e(labels.details)}</h2>
        <p class="detail-description">${e(description)}</p>
        ${specs}
        ${product.images?.some(source => source.startsWith('/p3d-')) ? '<p class="detail-illustration">'+e(t('معاينة توضيحية'))+'</p>' : ''}
        <a class="button primary" href="${e(whatsapp)}" target="_blank" rel="noopener">${e(product.price == null ? t('سول على الثمن والتوفّر') : labels.order)}</a>
      </div>
      ${hasGallery ? '<section class="detail-gallery" aria-label="'+e(labels.media)+'">'+([...pictures,...videos].join(''))+'</section>' : ''}
    </article>` : '<h1 class="missing-product">'+e(labels.missing)+'</h1>';
  const html = `<!doctype html>
<html lang="${code}" dir="${language.dir}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${e(description)}">
${canonical ? '<link rel="canonical" href="'+canonical+'">'+alternatives : '<meta name="robots" content="noindex">'}
<link rel="icon" href="/logo.svg"><link rel="stylesheet" href="/style.css?v=5">
</head>
<body>
<header><div class="wrap nav">
<a class="brand" href="${home}"><img src="/logo.svg" alt=""><span dir="ltr">Print<span>3D</span></span></a>
<div class="language-switcher" role="group" aria-label="${e(language.label)}">${switcher}</div>
</div></header>
<main class="wrap detail-main">
<a class="detail-back" href="${back}">${e(labels.back)}</a>
${body}
</main>
</body></html>`;
  return new Response(method === 'HEAD' ? null : html, {
    status: product ? 200 : 404,
    headers: {'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-cache', 'X-Content-Type-Options':'nosniff'}
  });
}
