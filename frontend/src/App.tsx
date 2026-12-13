import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Route, Routes, useNavigate } from "react-router-dom";
import {
  Heart, MessageCircle, Printer, Search, ShieldCheck, Sparkles, Truck,
} from "lucide-react";
import seedProducts from "./data/products.json";
import { SiteHeader } from "./components/SiteHeader";
import { Button } from "./components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "./components/ui/dialog";
import { Input } from "./components/ui/input";
import { assetUrl } from "./lib/assets";
import { CATEGORY_LABELS, COPY } from "./lib/i18n";
import { supabase } from "./lib/supabase";
import type { CartLine, Language, OrderSummary, Product, ShippingZone, StoreSettings } from "./types";
import { TrackPage } from "./pages/TrackPage";
import { AccountPage } from "./pages/AccountPage";
import { CustomRequestPage } from "./pages/CustomRequestPage";
import { AdminPage } from "./pages/AdminPage";
import { AuthPanel } from "./pages/AuthPanel";

const defaultZones: ShippingZone[] = [
  { city_ar: "الدار البيضاء", city_fr: "Casablanca", city_en: "Casablanca", shipping_fee_mad: 30, free_shipping_threshold_mad: 450, estimated_days: "1-2", is_active: true },
  { city_ar: "الرباط", city_fr: "Rabat", city_en: "Rabat", shipping_fee_mad: 30, free_shipping_threshold_mad: 450, estimated_days: "1-2", is_active: true },
  { city_ar: "سلا", city_fr: "Salé", city_en: "Sale", shipping_fee_mad: 30, free_shipping_threshold_mad: 450, estimated_days: "1-2", is_active: true },
  { city_ar: "فاس", city_fr: "Fès", city_en: "Fez", shipping_fee_mad: 35, free_shipping_threshold_mad: 450, estimated_days: "2-3", is_active: true },
  { city_ar: "مكناس", city_fr: "Meknès", city_en: "Meknes", shipping_fee_mad: 35, free_shipping_threshold_mad: 450, estimated_days: "2-3", is_active: true },
  { city_ar: "طنجة", city_fr: "Tanger", city_en: "Tangier", shipping_fee_mad: 35, free_shipping_threshold_mad: 450, estimated_days: "2-3", is_active: true },
  { city_ar: "تطوان", city_fr: "Tétouan", city_en: "Tetouan", shipping_fee_mad: 35, free_shipping_threshold_mad: 450, estimated_days: "2-3", is_active: true },
  { city_ar: "مراكش", city_fr: "Marrakech", city_en: "Marrakech", shipping_fee_mad: 40, free_shipping_threshold_mad: 450, estimated_days: "2-4", is_active: true },
  { city_ar: "أكادير", city_fr: "Agadir", city_en: "Agadir", shipping_fee_mad: 45, free_shipping_threshold_mad: 450, estimated_days: "3-4", is_active: true },
  { city_ar: "مدن أخرى", city_fr: "Autres villes", city_en: "Other cities", shipping_fee_mad: 50, free_shipping_threshold_mad: 450, estimated_days: "3-5", is_active: true },
];

const defaultSettings: StoreSettings = {
  whatsapp_number: "212609628369",
  free_shipping_threshold_mad: 450,
  hero_title_ar: "أفكارك تتحوّل إلى منتجات ملموسة",
  hero_title_fr: "Vos idées prennent forme",
  hero_title_en: "Turn ideas into real objects",
};

const fallbackProducts: Product[] = (seedProducts as unknown as Array<Record<string, unknown>>).map((product, index) =>
  safeProduct({
    ...product,
    id: String(product.sku ?? index),
    custom_img: product.custom_img || `/p3d-${String(index + 1).padStart(3, "0")}.webp`,
    hidden: false,
    is_active: true,
  }),
);

const colors = [
  { name: "أسود", hex: "#171717" },
  { name: "أبيض", hex: "#f8fafc" },
  { name: "تركواز", hex: "#14b8a6" },
  { name: "رمادي", hex: "#64748b" },
  { name: "أزرق", hex: "#2563eb" },
];

