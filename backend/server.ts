import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import axios from 'axios';
import dotenv from 'dotenv';
import cors from 'cors';
import { mountAgentApi } from './src/agentApi';
import { Connection, PublicKey } from '@solana/web3.js';
import fs from 'fs';
import path from 'path';

dotenv.config({ path: __dirname + '/../.env' });

const app = express();
app.use(cors());
app.use(express.json());

const PORT = parseInt(process.env.PORT || '8080');
const WS_PORT = parseInt(process.env.WS_PORT || '8081');
const RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';

// ============================================
// PROTOCOL REGISTRY — protocols we monitor
// ============================================
const PROTOCOLS: Protocol[] = [
  {
    id: 'kamino',
    name: 'Kamino Finance',
    type: 'lending',
    programId: 'KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD',
    tvlApi: 'https://api.llama.fi/tvl/kamino',
    color: '#FF6B35',
  },
  {
    id: 'marginfi',
    name: 'MarginFi',
    type: 'lending',
    programId: 'MFv2hWf31Z9kbCa1snEPYctwafyhdvnV7FZnsebVacA',
    tvlApi: 'https://api.llama.fi/tvl/marginfi',
    color: '#DCE775',
  },
  {
    id: 'solend',
    name: 'Save (Solend)',
    type: 'lending',
    programId: 'So1endDq2YkqhipRh3WViPa8hdiSpxWy6z3Z6tMCpAo',
    tvlApi: 'https://api.llama.fi/tvl/solend',
    color: '#7C4DFF',
  },
  {
    id: 'jupiter-lend',
    name: 'Jupiter Lend',
    type: 'lending',
    // Liquidity layer: holds every deposit behind Jupiter Earn and Vaults.
    // Earn, Vaults and Liquidity share one upgrade authority (Squads v4).
    programId: 'jupeiUmn818Jg1ekPURTpr4mFo29p46vygyykFJ3wZC',
    tvlApi: 'https://api.llama.fi/tvl/jupiter-lend',
    color: '#00BFA5',
  },
  {
    id: 'drift',
    name: 'Drift Protocol',
    type: 'perp-dex',
    programId: 'dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH',
    tvlApi: 'https://api.llama.fi/tvl/drift',
    color: '#E040FB',
    status: 'frozen', // post-hack
  },
  {
    // Single-validator stake pool program behind most Sanctum LSTs (incl. jupSOL). Shares its upgrade authority with Sanctum multi-validator and Infinity.
    id: 'sanctum',
    name: 'Sanctum',
    type: 'liquid-staking',
    programId: 'SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY',
    tvlApi: 'https://api.llama.fi/tvl/sanctum-validator-lsts',
    color: '#F5A623',
  },
  {
    // JitoSOL runs on the shared SPL Stake Pool program (also used by BNSOL and others).
    id: 'jito',
    name: 'Jito (SPL Stake Pool)',
    type: 'liquid-staking',
    programId: 'SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy',
    tvlApi: 'https://api.llama.fi/tvl/jito-liquid-staking',
    color: '#7FD1AE',
  },
  {
    // AMM v4. CLMM and CPMM share the same upgrade authority.
    id: 'raydium',
    name: 'Raydium',
    type: 'dex',
    programId: '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8',
    tvlApi: 'https://api.llama.fi/tvl/raydium-amm',
    color: '#C200FB',
  },
  {
    id: 'jupiter-perps',
    name: 'Jupiter Perps',
    type: 'perp-dex',
    programId: 'PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu',
    tvlApi: 'https://api.llama.fi/tvl/jupiter-perpetual-exchange',
    color: '#28C76F',
  },
  {
    id: 'pumpswap',
    name: 'PumpSwap',
    type: 'dex',
    programId: 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA',
    tvlApi: 'https://api.llama.fi/tvl/pumpswap',
    color: '#5FCB71',
  },
  {
    // Whirlpools.
    id: 'orca',
    name: 'Orca',
    type: 'dex',
    programId: 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc',
    tvlApi: 'https://api.llama.fi/tvl/orca-dex',
    color: '#FFD15C',
  },
  {
    id: 'marinade',
    name: 'Marinade',
    type: 'liquid-staking',
    programId: 'MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD',
    tvlApi: 'https://api.llama.fi/tvl/marinade-liquid-staking',
    color: '#2BB0A7',
  },
  {
    // DLMM. DAMM v1 and v2 share the same upgrade authority.
    id: 'meteora',
    name: 'Meteora',
    type: 'dex',
    programId: 'LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo',
    tvlApi: 'https://api.llama.fi/tvl/meteora-dlmm',
    color: '#F25C3D',
  },
  {
    id: 'loopscale',
    name: 'Loopscale',
    type: 'lending',
    programId: '1oopBoJG58DgkUVKkEzKgyG9dvRmpgeEm1AVjoHkF78',
    tvlApi: 'https://api.llama.fi/tvl/loopscale-lending',
    color: '#8C9EFF',
  },
  {
    id: 'exponent',
    name: 'Exponent',
    type: 'yield',
    programId: 'ExponentnaRg3CQbW6dqQNZKXp7gtZ9DGMp1cwC4HAS7',
    tvlApi: 'https://api.llama.fi/tvl/exponent-yield-exchange',
    color: '#B388FF',
  },
  {
    // Token bridge. TVL is across all chains.
    id: 'wormhole',
    name: 'Wormhole Portal',
    type: 'bridge',
    programId: 'wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb',
    tvlApi: 'https://api.llama.fi/tvl/portal',
    color: '#9E9E9E',
  },
  {
    // Order book.
    id: 'phoenix',
    name: 'Phoenix',
    type: 'dex',
    programId: 'PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY',
    tvlApi: 'https://api.llama.fi/tvl/phoenix',
    color: '#FF8A65',
  },
];

