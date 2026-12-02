<div align="center">

# ♠️ BLACK LEDGER

**A deep black-market economy, logistics, and cartel strategy game — playable Solo or Online Multiplayer.**

[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Socket.IO](https://img.shields.io/badge/Socket.IO-Multiplayer-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://socket.io/)
[![PostgreSQL](https://img.shields.io/badge/Neon-PostgreSQL-00E599?style=for-the-badge&logo=postgresql&logoColor=black)](https://neon.tech/)
[![Vitest](https://img.shields.io/badge/Tested_with-Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)

[**Play Live on Vercel**](https://black-ledger-zeta.vercel.app) • [**Game Systems**](#-core-game-systems) • [**Architecture**](#-architecture) • [**Local Setup**](#-local-development)

</div>

---

## Overview

**Black Ledger** puts you in command of an underground syndicate spanning **24 global cities** (across 6 strategic tiers) and **20 dynamic commodities**. Start with street-level capital and compounding debt, then scale into a multi-city empire through legal laundering fronts, banking and offshore shields, 3-physics production facilities, a hierarchical paramilitary wing, and monthly **Godfather Council elections** — either solo against 7 AI Market Makers or in real-time synchronized **Online Multiplayer rooms**.

Features a **bilingual Arabic (RTL) / English (LTR)** interface with a dedicated **Phone-First App Shell** alongside a full desktop command dashboard.

---

## Core Game Systems

### 1. Living Economy & Cartel Manipulation
* **20 Commodities & 24 Cities:** Local districts, global source regions, port/airport hubs, luxury markets, shadow finance havens (Zurich & Cayman), and underworld arms bazaars (Marseille & Ciudad Juarez) with live city traits and global map events.
* **Saturation & Drought Thirst:** Dumping goods crashes local prices; hoarding stock off-market inside city **Stash Houses** builds **Drought Thirst** (up to **2.6×** price surges) while attracting rival smugglers via the **Arbitrage Magnet**.
* **Controlled Drip & Wholesale Board:** Drip-sell stashed goods daily under 3 Cartel Policies (`Undercut`, `Balanced`, `Squeeze`), or trade bulk high-purity lots P2P and with AI Market Makers on the **Wholesale Consignment Board**.

### 2. Three-Physics Production Empire
* **6 Facility Blueprints & 4 Tiers:** Establish agricultural grows (seasonal yield & freshness decay), chemical labs (requiring **Precursor Drums** bought at port hubs), and pharmaceutical diversion clinics (scaling with your Legal Front).
* **Purity Economics:** Higher-tier facilities output up to **1.38× Purity** product that commands premium resale prices. Manage operational methods, supply contracts, mothballing, site heat, and Enforcer garrisons.

### 3. Hierarchical Gang, Armory & Tactical Combat
* **Two 4-Rank Wings:** Recruit across **4 Paramilitary Ranks** (`Soldiers → Sicarios → Militia → SpecOps`) and **4 Distribution Ranks** (`Mules → Couriers → Lieutenants → Capos`), amplified by 4-tier Division Doctrines.
* **Armory, Ammo Depot & 7-Class Arsenal:** Expand weapon slots and munitions depots independently. Weapons range from `9mm Pistols` to `RPG-7 Launchers`, auto-assigning top-down to your highest combat ranks first, with live ammo burn and weapon condition wear.
* **Raids & Legal Trials:** Face Police and FBI raids with 4 tactical choices (`Escape`, `Firefight`, `Proportional Fall Guy`, `Emergency Bribe`), escalating into **Police Custody** or **FBI Federal Trials** where Corrupt Lawyers and `$10K+` Offshore safety nets decide survival.

### 4. Banking, Laundering & Risk Controls
* **Dirty vs. Clean Economy:** Launder cash through 6 Legal Front tiers while managing daily audit suspicion.
* **Investments & Debt:** Deposit into Checking, lock **Term CDs (30/90/180/365d)**, collect monthly coupons from Government/Corporate **Bonds**, shield wealth in an **FBI-proof Offshore Account**, and repay debt with custom amounts or quick percentages (`25% / 50% / 75% / 100%`).
* **Anti-Softlock Fail-Safes:** Automatic Bankruptcy detection in `Legendary` mode (with pre-payment warnings and verification of all 7 recoverable asset classes) plus voluntary **Surrender** confirmation.

### 5. Godfather Council, Multiplayer & Sandbox Lab
* **Monthly Council Elections:** Compete every 30 days against **7 AI Syndicates** (and human rivals online) with a 10-second live voting window and AFK-safe Auto-Vote modes (`Manual`, `Auto: Self`, `Auto: Random`). Issue Godfather Decrees (`Market Tax`, `Bribe Precinct`, `Martial Law`, `FBI Tip-Off`).
* **Hardened Online Multiplayer:** Server-authoritative Socket.IO backend backed by **Neon PostgreSQL** room persistence (verified SSL + pool error recovery), SHA-256 hashed rotating per-player `authToken` (`timingSafeEqual`), fail-closed CORS, per-IP sliding-window rate limiting, Render wake-up status, and live room chat.
* **Sandbox Simulation Lab:** Built-in testing console (Solo, `Open Lab`, or `Host GM` online) with stat sliders, teleportation, crisis director, live Math X-Ray, presets, and JSON state snapshots.
* **Interactive 15-Chapter Codex:** Full searchable in-game encyclopedia with live engine tables, Counter-Surveillance & Operating Budget guides, and an integrated **FAQs** chapter.

---

## Architecture

```text
black-ledger/
├── server/
│   ├── index.ts          # Server-authoritative Express + Socket.IO multiplayer engine
│   └── store.ts          # Debounced Neon PostgreSQL room persistence + local file fallback
├── src/
│   ├── engine/           # Deterministic simulation core (PRNG, market, economy, assets, bank, combat, council, sandbox)
│   │   └── __tests__/    # Comprehensive Vitest automated engine test suite
│   ├── data/             # Static game tables (cities, commodities, assets, upgrades, difficulties, codex)
│   ├── hooks/            # useMultiplayer.ts (Socket lifecycle, authToken storage, reconnects)
│   ├── components/       # Responsive Desktop + Phone-First App Shell UI & Modals
│   └── utils/            # Save Manager (.blsave), Currency Formatters & Web Audio SFX
└── index.html
```

---

## Local Development

### Prerequisites
* **Node.js 20+** (tested on Node 24)
* Optional: A **Neon PostgreSQL** connection string (`DATABASE_URL`) for database persistence (automatically falls back to `server/.rooms-store.json` locally when unset).

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Client & Multiplayer Server
```bash
# Terminal 1 — Frontend (Vite)
npm run dev

# Terminal 2 — Multiplayer Backend (Socket.IO on :3001)
npm run server
```

### 3. Run Tests & Production Build
```bash
npm test                               # Run full Vitest regression test suite
npm run build                          # Strict tsc -b (client + server) + Vite bundle
```

---

## Deployment (Vercel + Render + Neon)

| Service | Role | Required Environment Variables |
| :--- | :--- | :--- |
| **Vercel** | Frontend SPA | `VITE_SERVER_URL=https://<your-render-service>.onrender.com` |
| **Render** | Node.js Socket.IO Server (`npm run start:server`) | `DATABASE_URL=<neon-pooled-url>`, `ALLOWED_ORIGINS=https://<your-vercel-app>.vercel.app` |
| **Neon** | Managed PostgreSQL | Auto-creates `black_ledger_rooms` table on startup |

---

## License

MIT — Built by [R-3-V-0-L-U-7-1-0-N](https://github.com/R-3-V-0-L-U-7-1-0-N).
