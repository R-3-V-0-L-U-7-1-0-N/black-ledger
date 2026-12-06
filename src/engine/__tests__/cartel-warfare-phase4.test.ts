import { describe, expect, it } from 'vitest';
import { getModeConfig } from '../../data/modes';
import { normalizeGangState } from '../../data/upgrades';
import { computeOperationalAlerts } from '../alerts';
import { openOrUpgradeStashHouse } from '../economy';
import { advanceDays, createInitialState } from '../turnProcessor';
import { GameState } from '../types';
import { normalizeUnderworldRepState } from '../underworld';
import {
  WARFARE_CONFIG,
  canRaidFacilityLocally,
  demandSyndicateCapitulation,
  evaluateRivalWarResponse,
  executeStrongholdElimination,
  hasValidCasusBelli,
  isAtWar,
  isCommissionSanctioned,
  negotiateWarTruce,
  processDailyWarfareTick,
  raidRivalFacility,
  respondToUltimatum,
} from '../warfare';
import { hydrateSavedState } from '../../utils/saveManager';

function makeArmedDominationState(seed: number): GameState {
  const base = createInitialState('90d', seed, 'medium', 'domination');
  const normBaseGang = normalizeGangState(base.gang);
  const g = normalizeGangState({
    ...normBaseGang,
    combatUnits: { soldiers: 8, sicarios: 6, militia: 4, specops: 4 },
    arsenal: {
      ...normBaseGang.arsenal,
      rifle_ak: { qty: 12, ammo: 100, condition: 100 },
      rpg_7: { qty: 2, ammo: 10, condition: 100 },
    },
  });
  return {
    ...base,
    dirtyCash: 500_000,
    cargoLevel: 4,
    gang: g,
  };
}