function money(value: number, language: Language) {
  const locale = language === "ar" ? "ar-MA" : language === "fr" ? "fr-MA" : "en-US";
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(value))} MAD`;
}

function lineUnitPrice(price: number, size: CartLine["size"]) {
  return size === "large" ? Math.ceil((price * 1.25) / 5) * 5 : price;
}

function productTitle(product: Product) {
  // The source catalog has verified Arabic names only; keep these names rather than invent translations.
  return product.name_ar;
}

function safeProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    sku: String(row.sku ?? ""),
    slug: String(row.slug ?? row.sku ?? ""),
    name_ar: String(row.name_ar ?? ""),
    name_fr: String(row.name_fr ?? row.name_ar ?? ""),
    name_en: String(row.name_en ?? row.name_ar ?? ""),
    category_slug: String(row.category_slug ?? ""),
    short_desc_ar: String(row.short_desc_ar ?? ""),
    full_desc_ar: String(row.full_desc_ar ?? row.short_desc_ar ?? ""),
    material_code: (row.material_code ?? "PLA") as Product["material_code"],
    filament_grams: Number(row.filament_grams ?? 0),
    print_hours: Number(row.print_hours ?? 0),
    dimensions_mm: String(row.dimensions_mm ?? ""),
    price_mad: Number(row.price_mad ?? 0),
    internal_cost: row.internal_cost == null ? row.internal_cost_mad == null ? undefined : Number(row.internal_cost_mad) : Number(row.internal_cost),
    labor_cost_mad: row.labor_cost_mad == null ? undefined : Number(row.labor_cost_mad),
    packaging_cost_mad: row.packaging_cost_mad == null ? undefined : Number(row.packaging_cost_mad),
    prep_days: Number(row.prep_days ?? 2),
    compatibility: row.compatibility == null ? undefined : String(row.compatibility),
    test_status: row.test_status === "tested" ? "tested" : "needs_review",
    is_customizable: row.is_customizable === true || row.is_customizable === "true",
    custom_img: row.custom_img == null ? null : String(row.custom_img),
    hidden: Boolean(row.hidden),
    is_active: row.is_active !== false,
  };
}

function App() {
  const navigate = useNavigate();
  const [lang, setLang] = useState<Language>(() => (localStorage.getItem("print3d-lang") as Language) || "ar");
  const [dark, setDark] = useState(() => localStorage.getItem("print3d-theme") === "dark");
  const [user, setUser] = useState<{ id: string; email?: string; phone?: string } | null>(null);
  const [profile, setProfile] = useState<{ full_name?: string; phone?: string; city?: string } | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [passwordRecoveryOpen, setPasswordRecoveryOpen] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [products, setProducts] = useState<Product[]>(fallbackProducts);
  const [zones, setZones] = useState<ShippingZone[]>(defaultZones);
  const [settings, setSettings] = useState<StoreSettings>(defaultSettings);
  const [cart, setCart] = useState<CartLine[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("print3d-cart-v1") ?? "[]") as Array<{ id: string; quantity: number; material?: string; color?: string; size?: "standard" | "large" }>;
      return saved.flatMap((line) => {
        const product = fallbackProducts.find((item) => item.id === line.id || item.sku === line.id);
        return product ? [{ product, quantity: Math.max(1, line.quantity), material: product.material_code, color: line.color || "أسود", size: line.size || "standard" }] : [];
      });
    } catch { return []; }
  });
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem("print3d-favorites-v1") ?? "[]") as string[]); } catch { return new Set(); }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [sort, setSort] = useState("featured");
  const [coupon, setCoupon] = useState("");
  const [discount, setDiscount] = useState(0);
  const [couponMessage, setCouponMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [notice, setNotice] = useState("");
  const [newOrder, setNewOrder] = useState<OrderSummary | null>(null);
  const [orderWhatsAppMessage, setOrderWhatsAppMessage] = useState("");
  const [checkout, setCheckout] = useState({ customer_name: "", customer_phone: "", city: "", shipping_address: "", customer_notes: "" });

  const t = COPY[lang];
  const isRtl = lang === "ar";
  const subTotal = useMemo(() => cart.reduce((total, line) => total + lineUnitPrice(line.product.price_mad, line.size) * line.quantity, 0), [cart]);
  const selectedZone = zones.find((zone) => zone.city_ar === checkout.city || zone.city_fr === checkout.city || zone.city_en === checkout.city) ?? zones[zones.length - 1];
  const shipping = subTotal >= (selectedZone?.free_shipping_threshold_mad ?? settings.free_shipping_threshold_mad) ? 0 : (selectedZone?.shipping_fee_mad ?? 50);
  const total = Math.max(0, subTotal - discount + shipping);
  const cartCount = cart.reduce((count, line) => count + line.quantity, 0);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl ? "rtl" : "ltr";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("print3d-lang", lang);
    localStorage.setItem("print3d-theme", dark ? "dark" : "light");
  }, [lang, dark, isRtl]);

  useEffect(() => {
    localStorage.setItem("print3d-cart-v1", JSON.stringify(cart.map((line) => ({
      id: line.product.id, quantity: line.quantity, material: line.material, color: line.color, size: line.size,
    }))));
  }, [cart]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;
    const loadAuth = async (id: string | null) => {
      if (!id) {
        if (active) { setUser(null); setProfile(null); setIsAdmin(false); }
        return;
      }
      const { data: userData } = await client.auth.getUser();
      if (!active || !userData.user) return;
      setUser({ id: userData.user.id, email: userData.user.email, phone: userData.user.phone });
      const [{ data: profileData }, { data: roleData, error: roleError }] = await Promise.all([
        client.from("profiles").select("full_name,phone,city").eq("id", id).maybeSingle(),
        client.from("profiles").select("roles(name)").eq("id", id).maybeSingle(),
      ]);
      if (!active) return;
      setProfile(profileData ?? null);
      if (!roleError) {
        const relation = roleData?.roles;
        const role = Array.isArray(relation) ? relation[0] : relation;
        setIsAdmin((role as { name?: string } | null)?.name === "admin");
      }
      if (profileData || userData.user.phone || userData.user.email) {
        setCheckout((current) => ({
          ...current,
          customer_name: current.customer_name || profileData?.full_name || String(userData.user.user_metadata.full_name ?? ""),
          customer_phone: current.customer_phone || profileData?.phone || userData.user.phone || "",
          city: current.city || profileData?.city || "",
        }));
      }
    };
    void client.auth.getSession().then(({ data }) => loadAuth(data.session?.user.id ?? null));
    if (new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") {
      setPasswordRecoveryOpen(true);
    }
    const { data: authListener } = client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") setPasswordRecoveryOpen(true);
      void loadAuth(session?.user.id ?? null);
    });
    return () => { active = false; authListener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadStore() {
      if (!supabase) return;
      const [{ data: catalog, error: catalogError }, { data: zoneData }, { data: settingsData }] = await Promise.all([
        supabase.from("public_products_view").select("*").order("sku"),
        supabase.from("shipping_zones").select("id,city_ar,city_fr,city_en,shipping_fee_mad,free_shipping_threshold_mad,estimated_days,is_active").eq("is_active", true),
        supabase.from("store_settings").select("key,value").eq("is_public", true),
      ]);
      if (!active) return;
      if (!catalogError && catalog?.length) {
        setProducts(catalog.map((row) => safeProduct(row as unknown as Record<string, unknown>)));
      } else if (catalogError) {
        setNotice(t.catalogReadOnly);
      }
      if (zoneData?.length) setZones(zoneData as ShippingZone[]);
      if (settingsData?.length) {
        const values = Object.fromEntries(settingsData.map((item) => [item.key, item.value])) as Record<string, unknown>;
        setSettings((current) => ({
          whatsapp_number: String(values.whatsapp_number ?? current.whatsapp_number),
          free_shipping_threshold_mad: Number(values.free_shipping_threshold_mad ?? current.free_shipping_threshold_mad),
          hero_title_ar: String(values.hero_title_ar ?? current.hero_title_ar),
          hero_title_fr: String(values.hero_title_fr ?? current.hero_title_fr),
          hero_title_en: String(values.hero_title_en ?? current.hero_title_en),
        }));
      }
    }
    void loadStore().catch((error: unknown) => setNotice(error instanceof Error ? error.message : t.error));
    return () => { active = false; };
  }, [t.error]);

  useEffect(() => {
    if (!user || !supabase) {
      localStorage.setItem("print3d-favorites-v1", JSON.stringify([...favorites]));
      return;
    }
    let active = true;
    void supabase.from("favorites").select("product_id").eq("user_id", user.id).then(({ data, error }) => {
      if (active && !error && data) setFavorites(new Set(data.map((row) => row.product_id)));
    });
    return () => { active = false; };
  }, [user?.id]);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }, []);

  function addToCart(product: Product) {
    setCart((current) => {
      const exists = current.find((line) => line.product.id === product.id);
      if (exists) return current.map((line) => line.product.id === product.id ? { ...line, quantity: Math.min(99, line.quantity + 1) } : line);
      return [...current, { product, quantity: 1, material: product.material_code, color: "أسود", size: "standard" }];
    });
    notify(lang === "ar" ? "أُضيف المنتج إلى السلة" : lang === "fr" ? "Produit ajouté au panier" : "Added to cart");
  }

  function changeQuantity(productId: string, delta: number) {
    setCart((current) => current
      .map((line) => line.product.id === productId ? { ...line, quantity: Math.max(0, Math.min(99, line.quantity + delta)) } : line)
      .filter((line) => line.quantity > 0));
  }

  function changeLine(productId: string, field: "color" | "size", value: string) {
    setCart((current) => current.map((line) => line.product.id === productId ? { ...line, [field]: value } as CartLine : line));
  }

  async function toggleFavorite(productId: string) {
    const wasFavorite = favorites.has(productId);
    setFavorites((current) => {
      const next = new Set(current);
      if (wasFavorite) next.delete(productId); else next.add(productId);
      return next;
    });
    if (user && supabase) {
      const result = wasFavorite
        ? await supabase.from("favorites").delete().eq("user_id", user.id).eq("product_id", productId)
        : await supabase.from("favorites").insert({ user_id: user.id, product_id: productId });
      if (result.error) notify(result.error.message);
    }
  }

  async function applyCoupon() {
    if (!supabase) { setCouponMessage(t.configuration); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("validate_coupon", { p_code: coupon, p_subtotal: subTotal });
    setBusy(false);
    if (error) { setCouponMessage(error.message); return; }
    if (data?.valid) {
      setDiscount(Number(data.discount_mad));
      setCouponMessage(`${t.discount}: ${money(Number(data.discount_mad), lang)}`);
    } else {
      setDiscount(0);
      setCouponMessage(lang === "ar" ? "رمز الخصم غير صالح لهذا الطلب." : lang === "fr" ? "Code promo non valide pour cette commande." : "This code is not valid for this order.");
    }
  }

  async function placeOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) { setNotice(t.configuration); return; }
    if (!cart.length) return;
    setBusy(true);
    const waWindow = window.open("about:blank", "_blank");
    try {
      const { data, error } = await supabase.functions.invoke("create-order", {
        body: {
          ...checkout,
          coupon_code: coupon || null,
          items: cart.map((line) => ({
            product_id: line.product.id,
            quantity: line.quantity,
            selected_material: line.material,
            selected_color: line.color,
            selected_size: line.size,
          })),
        },
      });
      if (error) {
        let message = error.message;
        if ("context" in error && error.context instanceof Response) {
          const responseBody = await error.context.clone().json().catch(() => null);
          if (responseBody && typeof responseBody.error === "string") message = responseBody.error;
        }
        throw new Error(message);
      }
      if (!data) throw new Error(t.error);
      const order = data as OrderSummary;
      setNewOrder(order);
      setCart([]);
      setDiscount(0);
      setCoupon("");
      setCheckoutMode(false);
      const lines = (order.items ?? []).map((item) =>
        `• ${item.product_name_ar} × ${item.quantity} | ${item.selected_material}, ${item.selected_color} | ${money(item.unit_price_mad, lang)}`,
      );
      const message = [
        "طلب Print3D جديد",
        `رقم الطلب: ${order.order_number}`,
        `الاسم: ${order.customer_name}`,
        `الهاتف: ${order.customer_phone}`,
        `المدينة: ${order.city}`,
        `العنوان: ${order.shipping_address}`,
        "",
        ...lines,
        "",
        `المجموع: ${money(order.subtotal_mad, lang)}`,
        `التوصيل: ${order.shipping_fee_mad ? money(order.shipping_fee_mad, lang) : "مجاني"}`,
        `الخصم: ${money(order.discount_mad, lang)}`,
        `الإجمالي عند الاستلام: ${money(order.total_mad, lang)}`,
      ].join("\n");
      setOrderWhatsAppMessage(message);
      const wa = `https://wa.me/${settings.whatsapp_number}?text=${encodeURIComponent(message)}`;
      if (waWindow) waWindow.location.href = wa;
      else window.open(wa, "_blank", "noopener,noreferrer");
      notify(t.orderSuccess);
    } catch (error) {
      waWindow?.close();
      setNotice(error instanceof Error ? error.message : t.error);
    } finally {
      setBusy(false);
    }
  }

  async function updateRecoveredPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || recoveryPassword.length < 8) return;
    setRecoveryBusy(true);
    const { error } = await supabase.auth.updateUser({ password: recoveryPassword });
    setRecoveryBusy(false);
    if (error) { notify(error.message); return; }
    setPasswordRecoveryOpen(false);
    setRecoveryPassword("");
    window.history.replaceState({}, document.title, `${window.location.pathname}${window.location.search}`);
    notify(lang === "ar" ? "تم تحديث كلمة المرور." : lang === "fr" ? "Mot de passe mis à jour." : "Password updated.");
  }

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const filtered = products.filter((product) =>
      (category === "all" || product.category_slug === category) &&
      (!onlyFavorites || favorites.has(product.id)) &&
      (!query || `${product.name_ar} ${product.sku} ${product.compatibility ?? ""} ${CATEGORY_LABELS[lang][product.category_slug] ?? ""}`.toLocaleLowerCase().includes(query)),
    );
    if (sort === "low") filtered.sort((a, b) => a.price_mad - b.price_mad);
    if (sort === "high") filtered.sort((a, b) => b.price_mad - a.price_mad);
    if (sort === "name") filtered.sort((a, b) => a.name_ar.localeCompare(b.name_ar));
    return filtered;
  }, [products, search, category, onlyFavorites, favorites, sort, lang]);

  const whatsappHref = `https://wa.me/${settings.whatsapp_number}`;

  return (
    <div className="page-shell" dir={isRtl ? "rtl" : "ltr"}>
      <SiteHeader
        lang={lang}
        setLang={setLang}
        dark={dark}
        setDark={setDark}
        cartCount={cartCount}
        openCart={() => { setCheckoutMode(false); setCartOpen(true); }}
        isSignedIn={Boolean(user)}
        isAdmin={isAdmin}
        t={t}
      />
      {notice && (
        <div className="container" style={{ paddingTop: 14 }}>
          <div className="notice" role="status">{notice}</div>
        </div>
      )}
      <Routes>
        <Route
          path="/"
          element={
            <main>
              <section className="hero">
                <div className="container hero-inner">
                  <div className="hero-copy">
                    <span className="eyebrow">{t.heroEyebrow}</span>
                    <h1>{lang === "ar" ? settings.hero_title_ar : lang === "fr" ? settings.hero_title_fr : settings.hero_title_en}</h1>
                    <p>{t.heroBody}</p>
                    <div className="hero-actions">
                      <Button asChild><Link to="/#catalog">{t.browse}</Link></Button>
                      <Button asChild variant="outline"><Link to="/custom" style={{ color: "white", borderColor: "rgba(255,255,255,.35)" }}>{t.customCta}</Link></Button>
                    </div>
                  </div>
                  <div className="hero-art" aria-hidden="true">
                    <img src={assetUrl("/hero.webp")} alt="" fetchPriority="high" />
                  </div>
                </div>
              </section>

              <section className="container trust-row" aria-label="Store details">
                <div className="trust-item"><span className="trust-icon"><Printer size={20} /></span><span><strong>{t.buildCapacity}</strong><small>{t.buildCapacityNote}</small></span></div>
                <div className="trust-item"><span className="trust-icon"><ShieldCheck size={20} /></span><span><strong>{t.cod}</strong><small>{t.codNote}</small></span></div>
                <div className="trust-item"><span className="trust-icon"><Truck size={20} /></span><span><strong>{t.freeShipping} {money(settings.free_shipping_threshold_mad, lang)}</strong><small>{t.shippingNote}</small></span></div>
                <div className="trust-item"><span className="trust-icon"><Sparkles size={20} /></span><span><strong>PLA · PLA+ · PETG · ASA · ABS · TPU</strong><small>{t.materialOptions}</small></span></div>
              </section>

              <section className="container section" id="catalog">
                <div className="section-heading">
                  <div><span className="section-kicker">{t.categories}</span><h2>{t.catalog}</h2></div>
                  <div className="catalog-toolbar">
                    <label className="search-box">
                      <Search size={18} />
                      <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t.search} aria-label={t.search} />
                    </label>
                    <select className="select-control" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort products">
                      <option value="featured">{lang === "ar" ? "الترتيب الافتراضي" : lang === "fr" ? "Ordre par défaut" : "Featured"}</option>
                      <option value="low">{lang === "ar" ? "السعر: الأقل أولاً" : lang === "fr" ? "Prix croissant" : "Price: low to high"}</option>
                      <option value="high">{lang === "ar" ? "السعر: الأعلى أولاً" : lang === "fr" ? "Prix décroissant" : "Price: high to low"}</option>
                      <option value="name">{lang === "ar" ? "الاسم" : lang === "fr" ? "Nom" : "Name"}</option>
                    </select>
                    <Button variant={onlyFavorites ? "default" : "outline"} size="sm" onClick={() => setOnlyFavorites(!onlyFavorites)}>
                      <Heart size={15} /> {t.favorites}
                    </Button>
                  </div>
                </div>
                <div className="category-strip">
                  <button className="category-chip" aria-pressed={category === "all"} onClick={() => setCategory("all")}>{t.all}</button>
                  {Object.entries(CATEGORY_LABELS[lang]).map(([slug, label]) => (
                    <button className="category-chip" key={slug} aria-pressed={category === slug} onClick={() => setCategory(slug)}>{label}</button>
                  ))}
                </div>
                {filteredProducts.length ? (
                  <div className="product-grid">
                    {filteredProducts.map((product) => (
                      <article className="product-card" key={product.id}>
                        <div className="product-image-wrap">
                          <button className={`favorite-button ${favorites.has(product.id) ? "active" : ""}`} onClick={() => void toggleFavorite(product.id)} aria-label={t.favorites} aria-pressed={favorites.has(product.id)}>
                            <Heart size={17} fill={favorites.has(product.id) ? "currentColor" : "none"} />
                          </button>
                          <button className={`test-badge ${product.test_status === "needs_review" ? "review" : ""}`} onClick={() => setDetailProduct(product)}>
                            {product.test_status === "tested" ? t.tested : t.needs_review}
                          </button>
                          <button className="image-detail-button" type="button" onClick={() => setDetailProduct(product)} aria-label={t.details}>
                            <img className="product-image" src={assetUrl(product.custom_img)} loading="lazy" alt={productTitle(product)} onError={(event) => { event.currentTarget.src = assetUrl("/hero.webp"); }} />
                          </button>
                        </div>
                        <div className="product-body">
                          <span className="product-category">{CATEGORY_LABELS[lang][product.category_slug] ?? product.category_slug}</span>
                          <h3 className="product-title" lang="ar">{productTitle(product)}</h3>
                          <div className="product-meta">
                            <span>{product.material_code}</span>
                            <span>·</span>
                            <span>{product.sku}</span>
                            {product.compatibility && <><span>·</span><span>{product.compatibility}</span></>}
                          </div>
                          <div className="product-price-row">
                            <span className="price">{money(product.price_mad, lang)} <small>· {t.madeToOrder}</small></span>
                            <Button className="product-add" size="sm" onClick={() => addToCart(product)}>{t.add}</Button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : <div className="empty-state">{t.noResults}</div>}
                <p className="small-muted" style={{ marginTop: 18 }}>{t.safetyNote}</p>
              </section>

              <section className="custom-section">
                <div className="container section custom-layout">
                  <div className="custom-copy">
                    <span className="section-kicker">{t.custom}</span>
                    <h2 className="page-title">{t.customTitle}</h2>
                    <p>{t.customIntro}</p>
                    <ul className="small-muted">
                      <li>{t.buildNote}</li>
                      <li>{t.materialOptions}: PLA · PLA+ · PETG · ASA · ABS · TPU.</li>
                      <li>{t.safetyNote}</li>
                    </ul>
                    <Button asChild><Link to="/custom">{t.customCta}</Link></Button>
                  </div>
                  <div className="custom-preview">
                    <img src={assetUrl("/print3d-intro-v3.webp")} loading="lazy" alt="استوديو Print3D" />
                  </div>
                </div>
              </section>
            </main>
          }
        />
        <Route path="/track" element={<TrackPage lang={lang} t={t} whatsappNumber={settings.whatsapp_number} />} />
        <Route path="/account" element={<AccountPage lang={lang} t={t} user={user} profile={profile} notify={notify} />} />
        <Route path="/custom" element={<CustomRequestPage lang={lang} t={t} user={user} onAuth={() => setAuthOpen(true)} notify={notify} />} />
        <Route path="/admin" element={<AdminPage lang={lang} user={user} isAdmin={isAdmin} notify={notify} products={products} onProductsChanged={setProducts} />} />
        <Route path="/admin/orders" element={<AdminPage lang={lang} user={user} isAdmin={isAdmin} initialTab="orders" notify={notify} products={products} onProductsChanged={setProducts} />} />
        <Route path="*" element={<main className="container page-main"><h1 className="page-title">{t.noResults}</h1><Button asChild><Link to="/">{t.back}</Link></Button></main>} />
      </Routes>

      <footer className="footer">
        <div className="container footer-inner">
          <div>
            <Link to="/" className="brand-mark"><img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" /><span dir="ltr">Print<span>3D</span></span></Link>
            <p>{t.footerDescription}</p>
          </div>
          <div><h3>{t.store}</h3><p><Link to="/#catalog">{t.categories}</Link><br /><Link to="/custom">{t.custom}</Link><br /><Link to="/track">{t.tracking}</Link><br /><Link to="/admin">{lang === "ar" ? "دخول مدير الموقع" : lang === "fr" ? "Connexion administrateur" : "Store owner sign in"}</Link></p></div>
          <div><h3>{t.cod}</h3><p>Morocco · MAD<br /><a href={whatsappHref} dir="ltr" target="_blank" rel="noreferrer">0609628369</a><br /><a href={whatsappHref} target="_blank" rel="noreferrer">{t.contactLabel}</a></p></div>
        </div>
        <div className="container footer-bottom">© {new Date().getFullYear()} Print3D · تصنيع حسب الطلب · COD</div>
      </footer>
      <a className="whatsapp-float" href={whatsappHref} target="_blank" rel="noreferrer" aria-label="WhatsApp">
        <MessageCircle size={26} />
      </a>

      <Dialog open={cartOpen} onOpenChange={(open) => { setCartOpen(open); if (!open) setCheckoutMode(false); }}>
        <DialogContent>
          <DialogTitle className="dialog-heading">{newOrder ? t.orderSuccess : checkoutMode ? t.checkout : t.cart}</DialogTitle>
          {newOrder ? (
            <div className="admin-section">
              <div className="notice success"><strong>{newOrder.order_number}</strong><br />{money(newOrder.total_mad, lang)} · {t.cod}</div>
              <Button asChild><a target="_blank" rel="noreferrer" href={`https://wa.me/${settings.whatsapp_number}?text=${encodeURIComponent(orderWhatsAppMessage)}`}><MessageCircle size={17} />{t.sendWhatsApp}</a></Button>
              <Button variant="outline" onClick={() => { setNewOrder(null); setCartOpen(false); navigate(`/track?order=${encodeURIComponent(newOrder.order_number)}&phone=${encodeURIComponent(newOrder.customer_phone)}`); }}>{t.track}</Button>
            </div>
          ) : cart.length === 0 ? (
            <div className="empty-state">{t.emptyCart}</div>
          ) : (
            <>
              {!checkoutMode ? (
                <div className="admin-section">
                  <div className="cart-lines">
                    {cart.map((line) => (
                      <div className="cart-line" key={line.product.id}>
                        <img src={assetUrl(line.product.custom_img)} alt="" />
                        <div>
                          <h4 lang="ar">{productTitle(line.product)}</h4>
                          <div className="product-meta">{money(lineUnitPrice(line.product.price_mad, line.size) * line.quantity, lang)}</div>
                          <div className="field-grid" style={{ marginTop: 7 }}>
                            <span className="select-control" aria-label={t.material}>{line.material}</span>
                            <select className="select-control" value={line.color} onChange={(event) => changeLine(line.product.id, "color", event.target.value)}>
                              {colors.map((color) => <option key={color.name} value={color.name}>{color.name}</option>)}
                            </select>
                          </div>
                          <select className="select-control" style={{ marginTop: 7 }} value={line.size} onChange={(event) => changeLine(line.product.id, "size", event.target.value)}>
                            <option value="standard">{t.standard}</option><option value="large">{t.large}</option>
                          </select>
                        </div>
                        <div className="qty-control">
                          <button type="button" onClick={() => changeQuantity(line.product.id, -1)} aria-label="decrease">−</button>
                          <strong>{line.quantity}</strong>
                          <button type="button" onClick={() => changeQuantity(line.product.id, 1)} aria-label="increase">+</button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <label className="field-label">{t.promoCode}
                    <div className="inline-actions"><Input value={coupon} onChange={(event) => setCoupon(event.target.value.toUpperCase())} placeholder="MARHABA10" /><Button variant="secondary" type="button" onClick={() => void applyCoupon()} disabled={busy}>{t.apply}</Button></div>
                  </label>
                  {couponMessage && <span className="small-muted">{couponMessage}</span>}
                  <div className="cart-summary">
                    <SummaryLine label={t.subtotal} value={money(subTotal, lang)} />
                    <SummaryLine label={t.shipping} value={shipping ? money(shipping, lang) : "مجاني"} />
                    {discount > 0 && <SummaryLine label={t.discount} value={`− ${money(discount, lang)}`} />}
                    <SummaryLine label={t.total} value={money(total, lang)} total />
                  </div>
                  <Button onClick={() => setCheckoutMode(true)}>{t.checkout}</Button>
                </div>
              ) : (
                <form className="checkout-form" onSubmit={(event) => void placeOrder(event)}>
                  <div className="notice">{t.cod}. لا يُخصم أي مبلغ إلكترونياً؛ أكد تفاصيل طلبك عبر واتساب.</div>
                  <label className="field-label">{t.name}<Input required value={checkout.customer_name} onChange={(event) => setCheckout({ ...checkout, customer_name: event.target.value })} maxLength={100} /></label>
                  <div className="field-grid">
                    <label className="field-label">{t.phone}<Input required type="tel" value={checkout.customer_phone} onChange={(event) => setCheckout({ ...checkout, customer_phone: event.target.value })} maxLength={30} /></label>
                    <label className="field-label">{t.city}
                      <select className="input-control" required value={checkout.city} onChange={(event) => setCheckout({ ...checkout, city: event.target.value })}>
                        <option value="">—</option>
                        {zones.map((zone) => <option key={zone.city_ar} value={zone.city_ar}>{lang === "ar" ? zone.city_ar : lang === "fr" ? zone.city_fr : zone.city_en}</option>)}
                      </select>
                    </label>
                  </div>
                  <label className="field-label">{t.address}<Input required value={checkout.shipping_address} onChange={(event) => setCheckout({ ...checkout, shipping_address: event.target.value })} maxLength={300} /></label>
                  <label className="field-label">{t.notes}<textarea className="input-control" rows={2} maxLength={500} value={checkout.customer_notes} onChange={(event) => setCheckout({ ...checkout, customer_notes: event.target.value })} /></label>
                  <div className="cart-summary">
                    <SummaryLine label={t.total} value={money(total, lang)} total />
                  </div>
                  {notice && <div className="notice error">{notice}</div>}
                  <Button type="submit" disabled={busy}>{busy ? t.loading : t.confirmOrder}</Button>
                  <Button variant="ghost" type="button" onClick={() => setCheckoutMode(false)}>{t.back}</Button>
                </form>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detailProduct)} onOpenChange={(open) => { if (!open) setDetailProduct(null); }}>
        <DialogContent>
          {detailProduct && <>
            <DialogTitle className="dialog-heading" lang="ar">{productTitle(detailProduct)}</DialogTitle>
            <img src={assetUrl(detailProduct.custom_img)} alt="" loading="lazy" style={{ width: "100%", maxHeight: 270, objectFit: "cover", borderRadius: 16, marginBottom: 15 }} />
            <p>{detailProduct.full_desc_ar}</p>
            <div className="product-meta"><span>{CATEGORY_LABELS[lang][detailProduct.category_slug]}</span><span>·</span><span>{detailProduct.material_code}</span><span>·</span><span>{detailProduct.dimensions_mm}</span></div>
            {detailProduct.compatibility && <p className="small-muted">{detailProduct.compatibility}</p>}
            <div className="product-price-row"><strong className="price">{money(detailProduct.price_mad, lang)}</strong><Button onClick={() => { addToCart(detailProduct); setDetailProduct(null); }}>{t.add}</Button></div>
          </>}
        </DialogContent>
      </Dialog>

      <Dialog open={authOpen} onOpenChange={setAuthOpen}>
        <DialogContent>
          <DialogTitle className="dialog-heading">{t.signIn}</DialogTitle>
          <AuthPanel lang={lang} t={t} onDone={() => setAuthOpen(false)} notify={notify} />
        </DialogContent>
      </Dialog>
      <Dialog open={passwordRecoveryOpen} onOpenChange={setPasswordRecoveryOpen}>
        <DialogContent>
          <DialogTitle className="dialog-heading">{lang === "ar" ? "تعيين كلمة مرور جديدة" : lang === "fr" ? "Définir un nouveau mot de passe" : "Set a new password"}</DialogTitle>
          <form className="auth-form" onSubmit={(event) => void updateRecoveredPassword(event)}>
            <label className="field-label">{lang === "ar" ? "كلمة المرور الجديدة" : lang === "fr" ? "Nouveau mot de passe" : "New password"}
              <Input required type="password" autoComplete="new-password" minLength={8} value={recoveryPassword} onChange={(event) => setRecoveryPassword(event.target.value)} />
            </label>
            <Button type="submit" disabled={recoveryBusy}>{recoveryBusy ? t.loading : lang === "ar" ? "حفظ كلمة المرور" : lang === "fr" ? "Enregistrer le mot de passe" : "Save password"}</Button>
          </form>
        </DialogContent>
      </Dialog>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function SummaryLine({ label, value, total = false }: { label: string; value: string; total?: boolean }) {
  return <div className={`summary-line ${total ? "total-line" : ""}`}><span>{label}</span><span>{value}</span></div>;
}

export default App;