// ============================================
// TYPES
// ============================================
interface Protocol {
  id: string;
  name: string;
  type: string;
  programId: string;
  tvlApi: string;
  color: string;
  status?: string;
}

interface TVLSnapshot {
  protocol: string;
  tvl: number;
  timestamp: number;
  change1h: number;
  change24h: number;
}

interface Alert {
  id: string;
  timestamp: number;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  type: string;
  protocol: string;
  title: string;
  description: string;
  data?: any;
}

interface OracleStatus {
  symbol: string;
  price: number;
  confidence: number;
  publishTime: number;
  deviationFromTwap: number;
  status: 'healthy' | 'stale' | 'deviated' | 'error';
}

// ============================================
// STATE
// ============================================
const tvlHistory: Map<string, TVLSnapshot[]> = new Map();
const alerts: Alert[] = [];
const oracleStatus: Map<string, OracleStatus> = new Map();
let protocolHealth: Map<string, any> = new Map();

// Pyth price feed IDs (mainnet)
const PYTH_FEEDS: Record<string, string> = {
  'SOL/USD': '0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
  'BTC/USD': '0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43',
  'ETH/USD': '0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace',
  'USDC/USD': '0xeaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a',
  'JUP/USD': '0x0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996',
};

const PYTH_TWAP: Map<string, number[]> = new Map();
const ORACLE_STALE_ALERT_S = Number(process.env.ORACLE_STALE_ALERT_S || 900);

function formatAge(s: number): string {
  if (s < 120) return `${s}s`;
  if (s < 7200) return `${Math.round(s / 60)} min`;
  return `${(s / 3600).toFixed(1)} h`;
}
// Pyth push oracle: sponsored price feed accounts on Solana (shard 0), continuously updated by Pyth
const PYTH_PUSH_ORACLE = new PublicKey('pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT');

// ============================================
// SOLANA CONNECTION
// ============================================
const connection = new Connection(RPC_URL, 'confirmed');

// ============================================
// TVL MONITORING (DefiLlama)
// ============================================
async function fetchTVL(protocol: Protocol): Promise<number | null> {
  try {
    const resp = await axios.get(protocol.tvlApi, { timeout: 10000 });
    return typeof resp.data === 'number' ? resp.data : null;
  } catch {
    return null;
  }
}

async function fetchAllTVLs(): Promise<void> {
  const now = Date.now();
  for (const proto of PROTOCOLS) {
    const tvl = await fetchTVL(proto);
    if (tvl === null) continue;

    const history = tvlHistory.get(proto.id) || [];
    const prev1h = history.find(s => now - s.timestamp > 3600000 && now - s.timestamp < 7200000);
    const prev24h = history.find(s => now - s.timestamp > 86400000 && now - s.timestamp < 90000000);

    const snapshot: TVLSnapshot = {
      protocol: proto.id,
      tvl,
      timestamp: now,
      change1h: prev1h ? ((tvl - prev1h.tvl) / prev1h.tvl) * 100 : 0,
      change24h: prev24h ? ((tvl - prev24h.tvl) / prev24h.tvl) * 100 : 0,
    };

    history.push(snapshot);
    // Keep 48h of data
    const cutoff = now - 48 * 3600000;
    const trimmed = history.filter(s => s.timestamp > cutoff);
    tvlHistory.set(proto.id, trimmed);

    // ANOMALY: TVL drop > 10% / > 5% in 1h (one alert per drawdown, see raiseCondition)
    const tvlKey = `tvl:${proto.id}`;
    if (snapshot.change1h < -10) {
      raiseCondition(tvlKey, {
        severity: 'critical',
        type: 'tvl_crash',
        protocol: proto.id,
        title: `${proto.name} TVL crashed ${snapshot.change1h.toFixed(1)}% in 1h`,
        description: `TVL dropped from $${prev1h?.tvl.toLocaleString()} to $${tvl.toLocaleString()}. Possible exploit or mass withdrawal.`,
        data: snapshot,
      });
    } else if (snapshot.change1h < -5) {
      raiseCondition(tvlKey, {
        severity: 'high',
        type: 'tvl_drop',
        protocol: proto.id,
        title: `${proto.name} TVL down ${snapshot.change1h.toFixed(1)}% in 1h`,
        description: `Significant outflow detected. Current TVL: $${tvl.toLocaleString()}.`,
        data: snapshot,
      });
    } else if (prev1h) {
      clearCondition(tvlKey, `${proto.name} TVL outflow has stopped`);
    }
  }
}

