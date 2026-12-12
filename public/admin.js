const get = id => document.getElementById(id);
const form = get('product-form');
const editor = get('editor');
const status = get('admin-status');
const editorStatus = get('editor-status');
const listing = get('product-list');
let products = [];
let revision;
let editingId = null;
let saving = false;

const element = (tag, text) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
};
const action = (text, handler) => {
  const button = element('button', text);
  button.type = 'button';
  button.className = 'cart-button';
  button.addEventListener('click', handler);
  return button;
};
function renderList() {
  listing.replaceChildren();
  for (const product of products) {
    const row = element('article');
    const info = element('div');
    info.append(element('strong', product.name), element('p', product.price === null ? 'حسب الطلب' : product.price+' درهم'));
    const actions = element('div');
    actions.className = 'admin-row-actions';
    actions.append(action('تعديل', () => edit(product)), action('حذف', () => remove(product)));
    row.append(info, actions);
    listing.append(row);
  }
  if (!products.length) listing.append(element('p', 'الكتالوج خاوي. زيد أول منتج.'));
}

async function load() {
  const response = await fetch('/api/catalog');
  if (!response.ok) throw new Error('تعذّر تحميل الكتالوج.');
  const catalog = await response.json();
  if (!catalog.canManage) throw new Error('الدخول للإدارة خاص بصاحب المتجر.');
  products = catalog.products;
  revision = catalog.revision ?? 'initial';
  renderList();
  get('new').disabled = false;
}

function edit(product) {
  if (saving) return;
  editingId = product?.id ?? null;
  form.reset();
  get('editor-title').textContent = product ? 'تعديل المنتج' : 'إضافة منتج';
  status.textContent = '';
  editorStatus.textContent = '';
  const media = get('existing-media');
  media.replaceChildren();
  if (product) {
    for (const name of ['name','category','description','price']) form.elements[name].value = product[name] ?? '';
    for (const field of ['sku','mat','dims','compat']) {
      form.elements['spec-'+field].value = product.specs?.[field] ?? '';
    }
    for (const [code, suffix] of [['fr','Fr'], ['en','En']]) {
      for (const field of ['name','description']) {
        form.elements[field+suffix].value = product.translations?.[code]?.[field] ?? '';
      }
    }
    for (const kind of ['images','videos']) {
      product[kind].forEach((url, index) => {
        const label = element('label');
        const check = element('input');
        check.type = 'checkbox';
        check.checked = true;
        check.dataset.kind = kind;
        check.value = url;
        const preview = element('a', (kind === 'images' ? 'معاينة الصورة ' : 'معاينة الفيديو ')+(index+1));
        preview.href = url;
        preview.target = '_blank';
        preview.rel = 'noopener';
        label.append(check, 'احتفظ بالملف', preview);
        media.append(label);
      });
    }
  }
  editor.hidden = false;
  form.elements.name.focus();
}

function busy(value) {
  saving = value;
  get('new').disabled = value;
  for (const field of form.elements) field.disabled = value;
  for (const button of listing.querySelectorAll('button')) button.disabled = value;
  form.setAttribute('aria-busy', String(value));
}

async function change(method, id, body) {
  const response = await fetch('/api/admin/products'+(id ? '/'+id : ''), {
    method, headers: {'X-Catalog-Revision':revision}, body
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'تعذّر حفظ التغيير.');
  }
}

async function remove(product) {
  if (saving || !confirm('واش متأكد بغيتي تحذف «'+product.name+'» من المتجر؟')) return;
  busy(true);
  status.textContent = 'جاري الحذف…';
  try {
    await change('DELETE', product.id);
    if (editingId === product.id) editor.hidden = true;
    await load();
    status.textContent = 'تحذف المنتج من المتجر.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    busy(false);
    status.focus();
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (saving) return;
  const data = new FormData(form);
  for (const kind of ['images','videos']) {
    const keep = [...form.querySelectorAll('[data-kind="'+kind+'"]:checked')].map(input => input.value);
    data.set(kind === 'images' ? 'keepImages' : 'keepVideos', JSON.stringify(keep));
  }
  const files = [...data.getAll('images'), ...data.getAll('videos')];
  if (files.reduce((total, file) => total + file.size, 0) > 25 * 1024 * 1024) {
    editorStatus.textContent = 'مجموع الملفات أكبر من 25 ميغابايت.';
    return;
  }
  busy(true);
  editorStatus.textContent = 'جاري الحفظ ورفع الملفات…';
  try {
    await change('POST', editingId, data);
    editor.hidden = true;
    await load();
    status.textContent = 'تحفظ المنتج وظهر التغيير فالكتالوج.';
    status.focus();
  } catch (error) {
    (editor.hidden ? status : editorStatus).textContent = error.message;
  } finally {
    busy(false);
  }
});

get('new').addEventListener('click', () => edit());
get('cancel').addEventListener('click', () => { editor.hidden = true; get('new').focus(); });
load().then(() => { status.textContent = ''; }).catch(error => { status.textContent = error.message; });
