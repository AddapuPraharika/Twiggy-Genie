from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Dish, Restaurant


class CatalogRepository:
    def __init__(self, db: Session):
        self.db = db

    def restaurant(self, rid: str) -> Restaurant | None:
        return self.db.get(Restaurant, rid)

    def dish(self, did: str) -> Dish | None:
        return self.db.get(Dish, did)

    def restaurants(self, *, city: str | None = None, cuisine: str | None = None, min_rating: float | None = None, open_only: bool = False) -> list[Restaurant]:
        q = select(Restaurant)
        if city:
            q = q.where(Restaurant.city.ilike(city))
        if cuisine:
            q = q.where(Restaurant.cuisine.ilike(f"%{cuisine}%"))
        if min_rating is not None:
            q = q.where(Restaurant.rating >= min_rating)
        if open_only:
            q = q.where(Restaurant.is_open.is_(True))
        return list(self.db.scalars(q.order_by(Restaurant.id)))

    def dishes_for(self, restaurant_ids: list[str]) -> list[Dish]:
        if not restaurant_ids:
            return []
        return list(self.db.scalars(select(Dish).where(Dish.restaurant_id.in_(restaurant_ids)).order_by(Dish.id)))

    def centroid(self, city: str) -> tuple[float, float] | None:
        rs = self.restaurants(city=city)
        if not rs:
            return None
        return sum(r.lat for r in rs) / len(rs), sum(r.lng for r in rs) / len(rs)
