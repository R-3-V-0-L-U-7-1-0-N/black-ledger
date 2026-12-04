import { describe, expect, it } from 'vitest';
import {
  advanceDays,
  createInitialState,
  downgradeFront,
  gangAction,
  isBankrupt,
  upgradeFront,
} from '../turnProcessor';
import {
  HEAT_OPS_CONFIG,
  activateGoDark,
  breakCoverEarly,
  executePreemptiveScapegoat,
  getEffectiveGoDarkDailyCool,
  getHeatOpsStatus,
} from '../heatOps';
import { createRaidEncounter, resolveRaidChoice, resolveTrialChoice } from '../combat';
import { depositChecking, depositOffshore } from '../bank';
import {
  openOrUpgradeStashHouse,
  peakDumpStash,
  processLivingEconomyTick,
} from '../economy';
import { buildAsset } from '../assets';
import { ASSET_BLUEPRINTS } from '../../data/assets';
import { COMMODITIES } from '../../data/commodities';
import {
  COMBAT_RANKS,
  GANG_PRICES,
  RUNNER_RANKS,
  getActiveRaidDeterrence,
  getDistributionDemandBoost,
  getGangDailyWages,
  getParamilitaryCouncilInfluence,
  getSyndicateCustomsCover,
  normalizeGangState,
} from '../../data/upgrades';
import { generateCityPrices, getCargoCapacity, getCargoUsed, getCustomsBribeCost } from '../market';
import { getLoanSharkStatus } from '../loanShark';
import { normalizeLedgerState } from '../ledger';
import { GameState } from '../types';