// ============================================
// PYTH ORACLE MONITORING
// ============================================
async function fetchPythPrices(): Promise<void> {
  try {
    // Read Pyth's sponsored feed accounts on-chain: no API key, and it is exactly
    // what Solana protocols consume. One batched RPC call for all feeds.
    const ids = Object.values(PYTH_FEEDS).map((id) => id.replace(/^0x/, ''));
    const keys = ids.map((id) => {
      const shard = Buffer.alloc(2); shard.writeUInt16LE(0);
      return PublicKey.findProgramAddressSync([shard, Buffer.from(id, 'hex')], PYTH_PUSH_ORACLE)[0];
    });
    const accs = await connection.getMultipleAccountsInfo(keys);
    const parsed = accs.map((a, i) => {
      if (!a) return null;
      const d = a.data; let o = 40;                 // discriminator + write_authority
      o += d[o] === 0 ? 2 : 1;                      // verification_level
      if (d.subarray(o, o + 32).toString('hex') !== ids[i]) return null;
      o += 32;
      const price = d.readBigInt64LE(o).toString(); o += 8;
      const conf = d.readBigUInt64LE(o).toString(); o += 8;
      const expo = d.readInt32LE(o); o += 4;
      const publish_time = Number(d.readBigInt64LE(o));
      return { price: { price, conf, expo, publish_time } };
    });
    const symbols = Object.keys(PYTH_FEEDS);

    for (let i = 0; i < parsed.length; i++) {
      const p = parsed[i]?.price;
      if (!p) continue;

      const symbol = symbols[i];
      const price = parseFloat(p.price) * Math.pow(10, p.expo);
      const confidence = parseFloat(p.conf) * Math.pow(10, p.expo);
      const publishTime = p.publish_time;

      // TWAP tracking (5min window)
      const twapKey = symbol;
      const twapArr = PYTH_TWAP.get(twapKey) || [];
      twapArr.push(price);
      if (twapArr.length > 10) twapArr.shift(); // ~5min at 30s intervals
      PYTH_TWAP.set(twapKey, twapArr);

      const twapAvg = twapArr.reduce((a, b) => a + b, 0) / twapArr.length;
      const deviationFromTwap = ((price - twapAvg) / twapAvg) * 100;

      const isStale = Date.now() / 1000 - publishTime > 120; // sponsored heartbeat is 60s
      const isDeviated = Math.abs(deviationFromTwap) > 5;

      let status: OracleStatus['status'] = 'healthy';
      if (isStale) status = 'stale';
      if (isDeviated) status = 'deviated';

      const oracleData: OracleStatus = {
        symbol,
        price,
        confidence,
        publishTime,
        deviationFromTwap,
        status,
      };

      oracleStatus.set(symbol, oracleData);

      // ANOMALY: Oracle deviation > 5% from TWAP
      const devKey = `oracle_deviation:${symbol}`;
      if (isDeviated && twapArr.length >= 10) {
        raiseCondition(devKey, {
          severity: 'critical',
          type: 'oracle_deviation',
          protocol: 'system',
          title: `${symbol} oracle deviated ${deviationFromTwap.toFixed(2)}% from TWAP`,
          description: `Current: $${price.toFixed(4)} | TWAP(5m): $${twapAvg.toFixed(4)}. Potential oracle manipulation or flash crash.`,
          data: oracleData,
        });
      } else if (!isDeviated) {
        clearCondition(devKey, `${symbol} oracle back in line with its TWAP`);
      }

      // ANOMALY: Stale oracle. The dashboard marks a feed stale after 2 min;
      // a notification needs ORACLE_STALE_ALERT_S (default 15 min) so a slow
      // heartbeat doesn't page anyone.
      const ageS = Math.round(Date.now() / 1000 - publishTime);
      const staleKey = `oracle_stale:${symbol}`;
      if (ageS > ORACLE_STALE_ALERT_S) {
        raiseCondition(staleKey, {
          severity: 'high',
          type: 'oracle_stale',
          protocol: 'system',
          title: `${symbol} oracle is stale (${formatAge(ageS)} old)`,
          description: `Pyth's sponsored ${symbol} feed on Solana hasn't updated for ${formatAge(ageS)}. Protocols reading this account get an old price.`,
          data: oracleData,
        });
      } else if (!isStale) {
        clearCondition(staleKey, `${symbol} oracle is updating again`);
      }
    }
  } catch (err: any) {
    console.error('Pyth fetch error:', err.message);
  }
}

// ============================================
// SOLANA ACCOUNT MONITORING
// ============================================
async function monitorLargeTransfers(): Promise<void> {
  try {
    // Monitor recent signatures for protocol program IDs
    for (const proto of PROTOCOLS.filter(p => p.status !== 'frozen')) {
      const pubkey = new PublicKey(proto.programId);
      const sigs = await connection.getSignaturesForAddress(pubkey, { limit: 5 });

      for (const sig of sigs) {
        if (sig.err) continue;

        const tx = await connection.getTransaction(sig.signature, {
          maxSupportedTransactionVersion: 0,
        });

        if (!tx?.meta) continue;

        // Check for large SOL balance changes (> 1000 SOL)
        const preBalances = tx.meta.preBalances;
        const postBalances = tx.meta.postBalances;

        for (let i = 0; i < preBalances.length; i++) {
          const diff = Math.abs(postBalances[i] - preBalances[i]) / 1e9;
          if (diff > 1000) {
            pushAlert({
              severity: 'medium',
              type: 'large_transfer',
              protocol: proto.id,
              title: `Large transfer on ${proto.name}: ${diff.toFixed(0)} SOL`,
              description: `Transaction ${sig.signature.slice(0, 16)}... moved ${diff.toFixed(2)} SOL.`,
              data: { signature: sig.signature, amount: diff },
            });
          }
        }
      }
    }
  } catch (err: any) {
    console.error('Transfer monitor error:', err.message);
  }
}