describe('Phase 4 — Cartel Warfare (Smash & Grab, Loot & Burn, Rational AI, Casus Belli & Last Don Standing)', () => {
  it('1. Mode Gating & Anti-Teleport: Kinetic raids are locked in Tycoon mode & require local city or Stash House in Cartel War mode', () => {
    expect(getModeConfig('domination').playableNow).toBe(true);
    const tycoon = createInitialState('90d', 84001, 'medium', 'tycoon');
    const marcoAsset = tycoon.syndicateWorld!.dons.marco.assets[0];

    // Tycoon mode strictly forbids kinetic facility raids (returns exact same state reference)
    const tycoonAtSite: GameState = { ...tycoon, cityId: marcoAsset.cityId };
    const tycoonAttempt = raidRivalFacility(
      tycoonAtSite,
      'marco',
      marcoAsset.id,
      'smash_grab',
      'player'
    );
    expect(tycoonAttempt).toBe(tycoonAtSite);

    // Domination mode rejects remote raid without local presence or Stash House
    const dom = makeArmedDominationState(84002);
    const remoteCity = marcoAsset.cityId === 'bronx' ? 'tokyo' : 'bronx';
    const remoteState: GameState = { ...dom, cityId: remoteCity };
    expect(canRaidFacilityLocally(remoteState, marcoAsset.cityId)).toBe(false);
    expect(raidRivalFacility(remoteState, 'marco', marcoAsset.id, 'smash_grab', 'player')).toBe(remoteState);

    // Opening a local Stash House unlocks raid reach even from abroad
    const withStash = openOrUpgradeStashHouse({ ...dom, cityId: marcoAsset.cityId }, 'player');
    expect(canRaidFacilityLocally({ ...withStash, cityId: remoteCity }, marcoAsset.cityId)).toBe(true);
  });

  it('2. Smash & Grab vs Loot & Burn: Loots stored items without seizing building, burns facility on Loot & Burn, and enforces rational AI responses', () => {
    // Verify rational AI response bands
    expect(evaluateRivalWarResponse({ firepower: 300, archetype: 'enforcer' }, 300)).toBe('vendetta');
    expect(evaluateRivalWarResponse({ firepower: 160, archetype: 'whale' }, 300)).toBe('asymmetric');
    expect(evaluateRivalWarResponse({ firepower: 80, archetype: 'ghost' }, 300)).toBe('concede');

    // Execute Loot & Burn on Marco's starter facility with massive firepower + RPG-7
    const dom = makeArmedDominationState(84003);
    const marco = dom.syndicateWorld!.dons.marco;
    const site = marco.assets[0];
    const inHub: GameState = {
      ...dom,
      cityId: site.cityId,
      syndicateWorld: {
        ...dom.syndicateWorld!,
        dons: {
          ...dom.syndicateWorld!.dons,
          marco: {
            ...marco,
            firepower: 60, // Low firepower -> triggers Concede & Retreat AND high win odds!
            assets: [{ ...site, storedQty: 20, garrison: 1 }],
          },
        },
      },
    };

    const afterBurn = raidRivalFacility(inHub, 'marco', site.id, 'loot_burn', 'player');
    // Player never acquires rival's building (still 0 player assets!), but got looted items or fenced cash
    expect(afterBurn.assets.length).toBe(0);
    const lootedItemQty = afterBurn.inventory[site.commodityId]?.qty ?? 0;
    expect(lootedItemQty > 0 || afterBurn.dirtyCash > inHub.dirtyCash).toBe(true);
    // Facility was burned/destroyed (Tier 1 + RPG-7)
    expect(afterBurn.syndicateWorld!.dons.marco.assets.length).toBe(0);
    // Cooldown applied (2 days)
    expect(afterBurn.warfare!.raidCooldownUntil).toBe(inHub.day + WARFARE_CONFIG.raidCooldownDays);
  });

  it('3. Law of the Underworld (Casus Belli vs Unprovoked vs Blood Law Grace Violation)', () => {
    const dom = makeArmedDominationState(84004);
    const marco = dom.syndicateWorld!.dons.marco;
    const site = marco.assets[0];

    // A) Violating 14-day Commission Grace Period inflicts -350 Infamy & 15-day Commission Sanction!
    const graceTarget: GameState = {
      ...dom,
      cityId: site.cityId,
      syndicateWorld: {
        ...dom.syndicateWorld!,
        dons: {
          ...dom.syndicateWorld!.dons,
          marco: { ...marco, commissionGraceUntilDay: dom.day + 10 },
        },
      },
    };
    const afterGraceBreak = raidRivalFacility(graceTarget, 'marco', site.id, 'smash_grab', 'player');
    expect(normalizeUnderworldRepState(afterGraceBreak.underworldRep).score).toBe(
      WARFARE_CONFIG.graceBreakInfamyPenalty
    );
    expect(isCommissionSanctioned(afterGraceBreak.warfare, dom.day)).toBe(true);

    // B) Defying an Ultimatum grants valid Casus Belli -> Retaliatory raid awards +65 Honor & consumes Casus Belli!
    const withUlt: GameState = {
      ...dom,
      cityId: site.cityId,
      warfare: {
        ...dom.warfare!,
        pendingUltimatum: {
          id: 'ult-test-1',
          fromRivalId: 'marco',
          fromNameAr: marco.nameAr,
          fromNameEn: marco.nameEn,
          cityId: site.cityId,
          demandCash: 25_000,
          issuedDay: 1,
          deadlineDay: 3,
          reasonAr: 'تهديد',
          reasonEn: 'Turf threat',
        },
      },
    };
    expect(computeOperationalAlerts(withUlt).some((a) => a.id === 'ultimatum_ult-test-1')).toBe(true);

    const defied = respondToUltimatum(withUlt, 'defy', 'player');
    expect(isAtWar(defied.warfare, 'player', 'marco', defied.day)).toBe(true);
    expect(hasValidCasusBelli(defied.warfare, 'player', 'marco', defied.day)).toBe(true);

    const retaliated = raidRivalFacility(defied, 'marco', site.id, 'smash_grab', 'player');
    expect(normalizeUnderworldRepState(retaliated.underworldRep).score).toBe(
      WARFARE_CONFIG.justifiedRetaliationHonor
    );
    expect(hasValidCasusBelli(retaliated.warfare, 'player', 'marco', retaliated.day)).toBe(false);

    // Negotiating Truce ends the Blood Feud cleanly
    const afterTruce = negotiateWarTruce(retaliated, 'marco', 'player');
    expect(isAtWar(afterTruce.warfare, 'player', 'marco', afterTruce.day)).toBe(false);
  });

  it('4. Three Elimination Paths (Bankruptcy, Capitulation, Stronghold Hit) & Last Don Standing Victory', () => {
    const dom = makeArmedDominationState(84005);

    // Path A: Bankruptcy after 3 consecutive broke days with 0 assets
    const brokeDon = {
      ...dom.syndicateWorld!.dons.raven,
      assets: [],
      cash: 2_000,
      netWorth: 2_000,
      bankruptDays: 2,
    };
    const afterBankruptTick = processDailyWarfareTick(
      {
        ...dom,
        syndicateWorld: {
          ...dom.syndicateWorld!,
          dons: { ...dom.syndicateWorld!.dons, raven: brokeDon },
        },
      },
      'player'
    );
    expect(afterBankruptTick.syndicateWorld!.dons.raven).toBeUndefined();
    expect(afterBankruptTick.syndicateWorld!.fallenSyndicates.some((f) => f.id === 'raven')).toBe(true);

    // Path B: Unconditional Capitulation on a rival with 0 active sites
    const crippledMarco = {
      ...afterBankruptTick.syndicateWorld!.dons.marco,
      assets: [],
    };
    const afterCap = demandSyndicateCapitulation(
      {
        ...afterBankruptTick,
        syndicateWorld: {
          ...afterBankruptTick.syndicateWorld!,
          dons: { ...afterBankruptTick.syndicateWorld!.dons, marco: crippledMarco },
        },
      },
      'marco',
      'player'
    );
    expect(afterCap.syndicateWorld!.dons.marco).toBeUndefined();
    expect(afterCap.rivals.some((r) => r.id === 'marco')).toBe(false);

    // Path C: Eliminating the FINAL remaining Don via Stronghold Hit triggers Supreme Don Victory!
    const lastOnly: GameState = {
      ...dom,
      cityId: dom.syndicateWorld!.dons.marco.homeCityId,
      rivals: [dom.rivals[0]],
      syndicateWorld: {
        ...dom.syndicateWorld!,
        dons: {
          marco: {
            ...dom.syndicateWorld!.dons.marco,
            assets: [],
            firepower: 40,
          },
        },
      },
    };
    let wonState = lastOnly;
    for (let sd = 84100; sd < 84130; sd++) {
      const attempt = executeStrongholdElimination({ ...lastOnly, prngState: sd }, 'marco', 'player');
      if (attempt.victory) {
        wonState = attempt;
        break;
      }
    }
    expect(wonState.gameOver).toBe(true);
    expect(wonState.victory).toBe(true);
    expect(wonState.endReasonEn).toContain('Last Don Standing');
  });

  it('5. Multi-day Domination Simulation & Legacy Save Hydration keep Warfare State 100% intact', () => {
    const dom = createInitialState('90d', 84006, 'medium', 'domination');
    const advanced = advanceDays(dom, 6);
    expect(advanced.gameMode).toBe('domination');
    expect(advanced.warfare).toBeDefined();

    const legacy = { ...advanced };
    delete legacy.warfare;
    const hydrated = hydrateSavedState(legacy);
    expect(hydrated.warfare).toBeDefined();
    expect(hydrated.warfare!.activeWars).toEqual([]);
  });
});
