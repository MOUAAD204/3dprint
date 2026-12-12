import { useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { supabase } from "../lib/supabase";
import type { Language, Material } from "../types";

const materials: Material[] = ["PLA", "PLA+", "PETG", "ASA", "ABS", "TPU"];

export function CustomRequestPage({
  lang, t, user, onAuth, notify,
}: {
  lang: Language;
  t: Record<string, string>;
  user: { id: string; email?: string; phone?: string } | null;
  onAuth: () => void;
  notify: (message: string) => void;
}) {
  const [values, setValues] = useState({
    customer_name: "", customer_phone: "", city: "", project_description: "",
    dimensions_mm: "", material_code: "PLA" as Material, color_name: "أسود", quantity: 1,
  });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) { onAuth(); return; }
    if (!supabase) { notify(t.configuration); return; }
    setBusy(true);
    try {
      let filePath: string | null = null;
      if (file) {
        const extension = file.name.split(".").pop()?.toLowerCase();
        if (!extension || !["stl", "3mf"].includes(extension)) throw new Error(
          lang === "ar" ? "يُقبل ملف STL أو 3MF فقط." : lang === "fr" ? "Seuls les fichiers STL ou 3MF sont acceptés." : "Only STL or 3MF files are accepted.",
        );
        if (file.size > 50 * 1024 * 1024) throw new Error(
          lang === "ar" ? "الحد الأقصى لحجم الملف هو 50 MB." : lang === "fr" ? "La taille maximale du fichier est de 50 Mo." : "Maximum file size is 50 MB.",
        );
        const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("custom-stl-files").upload(path, file, {
          contentType: file.type || "application/octet-stream",
          upsert: false,
        });
        if (uploadError) throw uploadError;
        filePath = path;
      }

      const requestNumber = `POD-${new Date().toISOString().slice(2, 10).replaceAll("-", "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      const { error } = await supabase.from("custom_pod_requests").insert({
        request_number: requestNumber,
        user_id: user.id,
        ...values,
        customer_name: values.customer_name.trim(),
        customer_phone: values.customer_phone.trim(),
        project_description: values.project_description.trim(),
        dimensions_mm: values.dimensions_mm.trim(),
        file_path: filePath,
      });
      if (error) throw error;
      setSubmitted(requestNumber);
      setFile(null);
      notify(lang === "ar" ? "تم إرسال طلب عرض السعر." : lang === "fr" ? "Demande de devis envoyée." : "Quote request submitted.");
    } catch (error) {
      const message = error instanceof Error ? error.message : t.error;
      notify(message);
    } finally { setBusy(false); }
  }

  return (
    <main className="container page-main">
      <div className="page-heading">
        <span className="section-kicker">{t.custom}</span>
        <h1 className="page-title">{t.customTitle}</h1>
        <p className="small-muted">{lang === "ar" ? "ارفع ملف STL أو 3MF للمراجعة، أو اشرح الفكرة والأبعاد. سنراجع الملف ونقدم عرضاً قبل التصنيع." : lang === "fr" ? "Envoyez un fichier STL ou 3MF ou décrivez le projet et ses dimensions. Nous vérifierons le fichier et fournirons un devis avant la fabrication." : "Upload an STL or 3MF file, or describe the idea and dimensions. We will review it and quote before production."}</p>
      </div>
      {!user && (
        <div className="notice" style={{ maxWidth: 700, marginBottom: 16 }}>
          {lang === "ar" ? "يلزم تسجيل الدخول لحفظ الطلب ورفع الملفات بأمان." : lang === "fr" ? "Connectez-vous pour enregistrer la demande et envoyer le fichier en sécurité." : "Sign in to save your request and upload files securely."}
          <Button size="sm" style={{ marginInlineStart: 10 }} onClick={onAuth}>{t.signIn}</Button>
        </div>
      )}
      {submitted ? (
        <div className="notice success" style={{ maxWidth: 700 }}>
          {lang === "ar" ? "تم استلام طلبك. رقم الطلب:" : lang === "fr" ? "Demande reçue. Référence :" : "Request received. Reference:"} <strong>{submitted}</strong>
        </div>
      ) : (
        <form className="custom-form" onSubmit={(event) => void submit(event)}>
          <div className="field-grid">
            <label className="field-label">{t.name}<Input required value={values.customer_name} onChange={(event) => setValues({ ...values, customer_name: event.target.value })} maxLength={100} /></label>
            <label className="field-label">{t.phone}<Input required type="tel" value={values.customer_phone || user?.phone || ""} onChange={(event) => setValues({ ...values, customer_phone: event.target.value })} maxLength={30} /></label>
          </div>
          <div className="field-grid">
            <label className="field-label">{t.city}<Input required value={values.city} onChange={(event) => setValues({ ...values, city: event.target.value })} maxLength={100} /></label>
            <label className="field-label">{t.dimensions}<Input required value={values.dimensions_mm} onChange={(event) => setValues({ ...values, dimensions_mm: event.target.value })} placeholder="120 × 80 × 35 mm" maxLength={120} /></label>
          </div>
          <label className="field-label">{t.description}<textarea className="input-control" required rows={5} maxLength={3000} value={values.project_description} onChange={(event) => setValues({ ...values, project_description: event.target.value })} /></label>
          <div className="field-grid">
            <label className="field-label">{t.material}
              <select className="input-control" value={values.material_code} onChange={(event) => setValues({ ...values, material_code: event.target.value as Material })}>
                {materials.map((material) => <option key={material} value={material}>{material}</option>)}
              </select>
            </label>
            <label className="field-label">{t.color}<Input required value={values.color_name} onChange={(event) => setValues({ ...values, color_name: event.target.value })} maxLength={60} /></label>
          </div>
          <div className="field-grid">
            <label className="field-label">{t.quantity}<Input type="number" min={1} max={100} required value={values.quantity} onChange={(event) => setValues({ ...values, quantity: Number(event.target.value) })} /></label>
            <label className="field-label">{t.uploadFile}
              <Input type="file" accept=".stl,.3mf,model/stl,model/3mf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
              <small className="small-muted">STL / 3MF · 50 MB max</small>
            </label>
          </div>
          <div className="notice">{lang === "ar" ? "مساحة البناء القصوى 256 × 256 × 256 مم أو قطع قابلة للتجميع. لا تُقبل القطع الميكانيكية الحرجة للسلامة." : lang === "fr" ? "Volume maximal de 256 × 256 × 256 mm ou assemblage modulaire. Les pièces mécaniques critiques pour la sécurité ne sont pas acceptées." : "Maximum build volume is 256 × 256 × 256 mm or modular assembly. Safety-critical mechanical parts are not accepted."}</div>
          <Button type="submit" disabled={busy}>{busy ? t.loading : t.submitQuote}</Button>
        </form>
      )}
    </main>
  );
}
