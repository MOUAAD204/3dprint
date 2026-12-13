import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { MATERIALS, ORDER_STATUSES, STATUS_LABELS } from "../lib/pricing";
import { COPY } from "../lib/i18n";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { AuthPanel } from "./AuthPanel";
import type { Language, Material, OrderStatus, Product, ShippingZone } from "../types";

type Tab = "products" | "orders" | "pod" | "inventory" | "coupons" | "settings";
type AdminOrderItem = { id: string; product_name_ar: string; quantity: number; unit_price_mad: number; selected_material: string; selected_color: string; selected_size: string };
type AdminOrder = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  city: string;
  shipping_address: string;
  customer_notes: string | null;
  total_mad: number;
  status: OrderStatus;
  tracking_number: string | null;
  created_at: string;
  order_items: AdminOrderItem[];
};
type PodRequest = { id: string; request_number: string; customer_name: string; customer_phone: string; project_description: string; status: string; quoted_price_mad: number | null; file_path: string | null };
type Spool = { id: string; material_code: Material; brand: string; color_name: string; remaining_weight_g: number; purchase_price_mad: number; is_active: boolean };
type PrintJob = { id: string; product_name: string; material_code: Material; estimated_grams: number; estimated_hours: number; status: string; filament_spool_id: string | null };
type Coupon = { id: string; code: string; discount_type: string; discount_value: number; min_order_mad: number; max_uses: number | null; used_count: number; is_active: boolean };
type PriceQuote = { internalCost: number; price: number; margin: number };

const categories = [
  "car-accessories", "home-decor", "office-organization", "gifts-personalized", "lamps-lighting",
  "phone-accessories", "gaming-accessories", "tools-repair", "educational-toys", "plant-accessories", "pet-accessories",
];
const emptyProduct = (): Partial<Product> => ({
  sku: "", slug: "", name_ar: "", name_fr: "", name_en: "", category_slug: categories[0],
  short_desc_ar: "", full_desc_ar: "", material_code: "PLA", filament_grams: 40, print_hours: 2,
  dimensions_mm: "", price_mad: 45, labor_cost_mad: 0, packaging_cost_mad: 0, prep_days: 2,
  test_status: "needs_review", is_customizable: false, custom_img: "", hidden: false, is_active: true,
});

function fromDbProduct(row: Record<string, unknown>): Product {
  return {
    ...row,
    id: String(row.id),
    sku: String(row.sku ?? ""),
    slug: String(row.slug ?? ""),
    name_ar: String(row.name_ar ?? ""),
    name_fr: String(row.name_fr ?? ""),
    name_en: String(row.name_en ?? ""),
    category_slug: String(row.category_slug ?? ""),
    short_desc_ar: String(row.short_desc_ar ?? ""),
    full_desc_ar: String(row.full_desc_ar ?? ""),
    material_code: String(row.material_code ?? "PLA") as Material,
    filament_grams: Number(row.filament_grams ?? 0),
    print_hours: Number(row.print_hours ?? 0),
    dimensions_mm: String(row.dimensions_mm ?? ""),
    price_mad: Number(row.price_mad ?? 45),
    internal_cost: Number(row.internal_cost ?? row.internal_cost_mad ?? 0),
    labor_cost_mad: Number(row.labor_cost_mad ?? 0),
    packaging_cost_mad: Number(row.packaging_cost_mad ?? 0),
    prep_days: Number(row.prep_days ?? 2),
    compatibility: row.compatibility == null ? undefined : String(row.compatibility),
    test_status: row.test_status === "tested" || row.print_test_status === "tested" ? "tested" : "needs_review",
    is_customizable: Boolean(row.is_customizable),
    custom_img: row.custom_img == null ? null : String(row.custom_img),
    hidden: Boolean(row.hidden),
    is_active: row.is_active !== false,
  };
}

