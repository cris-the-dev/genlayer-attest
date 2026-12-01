// End-to-end on Testnet Bradbury (Phase 3), on the packed code that is deployed:
//
//   python deploy/shrink.py contracts/attest.py build/attest.py --pack
//   npm i genlayer-js@2.1.0
//   GL_PK0=0x... GL_PK1=0x... GL_PK2=0x... SWAP="ssh ..." node tests/integration/bradbury.mjs build/attest.py [contract]
//
// GL_PK0 holds attest.cristhedev.com (its tag is in /.well-known/genlayer-attest.txt), the demo
// profile page and this repo. demo/team.html on that domain names GL_PK1 as a reviewer by tag;
// GL_PK2 appears nowhere. `SWAP` is a shell command that publishes demo/team-after.html over
// demo/team.html (the reviewer leaves mid-run). Prints each tx hash and its result; exits non-zero
// on the first failed expectation.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createAccount, createClient } from "genlayer-js";
import { testnetBradbury } from "genlayer-js/chains";

const SITE = process.env.SITE ?? "https://attest.cristhedev.com";
const DOMAIN = new URL(SITE).host;
const PROFILE = `${SITE}/demo/profile.html`, TEAM = `${SITE}/demo/team.html`, LONG = `${SITE}/demo/changelog.html`;
const REPO = "cris-the-dev/genlayer-attest";
const REPO_STATEMENT = "maintains a GenLayer intelligent contract that issues attestations backed by a public source";
const ROLE = "is a reviewer of the Attest demo organisation";
// Bradbury Phase 3: writes and fee estimates go to the chain RPC (the preset default), which serves no
// gen_* methods; reads and receipts go to the public full node.
const endpoint = "https://rpc.bradbury.genlayer.com";
const a0 = createAccount(process.env.GL_PK0);
const a1 = createAccount(process.env.GL_PK1);
const a2 = createAccount(process.env.GL_PK2);
const c0 = createClient({ chain: testnetBradbury, account: a0 });
const c1 = createClient({ chain: testnetBradbury, account: a1 });
const c2 = createClient({ chain: testnetBradbury, account: a2 });
const rd = createClient({ chain: testnetBradbury, endpoint, account: a0 });
const FLAKY = /fetch failed|ECONNRESET|timed out|timeout|socket|unknown RPC|base fee|fee inputs/i;
const flaky = (e) => FLAKY.test(String(e?.details ?? e?.message) + String(e?.cause?.cause ?? ""));
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

