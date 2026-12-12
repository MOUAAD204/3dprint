const t = text => Object.hasOwn(storefrontLanguage.dictionary, text) ? storefrontLanguage.dictionary[text] : text;
const productText = (product, field) => product.translations?.[storefrontLanguage.code]?.[field] || t(product[field]);
let products = [];
const categories = {all:'جميع المنتجات',desk:'المنزل والمكتب',gifts:'الهدايا والميداليات',parts:'قطع الغيار',auto:'إكسسوارات السيارات',printers:'جميع الطابعات',fdm:'طابعات الخيوط (FDM)',resin:'طابعات الراتنج (MSLA)',...storefrontLanguage.importedCategories};
const paths = {
  cart:'<path d="M2 3h3l2.5 12h11L22 7H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
  chat:'<path d="M21 11.5a9 9 0 0 1-13 8L3 21l1.4-4.8A9 9 0 1 1 21 11.5Z"/><path d="M8 8c0 4 3 7 7 7l1-2-2-1-1 1a6 6 0 0 1-2-2l1-1-1-2-2-1Z"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  ruler:'<path d="M3 15 15 3l6 6L9 21ZM8 10l2 2m2-6 2 2m-9 5 2 2"/>',
  box:'<path d="M3 7l9-4 9 4v10l-9 4-9-4Zm0 0 9 4 9-4m-9 4v10M7 5l10 4"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
const get = id => document.getElementById(id);
const money = price => new Intl.NumberFormat(storefrontLanguage.locale, {maximumFractionDigits:2, numberingSystem:'latn'}).format(price)+' '+t('درهم');
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const waLink = message => 'https://wa.me/212609628369?text='+encodeURIComponent(message);
const cart = get('cart');
const items = get('cart-items');
const orderForm = get('order-form');
const storageKey = 'print3dma-cart-v1';
const quantities = {};
const favoritesKey = 'print3dma-favorites-v1';
let favorites = new Set();
try {
  const saved = JSON.parse(localStorage.getItem(favoritesKey));
  if (Array.isArray(saved)) favorites = new Set(saved.filter(id => typeof id === 'string'));
} catch {}
const printerTypes = new Set(['fdm', 'resin']);
let category = location.hash === '#printers' ? 'printers' : 'all';
let toastTimer;
let page = 1;
const pageSize = 24;


document.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });
get('filters').innerHTML = Object.entries(categories).map(([id,name]) =>
  '<button type="button" data-filter="'+id+'" aria-pressed="'+(id === category)+'">'+t(name)+'</button>'
).join('');

function renderProducts() {
  const query = get('search').value.trim().toLowerCase();
  const filtered = products.filter(product =>
    (category === 'all' || product.category === category || (category === 'printers' && printerTypes.has(product.category))) &&
    ([product.name, product.description, productText(product, 'name'), productText(product, 'description'), t(categories[product.category]), product.specs?.sku, product.specs?.compat].join(' ')).toLowerCase().includes(query)
  ).filter(product => (!get('material-filter').value || product.specs?.mat === get('material-filter').value) && (!get('favorites-filter').checked || favorites.has(product.id)));
  const sort = get('price-sort').value;
  if (sort) filtered.sort((a,b) => {
    if (a.price == null) return b.price == null ? 0 : 1;
    if (b.price == null) return -1;
    return sort === 'low' ? a.price-b.price : b.price-a.price;
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length/pageSize));
  page = Math.min(page, pageCount);
  get('catalog-pager').hidden = pageCount === 1;
  get('catalog-prev').disabled = page <= 1;
  get('catalog-next').disabled = page >= pageCount;
  get('catalog-page').textContent = page+' / '+pageCount;
  get('grid').innerHTML = filtered.slice((page-1)*pageSize,page*pageSize).map(product => {
    const name = escapeHtml(productText(product, 'name'));
    const printer = printerTypes.has(product.category);
    const availability = printer ? '<p class="printer-availability">' + t('التوفّر حسب الطلب') + '</p>' : '';
    const action = product.price !== null
      ? '<button class="button primary" type="button" data-add="'+product.id+'">'+icon('cart')+' '+t('أضف للسلة')+'</button>'
      : '<a class="button primary" href="'+escapeHtml(waLink(t('السلام عليكم، بغيت نعرف الثمن والتوفر ديال')+' '+productText(product, 'name')))+'" target="_blank" rel="noopener">'+icon('chat')+' '+t('سول على الثمن والتوفّر')+'</a>';
    const languagePrefix = storefrontLanguage.code === 'ar' ? '' : '/'+storefrontLanguage.code;
    const detailUrl = languagePrefix+'/product/'+encodeURIComponent(product.id);
    const preview = product.images?.[0]
      ? '<img src="'+escapeHtml(product.images[0])+'" alt="'+name+'" loading="lazy">'
      : (printer ? '<div class="printer-preview" aria-hidden="true">'+icon('layers')+'<span>'+(product.category === 'fdm' ? 'FDM' : 'MSLA')+'</span></div>' : '');
    const illustration = product.images?.[0]?.startsWith('/p3d-')
      ? '<span class="card-illustration">'+t('معاينة توضيحية')+'</span>' : '';
    return '<article class="card'+(printer ? ' printer-card' : '')+'">'+
      (preview ? '<a class="card-preview" aria-label="'+name+'" href="'+detailUrl+'">'+preview+illustration+'</a>' : '')+'<div class="card-body">'+
      '<span class="card-category">'+t(categories[product.category])+'</span><h3><a href="'+detailUrl+'">'+name+'</a></h3><p>'+escapeHtml(productText(product, 'description'))+'</p>'+availability+
      '<div class="card-bottom"><button type="button" class="cart-button favorite-product" data-favorite="'+escapeHtml(product.id)+'" aria-label="'+t('المفضّلة')+'" aria-pressed="'+favorites.has(product.id)+'">'+(favorites.has(product.id) ? '♥' : '♡')+'</button><span class="price">'+(product.price !== null ? money(product.price) : printer ? t('الثمن عند الاستفسار') : t('حسب الطلب'))+'</span>'+action+'</div></div></article>';
  }).join('') || '<p role="status">'+(query || category !== 'all' ? t('ما لقيناش منتج بهاد البحث.') : t('ما كايناش منتجات متاحة دابا.'))+'</p>';
}

