/**
 * Black Ledger — Static Balance, Zero-Arbitrage & Content Integrity Auditor
 *
 * Exhaustively verifies mathematical contracts across:
 *   1. Zero-Arbitrage Matrices (24 Cities x 7 Weapons x 6 Ammo Depots x Cargo Levels + Precursors)
 *   2. Production Asset ROI & Unit Cost Economics (6 Blueprints x 4 Tiers)
 *   3. 3-Pillar Curves (Wanted Escalation, 5x5 Underworld Symmetry, 10 Reputation Ranks, 24 Cities)
 *   4. Interactive Academy DOM `data-tour` Coverage (32 Steps) & 16-Chapter Codex Parity
 *
 * Usage:
 *   npx tsx scripts/balance-and-integrity-audit.ts
 */

import fs from 'fs';
import path from 'path';
import { ASSET_BLUEPRINTS, ASSET_TIERS } from '../src/data/assets';
import { CITIES, CITY_MAP } from '../src/data/cities';
import { DIFFICULTY_CONFIGS } from '../src/data/difficulty';
import { CODEX_PAGES } from '../src/data/codex';
import { COMMODITIES, COMMODITY_MAP, getCommodityCityPriceMult } from '../src/data/commodities';
import { REPUTATION_RANKS } from '../src/data/reputation';
import {
  AMMO_DEPOT_UPGRADES,
  CARGO_UPGRADES,
  WEAPON_CATALOG,
  getAmmoSellValue,
} from '../src/data/upgrades';
import {
  getAssetBatchOutput,
  getAssetDailyOpEx,
  getAssetUnitCostEstimate,
} from '../src/engine/assets';
import { MODE_CONFIGS } from '../src/data/modes';
import { DON_MEMBERSHIP_REQUIREMENTS, RESERVE_SYNDICATES } from '../src/data/syndicates';
import { getRequiredMajorityVotes } from '../src/engine/syndicates';
import { MONOPOLY_CONFIG } from '../src/engine/monopoly';
import { WARFARE_CONFIG } from '../src/engine/warfare';
import { COUNCIL_V2_CONFIG } from '../src/engine/councilDecrees';
import { BULK_HUB_SPECS } from '../src/engine/bulkMarket';
import { PRECURSOR_HUB_PRICES } from '../src/engine/economy';
import { ProductionAsset } from '../src/engine/types';
import {
  UNDERWORLD_LADDER_HONOR,
  UNDERWORLD_LADDER_INFAMY,
} from '../src/engine/underworld';
import { WANTED_STAR_THRESHOLDS } from '../src/engine/wanted';
import {
  getEffectiveAmmoRestockCost,
  getEffectiveWeaponBuyCost,
  getEffectiveWeaponSellValue,
} from '../src/engine/worldEvents';
import { TOTAL_TUTORIAL_STEPS, TUTORIAL_CHAPTERS } from '../src/tutorial/curriculum';

const failures: string[] = [];
const warnings: string[] = [];

function assertCheck(cond: boolean, message: string): void {
  if (!cond) failures.push(message);
}

function collectTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTsxFiles(full));
    else if (entry.name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

function runZeroArbitrageAudit() {
  let checks = 0;

  // 1. Weapons buy vs 100%-condition resale across ALL 24 cities x ALL cargo levels
  for (const city of CITIES) {
    for (let cargoLv = 0; cargoLv < CARGO_UPGRADES.length; cargoLv++) {
      for (const w of WEAPON_CATALOG) {
        checks += 1;
        const buy = getEffectiveWeaponBuyCost(w.id, city.id, cargoLv);
        const sell = getEffectiveWeaponSellValue(w.id, 100, city.id, cargoLv);
        assertCheck(
          sell < buy,
          `WEAPON_ARBITRAGE: ${city.id} cargoLv=${cargoLv} ${w.id} sell($${sell}) >= buy($${buy})`
        );
      }
    }
  }

  // 2. Ammo restock vs resale across ALL 24 cities x ALL cargo levels x ALL 6 depot levels
  for (const city of CITIES) {
    for (let cargoLv = 0; cargoLv < CARGO_UPGRADES.length; cargoLv++) {
      for (let depotLv = 0; depotLv < AMMO_DEPOT_UPGRADES.length; depotLv++) {
        for (const w of WEAPON_CATALOG) {
          checks += 1;
          const buyPack = getEffectiveAmmoRestockCost(w.id, depotLv, city.id, cargoLv);
          const sellPack = getAmmoSellValue(w.id, w.ammoPackSize);
          assertCheck(
            sellPack < buyPack,
            `AMMO_ARBITRAGE: ${city.id} cargoLv=${cargoLv} depotLv=${depotLv} ${w.id} sell($${sellPack}) >= buy($${buyPack})`
          );
        }
      }
    }
  }

  // 3. Precursors cross-city zero arbitrage (INCLUDING active precursor_quota 0.75x decree!)
  const precPrices = Object.values(PRECURSOR_HUB_PRICES);
  const minPrecBuy = Math.min(...precPrices);
  const minDiscountedPrecBuy = Math.round(minPrecBuy * COUNCIL_V2_CONFIG.precursorBuyMult);
  const maxPrecSell = Math.min(210, Math.round(Math.max(...precPrices) * 0.55));
  checks += 1;
  assertCheck(
    maxPrecSell < minDiscountedPrecBuy,
    `PRECURSOR_ARBITRAGE: maxSell($${maxPrecSell}) >= minQuotaBuy($${minDiscountedPrecBuy})`
  );

  console.log(`[1/4] Zero-Arbitrage Audit: ${checks.toLocaleString()} combinations verified.`);
}

function runAssetEconomicsAudit() {
  console.log('\n[2/4] Production Assets Unit Economics & Payback Matrix (Ideal City, Standard):');
  console.log(
    '  Blueprint                 | Tier | UnitCost | BasePrice | Margin | OpEx/d  | CapEx      | Payback'
  );
  console.log(
    '  --------------------------+------+----------+-----------+--------+---------+------------+--------'
  );

  for (const bp of ASSET_BLUEPRINTS) {
    const defCom = COMMODITY_MAP[bp.defaultCommodityId];
    assertCheck(Boolean(defCom), `ASSET_BLUEPRINT invalid defaultCommodityId: ${bp.id}`);
    assertCheck(
      bp.idealCities.every((cid) => Boolean(CITY_MAP[cid])),
      `ASSET_BLUEPRINT invalid idealCity: ${bp.id}`
    );

    let cumCapEx = bp.baseCapEx;
    for (const t of ASSET_TIERS) {
      if (t.tier > 1) cumCapEx += Math.round(bp.baseCapEx * t.upgradeCapExMult);
      const mockAsset: ProductionAsset = {
        id: `audit-${bp.id}-t${t.tier}`,
        typeId: bp.id,
        cityId: bp.idealCities[0],
        commodityId: bp.defaultCommodityId,
        tier: t.tier,
        method: 'standard',
        methodCooldownUntil: 1,
        inputContract: 'standard',
        cycleProgress: 0,
        retoolDaysLeft: 0,
        storedQty: 0,
        storedAvgCost: 0,
        storedPurity: t.purity,
        assetHeat: 5,
        garrison: 0,
        mothballed: false,
        sealedDaysLeft: 0,
        investedCapEx: cumCapEx,
      };
      const unitCost = getAssetUnitCostEstimate(mockAsset);
      const batchOut = getAssetBatchOutput(mockAsset);
      const opEx = getAssetDailyOpEx(mockAsset);
      const sellRef = Math.round(defCom.basePrice * t.purity);
      const marginPct = Math.round(((sellRef - unitCost) / Math.max(1, sellRef)) * 100);
      const dailyProfit = ((sellRef - unitCost) * batchOut) / bp.cycleDays;
      const paybackDays = dailyProfit > 0 ? Math.round(cumCapEx / dailyProfit) : 9999;

      assertCheck(
        marginPct > 20,
        `ASSET_POOR_MARGIN: ${bp.id} T${t.tier} unitCost=$${unitCost} vs sellRef=$${sellRef} (${marginPct}%)`
      );
      if (paybackDays > 120) {
        warnings.push(`Slow asset payback: ${bp.id} T${t.tier} ~${paybackDays}d`);
      }

      if (t.tier === 1 || t.tier === 4) {
        console.log(
          `  ${bp.nameEn.padEnd(25)} | T${t.tier}   | $${String(unitCost).padStart(7)} | $${String(sellRef).padStart(8)} | ${String(marginPct).padStart(5)}% | $${String(opEx).padStart(6)} | $${cumCapEx.toLocaleString().padStart(9)} | ${String(paybackDays).padStart(4)}d`
        );
      }
    }

    // Verify EVERY allowed switched commodity on this blueprint has healthy positive margin (>= 30%)
    for (const altCid of bp.allowedCommodities) {
      const altCom = COMMODITY_MAP[altCid];
      assertCheck(Boolean(altCom), `ASSET_BLUEPRINT invalid allowedCommodity ${bp.id}.${altCid}`);
      const altAsset: ProductionAsset = {
        id: `audit-${bp.id}-${altCid}`,
        typeId: bp.id,
        cityId: bp.idealCities[0],
        commodityId: altCid,
        tier: 1,
        method: 'standard',
        methodCooldownUntil: 1,
        inputContract: 'standard',
        cycleProgress: 0,
        retoolDaysLeft: 0,
        storedQty: 0,
        storedAvgCost: 0,
        storedPurity: 1.0,
        assetHeat: 5,
        garrison: 0,
        mothballed: false,
        sealedDaysLeft: 0,
        investedCapEx: bp.baseCapEx,
      };
      const altUnit = getAssetUnitCostEstimate(altAsset);
      const altMargin = Math.round(((altCom.basePrice - altUnit) / Math.max(1, altCom.basePrice)) * 100);
      assertCheck(
        altMargin >= 30,
        `ASSET_SWITCH_TRAP: ${bp.id} -> ${altCid} has poor/negative margin ${altMargin}% (unit=$${altUnit} vs base=$${altCom.basePrice})`
      );
    }
  }
}

function runThreePillarAndWorldAudit() {
  // 1. Wanted strictly non-linear escalating curve
  for (let i = 1; i < WANTED_STAR_THRESHOLDS.length - 1; i++) {
    const prevGap = WANTED_STAR_THRESHOLDS[i] - WANTED_STAR_THRESHOLDS[i - 1];
    const nextGap = WANTED_STAR_THRESHOLDS[i + 1] - WANTED_STAR_THRESHOLDS[i];
    assertCheck(nextGap > prevGap, `WANTED_NON_ESCALATING at star ${i + 1}`);
  }

  // 2. Symmetric 5x5 Underworld Standing
  assertCheck(UNDERWORLD_LADDER_INFAMY.length === 5, 'UNDERWORLD infamy ladder != 5');
  assertCheck(UNDERWORLD_LADDER_HONOR.length === 5, 'UNDERWORLD honor ladder != 5');
  for (let i = 0; i < 5; i++) {
    assertCheck(
      UNDERWORLD_LADDER_INFAMY[i].threshold === UNDERWORLD_LADDER_HONOR[i].threshold,
      `UNDERWORLD asymmetric threshold at tier ${i + 1}`
    );
  }

  // 3. 10 Reputation Ranks monotonic
  assertCheck(REPUTATION_RANKS.length === 10, 'REPUTATION_RANKS length != 10');
  for (let i = 1; i < REPUTATION_RANKS.length; i++) {
    assertCheck(
      REPUTATION_RANKS[i].minRp > REPUTATION_RANKS[i - 1].minRp,
      `REPUTATION non-monotonic minRp at rank ${i + 1}`
    );
  }

  // 4. 24 Cities + 20 Commodities referential integrity
  assertCheck(CITIES.length === 24, `CITIES length=${CITIES.length} != 24`);
  assertCheck(COMMODITIES.length === 20, `COMMODITIES length=${COMMODITIES.length} != 20`);
  const tierCounts: Record<string, number> = {};
  for (const c of CITIES) {
    tierCounts[c.type] = (tierCounts[c.type] || 0) + 1;
    for (const cid of Object.keys(c.specialties)) {
      assertCheck(Boolean(COMMODITY_MAP[cid]), `City ${c.id} has unknown specialty ${cid}`);
    }
  }
  for (const [tier, cnt] of Object.entries(tierCounts)) {
    assertCheck(cnt >= 2, `City tier ${tier} has orphan count ${cnt}`);
  }

  // 5. Geographic Diversity Contract: ZERO single-city monopoly & every Luxury specialty > basePriceMult
  for (const c of CITIES) {
    if (c.type === 'luxury') {
      for (const [cid, sm] of Object.entries(c.specialties)) {
        assertCheck(
          sm > c.basePriceMult,
          `LUXURY_BROKEN_SPECIALTY: ${c.id}.${cid} (${sm}) <= basePriceMult (${c.basePriceMult})`
        );
      }
    }
  }
  const worldBestCounts: Record<string, number> = {};
  for (const com of COMMODITIES) {
    let bestCity = CITIES[0];
    let bestMult = -1;
    for (const c of CITIES) {
      const m = getCommodityCityPriceMult(c, com.id);
      if (m > bestMult) {
        bestMult = m;
        bestCity = c;
      }
    }
    worldBestCounts[bestCity.id] = (worldBestCounts[bestCity.id] || 0) + 1;
  }
  const distinctWinners = Object.keys(worldBestCounts).length;
  assertCheck(
    distinctWinners >= 6,
    `GEOGRAPHIC_MONOPOLY: Only ${distinctWinners} cities hold #1 sell spots (${JSON.stringify(worldBestCounts)})`
  );
  for (const [cid, cnt] of Object.entries(worldBestCounts)) {
    assertCheck(
      cnt <= 5,
      `GEOGRAPHIC_MONOPOLY: ${cid} dominates ${cnt}/20 commodities as #1 sell hub`
    );
  }

  // 6. Bulk Market 20/20 Commodity Coverage & Mode Config Integrity
  const bulkCovered = new Set<string>();
  for (const hub of BULK_HUB_SPECS) {
    assertCheck(Boolean(CITY_MAP[hub.cityId]), `BULK_HUB invalid city ${hub.cityId}`);
    for (const cid of hub.commodities) {
      assertCheck(Boolean(COMMODITY_MAP[cid]), `BULK_HUB invalid commodity ${cid}`);
      bulkCovered.add(cid);
    }
  }
  for (const com of COMMODITIES) {
    assertCheck(bulkCovered.has(com.id), `BULK_MARKET_MISSING_COMMODITY: ${com.id} not in any Bulk Hub`);
  }
  assertCheck(Boolean(MODE_CONFIGS.tycoon && MODE_CONFIGS.domination), 'MODE_CONFIGS missing modes');

  // 7. Reserve Syndicates Referential Integrity & Strict Majority Commission Math
  assertCheck(RESERVE_SYNDICATES.length >= 6, 'RESERVE_SYNDICATES count < 6');
  for (const rs of RESERVE_SYNDICATES) {
    assertCheck(Boolean(CITY_MAP[rs.homeCityId]), `RESERVE_SYNDICATE invalid homeCityId: ${rs.id}`);
    assertCheck(
      rs.specialtyCommodities.every((c) => Boolean(COMMODITY_MAP[c])),
      `RESERVE_SYNDICATE invalid specialty commodity: ${rs.id}`
    );
  }
  assertCheck(getRequiredMajorityVotes(5) === 3, 'Majority(5) must be 3');
  assertCheck(getRequiredMajorityVotes(6) === 4, 'Majority(6) must be 4');
  assertCheck(getRequiredMajorityVotes(7) === 4, 'Majority(7) must be 4');
  assertCheck(getRequiredMajorityVotes(8) === 5, 'Majority(8) must be 5');
  assertCheck(DON_MEMBERSHIP_REQUIREMENTS.gracePeriodDays >= 10, 'Grace period too short');

  // 8. Black Ledger 2.0 System Contracts (Modes, Monopoly, Cartel Warfare, Council 2.0)
  assertCheck(MODE_CONFIGS.tycoon.playableNow && MODE_CONFIGS.domination.playableNow, 'Both flagship modes must be playableNow');
  assertCheck(
    MONOPOLY_CONFIG.dominantThreshold === 50 && MONOPOLY_CONFIG.monopolyThreshold === 75,
    'Monopoly thresholds drifted'
  );
  assertCheck(
    MONOPOLY_CONFIG.artisanalBaselineFloor >= 0.2 && MONOPOLY_CONFIG.artisanalBaselineFloor <= 0.35,
    'Artisanal supply baseline out of bounds'
  );
  assertCheck(
    WARFARE_CONFIG.graceBreakInfamyPenalty <= -300 && WARFARE_CONFIG.justifiedRetaliationHonor > 0,
    'Warfare Casus Belli / Grace penalties invalid'
  );
  assertCheck(
    COUNCIL_V2_CONFIG.maxActiveDecrees === 2 && COUNCIL_V2_CONFIG.coupLegitimacyThreshold <= 25,
    'Council 2.0 limits drifted'
  );

  // 9. Difficulty 2.0 Strict Monotonicity Contract (Easy -> Medium -> Hard -> Legendary)
  const dE = DIFFICULTY_CONFIGS.easy;
  const dM = DIFFICULTY_CONFIGS.medium;
  const dH = DIFFICULTY_CONFIGS.hard;
  const dL = DIFFICULTY_CONFIGS.legendary;
  assertCheck(
    dE.demandMult > dM.demandMult && dM.demandMult > dH.demandMult && dH.demandMult > dL.demandMult,
    'Difficulty 2.0 demandMult must decrease monotonically Easy -> Legendary'
  );
  assertCheck(
    dE.raidHeatThreshold > dM.raidHeatThreshold &&
      dM.raidHeatThreshold > dH.raidHeatThreshold &&
      dH.raidHeatThreshold > dL.raidHeatThreshold,
    'Difficulty 2.0 raidHeatThreshold must tighten monotonically Easy -> Legendary'
  );
  assertCheck(
    dE.auditThreshold > dM.auditThreshold &&
      dM.auditThreshold > dH.auditThreshold &&
      dH.auditThreshold > dL.auditThreshold,
    'Difficulty 2.0 auditThreshold must tighten monotonically Easy -> Legendary'
  );
  assertCheck(
    dE.heatCoolMult > dM.heatCoolMult && dM.heatCoolMult > dH.heatCoolMult && dH.heatCoolMult > dL.heatCoolMult,
    'Difficulty 2.0 heatCoolMult must tighten monotonically Easy -> Legendary'
  );
  assertCheck(
    dE.bribeCostMult < dM.bribeCostMult && dM.bribeCostMult < dH.bribeCostMult && dH.bribeCostMult < dL.bribeCostMult,
    'Difficulty 2.0 bribeCostMult must escalate monotonically Easy -> Legendary'
  );
  assertCheck(
    dE.warAggressionMult < dM.warAggressionMult &&
      dM.warAggressionMult < dH.warAggressionMult &&
      dH.warAggressionMult < dL.warAggressionMult,
    'Difficulty 2.0 warAggressionMult must escalate monotonically Easy -> Legendary'
  );
  assertCheck(
    dE.upkeepMult < dM.upkeepMult && dM.upkeepMult < dH.upkeepMult && dH.upkeepMult < dL.upkeepMult,
    'Difficulty 2.0 upkeepMult must escalate monotonically Easy -> Legendary'
  );

  console.log(
    `\n[3/4] 3-Pillar, Reputation, Bulk 20/20, Difficulty 2.0 & World Atlas Diversity (${distinctWinners} #1 Sell Hubs): VERIFIED.`
  );
}

function runCodexAndAcademyDomAudit() {
  // 1. Scan all TSX files for static & dynamic data-tour targets
  const srcDir = path.resolve(process.cwd(), 'src');
  const tsxFiles = collectTsxFiles(srcDir);
  const staticTargets = new Set<string>();
  const dynamicPrefixes: string[] = [];

  for (const file of tsxFiles) {
    const txt = fs.readFileSync(file, 'utf8');
    for (const m of txt.matchAll(/data-tour="([^"]+)"/g)) {
      staticTargets.add(m[1]);
    }
    for (const m of txt.matchAll(/data-tour=\{`([^`$]+)\$\{/g)) {
      dynamicPrefixes.push(m[1]);
    }
  }

  let verifiedTargets = 0;
  for (const ch of TUTORIAL_CHAPTERS) {
    for (const step of ch.steps) {
      const ok =
        staticTargets.has(step.target) ||
        dynamicPrefixes.some((p) => step.target.startsWith(p));
      assertCheck(
        ok,
        `BROKEN_TOUR_TARGET: ${ch.id}/${step.id} -> data-tour="${step.target}" not found in JSX`
      );
      verifiedTargets += 1;
    }
  }
  assertCheck(verifiedTargets === TOTAL_TUTORIAL_STEPS, 'Step count mismatch');

  // 2. Codex 16-Chapter bilingual completeness & stale-number regression scan
  assertCheck(CODEX_PAGES.length === 16, `CODEX_PAGES length=${CODEX_PAGES.length} != 16`);
  const forbiddenLegacyPatterns = [
    /32% Heat Floor/i,
    /أرضية حرارة 32%/,
    /\$10,000\/day.*Armory|Armory.*\$10,000\/day/i,
    /keys 1–6|مفاتيح الأرقام 1–6/,
  ];
  for (const page of CODEX_PAGES) {
    assertCheck(page.titleAr.length > 3 && page.titleEn.length > 3, `Empty Codex title: ${page.id}`);
    const fullText = JSON.stringify(page);
    for (const pat of forbiddenLegacyPatterns) {
      assertCheck(!pat.test(fullText), `STALE_CODEX_TEXT in ${page.id}: matched ${pat}`);
    }
  }

  console.log(
    `[4/4] Academy DOM Targets (${verifiedTargets}/${TOTAL_TUTORIAL_STEPS}) & 16-Chapter Codex Parity: VERIFIED.`
  );
}

function main() {
  console.log('======================================================================');
  console.log('  BLACK LEDGER — BALANCE, ZERO-ARBITRAGE & INTEGRITY AUDITOR');
  console.log('======================================================================\n');

  runZeroArbitrageAudit();
  runAssetEconomicsAudit();
  runThreePillarAndWorldAudit();
  runCodexAndAcademyDomAudit();

  if (warnings.length > 0) {
    console.log(`\n[WARNINGS (${warnings.length})]`);
    for (const w of warnings) console.log(`  - ${w}`);
  }

  if (failures.length > 0) {
    console.error(`\n[FAILED — ${failures.length} contract violation(s)]`);
    for (const f of failures) console.error(`  x ${f}`);
    process.exit(1);
  }

  console.log('\n  [CLEAN] ALL economic, zero-arbitrage, 3-pillar, DOM & Codex contracts PASSED!');
}

main();
