import csv
import json
import math
import re
from collections import Counter
from pathlib import Path

root = Path(__file__).resolve().parent.parent
catalog_path = root / "data" / "catalog_250.json"
with catalog_path.open(encoding="utf-8") as f:
    products = json.load(f)

assert len(products) == 250, f"Expected 250 products, got {len(products)}"
assert len(set(p["sku"] for p in products)) == 250, "Duplicate SKUs detected"
assert len(set(p["name_ar"] for p in products)) == 250, "Duplicate Arabic product names detected"

expected_counts = {
    "إكسسوارات السيارات": 40,
    "ديكور المنزل": 35,
    "تنظيم المكتب": 30,
    "الهدايا والمنتجات الشخصية": 30,
    "المصابيح والإضاءة": 25,
    "إكسسوارات الهواتف": 20,
    "إكسسوارات Gaming": 20,
    "أدوات التنظيم والإصلاح": 20,
    "الألعاب التعليمية": 15,
    "إكسسوارات النباتات": 10,
    "إكسسوارات الحيوانات الأليفة": 5,
}

actual_counts = Counter(p["category_ar"] for p in products)
for cat, expected in expected_counts.items():
    assert actual_counts[cat] == expected, f"{cat}: expected {expected}, got {actual_counts[cat]}"

for p in products:
    assert p["price"] >= 45, f"{p['sku']} below minimum order price"
    assert p["profit"] > 0, f"{p['sku']} has non-positive profit"
    assert p["margin"] >= 45, f"{p['sku']} margin too low: {p['margin']}"

storefront_path = root / "frontend" / "src" / "data" / "products.json"
with storefront_path.open(encoding="utf-8") as f:
    storefront_products = json.load(f)
seed_sql = (root / "supabase" / "seed_storefront.sql").read_text(encoding="utf-8")
commerce_migration = (root / "supabase" / "migrations" / "003_storefront_commerce.sql").read_text(encoding="utf-8")
with (root / "data" / "Print3D_catalog_100.csv").open(encoding="utf-8-sig", newline="") as f:
    source_products = {row["sku"]: row for row in csv.DictReader(f)}

assert len(storefront_products) == 100, f"Expected 100 storefront products, got {len(storefront_products)}"
assert len({p["sku"] for p in storefront_products}) == 100, "Duplicate storefront SKUs detected"
assert len({p["category_slug"] for p in storefront_products}) == 11, "Storefront catalog must cover 11 categories"
assert 'DROP POLICY IF EXISTS "Admins full access on products" ON public.products;' in commerce_migration, \
    "Storefront migration must remove the legacy products policy that reads profiles as anon"
product_insert = seed_sql.split("INSERT INTO public.products (", 1)[1].split(") VALUES", 1)[0]
assert "internal_cost_mad" in product_insert and "estimated_profit_mad" in product_insert, \
    "Storefront seed must populate the legacy schema's required private cost columns"
retirement_sql = seed_sql.split("UPDATE public.products SET is_active = false WHERE sku IN (", 1)[1].split(");", 1)[0]
retired_skus = set(re.findall(r"'(P3D-[^']+)'", retirement_sql))
expected_retired_skus = {product["sku"] for product in products} - set(source_products)
assert retired_skus == expected_retired_skus, \
    "Storefront seed must deactivate only legacy catalog products outside the curated 100"
material_costs = {"PLA": 250, "PLA+": 260, "PETG": 280, "ABS": 280, "ASA": 300, "TPU": 350}
for product in storefront_products:
    assert product["material_code"] in material_costs, f"Unknown material: {product['sku']}"
    assert isinstance(product["is_customizable"], bool), f"{product['sku']} customizable flag must be boolean"
    assert not ({"filament_grams", "print_hours", "internal_cost", "internal_cost_mad", "estimated_profit_mad",
                 "labor_cost_mad", "packaging_cost_mad"} & product.keys()), \
        f"{product['sku']} public fallback must not include internal pricing inputs"
    source = source_products[product["sku"]]
    material = float(source["grams"]) * material_costs[product["material_code"]] * 1.15 / 1000
    machine = float(source["hours"]) * 4
    cost = material + machine + float(source["labor_cost"]) + float(source["packing_cost"])
    expected_price = math.ceil(max(45, cost / 0.45) / 5) * 5
    assert product["price_mad"] == expected_price, f"{product['sku']} price does not match the storefront formula"
    image_path = root / "public" / Path(product["custom_img"]).name
    assert image_path.is_file(), f"{product['sku']} image is missing: {image_path.name}"

print("ALL 250 CATALOG AND 100 STOREFRONT CATALOG/PRICING TESTS PASSED SUCCESSFULLY!")
