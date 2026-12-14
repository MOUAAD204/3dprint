import { Moon, PackageSearch, Shapes, ShoppingBag, Sun, UserRound, Printer, Store } from "lucide-react";
import { Link } from "react-router-dom";
import type { Language } from "../types";
import { Button } from "./ui/button";

interface Props {
  lang: Language;
  setLang: (lang: Language) => void;
  dark: boolean;
  setDark: (dark: boolean) => void;
  cartCount: number;
  openCart: () => void;
  isSignedIn: boolean;
  isAdmin: boolean;
  t: Record<string, string>;
}

export function SiteHeader({ lang, setLang, dark, setDark, cartCount, openCart, isSignedIn, isAdmin, t }: Props) {
  return (
    <header className="site-header">
      <div className="container nav-bar">
        <Link to="/" className="brand-mark" aria-label="Print3D home">
          <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" />
          <span dir="ltr">Print<span>3D</span></span>
        </Link>
        <nav className="nav-links" aria-label="Main navigation">
          <Link to="/">
            <Store className="nav-link-icon" aria-hidden="true" />
            <span>{t.store}</span>
          </Link>
          <Link to="/#catalog">
            <Shapes className="nav-link-icon" aria-hidden="true" />
            <span>{t.categories}</span>
          </Link>
          <Link to="/custom">
            <Printer className="nav-link-icon" aria-hidden="true" />
            <span>{t.custom}</span>
          </Link>
          <Link to="/track">
            <PackageSearch className="nav-link-icon" aria-hidden="true" />
            <span>{t.tracking}</span>
          </Link>
        </nav>
        <div className="nav-actions">
          <select
            className="language-select"
            aria-label="Language"
            value={lang}
            onChange={(event) => setLang(event.target.value as Language)}
          >
            <option value="ar">العربية</option>
            <option value="fr">FR</option>
            <option value="en">EN</option>
          </select>
          <button className="icon-button" type="button" onClick={() => setDark(!dark)} aria-label={dark ? "Light mode" : "Dark mode"}>
            {dark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <Link className="icon-button" to="/account" aria-label={isSignedIn ? t.account : t.signIn}>
            <UserRound size={18} />
          </Link>
          {isAdmin && <Link className="icon-button admin-nav" to="/admin/orders" aria-label={t.admin}>⚙</Link>}
          <Button className="cart-trigger" size="icon" variant="outline" type="button" onClick={openCart} aria-label={`${t.cart} (${cartCount})`}>
            <ShoppingBag size={18} />
            <span className="cart-count">{cartCount}</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