export function AdminPage({
  lang, user, isAdmin, initialTab = "products", notify, products: publicProducts, onProductsChanged,
}: {
  lang: Language;
  user: { id: string; email?: string; phone?: string } | null;
  isAdmin: boolean;
  initialTab?: Tab;
  notify: (message: string) => void;
  products: Product[];
  onProductsChanged: (products: Product[]) => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [requests, setRequests] = useState<PodRequest[]>([]);
  const [spools, setSpools] = useState<Spool[]>([]);
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [zones, setZones] = useState<ShippingZone[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [computed, setComputed] = useState<PriceQuote | null>(null);
  const [priceBusy, setPriceBusy] = useState(false);
  const [priceError, setPriceError] = useState("");
  const [heroAr, setHeroAr] = useState("");
  const [heroFr, setHeroFr] = useState("");
  const [heroEn, setHeroEn] = useState("");
  const [whatsapp, setWhatsapp] = useState("212609628369");
  const [newPassword, setNewPassword] = useState("");
  const [spoolForm, setSpoolForm] = useState({ material_code: "PLA" as Material, brand: "", color_name: "", remaining_weight_g: 1000, purchase_price_mad: 250 });
  const [jobForm, setJobForm] = useState({ product_name: "", material_code: "PLA" as Material, estimated_grams: 30, estimated_hours: 1, spool_id: "" });
  const [couponForm, setCouponForm] = useState({ code: "", discount_type: "percent", discount_value: 10, min_order_mad: 0, max_uses: "" });
  const [prices, setPrices] = useState<Record<string, string>>({});

  const canEdit = Boolean(user && isAdmin);
  async function loadAdmin() {
    if (!supabase || !canEdit) return;
    setBusy(true);
    try {
      const results = await Promise.all([
        supabase.from("admin_products_view").select("*").order("sku"),
        supabase.from("orders").select("id,order_number,customer_name,customer_phone,city,shipping_address,customer_notes,total_mad,status,tracking_number,created_at,order_items(id,product_name_ar,quantity,unit_price_mad,selected_material,selected_color,selected_size)").order("created_at", { ascending: false }).limit(200),
        supabase.from("custom_pod_requests").select("id,request_number,customer_name,customer_phone,project_description,status,quoted_price_mad,file_path").order("created_at", { ascending: false }).limit(200),
        supabase.from("filament_spools").select("id,material_code,brand,color_name,remaining_weight_g,purchase_price_mad,is_active").order("created_at", { ascending: false }),
        supabase.from("print_jobs").select("id,product_name,material_code,estimated_grams,estimated_hours,status,filament_spool_id").order("id", { ascending: false }).limit(200),
        supabase.from("coupons").select("id,code,discount_type,discount_value,min_order_mad,max_uses,used_count,is_active").order("code"),
        supabase.from("shipping_zones").select("id,city_ar,city_fr,city_en,shipping_fee_mad,free_shipping_threshold_mad,estimated_days,is_active").order("city_ar"),
        supabase.from("store_settings").select("key,value").in("key", ["hero_title_ar", "hero_title_fr", "hero_title_en", "whatsapp_number"]),
      ]);
      const fail = results.find((result) => result.error);
      if (fail?.error) throw fail.error;
      const [productData, orderData, podData, spoolData, jobData, couponData, zoneData, settingData] = results;
      const loadedProducts = (productData.data ?? []).map((row) => fromDbProduct(row as unknown as Record<string, unknown>));
      setProducts(loadedProducts);
      onProductsChanged(loadedProducts);
      setOrders((orderData.data ?? []) as AdminOrder[]);
      setRequests((podData.data ?? []) as PodRequest[]);
      setSpools((spoolData.data ?? []) as Spool[]);
      setJobs((jobData.data ?? []) as PrintJob[]);
      setCoupons((couponData.data ?? []) as Coupon[]);
      setZones((zoneData.data ?? []) as ShippingZone[]);
      const settings = Object.fromEntries((settingData.data ?? []).map((row) => [row.key, row.value])) as Record<string, unknown>;
      setHeroAr(String(settings.hero_title_ar ?? ""));
      setHeroFr(String(settings.hero_title_fr ?? ""));
      setHeroEn(String(settings.hero_title_en ?? ""));
      setWhatsapp(String(settings.whatsapp_number ?? "212609628369"));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not load admin data.");
    } finally { setBusy(false); }
  }

  useEffect(() => { setTab(initialTab); }, [initialTab]);
  useEffect(() => { void loadAdmin(); }, [canEdit]);

  useEffect(() => {
    const client = supabase;
    if (!editing || !client) {
      setComputed(null);
      setPriceError("");
      return;
    }
    let active = true;
    setComputed(null);
    setPriceError("");
    const timer = window.setTimeout(() => {
      setPriceBusy(true);
      void (async () => {
        try {
          const { data, error } = await client.rpc("calculate_product_price", {
            p_material_code: editing.material_code ?? "PLA",
            p_grams: Number(editing.filament_grams ?? 0),
            p_print_hours: Number(editing.print_hours ?? 0),
            p_labor_mad: Number(editing.labor_cost_mad ?? 0),
            p_packaging_mad: Number(editing.packaging_cost_mad ?? 0),
          });
          if (!active) return;
          if (error) {
            setPriceError(error.message);
            return;
          }
          const quote = data as { internal_cost?: number; price?: number; margin?: number } | null;
          if (!quote || !Number.isFinite(Number(quote.internal_cost)) || !Number.isFinite(Number(quote.price))) {
            setPriceError("The pricing service returned an invalid quote.");
            return;
          }
          setComputed({
            internalCost: Number(quote.internal_cost),
            price: Number(quote.price),
            margin: Number(quote.margin ?? 0),
          });
        } catch (error) {
          if (active) setPriceError(error instanceof Error ? error.message : "Price calculation failed.");
        } finally { if (active) setPriceBusy(false); }
      })();
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [editing?.material_code, editing?.filament_grams, editing?.print_hours, editing?.labor_cost_mad, editing?.packaging_cost_mad]);

  if (!user || !canEdit) {
    const setupTitle = lang === "ar" ? "دخول مدير الموقع" : lang === "fr" ? "Connexion administrateur" : "Store owner sign in";
    const setupNotice = lang === "ar"
      ? "لم يتم ربط إدارة المتجر بعد. اربط قاعدة بيانات Supabase ومفاتيح النشر لتفعيل دخول المالك وحفظ التغييرات."
      : lang === "fr"
        ? "La gestion de la boutique n’est pas encore connectée. Configurez Supabase et les clés de déploiement pour activer la connexion propriétaire et enregistrer les modifications."
        : "Store management is not connected yet. Set up the Supabase database and deployment keys to enable owner sign-in and saved changes.";
    return (
      <main className="container page-main">
        <div className="page-heading"><span className="section-kicker">Print3D</span><h1 className="page-title">{setupTitle}</h1></div>
        {!isSupabaseConfigured ? (
          <div className="admin-form admin-section">
            <div className="notice">{setupNotice}</div>
            <div className="inline-actions">
              <Button asChild variant="outline"><a href="https://supabase.com/dashboard/project/pjcwzrfpxhhvxvocilim/sql/new" target="_blank" rel="noreferrer">{lang === "ar" ? "فتح محرر SQL في Supabase" : lang === "fr" ? "Ouvrir l’éditeur SQL Supabase" : "Open Supabase SQL Editor"}</a></Button>
              <Button asChild variant="outline"><a href="https://github.com/MOUAAD204/3dprint/settings/secrets/actions" target="_blank" rel="noreferrer">{lang === "ar" ? "إعداد مفاتيح النشر" : lang === "fr" ? "Configurer les clés de déploiement" : "Configure deployment keys"}</a></Button>
            </div>
            <p>{lang === "ar"
              ? "شغّل ملفات ترحيل قاعدة البيانات بالترتيب، ثم أضف بيانات المنتجات وانشر الدالة create-order. أضف رابط المشروع ومفتاح anon العام فقط إلى GitHub Actions، ولا تضف مفتاح service-role إلى الموقع."
              : lang === "fr"
                ? "Exécutez les migrations dans l’ordre, chargez les produits et déployez la fonction create-order. Ajoutez uniquement l’URL du projet et la clé anon publique à GitHub Actions. N’ajoutez jamais la clé service-role au site."
                : "Run the migrations in order, load the product seed, deploy the create-order function, then add only the Supabase project URL and public anon key to GitHub Actions. Never add the service-role key to the website."}</p>
          </div>
        ) : (
          <>
            <div className="notice">{user
              ? lang === "ar" ? "هذا الحساب لا يملك صلاحية المدير." : lang === "fr" ? "Ce compte ne dispose pas du rôle administrateur." : "This account does not have the admin role."
              : lang === "ar" ? "سجّل الدخول بحساب المالك للوصول إلى إدارة المتجر." : lang === "fr" ? "Connectez-vous avec le compte propriétaire pour gérer la boutique." : "Sign in with an owner account to access operations."}</div>
            {!user && <div className="account-card"><AuthPanel lang={lang} t={COPY[lang]} notify={notify} /></div>}
            {user && <Button asChild variant="outline"><Link to="/account">{lang === "ar" ? "تبديل الحساب من صفحة حسابي" : lang === "fr" ? "Changer de compte depuis Mon compte" : "Switch accounts from My account"}</Link></Button>}
          </>
        )}
      </main>
    );
  }

  async function saveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !editing) return;
    if (!computed || priceBusy) {
      notify(priceError || "Wait for the server-side price calculation before saving.");
      return;
    }
    setBusy(true);
    try {
      let customImg = editing.custom_img ?? null;
      if (imageFile) {
        const ext = imageFile.name.split(".").pop()?.toLowerCase();
        if (!ext || !["jpg", "jpeg", "png", "webp"].includes(ext) || imageFile.size > 5 * 1024 * 1024) throw new Error("Use a JPG, PNG, or WebP image up to 5 MB.");
        const path = `${String(editing.sku ?? "product").toLowerCase()}/${crypto.randomUUID()}.${ext}`;
        const { data: uploaded, error: uploadError } = await supabase.storage.from("product-images").upload(path, imageFile, { upsert: false });
        if (uploadError) throw uploadError;
        customImg = supabase.storage.from("product-images").getPublicUrl(uploaded.path).data.publicUrl;
      }
      const values = {
        sku: String(editing.sku ?? "").trim().toUpperCase(),
        slug: String(editing.slug || editing.sku || "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-"),
        name_ar: String(editing.name_ar ?? "").trim(),
        name_fr: String(editing.name_fr || editing.name_ar || "").trim(),
        name_en: String(editing.name_en || editing.name_ar || "").trim(),
        category_slug: editing.category_slug,
        short_desc_ar: String(editing.short_desc_ar ?? "").trim(),
        full_desc_ar: String(editing.full_desc_ar ?? editing.short_desc_ar ?? "").trim(),
        material_code: editing.material_code,
        filament_grams: Number(editing.filament_grams),
        print_hours: Number(editing.print_hours),
        dimensions_mm: editing.dimensions_mm,
        price_mad: computed?.price ?? Number(editing.price_mad),
        internal_cost: computed?.internalCost ?? 0,
        internal_cost_mad: computed?.internalCost ?? 0,
        estimated_profit_mad: (computed?.price ?? 0) - (computed?.internalCost ?? 0),
        target_margin_pct: 55,
        labor_cost_mad: Number(editing.labor_cost_mad ?? 0),
        packaging_cost_mad: Number(editing.packaging_cost_mad ?? 0),
        prep_days: Number(editing.prep_days ?? 2),
        compatibility: editing.compatibility || null,
        test_status: editing.test_status,
        print_test_status: editing.test_status === "tested" ? "tested" : "needs_test",
        is_customizable: Boolean(editing.is_customizable),
        custom_img: customImg,
        hidden: Boolean(editing.hidden),
        is_active: editing.is_active !== false,
      };
      if (!values.sku || !values.name_ar || !values.short_desc_ar) throw new Error("SKU, Arabic name, and short description are required.");
      const query = editing.id
        ? supabase.from("products").update(values).eq("id", editing.id)
        : supabase.from("products").insert(values);
      const { error } = await query;
      if (error) throw error;
      setEditing(null);
      setImageFile(null);
      notify("Product saved.");
      await loadAdmin();
    } catch (error) { notify(error instanceof Error ? error.message : "Product save failed."); }
    finally { setBusy(false); }
  }

  async function toggleProduct(product: Product) {
    if (!supabase) return;
    const { error } = await supabase.from("products").update({ hidden: !product.hidden, is_active: product.is_active }).eq("id", product.id);
    if (error) notify(error.message); else await loadAdmin();
  }

  async function deleteProduct(product: Product) {
    if (!supabase || !window.confirm(`Delete ${product.sku}?`)) return;
    const { error } = await supabase.from("products").delete().eq("id", product.id);
    if (error) notify(error.message); else { notify("Product deleted."); await loadAdmin(); }
  }

  async function saveQuickPrice(product: Product) {
    if (!supabase) return;
    const price = Number(prices[product.id]);
    if (!Number.isFinite(price) || price < 45) { notify("Price must be at least 45 MAD."); return; }
    const { error } = await supabase.from("products").update({ price_mad: Math.ceil(price / 5) * 5 }).eq("id", product.id);
    if (error) notify(error.message); else { notify("Price updated."); await loadAdmin(); }
  }

  async function bulkRecalculate() {
    if (!supabase || !window.confirm("Recalculate prices for all products using current material rates?")) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("recalculate_catalog_prices");
      if (error) throw error;
      notify(`Recalculated ${data} product prices.`);
      await loadAdmin();
    } catch (error) { notify(error instanceof Error ? error.message : "Recalculation failed."); }
    finally { setBusy(false); }
  }

  async function updateOrder(id: string, values: { status?: string; tracking_number?: string | null }) {
    if (!supabase) return;
    const { error } = await supabase.from("orders").update(values).eq("id", id);
    if (error) notify(error.message);
    else {
      notify(lang === "ar" ? "تم تحديث الطلب ويمكن للزبون متابعة حالته الآن." : lang === "fr" ? "Commande mise à jour. Le client peut maintenant suivre son statut." : "Order updated; the customer can now see its latest status.");
      await loadAdmin();
    }
  }

  async function updatePod(request: PodRequest, status: string, quoted: string) {
    if (!supabase) return;
    const price = quoted ? Number(quoted) : null;
    const { error } = await supabase.from("custom_pod_requests").update({ status, quoted_price_mad: price }).eq("id", request.id);
    if (error) notify(error.message); else { notify("Quote request updated."); await loadAdmin(); }
  }

  async function createSpool(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const { error } = await supabase.from("filament_spools").insert({ ...spoolForm, original_weight_g: spoolForm.remaining_weight_g, low_stock_threshold_g: 200 });
    if (error) notify(error.message); else { notify("Spool added."); setSpoolForm({ ...spoolForm, brand: "", color_name: "" }); await loadAdmin(); }
  }

  async function createJob(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const { data: printer, error: printerError } = await supabase.from("printers").select("id").limit(1).maybeSingle();
    if (printerError || !printer) { notify(printerError?.message ?? "No printer configured."); return; }
    const { data, error } = await supabase.from("print_jobs").insert({
      product_name: jobForm.product_name,
      printer_id: printer.id,
      material_code: jobForm.material_code,
      color_name: spools.find((spool) => spool.id === jobForm.spool_id)?.color_name ?? "",
      estimated_hours: jobForm.estimated_hours,
      estimated_grams: jobForm.estimated_grams,
      filament_spool_id: jobForm.spool_id || null,
      status: "queued",
    }).select("id").single();
    if (error) notify(error.message); else { notify(`Job ${data.id.slice(0, 8)} queued. Start it with the guarded spool deduction below.`); await loadAdmin(); }
  }

  async function startJob(job: PrintJob) {
    if (!supabase || !job.filament_spool_id) { notify("Assign a spool before starting this job."); return; }
    const { data, error } = await supabase.rpc("start_print_job", { p_job_id: job.id, p_spool_id: job.filament_spool_id });
    if (error) notify(error.message); else if (!data) notify("The guarded start was not applied."); else { notify("Print started and spool deducted once."); await loadAdmin(); }
  }

  async function createCoupon(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const { error } = await supabase.from("coupons").insert({
      code: couponForm.code.trim().toUpperCase(),
      discount_type: couponForm.discount_type,
      discount_value: couponForm.discount_value,
      min_order_mad: couponForm.min_order_mad,
      max_uses: couponForm.max_uses ? Number(couponForm.max_uses) : null,
      is_active: true,
    });
    if (error) notify(error.message); else { notify("Coupon created."); setCouponForm({ ...couponForm, code: "" }); await loadAdmin(); }
  }

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const entries = [
      { key: "hero_title_ar", value: heroAr, is_public: true },
      { key: "hero_title_fr", value: heroFr, is_public: true },
      { key: "hero_title_en", value: heroEn, is_public: true },
      { key: "whatsapp_number", value: whatsapp.replace(/\D/g, ""), is_public: true },
    ];
    for (const entry of entries) {
      const { error } = await supabase.from("store_settings").upsert({ ...entry, updated_at: new Date().toISOString() });
      if (error) { notify(error.message); return; }
    }
    for (const zone of zones) {
      if (!zone.id) continue;
      const { error } = await supabase.from("shipping_zones").update({
        shipping_fee_mad: zone.shipping_fee_mad,
        free_shipping_threshold_mad: zone.free_shipping_threshold_mad,
      }).eq("id", zone.id);
      if (error) { notify(error.message); return; }
    }
    notify("Store and delivery settings saved.");
  }

  async function changePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || newPassword.length < 8) { notify("Password must contain at least 8 characters."); return; }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) notify(error.message); else { setNewPassword(""); notify("Password changed."); }
  }

  async function exportCatalog() {
    const rows = products.map(({ sku, slug, name_ar, name_fr, name_en, category_slug, price_mad, material_code, dimensions_mm, hidden, test_status }) =>
      [sku, slug, name_ar, name_fr, name_en, category_slug, price_mad, material_code, dimensions_mm, hidden, test_status]);
    const csv = [Object.keys({ sku: "", slug: "", name_ar: "", name_fr: "", name_en: "", category_slug: "", price_mad: "", material_code: "", dimensions_mm: "", hidden: "", test_status: "" }), ...rows]
      .map((row) => row.map((field) => `"${String(field ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    link.download = "print3d-catalog.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function getCustomFile(path: string | null) {
    if (!path || !supabase) return;
    void supabase.storage.from("custom-stl-files").createSignedUrl(path, 60).then(({ data, error }) => {
      if (error) notify(error.message); else if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    });
  }

  const tabs: Array<[Tab, string]> = [
    ["products", "Products"], ["orders", lang === "ar" ? "الطلبات" : lang === "fr" ? "Commandes" : "Orders"], ["pod", "Custom quotes"],
    ["inventory", "Inventory / print queue"], ["coupons", "Coupons"], ["settings", "Store settings"],
  ];

  return (
    <main className="container page-main">
      <div className="page-heading admin-page-heading">
        <div><span className="section-kicker">Print3D · {lang === "ar" ? "المالك" : lang === "fr" ? "Propriétaire" : "Owner"}</span><h1 className="page-title">{tab === "orders" ? (lang === "ar" ? "تأكيد الطلبات وتتبعها" : lang === "fr" ? "Confirmation et suivi des commandes" : "Confirm and track orders") : lang === "ar" ? "لوحة العمليات" : lang === "fr" ? "Gestion de la boutique" : "Operations dashboard"}</h1></div>
        <Button variant="outline" onClick={() => void loadAdmin()} disabled={busy}><RefreshCw size={16} />Refresh</Button>
      </div>
      <div className="admin-tabs" role="tablist">
        {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>{label}</button>)}
      </div>

      {tab === "products" && (
        <section className="admin-section">
          <div className="admin-toolbar">
            <Button onClick={() => setEditing(emptyProduct())}><Plus size={16} />Add product</Button>
            <Button variant="outline" onClick={() => void bulkRecalculate()} disabled={busy}>Recalculate all prices</Button>
            <Button variant="outline" onClick={() => void exportCatalog()}><Download size={16} />Export CSV</Button>
            <span className="small-muted">{products.length} products · source catalog {publicProducts.length} public items</span>
          </div>
          {editing && (
            <form className="admin-form" onSubmit={(event) => void saveProduct(event)}>
              <h2>{editing.id ? "Edit product" : "Add product"}</h2>
              <div className="field-grid">
                <Field label="SKU"><Input required value={editing.sku ?? ""} onChange={(event) => setEditing({ ...editing, sku: event.target.value })} /></Field>
                <Field label="Slug"><Input value={editing.slug ?? ""} onChange={(event) => setEditing({ ...editing, slug: event.target.value })} /></Field>
                <Field label="Arabic name"><Input required value={editing.name_ar ?? ""} onChange={(event) => setEditing({ ...editing, name_ar: event.target.value })} /></Field>
                <Field label="French name"><Input value={editing.name_fr ?? ""} onChange={(event) => setEditing({ ...editing, name_fr: event.target.value })} /></Field>
                <Field label="English name"><Input value={editing.name_en ?? ""} onChange={(event) => setEditing({ ...editing, name_en: event.target.value })} /></Field>
                <Field label="Category"><select className="input-control" value={editing.category_slug} onChange={(event) => setEditing({ ...editing, category_slug: event.target.value })}>{categories.map((category) => <option key={category}>{category}</option>)}</select></Field>
                <Field label="Material"><select className="input-control" value={editing.material_code} onChange={(event) => setEditing({ ...editing, material_code: event.target.value as Material })}>{MATERIALS.map((material) => <option key={material}>{material}</option>)}</select></Field>
                <Field label="Filament grams"><Input type="number" min={1} value={editing.filament_grams ?? 0} onChange={(event) => setEditing({ ...editing, filament_grams: Number(event.target.value) })} /></Field>
                <Field label="Print hours"><Input type="number" min={0.1} step="0.1" value={editing.print_hours ?? 0} onChange={(event) => setEditing({ ...editing, print_hours: Number(event.target.value) })} /></Field>
                <Field label="Labor MAD"><Input type="number" min={0} value={editing.labor_cost_mad ?? 0} onChange={(event) => setEditing({ ...editing, labor_cost_mad: Number(event.target.value) })} /></Field>
                <Field label="Packaging MAD"><Input type="number" min={0} value={editing.packaging_cost_mad ?? 0} onChange={(event) => setEditing({ ...editing, packaging_cost_mad: Number(event.target.value) })} /></Field>
                <Field label="Dimensions (mm)"><Input value={editing.dimensions_mm ?? ""} onChange={(event) => setEditing({ ...editing, dimensions_mm: event.target.value })} /></Field>
                <Field label="Compatibility"><Input value={editing.compatibility ?? ""} onChange={(event) => setEditing({ ...editing, compatibility: event.target.value })} /></Field>
                <Field label="Image URL"><Input value={editing.custom_img ?? ""} onChange={(event) => setEditing({ ...editing, custom_img: event.target.value })} /></Field>
                <Field label="Upload image"><Input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setImageFile(event.target.files?.[0] ?? null)} /></Field>
              </div>
              <Field label="Short description (Arabic)"><Input required value={editing.short_desc_ar ?? ""} onChange={(event) => setEditing({ ...editing, short_desc_ar: event.target.value })} /></Field>
              <Field label="Full description (Arabic)"><textarea className="input-control" rows={3} value={editing.full_desc_ar ?? ""} onChange={(event) => setEditing({ ...editing, full_desc_ar: event.target.value })} /></Field>
              <div className="field-grid">
                <Field label="Print test"><select className="input-control" value={editing.test_status} onChange={(event) => setEditing({ ...editing, test_status: event.target.value as Product["test_status"] })}><option value="tested">Tested</option><option value="needs_review">Needs review</option></select></Field>
                <label className="check-field"><input type="checkbox" checked={Boolean(editing.hidden)} onChange={(event) => setEditing({ ...editing, hidden: event.target.checked })} />Hidden from storefront</label>
                <label className="check-field"><input type="checkbox" checked={Boolean(editing.is_customizable)} onChange={(event) => setEditing({ ...editing, is_customizable: event.target.checked })} />Customizable</label>
              </div>
              {computed && <div className="notice">Internal cost: <strong>{computed.internalCost} MAD</strong> · Suggested price: <strong>{computed.price} MAD</strong> · Margin {computed.margin}%</div>}
              {priceError && <div className="notice error">{priceError}</div>}
              <div className="inline-actions"><Button type="submit" disabled={busy || priceBusy || !computed}><Save size={16} />{priceBusy ? "Calculating…" : "Save"}</Button><Button type="button" variant="outline" onClick={() => { setEditing(null); setImageFile(null); }}>Cancel</Button></div>
            </form>
          )}
          <div className="table-wrap"><table className="data-table"><thead><tr><th>SKU / name</th><th>Material</th><th>Price (MAD)</th><th>State</th><th>Quick price</th><th>Actions</th></tr></thead><tbody>
            {products.map((product) => <tr key={product.id}>
              <td><strong>{product.sku}</strong><small className="table-date">{product.name_ar}</small></td>
              <td>{product.material_code}</td>
              <td>{product.price_mad}</td>
              <td>{product.hidden ? "Hidden" : product.is_active ? "Live" : "Inactive"} · {product.test_status}</td>
              <td><div className="inline-actions"><Input className="quick-price-input" type="number" min={45} step={5} value={prices[product.id] ?? product.price_mad} onChange={(event) => setPrices({ ...prices, [product.id]: event.target.value })} /><Button size="sm" variant="outline" onClick={() => void saveQuickPrice(product)}>Save</Button></div></td>
              <td><div className="inline-actions"><Button size="sm" variant="outline" onClick={() => setEditing(product)}>Edit</Button><Button size="sm" variant="outline" onClick={() => void toggleProduct(product)}>{product.hidden ? "Show" : "Hide"}</Button><Button size="sm" variant="ghost" onClick={() => void deleteProduct(product)} aria-label="Delete"><Trash2 size={15} /></Button></div></td>
            </tr>)}
          </tbody></table></div>
        </section>
      )}

      {tab === "orders" && <section className="admin-section"><h2>{lang === "ar" ? "طلبات الزبائن" : lang === "fr" ? "Commandes clients" : "Customer orders"}</h2>{orders.length ? <div className="table-wrap"><table className="data-table"><thead><tr>
        <th>{lang === "ar" ? "الطلب والتفاصيل" : lang === "fr" ? "Commande et détails" : "Order details"}</th>
        <th>{lang === "ar" ? "الزبون والتوصيل" : lang === "fr" ? "Client et livraison" : "Customer and delivery"}</th>
        <th>{lang === "ar" ? "الإجمالي عند الاستلام" : lang === "fr" ? "Total à la livraison" : "COD total"}</th>
        <th>{lang === "ar" ? "حالة الطلب" : lang === "fr" ? "Statut" : "Order status"}</th>
        <th>{lang === "ar" ? "رقم التتبع" : lang === "fr" ? "Numéro de suivi" : "Tracking number"}</th>
        <th>{lang === "ar" ? "الإجراء" : lang === "fr" ? "Action" : "Action"}</th>
      </tr></thead><tbody>
        {orders.map((order) => <tr key={order.id}>
          <td><strong>{order.order_number}</strong><small className="table-date">{new Date(order.created_at).toLocaleString(lang === "ar" ? "ar-MA" : lang === "fr" ? "fr-MA" : "en-US")}</small>
            <details><summary>{lang === "ar" ? "عرض المنتجات والعنوان" : lang === "fr" ? "Voir les articles et l’adresse" : "View items and address"}</summary>
              <p>{order.shipping_address}</p>
              {order.order_items?.map((item) => <small className="table-date" key={item.id}>{item.product_name_ar} × {item.quantity} · {item.selected_material} · {item.selected_color} · {item.unit_price_mad} MAD</small>)}
              {order.customer_notes && <small className="table-date">{lang === "ar" ? "ملاحظة" : lang === "fr" ? "Note" : "Note"}: {order.customer_notes}</small>}
            </details>
          </td>
          <td>{order.customer_name}<small className="table-date">{order.customer_phone}</small><small className="table-date">{order.city}</small></td>
          <td>{order.total_mad} MAD</td>
          <td><select className="select-control" value={order.status} onChange={(event) => void updateOrder(order.id, { status: event.target.value as OrderStatus })}>{ORDER_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[lang][status]}</option>)}</select></td>
          <td><Input defaultValue={order.tracking_number ?? ""} placeholder={lang === "ar" ? "رقم التتبع" : "Tracking #"} onBlur={(event) => { const value = event.target.value.trim(); if (value !== (order.tracking_number ?? "")) void updateOrder(order.id, { tracking_number: value || null }); }} /></td>
          <td>{order.status === "received" && <Button size="sm" onClick={() => void updateOrder(order.id, { status: "confirmed" })}>{lang === "ar" ? "تأكيد الطلب" : lang === "fr" ? "Confirmer" : "Confirm order"}</Button>}</td>
        </tr>)}
      </tbody></table></div> : <div className="empty-state">{lang === "ar" ? "لا توجد طلبات حالياً." : lang === "fr" ? "Aucune commande pour le moment." : "No customer orders yet."}</div>}</section>}

      {tab === "pod" && <section className="admin-section"><h2>Custom print requests</h2><div className="table-wrap"><table className="data-table"><thead><tr><th>Request</th><th>Customer / project</th><th>File</th><th>Quote MAD</th><th>Status</th></tr></thead><tbody>
        {requests.map((request) => <PodRow key={request.id} request={request} onSave={updatePod} onFile={getCustomFile} />)}
      </tbody></table></div></section>}

      {tab === "inventory" && <section className="admin-section inventory-grid">
        <div className="admin-form"><h2>Add filament spool</h2><form className="admin-section" onSubmit={(event) => void createSpool(event)}>
          <Field label="Material"><select className="input-control" value={spoolForm.material_code} onChange={(event) => setSpoolForm({ ...spoolForm, material_code: event.target.value as Material })}>{MATERIALS.map((material) => <option key={material}>{material}</option>)}</select></Field>
          <Field label="Brand"><Input required value={spoolForm.brand} onChange={(event) => setSpoolForm({ ...spoolForm, brand: event.target.value })} /></Field>
          <Field label="Color"><Input required value={spoolForm.color_name} onChange={(event) => setSpoolForm({ ...spoolForm, color_name: event.target.value })} /></Field>
          <div className="field-grid"><Field label="Remaining grams"><Input type="number" min={1} value={spoolForm.remaining_weight_g} onChange={(event) => setSpoolForm({ ...spoolForm, remaining_weight_g: Number(event.target.value) })} /></Field><Field label="Purchase price MAD"><Input type="number" min={0} value={spoolForm.purchase_price_mad} onChange={(event) => setSpoolForm({ ...spoolForm, purchase_price_mad: Number(event.target.value) })} /></Field></div>
          <Button type="submit">Add spool</Button>
        </form></div>
        <div className="admin-form"><h2>Queue print job</h2><form className="admin-section" onSubmit={(event) => void createJob(event)}>
          <Field label="Product / job name"><Input required value={jobForm.product_name} onChange={(event) => setJobForm({ ...jobForm, product_name: event.target.value })} /></Field>
          <div className="field-grid"><Field label="Material"><select className="input-control" value={jobForm.material_code} onChange={(event) => setJobForm({ ...jobForm, material_code: event.target.value as Material, spool_id: "" })}>{MATERIALS.map((material) => <option key={material}>{material}</option>)}</select></Field><Field label="Assign spool"><select className="input-control" value={jobForm.spool_id} onChange={(event) => setJobForm({ ...jobForm, spool_id: event.target.value })}><option value="">Select</option>{spools.filter((spool) => spool.is_active && spool.material_code === jobForm.material_code).map((spool) => <option key={spool.id} value={spool.id}>{spool.brand} · {spool.color_name} · {spool.remaining_weight_g}g</option>)}</select></Field></div>
          <div className="field-grid"><Field label="Estimated grams"><Input type="number" min={1} value={jobForm.estimated_grams} onChange={(event) => setJobForm({ ...jobForm, estimated_grams: Number(event.target.value) })} /></Field><Field label="Estimated hours"><Input type="number" min={0.1} step="0.1" value={jobForm.estimated_hours} onChange={(event) => setJobForm({ ...jobForm, estimated_hours: Number(event.target.value) })} /></Field></div>
          <Button type="submit">Add to queue</Button>
        </form></div>
        <div className="admin-form"><h2>Filament spools</h2>{spools.map((spool) => <div className="summary-line" key={spool.id}><span>{spool.material_code} · {spool.brand} · {spool.color_name}</span><strong>{spool.remaining_weight_g} g</strong></div>)}</div>
        <div className="admin-form"><h2>Print queue · guarded start</h2>{jobs.map((job) => <div className="summary-line" key={job.id}><span>{job.product_name} · {job.status}<small className="table-date">{job.estimated_grams}g / {job.estimated_hours}h</small></span>{job.status === "queued" && <Button size="sm" disabled={!job.filament_spool_id} onClick={() => void startJob(job)}>Start + deduct</Button>}</div>)}</div>
      </section>}

      {tab === "coupons" && <section className="admin-section"><div className="admin-form"><h2>Create coupon</h2><form className="field-grid" onSubmit={(event) => void createCoupon(event)}>
        <Field label="Code"><Input required value={couponForm.code} onChange={(event) => setCouponForm({ ...couponForm, code: event.target.value.toUpperCase() })} /></Field>
        <Field label="Type"><select className="input-control" value={couponForm.discount_type} onChange={(event) => setCouponForm({ ...couponForm, discount_type: event.target.value })}><option value="percent">Percent</option><option value="fixed">Fixed MAD</option></select></Field>
        <Field label="Discount value"><Input type="number" min={1} value={couponForm.discount_value} onChange={(event) => setCouponForm({ ...couponForm, discount_value: Number(event.target.value) })} /></Field>
        <Field label="Minimum order MAD"><Input type="number" min={0} value={couponForm.min_order_mad} onChange={(event) => setCouponForm({ ...couponForm, min_order_mad: Number(event.target.value) })} /></Field>
        <Field label="Max uses (blank unlimited)"><Input type="number" min={1} value={couponForm.max_uses} onChange={(event) => setCouponForm({ ...couponForm, max_uses: event.target.value })} /></Field>
        <Button type="submit">Create coupon</Button>
      </form></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Code</th><th>Discount</th><th>Uses</th><th>Active</th></tr></thead><tbody>{coupons.map((coupon) => <tr key={coupon.id}><td>{coupon.code}</td><td>{coupon.discount_value}{coupon.discount_type === "percent" ? "%" : " MAD"}</td><td>{coupon.used_count}{coupon.max_uses == null ? "" : ` / ${coupon.max_uses}`}</td><td>{coupon.is_active ? "Yes" : "No"}</td></tr>)}</tbody></table></div></section>}

      {tab === "settings" && <section className="admin-section">
        <form className="admin-form admin-section" onSubmit={(event) => void saveSettings(event)}>
          <h2>Store and shipping settings</h2>
          <Field label="Arabic hero title"><Input value={heroAr} onChange={(event) => setHeroAr(event.target.value)} maxLength={180} /></Field>
          <Field label="French hero title"><Input value={heroFr} onChange={(event) => setHeroFr(event.target.value)} maxLength={180} /></Field>
          <Field label="English hero title"><Input value={heroEn} onChange={(event) => setHeroEn(event.target.value)} maxLength={180} /></Field>
          <Field label="WhatsApp number (international digits)"><Input required value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} /></Field>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>City</th><th>Delivery MAD</th><th>Free over MAD</th></tr></thead><tbody>
            {zones.map((zone, index) => <tr key={zone.id ?? zone.city_ar}><td>{zone.city_ar} / {zone.city_fr}</td><td><Input type="number" min={0} value={zone.shipping_fee_mad} onChange={(event) => setZones(zones.map((item, i) => i === index ? { ...item, shipping_fee_mad: Number(event.target.value) } : item))} /></td><td><Input type="number" min={0} value={zone.free_shipping_threshold_mad} onChange={(event) => setZones(zones.map((item, i) => i === index ? { ...item, free_shipping_threshold_mad: Number(event.target.value) } : item))} /></td></tr>)}
          </tbody></table></div>
          <Button type="submit">Save settings</Button>
        </form>
        <form className="admin-form" onSubmit={(event) => void changePassword(event)}><h2>Change account password</h2><Field label="New password"><Input required type="password" minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></Field><Button type="submit">Change password</Button></form>
      </section>}
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="field-label">{label}{children}</label>;
}

function PodRow({ request, onSave, onFile }: {
  request: PodRequest;
  onSave: (request: PodRequest, status: string, quoted: string) => Promise<void>;
  onFile: (path: string | null) => void;
}) {
  const [status, setStatus] = useState(request.status);
  const [quoted, setQuoted] = useState(request.quoted_price_mad == null ? "" : String(request.quoted_price_mad));
  return <tr>
    <td>{request.request_number}</td>
    <td>{request.customer_name} · {request.customer_phone}<small className="table-date">{request.project_description}</small></td>
    <td>{request.file_path ? <Button size="sm" variant="outline" onClick={() => onFile(request.file_path)}>Download</Button> : "—"}</td>
    <td><Input type="number" min={0} value={quoted} onChange={(event) => setQuoted(event.target.value)} /></td>
    <td><div className="inline-actions"><select className="select-control" value={status} onChange={(event) => setStatus(event.target.value)}>{["pending", "under_review", "quoted", "accepted", "rejected", "completed"].map((item) => <option key={item}>{item}</option>)}</select><Button size="sm" onClick={() => void onSave(request, status, quoted)}>Save</Button></div></td>
  </tr>;
}
