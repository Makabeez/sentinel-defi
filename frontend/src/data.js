// Static content for the dashboard.
//
// SNAPSHOT is the fallback shown only when the live API is unreachable. Every
// value in it was read from Solana mainnet by backend/src/monitors/trustScore.js;
// the page labels it with its date so it is never mistaken for live data.

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';
export const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:8081';

export const SNAPSHOT = {
  "updatedAt": "2026-11-30T20:50:04.409Z",
  "protocols": [
    {
      "id": "kamino",
      "name": "Kamino Finance",
      "programId": "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD",
      "score": 70,
      "tier": "good",
      "model": "multisig",
      "authority": "GzFgdRJXmawPhGeBsyRCDLx4jAKPsvbUqoqitzppkzkW",
      "multisig": "6hhBGCtmg7tPWUSgp3LG6X2rsmYWAc4tNsA6G4CnfQbM",
      "threshold": 5,
      "members": 10,
      "timelockSeconds": 86400,
      "lastActivity": 1795435289,
      "factors": [
        {
          "label": "Multisig (Squads v4 5/10)",
          "points": 38,
          "max": 45
        },
        {
          "label": "24h timelock",
          "points": 22,
          "max": 30
        },
        {
          "label": "Upgraded 7 days ago",
          "points": 10,
          "max": 25
        }
      ]
    },
    {
      "id": "marginfi",
      "name": "MarginFi",
      "programId": "MFv2hWf31Z9kbCa1snEPYctwafyhdvnV7FZnsebVacA",
      "score": 48,
      "tier": "weak",
      "model": "multisig",
      "authority": "J3oBkTkDXU3TcAggJEa3YeBZE5om5yNAdTtLVNXFD47",
      "multisig": "7FCPipJWVbPbdHymVt1gJYwKciakkJz5GahdQySemvHk",
      "threshold": 7,
      "members": 14,
      "timelockSeconds": 0,
      "lastActivity": 1793808141,
      "factors": [
        {
          "label": "Multisig (Squads v4 7/14)",
          "points": 38,
          "max": 45
        },
        {
          "label": "No timelock — changes land immediately",
          "points": 0,
          "max": 30
        },
        {
          "label": "Upgraded 26 days ago",
          "points": 10,
          "max": 25
        }
      ]
    },
    {
      "id": "solend",
      "name": "Save (Solend)",
      "programId": "So1endDq2YkqhipRh3WViPa8hdiSpxWy6z3Z6tMCpAo",
      "score": 29,
      "tier": "critical",
      "model": "single-key",
      "authority": "RY93CZYe5g6drtG7W9PmHRPzaBLZ1uwihTzayQTmJfh",
      "multisig": null,
      "threshold": null,
      "members": null,
      "timelockSeconds": 0,
      "lastActivity": 1751453880,
      "factors": [
        {
          "label": "Single key controls upgrades",
          "points": 4,
          "max": 45
        },
        {
          "label": "No timelock — changes land immediately",
          "points": 0,
          "max": 30
        },
        {
          "label": "Last upgraded 516 days ago",
          "points": 25,
          "max": 25
        }
      ]
    },
    {
      "id": "jupiter-lend",
      "name": "Jupiter Lend",
      "programId": "jupeiUmn818Jg1ekPURTpr4mFo29p46vygyykFJ3wZC",
      "score": 64,
      "tier": "fair",
      "model": "multisig",
      "authority": "4MsgBB5VPoTrUSp5XnfbViV386C1UnsTdifLBw33ZMSJ",
      "multisig": "J3mJ3wz6xkVUk3T8qHnuAYNxsRH3ixHsryYNZAU2vG8P",
      "threshold": 4,
      "members": 6,
      "timelockSeconds": 43200,
      "lastActivity": 1791303654,
      "factors": [
        {
          "label": "Multisig (Squads v4 4/6)",
          "points": 34,
          "max": 45
        },
        {
          "label": "12.0h timelock",
          "points": 14,
          "max": 30
        },
        {
          "label": "Last upgraded 55 days ago",
          "points": 16,
          "max": 25
        }
      ]
    },
    {
      "id": "drift",
      "name": "Drift Protocol",
      "programId": "dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH",
      "score": 61,
      "tier": "fair",
      "model": "multisig",
      "authority": "8jj7zJgdr5bDndc7evM74FMGwzLPmd4u4QxNzFi1BMai",
      "multisig": "7qipzLR9j1JcvdxE1XJEFgvoyFmgBpgw5hMdHBMPcJtM",
      "threshold": 4,
      "members": 6,
      "timelockSeconds": 3600,
      "lastActivity": 1782763021,
      "factors": [
        {
          "label": "Multisig (Squads v4 4/6)",
          "points": 34,
          "max": 45
        },
        {
          "label": "1.0h timelock — minimal delay",
          "points": 6,
          "max": 30
        },
        {
          "label": "Last upgraded 154 days ago",
          "points": 21,
          "max": 25
        }
      ]
    },
    {
      "id": "sanctum",
      "name": "Sanctum",
      "programId": "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY",
      "score": 48,
      "tier": "weak",
      "model": "multisig",
      "authority": "47SND7bGKvNXrqfP1bjsLCbwTgZhFBzAgmZ42QSkRScz",
      "multisig": "AApfiPZgV5MoPU691GwhdDhq5sKEMMH1Uh8S4Z9xvP6b",
      "threshold": 6,
      "members": 11,
      "timelockSeconds": 0,
      "lastActivity": 1794796135,
      "factors": [
        {
          "label": "Multisig (Squads v3 6/11)",
          "points": 38,
          "max": 45
        },
        {
          "label": "No timelock — changes land immediately",
          "points": 0,
          "max": 30
        },
        {
          "label": "Upgraded 15 days ago",
          "points": 10,
          "max": 25
        }
      ]
    },
    {
      "id": "jito",
      "name": "Jito (SPL Stake Pool)",
      "programId": "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy",
      "score": 48,
      "tier": "weak",
      "model": "multisig",
      "authority": "dPpFfahSWhm5M2RB3nVaHsXfnh9ooz5bWtR3WeUguDH",
      "multisig": "3yqoHFE4nBGchuVH5rJuZMFvsmnaDTuLLdvGPDUEJcbW",
      "threshold": 6,
      "members": 10,
      "timelockSeconds": 0,
      "lastActivity": 1794732883,
      "factors": [
        {
          "label": "Multisig (Squads v3 6/10)",
          "points": 38,
          "max": 45
        },
        {
          "label": "No timelock — changes land immediately",
          "points": 0,
          "max": 30
        },
        {
          "label": "Upgraded 15 days ago",
          "points": 10,
          "max": 25
        }
      ]
    },
    {
      "id": "raydium",
      "name": "Raydium",
      "programId": "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
      "score": 42,
      "tier": "weak",
      "model": "multisig",
      "authority": "FytDrVzDybM1TwFQPGb8qaxZR7dBCzNeqT3vtQsceZQK",
      "multisig": "tr8rgazUrZzgdkfc6Q622nVJHMMzh29trdBE2uBHb4u",
      "threshold": 3,
      "members": 4,
      "timelockSeconds": 0,
      "lastActivity": 1789005176,
      "factors": [
        {
          "label": "Multisig (Squads v4 3/4)",
          "points": 26,
          "max": 45
        },
        {
          "label": "No timelock — changes land immediately",
          "points": 0,
          "max": 30
        },
        {
          "label": "Last upgraded 82 days ago",
          "points": 16,
          "max": 25
        }
      ]
    },
    {
      "id": "jupiter-perps",
      "name": "Jupiter Perps",
      "programId": "PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu",
      "score": 70,
      "tier": "good",
      "model": "multisig",
      "authority": "5myNNmEmPm3UAnJ2ggLEpnTFb9t9Gk8369wKw6n3uAKx",
      "multisig": "AxkJ8oH5aDu4ZRWfsujPtxdb6Vhq4gDehpoReBgrUUSm",
      "threshold": 4,
      "members": 8,
      "timelockSeconds": 86400,
      "lastActivity": 1793758741,
      "factors": [
        {
          "label": "Multisig (Squads v4 4/8)",
          "points": 38,
          "max": 45
        },
        {
          "label": "24h timelock",
          "points": 22,
          "max": 30
        },
        {
          "label": "Upgraded 27 days ago",
          "points": 10,
          "max": 25
        }
      ]
    },
    {
      "id": "pumpswap",
      "name": "PumpSwap",
      "programId": "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA",
      "score": 36,
      "tier": "weak",
      "model": "multisig",
      "authority": "7gZufwwAo17y5kg8FMyJy2phgpvv9RSdzWtdXiWHjFr8",
      "multisig": "2yMoQqQrtbhq3nQ3wFoQQawWS65qcqUXcwHEYha4rshW",
      "threshold": 3,
      "members": 4,
      "timelockSeconds": 0,
      "lastActivity": 1795202892,
      "factors": [
        {
          "label": "Multisig (Squads v4 3/4)",
          "points": 26,
          "max": 45
        },
        {
          "label": "No timelock — changes land immediately",
          "points": 0,
          "max": 30
        },
        {
          "label": "Upgraded 10 days ago",
          "points": 10,
          "max": 25
        }
      ]
    },
    {
      "id": "orca",
      "name": "Orca",
      "programId": "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
      "score": 76,
      "tier": "good",
      "model": "multisig",
      "authority": "GwH3Hiv5mACLX3ufTw1pFsrhSPon5tdw252DBs4Rx4PV",
      "multisig": "BQsDWkL417U4tVE2sDnPks469pKdm6YzFgKH77doiEjF",
      "threshold": 5,
      "members": 13,
      "timelockSeconds": 86400,
      "lastActivity": 1792048925,
      "factors": [
        {
          "label": "Multisig (Squads v4 5/13)",
          "points": 38,
          "max": 45
        },
        {
          "label": "24h timelock",
          "points": 22,
          "max": 30
        },
        {
          "label": "Last upgraded 47 days ago",
          "points": 16,
          "max": 25
        }
      ]
    },
    {
      "id": "marinade",
      "name": "Marinade",
      "programId": "MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD",
      "score": 59,
      "tier": "fair",
      "model": "multisig",
      "authority": "551FBXSXdhcRDDkdcb3ThDRg84Mwe5Zs6YjJ1EEoyzBp",
      "multisig": "magrsHFQxkkioAy45VWnZnFBBdKVdy2ZiRoRGYT9Wed",
      "threshold": 6,
      "members": 13,
      "timelockSeconds": 0,
      "lastActivity": 1784212396,
      "factors": [
        {
          "label": "Multisig (Serum multisig 6/13)",
          "points": 38,
          "max": 45
        },
        {
          "label": "No timelock — changes land immediately",
          "points": 0,
          "max": 30
        },
        {
          "label": "Last upgraded 137 days ago",
          "points": 21,
          "max": 25
        }
      ]
    },
    {
      "id": "meteora",
      "name": "Meteora",
      "programId": "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo",
      "score": 63,
      "tier": "fair",
      "model": "multisig",
      "authority": "JADaUV8kvDpDbJr55wxXJHVaBS3VCj8thZZHjfeuCVLd",
      "multisig": "CoEsykatDegLB7pcMJia79JSriDdi71nPnjgeSfw623k",
      "threshold": 4,
      "members": 7,
      "timelockSeconds": 0,
      "lastActivity": 1780470187,
      "factors": [
        {
          "label": "Multisig (Squads v3 4/7)",
          "points": 38,
          "max": 45
        },
        {
          "label": "No timelock — changes land immediately",
          "points": 0,
          "max": 30
        },
        {
          "label": "Last upgraded 181 days ago",
          "points": 25,
          "max": 25
        }
      ]
    },
    {
      "id": "loopscale",
      "name": "Loopscale",
      "programId": "1oopBoJG58DgkUVKkEzKgyG9dvRmpgeEm1AVjoHkF78",
      "score": 63,
      "tier": "fair",
      "model": "multisig",
      "authority": "DwBXwJDZ4Av4miT62sEssWJUinkzwkmPPB4Fg3fKEfft",
      "multisig": "C4awuufiuL8DNT5wMDP27HneKKqbgynrsbCa4XYGSuPk",
      "threshold": 4,
      "members": 9,
      "timelockSeconds": 86400,
      "lastActivity": 1795539191,
      "factors": [
        {
          "label": "Multisig (Squads v4 4/9)",
          "points": 38,
          "max": 45
        },
        {
          "label": "24h timelock",
          "points": 22,
          "max": 30
        },
        {
          "label": "Upgraded 6.2 days ago — very recent",
          "points": 3,
          "max": 25
        }
      ]
    },
    {
      "id": "exponent",
      "name": "Exponent",
      "programId": "ExponentnaRg3CQbW6dqQNZKXp7gtZ9DGMp1cwC4HAS7",
      "score": 64,
      "tier": "fair",
      "model": "multisig",
      "authority": "2tX7aHkV1r7am6bnTPqQJNBbEkbqDpNWHBYPahSQb9TP",
      "multisig": "51smH7pBDKJDgmVnVks3gMWaPQFfmQ5s4Fc223yHcjuH",
      "threshold": 3,
      "members": 5,
      "timelockSeconds": 36000,
      "lastActivity": 1791903685,
      "factors": [
        {
          "label": "Multisig (Squads v4 3/5)",
          "points": 34,
          "max": 45
        },
        {
          "label": "10.0h timelock",
          "points": 14,
          "max": 30
        },
        {
          "label": "Last upgraded 48 days ago",
          "points": 16,
          "max": 25
        }
      ]
    },
    {
      "id": "wormhole",
      "name": "Wormhole Portal",
      "programId": "wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb",
      "score": 63,
      "tier": "fair",
      "model": "multisig",
      "authority": "DHyAcRbFpRWTkcsAsfwQpbABXvtjs6bQ1dq5ScNhRDoQ",
      "multisig": "6YLGQQEweF82hbPSWCSeJqifWyT8Pm4QXa3mWSLwjYSh",
      "threshold": 13,
      "members": 19,
      "timelockSeconds": 0,
      "lastActivity": 1762293770,
      "factors": [
        {
          "label": "Multisig (Wormhole guardians 13/19, via governance VAA)",
          "points": 38,
          "max": 45
        },
        {
          "label": "No timelock — changes land immediately",
          "points": 0,
          "max": 30
        },
        {
          "label": "Last upgraded 391 days ago",
          "points": 25,
          "max": 25
        }
      ]
    },
    {
      "id": "phoenix",
      "name": "Phoenix",
      "programId": "PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY",
      "score": 51,
      "tier": "fair",
      "model": "multisig",
      "authority": "8mv7G3fJq5a5ej7E14vgcSGeQKH79emjU9fVfuhyitEq",
      "multisig": "6x3BDkL2n7VjBWxRD95EsbQi2R2E4zxrvcz1VA6pihnK",
      "threshold": 2,
      "members": 3,
      "timelockSeconds": 0,
      "lastActivity": 1700601143,
      "factors": [
        {
          "label": "Multisig (Squads v3 2/3)",
          "points": 26,
          "max": 45
        },
        {
          "label": "No timelock — changes land immediately",
          "points": 0,
          "max": 30
        },
        {
          "label": "Last upgraded 1105 days ago",
          "points": 25,
          "max": 25
        }
      ]
    }
  ],
  "alerts": []
};