// ============================================
// CEX FUNDING RATE SIGNALS
// ============================================
async function fetchFundingRates(): Promise<any> {
  try {
    const [binanceResp, bybitResp] = await Promise.allSettled([
      axios.get('https://fapi.binance.com/fapi/v1/premiumIndex', {
        params: { symbol: 'SOLUSDT' },
        timeout: 5000,
      }),
      axios.get('https://api.bybit.com/v5/market/tickers', {
        params: { category: 'linear', symbol: 'SOLUSDT' },
        timeout: 5000,
      }),
    ]);

    const binanceFR = binanceResp.status === 'fulfilled'
      ? parseFloat(binanceResp.value.data.lastFundingRate)
      : null;

    const bybitFR = bybitResp.status === 'fulfilled'
      ? parseFloat(bybitResp.value.data.result?.list?.[0]?.fundingRate || '0')
      : null;

    const rates = { binance: binanceFR, bybit: bybitFR, timestamp: Date.now() };

    // ANOMALY: Extreme funding rate (> 0.1% per 8h = very bullish/bearish)
    if (binanceFR !== null && Math.abs(binanceFR) > 0.001) {
      const direction = binanceFR > 0 ? 'LONG-heavy' : 'SHORT-heavy';
      pushAlert({
        severity: 'medium',
        type: 'funding_extreme',
        protocol: 'cex',
        title: `SOL funding rate extreme: ${(binanceFR * 100).toFixed(4)}% (${direction})`,
        description: `High funding = crowded positioning. Liquidation cascade risk elevated. Binance: ${(binanceFR * 100).toFixed(4)}%${bybitFR ? `, Bybit: ${(bybitFR * 100).toFixed(4)}%` : ''}.`,
        data: rates,
      });
    }

    return rates;
  } catch (err: any) {
    console.error('Funding rate error:', err.message);
    return null;
  }
}

// ============================================
// CASCADE RISK SCORING
// ============================================
function computeCascadeRisk(): any {
  const scores: Record<string, number> = {};

  for (const proto of PROTOCOLS) {
    let score = 0;
    const snapshots = tvlHistory.get(proto.id) || [];
    const latest = snapshots[snapshots.length - 1];

    if (latest) {
      if (latest.change1h < -5) score += 30;
      else if (latest.change1h < -2) score += 10;
      if (latest.change24h < -10) score += 20;
    }

    // Oracle health contributes to all protocols
    for (const [, oracle] of oracleStatus) {
      if (oracle.status === 'deviated') score += 25;
      if (oracle.status === 'stale') score += 15;
    }

    if (proto.status === 'frozen') score += 40;

    scores[proto.id] = Math.min(100, score);
  }

  // System-wide cascade score
  const avgScore = Object.values(scores).reduce((a, b) => a + b, 0) / Object.values(scores).length;
  const maxScore = Math.max(...Object.values(scores));

  return {
    protocols: scores,
    systemAvg: avgScore,
    systemMax: maxScore,
    level: maxScore > 70 ? 'critical' : maxScore > 40 ? 'elevated' : maxScore > 20 ? 'moderate' : 'low',
    timestamp: Date.now(),
  };
}

// ============================================
// ALERT SYSTEM
// ============================================
// TELEGRAM ALERT BOT
// ============================================
// Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env (never in code: this repo is public).
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';
const DASHBOARD_URL = process.env.DASHBOARD_URL || 'https://sentinel.makabeez.com';
const SEV_EMOJI: Record<string, string> = { critical: "🚨", high: "⚠️", medium: "🟡", low: "🔵", info: "ℹ️" };
if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) console.warn('[TELEGRAM] TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID not set, alerts stay on the dashboard only');

async function sendTelegram(text: string): Promise<boolean> {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return false;
  try {
    await axios.post(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, { chat_id: TELEGRAM_CHAT_ID, text, parse_mode: "Markdown", disable_web_page_preview: true });
    return true;
  } catch (err: any) { console.error("[TELEGRAM] Error:", err.message); return false; }
}

async function sendTelegramAlert(a: Alert, reminder = false): Promise<void> {
  if (a.severity !== "critical" && a.severity !== "high") return;
  const head = reminder ? `${SEV_EMOJI[a.severity] || "📢"} *STILL ONGOING*` : `${SEV_EMOJI[a.severity] || "📢"} *SENTINEL ALERT*`;
  const msg = `${head}\n\n*${a.severity.toUpperCase()}* | ${a.protocol}\n*${a.title}*\n\n${a.description}\n\n🕐 ${new Date(a.timestamp).toLocaleString()}\n🔗 [Dashboard](${DASHBOARD_URL})`;
  if (await sendTelegram(msg)) console.log(`[TELEGRAM] Alert sent: ${a.title}`);
}

// Ongoing conditions (a stale feed, a TVL drawdown) notify once when they
// start, remind every ALERT_REMIND_MS while they last (at most
// ALERT_MAX_REMINDERS times, then go quiet), and send one message when they
// clear. A worse severity always notifies. State is kept on disk so a restart
// or reboot doesn't re-send alerts for problems you already know about.
const ALERT_REMIND_MS = Number(process.env.ALERT_REMIND_MS || 6 * 3600_000);
const ALERT_MAX_REMINDERS = Number(process.env.ALERT_MAX_REMINDERS || 2);
const ALERT_STATE_PATH = process.env.ALERT_STATE_PATH || path.join(__dirname, '.sentinel-alert-state.json');
const SEV_RANK: Record<string, number> = { info: 0, low: 1, medium: 2, high: 3, critical: 4 };

interface Condition {
  since: number;
  lastSent: number;
  severity: string;
  title: string;
  reminders: number;
  muted: boolean;
}