describe('Audit Batch 1 — Exploit Fixes, Invariant Seals & Gang Rebalance', () => {
  it('closes BANKRUPTCY_ZOMBIE on Hard once Loan Shark cap is permanently exhausted', () => {
    const hardBase = createInitialState('90d', 6101, 'hard');
    const loanSt = getLoanSharkStatus(hardBase);
    const recoverable: GameState = {
      ...hardBase,
      dirtyCash: 0,
      cleanCash: 0,
      debt: 1_000,
    };
    expect(isBankrupt(recoverable)).toBe(false);

    const zombie: GameState = {
      ...hardBase,
      dirtyCash: 0,
      cleanCash: 0,
      debt: loanSt.maxDebt,
    };
    expect(isBankrupt(zombie)).toBe(true);
  });

  it('closes CTR Smurfing via cumulative daily bankDepositedToday tracking', () => {
    const base: GameState = {
      ...createInitialState('90d', 6102, 'medium'),
      cleanCash: 60_000,
      suspicion: 0,
    };
    const d1 = depositChecking(base, 20_000);
    expect(d1.suspicion).toBe(0);
    expect(d1.bankDepositedToday).toBe(20_000);

    const d2 = depositChecking(d1, 10_000);
    expect(d2.suspicion).toBe(4);
    expect(d2.bankDepositedToday).toBe(30_000);

    const nextDay = advanceDays(d2, 1);
    expect(nextDay.bankDepositedToday).toBe(0);
  });

  it('closes GARRISON_OVERFLOW in Preemptive Scapegoat & CARGO_OVERFLOW in Fall Guy', () => {
    let s: GameState = {
      ...createInitialState('90d', 6103, 'medium'),
      dirtyCash: 300_000,
      frontLevel: 2,
      heat: 90,
      inventory: { cocaine: { qty: 10, avgCost: 1200, purity: 1 } },
      gang: normalizeGangState({
        ...createInitialState('90d', 6103, 'medium').gang,
        combatUnits: { soldiers: 0, sicarios: 2, militia: 0, specops: 0 },
      }),
    };
    s = buildAsset(s, 'cannabis_estate', 'chefchaouen');
    s = { ...s, assets: s.assets.map((a) => ({ ...a, garrison: 2 })) };

    const afterScapegoat = executePreemptiveScapegoat(s);
    const totalGarrison = afterScapegoat.assets.reduce((sum, a) => sum + a.garrison, 0);
    expect(totalGarrison).toBeLessThanOrEqual(normalizeGangState(afterScapegoat.gang).enforcers);

    const fgBase = createInitialState('90d', 6104, 'medium');
    const fgGang = normalizeGangState({
      ...fgBase.gang,
      runnerUnits: { mules: 0, couriers: 0, lieutenants: 1, capos: 0 },
    });
    const fgState: GameState = {
      ...fgBase,
      dirtyCash: 200_000,
      heat: 85,
      gang: fgGang,
      inventory: { weed: { qty: 180, avgCost: 30, purity: 1 } },
    };
    const raid = createRaidEncounter(fgState, 'police', 't', 't');
    const fgRes = resolveRaidChoice({ ...fgState, activeRaid: raid }, 'fallguy');
    expect(getCargoUsed(fgRes.nextState.inventory)).toBeLessThanOrEqual(
      getCargoCapacity(fgRes.nextState)
    );
  });

  it('purges expired AI wholesale listings after multi-day prison skips (WHOLESALE_GHOST_LISTING)', () => {
    const base = createInitialState('90d', 6105, 'medium');
    const withTrial: GameState = {
      ...base,
      day: 10,
      wholesaleListings: [
        {
          id: 'ai-old',
          sellerId: 'marco',
          sellerNameAr: 'ماركو',
          sellerNameEn: 'Marco',
          isHuman: false,
          cityId: 'bronx',
          commodityId: 'weed',
          qty: 20,
          purity: 1,
          unitPrice: 40,
          priceTier: 'market',
          createdDay: 5,
          expiresDay: 11,
        },
      ],
      activeTrial: {
        agency: 'police',
        caseStrength: 50,
        bailCost: 5000,
        pleaFine: 0,
        defenseLegalFee: 0,
        acquittalChance: 50,
        defenseWinChance: 0,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 't',
        reasonEn: 't',
      },
    };
    const detained = resolveTrialChoice(withTrial, 'detention');
    expect((detained.nextState.wholesaleListings || []).some((l) => l.id === 'ai-old')).toBe(false);
  });

  it('blocks actions during electionPending & adds audit Suspicion to downgradeFront', () => {
    let s: GameState = {
      ...createInitialState('90d', 6106, 'medium'),
      dirtyCash: 100_000,
      cleanCash: 50_000,
      suspicion: 0,
    };
    s = upgradeFront(s);
    const afterDown = downgradeFront(s);
    expect(afterDown.frontLevel).toBe(0);
    expect(afterDown.suspicion).toBe(8);

    const electionState: GameState = {
      ...s,
      council: { ...s.council, electionPending: true },
    };
    expect(depositChecking(electionState, 10_000)).toBe(electionState);
    expect(openOrUpgradeStashHouse(electionState)).toBe(electionState);
  });

  it('closes Peak Dump Heat bypass & preserves Substitution Bleed across two-pass Thirst decay', () => {
    let s: GameState = {
      ...createInitialState('90d', 6107, 'medium'),
      cityId: 'manhattan',
      dirtyCash: 200_000,
      heat: 0,
    };
    s = openOrUpgradeStashHouse(s);
    const sh = s.stashHouses!.manhattan;
    const primed: GameState = {
      ...s,
      prices: {
        ...s.prices,
        fentanyl: { ...s.prices.fentanyl, price: 6000, demand: 30, maxDemand: 30, thirst: 70 },
      },
      thirst: { manhattan: { fentanyl: 70 } },
      stashHouses: {
        manhattan: {
          ...sh,
          items: { fentanyl: { qty: 20, avgCost: 2000, purity: 1.2, dripEnabled: false } },
        },
      },
    };
    const dumped = peakDumpStash(primed, 'fentanyl');
    expect(dumped.heat).toBeGreaterThan(25);

    const coc = COMMODITIES.find((c) => c.id === 'cocaine')!;
    const sub = COMMODITIES.find(
      (x) => x.category === coc.category && x.id !== coc.id && x.basePrice < coc.basePrice
    )!;
    // Empty rivals & stashHouses isolate Section E (two-pass Thirst decay + Substitution Bleed)
    // from Section D's stochastic Arbitrage Magnet (-24 thirst)
    const bleedState: GameState = {
      ...createInitialState('90d', 6108, 'medium'),
      rivals: [],
      stashHouses: {},
      wholesaleListings: [],
      thirst: { bronx: { cocaine: 75, [sub.id]: 10 } },
    };
    const eco = processLivingEconomyTick(bleedState, 'player', true, false);
    // Pass 1 decays cocaine 75->71 and sub 10->6; Pass 2 bleeds +6 from cocaine (>= 68) onto sub -> 12
    expect(eco.thirst.bronx?.cocaine).toBe(71);
    expect(eco.thirst.bronx?.[sub.id]).toBe(12);
  });

  it('closes Go Dark spam, hot-cargo hiding, and tiny customs bribes on high-value Fentanyl', () => {
    const base = createInitialState('90d', 6109, 'medium');
    const shBase: GameState = {
      ...base,
      heat: 90,
      gang: normalizeGangState({ ...base.gang, hasSafeHouse: true }),
    };

    const heavyPocket: GameState = {
      ...shBase,
      inventory: { weed: { qty: 60, avgCost: 30, purity: 1 } },
    };
    expect(getEffectiveGoDarkDailyCool(shBase)).toBe(HEAT_OPS_CONFIG.goDarkDailyCool);
    expect(getEffectiveGoDarkDailyCool(heavyPocket)).toBe(HEAT_OPS_CONFIG.goDarkDailyCool * 0.5);

    const firstDark = activateGoDark(shBase);
    expect(firstDark.heatOps?.goDarkCooldownUntil).toBe(shBase.day + 10);
    const afterFirst = breakCoverEarly({ ...firstDark, day: firstDark.day + 11, heat: 85 });
    const secondDark = activateGoDark(afterFirst);
    expect(secondDark.heatOps?.goDarkCooldownUntil).toBe(afterFirst.day + 18);

    const cheapCargo: GameState = {
      ...base,
      inventory: { weed: { qty: 10, avgCost: 30, purity: 1 } },
      mapEvents: [],
    };
    const fentCargo: GameState = {
      ...base,
      inventory: { fentanyl: { qty: 50, avgCost: 2200, purity: 1.2 } },
      mapEvents: [],
    };
    expect(getCustomsBribeCost(fentCargo, 'tokyo')).toBeGreaterThan(
      getCustomsBribeCost(cheapCargo, 'tokyo') + 4_000
    );
  });

  it('rebalances Gang wages/upkeep & unlocks real Runner Demand/Customs and Enforcer Deterrence/Immunity/Clout', () => {
    const base = createInitialState('90d', 6110, 'medium');
    expect(GANG_PRICES.driverDailyWage).toBe(250);
    expect(GANG_PRICES.lawyerDailyWage).toBe(450);
    expect(COMBAT_RANKS[0].dailyWage).toBe(75);
    expect(RUNNER_RANKS[0].dailyWage).toBe(50);

    // 12-person mixed endgame squad: Old payroll $10,690/d -> Rebalanced $4,380/d (-59%)
    const crewGang = normalizeGangState({
      ...base.gang,
      runnerUnits: { mules: 2, couriers: 2, lieutenants: 1, capos: 1 },
      combatUnits: { soldiers: 2, sicarios: 2, militia: 1, specops: 1 },
    });
    expect(getGangDailyWages(crewGang)).toBe(4_380);
    expect(getDistributionDemandBoost(crewGang)).toBeGreaterThan(0.4);
    expect(getSyndicateCustomsCover(crewGang)).toBeGreaterThan(0.1);
    expect(getParamilitaryCouncilInfluence(crewGang)).toBeGreaterThanOrEqual(13);
    expect(getActiveRaidDeterrence(700)).toBeGreaterThan(0.15);

    const soloGen = generateCityPrices('tokyo', {}, null, 4242, 'medium', false, {}, [], base.gang);
    const crewGen = generateCityPrices('tokyo', {}, null, 4242, 'medium', false, {}, [], crewGang);
    expect(crewGen.prices.cocaine.maxDemand).toBeGreaterThan(soloGen.prices.cocaine.maxDemand);

    const soloCargo: GameState = { ...base, inventory: { cocaine: { qty: 30, avgCost: 1100, purity: 1 } } };
    const crewCargo: GameState = { ...soloCargo, gang: crewGang };
    expect(getCustomsBribeCost(crewCargo, 'tokyo')).toBeLessThan(getCustomsBribeCost(soloCargo, 'tokyo'));

    let armed: GameState = { ...base, dirtyCash: 100_000, heat: 70 };
    armed = gangAction(armed, 'hire_combat:soldiers');
    armed = gangAction(armed, 'buy_weapon:shotgun_tac');
    const polRaid = { ...createRaidEncounter(armed, 'police', 't', 't'), firefightChance: 100 };
    const won = resolveRaidChoice({ ...armed, activeRaid: polRaid }, 'firefight');
    expect(won.nextState.raidImmunityUntilDay).toBe(armed.day + 3);
    expect(getHeatOpsStatus(won.nextState).tonightRaidChancePct).toBe(0);
  });

  it('reconciles partial-cash daily snapshot cashFactors cleanly & reconciles Rank 10 immediately on Offshore deposit', () => {
    const base = createInitialState('90d', 6111, 'medium');
    const partial: GameState = {
      ...base,
      dirtyCash: 60,
      cleanCash: 0,
      debt: 0,
      frontLevel: 0,
    };
    const next = advanceDays(partial, 1);
    const snap = normalizeLedgerState(next.ledger).dailySnapshots?.[0];
    expect(snap).toBeDefined();
    expect(snap!.cashDelta).toBe(-60);
    const sumActualFactors = snap!.cashFactors
      .filter((f) => f.code !== 'unpaid_shortfall')
      .reduce((s, f) => s + f.val, 0);
    expect(sumActualFactors).toBe(snap!.cashDelta);

    // Satisfy ALL progressive Empire Gates (R1..R9 fighters + R10 10,500 RP, $12M NW, Front Lv.6, 4 Assets)
    // leaving ONLY the Offshore >= $10K gate unmet until depositOffshore executes
    let buildBase: GameState = { ...base, dirtyCash: 20_000_000, debt: 0, frontLevel: 5 };
    for (const bp of ASSET_BLUEPRINTS.slice(0, 4)) {
      buildBase = buildAsset(buildBase, bp.id, bp.idealCities[0]);
    }
    expect(buildBase.assets.length).toBe(4);

    const r10Ready: GameState = {
      ...buildBase,
      dirtyCash: 10_000_000,
      cleanCash: 5_000_000,
      debt: 0,
      frontLevel: 5,
      cargoLevel: 5,
      gang: normalizeGangState({
        ...base.gang,
        combatUnits: { soldiers: 12, sicarios: 6, militia: 4, specops: 2 },
      }),
      bank: { ...base.bank, checking: 3_000_000, offshoreUnlocked: true, offshore: 0 },
      reputation: { ...base.reputation!, rp: 15_000, rank: 9, peakRank: 9, snitchUntilDay: 0 },
    };
    expect(r10Ready.gang.enforcers).toBe(24);
    const afterWire = depositOffshore(r10Ready, 20_000);
    expect(afterWire.bank.offshore).toBeGreaterThanOrEqual(10_000);
    expect(afterWire.reputation?.rank).toBe(10);
  });
});
