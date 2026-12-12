import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LogOut, UserRound } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { supabase } from "../lib/supabase";
import type { Language, OrderStatus } from "../types";
import { AuthPanel } from "./AuthPanel";

interface AccountOrder {
  id: string;
  order_number: string;
  status: OrderStatus;
  total_mad: number;
  created_at: string;
}

export function AccountPage({
  lang, t, user, profile, notify,
}: {
  lang: Language;
  t: Record<string, string>;
  user: { id: string; email?: string; phone?: string } | null;
  profile: { full_name?: string; phone?: string; city?: string } | null;
  notify: (message: string) => void;
}) {
  const [orders, setOrders] = useState<AccountOrder[]>([]);
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [city, setCity] = useState(profile?.city ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setFullName(profile?.full_name ?? "");
    setPhone(profile?.phone ?? "");
    setCity(profile?.city ?? "");
  }, [profile]);

  useEffect(() => {
    if (!user || !supabase) return;
    let active = true;
    void supabase.from("orders").select("id,order_number,status,total_mad,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(50)
      .then(({ data, error }) => {
        if (active && !error) setOrders((data ?? []) as AccountOrder[]);
        if (error) notify(error.message);
      });
    return () => { active = false; };
  }, [user?.id, notify]);

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user) return;
    setBusy(true);
    const { error } = await supabase.from("profiles").update({ full_name: fullName.trim(), phone: phone.trim(), city: city.trim() }).eq("id", user.id);
    setBusy(false);
    notify(error ? error.message : (lang === "ar" ? "تم حفظ الملف الشخصي." : lang === "fr" ? "Profil enregistré." : "Profile saved."));
  }

  async function logout() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) notify(error.message);
  }

  if (!user) {
    return (
      <main className="container page-main">
        <div className="page-heading"><span className="section-kicker">{t.account}</span><h1 className="page-title">{t.signIn}</h1></div>
        <div className="account-card">
          <p>{lang === "ar" ? "سجّل الدخول للاطلاع على طلباتك وحفظ بيانات التوصيل." : lang === "fr" ? "Connectez-vous pour voir vos commandes et enregistrer vos coordonnées." : "Sign in to see your orders and save delivery details."}</p>
          <AuthPanel lang={lang} t={t} notify={notify} />
        </div>
      </main>
    );
  }

  return (
    <main className="container page-main">
      <div className="page-heading">
        <span className="section-kicker">{t.account}</span>
        <h1 className="page-title">{t.profile}</h1>
      </div>
      <div className="account-layout">
        <section className="account-card">
          <h2><UserRound size={20} /> {t.profile}</h2>
          <form className="admin-section" onSubmit={(event) => void saveProfile(event)}>
            <label className="field-label">{t.name}<Input required value={fullName} onChange={(event) => setFullName(event.target.value)} maxLength={100} /></label>
            <label className="field-label">{t.phone}<Input value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={30} /></label>
            <label className="field-label">{t.city}<Input value={city} onChange={(event) => setCity(event.target.value)} maxLength={100} /></label>
            <div className="product-meta">{user.email ?? user.phone}</div>
            <Button type="submit" disabled={busy}>{busy ? t.loading : t.save}</Button>
          </form>
          <Button variant="outline" onClick={() => void logout()}><LogOut size={17} />{t.logout}</Button>
        </section>
        <section className="account-card">
          <h2>{t.orderHistory}</h2>
          {orders.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>{t.orderNumber}</th><th>{t.total}</th><th>{lang === "ar" ? "الحالة" : lang === "fr" ? "Statut" : "Status"}</th><th></th></tr></thead><tbody>
            {orders.map((order) => <tr key={order.id}><td>{order.order_number}<small className="table-date">{new Date(order.created_at).toLocaleDateString()}</small></td><td>{order.total_mad} MAD</td><td>{order.status}</td><td><Button asChild size="sm" variant="outline"><Link to={`/track?order=${encodeURIComponent(order.order_number)}&phone=${encodeURIComponent(phone || user.phone || "")}`}>{t.track}</Link></Button></td></tr>)}
          </tbody></table></div> : <div className="empty-state">{lang === "ar" ? "لا توجد طلبات مرتبطة بالحساب بعد." : lang === "fr" ? "Aucune commande associée au compte." : "No orders linked to this account yet."}</div>}
        </section>
      </div>
    </main>
  );
}