const conditions: Map<string, Condition> = new Map();
try {
  const saved = JSON.parse(fs.readFileSync(ALERT_STATE_PATH, 'utf8'));
  for (const [k, v] of Object.entries(saved)) conditions.set(k, { reminders: 0, muted: false, ...(v as any) });
  if (conditions.size) console.log(`[ALERT] restored ${conditions.size} ongoing condition(s)`);
} catch {
  /* first run */
}

function saveConditions(): void {
  try {
    fs.writeFileSync(ALERT_STATE_PATH, JSON.stringify(Object.fromEntries(conditions), null, 2));
  } catch (err: any) {
    console.warn(`[ALERT] could not save state: ${err.message}`);
  }
}

function raiseCondition(key: string, partial: Omit<Alert, 'id' | 'timestamp'>): void {
  const now = Date.now();
  const cur = conditions.get(key);

  if (!cur || SEV_RANK[partial.severity] > SEV_RANK[cur.severity]) {
    conditions.set(key, { since: cur?.since ?? now, lastSent: now, severity: partial.severity, title: partial.title, reminders: 0, muted: false });
    saveConditions();
    pushAlert(partial, { managed: true });
    return;
  }

  if (cur.muted || now - cur.lastSent < ALERT_REMIND_MS) return;
  cur.reminders += 1;
  cur.lastSent = now;
  cur.title = partial.title;
  const last = cur.reminders >= ALERT_MAX_REMINDERS;
  if (last) cur.muted = true;
  saveConditions();
  pushAlert(
    last
      ? { ...partial, description: `${partial.description}\n\nNo more reminders for this one. You'll get a message when it resolves.` }
      : partial,
    { managed: true, reminder: true }
  );
}

function clearCondition(key: string, recovered: string): void {
  const cur = conditions.get(key);
  if (!cur) return;
  conditions.delete(key);
  saveConditions();
  const mins = Math.round((Date.now() - cur.since) / 60000);
  const lasted = mins < 120 ? `${mins} min` : `${(mins / 60).toFixed(1)} h`;
  pushAlert({ severity: 'info', type: 'recovered', protocol: 'system', title: `${recovered} (after ${lasted})`, description: `Resolved: ${cur.title}` }, { managed: true });
  sendTelegram(`✅ *RESOLVED* | ${recovered}\nLasted ${lasted}.\n🔗 [Dashboard](${DASHBOARD_URL})`);
}

// ============================================
function pushAlert(
  partial: Omit<Alert, 'id' | 'timestamp'>,
  opts: { managed?: boolean; reminder?: boolean } = {}
): void {
  // One-off events: don't push the same type+protocol within 5 min.
  // Ongoing conditions are throttled by raiseCondition instead.
  if (!opts.managed) {
    const recent = alerts.find(
      a => a.type === partial.type && a.protocol === partial.protocol && Date.now() - a.timestamp < 300000
    );
    if (recent) return;
  }

  const alert: Alert = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    ...partial,
  };

  alerts.unshift(alert);
  if (alerts.length > 500) alerts.length = 500;

  // Broadcast to WebSocket clients
  broadcast({ type: "alert", data: alert });
  sendTelegramAlert(alert, opts.reminder);

  console.log(`[ALERT][${alert.severity.toUpperCase()}] ${alert.title}`);
}

// ============================================
// WEBSOCKET SERVER
// ============================================
const wss = new WebSocketServer({ port: WS_PORT });
const clients: Set<WebSocket> = new Set();

wss.on('connection', (ws) => {
  clients.add(ws);
  console.log(`WS client connected (${clients.size} total)`);

  // Send current state on connect
  ws.send(JSON.stringify({
    type: 'init',
    data: {
      protocols: PROTOCOLS,
      tvl: Object.fromEntries(tvlHistory),
      alerts: alerts.slice(0, 50),
      oracles: Object.fromEntries(oracleStatus),
      cascadeRisk: computeCascadeRisk(),
    },
  }));

  ws.on('close', () => {
    clients.delete(ws);
    console.log(`WS client disconnected (${clients.size} total)`);
  });
});

function broadcast(message: any): void {
  const data = JSON.stringify(message);
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}

// ============================================
// POLLING LOOPS
// ============================================
async function runMonitoringLoop(): Promise<void> {
  console.log('[SENTINEL] Starting monitoring loop...');

  // Initial fetch
  await fetchAllTVLs();
  await fetchPythPrices();
  await fetchFundingRates();

  // TVL: every 5 minutes
  setInterval(async () => {
    await fetchAllTVLs();
    broadcast({ type: 'tvl', data: Object.fromEntries(tvlHistory) });
  }, 5 * 60 * 1000);

  // Oracle prices: every 30 seconds (sponsored Pyth feeds update on a 60s heartbeat or 0.5% move)
  setInterval(async () => {
    await fetchPythPrices();
    broadcast({ type: 'oracles', data: Object.fromEntries(oracleStatus) });
  }, 30 * 1000);

  // Funding rates: every 60 seconds
  setInterval(async () => {
    const rates = await fetchFundingRates();
    if (rates) broadcast({ type: 'funding', data: rates });
  }, 60 * 1000);

  // Large transfer monitor: every 30 seconds
  setInterval(async () => {
    // RPC DISABLED: await monitorLargeTransfers();
  }, 300 * 1000);

  // Cascade risk: every 60 seconds
  setInterval(() => {
    const risk = computeCascadeRisk();
    broadcast({ type: 'cascadeRisk', data: risk });
  }, 60 * 1000);
}

