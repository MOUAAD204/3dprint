# دليل النشر والتشغيل التجاري — Print3D المغرب

## 1. ما الذي يتطلب ربطه عند النشر السحابي؟
المشروع جاهز للنشر كصفحة ثابتة، مع قاعدة بيانات Supabase وكتالوج 250 منتجاً ودوال خلفية.

1. **إنشاء قاعدة بيانات Supabase مجانية**:
   - أنشئ مشروعاً جديداً على [supabase.com](https://supabase.com).
   - نفّذ ملف `supabase/migrations/001_initial_schema.sql` في SQL Editor.
   - نفّذ ملف `supabase/migrations/002_auth_profiles.sql` لربط حسابات Supabase Auth بالملفات الشخصية وصلاحيات الإدارة.
   - نفّذ ملف `supabase/seed_250_products.sql` لإضافة المواد، الفئات، والـ 250 منتجاً بدون تكرار.
   - أنشئ Storage Bucket باسم `product-images` (عام للقراءة) و `custom-stl-files` (خاص).

2. **إنشاء أول حساب مدير (Admin) بطريقة آمنة**:
   - لا توجد كلمة مرور افتراضية للوحة الإدارة. سجّل حساباً من واجهة الموقع أولاً.
   - من داخل Supabase SQL Editor فقط، نفّذ الأمر التالي لترقية حسابك إلى مدير:
     ```sql
     UPDATE profiles
     SET role_id = (SELECT id FROM roles WHERE name = 'admin')
     WHERE id = (SELECT id FROM users WHERE email = 'your-admin-email@example.com');
     ```

3. **نشر دالة إنشاء الطلبات**:
   - انشر `supabase/functions/create-order/index.ts` من صفحة Edge Functions في لوحة Supabase، باسم `create-order`.
   - مفاتيح الخدمة متاحة للدالة من بيئة Supabase؛ لا تضع أي مفتاح سري في `index.html`.

4. **نشر الواجهة على GitHub Pages أو Vercel (مجاناً)**:
   - انشر مجلد الجذر الذي يحتوي على `index.html`؛ لا تستخدم مجلد `frontend/`.
   - GitHub Pages مفعّل على `main` والجذر: `https://mouaad204.github.io/3dprint/`.
   - إعداد Supabase للواجهة موجود في `index.html` باستخدام Project URL والمفتاح العام `publishable` فقط. لا تضع مفتاح `secret` أو `service_role` في الواجهة.
   - في Supabase Auth > URL Configuration، اضبط Site URL و Redirect URLs على عنوان الموقع المنشور.

5. **تغيير الأسعار والمنتجات ورقم WhatsApp**:
   - من لوحة الإدارة `/admin` -> تبويب **المنتجات** لتعديل الأسعار أو استيراد/تصدير CSV أو إعادة التسعير الجماعي عند تغير سعر الفيلامنت.
   - لتغيير رقم WhatsApp: من لوحة الإدارة `/admin` -> **التسويق والإعدادات** -> رقم WhatsApp.

6. **ربط الدومين مستقبلاً**:
   - من إعدادات الاستضافة -> Domains، أضف الدومين الخاص بك واضبط سجلات DNS لدى مسجل النطاقات (تفعيل HTTPS تلقائي).

7. **المراجعة القانونية في المغرب**:
   - الصفحات القانونية المضمنة مهيأة مبدئياً لتجارة الدفع عند الاستلام في المغرب، لكنها تحتاج إلى مراجعة قانونية مختصة للتوافق التام مع **القانون رقم 09-08** (حماية المعطيات ذات الطابع الشخصي - CNDP) و**القانون رقم 31-08** (حماية المستهلك).


## تشغيل المتجر فوراً (Static / Vercel / Netlify)
- الملف `index.html` في المجلد الرئيسي جاهز للرفع المباشر على Vercel أو Netlify أو GitHub Pages.
- رقم الواتساب الرسمي المضبوط: `0609628369` (`https://wa.me/212609628369`).
- لوحة الإدارة تستخدم Supabase Auth وتتطلب حساباً يحمل دور `admin` في جدول `profiles`.
