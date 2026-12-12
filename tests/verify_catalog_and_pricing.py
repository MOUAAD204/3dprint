import csv
import json
from collections import Counter
from pathlib import Path

catalog_path = Path(__file__).resolve().parent.parent / "data" / "catalog_250.json"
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

print("ALL 250 CATALOG & PRICING TESTS PASSED SUCCESSFULLY!")