// BonkDAO, BIP #76. Figures reproduced by backend/src/monitors/captureCost.js
// from the realm's governance config and BONK supply.
export const BONK_CASE = {
  realm: '84pGFuy1Y27ApK67ApethaPvexeDWA66zNV8gm38TVeQ',
  votesNeeded: '879,946,007,523 BONK',
  captureCost: 3.96,
  treasury: 20,
  ratio: '5.05',
  strictRatio: '0.51',
};

// Drift, 1 April 2026. Each entry is something visible on-chain beforehand.
export const DRIFT_TIMELINE = [
  {
    date: '2026-03-11',
    title: 'A fresh wallet is funded through a mixer',
    body: 'A new wallet receives 10 ETH from Tornado Cash and starts interacting with Drift vaults.',
    flag: 'New wallet touching a monitored protocol within 24 hours of mixer activity',
  },
  {
    date: '2026-03-12',
    title: 'A near-empty token appears',
    body: 'CarbonVote (CVT) launches with about $500 of seeded liquidity and wash trading.',
    flag: 'Thin-liquidity token showing up as potential collateral',
  },
  {
    date: '2026-03-27',
    title: 'The Security Council timelock is removed',
    body: 'The multisig moves from 3 of 5 with a timelock to 2 of 5 with none. Admin actions now land instantly.',
    flag: 'Timelock removed and threshold lowered, both critical alerts',
    critical: true,
  },
  {
    date: '2026-03-28',
    title: 'Admin transactions are pre-signed and parked',
    body: 'Two admin-level transactions are signed with durable nonces and left dormant.',
    flag: 'Durable nonce accounts linked to a protocol multisig',
  },
  {
    date: '2026-04-01',
    title: '$285M leaves the vaults in 12 minutes',
    body: 'The parked transactions execute. The attacker takes Security Council powers and drains JLP, USDC and cbBTC.',
    critical: true,
  },
];

export const LINKS = {
  repo: 'https://github.com/Makabeez/sentinel-defi',
  x: 'https://x.com/geiserjoe2',
  realm: (id) => `https://app.realms.today/dao/${id}`,
  account: (id) => `https://solscan.io/account/${id}`,
};