// ============================================
// REST API
// ============================================
app.get('/api/health', (_, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), clients: clients.size });
});

app.get('/api/protocols', (_, res) => {
  res.json(PROTOCOLS);
});

app.get('/api/tvl', (_, res) => {
  res.json(Object.fromEntries(tvlHistory));
});

app.get('/api/alerts', (req, res) => {
  const limit = parseInt(req.query.limit as string) || 50;
  const severity = req.query.severity as string;
  let filtered = alerts;
  if (severity) filtered = filtered.filter(a => a.severity === severity);
  res.json(filtered.slice(0, limit));
});

app.get('/api/oracles', (_, res) => {
  res.json(Object.fromEntries(oracleStatus));
});

app.get('/api/cascade-risk', (_, res) => {
  res.json(computeCascadeRisk());
});

app.get('/api/funding', async (_, res) => {
  const rates = await fetchFundingRates();
  res.json(rates);
});

// ============================================
// START
// ============================================

// ============================================
// GOVERNANCE TRUST SCORES — derived on-chain by src/monitors/trustScore.js
// ============================================
// The watcher (PM2 `sentinel-trust`) reads upgrade authority, Squads multisig
// config and timelock from chain state, then publishes a snapshot file. The API
// only ever serves that snapshot: no hand-typed scores.
const TRUST_PUBLIC_PATH =
  process.env.TRUST_PUBLIC_PATH || path.join(__dirname, '.sentinel-trust-scores.json');

interface TrustSnapshot {
  updatedAt: string | null;
  protocols: any[];
  alerts: any[];
}

const TRUST_HISTORY_PATH = path.join(__dirname, '.sentinel-trust-history.json');

// Per-program change log written by the scorer (upgrades, signer and timelock changes).
function readHistory(): Record<string, { at: string; kind: string; text: string }[]> {
  try {
    const h = JSON.parse(fs.readFileSync(TRUST_HISTORY_PATH, 'utf8'));
    return Object.fromEntries(Object.entries(h).map(([k, v]: [string, any]) => [k, v.events || []]));
  } catch {
    return {};
  }
}

function readTrustSnapshot(): TrustSnapshot {
  try {
    return JSON.parse(fs.readFileSync(TRUST_PUBLIC_PATH, 'utf8'));
  } catch {
    return { updatedAt: null, protocols: [], alerts: [] };
  }
}

app.get('/api/trust-scores', (_, res) => {
  const snap = readTrustSnapshot();
  // Display names come from the registry so the page never shows a raw slug.
  const history = readHistory();
  const protocols = (snap.protocols || []).map((p: any) => ({
    ...p,
    name: PROTOCOLS.find((r) => r.id === p.id)?.name || p.name,
    history: (history[p.programId] || []).slice(-12).reverse(),
  }));
  res.json({ source: snap.updatedAt ? 'chain' : 'unavailable', ...snap, protocols });
});

// ============================================
// WALLET SCANNER — real positions, read from each protocol's own accounts
// ============================================
// Each entry is the protocol's per-user account and the byte offset of the
// owner field. Verified against live accounts. Jupiter Lend has no owner field
// (Earn deposits are jlTokens, borrows are position NFTs) and is handled below.
const POSITION_LAYOUTS: { protocol: string; label: string; offset: number; dataSize?: number }[] = [
  { protocol: 'kamino', label: 'obligation', offset: 64, dataSize: 3344 },
  { protocol: 'solend', label: 'obligation', offset: 42, dataSize: 1300 },
  { protocol: 'marginfi', label: 'account', offset: 40 },
  { protocol: 'drift', label: 'user account', offset: 8 },
];

// Jupiter Lend (program addresses from developers.jup.ag/docs/lend/program-addresses)
const JUP_EARN = new PublicKey('jup3YeL8QhtSx1e253b2FDvsMNC87fDrgQZivbrndc9');
const JUP_VAULTS = new PublicKey('jupr81YtYssSyPt8jbnGuiWon5f6x9TcDEFxYe3Bdzi');
const TOKEN_PROGRAMS = [
  new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
  new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'),
];
// Both indexes are refreshed hourly in the background so a wallet check costs
// two token-account reads instead of a getProgramAccounts call per NFT, which
// public RPCs rate-limit hard.
let jupIndex: { at: number; jlMints: Set<string>; positions: Map<string, string> } | null = null;
let jupIndexLoading: Promise<void> | null = null;

async function refreshJupiterIndex(): Promise<void> {
  // Earn "lending" accounts (196 bytes): jlToken mint at offset 40.
  const earn = await connection.getProgramAccounts(JUP_EARN, {
    filters: [{ dataSize: 196 }],
    dataSlice: { offset: 40, length: 32 },
  });
  // Vaults position accounts (71 bytes): position NFT mint at offset 14.
  const vaults = await connection.getProgramAccounts(JUP_VAULTS, {
    filters: [{ dataSize: 71 }],
    dataSlice: { offset: 14, length: 32 },
  });
  jupIndex = {
    at: Date.now(),
    jlMints: new Set(earn.map((a) => new PublicKey(a.account.data).toBase58())),
    positions: new Map(vaults.map((v) => [new PublicKey(v.account.data).toBase58(), v.pubkey.toBase58()])),
  };
  console.log(`[jupiter] indexed ${jupIndex.jlMints.size} earn markets, ${jupIndex.positions.size} borrow positions`);
}

