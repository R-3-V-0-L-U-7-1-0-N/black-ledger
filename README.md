<div align="center">

# ♠️ BLACK LEDGER (`v3.1.0`)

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

* **Two Flagship Game Modes (`MODE_CONFIGS`):** Switch cleanly between **Syndicate Tycoon** (economic & political domination across timed/endless runs) and **Cartel War — Last Don Standing** (kinetic facility raids, rational blood feuds, and total syndicate elimination).
* **Grand Economy 3.0, Asset-Backed Supply & Monopoly:** 20 commodities (all 20 covered in **Cartel Bulk Market**), **Dual-Layer Asset-Backed Physical Supply** (`25%` Artisanal Baseline + `75%` world facilities), per-city **Price Wars (`Undercut 1.75×`)**, **Local Monopolies (`75%+`)**, **Category Lock** (blocking substitution escape), **Source Bottlenecks (`+10%`)**, and explicit **Cargo Masking (`-12%..-20%`)**.
* **Three-Physics Production Empire & Synergies:** 6 facility blueprints with flexible **Duplicate Scaling + Drag** (no rigid hard cap), non-stacking **Industrial Synergies** (`Pharma Diversion` launder/precursor boost & `Cannabis Estate` loyalty/mutiny protection), 4 purity tiers (`1.38×`), automatic **Standby 30% OpEx**, and **Weighted Quality Garrisons**.
* **Actor-Agnostic Syndicate World & Cartel Warfare:** Real `SyndicateActor` Dons with owned sites & firepower, **Rising Street Crews** promoted only via 4 Minimum Don Requirements + **strict majority (`>50%`) Commission voting** (14d Blood Law grace), Patronage & logical betrayal, `Smash & Grab` / `Loot & Burn` (`RPG-7` bonus), `Casus Belli`, rational AI (`Vendetta` / `Asymmetric` / `Concede`), and **3 Elimination Paths**.
* **Godfather Council 2.0 & Operational Alert Center:** 6 expanded strategic decrees (`Market Embargo`, `Cartel Price Floor`, `Precursor Quota`, `Customs Corridor`, `Pax Mafiosa`, `Commission Sanction`), **Council Legitimacy & Emergency Coups**, **Audit Suspicion 2.0**, and a free live **Operational Alert Center** in the Top Bar.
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
│   │   └── __tests__/    # 48 Vitest automated engine, red-team & regression suites
│   ├── data/             # Static game tables (cities, commodities, assets, upgrades, difficulties, 16-chapter codex)
│   ├── hooks/            # useMultiplayer.ts (Socket lifecycle, authToken storage, reconnects)
│   ├── components/       # Unified Luxury Noir UI (7 main tabs, modals, TopBar, Pager & Live Toast)
│   ├── tutorial/         # 5-chapter Interactive Command Academy (40 steps, Beginner → Sovereign 2.0)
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
