<div align="center">

# ♠️ BLACK LEDGER (`1.0.0-rc.1`)

**A deep black-market economy, syndicate logistics, and 3-pillar cartel strategy game — playable Solo or Online Multiplayer (Web & PWA).**

[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-Multiplayer-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://socket.io/)
[![PostgreSQL](https://img.shields.io/badge/Neon-PostgreSQL-00E599?style=for-the-badge&logo=postgresql&logoColor=black)](https://neon.tech/)
[![Vitest](https://img.shields.io/badge/Tested_with-Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)

[**Play Live on Vercel**](https://black-ledger-zeta.vercel.app) • [**3-Pillar Engine**](#-the-3-pillar-security--perception-engine) • [**Core Systems**](#-core-game-systems) • [**Local Setup**](#-local-development)

</div>

---

## Overview

**Black Ledger** puts you in command of an underground syndicate spanning **24 global cities** (across 6 strategic tiers) and **20 dynamic commodities** across **7 unified Luxury Noir command tabs** (`Market`, `Map`, `Assets`, `Bank`, `Gang`, `Mafia`, and `Law`). Scale from street-level arbitrage and compounding debt into a multi-city cartel with 3-physics production facilities, container bulk contracts, hierarchical paramilitary forces, institutional blackmail, and monthly **Godfather Council** elections — solo against 7 AI Market Makers or in real-time synchronized **Online Multiplayer rooms**.

Built with a **bilingual Arabic (RTL) / English (LTR)** Luxury Noir interface, live tactical milestone toasts, a responsive **Phone-First PWA Shell**, and a full desktop command console.

---

## The 3-Pillar Security & Perception Engine

1. **Tactical Heat (`0% – 100%`)**
   * Short-term street visibility that cools all the way to **`0%`** when calm — all permanent wealth/rank Heat floors have been eliminated, retaining only temporary situational floors (`Post-Firefight Aftermath`, `City Crackdown`, and `Hot Pocket Contraband > 60%`).
   * Managed through the quick **Tactical Heat Ops** modal (`Go Dark`, `Burn Dossier`, `Preemptive Scapegoat`).

2. **Symmetric 5×5 Underworld Standing (`-1,500` ← `0` → `+1,500 UP`)**
   * An independent bipolar reputation ladder inside the unified **Mafia Hub**:
     * **Path of Infamy:** `Cold-Blooded` → `The Ruthless` → `The Butcher` → `The Scourge` → **`The Infamous`** (`+38%` Direct Threat odds, `-16%` combat hire discount, `-25%` convoy escort fee, rival extortion deterrence).
     * **Path of Honor:** `Stand-Up Guy` → `Man of Honor` → `The Consigliere` → `The Patron` → **`The Untouchable`** (`-9%` broker tax discount, `1.30×` Council election weight, exclusive `VIP` Cartel Bulk contracts + `+6%` payout).
   * Dynamically shaped by trades, firefights, Loan Shark discipline, sabotage, decrees, family gifts/extortion, and reputation washing (`Underworld Tribute` & `Blood Statement`).

3. **Escalating Institutional Wanted Level (`0★ – 5★` | `0 – 2,500 WP`)**
   * Non-linear escalating thresholds (`100 → 300 → 650 → 1,200 → 2,000 WP`) guarded by an **Identification Gate**: until you are actually arrested, you remain an **Unidentified Ghost** capped at `1★ (299 WP)`.
   * Managed inside the dedicated **Law Enforcement** tab across 4 agencies (`Local PD`, `Customs & DEA`, `FBI`, `Interpol`): gather `Kompromat` files (`Tier 1–3`), **Blackmail Officials** (jurisdiction-scaled expungement or 15-day **Compromised Moles** suppressing agency raids, customs, and WP by `35%–55%`), issue **Direct Threats**, and unlock **3 Law Perks** (`Wiretap`, `Media Fixer`, `Iron Nerve`).

---

## Core Game Systems

* **Living Market & Cartel Bulk Market:** 20 commodities, saturation, Stash House **Drought Thirst** (up to `2.6×`), Wholesale Board, and **Cartel Bulk Market** container contracts (`40u–350u`) pulling directly from local Assets, Stash, and Cargo with **Armed Convoy Escorts** (`-75%` ambush risk).
* **Three-Physics Production Empire:** 6 facility blueprints, 4 purity tiers (up to `1.38×`), automatic **Standby 30% OpEx** when storage is full, and **Weighted Quality Garrisons** scaled by fighter rank and armed arsenal firepower.
* **Hierarchical Gang & 7-Class Arsenal:** 4 Paramilitary Ranks (`Soldiers → SpecOps`) + 4 Distribution Ranks (`Mules → Capos`), independent Armory & Ammo Depot progression, and proportional Raids / Federal Trials.
* **Shadow Treasury, Banking & Offshore Shield:** 6 Legal Front tiers, Checking, Term CDs (`30/90/180/365d`), Bonds, FBI-proof Offshore vaults, and balanced `Legendary` early-game debt rules (`4-day` half-interest grace & `3.5%/d` cap).
* **Unified Mafia Hub & Godfather Council:** 7 AI Families with personal diplomacy (`Gift`, `Extort`, `Sabotage`, `Lobby`) and monthly 30-day Godfather Elections with AFK-safe Auto-Vote and 4 Decrees.
* **Hardened Online Multiplayer & Sandbox Lab:** Server-authoritative Socket.IO backend with Neon PostgreSQL persistence, rotating SHA-256 `authToken` security, fail-closed CORS, sliding-window rate limiting, 3-Pillar Sandbox Lab (`Open Lab` / `Host GM`), and a searchable **16-Chapter Interactive Codex** with live engine tables.

---

## Architecture

```text
black-ledger/
├── server/
│   ├── index.ts          # Server-authoritative Express + Socket.IO multiplayer engine
│   └── store.ts          # Debounced Neon PostgreSQL room persistence + local file fallback
├── src/
│   ├── engine/           # Deterministic simulation core (wanted, underworld, bulkMarket, market, economy, assets, bank, combat, council, sandbox)
│   │   └── __tests__/    # 27 Vitest automated engine, red-team & regression suites
│   ├── data/             # Static game tables (cities, commodities, assets, upgrades, difficulties, 16-chapter codex)
│   ├── hooks/            # useMultiplayer.ts (Socket lifecycle, authToken storage, reconnects)
│   ├── components/       # Unified Luxury Noir UI (7 main tabs, modals, TopBar, Pager & Live Toast)
│   ├── tutorial/         # 4-chapter Interactive Command Academy
│   └── utils/            # Save Manager (.blsave + FNV-1a integrity seal), formatters & Web Audio SFX
├── public/               # PWA manifest, icons & Service Worker (v3)
└── index.html
```

---

## Local Development

```bash
# 1. Install dependencies (Node.js 20+)
npm install

# 2. Run Frontend (Vite) & Multiplayer Server (:3001)
npm run dev
npm run server

# 3. Verify TypeScript, full Vitest suite & Production Build
npx tsc -b
npm test
npm run build
```

---

## Deployment (Vercel + Render + Neon)

| Service | Role | Required Environment Variables |
| :--- | :--- | :--- |
| **Vercel** | Frontend Web / PWA | `VITE_SERVER_URL=https://<your-render-service>.onrender.com` |
| **Render** | Node.js Socket.IO Server (`npm run start:server`) | `DATABASE_URL=<neon-pooled-url>`, `ALLOWED_ORIGINS=https://<your-vercel-app>.vercel.app` |
| **Neon** | Managed PostgreSQL | Auto-creates `black_ledger_rooms` table on startup |

---

## License

MIT — Built by [R-3-V-0-L-U-7-1-0-N](https://github.com/R-3-V-0-L-U-7-1-0-N).