const selected = () => products.filter(product => quantities[product.id]);
const subtotal = () => selected().reduce((total, product) => total + Math.round(product.price * 100) * quantities[product.id], 0) / 100;

function renderCart() {
  const selection = selected();
  get('count').textContent = selection.reduce((total, product) => total + quantities[product.id], 0);
  items.innerHTML = selection.map(product => {
    const amount = quantities[product.id];
    return '<div class="item"><div><strong>'+escapeHtml(productText(product, 'name'))+'</strong><br><small>'+money(product.price * amount)+'</small></div>'+
      '<div class="qty"><button type="button" data-id="'+product.id+'" data-change="-1" aria-label="'+t('إنقاص')+' '+escapeHtml(productText(product, 'name'))+'">−</button>'+
      '<strong>'+amount+'</strong><button type="button" data-id="'+product.id+'" data-change="1" aria-label="'+t('زيادة')+' '+escapeHtml(productText(product, 'name'))+'">+</button>'+
      '<button class="remove" type="button" data-id="'+product.id+'" data-change="remove" aria-label="'+t('حذف')+' '+escapeHtml(productText(product, 'name'))+'">'+t('حذف')+'</button></div></div>';
  }).join('') || '<p>'+t('السلة فارغة. اختَر منتجاً من الكتالوج.')+'</p>';
  orderForm.hidden = !selection.length;
  get('total').textContent = money(subtotal());
}

function updateQuantity(id, change) {
  const amount = change === 'remove' ? 0 : Math.min(99, (quantities[id] || 0) + Number(change));
  if (amount > 0) quantities[id] = amount;
  else delete quantities[id];
  try { localStorage.setItem(storageKey, JSON.stringify(quantities)); } catch {}
  renderCart();
}

function resetPage() {
  page = 1;
  renderProducts();
}
get('search').addEventListener('input', resetPage);
get('material-filter').addEventListener('change', resetPage);
get('price-sort').addEventListener('change', resetPage);
get('favorites-filter').addEventListener('change', resetPage);
for (const [id, change] of [['catalog-prev',-1],['catalog-next',1]]) {
  get(id).addEventListener('click', () => {
    page += change;
    renderProducts();
    get('products').scrollIntoView();
  });
}
function filterBy(nextCategory) {
  category = nextCategory;
  get('material-filter').value = '';
  page = 1;
  for (const option of get('filters').children) option.setAttribute('aria-pressed', option.dataset.filter === category);
  renderProducts();
}

