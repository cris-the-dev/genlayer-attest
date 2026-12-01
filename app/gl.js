// Wallet + contract helpers for the Attest app (testnet Bradbury Phase 3, MetaMask).
import { createClient, testnetBradbury } from "./genlayer.js"; // bundle of genlayer-js 2.1.0 (see README)

export const EXPLORER = "https://explorer-bradbury.genlayer.com";
// Bradbury Phase 3: the chain RPC (the preset default) takes writes and fee estimates but serves no gen_*;
// reads, receipts and logs go to the public full node.
const RPC = "https://rpc.bradbury.genlayer.com";
const CHAIN_HEX = "0x" + testnetBradbury.id.toString(16);
const NOT_APPLIED = ["UNDETERMINED", "CANCELED", "LEADER_TIMEOUT", "VALIDATORS_TIMEOUT"];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Integers stay exact: small ones become numbers, anything past 2^53 stays a BigInt.
export const plain = (v) =>
  v instanceof Map ? Object.fromEntries([...v].map(([k, x]) => [String(k), plain(x)]))
  : Array.isArray(v) ? v.map(plain)
  : typeof v === "bigint" ? (Number.isSafeInteger(Number(v)) ? Number(v) : v) : v;

const reader = createClient({ chain: testnetBradbury, endpoint: RPC });
let account = null;

export function contract(address) {
  return {
    address,
    // Reads the finalized state: what the page shows cannot be rolled back by an appeal.
    // A dropped request ("Failed to fetch": RPC hiccup, flaky network) is retried; a contract error is not.
    read: async (functionName, args = []) => {
      for (let i = 0; ; i++) {
        try {
          return plain(await reader.readContract({ address, functionName, args, jsonSafeReturn: false, transactionHashVariant: "latest-final" }));
        } catch (e) {
          if (i >= 4 || !/fetch|network|timed? ?out/i.test(e.message)) throw e;
          await sleep(1500 * (i + 1));
        }
      }
    },
    // Sends a tx through MetaMask and resolves only once it is FINALIZED with a successful execution result.
    write: async (functionName, args = [], value = 0n, { onHash, onProgress } = {}) => {
      if (!account) throw new Error("Connect a wallet first");
      const client = createClient({ chain: testnetBradbury, account });
      // Bradbury rejects transactions without a fee deposit; the unused part is refunded.
      const e = await client.estimateTransactionFees({});
      const fees = { distribution: e.distribution, feeValue: e.feeValue };
      const hash = await client.writeContract({ address, functionName, args, value, fees });
      onHash?.(hash);
      const deadline = Date.now() + 60 * 60_000;
      let last = null, since = Date.now();
      while (Date.now() < deadline) {
        let t;
        try { t = await reader.getTransaction({ hash }); } catch { await sleep(5000); continue; } // a lagging RPC node
        const s = t.statusName ?? String(t.status), res = t.txExecutionResultName;
        if (s !== last) { last = s; since = Date.now(); onProgress?.(s, res, hash); }
        if (s === "FINALIZED") {
          if (res === "FINISHED_WITH_RETURN") return hash;
          throw Object.assign(new Error("The contract rejected this transaction. Nothing changed on-chain."), { hash });
        }
        // An appeal can still revive these, so give them 10 minutes before reporting.
        if (NOT_APPLIED.includes(s) && Date.now() - since > 10 * 60_000)
          throw Object.assign(new Error(`Validators did not reach a decision (${s}). Nothing changed on-chain; you can try again.`), { hash });
        await sleep(5000);
      }
      throw Object.assign(new Error("Not finalized after 60 minutes. Nothing is assumed: check the transaction in the explorer before retrying."), { hash });
    },
  };
}

export async function connect() {
  const eth = window.ethereum;
  if (!eth) throw new Error("No wallet found. Install MetaMask to send transactions; reading works without one.");
  [account] = await eth.request({ method: "eth_requestAccounts" });
  if ((await eth.request({ method: "eth_chainId" })).toLowerCase() !== CHAIN_HEX) {
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_HEX }] });
    } catch (e) {
      if (e.code !== 4902) throw e;
      await eth.request({ method: "wallet_addEthereumChain", params: [{
        chainId: CHAIN_HEX, chainName: "GenLayer Bradbury Testnet",
        nativeCurrency: { name: "GEN", symbol: "GEN", decimals: 18 },
        rpcUrls: testnetBradbury.rpcUrls.default.http, blockExplorerUrls: [EXPLORER],
      }] });
    }
  }
  return account;
}

export const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const $ = (sel) => document.querySelector(sel);

// Wire the header "Connect wallet" button.
export function wireWallet(onConnected) {
  const btn = $("#connect");
  btn.addEventListener("click", async () => {
    try {
      const a = await connect();
      btn.textContent = short(a);
      btn.disabled = true;
      onConnected?.(a);
    } catch (e) { status(e.message, true); }
  });
}

export function status(msg, isError = false, hash) {
  const el = $("#status");
  el.hidden = !msg;
  el.className = isError ? "status err" : "status";
  el.innerHTML = esc(msg) + (hash ? ` <a href="${EXPLORER}/tx/${hash}">view tx ↗</a>` : "");
}

const STAGE = {
  ACCEPTED: "accepted by validators, waiting for finality (several minutes; nothing is final yet)…",
  FINALIZED: "finalized, reading the contract back…",
};

// Run a write and confirm it: FINALIZED + successful execution + `check()` true on the finalized state.
// Returns true only when all three hold.
export async function send(c, label, fn, args, value = 0n, check) {
  status(`${label}: confirm in your wallet…`);
  let hash;
  try {
    hash = await c.write(fn, args, value, {
      onHash: (h) => status(`${label}: submitted, waiting for validators…`, false, h),
      onProgress: (s, res, h) => status(`${label}: ${STAGE[s] ?? `${s.toLowerCase().replaceAll("_", " ")}…`}${s === "ACCEPTED" && res === "FINISHED_WITH_ERROR" ? " (the contract reported an error)" : ""}`, false, h),
    });
    // The finalized-state read can trail the receipt by a few seconds.
    for (let i = 0; check && i < 12; i++) {
      if (await check()) break;
      if (i === 11) throw Object.assign(new Error("finalized, but reading the contract back does not show the change yet. Reload before acting again."), { hash });
      await sleep(5000);
    }
    status(`${label}: finalized and confirmed on-chain.`, false, hash);
    return true;
  } catch (e) {
    status(`${label}: ${e.shortMessage ?? e.message}`, true, e.hash ?? hash);
    return false;
  }
}
