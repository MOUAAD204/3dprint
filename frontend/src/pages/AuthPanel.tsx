import { useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { supabase } from "../lib/supabase";
import type { Language } from "../types";

function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("00212")) return `+${digits.slice(2)}`;
  if (digits.startsWith("212")) return `+${digits}`;
  if (digits.startsWith("0")) return `+212${digits.slice(1)}`;
  return `+212${digits}`;
}

export function AuthPanel({ lang, t, onDone, notify }: {
  lang: Language;
  t: Record<string, string>;
  onDone?: () => void;
  notify: (message: string) => void;
}) {
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [identity, setIdentity] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) { setMessage(t.configuration); return; }
    setBusy(true);
    setMessage("");
    const isEmail = identity.includes("@");
    const identityValue = isEmail ? { email: identity.trim() } : { phone: normalizePhone(identity) };
    const phone = isEmail ? undefined : normalizePhone(identity);
    try {
      if (mode === "reset") {
        if (!isEmail) {
          setMessage(lang === "ar" ? "أدخل البريد الإلكتروني لاستعادة كلمة المرور." : lang === "fr" ? "Saisissez votre e-mail pour réinitialiser le mot de passe." : "Enter your email to reset your password.");
          return;
        }
        const redirectTo = new URL(`${import.meta.env.BASE_URL}account`, window.location.origin).toString();
        const { error } = await supabase.auth.resetPasswordForEmail(identity.trim(), { redirectTo });
        if (error) throw error;
        setMessage(lang === "ar" ? "إذا كان الحساب موجودًا، فسيصلك رابط استعادة كلمة المرور." : lang === "fr" ? "Si le compte existe, un lien de réinitialisation vous sera envoyé." : "If the account exists, a password reset link will be sent.");
        return;
      }
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          ...identityValue,
          password,
          options: {
            data: { full_name: fullName.trim(), phone },
            emailRedirectTo: new URL(`${import.meta.env.BASE_URL}account`, window.location.origin).toString(),
          },
        });
        if (error) throw error;
        if (!data.session) {
          setMessage(lang === "ar" ? "تحقق من بريدك أو هاتفك لإكمال التسجيل." : lang === "fr" ? "Vérifiez votre e-mail ou téléphone pour confirmer le compte." : "Check your email or phone to confirm the account.");
        } else onDone?.();
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          ...identityValue,
          password,
        });
        if (error) throw error;
        onDone?.();
      }
    } catch (error) {
      const text = error instanceof Error ? error.message : t.error;
      setMessage(text);
      notify(text);
    } finally { setBusy(false); }
  }

  return (
    <>
      <div className="auth-switch">
        <Button size="sm" variant={mode === "signin" ? "default" : "outline"} onClick={() => setMode("signin")}>{t.signIn}</Button>
        <Button size="sm" variant={mode === "signup" ? "default" : "outline"} onClick={() => setMode("signup")}>{t.signUp}</Button>
      </div>
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        {mode === "signup" && <label className="field-label">{t.name}<Input required value={fullName} onChange={(event) => setFullName(event.target.value)} maxLength={100} /></label>}
        <label className="field-label">{t.emailPhone}<Input required autoComplete="username" value={identity} onChange={(event) => setIdentity(event.target.value)} /></label>
        {mode !== "reset" && <label className="field-label">{t.password}<Input required type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} /></label>}
        {mode === "signin" && <Button type="button" size="sm" variant="outline" onClick={() => { setMessage(""); setMode("reset"); }}>{lang === "ar" ? "نسيت كلمة المرور؟" : lang === "fr" ? "Mot de passe oublié ?" : "Forgot password?"}</Button>}
        {message && <div className="notice">{message}</div>}
        <Button type="submit" disabled={busy}>{busy ? t.loading : mode === "signin" ? t.signIn : mode === "signup" ? t.signUp : lang === "ar" ? "إرسال رابط الاستعادة" : lang === "fr" ? "Envoyer le lien de réinitialisation" : "Send reset link"}</Button>
      </form>
    </>
  );
}
