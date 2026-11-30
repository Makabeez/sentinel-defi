#!/usr/bin/env node
// One-time backfill of past program upgrades into the change log that
// trustScore.js keeps (.sentinel-trust-history.json).
//
// For each program it walks the ProgramData account's transaction history and
// keeps the transactions whose logs say the upgradeable loader replaced that
// program ("Upgraded program <id>" / "Deployed program <id>"). Lamport
// transfers and other noise touching ProgramData are skipped.
//
//   node src/monitors/backfillUpgrades.js                # registry from the API
//   node src/monitors/backfillUpgrades.js --max 3000     # signatures per program
//
// Uses SOLANA_RPC_URL (or HELIUS_RPC_URL) when set: about one request per
// signature, so a few thousand per program at most.

const fs = require('fs');
const path = require('path');
const { Connection, PublicKey } = require('@solana/web3.js');
const { getTxRaw } = require('./rpcTx');

const RPC = process.env.HELIUS_RPC_URL || process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const SENTINEL_API = process.env.SENTINEL_API || 'http://127.0.0.1:8080';
const HISTORY_PATH =
  process.env.TRUST_HISTORY_PATH || path.join(__dirname, '../../.sentinel-trust-history.json');
const LOADER = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : dflt;
};
const MAX = Number(arg('max', 2000));
const DELAY = Number(process.env.RPC_DELAY_MS || (RPC.includes('mainnet-beta') ? 400 : 60));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function registry() {
  const res = await fetch(`${SENTINEL_API}/api/protocols`);
  return (await res.json()).filter((p) => p.programId);
}

async function upgradesFor(connection, programId) {
  const program = new PublicKey(programId);
  const [programData] = PublicKey.findProgramAddressSync([program.toBuffer()], LOADER);
  const found = [];
  let before;
  let seen = 0;
  while (seen < MAX) {
    const sigs = await connection.getSignaturesForAddress(programData, { limit: 1000, before });
    if (!sigs.length) break;
    for (const s of sigs) {
      seen++;
      if (s.err) continue;
      await sleep(DELAY);
      const tx = await getTxRaw(connection, s.signature);
      const logs = tx?.meta?.logMessages || [];
      if (logs.some((l) => l.includes(`Upgraded program ${programId}`) || l.includes(`Deployed program ${programId}`))) {
        found.push({ slot: s.slot, at: new Date((s.blockTime || tx.blockTime) * 1000).toISOString() });
      }
      if (seen >= MAX) break;
    }
    before = sigs[sigs.length - 1].signature;
    if (sigs.length < 1000) break;
  }
  return { found, seen };
}

(async () => {
  const connection = new Connection(RPC, 'confirmed');
  const list = await registry();
  let h = {};
  try {
    h = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
  } catch {
    /* none yet */
  }
  for (const p of list) {
    try {
      const { found, seen } = await upgradesFor(connection, p.programId);
      const entry = h[p.programId] || { last: null, events: [] };
      for (const u of found) {
        if (!entry.events.some((e) => e.kind === 'upgrade' && e.slot === u.slot))
          entry.events.push({ at: u.at, kind: 'upgrade', text: 'Program upgraded', slot: u.slot });
      }
      entry.events.sort((a, b) => a.at.localeCompare(b.at));
      h[p.programId] = entry;
      fs.writeFileSync(HISTORY_PATH, JSON.stringify(h, null, 2));
      console.log(`${p.name}: ${found.length} upgrades in ${seen} transactions`);
    } catch (err) {
      console.log(`${p.name}: failed (${err.message})`);
    }
  }
})();
