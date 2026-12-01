# Milestone: Attest v2 — organizations vouch from their attested domain, quoted verdicts, on Bradbury Phase 3

Base version: [`v1.0.0`](https://github.com/cris-the-dev/genlayer-attest/tree/v1.0.0) (accepted).
Full diff: https://github.com/cris-the-dev/genlayer-attest/compare/v1.0.0...v2.0.0

## Summary

v1 let an address prove things about **itself**: its repo, its domain, its
page. Most claims worth checking are made by **someone else**: "is a
reviewer at Acme", "is on the security team", "is a member of this DAO".
In v1 the only way to back them was a page the claimant controls, which
proves nothing about the role.

v2 adds **vouched** attestations. An organization proves its domain once
(`domain` attestation). From then on, any page on that domain that names a
person's tag backs that person's claim, judged by validators against the
page. The attestation is tied to the issuer: it **lapses** while the
organization does not hold a live attestation for the domain, and it does
not survive a change of domain holder.

v2 also makes every verdict **checkable by a reader**: a supported claim
stores the passage of the source that backs it, which each validator must
find in its own copy. A source too long to judge whole is **rejected, never
cut**. The contract is ported to **Bradbury Phase 3 / GenVM v0.4**.

## What changed

| Area | v1 | v2 |
|---|---|---|
| Kinds | `github_repo`, `domain`, `web` (all about the claimant's own source) | + `vouched`: a page on a domain another address holds a live `domain` attestation for, naming the claimant's tag |
| Issuer | none | stored per vouched attestation (address and domain); subdomain pages count, look-alike domains do not; the domain holder cannot vouch for itself |
| Status | ACTIVE, REJECTED, REVOKED, SUPERSEDED, EXPIRED | + `LAPSED` (read-only): the issuer's domain attestation is revoked, expired or now held by someone else; live again if the same issuer re-attests |
| Contract views | `is_attested`, `is_attested_subject` | + `is_vouched(holder, domain)`; `get_attestation` returns `quote`, `issuer`, `issuer_domain` |
| Verdict record | verdict, fixed reason text, source hash | + the quote that backs a supported claim (8–300 chars), checked by every validator against its own copy |
| Long sources | truncated to 6,000 characters, prompt told to say false if the cut part could matter | text over 20,000 characters is `REJECTED` (`source_too_long`); nothing is judged on a cut page |
| Recheck | any active attestation | not while lapsed; a page that drops the member revokes it, an edited page stores the new quote |
| Network | Bradbury Phase 2 (GenVM v0.3, genlayer-js 2.0.0-rc.2 + patch) | Bradbury Phase 3 (GenVM v0.4, genlayer-js 2.1.0); new contract `0xAa76a4b0586b3F56604f86d97Ca958BA8585513A` |
| App | three kinds, explorer on the Phase 2 scan | + vouched in the request form, issuer and quote in the detail view, `lapsed` status; Phase 3 helpers (reads on the full node, writes wait for FINALIZED) |
| E2E | Phase 2 script | Phase 3 script: repo, page and long-page requests, then the whole vouch lifecycle with a real page change mid-run |
| Tests | 38 direct | 53 direct (+15 for vouching, lapsing, quotes and long sources) |

## Why a vouch lapses with the domain

A vouch is only as good as the issuer's control of the domain. A stored
copy of "acme.com vouched for you" would keep saying so after Acme lost the
domain, or after it changed hands. So `vouched` attestations do not copy
anything: every read (`is_attested`, `is_vouched`, `get_attestation`)
follows the issuer's current domain attestation. A revoked or expired one,
or one now held by a different address, makes the vouch lapse at once
without any transaction; the same issuer re-attesting restores it.

## Why the quote is safe to store

The leader's model picks the passage, so it is not trusted: a validator
accepts the result only if the same verdict, code and source hash match its
own, **and** the quote appears in the text it fetched itself. The quote is
therefore words the source really contains; a reader of the attestation sees
exactly what it rests on without trusting any model's prose.

## Evidence

See the [Bradbury evidence](README.md#bradbury-evidence) table: every step on
contract `0xAa76a4b0586b3F56604f86d97Ca958BA8585513A` with its transaction.
