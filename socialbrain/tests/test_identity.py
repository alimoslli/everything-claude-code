"""Native identity: epistemic status, review of inferences, visibility."""

from __future__ import annotations

import pytest
from sqlalchemy import select

from socialbrain.core.taxonomy import get_taxonomy
from socialbrain.identity import auth
from socialbrain.identity import service as identity
from socialbrain.matching.profile import load_profiles
from socialbrain.models import Attribute
from socialbrain.privacy import consent


def test_signup_login_logout(db):
    u = auth.create_user(db, "A@Example.test", "A", "correct horse")
    assert u.email == "a@example.test" and "correct horse" not in u.password_hash
    with pytest.raises(auth.AuthError):
        auth.create_user(db, "a@example.test", "dup", "another password")
    with pytest.raises(auth.AuthError):
        auth.create_user(db, "b@example.test", "B", "short")
    token = auth.login(db, "a@example.test", "correct horse")
    assert auth.user_for_token(db, token).id == u.id
    with pytest.raises(auth.AuthError):
        auth.login(db, "a@example.test", "wrong")
    auth.logout(db, token)
    assert auth.user_for_token(db, token) is None


def test_taxonomy_canonicalises_and_keeps_free_text():
    tax = get_taxonomy()
    assert tax.canonical("Bouldering", "interest")[0] == tax.canonical("climbing", "interest")[0]
    cid, label = tax.canonical("Underwater Basket Weaving", "interest")
    assert cid.startswith("interest:~") and label == "underwater basket weaving" and tax.label(cid) == label
    found = {c for c, _ in tax.extract("I go climbing and write Rust, then go home")}
    assert {"interest:climbing", "skill:rust"} <= found and not any("golang" in c for c in found)


def test_stated_items_are_user_provided(db, make_user):
    u = make_user()
    a = identity.add_attribute(db, u.id, "interest", "Bouldering")
    assert (a.status, a.review, a.concept, a.source) == ("user_provided", "none", "interest:climbing", "native")
    with pytest.raises(identity.IdentityError):
        identity.add_attribute(db, u.id, "availability", "sometime")
    with pytest.raises(identity.IdentityError):
        identity.add_attribute(db, u.id, "shoe_size", "44")


def test_an_inference_never_becomes_a_fact_without_the_user(db, make_user):
    u = make_user()
    a = identity.propose_inference(db, u.id, "interest", "interest:chess", confidence=0.9, source="reddit", evidence={"subreddit": "chess"})
    assert (a.status, a.review, a.visibility) == ("inferred", "pending", "matching")
    # while pending: counted at a discount, never shareable
    item = load_profiles(db)[u.id].dim("interest")["interest:chess"]
    assert item.pending and not item.shareable and item.weight < 1.0
    done = identity.review_inference(db, u.id, a.id, True)
    assert (done.status, done.review, done.visibility) == ("user_provided", "accepted", "shareable")
    assert done.provenance  # where it came from is kept


def test_rejected_inference_is_not_proposed_again(db, make_user):
    u = make_user()
    a = identity.propose_inference(db, u.id, "interest", "interest:chess", confidence=0.9, source="reddit", evidence={})
    identity.review_inference(db, u.id, a.id, False)
    again = identity.propose_inference(db, u.id, "interest", "interest:chess", confidence=0.95, source="instagram", evidence={})
    assert again is None
    assert "interest:chess" not in load_profiles(db)[u.id].dim("interest")


def test_low_confidence_inference_is_marked_uncertain(db, make_user):
    u = make_user()
    a = identity.propose_inference(db, u.id, "interest", "interest:chess", confidence=0.3, source="instagram", evidence={})
    assert a.status == "uncertain"


def test_inference_switched_off_means_no_proposals(db, make_user):
    u = make_user()
    consent.set_scope(db, u.id, "feature:inference", False)
    assert identity.propose_inference(db, u.id, "interest", "interest:chess", confidence=0.9, source="reddit", evidence={}) is None
    assert identity.infer_from_text(db, u.id, "I love chess") == []


def test_bio_text_only_proposes(db, make_user):
    u = make_user()
    out = identity.infer_from_text(db, u.id, "Designer who loves climbing and jazz")
    assert {a.concept for a in out} >= {"interest:climbing", "music:jazz"}
    assert all(a.status == "inferred" and a.review == "pending" for a in out)


def test_stating_something_settles_the_pending_inference(db, make_user):
    u = make_user()
    a = identity.propose_inference(db, u.id, "interest", "interest:chess", confidence=0.9, source="reddit", evidence={})
    identity.add_attribute(db, u.id, "interest", "chess")
    db.refresh(a)
    assert a.review != "pending"


def test_visibility_and_category_consent_control_the_read_model(db, make_user):
    u = make_user()
    a = identity.add_attribute(db, u.id, "interest", "chess")
    b = identity.add_attribute(db, u.id, "skill", "python")
    identity.set_visibility(db, u.id, a.id, "private")
    identity.set_visibility(db, u.id, b.id, "matching")
    p = load_profiles(db)[u.id]
    assert "interest:chess" not in p.dim("interest")
    assert p.dim("skill")["skill:python"].shareable is False
    consent.set_scope(db, u.id, "category:skill:matching", False)
    assert not load_profiles(db)[u.id].dim("skill")
    with pytest.raises(identity.IdentityError):
        identity.set_visibility(db, u.id, a.id, "public")


def test_users_cannot_touch_each_others_items(db, make_user):
    u, v = make_user(), make_user()
    a = identity.add_attribute(db, u.id, "interest", "chess")
    with pytest.raises(identity.IdentityError):
        identity.remove_attribute(db, v.id, a.id)
    with pytest.raises(identity.IdentityError):
        identity.review_inference(db, v.id, a.id, True)
    assert db.get(Attribute, a.id) is not None


def test_not_discoverable_or_matching_off_removes_from_pool(db, make_user):
    u, v = make_user(), make_user(discoverable=False)
    w = make_user()
    consent.set_scope(db, w.id, "feature:matching", False)
    p = load_profiles(db)
    assert p[u.id].matchable and not p[v.id].matchable and not p[w.id].matchable
    assert db.scalar(select(Attribute.id).limit(1)) is None


def test_sensitive_categories_are_never_derived(db, make_user):
    tax = get_taxonomy()
    assert tax.is_sensitive("interest:politics") and tax.is_sensitive("interest:~x", "Mental Health Support")
    assert not tax.is_sensitive("interest:climbing", "Climbing") and not tax.is_sensitive("skill:python")
    u = make_user()
    for concept, label in (("interest:politics", None), ("interest:~depression_support", "depression support")):
        assert identity.propose_inference(db, u.id, "interest", concept, label=label, confidence=0.9, source="reddit", evidence={}) is None
    # The member can still say it themselves, but only by confirming, and it is kept apart.
    with pytest.raises(identity.NeedsConfirmation):
        identity.add_attribute(db, u.id, "interest", "politics")
    a = identity.add_attribute(db, u.id, "interest", "politics", confirm_sensitive=True)
    assert (a.status, a.dimension, a.visibility) == ("user_provided", "identity", "matching")
