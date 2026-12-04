"""The vault: a member's own words, sealed under their own key.

Rule of the data map (docs/data-map.md): tags from the fixed vocabulary may reach the engine;
anything a member wrote in their own words is stored only as ciphertext under that member's
data key. Deleting the account destroys the key, and with it every sealed text.

`Sealed` is a descriptor placed on a model next to a `LargeBinary` column:

    description_blob = mapped_column(LargeBinary, nullable=True)
    description = Sealed("description_blob", "note:need")

Reading `obj.description` decrypts; assigning encrypts. The plaintext never sits in a column,
so the matching engine, which reads columns in bulk, cannot pick it up by accident. Every
sealed field registers itself here, which is how key rotation finds them all.
"""

from __future__ import annotations

from sqlalchemy.orm import object_session

# (model class, blob column, purpose, attribute holding the owning member's id)
REGISTRY: list[tuple[type, str, str, str]] = []


class Sealed:
    def __init__(self, column: str, purpose: str, owner: str = "user_id") -> None:
        self.column, self.purpose, self.owner = column, purpose, owner

    def __set_name__(self, cls: type, name: str) -> None:
        self.name = name
        REGISTRY.append((cls, self.column, self.purpose, self.owner))

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        blob = getattr(obj, self.column)
        if not blob:
            return ""
        from .crypto import CryptoError
        from .keys import KeyService

        db = object_session(obj)
        if db is None:
            raise RuntimeError(f"{type(obj).__name__}.{self.name} can only be read inside a session")
        try:
            return KeyService(db).decrypt(getattr(obj, self.owner), blob, self.purpose)
        except CryptoError:
            return ""  # the member's keys were destroyed; the text is gone for good

    def __set__(self, obj, value) -> None:
        value = (value or "").strip() if isinstance(value, str) else value
        if not value:
            setattr(obj, self.column, None)
            return
        from .keys import KeyService

        db = object_session(obj)
        owner = getattr(obj, self.owner)
        if db is None or owner is None:
            raise RuntimeError(
                f"{type(obj).__name__}.{self.name}: add the row to a session (and flush a new member) "
                "before setting sealed text"
            )
        setattr(obj, self.column, KeyService(db).encrypt(owner, value, self.purpose))


def reseal_all(keys, user_id: str) -> int:
    """Re-encrypt every sealed text of one member under their current key (key rotation)."""
    from sqlalchemy import select

    n = 0
    for cls, column, purpose, owner in REGISTRY:
        col, own = getattr(cls, column), getattr(cls, owner)
        for row in keys.db.scalars(select(cls).where(own == user_id, col.is_not(None))):
            setattr(row, column, keys.encrypt(user_id, keys.decrypt(user_id, getattr(row, column), purpose), purpose))
            n += 1
    return n
