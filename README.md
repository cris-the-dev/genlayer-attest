# Attest — attestations backed by a public source, judged by consensus

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

On-chain reputation today is either self-declared ("I maintain X") or issued
by a trusted signer. **Attest** checks the claim against the public source
itself. An address says something about itself and points at a source; the
claim is accepted only if the source **belongs to the claimant** (it carries
their tag) and **supports the claim** (GenLayer validators read it and agree).
Attestations are non-transferable, expire, and anyone can recheck them: when
the source changes or the tag disappears, they are revoked.

**v2** ([MILESTONE.md](MILESTONE.md)) adds **vouched** attestations: an
organization that holds a `domain` attestation vouches for people by naming
their tag on any page of that domain, and the attestation lapses when the
organization loses the domain. Every supported claim now stores the passage
that backs it, which each validator must find in its own copy, and a source
over 20,000 characters is rejected instead of cut. Ported to Bradbury Phase 3
(GenVM v0.4, genlayer-js 2.1.0).

```
holder ── puts genlayer-attest:<address> in the source (repo file, domain file or page)
holder ── request(kind, subject, statement, days) ─▶ Attest
          deterministic: source exists and carries the holder's tag?
          validators:   does the source support the statement?  ─▶ ACTIVE / REJECTED
anyone ── recheck(id): unchanged bytes stay active; tag gone or unsupported ─▶ REVOKED
org (holds domain acme.com) ── lists genlayer-attest:<member> on https://acme.com/team
member ── request("vouched", "https://acme.com/team", "is a reviewer at Acme", days) ─▶ ACTIVE
          lapses while acme.com's attestation is not live, or held by someone else
other contracts ── is_attested(address, kind) / is_attested_subject(address, kind, subject) / is_vouched(address, domain)
```

## Live deployment

