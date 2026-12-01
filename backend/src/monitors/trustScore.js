/**
 * Sentinel — governance trust score, derived on-chain
 *
 * Replaces hand-typed scores with values read from chain state. Every number
 * here traces to an account you can inspect yourself.
 *
 * What it reads, for any Solana program:
 *   1. Program upgrade authority     — can anyone replace the code, and who?
 *   2. Authority model               — immutable / DAO / multisig / single key
 *   3. Timelock                      — Squads time_lock or governance hold-up
 *   4. Change recency                — when the authority or bytecode last moved
 *
 * What it deliberately does NOT score: audits. Audit counts are not on-chain,
 * and inventing a number for them is how trust scores become decoration.
 *
 * Usage:
 *   node src/monitors/trustScore.js                        # score the registry
 *   node src/monitors/trustScore.js --programs <id>,<id>
 *   node src/monitors/trustScore.js --json
 *   node src/monitors/trustScore.js --watch                # poll + alert on change
 *
 * Alerts fire on the transitions that precede exploits:
 *   AUTHORITY_CHANGED   upgrade authority replaced
 *   TIMELOCK_REDUCED    delay shortened or removed
 *   THRESHOLD_LOWERED   multisig made easier to clear
 *   PROGRAM_UPGRADED    bytecode redeployed
 *   SCORE_DROP          composite fell by 10+
 *
 * Env:
 *   SOLANA_RPC_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, SENTINEL_WEBHOOK_URL
 *   SENTINEL_API           registry source (default http://localhost:8080)
 *   TRUST_POLL_INTERVAL    watch interval ms (default 900000 = 15 min)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { Connection, PublicKey } = require('@solana/web3.js');
const splGov = require('@solana/spl-governance');
const { resolveVault } = require('./squadsResolver');
const { resolveOtherController } = require('./otherControllers');

const RPC_URL =
  process.env.HELIUS_RPC_URL ||
  process.env.SOLANA_RPC_URL ||
  'https://api.mainnet-beta.solana.com';

const SENTINEL_API = process.env.SENTINEL_API || 'http://localhost:8080';
const STATE_PATH =
  process.env.TRUST_STATE_PATH || path.join(__dirname, '../../.sentinel-trust-state.json');
const POLL_INTERVAL = Number(process.env.TRUST_POLL_INTERVAL || 15 * 60 * 1000);
// Public snapshot read by the API and dashboard. Separate from the diff state so
// the dashboard can never corrupt the change-detection baseline.
const PUBLIC_PATH =
  process.env.TRUST_PUBLIC_PATH || path.join(__dirname, '../../.sentinel-trust-scores.json');
// Change log per program: upgrades and every change to who controls it.
const HISTORY_PATH =
  process.env.TRUST_HISTORY_PATH || path.join(__dirname, '../../.sentinel-trust-history.json');
const RPC_DELAY_MS = Number(process.env.RPC_DELAY_MS || 250);

const SYSTEM_PROGRAM = '11111111111111111111111111111111';
const BPF_UPGRADEABLE = 'BPFLoaderUpgradeab1e11111111111111111111111';
const SQUADS_V4 = 'SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf';
const SPL_GOVERNANCE = 'GovER5Lthms3bLBqWub97yVrMmEogzX7xNjdXpPPCVZw';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Chain reads
// ---------------------------------------------------------------------------

/**
 * An upgradeable program account holds only a pointer:
 *   [u32 enum = 2][pubkey programdata]
 * Slice it rather than downloading the account.
 */
async function programDataAddress(connection, programId) {
  const info = await connection.getAccountInfo(new PublicKey(programId), {
    dataSlice: { offset: 0, length: 36 },
  });
  if (!info) return { error: 'program account not found' };
  if (!info.executable) {
    return {
      error: `not an executable program (owner ${info.owner.toBase58().slice(0, 12)}… — likely a token mint or wallet)`,
    };
  }
  if (info.owner.toBase58() !== BPF_UPGRADEABLE) {
    // Executable, but under a loader with no upgrade path: the code cannot change.
    return { immutable: true, reason: 'deployed under a non-upgradeable loader' };
  }
  if (info.data.length < 36) return { error: 'unexpected program account layout' };
  return { programData: new PublicKey(info.data.subarray(4, 36)) };
}

