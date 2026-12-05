import { describe, expect, it } from 'vitest';
import { buildAsset, computeGarrisonDefenseScore } from '../assets';
import { estimateConvoyEscortFp } from '../bulkMarket';
import { createRaidEncounter, resolveRaidChoice } from '../combat';
import { hoardMarketToStash, openOrUpgradeStashHouse, peakDumpStash } from '../economy';
import { activateGoDark, getHeatOpsStatus, isLayingLow } from '../heatOps';
import { normalizeLedgerState } from '../ledger';
import { computeEmpireAnalytics } from '../ledgerAnalytics';
import { applySandboxAction, computeMathXRay } from '../sandbox';
import {
  createInitialState,
  downgradeCargo,
  downgradeFront,
  getAmmoDepotDowngradeStatus,
  getArmoryDowngradeStatus,
  getCargoDowngradeStatus,
  getFrontDowngradeStatus,
  upgradeCargo,
  upgradeFront,
} from '../turnProcessor';
import { GameState } from '../types';
import { shiftUnderworldRep } from '../underworld';
import {
  executeBlackmailOfficial,
  executeDirectThreat,
  getDirectThreatPreview,
} from '../wanted';
import { estimateCargoPayoutInCity } from '../worldEvents';
import { CITY_MAP } from '../../data/cities';
import { CODEX_PAGES } from '../../data/codex';
import { normalizeGangState } from '../../data/upgrades';
import { TUTORIAL_CHAPTER_MAP } from '../../tutorial/curriculum';

