# دليل نشر Print3D على Cloudflare Workers

يخدم Cloudflare Worker الموقع والكتالوج. الإعداد الحالي لا يستخدم R2، لذا لا يتطلب اشتراك تخزين أو وسيلة دفع. يحتوي Worker على كتالوج ثابت من 112 منتجاً.
ملف الجذر `index.html` يحوّل زوار GitHub Pages إلى عنوان Worker الجديد.

## النشر

1. سجّل الدخول إلى Cloudflare باستخدام `npx wrangler login`.
2. ابنِ Worker وانشره:
   ```powershell
   node worker/build.mjs
   npx wrangler deploy
   ```
3. العنوان الحالي هو `https://print3d.mouaadconcour.workers.dev`. استخدمه كقيمة `PUBLIC_ORIGIN` ثم أعد البناء والنشر لتحديث الروابط الأساسية وصفحات المنتجات:
   ```powershell
   $env:PUBLIC_ORIGIN = "https://print3d.mouaadconcour.workers.dev"
   node worker/build.mjs
   npx wrangler deploy
   ```
4. تحقق من الصفحة الرئيسية ومن `https://print3d.mouaadconcour.workers.dev/api/catalog`؛ يجب أن يعيد مسار الكتالوج 112 منتجاً.

## حدود النسخة الحالية

- الكتالوج ثابت؛ تعديل ملفات المنتجات ثم إعادة البناء والنشر هو طريقة تحديثه.
- الإدارة والرفع الدائم للصور والفيديو مقفلان. لا تضع `CATALOG_OWNER_EMAIL` أو ترويسات هوية يدوية؛ يلزم بناء مصادقة موثوقة قبل تمكين الإدارة.
- تفعيل R2 اختياري، ويحتاج موافقة مستقلة على اشتراكه وشروطه؛ قد تُحتسب رسوم عند تجاوز الحصص المجانية.

رقم واتساب مضبوط على `0609628369` (`212609628369`).