/**
 * ProgramData layout:
 *   [u32 enum = 3][u64 last_deploy_slot][u8 has_authority][pubkey authority][bytecode...]
 * The dataSlice keeps this cheap — the bytecode can be megabytes.
 */
async function readProgramData(connection, programDataPubkey) {
  const info = await connection.getAccountInfo(programDataPubkey, {
    dataSlice: { offset: 0, length: 45 },
  });
  if (!info || info.data.length < 13) return { error: 'programdata unreadable' };

  const lastDeploySlot = Number(info.data.readBigUInt64LE(4));
  const hasAuthority = info.data[12] === 1;
  const authority =
    hasAuthority && info.data.length >= 45
      ? new PublicKey(info.data.subarray(13, 45))
      : null;

  return { lastDeploySlot, authority };
}

/** Squads v4 Multisig (anchor): 8 disc | create_key 32 | config_authority 32 | threshold u16 | time_lock u32 */
function decodeSquads(data) {
  try {
    if (data.length < 78) return null;
    const threshold = data.readUInt16LE(72);
    const timeLock = data.readUInt32LE(74);
    // members Vec sits after rent_collector Option<Pubkey> + bump; probe both shapes
    let cursor = 94;
    const hasRentCollector = data[cursor] === 1;
    cursor += hasRentCollector ? 33 : 1;
    cursor += 1; // bump
    let memberCount = null;
    if (data.length >= cursor + 4) {
      const n = data.readUInt32LE(cursor);
      if (n > 0 && n < 500) memberCount = n;
    }
    // Sanity gate: a threshold above the member count means we mis-parsed.
    if (threshold < 1 || (memberCount !== null && threshold > memberCount)) return null;
    return { threshold, timeLockSeconds: timeLock, memberCount };
  } catch {
    return null;
  }
}

async function otherController(connection, authority, programId) {
  try {
    const r = await resolveOtherController(connection, authority, programId);
    if (!r) return null;
    return {
      model: 'multisig',
      detail: r.detail,
      authority: authority.toBase58(),
      threshold: r.threshold,
      members: r.members,
      timelockSeconds: r.timelockSeconds,
      multisig: r.controller,
      controllerKind: r.kind,
    };
  } catch (err) {
    // An RPC failure is not evidence: fail the pass for this program so the
    // last good score stays up (marked stale) instead of a wrong PDA score.
    throw new Error(`controller lookup failed: ${err.message}`);
  }
}

