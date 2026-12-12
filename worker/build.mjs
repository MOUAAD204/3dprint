import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {dictionaries, languages} from './languages.mjs';
import {importedCategories} from './imported-products.mjs';

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};
const origin = process.env.PUBLIC_ORIGIN ?? 'https://print3d.mouaadconcour.workers.dev';
const escapeHtml = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const encode = (type, content) => [type, Buffer.from(content).toString('base64')];
const assets = {};
const homepage = await readFile('public/index.html', 'utf8');
const languageNames = {ar:'العربية', fr:'Français', en:'English'};
for (const [code, language] of Object.entries(languages)) {
  const dictionary = dictionaries[code];
  const translate = text => Object.hasOwn(dictionary, text) ? escapeHtml(dictionary[text]) : text;
  const options = Object.entries(languages).map(([key, item]) =>
    '<a href="'+item.path+'" lang="'+key+'" hreflang="'+key+'"'+(key === code ? ' aria-current="page"' : '')+'>'+languageNames[key]+'</a>'
  ).join('');
  const alternates = Object.entries(languages).map(([key, item]) =>
    '<link rel="alternate" hreflang="'+key+'" href="'+origin+item.path+'">'
  ).join('')+'<link rel="alternate" hreflang="x-default" href="'+origin+'/">';
  const html = homepage
    .replace(/>([^<>]+)</g, (whole, content) => '>'+content.replace(/^(\s*)(.*?)(\s*)$/u, (_, before, text, after) => before+translate(text)+after)+'<')
    .replace(/\b(aria-label|placeholder|content)="([^"]*)"/g, (_, attr, text) => attr+'="'+translate(text)+'"')
    .replace('<html lang="ar" dir="rtl">', '<html lang="'+code+'" dir="'+language.dir+'">')
    .replace('rel="canonical" href="'+origin+'/"', 'rel="canonical" href="'+origin+language.path+'"')
    .replace('"inLanguage":"ar"', '"inLanguage":"'+code+'"')
    .replace('<!-- language-alternates -->', alternates)
    .replace('<!-- language-switcher -->', '<div class="language-switcher" id="language-switcher" role="group" aria-label="'+language.label+'">'+options+'</div>')
    .replace('<!-- storefront-language -->','<script defer src="/translations-'+code+'.js"></script>');
  assets[language.path] = encode(mime['.html'], html);
  assets['/translations-'+code+'.js'] = encode(mime['.js'], 'const storefrontLanguage = '+JSON.stringify({code, locale:language.locale, dictionary, importedCategories:Object.fromEntries(importedCategories.map(item => [item.slug,item[code]]))})+';');
}
for (const file of await readdir('public')) {
  if (file === 'index.html') continue;
  const path = file === 'admin.html' ? '/admin' : '/'+file;
  assets[path] = encode(mime[extname(file)], await readFile('public/'+file));
}
const products = await readFile('worker/products.mjs', 'utf8');
const importedData = await readFile('worker/imported-products.mjs', 'utf8');
const productPage = await readFile('worker/product-page.mjs', 'utf8');
const pageData = 'const productPageOrigin = '+JSON.stringify(origin)+';\nconst productPageLanguages = '+JSON.stringify(languages)+';\nconst productPageDictionaries = '+JSON.stringify(dictionaries)+';\n';
const worker = (await readFile('worker/index.mjs', 'utf8')).split('\n').slice(2).join('\n');
await mkdir('dist/server', {recursive:true});
await writeFile('dist/server/index.js', products+'\n'+importedData+'\nconst assets = '+JSON.stringify(assets)+';\n'+pageData+productPage+'\n'+worker);
