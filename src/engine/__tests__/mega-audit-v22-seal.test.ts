import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import { hydrateSavedState } from '../../utils/saveManager';
import { getBulkTenderPreview, refreshBulkTenders } from '../bulkMarket';
import { issueGodfatherDecree } from '../council';
import { openOrUpgradeStashHouse, peakDumpStash, processLivingEconomyTick } from '../economy';
import {
  applyMarketShareGain,
  getActorMarketShare,
  setCityCartelPolicy,
} from '../monopoly';
import { advanceDays, createInitialState } from '../turnProcessor';
import { CustomVictoryConfig, GameState } from '../types';
import { evaluateVictoryGoalStatus } from '../victory';
import { eliminateSyndicateDon, raidRivalFacility } from '../warfare';

describe('Mega Audit Seal (v2.2) — Custom Victory Goals & All P0/P1 Red-Team Bug Fixes', () => {
  it('1. Fully Customizable Victory Goals: Player can set ANY custom Net Worth, Rank, Monopoly & toggle Rivals Race freely', () => {
    const customCfg: CustomVictoryConfig = {
      netWorthTarget: 420_000,
      rivalsRace: false,
      rankTarget: 0,
      monopoliesTarget: 1,
      categoryLocksTarget: 0,
      offshoreTarget: 0,
      requireGodfather: false,
      requireDebtFree: true,
    };
    const s: GameState = {
      ...createInitialState('90d', 98001, 'medium', 'tycoon', 'custom', customCfg),
      dirtyCash: 450_000,
      debt: 0,
      rivals: createInitialState('90d', 98001, 'medium', 'tycoon').rivals.map((r, i) =>
        i === 0 ? { ...r, netWorth: 1_000_000 } : r
      ),
    };

    const mid = evaluateVictoryGoalStatus(s, 'player');
    expect(mid.won).toBe(false);
    expect(mid.lost).toBe(false);
    expect(mid.criteria.length).toBe(3);

    const ready: GameState = {
      ...s,
      marketControl: applyMarketShareGain(s.marketControl, 'miami', 'cocaine', 'player', 80),
    };
    const won = advanceDays(ready, 1);
    expect(won.gameOver).toBe(true);
    expect(won.victory).toBe(true);

    const hydrated = hydrateSavedState(ready);
    expect(hydrated.customVictory?.netWorthTarget).toBe(420_000);
    expect(hydrated.customVictory?.rivalsRace).toBe(false);
  });

  it('2. Bug #3 Fix: Per-City Cartel Policy drives Peak Dump & Auto-Drip + Drip builds Market Share', () => {
    let s: GameState = {
      ...createInitialState('90d', 98002, 'medium'),
      cityId: 'miami',
      dirtyCash: 250_000,
    };
    s = openOrUpgradeStashHouse(s, 'player');
    s = setCityCartelPolicy(s, 'miami', 'squeeze');
    const mc = applyMarketShareGain(s.marketControl, 'miami', 'cocaine', 'player', 80);

    const stocked: GameState = {
      ...s,
      marketControl: mc,
      stashHouses: {
        ...s.stashHouses!,
        miami: {
          ...s.stashHouses!.miami,
          items: {
            cocaine: { qty: 10, avgCost: 900, purity: 1.0, dripEnabled: true },
          },
        },
      },
    };
    const balState = setCityCartelPolicy(stocked, 'miami', 'balanced');

    const afterSq = peakDumpStash(stocked, 'cocaine', 'player');
    const afterBal = peakDumpStash(balState, 'cocaine', 'player');
    expect(afterSq.dirtyCash).toBeGreaterThan(afterBal.dirtyCash);

    const lowShare = {
      ...stocked,
      marketControl: applyMarketShareGain({}, 'miami', 'cocaine', 'player', 10),
    };
    const ecoTick = processLivingEconomyTick(lowShare, 'player', false, false);
    expect(ecoTick.marketControl?.miami?.cocaine?.shares?.player ?? 0).toBeGreaterThan(10);
  });

  it('3. Bug #5 Fix: Active Commission Sanction blocks VIP Bulk Tenders AND doubles Wholesale carry fees', () => {
    const base: GameState = {
      ...createInitialState('90d', 98003, 'medium', 'domination'),
      dirtyCash: 400_000,
      warfare: {
        ...createInitialState('90d', 98003, 'medium', 'domination').warfare!,
        sanctionedUntilDay: 20,
      },
    };
    const withBulk = refreshBulkTenders(base, true);
    const vipTender = withBulk.bulkMarket!.tenders.find((t) => t.vipOnly)!;
    const prev = getBulkTenderPreview(
      { ...withBulk, cityId: vipTender.cityId, reputation: { ...withBulk.reputation!, rank: 9 } },
      vipTender,
      false
    );
    expect(prev.canExecute).toBe(false);
    expect(prev.lockReasonEn).toContain('Commission Sanction');

    const withListing: GameState = {
      ...base,
      wholesaleListings: [
        {
          id: 'wl-sanc-1',
          cityId: 'miami',
          commodityId: 'cocaine',
          sellerId: 'player',
          sellerNameAr: 'أنت',
          sellerNameEn: 'You',
          isHuman: true,
          qty: 10,
          unitPrice: 2000,
          origAvgCost: 1000,
          priceTier: 'premium',
          purity: 1,
          createdDay: 1,
          expiresDay: 6,
        },
      ],
    };
    const unsanctioned: GameState = {
      ...withListing,
      warfare: { ...withListing.warfare!, sanctionedUntilDay: 0 },
    };
    const feeSanc = processLivingEconomyTick(withListing, 'player', false, true).wholesaleCarryFeesTotal;
    const feeNorm = processLivingEconomyTick(unsanctioned, 'player', false, true).wholesaleCarryFeesTotal;
    expect(feeSanc).toBe(feeNorm * 2);
  });

  it('4. Bug #6 & #7 Fixes: Kinetic Raids consume real RPG/Firearm ammo & wear; Eliminated Dons have zero Ghost Monopolies', () => {
    const base = createInitialState('90d', 98004, 'medium', 'domination');
    const normGang = normalizeGangState(base.gang);
    const site = base.syndicateWorld!.dons.marco.assets[0];
    const armed: GameState = {
      ...base,
      cityId: site.cityId,
      cargoLevel: 4,
      gang: normalizeGangState({
        ...normGang,
        combatUnits: { soldiers: 6, sicarios: 4, militia: 2, specops: 2 },
        arsenal: {
          ...normGang.arsenal,
          rifle_ak: { qty: 6, ammo: 60, condition: 100 },
          rpg_7: { qty: 1, ammo: 3, condition: 100 },
        },
      }),
    };

    const afterRaid = raidRivalFacility(armed, 'marco', site.id, 'loot_burn', 'player');
    const afterGang = normalizeGangState(afterRaid.gang);
    expect(afterGang.arsenal.rpg_7.ammo).toBe(2);
    expect(afterGang.arsenal.rpg_7.condition).toBeLessThan(100);
    expect(afterGang.arsenal.rifle_ak.ammo).toBeLessThan(60);

    expect(getActorMarketShare(base, 'local_docks', 'captagon', 'marco')).toBeGreaterThan(0);
    const afterElim = eliminateSyndicateDon(base, 'marco', 'تصفية', 'Eliminated');
    expect(getActorMarketShare(afterElim, 'local_docks', 'captagon', 'marco')).toBe(0);
  });

  it('5. Bug #4 & #8 Fixes: Eliminated Dons NEVER resurrect on Save Reload & FBI Tip-Off syncs wealth to SyndicateWorld', () => {
    const dom = createInitialState('90d', 98005, 'medium', 'domination');
    const allDeadSave: GameState = {
      ...dom,
      rivals: [],
      syndicateWorld: {
        ...dom.syndicateWorld!,
        dons: {},
        fallenSyndicates: [
          {
            id: 'marco',
            nameAr: 'فيتو',
            nameEn: 'Vito',
            archetype: 'whale',
            homeCityId: 'local_docks',
            eliminatedDay: 20,
            reasonAr: 'تصفية',
            reasonEn: 'Eliminated',
          },
        ],
      },
      warfare: { ...dom.warfare!, eliminatedCount: 7 },
    };
    const reloaded = hydrateSavedState(allDeadSave);
    expect(reloaded.rivals.length).toBe(0);

    const gf: GameState = {
      ...dom,
      dirtyCash: 100_000,
      council: { ...dom.council, godfatherId: 'player', decreeCooldownUntil: 1 },
    };
    const marcoBefore = gf.syndicateWorld!.dons.marco.netWorth;
    const afterFbi = issueGodfatherDecree(gf, 'fbi_tipoff', 'marco', 'player');
    expect(afterFbi.syndicateWorld!.dons.marco.netWorth).toBeLessThan(marcoBefore);
    const hydratedFbi = hydrateSavedState(afterFbi);
    expect(hydratedFbi.syndicateWorld!.dons.marco.netWorth).toBeLessThan(marcoBefore);
  });
});