async function classifyAuthority(connection, authority, programId) {
  if (!authority) return { model: 'immutable', detail: 'upgrade authority revoked' };

  // A System-Program-owned address is only a "single key" if it is ON the ed25519
  // curve. Off-curve means it is a PDA — a Squads vault or program authority with
  // no private key in existence. Conflating the two libels well-governed protocols.
  const onCurve = PublicKey.isOnCurve(authority.toBytes());

  const info = await connection.getAccountInfo(authority);
  if (!info) {
    return onCurve
      ? {
          model: 'single-key',
          detail: 'unfunded keypair holds upgrade authority',
          authority: authority.toBase58(),
        }
      : (await otherController(connection, authority, programId)) || {
          model: 'pda',
          detail: 'PDA (no account data) — resolve the controlling program manually',
          authority: authority.toBase58(),
        };
  }

  const owner = info.owner.toBase58();

  if (owner === SYSTEM_PROGRAM) {
    if (onCurve) {
      return {
        model: 'single-key',
        detail: 'a single keypair can replace the program',
        authority: authority.toBase58(),
      };
    }
    // Off-curve: a PDA. Try to resolve it to the Squads multisig behind it,
    // because "PDA" alone hides the difference between 7-of-17 and 1-of-1.
    let squads = null;
    try {
      squads = await resolveVault(connection, authority);
    } catch (err) {
      console.warn(`[trust] squads resolution failed: ${err.message}`);
    }

    if (squads && squads.threshold) {
      return {
        model: 'multisig',
        detail: `Squads v4 ${squads.threshold}/${squads.members}`,
        authority: authority.toBase58(),
        threshold: squads.threshold,
        members: squads.members,
        timelockSeconds: squads.timeLockSeconds,
        multisig: squads.multisig,
      };
    }

    if (squads && squads.multisig) {
      // Vault resolved but the config read failed — say so rather than implying
      // this is an unknown controller. Re-running will pick it up from cache.
      return {
        model: 'pda',
        detail: `Squads vault of ${squads.multisig.slice(0, 8)}… — config read failed, retry`,
        authority: authority.toBase58(),
        multisig: squads.multisig,
      };
    }

    const other = await otherController(connection, authority, programId);
    if (other) return other;

    return {
      model: 'pda',
      detail: 'PDA — no private key; not a Squads vault, controller unresolved',
      authority: authority.toBase58(),
    };
  }

  if (owner === SQUADS_V4) {
    const decoded = decodeSquads(info.data);
    if (decoded) {
      return {
        model: 'multisig',
        detail: `Squads v4 ${decoded.threshold}/${decoded.memberCount ?? '?'}`,
        authority: authority.toBase58(),
        threshold: decoded.threshold,
        members: decoded.memberCount,
        timelockSeconds: decoded.timeLockSeconds,
      };
    }
    return {
      model: 'multisig',
      detail: 'Squads v4 (config not parsed)',
      authority: authority.toBase58(),
    };
  }

  if (owner === SPL_GOVERNANCE) {
    try {
      const accounts = await splGov.getGovernanceAccounts(
        connection,
        new PublicKey(SPL_GOVERNANCE),
        splGov.Governance,
        []
      );
      const match = accounts.find((a) => a.pubkey.equals(authority));
      const cfg = match?.account?.config ?? {};
      const holdUp = Number(cfg.minInstructionHoldUpTime ?? 0);
      const thr =
        cfg.communityVoteThreshold?.value ?? cfg.voteThresholdPercentage?.value ?? null;
      return {
        model: 'dao',
        detail: `spl-governance${thr ? `, ${thr}% quorum` : ''}`,
        authority: authority.toBase58(),
        quorumPct: thr ? Number(thr) : null,
        timelockSeconds: holdUp,
      };
    } catch {
      return { model: 'dao', detail: 'spl-governance', authority: authority.toBase58() };
    }
  }

  return {
    model: 'program-controlled',
    detail: `owned by ${owner.slice(0, 8)}… (unidentified)`,
    authority: authority.toBase58(),
    ownerProgram: owner,
  };
}

// When the program was last upgraded: the block time of ProgramData's
// last-deploy slot. Transactions that merely mention the ProgramData account
// (anyone can send it lamports) say nothing about the authority, so they are
// not used.
async function lastAuthorityActivity(connection, lastDeploySlot) {
  if (!lastDeploySlot) return { status: 'unavailable' };
  try {
    const blockTime = await connection.getBlockTime(lastDeploySlot);
    if (!blockTime) return { status: 'unavailable' };
    return { status: 'ok', blockTime };
  } catch {
    return { status: 'unavailable' };
  }
}

// ---------------------------------------------------------------------------
// Scoring — three factors, all derivable. Audits are excluded on purpose.
// ---------------------------------------------------------------------------

function scoreAuthority(cls) {
  switch (cls.model) {
    case 'immutable':
      return { points: 45, max: 45, label: 'Immutable — code cannot be replaced' };
    case 'dao':
      return { points: 32, max: 45, label: `DAO-governed (${cls.detail})` };
    case 'multisig': {
      const t = cls.threshold ?? 0;
      const m = cls.members ?? 0;
      let p = 20;
      if (t >= 2) p = 26;
      if (t >= 3 && m >= 5) p = 34;
      if (t >= 4 && m >= 7) p = 38;
      return { points: p, max: 45, label: `Multisig (${cls.detail})` };
    }
    case 'program-controlled':
      return { points: 18, max: 45, label: `Program-controlled (${cls.detail})` };
    case 'pda':
      return {
        points: 22,
        max: 45,
        label: `PDA-controlled — ${cls.detail} [VERIFY]`,
      };
    default:
      return { points: 4, max: 45, label: 'Single key controls upgrades' };
  }
}

