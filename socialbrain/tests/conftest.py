from __future__ import annotations

import pytest

from socialbrain import db as dbmod
from socialbrain.integrations import fixtures
from socialbrain.privacy import keys


@pytest.fixture()
def db():
    """Fresh in-memory database, in-memory KMS and empty fixture world per test."""
    dbmod.init_engine("sqlite://")
    dbmod.create_all()
    keys.set_kms(keys.LocalKMS(in_memory=True))
    fixtures.reset_world()
    s = dbmod.new_session()
    try:
        yield s
    finally:
        s.close()
        dbmod.drop_all()
        keys.set_kms(None)


@pytest.fixture()
def make_user(db):
    from socialbrain.identity import auth

    counter = {"n": 0}

    def _make(name: str = "", **fields):
        counter["n"] += 1
        name = name or f"user{counter['n']}"
        return auth.create_user(db, f"{name.lower().replace(' ', '.')}@example.test", name, password_hash="x", **fields)

    return _make
