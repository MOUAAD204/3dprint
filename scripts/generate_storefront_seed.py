import csv
import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "data" / "Print3D_catalog_100.csv"
OUTPUT = ROOT / "supabase" / "seed_storefront.sql"
JSON_OUTPUT = ROOT / "frontend" / "src" / "data" / "products.json"
MATERIAL_COSTS = {
    "PLA": 250,
    "PLA+": 260,
    "PETG": 280,
    "ABS": 280,
    "ASA": 300,
    "TPU": 350,
}
CATEGORIES = {
    "car-accessories": ("إكسسوارات السيارات", "Accessoires auto", "Car accessories", 1),
    "home-decor": ("ديكور المنزل", "Décoration maison", "Home decor", 2),
    "office-organization": ("تنظيم المكتب", "Organisation du bureau", "Office organization", 3),
    "gifts-personalized": ("الهدايا والمنتجات الشخصية", "Cadeaux personnalisés", "Personalized gifts", 4),
    "lamps-lighting": ("المصابيح والإضاءة", "Lampes et éclairage", "Lamps and lighting", 5),
    "phone-accessories": ("إكسسوارات الهواتف", "Accessoires téléphoniques", "Phone accessories", 6),
    "gaming-accessories": ("إكسسوارات الألعاب", "Accessoires gaming", "Gaming accessories", 7),
    "tools-repair": ("أدوات التنظيم والإصلاح", "Outils et réparation", "Tools and repair", 8),
    "educational-toys": ("الألعاب التعليمية", "Jouets éducatifs", "Educational toys", 9),
    "plant-accessories": ("إكسسوارات النباتات", "Accessoires pour plantes", "Plant accessories", 10),
    "pet-accessories": ("إكسسوارات الحيوانات الأليفة", "Accessoires pour animaux", "Pet accessories", 11),
}


def quote(value):
    return "'" + str(value).replace("'", "''") + "'"


def boolean(value):
    return "true" if str(value).lower() == "true" else "false"


def parse_boolean(value):
    return str(value).lower() == "true"


