import { describe, expect, it } from 'vitest';
import {
  HEAT_OPS_CONFIG,
  activateGoDark,
  breakCoverEarly,
  burnFederalDossier,
  executePreemptiveScapegoat,
  getEffectiveGoDarkDailyCool,
  getHeatOpsStatus,
  getPlayerHeatFloor,
  normalizeHeatOpsState,
} from '../heatOps';
import {
  clampGarrisonAllocations,
  computeActiveLocalFirepower,
  computeLocalCombatUnits,
  computeSyndicateThreatPower,
  getWeaponConditionMultiplier,
} from '../localForce';
import { createInitialState } from '../turnProcessor';
import { GameState, LawAgencyId } from '../types';
import {
  buyLawPerk,
  executeBlackmailOfficial,
  executeDirectThreat,
  gatherAgencyIntel,
  getBlackmailPreview,
  getDirectThreatPreview,
  normalizeWantedState,
  processDailyWantedTick,
} from '../wanted';

describe('Phase 1B Part 1 — localForce, heatOps & wanted L3/L4 Hardening Seal', () => {
  it('1. localForce.ts provides deterministic, cycle-free firepower, condition curves & garrison clamping', () => {
    expect(getWeaponConditionMultiplier(100)).toBe(1.0);
    expect(getWeaponConditionMultiplier(75)).toBe(1.0);
    expect(getWeaponConditionMultiplier(40)).toBeCloseTo(0.65, 5);
    expect(getWeaponConditionMultiplier(20)).toBe(0.42);
    expect(getWeaponConditionMultiplier(Number.NaN)).toBe(0.42);

    const base = createInitialState('90d', 11001, 'medium');
    const armed: GameState = {
      ...base,
      gang: {
        ...base.gang,
        enforcers: 3,
        combatUnits: { soldiers: 2, sicarios: 1, militia: 0, specops: 0 },
      },
      assets: [
        {
          id: 'remote-site',
          typeId: 'cannabis_estate',
          cityId: 'medellin',
          commodityId: 'weed',
          tier: 1,
          method: 'standard',
          methodCooldownUntil: 1,
          inputContract: 'standard',
          cycleProgress: 0,
          retoolDaysLeft: 0,
          storedQty: 0,
          storedAvgCost: 10,
          storedPurity: 1,
          assetHeat: 0,
          garrison: 2,
          mothballed: false,
          sealedDaysLeft: 0,
          investedCapEx: 32_000,
          ownerId: 'player',
        },
      ],
    };

    const roster = computeLocalCombatUnits(armed);
    expect(roster.remoteGarrison).toBe(2);
    expect(roster.localFighters).toBe(1);
    expect(roster.localCombat.sicarios).toBe(1);
    expect(roster.localCombat.soldiers).toBe(0);
    expect(computeActiveLocalFirepower(armed)).toBeGreaterThan(0);
    expect(computeSyndicateThreatPower(armed)).toBeGreaterThan(0);

    // Garrison clamp never exceeds maxEnforcers
    const clamped = clampGarrisonAllocations(armed.assets, 1);
    expect(clamped[0].garrison).toBe(1);
  });

  it('2. heatOps.ts prevents out-of-bounds frontLevel crashes, sanitizes NaN Heat & reports honest hot-cargo Go Dark cooling', () => {
    const base = createInitialState('90d', 11002, 'medium');

    // Out-of-bounds frontLevel & NaN heat MUST NOT throw TypeError or produce NaN!
    const corrupt: GameState = {
      ...base,
      frontLevel: 99,
      heat: Number.NaN,
      dirtyCash: Number.NaN,
      cleanCash: Number.NaN,
    };
    const st = getHeatOpsStatus(corrupt);
    expect(Number.isFinite(st.dailyCoolRate)).toBe(true);
    expect(Number.isFinite(st.dossierCost)).toBe(true);
    expect(Number.isFinite(st.tonightRaidChancePct)).toBe(true);
    expect(getPlayerHeatFloor(corrupt)).toBeGreaterThanOrEqual(0);
    expect(normalizeHeatOpsState({ layingLowDaysLeft: -4 } as never).layingLowDaysLeft).toBe(0);

    // Hot cargo (>80w) halves Go Dark daily cooling to 5%/day AND log/ledger must show -5%/day (NOT hardcoded -10%!)
    const hotGoDark: GameState = {
      ...base,
      heat: 60,
      cargoLevel: 2,
      gang: { ...base.gang, hasSafeHouse: true },
      inventory: { weed: { qty: 60, avgCost: 45 } }, // 60 * 1.5w = 90w > 80w
    };
    expect(getEffectiveGoDarkDailyCool(hotGoDark)).toBe(HEAT_OPS_CONFIG.goDarkDailyCool * 0.5);
    const hidden = activateGoDark(hotGoDark);
    expect(hidden.pagerLog[0].textEn).toContain('-5%/day');
    expect(hidden.pagerLog[0].textEn).not.toContain('-10%/day');

    // Same-day breakCoverEarly restores exact drop cleanly without NaN
    const reverted = breakCoverEarly(hidden);
    expect(reverted.heat).toBe(60);

    // Burn dossier & scapegoat no-op safely when ineligible
    expect(burnFederalDossier(corrupt)).toBe(corrupt);
    expect(executePreemptiveScapegoat(corrupt)).toBe(corrupt);
  });

  it('3. wanted.ts seals NaN spendAnyCash free-purchase bypass, negative Kompromat IDs & forged agency crashes', () => {
    const base = createInitialState('90d', 11003, 'medium');

    // P1 Security Fix: NaN dirtyCash MUST NOT let buyLawPerk or gatherAgencyIntel succeed for free!
    const nanCash: GameState = {
      ...base,
      dirtyCash: Number.NaN,
      cleanCash: 0,
      bank: { ...base.bank, checking: 0 },
    };
    expect(buyLawPerk(nanCash, 'wiretap')).toBe(nanCash);
    expect(gatherAgencyIntel(nanCash, 'local_pd')).toBe(nanCash);

    // Forged/invalid agency MUST NOT throw TypeError in getDirectThreatPreview or executeDirectThreat
    const forgedAgency = 'unknown_agency' as LawAgencyId;
    const forgedPrev = getDirectThreatPreview(base, forgedAgency);
    expect(forgedPrev.eligible).toBe(false);
    expect(executeDirectThreat(base, forgedAgency)).toBe(base);

    // Kompromat IDs must NEVER contain a negative suffix across 20 deterministic seeds!
    for (let seed = 1; seed <= 20; seed++) {
      const s = createInitialState('90d', seed * 997, 'medium');
      const rich = { ...s, dirtyCash: 100_000 };
      const after = gatherAgencyIntel(rich, 'fbi');
      const id = after.wanted!.leverageFiles[0].id;
      expect(id).toMatch(/^komp_fbi_\d+_\d+$/);
      expect(id).not.toContain('-');
    }

    // Blackmail & daily wanted tick guard NaN pacingMult & NaN heat
    const ticked = processDailyWantedTick(
      { ...base, heat: Number.NaN, wanted: { ...normalizeWantedState(base.wanted), points: 200, calmStreakDays: 10 } },
      { layingLow: false, pacingMult: Number.NaN }
    );
    expect(Number.isFinite(ticked.wanted!.points)).toBe(true);

    const preview = getBlackmailPreview(base, {
      id: 'komp_fbi_1_123',
      agency: 'fbi',
      tier: 3,
      acquiredDay: 1,
      labelAr: 'ملف',
      labelEn: 'File',
    });
    expect(preview.successChancePct).toBeGreaterThanOrEqual(25);
    expect(preview.successChancePct).toBeLessThanOrEqual(95);
    expect(executeBlackmailOfficial(base, 'missing-id', 'expunge')).toBe(base);
  });
});