App: https://attest.cristhedev.com (look up any address, request, recheck, revoke; source in [`app/`](app/))  
Testnet Bradbury Phase 3 (chainId 4221): [`0xAa76a4b0586b3F56604f86d97Ca958BA8585513A`](https://explorer-bradbury.genlayer.com/address/0xAa76a4b0586b3F56604f86d97Ca958BA8585513A)

The contract targets GenVM v0.4 (`# v0.4.0` header, runner `py-genlayer:kzybg95x…`);
every transaction carries a fee deposit (`estimateTransactionFees`; the unused part is refunded).
v1 ran on Bradbury Phase 2 at `0xf8699aD2C9B815bC546c22ca8f3a7bff9c3AeF11` (tag [`v1.0.0`](https://github.com/cris-the-dev/genlayer-attest/tree/v1.0.0)).

## Bradbury evidence

`node tests/integration/bradbury.mjs build/attest.py` on Testnet Bradbury Phase 3, 2026-12-01,
against https://attest.cristhedev.com (domain file, `demo/profile.html`, `demo/team.html`,
`demo/changelog.html`) and this repository. GL_PK0 (`0xe28F…665f`) holds the domain and is the issuer;
the team page names GL_PK1 (`0xd2f7…f8eF`) as a reviewer (restored after the run); GL_PK2 (`0xFe2A…e78a`) appears nowhere. Every check passed in one run.

| Step | Tx | Result | Checked |
|---|---|---|---|
| deploy (packed `build/attest.py`, 6.2 KB) | [`0x7f2b7ccd…`](https://explorer-bradbury.genlayer.com/tx/0x7f2b7ccd485c417ed9278eae3dea3f95e80207f7dc459744a4e9f23f7b99c571) | FINISHED_WITH_RETURN | contract `0xAa76…5513A` |
| request http | [`0x99757b3d…`](https://explorer-bradbury.genlayer.com/tx/0x99757b3d859bc9c9a1e1aa57892c4a70fbae14e5824643374c16a00c09c3b072) | FINISHED_WITH_ERROR | plain http subject refused |
| request web → attestation 0 | [`0xadb593a1…`](https://explorer-bradbury.genlayer.com/tx/0xadb593a125e13db6a43562ba7ce69d555638f88c37a0e2d449bbbab9bb7fb44b) | FINISHED_WITH_RETURN | web ACTIVE, quoted: “I build GenLayer intelligent contracts” |
| request github_repo → attestation 1 | [`0x60dac45f…`](https://explorer-bradbury.genlayer.com/tx/0x60dac45f19a07d40e30354aaeac2545281018e767d5c5eb925f712665822f45b) | FINISHED_WITH_RETURN | github_repo ACTIVE, quoted: “attestations backed by a public source” |
| request web on a long page → attestation 2 | [`0x7020a7ae…`](https://explorer-bradbury.genlayer.com/tx/0x7020a7aea8d77075cae60f0137506462ff3535127935be8989cc23b9b6247f70) | FINISHED_WITH_RETURN | rejected, never cut: source_too_long: source text is over 20000 characters (rejected, never cut) |
| vouched before the domain is attested | [`0xaeecb225…`](https://explorer-bradbury.genlayer.com/tx/0xaeecb225bfbb3dd21da48612a3e1e988a12dc9e77ff8de933099375ce8eeda6a) | FINISHED_WITH_ERROR | a page on a domain nobody attested is refused |
| request domain attest.cristhedev.com → attestation 3 | [`0x4b82baae…`](https://explorer-bradbury.genlayer.com/tx/0x4b82baae7e9ff713cbf8011c58df9173104b1054c46fc7beae6ee620ecb9a45b) | FINISHED_WITH_RETURN | attest.cristhedev.com attested by GL_PK0 |
| vouched by the domain holder | [`0x95cb4cb8…`](https://explorer-bradbury.genlayer.com/tx/0x95cb4cb81c4595a9aef576691b53d35b6e9faf02564fd2d1fbd682b2185e39b0) | FINISHED_WITH_ERROR | the issuer cannot vouch for itself |
| vouched by an address the page does not name → attestation 4 | [`0xcd16132a…`](https://explorer-bradbury.genlayer.com/tx/0xcd16132a58a2b843b3c4b7bb3698b7c149ed1bd26aab5f2e15b05f322ee8032d) | FINISHED_WITH_RETURN | rejected: ownership_tag_missing: ownership tag not found in the source |
| vouched for a role the page does not give → attestation 5 | [`0x87242a93…`](https://explorer-bradbury.genlayer.com/tx/0x87242a939d403562a357d9f2dd90c93c0ed5be7dd578bcac9c3ed996e6c9c009) | FINISHED_WITH_RETURN | rejected: not_supported: source does not support the statement |
| vouched as reviewer → attestation 6 | [`0xf4c61ff9…`](https://explorer-bradbury.genlayer.com/tx/0xf4c61ff939b6a3ea36f03077304b0b91e5637068d7c5cf2447fbc229bdbde080) | FINISHED_WITH_RETURN | vouched ACTIVE by attest.cristhedev.com, quoted: “Reviewers Test account two, reviewer: checks attestation requests before each release (genlayer-attest:0xd2f72eb1bed744eef1635720632d79137cc3f8ef).”; is_vouched(reviewer, domain) |
| recheck the vouch (unchanged) | [`0x90c884b9…`](https://explorer-bradbury.genlayer.com/tx/0x90c884b992c6dba431d04d384a28cf75d20fdde9d2e29cb0ecbf36eea1bfb990) | FINISHED_WITH_RETURN | unchanged page keeps it ACTIVE |
| revoke by another address | [`0xddff16e8…`](https://explorer-bradbury.genlayer.com/tx/0xddff16e834137d8b893a70ddaf51d4260c09b9a0869250ef5e9fc1aef7dc1ff0) | FINISHED_WITH_ERROR | only the holder revokes |
| the issuer revokes its domain attestation | [`0xbd82283b…`](https://explorer-bradbury.genlayer.com/tx/0xbd82283bff8a4dc718f8b880cf893c087368feda1ceb01c4002930625cf44bf2) | FINISHED_WITH_RETURN | the vouch LAPSED with the issuer's domain; is_vouched false while lapsed |
| recheck while lapsed | [`0xdc7b4527…`](https://explorer-bradbury.genlayer.com/tx/0xdc7b4527830e21c4748d8f144458a6b206927e8d3d0b0d85e82400014e091634) | FINISHED_WITH_ERROR | a lapsed vouch cannot be rechecked |
| the issuer attests attest.cristhedev.com again → attestation 7 | [`0xaf24aa3a…`](https://explorer-bradbury.genlayer.com/tx/0xaf24aa3adf654e1c9f705bf491678b2d2f2f1ec6065dac0377b3fb9a25e2758e) | FINISHED_WITH_RETURN | the vouch is live again |
| (the team page is replaced by `team-after.html`) | – |  | the team page no longer names the reviewer |
| recheck the vouch after the page changed | [`0xc337eb9d…`](https://explorer-bradbury.genlayer.com/tx/0xc337eb9d859b82e350dac3d5682c8f50c5ee019d90d0a2b63fb193b37cdf57fd) | FINISHED_WITH_RETURN | REVOKED: ownership_tag_missing: ownership tag not found in the source; is_vouched false after the reviewer left |

## Kinds

| Kind | Subject | Ownership proof | Judged by validators |
|---|---|---|---|
| `github_repo` | `owner/repo` | GitHub API returns that repo, and `.genlayer-attest` in it contains the tag (only someone with write access can commit it) | the README supports the statement |
| `domain` | `example.com` | `https://example.com/.well-known/genlayer-attest.txt` contains the tag | nothing: the claim *is* control of the domain |
| `web` | an `https` URL | the page contains the tag | the page supports the statement |
| `vouched` | an `https` URL on a domain (or subdomain of one) another address holds a live `domain` attestation for | the page contains the claimant's tag, published by the domain's holder | the page supports the statement about that entry |

The tag is `genlayer-attest:<address, lowercase>` (`ownership_tag(address)`
returns it). Someone else's tag in the same source does not count, so a page
or repo cannot be claimed by a stranger.

A `vouched` attestation records the issuer (the domain's holder) and the
domain. It counts (`is_attested`, `is_vouched`, status `ACTIVE`) only while
that issuer still holds the current, live `domain` attestation for it. If the
issuer revokes it, lets it expire, or the domain is attested by a new holder,
it reads `LAPSED`; it is live again if the same issuer re-attests the domain.
The domain holder cannot vouch for itself (that is a `web` attestation).

## Consensus design

- **Deterministic gates first.** Repo existence, the tag and the domain file
  are checked in code; the LLM is only asked "does this source support this
  statement" and only after ownership is proven. A leader that skips the
  ownership check is rejected by every validator that does it.
- **Validators re-derive everything that is stored.** The leader's result is
  exactly `{ok, code, sha256, quote}`, and a validator accepts it only if its own
  check produced the same first three values: the verdict, the reason code
  (`supported`, `not_supported`, `unchanged`, `ownership_tag_missing`,
  `repo_not_found`, …) and the SHA-256 of the bytes it fetched itself. A
  leader cannot keep the right verdict and code while planting another hash
  (e.g. one of a README it plans to publish later), and any extra field is
  rejected.
- **The quote is checked, not trusted.** A supported claim carries the
  shortest passage (8–300 characters) of the source that backs it. Each
  validator must find it in its own copy (case, quote marks, dashes and
  spacing aside), so the stored quote is words the source really contains,
  whichever model chose them. Rejections store no quote. A validator's own
  verdict must also come with a passage in its copy, or it does not vote for
  `supported` (a stricter bar that can cost an occasional retry, never a wrong verdict).
- **No leader prose in state.** The model's one-sentence reason is not
  stored. `reason` is fixed text for the agreed code (`source supports the
  statement`, `not_supported: source does not support the statement`, …), so
  nothing on-chain is presented as validator-agreed unless validators
  derived it.
- **Rechecks are cheap when nothing changed.** Each attestation stores the
  SHA-256 of the judged bytes (tag file + README for repos). If the source is
  byte-identical, the recheck keeps it active without an LLM call. Validators
  verify the shortcut: `unchanged` is only reachable when the hash they
  computed equals the stored one, so a leader cannot claim it for a changed
  source or with a different hash. Trade-off: a source that differs per
  request (dynamic bytes) cannot reach agreement; GitHub raw files and static
  pages are byte-stable.
- **An outage never revokes.** 404/410 means the source is gone (the tag is
  missing → rejected or revoked). Any other failure — timeout, 5xx, 403, 429
  — reverts with `[EXTERNAL]`, so a GitHub rate limit cannot strip anyone's
  attestation. Validators agree on an error only if they see the same one.
- **Prompt injection.** The statement and the source are fenced between
  `<<<` and `>>>`, markers inside them are neutralised, and the prompt says
  the fenced text is data. Covered by a test.
- **Never judged on a cut page.** A source whose text is over 20,000
  characters is `REJECTED` (`source_too_long`), never truncated, so nothing
  past a cut can change the verdict.

## Rules that need no LLM

- One active attestation per holder, kind and subject: a new accepted one
  supersedes the old; a rejected re-request leaves the active one alone.
- `valid_days` 1–365. Expired attestations read as `EXPIRED` and cannot be
  rechecked. The holder can revoke at any time.
- Nothing moves value: no fees, no payouts, nothing to reconcile.

## API

| Method | Who | Notes |
|---|---|---|
| `request(kind, subject, statement, valid_days)` | holder | consensus check; stores ACTIVE or REJECTED with a reason |
| `recheck(id)` | anyone | active only; may revoke |
| `revoke(id)` | holder | |
| `is_attested(holder, kind)`, `is_attested_subject(holder, kind, subject)`, `is_vouched(holder, domain)` | view | for other contracts |
| `get_attestation(id)`, `get_holder(holder)`, `get_count()`, `ownership_tag(holder)` | view | |

## Run

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
genvm-lint check contracts/attest.py           # also caches the v0.4 runner bundle
pytest tests/direct -v                         # 53 tests
# end-to-end on Bradbury Phase 3, against the packed code (keys in GL_PK0..2, SWAP: see the script)
python deploy/shrink.py contracts/attest.py build/attest.py --pack
npm i genlayer-js@2.1.0
node tests/integration/bradbury.mjs build/attest.py
```

`genlayer-test` 0.29 drives only the pre-v0.3 SDKs; `tests/direct/conftest.py`
bridges its direct mode to the runner the contract header names (taken from
the `genvm-lint` cache). Its network mode does not target Phase 3,
so the end-to-end run uses `genlayer-js` instead.

Bradbury rejects deploys above ~20 KB of code; deploy the output of
`deploy/shrink.py` (AST-checked, 21.5 KB → 6.2 KB packed). CI re-runs all
direct tests against the packed code.

`demo/` holds the demo sources served from `attest.cristhedev.com/demo/`:
`profile.html` (the `web` source, `__TAG__` replaced with the demo account's tag),
`team.html` (the organization page naming GL_PK1 as a reviewer), `team-after.html`
(the same page after the reviewer left) and `changelog.html` (over 20,000 characters).

## Tests (53 direct)

- **Lifecycle** — github_repo issued; rejected for a missing or foreign tag, missing tag file, missing repo, renamed repo and unsupported statement; someone else's tag does not count; domain issued without any LLM call; web page with and without the tag; input validation; recheck of unchanged bytes skips the LLM; changed source re-judged and revoked; tag removed or repo gone revokes; 503/403/429 revert and leave it active; expiry; supersede; holder revoke.
- **v2** — vouched issued with issuer, domain and quote; refused without a live domain attestation (none, or a rejected one); subdomain pages count, look-alike domains do not; the domain holder cannot vouch for itself; a page naming someone else's tag is rejected; unsupported role rejected; lapses when the issuer revokes and comes back when it re-attests; does not survive a new domain holder; recheck revokes when the page drops the member and stores the new quote after an edit; a lapsed vouch cannot be rechecked; quote stored for repos; a quote not in the source reverts; a long source is rejected; validators reject a quote not in their copy, an empty or missing quote, and accept case and spacing differences.
- **Consensus (validator replay)** — agrees with an honest leader; rejects a different verdict, a leader that skipped the ownership check, forged payloads or extra fields; correct verdict and code with a forged future hash (request, recheck after a change, and the `unchanged` shortcut); correct verdict and code with a plausible-length forged note; `unchanged` claimed for a changed source; stored reason is fixed text; errors agree only when identical; malformed LLM output reverts; statement and source are fenced.

## License

MIT
