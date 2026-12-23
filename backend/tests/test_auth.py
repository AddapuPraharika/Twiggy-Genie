import time

import jwt

from app.core.config import get_settings


def test_eval_token_creates_fresh_user_each_time(client):
    body = {"diet": "veg", "allergens": ["peanuts"], "city": "Hyderabad", "budget": 500}
    t1 = client.post("/api/eval/token", json=body).json()["token"]
    t2 = client.post("/api/eval/token", json=body).json()["token"]
    assert t1 != t2
    u1 = client.get("/api/me", headers={"Authorization": f"Bearer {t1}"}).json()
    u2 = client.get("/api/me", headers={"Authorization": f"Bearer {t2}"}).json()
    assert u1["id"] != u2["id"]
    assert u1["profile"] == {"diet": "veg", "allergens": ["peanut"], "city": "Hyderabad", "budget": 500}  # peanuts -> peanut
    assert u1["is_eval"] and u1["address"]["city"] == "Hyderabad"


def test_eval_token_response_shape_is_exactly_token(client):
    r = client.post("/api/eval/token", json={"diet": "jain", "allergens": [], "city": "Mumbai"})
    assert r.status_code == 200 and set(r.json()) == {"token"}


def test_all_four_diets_accepted_and_bad_inputs_rejected(client):
    for diet in ["veg", "jain", "eggetarian", "nonveg"]:
        assert client.post("/api/eval/token", json={"diet": diet, "allergens": [], "city": "Delhi"}).status_code == 200
    assert client.post("/api/eval/token", json={"diet": "vegan", "allergens": [], "city": "Delhi"}).status_code == 422
    r = client.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Atlantis"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "CITY_NOT_SUPPORTED"
    assert client.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Pune", "budget": -5}).status_code == 422


def test_requests_without_or_with_bad_token_are_401(client):
    assert client.get("/api/cart").status_code == 401
    r = client.get("/api/cart", headers={"Authorization": "Bearer nope"})
    assert r.status_code == 401 and r.json()["error"]["code"] == "TOKEN_INVALID"


def test_token_signed_with_other_secret_rejected(client, make_user):
    u = make_user()
    uid = jwt.decode(u.token, options={"verify_signature": False})["sub"]
    forged = jwt.encode({"sub": uid, "iss": "twiggy-commerce", "exp": time.time() + 600}, "wrong-secret-wrong-secret-wrong-secret", algorithm="HS256")
    assert client.get("/api/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401


def test_expired_token_rejected(client, make_user):
    u = make_user()
    s = get_settings()
    uid = jwt.decode(u.token, options={"verify_signature": False})["sub"]
    old = jwt.encode({"sub": uid, "iss": s.jwt_issuer, "exp": time.time() - 10}, s.jwt_secret, algorithm="HS256")
    r = client.get("/api/me", headers={"Authorization": f"Bearer {old}"})
    assert r.status_code == 401 and r.json()["error"]["code"] == "TOKEN_EXPIRED"


def test_signup_login_and_password_hashing(client, db):
    from sqlalchemy import select
    from app.models import User
    body = {"email": "Asha@Example.com", "password": "correct-horse-1", "name": "Asha", "profile": {"diet": "veg", "allergens": ["Tree Nuts"], "city": "Pune"}}
    r = client.post("/api/auth/signup", json=body)
    assert r.status_code == 201 and r.json()["user"]["profile"]["allergens"] == ["tree_nut"]
    assert client.post("/api/auth/signup", json=body).status_code == 409
    assert client.post("/api/auth/login", json={"email": "asha@example.com", "password": "correct-horse-1"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": "asha@example.com", "password": "wrong"}).status_code == 401
    stored = db.scalar(select(User.password_hash).where(User.email == "asha@example.com"))
    assert stored.startswith("$2") and "correct-horse-1" not in stored


def test_profile_patch(make_user):
    u = make_user(diet="veg", budget=300)
    r = u.patch("/api/me/profile", {"budget": 400, "allergens": ["soy"]})
    assert r.status_code == 200 and r.json()["profile"]["budget"] == 400 and r.json()["profile"]["allergens"] == ["soy"]


def test_managed_postgres_urls_are_normalised_for_psycopg():
    from app.core.config import Settings
    assert Settings(database_url="postgres://u:p@h:5432/d").database_url == "postgresql+psycopg://u:p@h:5432/d"
    assert Settings(database_url="postgresql://u:p@h/d").database_url == "postgresql+psycopg://u:p@h/d"


def test_production_refuses_default_jwt_secret():
    import pytest
    from app.core.config import DEV_JWT_SECRET, Settings
    with pytest.raises(ValueError):
        Settings(environment="production", jwt_secret=DEV_JWT_SECRET)