function scoreTimelock(cls) {
  const s = cls.timelockSeconds ?? 0;
  if (cls.model === 'immutable') return { points: 30, max: 30, label: 'No upgrade path' };
  if (cls.model === 'pda' && !s)
    return { points: 12, max: 30, label: 'Timelock unknown — controlling program unresolved' };
  if (!s) return { points: 0, max: 30, label: 'No timelock — changes land immediately' };
  const hours = s / 3600;
  if (hours >= 72) return { points: 30, max: 30, label: `${hours.toFixed(0)}h timelock` };
  if (hours >= 24) return { points: 22, max: 30, label: `${hours.toFixed(0)}h timelock` };
  if (hours >= 6) return { points: 14, max: 30, label: `${hours.toFixed(1)}h timelock` };
  return { points: 6, max: 30, label: `${hours.toFixed(1)}h timelock — minimal delay` };
}

function scoreRecency(activity) {
  if (!activity || activity.status !== 'ok') {
    // Fixed mid value: unknown is unknown, and must not vary by RPC provider.
    return { points: 12, max: 25, label: 'Upgrade date unavailable from this RPC' };
  }
  const days = (Date.now() / 1000 - activity.blockTime) / 86400;
  if (days >= 180) return { points: 25, max: 25, label: `Last upgraded ${days.toFixed(0)} days ago` };
  if (days >= 90) return { points: 21, max: 25, label: `Last upgraded ${days.toFixed(0)} days ago` };
  if (days >= 30) return { points: 16, max: 25, label: `Last upgraded ${days.toFixed(0)} days ago` };
  if (days >= 7) return { points: 10, max: 25, label: `Upgraded ${days.toFixed(0)} days ago` };
  return { points: 3, max: 25, label: `Upgraded ${days.toFixed(1)} days ago — very recent` };
}

function tierFor(score) {
  if (score >= 85) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 50) return 'fair';
  if (score >= 30) return 'weak';
  return 'critical';
}

async function scoreProgram(connection, { id, name, programId }) {
  const base = { id, name, programId, scoredAt: new Date().toISOString() };

  const addr = await programDataAddress(connection, programId);
  if (addr.error) return { ...base, error: addr.error };

  let cls;
  let lastDeploySlot = null;
  let lastActivity = { status: 'unavailable' };

  if (addr.immutable) {
    cls = { model: 'immutable', detail: addr.reason };
  } else {
    await sleep(RPC_DELAY_MS);
    const pd = await readProgramData(connection, addr.programData);
    if (pd.error) return { ...base, error: pd.error };
    lastDeploySlot = pd.lastDeploySlot;
    await sleep(RPC_DELAY_MS);
    cls = await classifyAuthority(connection, pd.authority, programId);
    await sleep(RPC_DELAY_MS);
    lastActivity = await lastAuthorityActivity(connection, lastDeploySlot);
  }

  const factors = [scoreAuthority(cls), scoreTimelock(cls), scoreRecency(lastActivity)];
  const score = factors.reduce((s, f) => s + f.points, 0);

  return {
    ...base,
    score,
    tier: tierFor(score),
    model: cls.model,
    authority: cls.authority ?? null,
    threshold: cls.threshold ?? null,
    members: cls.members ?? null,
    timelockSeconds: cls.timelockSeconds ?? 0,
    multisig: cls.multisig ?? null,
    lastDeploySlot,
    lastActivity: lastActivity.status === 'ok' ? lastActivity.blockTime : null,
    factors,
  };
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

async function loadRegistry(programsArg) {
  if (programsArg) {
    return programsArg.split(',').map((p) => {
      const [programId, name] = p.split(':');
      return { id: (name || programId).toLowerCase(), name: name || programId, programId };
    });
  }
  // The API and this watcher start together under PM2, and the API takes a
  // few seconds to boot, so wait for it instead of exiting on the first miss.
  const attempts = Number(process.env.REGISTRY_RETRIES || 24);
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(`${SENTINEL_API}/api/protocols`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const list = await res.json();
      return list
        .filter((p) => p.programId)
        .map((p) => ({ id: p.id, name: p.name, programId: p.programId }));
    } catch (err) {
      lastErr = err;
      if (i < attempts) await sleep(5000);
    }
  }
  throw new Error(
    `could not load registry from ${SENTINEL_API}/api/protocols (${lastErr.message}). ` +
      'Pass --programs <id>[:name],... instead.'
  );
}

