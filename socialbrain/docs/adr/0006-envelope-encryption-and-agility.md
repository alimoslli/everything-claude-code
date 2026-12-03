# 6. Envelope encryption with suite identifiers; hashed third-party identifiers

**Status:** accepted

## Context

The blueprint asks for AES-256-GCM, envelope encryption, a key service, rotation,
post-quantum readiness and crypto agility, and forbids promising anonymity or quantum-proof
security. Imported files also contain data about people who never agreed to anything.

## Decision

- One data key per member, wrapped by a key-encryption key behind a small key-service
  interface. Tokens and raw imported records are encrypted under the member's key with
  associated data naming the owner and purpose.
- Every ciphertext and wrapped key begins with a suite identifier and key version. Two
  wrapping suites exist: AES-256-GCM and a hybrid of X25519 with ML-KEM-768.
- Deleting an account destroys the keys first.
- Identifiers of third parties are stored only as keyed hashes.
- Profile attributes stay queryable in clear and depend on storage-level encryption.

## Consequences

- Algorithms and keys can be migrated without re-encrypting bulk data.
- Deletion holds against backups for the encrypted stores.
- The local key file is a development stand-in and offers no protection against someone who
  can read the data directory.
- The hybrid suite shows the migration path. It protects nothing until its private key lives
  in hardware.

## Revisit if

Matching can move to a design where the server does not need profile attributes in clear.
That is a research question, not an engineering task.
