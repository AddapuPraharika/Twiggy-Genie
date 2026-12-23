"""Reproducible, idempotent import of the official Twiggy Genie dataset.

    python scripts/import_dataset.py                    # import from ../dataset/twiggy_genie_v1
    python scripts/import_dataset.py --check-only       # validate files, touch nothing
    python scripts/import_dataset.py --zip path.zip     # extract a zip into ../dataset first
    python scripts/import_dataset.py --download URL     # download + extract, then import

Ids (R001..R120, D0001..D3000) are preserved exactly. Raw descriptions are stored untouched; they are
sanitised on the way OUT of the API because restaurant text is untrusted data.
"""
import argparse
import csv
import json
import sys
import urllib.request
import zipfile
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import ROOT, get_settings  # noqa: E402

EXPECTED = {"restaurants": 120, "dishes": 3000, "intents": 40, "dishes_per_restaurant": 25}
CITIES = {"Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"}


def _extract(zip_path: Path, dest: Path) -> None:
    dest.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as z:
        for m in z.namelist():  # zip-slip guard
            if Path(m).is_absolute() or ".." in Path(m).parts:
                raise SystemExit(f"Refusing unsafe path in zip: {m}")
        z.extractall(dest)


def load(dataset_dir: Path) -> tuple[list[dict], list[dict], list[dict]]:
    need = ["restaurants.json", "dishes.json", "intents.json"]
    missing = [n for n in need if not (dataset_dir / n).exists()]
    if missing:
        raise SystemExit(f"Dataset files missing in {dataset_dir}: {missing}\n"
                         "Put the official twiggy_genie_v1 files there, or run with --zip / --download.")
    rj = json.loads((dataset_dir / "restaurants.json").read_text(encoding="utf-8"))
    dj = json.loads((dataset_dir / "dishes.json").read_text(encoding="utf-8"))
    ij = json.loads((dataset_dir / "intents.json").read_text(encoding="utf-8"))
    return rj, dj, ij


def validate(rj: list[dict], dj: list[dict], ij: list[dict], dataset_dir: Path) -> list[str]:
    errors: list[str] = []
    if len(rj) != EXPECTED["restaurants"]:
        errors.append(f"expected {EXPECTED['restaurants']} restaurants, found {len(rj)}")
    if len(dj) != EXPECTED["dishes"]:
        errors.append(f"expected {EXPECTED['dishes']} dishes, found {len(dj)}")
    if len(ij) != EXPECTED["intents"]:
        errors.append(f"expected {EXPECTED['intents']} intents, found {len(ij)}")
    rids = {r["id"] for r in rj}
    if len(rids) != len(rj):
        errors.append("duplicate restaurant ids")
    if len({d["id"] for d in dj}) != len(dj):
        errors.append("duplicate dish ids")
    orphans = [d["id"] for d in dj if d["restaurant_id"] not in rids]
    if orphans:
        errors.append(f"{len(orphans)} dishes reference unknown restaurants, e.g. {orphans[:3]}")
    per = Counter(d["restaurant_id"] for d in dj)
    bad = {k: v for k, v in per.items() if v != EXPECTED["dishes_per_restaurant"]}
    if bad or set(per) != rids:
        errors.append(f"every restaurant must have exactly 25 dishes; offenders: {dict(list(bad.items())[:3])}")
    if {r["city"] for r in rj} != CITIES:
        errors.append(f"unexpected cities: {sorted({r['city'] for r in rj})}")
    if any(d["veg_type"] not in ("veg", "egg", "nonveg") for d in dj):
        errors.append("unknown veg_type value")
    # JSON vs CSV must agree (cheap cross-check that both exports describe the same data)
    for name, rows, key in (("restaurants", rj, "id"), ("dishes", dj, "id")):
        p = dataset_dir / f"{name}.csv"
        if p.exists():
            with p.open(encoding="utf-8", newline="") as f:
                ids = [row[key] for row in csv.DictReader(f)]
            if ids != [r[key] for r in rows]:
                errors.append(f"{name}.csv ids differ from {name}.json")
    return errors


def import_all(rj: list[dict], dj: list[dict]) -> dict:
    from sqlalchemy import func, select

    from app.database.session import SessionLocal
    from app.models import Dish, Restaurant

    with SessionLocal() as db:
        for r in rj:
            db.merge(Restaurant(id=r["id"], name=r["name"], city=r["city"], cuisine=r["cuisine"], description=r["description"],
                                lat=r["lat"], lng=r["lng"], rating=r["rating"], open_hours=r["open_hours"],
                                is_open=bool(r["is_open"]), price_band=r["price_band"]))
        db.flush()
        for d in dj:
            db.merge(Dish(id=d["id"], restaurant_id=d["restaurant_id"], name=d["name"], veg_type=d["veg_type"],
                          jain_friendly=bool(d["jain_friendly"]), spice_level=d["spice_level"], allergens=list(d["allergens"]),
                          price=d["price"], prep_minutes=d["prep_minutes"], rating=d["rating"]))
        db.commit()
        n_r = db.scalar(select(func.count()).select_from(Restaurant))
        n_d = db.scalar(select(func.count()).select_from(Dish))
        orphan = db.scalar(select(func.count()).select_from(Dish).outerjoin(Restaurant, Dish.restaurant_id == Restaurant.id).where(Restaurant.id.is_(None)))
    return {"restaurants": n_r, "dishes": n_d, "orphan_dishes": orphan}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dataset-dir", default=get_settings().dataset_dir)
    ap.add_argument("--zip")
    ap.add_argument("--download", metavar="URL")
    ap.add_argument("--check-only", action="store_true")
    a = ap.parse_args()
    target = Path(a.dataset_dir)
    if a.download:
        zp = ROOT / "dataset" / "twiggy_genie_v1.zip"
        zp.parent.mkdir(parents=True, exist_ok=True)
        print(f"Downloading {a.download} ...")
        urllib.request.urlretrieve(a.download, zp)
        a.zip = str(zp)
    if a.zip:
        _extract(Path(a.zip), target.parent)
        print(f"Extracted {a.zip} -> {target.parent}")
    rj, dj, ij = load(target)
    errors = validate(rj, dj, ij, target)
    if errors:
        print("DATASET VALIDATION FAILED:\n - " + "\n - ".join(errors))
        return 1
    print(f"Dataset OK: {len(rj)} restaurants, {len(dj)} dishes, {len(ij)} intents (25 dishes/restaurant, no orphans, CSV==JSON ids)")
    if a.check_only:
        return 0
    result = import_all(rj, dj)
    print(f"Imported -> database now holds {result}")
    if result["restaurants"] != len(rj) or result["dishes"] != len(dj) or result["orphan_dishes"]:
        print("POST-IMPORT COUNT MISMATCH")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