get('filters').addEventListener('click', event => {
  const button = event.target.closest('[data-filter]');
  if (button) filterBy(button.dataset.filter);
});
get('browse-printers').addEventListener('click', () => {
  get('search').value = '';
  filterBy('printers');
});
window.addEventListener('hashchange', () => {
  if (location.hash === '#printers') filterBy('printers');
});
get('grid').addEventListener('click', event => {
  const favorite = event.target.closest('[data-favorite]');
  if (favorite) {
    const id = favorite.dataset.favorite;
    const enabled = !favorites.has(id);
    if (enabled) favorites.add(id);
    else favorites.delete(id);
    try { localStorage.setItem(favoritesKey, JSON.stringify([...favorites])); } catch {}
    if (get('favorites-filter').checked) {
      renderProducts();
      get('favorites-filter').focus();
    } else {
      favorite.textContent = enabled ? '♥' : '♡';
      favorite.setAttribute('aria-pressed', enabled);
    }
    return;
  }
  const button = event.target.closest('[data-add]');
  if (!button) return;
  const id = button.dataset.add;
  if (quantities[id] === 99) get('toast').textContent = t('وصلت الكمية إلى 99 قطعة.');
  else {
    updateQuantity(id, 1);
    get('toast').textContent = t('تزاد المنتج للسلة ✓');
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { get('toast').textContent = ''; }, 2500);
});
items.addEventListener('click', event => {
  const button = event.target.closest('[data-change]');
  if (!button) return;
  const {id, change} = button.dataset;
  updateQuantity(id, change);
  const replacement = [...items.querySelectorAll('[data-change]')].find(node => node.dataset.id === id && node.dataset.change === change);
  (replacement || get('close-cart')).focus();
});
get('open-cart').addEventListener('click', () => cart.showModal());
get('close-cart').addEventListener('click', () => cart.close());
function formValues(form) {
  for (const field of form.querySelectorAll('[required]')) {
    field.value = field.value.trim();
  }
  if (!form.reportValidity()) return null;
  return Object.fromEntries(new FormData(form));
}

orderForm.addEventListener('submit', event => {
  event.preventDefault();
  const selection = selected();
  const values = formValues(orderForm);
  if (!values || !selection.length) return;
  const {name, city, notes} = values;
  const lines = selection.map(product => '• '+productText(product, 'name')+' × '+quantities[product.id]+' — '+money(product.price * quantities[product.id]));
  const message = [t('السلام عليكم Print3D، بغيت نطلب:'), '', ...lines, '', t('مجموع المنتجات')+': '+money(subtotal()), t('الاسم')+': '+name, t('المدينة')+': '+city];
  if (notes.trim()) message.push(t('ملاحظات')+': '+notes.trim());
  message.push('', t('المرجو تأكيد التوفر وتكلفة التوصيل، شكراً.'));
  window.open(waLink(message.join('\n')), '_blank', 'noopener');
});
get('custom-form').addEventListener('submit', event => {
  event.preventDefault();
  const values = formValues(event.currentTarget);
  if (!values) return;
  const message = [t('السلام عليكم Print3D، بغيت عرض سعر للطباعة ثلاثية الأبعاد.'), t('الاسم')+': '+values.name, '', t('التفاصيل')+':', values.details].join('\n');
  window.open(waLink(message), '_blank', 'noopener');
});

async function loadProducts() {
  try {
    const response = await fetch('/api/catalog');
    if (!response.ok) throw new Error();
    const catalog = await response.json();
    products = catalog.products;
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey));
      for (const product of products) {
        const amount = stored?.[product.id];
        if (product.price !== null && Number.isInteger(amount) && amount > 0) quantities[product.id] = Math.min(99, amount);
      }
    } catch {}
    if (catalog.canManage) get('admin-link').hidden = false;
    const materials = [...new Set(products.map(product=>product.specs?.mat).filter(Boolean))].sort();
    for (const material of materials) {
      const option = document.createElement('option');
      option.value = material;
      option.textContent = material;
      get('material-filter').append(option);
    }
    get('catalog-tools').hidden = false;
    get('filters').hidden = false;
    get('search').disabled = false;
    renderProducts();
    renderCart();
  } catch {
    get('grid').innerHTML = '<p role="status">'+t('تعذّر تحميل المنتجات. حدّث الصفحة وحاول مرة أخرى.')+'</p>';
  }
}
loadProducts();

document.getElementById('language-switcher').addEventListener('click', event => {
  const link = event.target.closest('a');
  if (link && location.hash) link.hash = location.hash;
});
