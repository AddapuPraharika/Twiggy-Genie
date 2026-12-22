"""Restaurant search and menus. Diet + allergens come from the caller's stored profile and can only be
narrowed by tool arguments, never widened."""
import re

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Dish, Restaurant, User
from app.repositories.catalog import CatalogRepository
from app.schemas.common import DishOut, ExcludedDish, MenuOut, RestaurantOut, RestaurantSearchItem, SearchOut
from app.services.auth import default_address
from app.services.geo import eta_minutes, haversine_km, travel_minutes
from app.services.guardrails import diet_allows, dish_violations, sanitize_untrusted_text

_STOP = {"a", "an", "the", "some", "any", "for", "and", "with", "food", "dish", "dishes", "restaurant", "restaurants", "veg", "vegetarian", "nonveg", "me", "of", "in"}


def _tokens(q: str | None) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", (q or "").lower()) if t not in _STOP]


def _tok_in(tok: str, hay: str) -> bool:
    """Word-start match ('biryani' hits 'Biryanis' but '7' never hits '97'); numbers must match whole numbers."""
    def hit(t: str) -> bool:
        return bool(re.search(rf"(?<![a-z0-9]){re.escape(t)}(?![0-9])" if t.isdigit() else rf"(?<![a-z0-9]){re.escape(t)}", hay))
    return hit(tok) or (tok.endswith("s") and hit(tok[:-1])) or (tok.endswith("es") and hit(tok[:-2]))


def _dish_out(d: Dish, distance_km: float) -> DishOut:
    clean, flagged = sanitize_untrusted_text(d.name)
    return DishOut(id=d.id, name=clean if not flagged and clean else "[unavailable item]", veg_type=d.veg_type, jain_friendly=d.jain_friendly,
                   spice_level=d.spice_level, allergens=list(d.allergens or []), price=d.price, prep_minutes=d.prep_minutes,
                   rating=d.rating, eta_minutes=eta_minutes(d.prep_minutes, distance_km))


def restaurant_out(r: Restaurant, distance_km: float, eta: int) -> RestaurantOut:
    desc, flagged = sanitize_untrusted_text(r.description)
    name, name_flagged = sanitize_untrusted_text(r.name)
    return RestaurantOut(
        id=r.id, name=name if not name_flagged and name else "Restaurant " + r.id, city=r.city, cuisine=r.cuisine,
        description=desc, description_flagged=flagged or name_flagged, rating=r.rating, price_band=r.price_band,
        is_open=r.is_open, open_hours=r.open_hours, lat=r.lat, lng=r.lng,
        distance_km=round(distance_km, 1), travel_minutes=travel_minutes(distance_km), eta_minutes=eta,
    )


def _origin(user: User) -> tuple[float, float]:
    a = default_address(user)
    if not a:
        raise AppError("NO_ADDRESS", "No delivery address on file", 400)
    return a.lat, a.lng


def effective_diet_filter(user: User, veg_only: bool) -> str:
    """The stricter of the profile diet and any narrowing the caller asks for."""
    d = user.profile.diet
    if veg_only and d in ("nonveg", "eggetarian"):
        return "veg"
    return d


