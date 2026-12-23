from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Address, User, UserProfile


class UserRepository:
    def __init__(self, db: Session):
        self.db = db

    def by_id(self, uid: str) -> User | None:
        return self.db.get(User, uid)

    def by_email(self, email: str) -> User | None:
        return self.db.scalar(select(User).where(User.email == email.lower()))

    def create(self, *, email: str | None, password_hash: str | None, name: str, is_eval: bool, profile: dict, address: dict) -> User:
        user = User(email=email.lower() if email else None, password_hash=password_hash, name=name, is_eval=is_eval)
        user.profile = UserProfile(**profile)
        user.addresses.append(Address(**address))
        self.db.add(user)
        self.db.flush()
        return user