// Reads only, so retrying a dropped connection is safe.
const fees = async (c) => {
  for (let i = 0; ; i++) {
    try { const e = await c.estimateTransactionFees({}); return { distribution: e.distribution, feeValue: e.feeValue }; }
    catch (err) { if (i >= 5 || !flaky(err)) throw err; await sleep(10); }
  }
};
const rpc = async (method, params) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json", "user-agent": "attest-e2e" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      return (await r.json()).result;
    } catch (e) { if (i >= 5) throw e; await sleep(10); }
  }
};
// The public RPC drops connections now and then; retry the wait, never the write.
async function wait(hash, waitUntil = "decided") {
  for (let i = 0; ; i++) {
    try { return await rd.waitForTransactionReceipt({ hash, waitUntil, interval: 10000, retries: 360 }); }
    catch (e) { if (i >= 5 || !flaky(e)) throw e; await sleep(10); }
  }
}
// A dropped connection while sending: send again only if the account's nonce did not move (nothing went out).
async function send(c, req) {
  for (let i = 0; ; i++) {
    const n = await rpc("eth_getTransactionCount", [c.account.address, "pending"]);
    try { return await c.writeContract(req); }
    catch (e) {
      if (i >= 5 || !flaky(e)) throw e;
      await sleep(15);
      if ((await rpc("eth_getTransactionCount", [c.account.address, "pending"])) !== n) throw e;
    }
  }
}
const check = (ok, what) => {
  console.log(ok ? "  ok  " : "  FAIL", what);
  if (!ok) process.exit(1);
};
// NOT_VOTED / NO_MAJORITY / MAJORITY_DISAGREE applied nothing (once final), so sending again is safe.
const NONE = new Set(["NO_MAJORITY", "MAJORITY_DISAGREE"]);
async function tx(c, label, functionName, args) {
  for (let i = 0; ; i++) {
    const hash = await send(c, { address, functionName, args, value: 0n, fees: await fees(c) });
    let r = await wait(hash);
    if (r.txExecutionResultName === "NOT_VOTED" || NONE.has(r.resultName)) r = await wait(hash, "finalized");
    const res = NONE.has(r.resultName) ? r.resultName : r.txExecutionResultName;
    console.log(`${label}: ${hash} ${res}`);
    if ((res !== "NOT_VOTED" && !NONE.has(res)) || i >= 5) return res;
  }
}
const ok = async (...a) => check((await tx(...a)) === "FINISHED_WITH_RETURN", `${a[1]} succeeds`);
// A rejection is a transaction that ran and reverted, never one that was not voted on.
const fails = async (what, ...a) => check((await tx(...a)) === "FINISHED_WITH_ERROR", what);
const read = async (functionName, args = []) => {
  for (let i = 0; ; i++) {
    try {
      const v = await rd.readContract({ address, functionName, args });
      const plain = (x) => (x instanceof Map ? Object.fromEntries([...x].map(([k, y]) => [k, plain(y)])) : Array.isArray(x) ? x.map(plain) : typeof x === "bigint" ? Number(x) : x);
      return plain(v);
    } catch (e) { if (i >= 5 || !flaky(e)) throw e; await sleep(10); }
  }
};
// RPC nodes behind the edge can lag the one that reported the receipt: re-read until `ok` holds (or give up).
async function settled(fn, args, ok) {
  for (let i = 0; ; i++) {
    const v = await read(fn, args);
    if (ok(v) || i >= 12) return v;
    await sleep(10);
  }
}
const flat = async (url) => (await (await fetch(url, { cache: "no-store" })).text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").toLowerCase();
const quoted = async (url, q) => q.length >= 8 && (await flat(url)).includes(q.toLowerCase().replace(/\s+/g, " "));

let address = process.argv[3];
if (!address) {
  const hash = await c0.deployContract({ code: readFileSync(process.argv[2], "utf8"), args: [], fees: await fees(c0) });
  const r = await wait(hash);
  address = r.txDataDecoded?.contractAddress;
  console.log(`deploy: ${hash} ${r.txExecutionResultName} -> ${address}`);
  check(r.txExecutionResultName === "FINISHED_WITH_RETURN", "deployed");
}
const n = Number(await read("get_count"));
const att = (i, ok) => settled("get_attestation", [n + i], ok);
const me = a0.address.toLowerCase();
check((await read("ownership_tag", [a0.address])) === `genlayer-attest:${me}`, "ownership_tag is the lowercase address");

// v1 paths, now with a stored quote.
await fails("plain http subject refused", c0, "request http", "request", ["web", PROFILE.replace("https", "http"), "builds GenLayer intelligent contracts", 30]);
await ok(c0, `request web: attestation ${n}`, "request", ["web", PROFILE, "builds GenLayer intelligent contracts", 30]);
let x = await att(0, (a) => !!a?.status);
check(x.status === "ACTIVE" && (await quoted(PROFILE, x.quote)), `web ACTIVE, quoted: “${x.quote}”`);
await ok(c0, `request github_repo: attestation ${n + 1}`, "request", ["github_repo", REPO, REPO_STATEMENT, 30]);
x = await att(1, (a) => !!a?.status);
check(x.status === "ACTIVE" && x.quote.length >= 8, `github_repo ACTIVE, quoted: “${x.quote}”`);
await ok(c0, `request web on a long page: attestation ${n + 2}`, "request", ["web", LONG, "builds GenLayer intelligent contracts", 30]);
x = await att(2, (a) => !!a?.status);
check(x.status === "REJECTED" && x.reason.startsWith("source_too_long"), `rejected, never cut: ${x.reason}`);

// v2: vouched attestations from an attested domain's page.
await fails("a page on a domain nobody attested is refused", c1, "vouched before the domain is attested", "request", ["vouched", TEAM, ROLE, 30]);
await ok(c0, `request domain ${DOMAIN}: attestation ${n + 3}`, "request", ["domain", DOMAIN, "controls the domain", 90]);
check((await att(3, (a) => !!a?.status)).status === "ACTIVE", `${DOMAIN} attested by GL_PK0`);
await fails("the issuer cannot vouch for itself", c0, "vouched by the domain holder", "request", ["vouched", TEAM, ROLE, 30]);
await ok(c2, `vouched by an address the page does not name: attestation ${n + 4}`, "request", ["vouched", TEAM, ROLE, 30]);
x = await att(4, (a) => !!a?.status);
check(x.status === "REJECTED" && x.reason.startsWith("ownership_tag_missing"), `rejected: ${x.reason}`);
await ok(c1, `vouched for a role the page does not give: attestation ${n + 5}`, "request", ["vouched", TEAM, "is the maintainer of the Attest contract", 30]);
x = await att(5, (a) => !!a?.status);
check(x.status === "REJECTED" && x.reason.startsWith("not_supported"), `rejected: ${x.reason}`);
await ok(c1, `vouched as reviewer: attestation ${n + 6}`, "request", ["vouched", TEAM, ROLE, 30]);
x = await att(6, (a) => !!a?.status);
check(x.status === "ACTIVE" && x.issuer_domain === DOMAIN && x.issuer.toLowerCase() === me && (await quoted(TEAM, x.quote)), `vouched ACTIVE by ${DOMAIN}, quoted: “${x.quote}”`);
check((await read("is_vouched", [a1.address, DOMAIN])) === true, "is_vouched(reviewer, domain)");

await ok(c2, "recheck the vouch (unchanged)", "recheck", [n + 6]);
check((await att(6, (a) => a.checks === 2)).status === "ACTIVE", "unchanged page keeps it ACTIVE");
await fails("only the holder revokes", c2, "revoke by another address", "revoke", [n + 3]);
await ok(c0, "the issuer revokes its domain attestation", "revoke", [n + 3]);
check((await att(6, (a) => a.status !== "ACTIVE")).status === "LAPSED", "the vouch LAPSED with the issuer's domain");
check((await read("is_vouched", [a1.address, DOMAIN])) === false, "is_vouched false while lapsed");
await fails("a lapsed vouch cannot be rechecked", c2, "recheck while lapsed", "recheck", [n + 6]);
await ok(c0, `the issuer attests ${DOMAIN} again: attestation ${n + 7}`, "request", ["domain", DOMAIN, "controls the domain", 90]);
check((await att(6, (a) => a.status === "ACTIVE")).status === "ACTIVE", "the vouch is live again");

console.log("the reviewer leaves: publishing the new team page…");
execSync(process.env.SWAP, { stdio: "inherit" });
check(!(await flat(TEAM)).includes(a1.address.toLowerCase()), "the team page no longer names the reviewer");
await ok(c2, "recheck the vouch after the page changed", "recheck", [n + 6]);
x = await att(6, (a) => a.status !== "ACTIVE");
check(x.status === "REVOKED" && x.reason.startsWith("ownership_tag_missing"), `REVOKED: ${x.reason}`);
check((await read("is_vouched", [a1.address, DOMAIN])) === false, "is_vouched false after the reviewer left");
console.log("contract", address, "attestations", n, "to", n + 7);