async function jupiterIndex() {
  const stale = !jupIndex || Date.now() - jupIndex.at > 3600_000;
  if (stale && !jupIndexLoading) {
    jupIndexLoading = refreshJupiterIndex().finally(() => {
      jupIndexLoading = null;
    });
  }
  if (!jupIndex) await jupIndexLoading;
  if (!jupIndex) throw new Error('Jupiter Lend index unavailable');
  return jupIndex;
}

setTimeout(() => jupiterIndex().catch((e) => console.error('[jupiter] index failed:', e.message)), 15_000);

// Earn deposits are jlToken balances; borrow positions are NFTs whose mint
// matches a Vaults position account.
async function jupiterLendPositions(owner: PublicKey) {
  const index = await jupiterIndex();
  const earn: string[] = [];
  const borrow: string[] = [];
  for (const programId of TOKEN_PROGRAMS) {
    const { value } = await connection.getParsedTokenAccountsByOwner(owner, { programId });
    for (const t of value) {
      const info: any = (t.account.data as any).parsed?.info;
      if (!info || info.tokenAmount.amount === '0') continue;
      if (index.jlMints.has(info.mint)) earn.push(t.pubkey.toBase58());
      const position = index.positions.get(info.mint);
      if (position) borrow.push(position);
    }
  }
  return { earn, borrow };
}

async function scanWallet(pubkey: PublicKey) {
  const solBalance = (await connection.getBalance(pubkey)) / 1e9;
  const snap = readTrustSnapshot();
  const exposure: any[] = [];
  const unchecked: string[] = [];

  for (const layout of POSITION_LAYOUTS) {
    const proto = PROTOCOLS.find((p) => p.id === layout.protocol);
    if (!proto) continue;
    const filters: any[] = [{ memcmp: { offset: layout.offset, bytes: pubkey.toBase58() } }];
    if (layout.dataSize) filters.push({ dataSize: layout.dataSize });
    try {
      const accounts = await connection.getProgramAccounts(new PublicKey(proto.programId), {
        dataSlice: { offset: 0, length: 0 },
        filters,
      });
      if (accounts.length === 0) continue;
      const ts = snap.protocols.find((t) => t.id === layout.protocol);
      exposure.push({
        protocol: layout.protocol,
        name: proto.name,
        positions: accounts.length,
        positionKind: layout.label,
        accounts: accounts.slice(0, 5).map((a) => a.pubkey.toBase58()),
        trustScore: ts?.score ?? null,
        tier: ts?.tier ?? 'unknown',
        model: ts?.model ?? null,
        threshold: ts?.threshold ?? null,
        members: ts?.members ?? null,
        timelockSeconds: ts?.timelockSeconds ?? null,
      });
    } catch {
      unchecked.push(proto.name);
    }
  }

  const jupiter = PROTOCOLS.find((p) => p.id === 'jupiter-lend');
  if (jupiter) {
    try {
      const { earn, borrow } = await jupiterLendPositions(pubkey);
      if (earn.length || borrow.length) {
        const ts = snap.protocols.find((t) => t.id === 'jupiter-lend');
        const kinds = [
          earn.length ? `${earn.length} earn deposit${earn.length === 1 ? '' : 's'}` : null,
          borrow.length ? `${borrow.length} borrow position${borrow.length === 1 ? '' : 's'}` : null,
        ].filter(Boolean);
        exposure.push({
          protocol: 'jupiter-lend',
          name: jupiter.name,
          positions: earn.length + borrow.length,
          positionKind: 'position',
          positionLabel: kinds.join(', '),
          accounts: [...borrow, ...earn].slice(0, 5),
          trustScore: ts?.score ?? null,
          tier: ts?.tier ?? 'unknown',
          model: ts?.model ?? null,
          threshold: ts?.threshold ?? null,
          members: ts?.members ?? null,
          timelockSeconds: ts?.timelockSeconds ?? null,
        });
      }
    } catch (err: any) {
      console.error('[wallet] jupiter lend check failed:', err?.message || err);
      unchecked.push(jupiter.name);
    }
  }

  const scored = exposure.filter((e) => e.trustScore != null);
  const weakest = scored.length ? Math.min(...scored.map((e) => e.trustScore)) : null;
  let walletRisk = 'none';
  if (weakest != null) {
    walletRisk = weakest < 30 ? 'critical' : weakest < 50 ? 'elevated' : weakest < 70 ? 'moderate' : 'low';
  }

  return {
    address: pubkey.toBase58(),
    solBalance,
    exposure,
    unchecked,
    weakestScore: weakest,
    walletRisk,
    timestamp: Date.now(),
  };
}

app.get('/api/wallet/:address', async (req, res) => {
  let pubkey: PublicKey;
  try {
    pubkey = new PublicKey(req.params.address);
  } catch {
    return res.status(400).json({ error: 'That is not a valid Solana address.' });
  }
  try {
    res.json(await scanWallet(pubkey));
  } catch {
    res.status(502).json({ error: 'Could not reach Solana right now. Try again in a minute.' });
  }
});


// ============================================
// GOVERNANCE MONITOR — multisig & timelock changes
// ============================================