def main():
    with SOURCE.open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    if len(rows) != 100:
        raise SystemExit(f"Expected 100 products, received {len(rows)}")
    legacy_catalog = json.loads((ROOT / "data" / "catalog_250.json").read_text(encoding="utf-8"))
    legacy_skus = {product["sku"] for product in legacy_catalog}
    storefront_skus = {row["sku"] for row in rows}
    retired_skus = sorted(legacy_skus - storefront_skus)

    products = []
    for row in rows:
        material = row["material"]
        if material not in MATERIAL_COSTS:
            raise SystemExit(f"Unsupported material in {row['sku']}: {material}")
        grams = float(row["grams"])
        hours = float(row["hours"])
        material_cost = grams * MATERIAL_COSTS[material] / 1000 * 1.15
        machine_cost = hours * 4
        labor_cost = float(row["labor_cost"])
        packaging_cost = float(row["packing_cost"])
        internal_cost = material_cost + machine_cost + labor_cost + packaging_cost
        price = math.ceil(max(45, internal_cost / 0.45) / 5) * 5
        safe_text = " ".join(
            row.get(field, "") for field in ("name_ar", "full_desc_ar", "compatibility")
        ).lower()
        if re.search(r"\b(brake|steering|seatbelt)\b|فرامل|مقود|حزام أمان", safe_text):
            raise SystemExit(f"Safety-critical product needs review: {row['sku']}")
        products.append(
            {
                "sku": row["sku"],
                "slug": row["sku"].lower(),
                "name_ar": row["name_ar"],
                "name_fr": row["name_fr"],
                "name_en": row["name_en"],
                "category_slug": row["category_slug"],
                "short_desc_ar": row["short_desc_ar"],
                "full_desc_ar": row["full_desc_ar"],
                "material_code": material,
                "filament_grams": grams,
                "print_hours": hours,
                "dimensions_mm": row["dimensions_mm"],
                "price_mad": price,
                "internal_cost": round(internal_cost, 2),
                "internal_cost_mad": round(internal_cost, 2),
                "estimated_profit_mad": round(price - internal_cost, 2),
                "labor_cost_mad": labor_cost,
                "packaging_cost_mad": packaging_cost,
                "prep_days": int(row["prep_days"]),
                "compatibility": row.get("compatibility", ""),
                "test_status": "tested" if row["print_test_status"] == "tested" else "needs_review",
                "is_customizable": parse_boolean(row["customizable"]),
                "custom_img": f"/{row['sku'].lower()}.webp",
            }
        )

    if len({item["sku"] for item in products}) != 100:
        raise SystemExit("Duplicate SKU in source catalog")
    if {item["category_slug"] for item in products} != set(CATEGORIES):
        raise SystemExit("The 100-product seed must cover all 11 categories")

    JSON_OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    public_products = [
        {
            key: value
            for key, value in product.items()
            if key not in {
                "filament_grams",
                "print_hours",
                "internal_cost",
                "internal_cost_mad",
                "estimated_profit_mad",
                "labor_cost_mad",
                "packaging_cost_mad",
            }
        }
        for product in products
    ]
    JSON_OUTPUT.write_text(
        json.dumps(public_products, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    statements = [
        "-- Generated by scripts/generate_storefront_seed.py from data/Print3D_catalog_100.csv",
        "INSERT INTO public.categories (slug, name_ar, name_fr, name_en, sort_order, is_active) VALUES",
    ]
    category_values = []
    for slug, (name_ar, name_fr, name_en, sort_order) in CATEGORIES.items():
        category_values.append(
            f"({quote(slug)}, {quote(name_ar)}, {quote(name_fr)}, {quote(name_en)}, {sort_order}, true)"
        )
    statements.append(",\n".join(category_values))
    statements.append(
        "ON CONFLICT (slug) DO UPDATE SET name_ar = EXCLUDED.name_ar, name_fr = EXCLUDED.name_fr, "
        "name_en = EXCLUDED.name_en, sort_order = EXCLUDED.sort_order, is_active = true;"
    )
    statements.append("")
    statements.append(
        "INSERT INTO public.materials (code, name_ar, name_fr, name_en, cost_per_kg_mad, waste_percent, is_active) VALUES"
    )
    material_labels = {
        "PLA": ("PLA", "PLA", "PLA"),
        "PLA+": ("PLA+", "PLA+", "PLA+"),
        "PETG": ("PETG", "PETG", "PETG"),
        "ABS": ("ABS", "ABS", "ABS"),
        "ASA": ("ASA", "ASA", "ASA"),
        "TPU": ("TPU", "TPU", "TPU"),
    }
    statements.append(
        ",\n".join(
            f"({quote(code)}, {quote(labels[0])}, {quote(labels[1])}, {quote(labels[2])}, {cost:.2f}, 15.00, true)"
            for code, labels in material_labels.items()
            for cost in [MATERIAL_COSTS[code]]
        )
    )
    statements.append(
        "ON CONFLICT (code) DO UPDATE SET cost_per_kg_mad = EXCLUDED.cost_per_kg_mad, "
        "waste_percent = EXCLUDED.waste_percent, is_active = true;"
    )
    statements.append("")
    columns = list(products[0])
    statements.append(
        "INSERT INTO public.products (" + ", ".join(columns) + ", hidden, is_active) VALUES"
    )
    product_values = []
    for item in products:
        values = []
        for key in columns:
            value = item[key]
            if value is None:
                values.append("NULL")
            elif isinstance(value, bool):
                values.append(boolean(value))
            elif isinstance(value, (float, int)):
                values.append(str(value))
            else:
                values.append(quote(value))
        product_values.append("(" + ", ".join(values + ["false", "true"]) + ")")
    statements.append(",\n".join(product_values))
    statements.append(
        "ON CONFLICT (sku) DO UPDATE SET "
        + ", ".join(f"{column} = EXCLUDED.{column}" for column in columns if column != "sku")
        + ", hidden = false, is_active = true;"
    )
    statements.append("")
    if retired_skus:
        statements.append(
            "UPDATE public.products SET is_active = false WHERE sku IN (\n"
            + ",\n".join(quote(sku) for sku in retired_skus)
            + ");"
        )
        statements.append("")
    statements.append(
        "INSERT INTO public.coupons (code, discount_type, discount_value, min_order_mad, is_active) "
        "VALUES ('MARHABA10', 'percent', 10, 100, true) "
        "ON CONFLICT (code) DO UPDATE SET discount_type = EXCLUDED.discount_type, "
        "discount_value = EXCLUDED.discount_value, min_order_mad = EXCLUDED.min_order_mad, is_active = true;"
    )
    statements.append("")
    statements.append(
        "INSERT INTO public.shipping_zones (city_ar, city_fr, city_en, shipping_fee_mad, "
        "estimated_days, free_shipping_threshold_mad, is_active) VALUES"
    )
    shipping = [
        ("الدار البيضاء", "Casablanca", "Casablanca", 30, "1-2"),
        ("الرباط", "Rabat", "Rabat", 30, "1-2"),
        ("سلا", "Salé", "Sale", 30, "1-2"),
        ("فاس", "Fès", "Fez", 35, "2-3"),
        ("مكناس", "Meknès", "Meknes", 35, "2-3"),
        ("طنجة", "Tanger", "Tangier", 35, "2-3"),
        ("تطوان", "Tétouan", "Tetouan", 35, "2-3"),
        ("مراكش", "Marrakech", "Marrakech", 40, "2-4"),
        ("أكادير", "Agadir", "Agadir", 45, "3-4"),
        ("مدن أخرى", "Autres villes", "Other cities", 50, "3-5"),
    ]
    statements.append(
        ",\n".join(
            f"({quote(ar)}, {quote(fr)}, {quote(en)}, {fee}, {quote(days)}, 450, true)"
            for ar, fr, en, fee, days in shipping
        )
    )
    statements.append(
        "ON CONFLICT (city_ar) DO UPDATE SET city_fr = EXCLUDED.city_fr, city_en = EXCLUDED.city_en, "
        "shipping_fee_mad = EXCLUDED.shipping_fee_mad, estimated_days = EXCLUDED.estimated_days, "
        "free_shipping_threshold_mad = EXCLUDED.free_shipping_threshold_mad, is_active = true;"
    )
    statements.append("")
    statements.append(
        "INSERT INTO public.store_settings (key, value, is_public) VALUES "
        "('whatsapp_number', '\"212609628369\"'::jsonb, true), "
        "('currency', '\"MAD\"'::jsonb, true), "
        "('free_shipping_threshold_mad', '450'::jsonb, true), "
        "('payment_method', '\"cod\"'::jsonb, true), "
        "('hero_title_ar', '\"أفكارك تتحوّل إلى منتجات ملموسة\"'::jsonb, true), "
        "('hero_title_fr', '\"Vos idées deviennent des objets réels\"'::jsonb, true), "
        "('hero_title_en', '\"Turn your ideas into real objects\"'::jsonb, true) "
        "ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, is_public = EXCLUDED.is_public;"
    )
    OUTPUT.write_text("\n".join(statements) + "\n", encoding="utf-8")
    print(f"Wrote {len(products)} products in {len(CATEGORIES)} categories")


if __name__ == "__main__":
    main()
