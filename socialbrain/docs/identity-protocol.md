# Identity protocol investigation

The blueprint asks whether SocialBrain should define a portable identity (the "SocialBrain
Identity Protocol") and how it relates to W3C Verifiable Credentials, DIDs, selective
disclosure and OAuth/OpenID Connect.

**Recommendation: do not design a new protocol. Compose existing standards, issue one
credential type, and postpone everything decentralised until a second party wants to verify
something.**

## What each standard is for

| Standard | Solves | Use in SocialBrain |
|---|---|---|
| OAuth 2.0 / OpenID Connect | Delegated access to an account elsewhere; sign-in. | Connecting sources, and "Sign in with…". This is the connector layer. It moves access, not portable facts. |
| W3C Verifiable Credentials 2.0 | A signed statement by an issuer about a subject that a third party can check without calling the issuer. | The format for anything a member takes out of SocialBrain: "this profile belongs to a verified member", "these skills were confirmed". |
| DIDs | Identifiers resolvable to keys without a central registry. | Only the simplest method is justified now (`did:key`, or `did:web` on the product domain). Ledger-based methods add cost and no benefit at this stage. |
| SD-JWT VC (IETF) | Selective disclosure: reveal some claims of a credential, hide the rest. | The right default. Simple, JSON-based, adopted by the EU digital identity wallet profile. |
| BBS signatures / zero-knowledge proofs | Unlinkable presentations and predicates ("over 18" without the birth date). | Not yet. Standardisation and library support are still moving. Revisit when a use case needs unlinkability. |
| OpenID4VCI / OpenID4VP | Protocols for issuing credentials to a wallet and presenting them. | The interoperable transport, once there is a wallet or verifier to interoperate with. |

## What the prototype implements

`privacy/credentials.py`, exposed in the Privacy page of the app:

1. The member picks attributes from their own profile. Only items they stated or confirmed can
   be included; pending inferences cannot.
2. SocialBrain signs a credential in SD-JWT form. Each claim is replaced by a salted hash;
   the claim values travel beside the token as separate disclosures.
3. The member chooses which claims to reveal and produces a presentation.
4. Anyone can verify the presentation offline against the issuer's `did:key`: the signature,
   the expiry, and that each revealed claim matches a signed hash. The verifier learns how
   many claims were withheld, not what they were.

Tests cover: tampered claims, forged signatures, expired credentials, withheld claims staying
hidden.

## What it does not do

- **No holder binding.** Whoever holds the token can present it. A real deployment binds the
  credential to a key the member controls and requires proof of possession.
- **No revocation.** A credential stays valid until it expires (90 days). Status lists are the
  standard answer.
- **Presentations are linkable.** Two verifiers who compare notes can tell it is the same
  credential.
- **No predicates.** A claim is revealed or hidden; nothing in between.
- **Not conformance-tested.** The format follows SD-JWT closely but has not been run against
  an interoperability suite, so it should be described as "SD-JWT-style".
- **One issuer key, no rotation.** `did:key` cannot rotate; `did:web` can.
- **No wallet.** The member copies a string.

## Why this matters for the product

A portable credential is the technical form of "user ownership" and "platform independence":
the value a member builds in SocialBrain (a confirmed profile, a reputation for showing up)
should be something they can carry to another service, and SocialBrain should be able to accept
equivalent credentials from elsewhere as verified input.

The second half is the more valuable one and is not built. Accepting credentials (a verified
employer, a university, a government identity wallet) would give the trust dimension real
inputs, which it currently lacks.

## Suggested sequence

1. Now: keep the credential as a demonstration. Do not market a protocol.
2. When trust becomes the bottleneck: accept third-party credentials through OpenID4VP,
   starting with whichever identity wallet the first market uses.
3. When a partner wants to verify SocialBrain members: holder binding, status lists,
   `did:web`, OpenID4VCI.
4. Only with a concrete need for unlinkability: BBS or another zero-knowledge scheme.