// ---------------------------------------------------------------------------
// Change detection
// ---------------------------------------------------------------------------

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function saveState(state) {
  try {
    fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
  } catch (err) {
    console.warn(`[trust] could not persist state: ${err.message}`);
  }
}

function diffAgainst(previous, current) {
  if (!previous) return [];
  const alerts = [];
  const base = {
    protocol: current.name,
    programId: current.programId,
    detectedAt: new Date().toISOString(),
    source: 'trust-score',
  };

  if (previous.authority !== current.authority) {
    alerts.push({
      ...base,
      severity: 'critical',
      code: 'AUTHORITY_CHANGED',
      message: `${current.name}: upgrade authority changed from ${previous.authority || 'none'} to ${current.authority || 'none'}.`,
    });
  }

  if ((current.timelockSeconds || 0) < (previous.timelockSeconds || 0)) {
    alerts.push({
      ...base,
      severity: 'critical',
      code: 'TIMELOCK_REDUCED',
      message: `${current.name}: timelock cut from ${(previous.timelockSeconds / 3600).toFixed(1)}h to ${(current.timelockSeconds / 3600).toFixed(1)}h.`,
    });
  }

  if (
    previous.threshold != null &&
    current.threshold != null &&
    current.threshold < previous.threshold
  ) {
    alerts.push({
      ...base,
      severity: 'critical',
      code: 'THRESHOLD_LOWERED',
      message: `${current.name}: multisig threshold lowered from ${previous.threshold} to ${current.threshold}.`,
    });
  }

  if (
    previous.members != null &&
    current.members != null &&
    previous.members !== current.members &&
    previous.authority === current.authority
  ) {
    alerts.push({
      ...base,
      severity: 'medium',
      code: 'SIGNERS_CHANGED',
      message: `${current.name}: signer set changed from ${previous.members} to ${current.members} members (${current.threshold} needed to approve).`,
    });
  }

  if (
    previous.lastDeploySlot &&
    current.lastDeploySlot &&
    current.lastDeploySlot !== previous.lastDeploySlot
  ) {
    alerts.push({
      ...base,
      severity: 'high',
      code: 'PROGRAM_UPGRADED',
      message: `${current.name}: bytecode redeployed at slot ${current.lastDeploySlot}.`,
    });
  }

  if (previous.score != null && current.score != null && previous.score - current.score >= 10) {
    alerts.push({
      ...base,
      severity: 'high',
      code: 'SCORE_DROP',
      message: `${current.name}: trust score fell ${previous.score} → ${current.score}.`,
    });
  }

  return alerts;
}

// ---------------------------------------------------------------------------
// Delivery
// ---------------------------------------------------------------------------

// Telegram settings come from the repo-root .env (the file the API reads), so
// rotating the bot token means editing one file. Values baked into the PM2
// environment are only a fallback.
function telegramConfig() {
  let file = {};
  try {
    file = require('dotenv').parse(fs.readFileSync(path.join(__dirname, '../../../.env')));
  } catch {
    /* no .env */
  }
  return {
    token: file.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN,
    chat: file.TELEGRAM_CHAT_ID || process.env.TELEGRAM_CHAT_ID,
    // Optional public channel (e.g. @sentinel_alerts) that gets governance
    // alerts only; the bot must be an admin of the channel.
    publicChat: file.TELEGRAM_PUBLIC_CHAT_ID || process.env.TELEGRAM_PUBLIC_CHAT_ID,
    dashboard: file.DASHBOARD_URL || process.env.DASHBOARD_URL || 'https://sentinel.makabeez.com',
  };
}

const SEVERITY_ICON = { critical: '🚨', high: '⚠️', medium: '🟡', low: '🔵', info: 'ℹ️' };

