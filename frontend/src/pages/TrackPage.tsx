import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MessageCircle, PackageCheck } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { supabase } from "../lib/supabase";
import type { Language, OrderTracking } from "../types";

const stages = ["received", "confirmed", "designing", "queued_for_print", "printing", "quality_check", "packing", "shipped", "delivered"];
const stageNames: Record<Language, Record<string, string>> = {
  ar: { received: "استلام الطلب", confirmed: "تأكيد الطلب", designing: "مراجعة التصميم", queued_for_print: "في قائمة الطباعة", printing: "قيد الطباعة", quality_check: "مراقبة الجودة", packing: "التغليف", shipped: "تم الشحن", delivered: "تم التسليم", cancelled: "ملغي" },
  fr: { received: "Commande reçue", confirmed: "Commande confirmée", designing: "Vérification du modèle", queued_for_print: "En attente d'impression", printing: "Impression", quality_check: "Contrôle qualité", packing: "Emballage", shipped: "Expédiée", delivered: "Livrée", cancelled: "Annulée" },
  en: { received: "Order received", confirmed: "Confirmed", designing: "Design review", queued_for_print: "Queued for print", printing: "Printing", quality_check: "Quality check", packing: "Packing", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" },
};

function asTracking(value: unknown): OrderTracking | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.status !== "string" || typeof row.order_number !== "string") return null;
  return row as unknown as OrderTracking;
}

export function TrackPage({ lang, t, whatsappNumber }: { lang: Language; t: Record<string, string>; whatsappNumber: string }) {
  const [params] = useSearchParams();
  const [orderNumber, setOrderNumber] = useState(params.get("order") ?? "");
  const [phone, setPhone] = useState(params.get("phone") ?? "");
  const [order, setOrder] = useState<OrderTracking | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function lookup(event?: React.FormEvent) {
    event?.preventDefault();
    if (!supabase) { setError(t.configuration); return; }
    setBusy(true);
    setError("");
    setOrder(null);
    const { data, error: lookupError } = await supabase.rpc("get_order_tracking", {
      p_order_number: orderNumber.trim(),
      p_phone: phone.trim(),
    });
    setBusy(false);
    if (lookupError) { setError(lookupError.message); return; }
    const result = asTracking(data);
    if (!result) { setError(lang === "ar" ? "لم نعثر على طلب بهذه البيانات." : lang === "fr" ? "Aucune commande trouvée avec ces informations." : "No order found with those details."); return; }
    setOrder(result);
  }

  useEffect(() => {
    if (params.get("order") && params.get("phone")) void lookup();
    // Load once from the URL after mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentIndex = stages.indexOf(order?.status ?? "");
  return (
    <main className="container page-main">
      <div className="page-heading">
        <span className="section-kicker">{t.tracking}</span>
        <h1 className="page-title">{t.track}</h1>
      </div>
      <form className="track-form" onSubmit={(event) => void lookup(event)}>
        <label className="field-label">{t.orderNumber}<Input required value={orderNumber} onChange={(event) => setOrderNumber(event.target.value)} placeholder="P3D-YYMMDD-XXXXXX" /></label>
        <label className="field-label">{t.phone}<Input required type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
        <Button type="submit" disabled={busy}>{busy ? t.loading : t.lookup}</Button>
      </form>
      {error && <div className="notice error" style={{ marginTop: 16 }}>{error}</div>}
      {order && (
        <section className="track-result">
          <div className="track-order-head">
            <div><span className="section-kicker">{order.order_number}</span><h2>{stageNames[lang][order.status] ?? order.status}</h2></div>
            <PackageCheck size={30} />
          </div>
          {order.status === "cancelled" ? (
            <div className="notice error">{stageNames[lang].cancelled}</div>
          ) : (
            <div className="timeline">
              {stages.map((stage, index) => (
                <div className={`timeline-stage ${index <= currentIndex ? "done" : ""} ${index === currentIndex ? "current" : ""}`} key={stage}>
                  <span className="timeline-dot" />
                  <span>{stageNames[lang][stage]}</span>
                </div>
              ))}
            </div>
          )}
          {order.tracking_number && <div className="notice">{lang === "ar" ? "رقم التتبع" : lang === "fr" ? "Numéro de suivi" : "Tracking number"}: <strong>{order.tracking_number}</strong></div>}
          {order.status_history?.length ? (
            <div className="admin-section">
              <h3>{lang === "ar" ? "سجل تحديثات الطلب" : lang === "fr" ? "Historique de la commande" : "Order update history"}</h3>
              {order.status_history.map((event, index) => (
                <div className="summary-line" key={`${event.status}-${event.created_at}-${index}`}>
                  <span>{stageNames[lang][event.status] ?? event.status}</span>
                  <small className="table-date">{new Date(event.created_at).toLocaleString(lang === "ar" ? "ar-MA" : lang === "fr" ? "fr-MA" : "en-US")}</small>
                </div>
              ))}
            </div>
          ) : null}
          <div className="cart-summary">
            {(order.items ?? []).map((item, index) => (
              <div className="summary-line" key={`${item.product_name_ar}-${index}`}><span>{item.product_name_ar} × {item.quantity} · {item.selected_material} · {item.selected_color}</span><span>{item.unit_price_mad} MAD</span></div>
            ))}
            <div className="summary-line total-line"><span>{t.total}</span><span>{order.total_mad} MAD</span></div>
          </div>
          <Button asChild><a href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent([
            `Print3D ${order.order_number}`,
            ...(order.items ?? []).map((item) => `${item.product_name_ar} × ${item.quantity} · ${item.selected_material} · ${item.selected_color}`),
            `${t.total}: ${order.total_mad} MAD`,
          ].join("\n"))}`} target="_blank" rel="noreferrer"><MessageCircle size={17} />{t.sendWhatsApp}</a></Button>
        </section>
      )}
    </main>
  );
}