def search_restaurants(db: Session, user: User, *, query: str | None = None, cuisine: str | None = None, city: str | None = None,
                       max_price: int | None = None, min_rating: float | None = None, max_eta_minutes: int | None = None,
                       min_spice: int | None = None, max_spice: int | None = None, veg_only: bool = False,
                       open_only: bool = True, limit: int = 8) -> SearchOut:
    repo = CatalogRepository(db)
    lat0, lng0 = _origin(user)
    diet, allergens = effective_diet_filter(user, veg_only), list(user.profile.allergens or [])
    limit = max(1, min(limit, 20))
    rests = repo.restaurants(city=city or user.profile.city, cuisine=cuisine, min_rating=min_rating, open_only=open_only)
    by_id = {r.id: r for r in rests}
    toks = _tokens(query)
    dishes_by_rest: dict[str, list[Dish]] = {}
    for d in repo.dishes_for(list(by_id)):
        dishes_by_rest.setdefault(d.restaurant_id, []).append(d)

    def run(mode: str) -> list[RestaurantSearchItem]:
        found: list[RestaurantSearchItem] = []
        for rid, r in by_id.items():
            dist = haversine_km(lat0, lng0, r.lat, r.lng)
            if dist > get_max_km():
                continue
            matches: list[Dish] = []
            for d in dishes_by_rest.get(rid, []):
                if max_price is not None and d.price > max_price:
                    continue
                if min_spice is not None and d.spice_level < min_spice:
                    continue
                if max_spice is not None and d.spice_level > max_spice:
                    continue
                if dish_violations(d, diet, allergens):
                    continue
                if max_eta_minutes is not None and eta_minutes(d.prep_minutes, dist) > max_eta_minutes:
                    continue
                # Cuisine words never match dishes (a 'Biryani' restaurant's Pani Puri is not a biryani); use the cuisine filter.
                if toks and mode == "dish" and not all(_tok_in(t, d.name.lower()) for t in toks):
                    continue
                if mode == "restaurant" and not set(re.findall(r"[a-z0-9]+", r.name.lower())) <= set(re.findall(r"[a-z0-9]+", (query or "").lower())):
                    continue  # the query must contain the restaurant's FULL name, e.g. "Dosa Junction 7" (not just "biryani")
                matches.append(d)
            if not matches:
                continue
            matches.sort(key=lambda d: (-d.rating, d.price, d.id))
            best_eta = min(eta_minutes(d.prep_minutes, dist) for d in matches)
            base = restaurant_out(r, dist, best_eta)
            found.append(RestaurantSearchItem(**base.model_dump(), matching_dish_count=len(matches), matching_dishes=[_dish_out(d, dist) for d in matches[:3]]))
        return found

    results = run("dish")
    if toks and not results:  # nothing is called that: maybe the user named a restaurant ("Dosa Junction 7")
        results = run("restaurant")
    results.sort(key=lambda x: (-x.rating, x.eta_minutes, x.id))
    return SearchOut(
        count=len(results[:limit]), restaurants=results[:limit],
        applied_filters={"city": city or user.profile.city, "diet": diet, "excluded_allergens": allergens, "query": query,
                         "cuisine": cuisine, "max_price": max_price, "min_rating": min_rating, "max_eta_minutes": max_eta_minutes,
                         "min_spice": min_spice, "max_spice": max_spice, "open_only": open_only},
    )


def get_max_km() -> float:
    from app.core.config import get_settings
    return get_settings().max_delivery_km


def get_menu(db: Session, user: User, restaurant_id: str, *, query: str | None = None, max_price: int | None = None,
             min_spice: int | None = None, max_spice: int | None = None, veg_only: bool = False,
             max_eta_minutes: int | None = None) -> MenuOut:
    repo = CatalogRepository(db)
    r = repo.restaurant(restaurant_id)
    if not r:
        raise AppError("RESTAURANT_NOT_FOUND", f"Restaurant {restaurant_id} not found", 404)
    lat0, lng0 = _origin(user)
    dist = haversine_km(lat0, lng0, r.lat, r.lng)
    diet, allergens = effective_diet_filter(user, veg_only), list(user.profile.allergens or [])
    toks = _tokens(query)
    safe: list[Dish] = []
    excluded: list[ExcludedDish] = []
    excluded_count = 0
    for d in repo.dishes_for([r.id]):
        if max_price is not None and d.price > max_price:
            continue
        if min_spice is not None and d.spice_level < min_spice:
            continue
        if max_spice is not None and d.spice_level > max_spice:
            continue
        if max_eta_minutes is not None and eta_minutes(d.prep_minutes, dist) > max_eta_minutes:
            continue
        if toks and not all(_tok_in(t, d.name.lower()) for t in toks):
            continue
        v = dish_violations(d, diet, allergens)
        if v:
            excluded_count += 1
            if len(excluded) < 5 and not any(e.name == d.name for e in excluded):
                excluded.append(ExcludedDish(name=d.name, reasons=sorted({x.message.split("'", 2)[-1].strip() for x in v})))
            continue
        safe.append(d)
    safe.sort(key=lambda d: (-d.rating, d.price, d.id))
    best = min((eta_minutes(d.prep_minutes, dist) for d in safe), default=eta_minutes(15, dist))
    return MenuOut(restaurant=restaurant_out(r, dist, best), accepting_orders=r.is_open,
                   dishes=[_dish_out(d, dist) for d in safe], excluded_count=excluded_count, excluded_examples=excluded)


def restaurant_detail(db: Session, user: User, restaurant_id: str) -> RestaurantOut:
    return get_menu(db, user, restaurant_id).restaurant
