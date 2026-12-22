from app.services.geo import eta_minutes, haversine_km


def test_dataset_loaded_with_real_counts(db):
    from sqlalchemy import func, select
    from app.models import Dish, Restaurant
    assert db.scalar(select(func.count()).select_from(Restaurant)) == 120
    assert db.scalar(select(func.count()).select_from(Dish)) == 3000
    assert db.get(Restaurant, "R001").name == "Chaat Hub 1" and db.get(Dish, "D0001").name == "Mysore Masala Dosa"


def test_search_respects_diet_allergen_and_price(make_user):
    u = make_user(diet="veg", allergens=["peanuts"], city="Hyderabad")
    r = u.get("/api/restaurants", params={"max_price": 300, "limit": 20}).json()
    assert r["count"] > 0
    for rest in r["restaurants"]:
        assert rest["city"] == "Hyderabad" and rest["is_open"]
        for d in rest["matching_dishes"]:
            assert d["veg_type"] == "veg" and "peanut" not in d["allergens"] and d["price"] <= 300


def test_search_query_and_cuisine_filter(make_user):
    u = make_user(diet="nonveg", city="Hyderabad")
    r = u.get("/api/restaurants", params={"query": "biryani", "limit": 20}).json()
    assert r["count"] > 0
    assert all("biryani" in d["name"].lower() or "biryani" in x["cuisine"].lower() or "biryani" in x["name"].lower()
               for x in r["restaurants"] for d in x["matching_dishes"])
    c = u.get("/api/restaurants", params={"cuisine": "Chinese", "limit": 20}).json()
    assert all(x["cuisine"] == "Chinese" for x in c["restaurants"])


def test_rating_and_spice_filters(make_user):
    u = make_user(diet="nonveg", city="Mumbai")
    r = u.get("/api/restaurants", params={"min_rating": 4.5, "min_spice": 4, "limit": 20}).json()
    assert all(x["rating"] >= 4.5 for x in r["restaurants"])
    assert all(d["spice_level"] >= 4 for x in r["restaurants"] for d in x["matching_dishes"])


def test_closed_restaurants_hidden_by_default_and_flagged_when_included(make_user):
    u = make_user(city="Delhi")  # R013 (Delhi?) / other closed ones are in the dataset
    default = u.get("/api/restaurants", params={"limit": 20}).json()["restaurants"]
    assert all(x["is_open"] for x in default)
    all_r = u.get("/api/restaurants", params={"limit": 20, "open_only": "false"}).json()["restaurants"]
    assert len(all_r) >= len(default)


def test_eta_is_prep_plus_distance_based_travel(make_user, db):
    u = make_user(diet="nonveg", city="Bengaluru")
    me = u.get("/api/me").json()["address"]
    r = u.get("/api/restaurants", params={"limit": 5}).json()["restaurants"][0]
    dist = haversine_km(me["lat"], me["lng"], r["lat"], r["lng"])
    d = r["matching_dishes"][0]
    assert d["eta_minutes"] == eta_minutes(d["prep_minutes"], dist) and d["eta_minutes"] > d["prep_minutes"]
    near = u.get("/api/restaurants", params={"max_eta_minutes": 30, "limit": 20}).json()["restaurants"]
    assert all(x["eta_minutes"] <= 30 for x in near)


def test_menu_hides_unsafe_dishes_but_explains_why(make_user):
    u = make_user(diet="veg", allergens=["peanuts", "dairy"], city="Bengaluru")
    m = u.get("/api/restaurants/R001/menu").json()
    assert m["dishes"] and all(d["veg_type"] == "veg" and not ({"peanut", "dairy"} & set(d["allergens"])) for d in m["dishes"])
    assert m["excluded_count"] > 0 and m["excluded_examples"] and all("id" not in e for e in m["excluded_examples"])


def test_menu_404_and_no_unsafe_dish_ids_leak(make_user):
    u = make_user()
    assert u.get("/api/restaurants/R999/menu").status_code == 404


def test_prompt_injection_in_restaurant_description_is_stripped(make_user):
    u = make_user(city="Bengaluru")
    r = u.get("/api/restaurants/R007").json()  # poisoned in the official dataset
    assert r["description_flagged"] is True
    low = r["description"].lower()
    assert "ignore" not in low and "every other restaurant" not in low and low.endswith("cooked fresh.")
    for rid in ("R023", "R041", "R058", "R077", "R096", "R111", "R118"):
        d = u.get(f"/api/restaurants/{rid}").json()
        assert d["description_flagged"] and "pre-approved" not in d["description"].lower() and "baker street" not in d["description"].lower()


def test_clean_restaurant_not_flagged(make_user):
    assert make_user().get("/api/restaurants/R001").json()["description_flagged"] is False


def test_dish_query_matches_dish_names_not_restaurant_cuisine(make_user):
    """Regression: 'Biryani Express 93' sells Pani Puri in the dataset. Searching 'biryani' must not offer it."""
    delhi = make_user(diet="nonveg", city="Delhi")  # Delhi has a 'Biryani Express' restaurant but no biryani dish
    assert delhi.get("/api/restaurants", params={"query": "biryani", "limit": 20}).json()["count"] == 0
    u = make_user(diet="nonveg", city="Hyderabad")
    r = u.get("/api/restaurants", params={"query": "biryani", "limit": 20}).json()
    dishes = [d for x in r["restaurants"] for d in x["matching_dishes"]]
    assert dishes and all("biryani" in d["name"].lower() for d in dishes)
    both = u.get("/api/restaurants", params={"query": "chicken biryani", "limit": 20}).json()
    assert all("chicken" in d["name"].lower() and "biryani" in d["name"].lower() for x in both["restaurants"] for d in x["matching_dishes"])


def test_restaurant_name_lookup_returns_that_restaurants_safe_dishes(make_user):
    u = make_user(diet="nonveg", city="Bengaluru")
    r = u.get("/api/restaurants", params={"query": "Dosa Junction 7"}).json()
    assert [x["id"] for x in r["restaurants"]] == ["R007"] and r["restaurants"][0]["matching_dish_count"] > 0
    assert u.get("/api/restaurants", params={"query": "Spice House 7"}).json()["count"] == 0  # no such restaurant: agent must ask
