# Security and cryptography

What the prototype does, what it does not do, and what it must never claim. The blueprint asks
for honest security claims; this page is the reference for them.

## Claims SocialBrain must not make

- **Not anonymous.** Members are identified to SocialBrain and, after mutual consent, to each
  other. Aggregate statistics are noised; individual matching is not and cannot be.
- **Not quantum-proof.** One key-wrapping suite combines a classical and a post-quantum
  algorithm. That lowers one specific risk. It is not a guarantee about the system.
- **Not end-to-end encrypted.** The server reads profile data in order to match. Whoever
  operates the server, or compromises it while it runs, can read it.
- **Not audited.** Nobody independent has reviewed this code. It uses a well-known library for
  every primitive and invents none, but the composition is unreviewed.

## What is implemented

| Area | Implementation | Where |
|---|---|---|
| Bulk encryption | AES-256-GCM, random 96-bit nonce, associated data binding each ciphertext to its owner and purpose (a blob copied to another member or another column fails to decrypt). | `privacy/crypto.py` |
| Envelope encryption | One data key per member, wrapped by a key-encryption key held by the key service. Bulk data is never encrypted directly under the top-level key. | `privacy/keys.py` |
| Rotation | Member key rotation re-encrypts that member's blobs and destroys the old key. Top-level key rotation re-wraps data keys without touching bulk data (`socialbrain rewrap`). | `privacy/keys.py` |
| Crypto agility | Every ciphertext and wrapped key starts with a suite identifier and key version, so suites can coexist and be migrated. | `privacy/crypto.py` |
| Hybrid post-quantum wrap | X25519 + ML-KEM-768 (FIPS 203), both shared secrets and both ciphertexts fed to HKDF-SHA256, then AES-256-GCM. Recovering a data key requires breaking both. | `HybridWrapper` |
| Signatures | Ed25519 (used for credentials) and ML-DSA-65 (FIPS 204) behind one interface. | `privacy/crypto.py` |
| Crypto-shredding | Account deletion destroys the member's data keys, then deletes rows. Encrypted copies that survive in a backup are unreadable. | `privacy/lifecycle.py` |
| Passwords | Argon2id. | `identity/auth.py` |
| Sessions | Random 256-bit bearer tokens; only the SHA-256 hash is stored; they expire. | `identity/auth.py` |
| Third-party identifiers | Contacts and connection names from imports are stored as HMAC-SHA256 under a server-side secret, never in clear. Two members who both imported the same contact can be linked; the contact cannot be read back. | `integrations/service.py` |
| Audit log | Append-only, each entry hashed over the previous one; `verify_chain` detects edits and removals inside the chain. Members see their own history. | `privacy/audit.py` |
| Aggregate statistics | Opt-in. Laplace noise with each member limited to three counted entries, a fixed list of labels (free text never appears; broad categories until 500 members have opted in), suppression of small values, a minimum group of 20, and one release per data change so reloading cannot average the noise away. | `privacy/dp.py`, `api/app.py` |

## What is encrypted, and what is not

Field-level encryption, under a key that belongs to one member, covers:

- **connector tokens** and **raw records imported from external sources**;
- **everything a member wrote in their own words**: the description of a need, notes on life
  events, feedback comments, the bio, "Ask" requests, notes the assistant keeps, and the
  detail of a report (the vault, `privacy/vault.py`).

Tags, numbers and dates (profile items, the kind of need, urgency, answers), the headline shown
to matches, introductions and the audit log are stored as ordinary columns, because the
matching engine queries them. They rely on disk and database encryption at rest, which this
prototype does not configure. With the default SQLite file, anyone who can read `data/` can
read those tables: they would learn tags against member ids, including any personal item a
member chose to be matched on, but not what members wrote. The full placement of every field is
in the [data map](data-map.md).

Deletion removes those rows. Crypto-shredding adds a guarantee for the encrypted stores: once
the member's key is destroyed, their sealed text is unreadable everywhere, backups included.

## Limits of the prototype

| Limit | Consequence | What production needs |
|---|---|---|
| The key service is a local JSON file (`data/local_kms.json`, mode 0600). | Whoever reads that file and the database can decrypt everything. | A managed KMS or HSM; the interface is already separate. |
| Hybrid wrap private key sits in the same file. | The post-quantum suite demonstrates the mechanism and migration path, not real protection. | Private key in an HSM or a KMS that supports ML-KEM. |
| ML-DSA is implemented and tested but not wired to anything. Credentials are signed with Ed25519. | No post-quantum signatures in use. | Hybrid signatures once verifier support exists. |
| SLH-DSA is not implemented. | The blueprint lists it; the library version here does not provide it. | Add as a third signer when needed; it suits long-lived roots, not per-request use. |
| Audit chain head is not anchored. | Someone with database write access can rewrite the whole chain consistently, or truncate the tail. | Periodic signed checkpoints stored outside the database. |
| No privacy budget across statistic releases. | Each data change produces a fresh noisy release at ε = 1; many releases weaken the guarantee. | A budget ledger or a fixed release schedule. Noise also comes from a non-cryptographic generator. |
| HMAC of low-entropy identifiers. | Anyone with the server-side secret can test guesses (for example a phone number). | Keep the secret in the KMS; consider private set intersection for contact matching. |
| No email verification, rate limiting, lockout, MFA or CSRF analysis. | Account takeover and enumeration are not addressed. | Standard hardening before any real user. |
| Bearer token in browser storage. | Script injection would expose it. The UI renders no member-supplied HTML, but this was not tested adversarially. | HttpOnly cookies, CSP, a review. |
| Exports are parsed on the server. | The server sees the whole file, including data about other people in it. | Parse in the browser or an ephemeral worker and upload only derived signals (recommended in the audit). |
| No threat model, penetration test or dependency audit. | Unknown unknowns. | All three. |
| Tested on SQLite only. | PostgreSQL behaviour, including concurrency, is unverified. | Run the suite against PostgreSQL; add row-level security. |

## Threats outside cryptography

These matter more for this product than key sizes do.

- **Fake or malicious profiles.** Trust scoring is transparent and therefore gameable.
  Verification beyond email does not exist.
- **Using introductions to harass.** Double opt-in, blocking, and never revealing a decline
  are in place. Reporting and moderation are not.
- **Inference of sensitive traits.** Political opinion, religion, health, sexuality and
  ethnicity are never derived from imported data or behaviour: such signals are dropped before
  they become even a pending inference. A member can still state them. The filter is a list of
  one taxonomy concept plus a keyword pattern over labels, in English; it will miss things, and
  a combination of harmless interests can still reveal something sensitive.
- **Path discovery leaking who knows whom.** A path is shown only if both ends allow it and
  each tie is flagged usable. A motivated member can still learn something from which paths
  appear.
- **Language-model prompt injection.** Model output is treated as a proposal and validated
  against fixed vocabularies; tools are allowlisted; external actions need approval. With a
  real model connected, imported text becomes an injection surface and needs testing.