// Known multisig/admin accounts for monitored protocols
const GOVERNANCE_ACCOUNTS: Record<string, { label: string; protocol: string; pubkey: string }[]> = {
  drift: [
    { label: 'Drift Security Council', protocol: 'drift', pubkey: 'DRiFTGejL2AHo2bSTBEzTpCKNerLCGMfrazr6gCh2xKH' },
    { label: 'Drift Admin Authority', protocol: 'drift', pubkey: 'DRfTnEVxAYBiHnvM7CbBGacg6D4LRGF7BaWNkjbnp9ae' },
  ],
  kamino: [
    { label: 'Kamino Admin', protocol: 'kamino', pubkey: 'KAMino9rK6Mr1rxWk3Cq3xvGSfoBhqFpBJCMBM6nhz8' },
  ],
  marginfi: [
    { label: 'MarginFi Admin', protocol: 'marginfi', pubkey: 'MRGNWSHaWmz3CPFcYt3Dqt2LBYhQaxDgdBbJbMvhAQi' },
  ],
};

// Track account data snapshots for change detection
const governanceSnapshots: Map<string, { data: string; slot: number }> = new Map();

async function monitorGovernanceAccounts(): Promise<void> {
  const allAccounts = Object.values(GOVERNANCE_ACCOUNTS).flat();

  for (const account of allAccounts) {
    try {
      const pubkey = new PublicKey(account.pubkey);
      const info = await connection.getAccountInfo(pubkey);

      if (!info) continue;

      const currentData = info.data.toString('base64').slice(0, 200); // first 200 chars as fingerprint
      const key = account.pubkey;
      const previous = governanceSnapshots.get(key);

      if (previous && previous.data !== currentData) {
        // Account data changed — potential governance modification
        pushAlert({
          severity: 'critical',
          type: 'governance_change',
          protocol: account.protocol,
          title: `⚠ ${account.label} account data modified`,
          description: `On-chain account ${account.pubkey.slice(0, 8)}... has been modified. This could indicate a multisig rotation, timelock change, or admin key migration. Investigate immediately.`,
          data: { account: account.pubkey, label: account.label, slot: 0 },
        });
      }

      governanceSnapshots.set(key, { data: currentData, slot: 0 || 0 });
    } catch (err: any) {
      // Account may not exist or RPC error — skip silently
    }
  }
}

// Monitor durable nonce accounts associated with protocol multisigs
async function monitorDurableNonces(): Promise<void> {
  try {
    // Durable nonce program: 11111111111111111111111111111111 (System Program)
    // We look for nonce accounts that recently interacted with our monitored programs
    const allAccounts = Object.values(GOVERNANCE_ACCOUNTS).flat();

    for (const account of allAccounts) {
      try {
        const pubkey = new PublicKey(account.pubkey);
        const sigs = await connection.getSignaturesForAddress(pubkey, { limit: 3 });

        for (const sig of sigs) {
          if (sig.err) continue;

          const tx = await connection.getTransaction(sig.signature, {
            maxSupportedTransactionVersion: 0,
          });

          if (!tx?.transaction?.message) continue;

          // Check if transaction involves AdvanceNonceAccount or InitializeNonceAccount
          const instructions = tx.transaction.message.compiledInstructions || [];
          for (const ix of instructions) {
            // System program instruction index 4 = AdvanceNonceAccount, 6 = InitializeNonceAccount
            const programId = tx.transaction.message.staticAccountKeys?.[ix.programIdIndex];
            if (programId?.toString() === '11111111111111111111111111111111') {
              const discriminator = ix.data?.[0];
              if (discriminator === 4 || discriminator === 6) {
                pushAlert({
                  severity: 'high',
                  type: 'durable_nonce',
                  protocol: account.protocol,
                  title: `Durable nonce activity on ${account.label}`,
                  description: `Transaction ${sig.signature.slice(0, 16)}... involves a durable nonce operation on a governance account. This is the exact mechanism used in the Drift $285M exploit.`,
                  data: { signature: sig.signature, account: account.pubkey },
                });
              }
            }
          }
        }
      } catch {
        // Skip individual account errors
      }
    }
  } catch (err: any) {
    console.error('Durable nonce monitor error:', err.message);
  }
}

// Add governance monitoring to the polling loops
// Governance check: every 2 minutes
setInterval(async () => {
  // RPC DISABLED: await monitorGovernanceAccounts();
}, 120 * 1000);

// Durable nonce check: every 5 minutes
setInterval(async () => {
  // RPC DISABLED: await monitorDurableNonces();
}, 300 * 1000);

// Initial governance scan
setTimeout(async () => {
  console.log('[SENTINEL] Starting governance monitor...');
  // RPC DISABLED: await monitorGovernanceAccounts();
  // RPC DISABLED: await monitorDurableNonces();
  console.log('[SENTINEL] Governance monitor initialized.');
}, 10 * 1000);

// Add governance API endpoint
app.get('/api/governance', (_, res) => {
  const snapshots: any[] = [];
  for (const [pubkey, snap] of governanceSnapshots) {
    const account = Object.values(GOVERNANCE_ACCOUNTS).flat().find(a => a.pubkey === pubkey);
    snapshots.push({
      pubkey,
      label: account?.label,
      protocol: account?.protocol,
      lastSlot: snap.slot,
      fingerprint: snap.data.slice(0, 32) + '...',
    });
  }
  res.json(snapshots);
});


// ============================================
// START
// ============================================
mountAgentApi(app, {
  protocols: PROTOCOLS,
  readTrustSnapshot,
  readHistory,
  scanWallet,
  dashboardUrl: DASHBOARD_URL,
});

app.listen(PORT, () => {
  console.log(`[SENTINEL] REST API on :${PORT}`);
  console.log(`[SENTINEL] WebSocket on :${WS_PORT}`);
  runMonitoringLoop();
});