describe('Audit Wave 2 — Strict Engine Hardening, Mathematical Parity & Docs Sync', () => {
  it('Fix #1: Local PD Direct Threat grants Police-only immunity and NEVER blocks Federal FBI raids', () => {
    let s: GameState = {
      ...createInitialState('90d', 20001, 'medium'),
      dirtyCash: 300_000,
      heat: 82,
      gang: normalizeGangState({
        ...createInitialState('90d', 20001, 'medium').gang,
        combatUnits: { soldiers: 4, sicarios: 4, militia: 2, specops: 2 },
        arsenal: {
          pistol_9mm: { qty: 0, ammo: 0, condition: 100 },
          shotgun_tac: { qty: 0, ammo: 0, condition: 100 },
          smg_mp5: { qty: 0, ammo: 0, condition: 100 },
          rifle_ak: { qty: 10, ammo: 100, condition: 100 },
          sniper_50: { qty: 0, ammo: 0, condition: 100 },
          hmg_m2: { qty: 0, ammo: 0, condition: 100 },
          rpg_7: { qty: 0, ammo: 0, condition: 100 },
        },
      }),
    };
    s = shiftUnderworldRep(s, -1350, 'رهبة', 'Infamous');
    let threatened = s;
    for (let seed = 1; seed <= 20; seed++) {
      const attempt = executeDirectThreat({ ...s, prngState: seed * 1337 }, 'local_pd');
      if ((attempt.policeRaidImmunityUntilDay ?? 0) > s.day) {
        threatened = attempt;
        break;
      }
    }
    expect(threatened.policeRaidImmunityUntilDay).toBeGreaterThan(s.day);
    expect(threatened.raidImmunityUntilDay ?? 0).toBe(0);

    // At 65% Heat (Local Police tier): immunity suppresses nightly raid to 0%
    const polCheck = { ...threatened, heat: 65 };
    expect(getHeatOpsStatus(polCheck).tonightRaidChancePct).toBe(0);
    expect(computeMathXRay(polCheck).tonightRaidProbPct).toBe(0);

    // At 82% Heat (FBI tier): local PD threat immunity MUST NOT suppress FBI raid!
    const fbiCheck = { ...threatened, heat: 82 };
    expect(getHeatOpsStatus(fbiCheck).tonightRaidChancePct).toBeGreaterThan(0);
    expect(computeMathXRay(fbiCheck).tonightRaidProbPct).toBe(
      getHeatOpsStatus(fbiCheck).tonightRaidChancePct
    );
  });

  it('Fix #2: Enforces strict 1:1 weapon limit in Convoy Escort & Direct Threat (1 fighter cannot wield all 7 classes)', () => {
    const base = createInitialState('90d', 20002, 'medium');
    const oneWithRpg: GameState = {
      ...base,
      gang: normalizeGangState({
        ...base.gang,
        combatUnits: { soldiers: 1, sicarios: 0, militia: 0, specops: 0 },
        arsenal: {
          pistol_9mm: { qty: 0, ammo: 0, condition: 100 },
          shotgun_tac: { qty: 0, ammo: 0, condition: 100 },
          smg_mp5: { qty: 0, ammo: 0, condition: 100 },
          rifle_ak: { qty: 0, ammo: 0, condition: 100 },
          sniper_50: { qty: 0, ammo: 0, condition: 100 },
          hmg_m2: { qty: 0, ammo: 0, condition: 100 },
          rpg_7: { qty: 1, ammo: 10, condition: 100 },
        },
      }),
    };
    const oneWithAll7: GameState = {
      ...base,
      gang: normalizeGangState({
        ...base.gang,
        combatUnits: { soldiers: 1, sicarios: 0, militia: 0, specops: 0 },
        arsenal: {
          pistol_9mm: { qty: 1, ammo: 10, condition: 100 },
          shotgun_tac: { qty: 1, ammo: 10, condition: 100 },
          smg_mp5: { qty: 1, ammo: 10, condition: 100 },
          rifle_ak: { qty: 1, ammo: 10, condition: 100 },
          sniper_50: { qty: 1, ammo: 10, condition: 100 },
          hmg_m2: { qty: 1, ammo: 10, condition: 100 },
          rpg_7: { qty: 1, ammo: 10, condition: 100 },
        },
      }),
    };
    expect(estimateConvoyEscortFp(oneWithAll7)).toBe(estimateConvoyEscortFp(oneWithRpg));
    expect(getDirectThreatPreview(oneWithAll7, 'local_pd').threatPower).toBe(
      getDirectThreatPreview(oneWithRpg, 'local_pd').threatPower
    );

    const jammedRpg: GameState = {
      ...oneWithRpg,
      gang: normalizeGangState({
        ...oneWithRpg.gang,
        arsenal: {
          ...normalizeGangState(oneWithRpg.gang).arsenal,
          rpg_7: { qty: 1, ammo: 10, condition: 10 },
        },
      }),
    };
    expect(estimateConvoyEscortFp(jammedRpg)).toBe(12);
  });

  it('Fix #3: Garrison weapon math avoids double-penalizing partial arming', () => {
    let base: GameState = {
      ...createInitialState('90d', 20003, 'medium'),
      dirtyCash: 1_000_000,
      frontLevel: 3,
      cityId: 'chefchaouen',
    };
    base = buildAsset(base, 'cannabis_estate', 'chefchaouen');
    const site = { ...base.assets[0], garrison: 2 };

    const partialArmed: GameState = {
      ...base,
      gang: normalizeGangState({
        ...base.gang,
        combatUnits: { soldiers: 10, sicarios: 0, militia: 0, specops: 0 },
        arsenal: {
          ...normalizeGangState(base.gang).arsenal,
          rifle_ak: { qty: 5, ammo: 50, condition: 100 },
        },
      }),
    };
    const evalRes = computeGarrisonDefenseScore(site, partialArmed);
    expect(evalRes.perGuardPower).toBe(27);
  });

  it('Fix #4, #5 & #6: Blackmail respects Heat Floor, Firefight clears Go Dark & Downgrades lock during Elections', () => {
    const init = createInitialState('90d', 20004, 'medium');
    const s: GameState = {
      ...init,
      heat: 28,
      council: { ...init.council, godfatherId: 'player' },
      wanted: {
        points: 500,
        identified: true,
        timesArrested: 1,
        calmStreakDays: 0,
        aftermathFloor: 25,
        aftermathDaysLeft: 3,
        hasMediaFixer: true,
        leverageFiles: [
          {
            id: 'f1',
            agency: 'fbi',
            tier: 3,
            acquiredDay: 1,
            labelAr: 'ملف',
            labelEn: 'File',
          },
        ],
        compromisedOfficials: [],
      },
    };
    let bm = s;
    for (let seed = 1; seed <= 20; seed++) {
      const res = executeBlackmailOfficial({ ...s, prngState: seed * 999 }, 'f1', 'expunge', 'player');
      if (res.wanted!.points < 500) {
        bm = res;
        break;
      }
    }
    expect(bm.wanted!.points).toBeLessThan(500);
    expect(bm.heat).toBe(25);

    const dInit = createInitialState('90d', 20005, 'medium');
    const darkBase: GameState = {
      ...dInit,
      dirtyCash: 200_000,
      heat: 75,
      gang: normalizeGangState({
        ...dInit.gang,
        hasSafeHouse: true,
        combatUnits: { soldiers: 3, sicarios: 0, militia: 0, specops: 0 },
        arsenal: {
          ...normalizeGangState(dInit.gang).arsenal,
          shotgun_tac: { qty: 3, ammo: 20, condition: 100 },
        },
      }),
    };
    const hiding = activateGoDark(darkBase);
    expect(isLayingLow(hiding)).toBe(true);
    const raid = { ...createRaidEncounter(hiding, 'police', 't', 't'), firefightChance: 100 };
    const fought = resolveRaidChoice({ ...hiding, activeRaid: raid }, 'firefight').nextState;
    expect(isLayingLow(fought)).toBe(false);

    let up = upgradeCargo(upgradeFront({ ...createInitialState('90d', 20006, 'medium'), dirtyCash: 200_000 }));
    up = {
      ...up,
      gang: normalizeGangState({ ...up.gang, armoryLevel: 1, ammoDepotLevel: 1 }),
      council: { ...up.council, electionPending: true },
    };
    expect(getFrontDowngradeStatus(up).eligible).toBe(false);
    expect(getCargoDowngradeStatus(up).eligible).toBe(false);
    expect(getArmoryDowngradeStatus(up).eligible).toBe(false);
    expect(getAmmoDepotDowngradeStatus(up).eligible).toBe(false);
    expect(downgradeFront(up)).toBe(up);
    expect(downgradeCargo(up)).toBe(up);
  });

  it('Fix #7 & #8: Travel preview reflects Underworld Broker Tax & Runner Demand; Analytics tracks Hoard/PeakDump; Underworld IDs unique; Sandbox sanitizes deeply', () => {
    const base: GameState = {
      ...createInitialState('90d', 20007, 'medium'),
      cityId: 'bronx',
      heat: 65,
      inventory: { cocaine: { qty: 60, avgCost: 700, purity: 1 } },
      mapEvents: [],
    };
    const inf = shiftUnderworldRep(base, -1350, 'قسوة', 'Infamous');
    const hon = shiftUnderworldRep(base, 1350, 'شرف', 'Untouchable');
    const prevInf = estimateCargoPayoutInCity(inf, 'miami', 1500);
    const prevHon = estimateCargoPayoutInCity(hon, 'miami', 1500);
    expect(prevHon.estRevenue).toBeGreaterThan(prevInf.estRevenue);

    const withRunners: GameState = {
      ...base,
      gang: normalizeGangState({
        ...base.gang,
        runnerUnits: { mules: 2, couriers: 2, lieutenants: 2, capos: 2 },
      }),
    };
    const prevSolo = estimateCargoPayoutInCity(base, 'cayman', 2200);
    const prevCrew = estimateCargoPayoutInCity(withRunners, 'cayman', 2200);
    expect(prevCrew.day1SellableUnits).toBeGreaterThan(prevSolo.day1SellableUnits);

    let eco = openOrUpgradeStashHouse({ ...createInitialState('90d', 20008, 'medium'), dirtyCash: 100_000, heat: 0 });
    const cid = Object.keys(eco.prices).find((k) => eco.prices[k].stock >= 5 && eco.prices[k].demand >= 5)!;
    eco = hoardMarketToStash(eco, cid, 5);
    expect(normalizeLedgerState(eco.ledger).entries[0].heatDelta).toBeGreaterThan(0);
    eco = peakDumpStash(eco, cid);
    expect(normalizeLedgerState(eco.ledger).entries[0].heatDelta).toBeGreaterThan(0);
    const analytics = computeEmpireAnalytics(eco);
    const commStat = analytics.commodities.find((c) => c.commodityId === cid);
    expect(commStat?.boughtQty).toBe(5);
    expect(commStat?.soldQty).toBe(5);

    let u = createInitialState('90d', 20009, 'medium');
    for (let i = 0; i < 35; i++) {
      u = shiftUnderworldRep(u, i % 2 === 0 ? 10 : -10, 'اختبار', 'Test');
    }
    const uIds = u.underworldRep!.history.map((h) => h.id);
    expect(uIds.length).toBe(30);
    expect(new Set(uIds).size).toBe(30);

    const loaded = applySandboxAction(base, {
      kind: 'load_snapshot',
      snapshot: {
        ...base,
        dirtyCash: Number.NaN,
        debt: -500,
        inventory: { bogus_item: { qty: 10, avgCost: 5, purity: 1 }, weed: { qty: 5, avgCost: 30, purity: 99 } },
        wanted: { points: 99999, identified: true } as any,
      },
    });
    expect(loaded.dirtyCash).toBe(0);
    expect(loaded.debt).toBe(0);
    expect(loaded.inventory.bogus_item).toBeUndefined();
    expect(loaded.inventory.weed.purity).toBe(2);
    expect(loaded.wanted?.points).toBe(2500);
  });

  it('Fix #9: Codex, Academy Curriculum & City descriptions stay strictly synced with Heat 3.0 & rebalanced numbers', () => {
    const gradStep = TUTORIAL_CHAPTER_MAP.master.steps.find((st) => st.id === 'mas-8-graduation');
    expect(gradStep).toBeDefined();
    expect(gradStep!.bodyEn).not.toContain('32% Heat Floor');
    expect(gradStep!.bodyAr).not.toContain('أرضية حرارة 32%');

    const overview = CODEX_PAGES[0];
    const allOverviewEn = overview.sections.map((s) => (s.bulletsEn || []).join(' ')).join(' ');
    expect(allOverviewEn).toContain('1–7');
    expect(allOverviewEn).not.toContain('1–6');

    const budget = CODEX_PAGES.find((p) => p.id === 'budget_and_tips')!;
    const allBudgetEn = budget.sections.map((s) => (s.bulletsEn || []).join(' ')).join(' ');
    expect(allBudgetEn).toContain('$3,200/day');
    expect(allBudgetEn).not.toContain('$10,000/day');

    expect(CITY_MAP.rotterdam.prosEn).toContain('520');
    expect(CITY_MAP.istanbul.prosEn).toContain('420');
    expect(CITY_MAP.antwerp.prosEn).toContain('460');
    expect(CITY_MAP.cayman.consEn).toContain('115');
  });
});
