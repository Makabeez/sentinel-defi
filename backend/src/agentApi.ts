// Agent-facing endpoints: a plain JSON risk check and an MCP server, so an AI
// assistant or trading agent can ask "who can change the code holding this
// money?" before it deposits.
//
//   GET  /api/v1/risk/:query        query = protocol id, name or program ID
//   GET  /api/v1/protocols          every scored protocol, weakest first
//   POST /mcp                       MCP (streamable HTTP, stateless)
//
// Everything is read from the trust snapshot the hourly on-chain scorer writes;
// nothing here adds RPC load except check_wallet.

import type { Express, Request, Response } from 'express';
import { PublicKey } from '@solana/web3.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

interface Deps {
  protocols: { id: string; name: string; type: string; programId: string }[];
  readTrustSnapshot: () => { updatedAt: string | null; protocols: any[]; alerts?: any[] };
  readHistory: () => Record<string, { at: string; kind: string; text: string }[]>;
  scanWallet: (pubkey: PublicKey) => Promise<any>;
  dashboardUrl: string;
}

const hours = (s: number) => (s >= 86400 && s % 86400 === 0 ? `${s / 86400} day${s === 86400 ? '' : 's'}` : `${+(s / 3600).toFixed(1)} hours`);

function controlSentence(p: any): string {
  if (p.error) return 'Not scored: Sentinel could not read this program’s upgrade authority on-chain.';
  const delay = p.timelockSeconds ? `Changes wait ${hours(p.timelockSeconds)} before they take effect.` : 'Changes take effect immediately.';
  switch (p.model) {
    case 'immutable':
      return 'Nobody can change this program: its upgrade authority has been revoked.';
    case 'single-key':
      return `One private key can replace this program. ${delay}`;
    case 'multisig':
      return `${p.threshold} of ${p.members} signers can replace this program. ${delay}`;
    case 'dao':
      return `A DAO vote can replace this program. ${delay}`;
    default:
      return 'Controlled by a program-derived address Sentinel has not resolved.';
  }
}

function verdictFor(p: any): 'avoid' | 'caution' | 'acceptable' | 'unknown' {
  if (p.error || p.score == null) return 'unknown';
  if (p.model === 'single-key' || p.score < 30) return 'avoid';
  if (p.score < 50 || !p.timelockSeconds) return 'caution';
  return 'acceptable';
}

export function mountAgentApi(app: Express, deps: Deps) {
  const find = (query: string) => {
    const q = query.trim().toLowerCase();
    return (
      deps.protocols.find((p) => p.id === q || p.programId.toLowerCase() === q || p.name.toLowerCase() === q) ||
      deps.protocols.find((p) => p.name.toLowerCase().includes(q) || p.id.includes(q))
    );
  };

  const riskFor = (query: string) => {
    const proto = find(query);
    if (!proto) return null;
    const snap = deps.readTrustSnapshot();
    const p = snap.protocols.find((t: any) => t.id === proto.id) || { error: 'not scored yet' };
    const alerts = (snap.alerts || []).filter((a: any) => a.protocolId === proto.id || a.programId === proto.programId).slice(-5);
    return {
      protocol: { id: proto.id, name: proto.name, type: proto.type, programId: proto.programId },
      verdict: verdictFor(p),
      score: p.score ?? null,
      tier: p.tier ?? null,
      summary: controlSentence(p),
      control: {
        model: p.model ?? null,
        threshold: p.threshold ?? null,
        members: p.members ?? null,
        timelockSeconds: p.timelockSeconds ?? null,
        upgradeAuthority: p.authority ?? null,
        controller: p.multisig ?? null,
      },
      lastUpgradeSlot: p.lastDeploySlot ?? null,
      lastUpgraded: p.lastActivity ? new Date(p.lastActivity * 1000).toISOString() : null,
      factors: p.factors ?? [],
      recentAlerts: alerts,
      changeLog: (deps.readHistory()[proto.programId] || []).slice(-10).reverse(),
      scoredAt: p.scoredAt ?? snap.updatedAt,
      details: `${deps.dashboardUrl}/#governance`,
      method: 'Read from Solana mainnet: program upgrade authority, its multisig or DAO configuration, timelock, and when it last acted. Audits are not scored.',
    };
  };

  const ranked = () => {
    const snap = deps.readTrustSnapshot();
    return deps.protocols
      .map((proto) => {
        const p = snap.protocols.find((t: any) => t.id === proto.id) || {};
        return { id: proto.id, name: proto.name, type: proto.type, score: p.score ?? null, verdict: verdictFor(p), summary: controlSentence(p) };
      })
      .sort((a, b) => (a.score ?? 999) - (b.score ?? 999));
  };

  app.get('/api/v1/risk/:query', (req: Request, res: Response) => {
    const r = riskFor(String(req.params.query));
    if (!r) return res.status(404).json({ error: `Sentinel doesn't cover "${req.params.query}" yet.`, covered: deps.protocols.map((p) => p.id) });
    res.json(r);
  });

  app.get('/api/v1/protocols', (_req: Request, res: Response) => {
    res.json({ updatedAt: deps.readTrustSnapshot().updatedAt, protocols: ranked() });
  });

  const buildServer = () => {
    const server = new McpServer({ name: 'sentinel', version: '1.0.0' });
    const json = (v: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(v, null, 2) }] });

    server.registerTool(
      'check_protocol',
      {
        title: 'Check a Solana DeFi protocol',
        description:
          'Who can change the code of a Solana DeFi protocol, how fast, and whether that changed recently. Call before depositing or recommending a deposit. Accepts a protocol name (e.g. "Kamino", "Save"), id or program ID.',
        inputSchema: { protocol: z.string().describe('Protocol name, id or program ID') },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ protocol }) => {
        const r = riskFor(protocol);
        if (!r) return json({ error: `Not covered: ${protocol}`, covered: deps.protocols.map((p) => p.name) });
        return json(r);
      }
    );

    server.registerTool(
      'list_protocols',
      {
        title: 'List covered protocols',
        description: 'Every Solana protocol Sentinel scores, weakest upgrade control first.',
        inputSchema: {},
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async () => json(ranked())
    );

    server.registerTool(
      'check_wallet',
      {
        title: 'Check a wallet’s exposure',
        description:
          'Finds a Solana wallet’s open positions on the lending protocols Sentinel covers (Kamino, Jupiter Lend, Save, MarginFi, Drift) and the upgrade control behind each.',
        inputSchema: { address: z.string().describe('Solana wallet address') },
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      async ({ address }) => {
        let pk: PublicKey;
        try {
          pk = new PublicKey(address);
        } catch {
          return json({ error: 'Not a valid Solana address.' });
        }
        return json(await deps.scanWallet(pk));
      }
    );
    return server;
  };

  // Stateless: a fresh server and transport per request, no session to keep.
  app.post('/mcp', async (req: Request, res: Response) => {
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      transport.close();
      server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err: any) {
      console.error('[mcp] error:', err?.message || err);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
    }
  });

  const notAllowed = (_req: Request, res: Response) =>
    res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
  app.get('/mcp', notAllowed);
  app.delete('/mcp', notAllowed);
}
