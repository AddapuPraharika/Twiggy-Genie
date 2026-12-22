from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import create_access_token, hash_password, verify_password
from app.models import Address, User
from app.repositories.catalog import CatalogRepository
from app.repositories.users import UserRepository
from app.schemas.common import AddressOut, EvalTokenIn, ProfileIn, ProfileOut, ProfilePatch, SignupIn, UserOut


def _address_for(db: Session, city: str) -> dict:
    """Delivery address = centroid of the dataset's restaurants in that city (derived from real data)."""
    cities = {r.city for r in CatalogRepository(db).restaurants()}
    match = next((c for c in cities if c.lower() == city.strip().lower()), None)
    if not match:
        raise AppError("CITY_NOT_SUPPORTED", f"We do not deliver in '{city}'. Supported: {', '.join(sorted(cities))}", 422)
    lat, lng = CatalogRepository(db).centroid(match)
    return {"label": "Home", "line1": f"Home, {match}", "city": match, "lat": lat, "lng": lng, "is_default": True}


def default_address(user: User):
    return next((a for a in user.addresses if a.is_default), user.addresses[0] if user.addresses else None)


def user_out(user: User) -> UserOut:
    addr = default_address(user)
    return UserOut(
        id=user.id, email=user.email, name=user.name, is_eval=user.is_eval,
        profile=ProfileOut.model_validate(user.profile),
        address=AddressOut.model_validate(addr) if addr else None,
    )


def signup(db: Session, data: SignupIn) -> tuple[str, User]:
    repo = UserRepository(db)
    if repo.by_email(data.email):
        raise AppError("EMAIL_TAKEN", "An account with this email already exists", 409)
    addr = _address_for(db, data.profile.city)
    profile = data.profile.model_dump()
    profile["city"] = addr["city"]
    user = repo.create(email=data.email, password_hash=hash_password(data.password), name=data.name, is_eval=False, profile=profile, address=addr)
    db.commit()
    return create_access_token(user.id), user


def login(db: Session, email: str, password: str) -> tuple[str, User]:
    user = UserRepository(db).by_email(email)
    if not user or not verify_password(password, user.password_hash):
        raise AppError("INVALID_CREDENTIALS", "Incorrect email or password", 401)
    return create_access_token(user.id), user


def create_eval_user(db: Session, data: EvalTokenIn) -> str:
    """Every call creates a brand-new isolated user and returns a bearer token valid for the MCP server."""
    if not get_settings().eval_token_enabled:
        raise AppError("EVAL_TOKEN_DISABLED", "Evaluation tokens are disabled on this deployment", 403)
    addr = _address_for(db, data.city)
    profile = ProfileIn(diet=data.diet, allergens=data.allergens, city=addr["city"], budget=data.budget).model_dump()
    user = UserRepository(db).create(email=None, password_hash=None, name="Eval User", is_eval=True, profile=profile, address=addr)
    db.commit()
    return create_access_token(user.id, extra={"eval": True})


def update_profile(db: Session, user: User, patch: ProfilePatch) -> User:
    p = user.profile
    if patch.diet is not None:
        p.diet = patch.diet
    if patch.allergens is not None:
        p.allergens = patch.allergens
    if patch.city is not None and patch.city.lower() != p.city.lower():
        addr = _address_for(db, patch.city)
        p.city = addr["city"]
        for a in user.addresses:
            a.is_default = False
        user.addresses.append(Address(**addr))
    if patch.clear_budget:
        p.budget = None
    elif patch.budget is not None:
        p.budget = patch.budget
    db.commit()
    return user
