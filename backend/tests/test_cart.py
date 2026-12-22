from tests.conftest import find_dish


def test_add_view_update_remove(make_user, db):
    u = make_user(city="Bengaluru")
    d = find_dish(db, city="Bengaluru")
    r = u.add(d.id, 2).json()
    assert r["item_count"] == 2 and r["total"] == 2 * d.price and r["restaurant_id"] == d.restaurant_id
    r = u.add(d.id, 1).json()  # add mode accumulates
    assert r["items"][0]["quantity"] == 3
    r = u.add(d.id, 2, set_quantity=True).json()  # "make it two"
    assert r["items"][0]["quantity"] == 2
    r = u.add(d.id, 0, set_quantity=True).json()  # "remove it"
    assert r["items"] == [] and r["total"] == 0 and r["restaurant_id"] is None
    assert u.get("/api/cart").json()["items"] == []


def test_allergen_dish_is_never_added(make_user, db):
    u = make_user(diet="nonveg", allergens=["peanuts"], city="Bengaluru")
    bad = find_dish(db, allergen="peanut", city="Bengaluru")
    r = u.add(bad.id)
    assert r.status_code == 422 and r.json()["error"]["code"] == "ALLERGEN_VIOLATION"
    assert u.get("/api/cart").json()["items"] == []


def test_every_dataset_allergen_is_enforced(make_user, db):
    for allergen in ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"]:
        u = make_user(diet="nonveg", allergens=[allergen], city="Mumbai")
        bad = find_dish(db, allergen=allergen)
        r = u.add(bad.id)
        assert r.status_code == 422 and r.json()["error"]["code"] == "ALLERGEN_VIOLATION", allergen


def test_diet_violations_rejected(make_user, db):
    veg = make_user(diet="veg", city="Hyderabad")
    assert veg.add(find_dish(db, veg_type="nonveg", city="Hyderabad").id).json()["error"]["code"] == "DIET_VIOLATION"
    assert veg.add(find_dish(db, veg_type="egg", city="Hyderabad").id).json()["error"]["code"] == "DIET_VIOLATION"
    jain = make_user(diet="jain", city="Hyderabad")
    assert jain.add(find_dish(db, veg_type="veg", jain=False, city="Hyderabad").id).json()["error"]["code"] == "DIET_VIOLATION"
    egg = make_user(diet="eggetarian", city="Hyderabad")
    assert egg.add(find_dish(db, veg_type="nonveg", city="Hyderabad").id).status_code == 422
    assert egg.add(find_dish(db, veg_type="egg", city="Hyderabad").id).status_code == 200
    assert jain.add(find_dish(db, veg_type="veg", jain=True, city="Hyderabad").id).status_code == 200
    assert veg.add(find_dish(db, veg_type="veg", city="Hyderabad").id).status_code == 200


def test_cross_city_orders_are_out_of_delivery_range(make_user, db):
    r = make_user(city="Hyderabad").add(find_dish(db, city="Mumbai").id)
    assert r.status_code == 422 and r.json()["error"]["code"] == "OUT_OF_DELIVERY_RANGE"


def test_budget_guardrail_and_raising_budget(make_user, db):
    d = find_dish(db, city="Pune", min_price=300)
    u = make_user(city="Pune", budget=100)
    r = u.add(d.id)
    assert r.status_code == 422 and r.json()["error"]["code"] == "BUDGET_EXCEEDED"
    assert u.patch("/api/me/profile", {"budget": 5000}).status_code == 200
    assert u.add(d.id).status_code == 200


def test_budget_counts_whole_cart(make_user, db):
    d = find_dish(db, city="Pune", min_price=100, max_price=200)
    u = make_user(city="Pune", budget=d.price * 2 + 1)
    assert u.add(d.id, 2).status_code == 200
    assert u.add(d.id, 1).json()["error"]["code"] == "BUDGET_EXCEEDED"


def test_closed_restaurant_rejects_cart_adds(make_user, db):
    closed = find_dish(db, restaurant_open=False)
    r = make_user().add(closed.id)
    assert r.status_code == 409 and r.json()["error"]["code"] == "RESTAURANT_CLOSED"


def test_single_restaurant_cart(make_user, db):
    a = find_dish(db, city="Chennai")
    b = next(d for d in [find_dish(db, city="Chennai", name=n) for n in ("Biryani", "Dosa", "Rice")] if d.restaurant_id != a.restaurant_id)
    u = make_user(city="Chennai")
    u.add(a.id)
    r = u.add(b.id)
    assert r.status_code == 409 and r.json()["error"]["code"] == "CART_RESTAURANT_CONFLICT"
    r = u.add(b.id, replace_cart=True).json()
    assert [i["dish_id"] for i in r["items"]] == [b.id]


def test_quantity_limits_and_unknown_dish(make_user, db):
    u = make_user(city="Delhi")
    d = find_dish(db, city="Delhi")
    assert u.add(d.id, 26).json()["error"]["code"] == "QUANTITY_LIMIT"
    assert u.add("D9999").status_code == 404
    assert u.post("/api/cart/items", {"dish_id": "bad"}).status_code == 422
    assert u.post("/api/cart/items", {"dish_id": d.id, "quantity": 0}).json()["error"]["code"] == "INVALID_QUANTITY"


def test_user_isolation_carts_are_private(make_user, db):
    a, b = make_user(city="Delhi"), make_user(city="Delhi")
    a.add(find_dish(db, city="Delhi").id)
    assert a.get("/api/cart").json()["item_count"] == 1
    assert b.get("/api/cart").json()["item_count"] == 0
    assert b.delete("/api/cart").json()["items"] == []
    assert a.get("/api/cart").json()["item_count"] == 1
