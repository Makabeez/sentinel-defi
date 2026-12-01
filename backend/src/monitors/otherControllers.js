// Resolves upgrade authorities that are PDAs of something other than Squads v4:
//
//   - Squads v3 (SMPLecH…): vault PDA = ["squad", multisig, u32 LE index, "authority"]
//   - Serum / Coral multisig (msigmtwz…): signer PDA = [multisig, nonce]
//   - Wormhole programs: upgrade PDA = ["upgrade"] of the program itself,
//     controlled by a quorum of the core bridge's current guardian set
//
// Every match is confirmed by re-deriving the PDA from what is on chain, so a
// result is never a guess. Discovery reads the authority's recent transactions,
// which costs a few RPC calls (no getProgramAccounts).

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { PublicKey } = require('@solana/web3.js');
const { getTxRaw, accountKeysOf } = require('./rpcTx');

const SQUADS_V3 = new PublicKey('SMPLecH534NA9acpos4G6x7uf3LWbCAwZQE9e8ZekMu');
const SERUM_MULTISIG = new PublicKey('msigmtwzgXJHj2ext4XJjCDmpbcMuufFb5cHuwg6Xdt');
const WORMHOLE_CORE = new PublicKey('worm2ZoG2kUd4vFXhvjh93UUH596ayRfgQ2MgjNMTth');
const WORMHOLE_PROGRAMS = [
  'worm2ZoG2kUd4vFXhvjh93UUH596ayRfgQ2MgjNMTth', // core bridge
  'wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb', // token bridge (Portal)
  'WnFt12ZrnzZrFZkt2xsNsaNWoQribnuQ5B5FrDbwDhD', // NFT bridge
];

const disc = (name) => crypto.createHash('sha256').update(`account:${name}`).digest().subarray(0, 8);
const V3_MS = disc('Ms');
const SERUM_MS = disc('Multisig');

function u32le(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
}

// Squads v3 Ms: disc 8 | threshold u16 | authority_index u16 | tx_index u32 |
// ms_change_index u32 | bump u8 | create_key 32 | allow_external_execute u8 | keys vec
function decodeV3(data) {
  if (!data.subarray(0, 8).equals(V3_MS)) return null;
  const threshold = data.readUInt16LE(8);
  const authorityIndex = data.readUInt16LE(10);
  const n = data.readUInt32LE(8 + 2 + 2 + 4 + 4 + 1 + 32 + 1);
  return { threshold, authorityIndex, members: n };
}

// Serum multisig: disc 8 | owners vec<Pubkey> | threshold u64 | nonce u8 | seqno u32
function decodeSerum(data) {
  if (!data.subarray(0, 8).equals(SERUM_MS)) return null;
  const n = data.readUInt32LE(8);
  const off = 12 + n * 32;
  return { members: n, threshold: Number(data.readBigUInt64LE(off)), nonce: data[off + 8] };
}

async function wormholeGuardians(connection, programId, authority) {
  if (!WORMHOLE_PROGRAMS.includes(programId)) return null;
  const [upgrade] = PublicKey.findProgramAddressSync([Buffer.from('upgrade')], new PublicKey(programId));
  if (!upgrade.equals(authority)) return null;
  const [bridge] = PublicKey.findProgramAddressSync([Buffer.from('Bridge')], WORMHOLE_CORE);
  const b = await connection.getAccountInfo(bridge);
  if (!b) return null;
  const index = b.data.readUInt32LE(0);
  const idx = Buffer.alloc(4);
  idx.writeUInt32BE(index);
  const [gs] = PublicKey.findProgramAddressSync([Buffer.from('GuardianSet'), idx], WORMHOLE_CORE);
  const g = await connection.getAccountInfo(gs);
  if (!g) return null;
  const members = g.data.readUInt32LE(4);
  return {
    kind: 'wormhole-guardians',
    controller: gs.toBase58(),
    threshold: Math.floor((members * 2) / 3) + 1,
    members,
    timelockSeconds: 0,
    detail: `Wormhole guardians ${Math.floor((members * 2) / 3) + 1}/${members}, via governance VAA`,
  };
}

async function candidatesFromHistory(connection, authority, maxTx = 12) {
  const sigs = await connection.getSignaturesForAddress(authority, { limit: 50 });
  const keys = new Set();
  let read = 0;
  for (const s of sigs) {
    if (s.err || read >= maxTx) continue;
    read++;
    const tx = await getTxRaw(connection, s.signature);
    accountKeysOf(tx).forEach((k) => keys.add(k));
  }
  keys.delete(authority.toBase58());
  return [...keys];
}

// Once found, a controller is remembered: spam transactions sent to the
// authority can push the real multisig transactions out of its recent history.
const CACHE_PATH =
  process.env.CONTROLLER_CACHE_PATH || path.join(__dirname, '../../.sentinel-controller-cache.json');

function loadCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function saveCache(cache) {
  try {
    fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2));
  } catch {
    /* best effort */
  }
}

// Does this account control `auth`? Re-derives the PDA, so a stale cache entry
// or an unrelated account can never match.
function matchController(key, info, auth) {
  if (!info) return null;

  if (info.owner.equals(SQUADS_V3)) {
    const ms = decodeV3(info.data);
    if (!ms) return null;
    for (let v = 0; v <= Math.max(ms.authorityIndex, 10); v++) {
      const [pda] = PublicKey.findProgramAddressSync(
        [Buffer.from('squad'), key.toBuffer(), u32le(v), Buffer.from('authority')],
        SQUADS_V3
      );
      if (pda.equals(auth)) {
        return {
          kind: 'squads-v3',
          controller: key.toBase58(),
          threshold: ms.threshold,
          members: ms.members,
          timelockSeconds: 0,
          detail: `Squads v3 ${ms.threshold}/${ms.members}`,
        };
      }
    }
  }

  if (info.owner.equals(SERUM_MULTISIG)) {
    const ms = decodeSerum(info.data);
    if (!ms) return null;
    try {
      const pda = PublicKey.createProgramAddressSync([key.toBuffer(), Buffer.from([ms.nonce])], SERUM_MULTISIG);
      if (pda.equals(auth)) {
        return {
          kind: 'serum-multisig',
          controller: key.toBase58(),
          threshold: ms.threshold,
          members: ms.members,
          timelockSeconds: 0,
          detail: `Serum multisig ${ms.threshold}/${ms.members}`,
        };
      }
    } catch {
      /* nonce gives an on-curve point: not this one */
    }
  }
  return null;
}

async function resolveOtherController(connection, authority, programId) {
  const auth = typeof authority === 'string' ? new PublicKey(authority) : authority;

  const wh = await wormholeGuardians(connection, programId, auth);
  if (wh) return wh;

  const cache = loadCache();
  const cached = cache[auth.toBase58()];
  if (cached) {
    const key = new PublicKey(cached);
    const hit = matchController(key, await connection.getAccountInfo(key), auth);
    if (hit) return hit;
  }

  const keys = await candidatesFromHistory(connection, auth);
  for (let i = 0; i < keys.length; i += 100) {
    const batch = keys.slice(i, i + 100).map((k) => new PublicKey(k));
    const infos = await connection.getMultipleAccountsInfo(batch);
    for (let j = 0; j < batch.length; j++) {
      const hit = matchController(batch[j], infos[j], auth);
      if (hit) {
        cache[auth.toBase58()] = hit.controller;
        saveCache(cache);
        return hit;
      }
    }
  }
  return null;
}

module.exports = { resolveOtherController };