async function telegramSend(token, chatId, text) {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

async function deliver(alert) {
  console.log(`[trust:${alert.severity}] ${alert.code} — ${alert.message}`);

  const { token, chat, publicChat, dashboard } = telegramConfig();
  if (token && chat) {
    try {
      await telegramSend(
        token,
        chat,
        `🛡 SENTINEL — ${alert.severity.toUpperCase()}\n${alert.code}\n\n${alert.message}\n\nProgram: ${alert.programId}`
      );
    } catch (err) {
      console.warn(`[trust] telegram delivery failed: ${err.message}`);
    }
  }
  if (token && publicChat) {
    try {
      await telegramSend(
        token,
        publicChat,
        `${SEVERITY_ICON[alert.severity] || '🛡'} ${alert.protocol}: ${alert.message}\n\nProgram ${alert.programId}\nDetails: ${dashboard}/#governance`
      );
    } catch (err) {
      console.warn(`[trust] public channel delivery failed: ${err.message}`);
    }
  }

  const hook = process.env.SENTINEL_WEBHOOK_URL;
  if (hook) {
    try {
      await fetch(hook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(alert),
      });
    } catch (err) {
      console.warn(`[trust] webhook delivery failed: ${err.message}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

async function scoreAll(connection, registry) {
  const results = [];
  for (const entry of registry) {
    try {
      results.push(await scoreProgram(connection, entry));
    } catch (err) {
      results.push({ ...entry, error: err.message });
    }
  }
  return results;
}

async function runOnce(connection, registry, { alerting }) {
  const results = await scoreAll(connection, registry);
  const state = loadState();
  const alerts = [];

  for (const r of results) {
    if (r.error) continue;
    if (alerting) {
      for (const alert of diffAgainst(state[r.programId], r)) {
        alerts.push(alert);
        await deliver(alert);
      }
    }
    state[r.programId] = {
      score: r.score,
      authority: r.authority,
      threshold: r.threshold,
      members: r.members,
      timelockSeconds: r.timelockSeconds,
      lastDeploySlot: r.lastDeploySlot,
    };
  }

  saveState(state);
  recordHistory(results);
  publishSnapshot(results, alerts);
  return { results, alerts };
}

function controlText(r) {
  if (r.model === 'single-key') return 'a single key';
  if (r.model === 'immutable') return 'nobody (immutable)';
  if (r.model === 'multisig') return `${r.threshold} of ${r.members} signers`;
  if (r.model === 'dao') return 'a DAO vote';
  return 'an unresolved program address';
}

function delayText(s) {
  if (!s) return 'no timelock';
  return s % 86400 === 0 ? `${s / 86400}-day timelock` : `${+(s / 3600).toFixed(1)}h timelock`;
}

/**
 * Append what changed since the last pass to the per-program change log:
 * upgrades, a new upgrade authority or controller, signer threshold or count,
 * timelock. The first pass for a program records where tracking started.
 */
function recordHistory(results) {
  let h = {};
  try {
    h = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
  } catch {
    /* first run */
  }
  const now = new Date().toISOString();
  for (const r of results) {
    if (r.error) continue;
    const entry = h[r.programId] || { last: null, events: [] };
    const cur = {
      authority: r.authority ?? null,
      controller: r.multisig ?? null,
      model: r.model,
      threshold: r.threshold ?? null,
      members: r.members ?? null,
      timelockSeconds: r.timelockSeconds ?? 0,
      lastDeploySlot: r.lastDeploySlot ?? null,
    };
    const prev = entry.last;
    const ev = (kind, text, at = now) => entry.events.push({ at, kind, text });

    if (!prev) {
      ev('tracking', `Sentinel started tracking: ${controlText(r)}, ${delayText(cur.timelockSeconds)}`);
    } else {
      if (prev.authority !== cur.authority) ev('authority', `Upgrade authority moved to ${String(cur.authority).slice(0, 4)}…${String(cur.authority).slice(-4)}`);
      else if (prev.controller !== cur.controller && cur.controller) ev('controller', `Controlling multisig replaced: now ${controlText(r)}`);
      if (prev.model !== cur.model) ev('model', `Control changed to ${controlText(r)}`);
      else if (prev.threshold !== cur.threshold || prev.members !== cur.members)
        ev('signers', `Signers ${prev.threshold}/${prev.members} → ${cur.threshold}/${cur.members}`);
      if (prev.timelockSeconds !== cur.timelockSeconds)
        ev('timelock', `Timelock ${delayText(prev.timelockSeconds)} → ${delayText(cur.timelockSeconds)}`);
    }
    // The latest upgrade is always in the log, even when the backfill missed it.
    if (cur.lastDeploySlot && r.lastActivity && !entry.events.some((e) => e.kind === 'upgrade' && e.slot === cur.lastDeploySlot)) {
      entry.events.push({
        at: new Date(r.lastActivity * 1000).toISOString(),
        kind: 'upgrade',
        text: 'Program upgraded',
        slot: cur.lastDeploySlot,
      });
    }
    entry.events.sort((a, b) => a.at.localeCompare(b.at));
    entry.events = entry.events.slice(-200);
    entry.last = cur;
    h[r.programId] = entry;
  }
  try {
    fs.writeFileSync(HISTORY_PATH, JSON.stringify(h, null, 2));
  } catch (err) {
    console.warn(`[trust] could not write history: ${err.message}`);
  }
}

/**
 * Write the dashboard-facing snapshot: every protocol's latest result plus a
 * rolling list of governance alerts. A protocol whose read failed this pass
 * keeps its previous good result, marked stale, instead of disappearing.
 */
function publishSnapshot(results, newAlerts) {
  let prev = { protocols: [], alerts: [] };
  try {
    prev = JSON.parse(fs.readFileSync(PUBLIC_PATH, 'utf8'));
  } catch {
    /* first run */
  }
  const prevById = new Map((prev.protocols || []).map((p) => [p.programId, p]));

  const protocols = results.map((r) => {
    if (!r.error) {
      return {
        id: r.id,
        name: r.name,
        programId: r.programId,
        score: r.score,
        tier: r.tier,
        model: r.model,
        authority: r.authority,
        multisig: r.multisig,
        threshold: r.threshold,
        members: r.members,
        timelockSeconds: r.timelockSeconds,
        lastActivity: r.lastActivity,
        lastDeploySlot: r.lastDeploySlot,
        factors: r.factors.map((f) => ({ label: f.label, points: f.points, max: f.max })),
        scoredAt: r.scoredAt,
      };
    }
    const old = prevById.get(r.programId);
    if (old && old.score != null) return { ...old, stale: true, lastError: r.error };
    return { id: r.id, name: r.name, programId: r.programId, error: r.error, scoredAt: r.scoredAt };
  });

  const alerts = [...newAlerts, ...(prev.alerts || [])].slice(0, 50);
  try {
    fs.writeFileSync(
      PUBLIC_PATH,
      JSON.stringify({ updatedAt: new Date().toISOString(), protocols, alerts }, null, 2)
    );
  } catch (err) {
    console.warn(`[trust] could not publish snapshot: ${err.message}`);
  }
}

function printTable(results) {
  console.table(
    results.map((r) =>
      r.error
        ? { protocol: r.name, score: '—', tier: 'error', model: r.error, timelock: '—' }
        : {
            protocol: r.name,
            score: `${r.score}/100`,
            tier: r.tier,
            model: r.model,
            timelock: r.timelockSeconds
              ? `${(r.timelockSeconds / 3600).toFixed(0)}h`
              : 'NONE',
          }
    )
  );

  for (const r of results) {
    if (r.error) continue;
    console.log(`\n${r.name} — ${r.score}/100 (${r.tier})`);
    for (const f of r.factors) console.log(`  ${f.points}/${f.max}  ${f.label}`);
    if (r.authority) console.log(`  authority: ${r.authority}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const programsIdx = args.indexOf('--programs');
  const asJson = args.includes('--json');
  const watch = args.includes('--watch');

  const connection = new Connection(RPC_URL, 'confirmed');
  const registry = await loadRegistry(programsIdx !== -1 ? args[programsIdx + 1] : null);

  if (watch) {
    console.log(`[trust] watching ${registry.length} programs every ${POLL_INTERVAL / 60000} min`);
    // First pass seeds the baseline without alerting on everything at once.
    const seeded = fs.existsSync(STATE_PATH);
    await runOnce(connection, registry, { alerting: seeded });
    if (!seeded) console.log('[trust] baseline captured — alerts start from the next pass');
    setInterval(() => {
      runOnce(connection, registry, { alerting: true }).catch((e) =>
        console.error('[trust] pass failed:', e.message)
      );
    }, POLL_INTERVAL);
    return;
  }

  const { results } = await runOnce(connection, registry, { alerting: false });
  if (asJson) console.log(JSON.stringify(results, null, 2));
  else printTable(results);
}

module.exports = { scoreProgram, scoreAll, diffAgainst, runOnce, loadRegistry };

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
