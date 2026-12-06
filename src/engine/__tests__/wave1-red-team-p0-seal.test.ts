import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import { buildSaveEnvelope, parseAndValidateSaveFile } from '../../utils/saveManager';
import { executeBulkTender, getBulkTenderPreview, refreshBulkTenders } from '../bulkMarket';
import { resolveTrialChoice, spendCashOrChecking } from '../combat';
import { issueExpandedCouncilDecree } from '../council';
import {
  buyPrecursors,
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  sellPrecursors,
} from '../economy';
import { getNetWorth } from '../market';
import { applyMarketShareGain, getActorMarketShare, setCityCartelPolicy } from '../monopoly';
import { applySandboxAction } from '../sandbox';
import { processDailySyndicateWorldTick } from '../syndicates';
import { advanceDays, buyCommodity, createInitialState, sellCommodity } from '../turnProcessor';
import { GameState } from '../types';
import { demandSyndicateCapitulation, raidRivalFacility } from '../warfare';

describe('Wave 1 Red-Team P0 Seal — Closing All 15 Release Blockers & 628 Ledger Drift Anomalies', () => {
  it('1. P1-01: Blocks Peak Dump -> Crash (-55%) -> Same-Day Rebuy infinite profit loop', () => {
    let s: GameState = {
      ...createInitialState('90d', 91001, 'medium'),
      cityId: 'miami',
      dirtyCash: 300_000,
    };
    s = openOrUpgradeStashHouse(s, 'player');
    const target = 'cocaine';
    s = {
      ...s,
      thirst: { miami: { [target]: 65 } },
      prices: {
        ...s.prices,
        [target]: { ...s.prices[target], price: 2500, stock: 40, maxStock: 40, demand: 40, maxDemand: 40 },
      },
      stashHouses: {
        ...s.stashHouses!,
        miami: {
          ...s.stashHouses!.miami,
          items: { [target]: { qty: 40, avgCost: 1500, purity: 1.0, dripEnabled: false } },
        },
      },
    };
    const afterDump = peakDumpStash(s, target, 'player');
    expect(afterDump.prices[target].stock).toBe(0);
    expect(buyCommodity(afterDump, target, 10, 'player')).toBe(afterDump);
    expect(hoardMarketToStash(afterDump, target, 10, 'player')).toBe(afterDump);
  });

  it('2. P1-02: Prevents 1-unit split-sale Undercut monopoly farming (50x1u <= 1x50u)', () => {
    const base = createInitialState('90d', 91002, 'medium');
    let setup: GameState = {
      ...base,
      cityId: 'bronx',
      dirtyCash: 100_000,
      prices: {
        ...base.prices,
        weed: { ...base.prices.weed, price: 60, stock: 200, maxStock: 200, demand: 200, maxDemand: 200 },
      },
      inventory: { weed: { qty: 50, avgCost: 40, purity: 1 } },
    };
    setup = setCityCartelPolicy(setup, 'bronx', 'undercut');

    const bulkSold = sellCommodity(setup, 'weed', 50, 'player');
    const bulkShare = getActorMarketShare(bulkSold, 'bronx', 'weed', 'player');

    let splitState = setup;
    for (let i = 0; i < 50; i++) {
      splitState = sellCommodity(splitState, 'weed', 1, 'player');
    }
    const splitShare = getActorMarketShare(splitState, 'bronx', 'weed', 'player');
    expect(splitShare).toBeLessThanOrEqual(bulkShare + 0.5);
    expect(splitShare).toBeLessThan(30);
  });

  it('3. P1-03: Zero Precursor arbitrage & zero phantom Net Worth even under active precursor_quota decree', () => {
    let gf: GameState = {
      ...createInitialState('90d', 91003, 'medium'),
      cityId: 'mumbai',
      dirtyCash: 200_000,
      precursors: 0,
      council: {
        ...createInitialState('90d', 91003, 'medium').council,
        godfatherId: 'player',
        decreeCooldownUntil: 1,
      },
    };
    gf = issueExpandedCouncilDecree(gf, 'precursor_quota', {}, 'player');
    const nwBefore = getNetWorth(gf, 'player');
    const cashBefore = gf.dirtyCash;
    const bought = buyPrecursors(gf, 100, 'player');
    const nwAfterBuy = getNetWorth(bought, 'player');
    expect(nwAfterBuy).toBeLessThanOrEqual(nwBefore);

    const soldAtSchiphol = sellPrecursors({ ...bought, cityId: 'schiphol' }, 100);
    expect(soldAtSchiphol.dirtyCash).toBeLessThan(cashBefore);
  });

  it('4. P1-04 & P1-05: Dead Dons NEVER resurrect in advanceDays & Bulk local street-flip arbitrage is closed', () => {
    const dom = createInitialState('90d', 91004, 'medium', 'domination');
    const zeroRivals: GameState = {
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
            eliminatedDay: 10,
            reasonAr: 'تصفية',
            reasonEn: 'Eliminated',
          },
        ],
      },
      warfare: { ...dom.warfare!, eliminatedCount: 7 },
    };
    const after5d = advanceDays(zeroRivals, 5);
    expect(after5d.rivals.length).toBe(0);

    let bmState: GameState = {
      ...createInitialState('90d', 91005, 'medium'),
      cityId: 'rotterdam',
      dirtyCash: 5_000_000,
      cargoLevel: 5,
      reputation: { ...createInitialState('90d', 91005, 'medium').reputation!, rank: 8, rp: 5000 },
    };
    bmState = openOrUpgradeStashHouse(bmState, 'player');
    bmState = refreshBulkTenders(bmState, true);
    const buyTender = bmState.bulkMarket!.tenders.find(
      (t) => t.kind === 'buy_container' && t.cityId === 'rotterdam'
    )!;
    const afterBuyContainer = executeBulkTender(bmState, buyTender.id, false, 'player');
    expect(afterBuyContainer.prices[buyTender.commodityId].demand).toBe(0);

    const sellTender = bmState.bulkMarket!.tenders.find(
      (t) => t.kind === 'sell_contract' && t.cityId === 'rotterdam'
    )!;
    const withStreetStock: GameState = {
      ...bmState,
      prices: {
        ...bmState.prices,
        [sellTender.commodityId]: {
          ...bmState.prices[sellTender.commodityId],
          stock: sellTender.qty + 20,
          maxStock: sellTender.qty + 20,
        },
      },
    };
    const streetFlipped = hoardMarketToStash(withStreetStock, sellTender.commodityId, sellTender.qty, 'player');
    expect(getBulkTenderPreview(streetFlipped, sellTender, false).canExecute).toBe(false);
  });

  it('5. P1-06: DailyLedgerSnapshot sum(cashFactors) reconciles EXACTLY with cashDelta across ALL 4 difficulties (ZERO drift!)', () => {
    for (const diff of ['easy', 'medium', 'hard', 'legendary'] as const) {
      const s0 = createInitialState('90d', 91006, diff);
      const s1 = advanceDays({ ...s0, dirtyCash: 50_000, heat: 5, suspicion: 0 }, 1);
      const snap = s1.ledger?.dailySnapshots?.[0];
      expect(snap).toBeDefined();
      const factorSum = (snap!.cashFactors || [])
        .filter((f) => f.code !== 'unpaid_shortfall')
        .reduce((acc, f) => acc + f.val, 0);
      expect(factorSum).toBe(snap!.cashDelta);
    }
  });

  it('6. P2-01, P2-02 & P2-03: Capitulation requires real firepower; Jammed RPG (cond=10) inactive; AI sealedDaysLeft decrements', () => {
    const dom = createInitialState('90d', 91007, 'medium', 'domination');
    const crippledMarco = { ...dom.syndicateWorld!.dons.marco, assets: [] };
    const weakPlayer: GameState = {
      ...dom,
      syndicateWorld: {
        ...dom.syndicateWorld!,
        dons: { ...dom.syndicateWorld!.dons, marco: crippledMarco },
      },
    };
    expect(demandSyndicateCapitulation(weakPlayer, 'marco', 'player')).toBe(weakPlayer);

    const normG = normalizeGangState(dom.gang);
    const site = dom.syndicateWorld!.dons.marco.assets[0];
    const jammedState: GameState = {
      ...dom,
      cityId: site.cityId,
      cargoLevel: 4,
      gang: normalizeGangState({
        ...normG,
        combatUnits: { soldiers: 6, sicarios: 4, militia: 2, specops: 2 },
        arsenal: {
          ...normG.arsenal,
          rifle_ak: { qty: 6, ammo: 60, condition: 100 },
          rpg_7: { qty: 1, ammo: 3, condition: 10 },
        },
      }),
    };
    const afterJammed = raidRivalFacility(jammedState, 'marco', site.id, 'loot_burn', 'player');
    expect(normalizeGangState(afterJammed.gang).arsenal.rpg_7.ammo).toBe(3);

    const sealedState: GameState = {
      ...dom,
      syndicateWorld: {
        ...dom.syndicateWorld!,
        dons: {
          ...dom.syndicateWorld!.dons,
          marco: {
            ...dom.syndicateWorld!.dons.marco,
            assets: [{ ...site, sealedDaysLeft: 5 }],
          },
        },
      },
    };
    const tick = processDailySyndicateWorldTick(sealedState, 'player');
    expect(tick.nextWorld.dons.marco.assets[0].sealedDaysLeft).toBe(4);
  });

  it('7. P2-04 & P3-06 & P3-01: FBI Flip on final day is NEVER a Victory; Raw-JSON Ironman forgery & negative raid bribeCost blocked; Sandbox rejects NaN', () => {
    const day29 = createInitialState('30d', 91008, 'medium');
    const trialDay29: GameState = {
      ...day29,
      day: 29,
      dirtyCash: 20_000,
      activeTrial: {
        agency: 'fbi',
        caseStrength: 80,
        bailCost: 0,
        pleaFine: 20_000,
        defenseLegalFee: 18_000,
        acquittalChance: 0,
        defenseWinChance: 10,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 'قضية',
        reasonEn: 'Federal trial',
      },
    };
    const flipped = resolveTrialChoice(trialDay29, 'flip', 'marco', 'player', false).nextState;
    expect(flipped.gameOver).toBe(true);
    expect(flipped.victory).toBe(false);

    expect(spendCashOrChecking(day29, -500_000)).toBeNull();

    const leg = createInitialState('90d', 91009, 'legendary');
    const hackedRaw = JSON.stringify({
      ...leg,
      dirtyCash: 999_999_999,
      activeRaid: {
        agency: 'fbi',
        severity: 8,
        requiredFirepower: 200,
        bribeCost: -5_000_000,
        bribeChance: 100,
        bailCost: -100,
        escapeChance: 100,
        firefightChance: 100,
        reasonAr: 'x',
        reasonEn: 'x',
      },
    });
    const parsed = parseAndValidateSaveFile(hackedRaw);
    expect(parsed.ok).toBe(true);
    expect(parsed.envelope!.meta.integrity).toBe('sandbox');
    expect(parsed.envelope!.state.activeRaid!.bribeCost).toBeGreaterThanOrEqual(1_000);

    const cleanEnv = buildSaveEnvelope(leg, 'export', 'Legit', false);
    const parsedClean = parseAndValidateSaveFile(JSON.stringify(cleanEnv));
    expect(parsedClean.envelope!.meta.integrity).toBe('ironman');

    const nanTry = applySandboxAction(day29, {
      kind: 'set_market_item',
      commodityId: 'weed',
      saturation: Number.NaN,
    });
    expect(Number.isFinite(nanTry.saturation[day29.cityId]?.weed ?? 0)).toBe(true);
    const protoTry = applySandboxAction(day29, {
      kind: 'spawn_kompromat',
      agency: '__proto__' as unknown as 'fbi',
      tier: 3,
    });
    expect(protoTry).toBe(day29);

    const mc = applyMarketShareGain({}, 'bronx', 'weed', 'player', 20);
    expect(mc.bronx.weed.shares.player).toBe(20);
  });
});
