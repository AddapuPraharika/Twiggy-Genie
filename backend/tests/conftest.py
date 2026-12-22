"""Test harness: real PostgreSQL (database `twiggy_test`), real Alembic migration, real dataset import."""
import os
import subprocess
import sys
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://twiggy:twiggy@localhost:5432/twiggy_test")
os.environ["ENVIRONMENT"] = "test"
os.environ["SIM_BACKGROUND_ENABLED"] = "false"
os.environ["JWT_SECRET"] = "test-secret-test-secret-test-secret-0123"

import pytest  # noqa: E402
from sqlalchemy import text  # noqa: E402

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))


@pytest.fixture(scope="session", autouse=True)
def _database():
    from app.database.session import engine
    with engine.begin() as c:
        c.execute(text("DROP SCHEMA public CASCADE"))
        c.execute(text("CREATE SCHEMA public"))
    env = {**os.environ}
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND, env=env, check=True, capture_output=True)
    subprocess.run([sys.executable, "scripts/import_dataset.py"], cwd=BACKEND, env=env, check=True, capture_output=True)
    yield


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as c:
        yield c


@pytest.fixture
def db():
    from app.database.session import SessionLocal
    with SessionLocal() as s:
        yield s


class Api:
    """Tiny helper: a user with their own bearer token."""
    def __init__(self, client, diet="nonveg", allergens=None, city="Hyderabad", budget=None):
        body = {"diet": diet, "allergens": allergens or [], "city": city}
        if budget:
            body["budget"] = budget
        r = client.post("/api/eval/token", json=body)
        assert r.status_code == 200, r.text
        self.client, self.token = client, r.json()["token"]
        self.h = {"Authorization": f"Bearer {self.token}"}

    def get(self, url, **kw):
        return self.client.get(url, headers=self.h, **kw)

    def post(self, url, json=None):
        return self.client.post(url, headers=self.h, json=json)

    def patch(self, url, json=None):
        return self.client.patch(url, headers=self.h, json=json)

    def delete(self, url):
        return self.client.delete(url, headers=self.h)

    def add(self, dish_id, qty=1, **kw):
        return self.post("/api/cart/items", {"dish_id": dish_id, "quantity": qty, **kw})


@pytest.fixture
def make_user(client):
    return lambda **kw: Api(client, **kw)


def find_dish(db, *, veg_type=None, allergen=None, no_allergen=None, jain=None, restaurant_open=True, city=None, max_price=None, min_price=None, name=None):
    from sqlalchemy import select
    from app.models import Dish, Restaurant
    q = select(Dish).join(Restaurant, Restaurant.id == Dish.restaurant_id).where(Restaurant.is_open.is_(restaurant_open)).order_by(Dish.id)
    if veg_type:
        q = q.where(Dish.veg_type == veg_type)
    if jain is not None:
        q = q.where(Dish.jain_friendly.is_(jain))
    if city:
        q = q.where(Restaurant.city == city)
    if max_price:
        q = q.where(Dish.price <= max_price)
    if min_price:
        q = q.where(Dish.price >= min_price)
    if name:
        q = q.where(Dish.name.ilike(f"%{name}%"))
    for d in db.scalars(q):
        a = set(d.allergens or [])
        if allergen and allergen not in a:
            continue
        if no_allergen and no_allergen in a:
            continue
        return d
    raise AssertionError("no dish matches the requested test criteria")
