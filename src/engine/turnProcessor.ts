import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP, getEffectiveItemMarketCap } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { buildVictoryPresetConfig } from '../data/modes';
import {
  AMMO_DEPOT_UPGRADES,
  ARMORY_UPGRADES,
  CARGO_UPGRADES,
  COMBAT_RANK_MAP,
  DURATION_CONFIGS,
  ENFORCER_TIERS,
  FRONT_UPGRADES,
  GANG_PRICES,
  RUNNER_RANK_MAP,
  RUNNER_TIERS,
  COMBAT_RANKS,
  LIQUIDATION_REFUND_RATE,
  RUNNER_RANKS,
  WEAPON_CATALOG,
  WEAPON_MAP,
  createDefaultGangState,
  deductCombatUnits,
  getActiveRaidDeterrence,
  getDistributionStealthReduction,
  getGangDailyWages,
  getMaxEnforcers,
  getMaxRunners,
  getTotalArsenalAmmo,
  getTotalArsenalWeapons,
  getAmmoSellValue,
  normalizeGangState,
} from '../data/upgrades';
import {
  ASSET_BLUEPRINT_MAP,
  INPUT_CONTRACTS,
  PRODUCTION_METHODS,
  getMaxAssets,
} from '../data/assets';
import {
  CombatRankId,
  CustomVictoryConfig,
  DifficultyLevel,
  DurationMode,
  GameMode,
  GameState,
  VictoryGoalId,
  PagerMessage,
  RunnerRankId,
  WeaponId,
} from './types';
import { nextRand } from './prng';
import {
  applyTradeSaturation,
  calculateCustomsRisk,
  decayAllSaturation,
  decayRouteHeat,
  doesCustomsBribeApply,
  generateCityPrices,
  getCargoCapacity,
  getCargoUsed,
  getCustomsBribeCost,
  getEffectiveBrokerTax,
  getHeatEffects,
  getNetWorth,
  getRouteKey,
  isCrossBorderRoute,
} from './market';
import {
  adjustCityThirst,
  createInitialMarketMakerListings,
  getPrecursorCityPrice,
  processLivingEconomyTick,
} from './economy';
import { processDailyBankTick } from './bank';
import { createRaidEncounter, getActiveFirepower } from './combat';
import {
  addWantedPoints,
  createInitialWanted,
  getAgencySuppression,
  getPlayerWantedStars,
  getWantedHeatSensitivity,
  isWantedNoFlyActive,
  processDailyWantedTick,
} from './wanted';
import {
  createInitialUnderworldRep,
  getPlayerUnderworldAlignment,
  shiftUnderworldRep,
} from './underworld';
import { createInitialBulkMarket, refreshBulkTenders } from './bulkMarket';
import { createInitialSyndicateWorld, processDailySyndicateWorldTick } from './syndicates';
import { createInitialWarfareState, processDailyWarfareTick } from './warfare';
import { evaluateVictoryGoalStatus } from './victory';
import {
  MONOPOLY_CONFIG,
  applyMarketShareGain,
  buildWorldMarketContext,
  createInitialMarketControl,
  getMonopolyPolicySellMultiplier,
  processDailyMonopolyTick,
} from './monopoly';
import {
  createInitialCouncil,
  createInitialRivals,
  processRivalsAndCouncilTurn,
} from './council';
import { getAvailableEnforcers, processDailyAssetsTick } from './assets';
import {
  awardReputation,
  computeTradeProfitRp,
  createInitialReputation,
  getEffectiveGangBonusCost,
  penalizeReputation,
  reconcileReputationRank,
} from './reputation';
import { REPUTATION_CONSTANTS } from '../data/reputation';
import { createInitialLedger, recordDailySnapshot, recordLedger } from './ledger';
import {
  buildDailyCashFactors,
  buildDailyHeatFactors,
  buildTradeBuyFactors,
  buildTradeSellFactors,
  getBankTotal,
  getTotalLiquidAndBank,
} from './ledgerAnalytics';
import {
  createInitialLoanShark,
  getLoanSharkStatus,
  normalizeLoanSharkState,
  onDebtRepaidLoanShark,
  processDebtCollectorTick,
} from './loanShark';
import {
  HEAT_OPS_CONFIG,
  createInitialHeatOps,
  getEffectiveGoDarkDailyCool,
  getPlayerHeatFloor,
  isLayingLow,
  normalizeHeatOpsState,
} from './heatOps';
import {
  createInitialMapEvents,
  getCityCustomsEventModifiers,
  getEffectiveAmmoRestockCost,
  getEffectiveDailyLaunderCap,
  getEffectiveWeaponBuyCost,
  getEffectiveWeaponMaintainCost,
  getEffectiveWeaponSellValue,
  getUnderworldWeaponBuyHeat,
  normalizeMapEvents,
  processGlobalMapEventsTick,
} from './worldEvents';

export function appendLog(
  state: GameState,
  type: PagerMessage['type'],
  textAr: string,
  textEn: string
): GameState {
  const nextSeq = state.logSeq + 1;
  const entry: PagerMessage = {
    id: `log-${state.day}-${nextSeq}`,
    day: state.day,
    type,
    textAr,
    textEn,
  };
  return {
    ...state,
    logSeq: nextSeq,
    pagerLog: [entry, ...state.pagerLog].slice(0, 80),
  };
}

export function createInitialState(
  durationMode: DurationMode = '90d',
  seed: number = Math.floor(Date.now() % 1000000),
  difficulty: DifficultyLevel = 'medium',
  gameMode: GameMode = 'tycoon',
  victoryGoal: VictoryGoalId = 'open',
  customVictory?: CustomVictoryConfig
): GameState {
  const cfg = DURATION_CONFIGS[durationMode];
  const diff = DIFFICULTY_CONFIGS[difficulty];
  const { prices, nextPrng } = generateCityPrices(
    'bronx',
    {},
    null,
    seed,
    difficulty,
    true,
    {}
  );
  const rivals = createInitialRivals(difficulty);
  const syndicateWorld = createInitialSyndicateWorld(rivals, difficulty, seed);
  const marketControl = createInitialMarketControl(rivals);
  const council = createInitialCouncil();
  const mmInit = createInitialMarketMakerListings(rivals, difficulty, nextPrng);

  return {
    seed,
    prngState: mmInit.nextPrng,
    day: 1,
    maxDays: cfg.days,
    durationMode,
    difficulty,
    gameMode,
    victoryGoal: gameMode === 'domination' ? 'open' : victoryGoal,
    customVictory:
      gameMode === 'domination' || victoryGoal === 'open'
        ? undefined
        : customVictory || buildVictoryPresetConfig(victoryGoal, durationMode),
    cityId: 'bronx',

    dirtyCash: diff.startDirtyCash,
    cleanCash: diff.startCleanCash,
    debt: diff.startDebt,
    debtInterestRate: Number(Math.min(0.035, cfg.debtInterest * diff.debtInterestMult).toFixed(4)),

    heat: 5,
    suspicion: 0,
    launderedToday: 0,
    bankDepositedToday: 0,
    hustledToday: false,
    raidImmunityUntilDay: 0,

    frontLevel: 0,
    cargoLevel: 0,

    inventory: {},
    saturation: {},
    thirst: {},
    routeHeat: {},
    prices,

    stashHouses: {},
    wholesaleListings: mmInit.listings,
    cartelPolicy: 'balanced',
    cityCartelPolicies: {},
    marketControl,
    precursors: 0,

    bank: {
      checking: 0,
      offshore: 0,
      offshoreUnlocked: false,
      lastOffshoreInterestDay: 0,
      cds: [],
      bonds: [],
    },
    gang: createDefaultGangState(),
    assets: [],
    rival: {
      name: rivals[0].nameEn,
      cityId: rivals[0].cityId,
      netWorth: rivals[0].netWorth,
      truceDaysLeft: 0,
      lastActionAr: rivals[0].lastActionAr,
      lastActionEn: rivals[0].lastActionEn,
    },
    rivals,
    syndicateWorld,
    warfare: createInitialWarfareState(),
    council,
    reputation: createInitialReputation(),
    loanShark: createInitialLoanShark(),
    ledger: createInitialLedger(),
    heatOps: createInitialHeatOps(),
    wanted: createInitialWanted(),
    underworldRep: createInitialUnderworldRep(),
    bulkMarket: createInitialBulkMarket(),
    mapEvents: createInitialMapEvents(seed),

    activeRaid: null,
    activeTrial: null,
    gameOver: false,
    victory: false,
    endReasonAr: '',
    endReasonEn: '',

    logSeq: 1,
    pagerLog: [
      {
        id: 'log-1-1',
        day: 1,
        type: 'info',
        textAr:
          'أهلاً بك في Black Ledger. ابنِ إمبراطورية أصولك الإنتاجية، وسّع ترسانتك وذخيرتك، ونافس على كرسي العرّاب!',
        textEn:
          'Welcome to Black Ledger. Build your cartel empire, expand your Armory & Ammo Depot, and claim the Godfather seat!',
      },
    ],
  };
}


export function isBankrupt(
  state: GameState,
  actorId: string = 'player'
): boolean {
  if (state.gameOver || state.activeRaid || state.activeTrial) return false;

  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  if (diff.allowStreetHustle) return false;
  if (diff.allowLoanShark) {
    const loanSt = getLoanSharkStatus(state);
    if (loanSt.allowed && state.debt < loanSt.maxDebt) return false;
  }

  // 1. Recoverable cargo inventory
  if (Object.values(state.inventory || {}).some((item) => item && item.qty > 0)) {
    return false;
  }

  // 2. Recoverable bank investments (CDs / Bonds can be broken or sold early)
  if ((state.bank.cds?.length ?? 0) > 0 || (state.bank.bonds?.length ?? 0) > 0) {
    return false;
  }

  // 3. Production assets (can collect output or liquidate)
  if ((state.assets?.length ?? 0) > 0) {
    return false;
  }

  // 4. Stash houses: only recoverable if in current city, has Auto-Drip active, or reachable with current liquid funds
  const liquidPreCheck =
    state.dirtyCash +
    state.cleanCash +
    (state.bank.checking || 0) +
    (state.bank.offshore || 0);
  for (const [shCityId, sh] of Object.entries(state.stashHouses || {})) {
    if (!sh) continue;
    const hasActiveDrip = Object.values(sh.items || {}).some(
      (it) => it && it.qty > 0 && it.dripEnabled
    );
    const shCity = CITY_MAP[shCityId];
    const isLocalSameRegion = !shCity?.isInternational && !CITY_MAP[state.cityId]?.isInternational;
    const reachable =
      shCityId === state.cityId ||
      isLocalSameRegion ||
      (shCity ? liquidPreCheck >= shCity.travelCost : false);
    if (hasActiveDrip || reachable) return false;
  }

  // 4a. Recoverable Chemical Precursors (sellable in port hubs, or free $0 travel to local_docks from local districts)
  if (
    (state.precursors ?? 0) > 0 &&
    (getPrecursorCityPrice(state.cityId) !== null || !CITY_MAP[state.cityId]?.isInternational)
  ) {
    return false;
  }

  // 4b. Liquidatable major upgrades or escape gear (each yields $2,475+ cash)
  const normBankruptGang = normalizeGangState(state.gang);
  if (
    state.frontLevel > 0 ||
    state.cargoLevel > 0 ||
    normBankruptGang.armoryLevel > 0 ||
    normBankruptGang.ammoDepotLevel > 0 ||
    normBankruptGang.hasSafeHouse ||
    normBankruptGang.hasEscapeVehicle
  ) {
    return false;
  }

  // Realizable black-market value of owned weapons & ammo (prevents $15 of leftover bullets masking true bankruptcy)
  let arsenalLiquidationValue = 0;
  for (const w of WEAPON_CATALOG) {
    const st = normBankruptGang.arsenal[w.id];
    if (!st) continue;
    if (st.qty > 0) {
      arsenalLiquidationValue +=
        st.qty * getEffectiveWeaponSellValue(w.id, st.condition, state.cityId, state.cargoLevel);
    }
    if (st.ammo > 0) {
      arsenalLiquidationValue += getAmmoSellValue(w.id, st.ammo);
    }
  }

  // 5. Active wholesale listings owned by the player (can cancel to reclaim goods)
  if (
    (state.wholesaleListings || []).some(
      (l) => l.sellerId === actorId && l.qty > 0
    )
  ) {
    return false;
  }

  // 6. Net positive daily passive income or active Godfather tribute
  const front = FRONT_UPGRADES[state.frontLevel];
  const cargo = CARGO_UPGRADES[state.cargoLevel];
  const stashUpkeep = Object.values(state.stashHouses || {}).reduce(
    (sum, sh) => sum + (sh?.dailyUpkeep || 0),
    0
  );
  const scaledFrontCargoGang =
    Math.round(front.dailyUpkeep * diff.upkeepMult) +
    Math.round(cargo.dailyUpkeep * diff.upkeepMult) +
    Math.round(getGangDailyWages(state.gang) * diff.upkeepMult);
  const totalUpkeep = scaledFrontCargoGang + stashUpkeep;

  if (front.passiveIncome > totalUpkeep) return false;

  if (
    state.council?.godfatherId === actorId &&
    state.day <= (state.council.marketTaxActiveUntil || 0)
  ) {
    return false;
  }

  // 7. Liquid cash across Dirty Cash, Clean Cash, Checking, Offshore & realizable Arsenal resale
  const pocketCash = state.dirtyCash + state.cleanCash + arsenalLiquidationValue;
  const bankReserve = (state.bank.checking || 0) + (state.bank.offshore || 0);
  const totalLiquid = pocketCash + bankReserve;

  if (totalLiquid <= 0) return true;

  // ENG-48: Daily upkeep only drains pocketCash (never bank Checking/Offshore).
  const brokerTax = getEffectiveBrokerTax(state);
  let cheapestBuyPrice = Infinity;
  for (const entry of Object.values(state.prices || {})) {
    if (!entry || (entry.stock ?? 0) <= 0) continue;
    const eff = Math.round(entry.price * (1 + brokerTax));
    if (eff < cheapestBuyPrice) cheapestBuyPrice = eff;
  }

  // P1-09 Fix: Also detect Legendary Financial Zombie when totalLiquid (incl. tiny Checking) cannot buy a single unit OR a travel ticket!
  const netDailyDrain = Math.max(0, totalUpkeep - front.passiveIncome);
  let cheapestTravel = Infinity;
  for (const c of Object.values(CITY_MAP)) {
    if (c.id === state.cityId) continue;
    if (c.unlockMinNetWorth > 0 && totalLiquid < c.unlockMinNetWorth) continue;
    if (c.travelCost < cheapestTravel) cheapestTravel = c.travelCost;
  }
  const hasOffshoreYield = (state.bank.offshore || 0) > 0;
  if (
    cheapestBuyPrice !== Infinity &&
    totalLiquid < cheapestBuyPrice &&
    (totalLiquid < 5 ||
      (bankReserve === 0 && netDailyDrain >= pocketCash) ||
      (!hasOffshoreYield && netDailyDrain >= pocketCash && (totalLiquid < cheapestTravel || totalLiquid < 15)))
  ) {
    return true;
  }

  return false;
}

export function checkBankruptcy(
  state: GameState,
  actorId: string = 'player'
): GameState {
  if (!isBankrupt(state, actorId)) return state;
  return appendLog(
    {
      ...state,
      gameOver: true,
      victory: false,
      activeRaid: null,
      activeTrial: null,
      endReasonAr:
        'إفلاس تام! نفدت أموالك وبضائعك وأصولك بالكامل دون أي مخرج للنجاة في هذا المستوى.',
      endReasonEn:
        'Total Bankruptcy! You ran out of all cash, inventory, and recoverable assets with no bailouts available.',
    },
    'danger',
    'إفلاس تام! انتهت الجولة لعدم وجود أموال أو أصول قابلة للاسترداد.',
    'BANKRUPTCY! Run ended automatically — zero recoverable cash or assets left.'
  );
}

export function surrenderGame(state: GameState): GameState {
  if (state.gameOver) return state;
  return appendLog(
    {
      ...state,
      gameOver: true,
      victory: false,
      activeRaid: null,
      activeTrial: null,
      endReasonAr: 'أعلنت استسلامك وأنهيت الجولة طوعًا.',
      endReasonEn: 'You surrendered and forfeited the run voluntarily.',
    },
    'danger',
    'أعلنت استسلامك وأنهيت الجولة.',
    'You surrendered and forfeited the run.'
  );
}

export function calculateNetWorth(state: GameState, actorId: string = 'player'): number {
  return getNetWorth(state, actorId);
}

/**
 * Heat 3.0 — Operational Noise Engine:
 * 3 realistic trade environments:
 *  - Quiet / Ghost Ops (<=15% city capacity): 0.25x..0.50x (daily cooling absorbs it)
 *  - Medium / Calculated Risk (15%-45%): 0.50x..1.15x
 *  - Loud / City Flood (>45%): up to 2.50x (capped so one deal never teleports Heat to 100%)
 * Wanted Stars amplify street sensitivity (+12%/star) without locking an eternal floor.
 */
export function computeTradeHeatGain(params: {
  qty: number;
  weightPerUnit: number;
  tradeValue: number;
  itemHeatFactor: number;
  cityMarketCapacity: number;
  effectiveItemCap?: number;
  cityPoliceMult: number;
  eventPoliceMult: number;
  diffHeatGainMult: number;
  stealthMult: number;
  wantedStars?: number;
  isSell: boolean;
}): number {
  const cap = Math.max(8, params.effectiveItemCap ?? params.cityMarketCapacity ?? 100);
  const marketShare = params.qty / cap;

  let volumeShock: number;
  if (marketShare <= 0.15) {
    volumeShock = 0.25 + (marketShare / 0.15) * 0.25;
  } else if (marketShare <= 0.45) {
    volumeShock = 0.5 + ((marketShare - 0.15) / 0.3) * 0.65;
  } else {
    volumeShock = Math.min(2.5, 1.15 + ((marketShare - 0.45) / 0.55) * 1.35);
  }

  const baseNoise =
    Math.log10(1 + Math.max(0, params.tradeValue) / 15_000) * (params.isSell ? 2.4 : 1.9) +
    Math.sqrt(Math.max(0, params.qty * params.weightPerUnit)) * (params.isSell ? 0.3 : 0.22);

  const stars = Math.max(0, Math.min(5, Math.floor(params.wantedStars || 0))) as 0 | 1 | 2 | 3 | 4 | 5;
  const wantedSens = getWantedHeatSensitivity(stars);

  const raw =
    baseNoise *
    volumeShock *
    params.itemHeatFactor *
    params.cityPoliceMult *
    params.eventPoliceMult *
    params.diffHeatGainMult *
    wantedSens *
    params.stealthMult;

  const maxSingleTrade = marketShare > 0.6 ? 32 : 22;
  return Math.max(0.1, Math.min(maxSingleTrade, Math.round(raw * 10) / 10));
}

export function buyCommodity(
  state: GameState,
  commodityId: string,
  qty: number,
  actorId: string = 'player'
): GameState {
  const safeQty = Number.isFinite(qty) ? Math.floor(qty) : 0;
  if (safeQty <= 0 || state.activeRaid || state.activeTrial || state.gameOver || state.council?.electionPending || isLayingLow(state)) return state;
  const item = COMMODITY_MAP[commodityId];
  const entry = state.prices[commodityId];
  if (!item || !entry) return state;

  const availableStock = entry.stock ?? 9999;
  const actualQty = Math.min(safeQty, availableStock);
  if (actualQty <= 0) return state;

  // Anti-Exploit (Round 1 P0 #1): Buying from your own Squeezed Monopoly street pays the squeezed street price
  const brokerTax = getEffectiveBrokerTax(state);
  const thirstVal = entry.thirst ?? state.thirst?.[state.cityId]?.[commodityId] ?? 0;
  const buySqueezeMult = Math.max(
    1.0,
    getMonopolyPolicySellMultiplier(state, state.cityId, commodityId, thirstVal, actorId).mult
  );
  const effectiveUnitPrice = Math.round(entry.price * buySqueezeMult * (1 + brokerTax));
  const cost = effectiveUnitPrice * actualQty;

  const cap = getCargoCapacity(state);
  const used = getCargoUsed(state.inventory);
  if (used + actualQty * item.weight > cap + 0.001) return state;

  if (state.dirtyCash + state.cleanCash < cost) return state;
  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  if (dirtyCash >= cost) {
    dirtyCash -= cost;
  } else {
    const rem = cost - dirtyCash;
    dirtyCash = 0;
    cleanCash -= rem;
  }

  const prev = state.inventory[commodityId] || { qty: 0, avgCost: 0, purity: 1 };
  const prevPurity = prev.purity ?? 1;
  const newQty = prev.qty + actualQty;
  const newAvg = Math.round((prev.qty * prev.avgCost + cost) / newQty);
  const newPurity = Number(
    ((prev.qty * prevPurity + actualQty * 1) / newQty).toFixed(3)
  );

  const city = CITY_MAP[state.cityId];
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const stealthMult = 1 - getDistributionStealthReduction(state.gang);

  const evPolMult = getCityCustomsEventModifiers(state.mapEvents, state.cityId).policeMult;
  const itemStockCap = Math.max(
    8,
    entry.maxStock || getEffectiveItemMarketCap(city, commodityId, 'stock')
  );
  const heatGain = computeTradeHeatGain({
    qty: actualQty,
    weightPerUnit: item.weight,
    tradeValue: cost,
    itemHeatFactor: item.heatFactor,
    cityMarketCapacity: city.marketCapacity,
    effectiveItemCap: itemStockCap,
    cityPoliceMult: city.policeMult,
    eventPoliceMult: evPolMult,
    diffHeatGainMult: diff.heatGainMult,
    stealthMult,
    wantedStars: getPlayerWantedStars(state),
    isSell: false,
  });

  const nextSat = applyTradeSaturation(
    state.saturation,
    state.cityId,
    commodityId,
    -actualQty
  );

  const thirstDelta = Math.min(22, (actualQty / itemStockCap) * 18);
  const nextThirst = adjustCityThirst(state.thirst, state.cityId, commodityId, thirstDelta);

  return recordLedger(
    {
      ...state,
      dirtyCash,
      cleanCash,
      heat: Math.min(100, Math.round((state.heat + heatGain) * 10) / 10),
      inventory: {
        ...state.inventory,
        [commodityId]: { qty: newQty, avgCost: newAvg, purity: newPurity },
      },
      prices: {
        ...state.prices,
        [commodityId]: {
          ...entry,
          stock: Math.max(0, availableStock - actualQty),
          thirst: Math.round(nextThirst[state.cityId]?.[commodityId] ?? 0),
        },
      },
      streetBoughtToday: {
        ...(state.streetBoughtToday || {}),
        [commodityId]: (state.streetBoughtToday?.[commodityId] ?? 0) + actualQty,
      },
      saturation: nextSat,
      thirst: nextThirst,
    },
    {
      category: 'trade',
      kind: 'buy',
      cityId: state.cityId,
      itemId: commodityId,
      qty: actualQty,
      unitPrice: effectiveUnitPrice,
      cashDelta: -cost,
      titleAr: `شراء ${actualQty} ${item.nameAr}`,
      titleEn: `Bought ${actualQty}x ${item.nameEn}`,
      detailAr: `${city.nameAr} • $${effectiveUnitPrice.toLocaleString()}/وحدة • الإجمالي -$${cost.toLocaleString()}`,
      detailEn: `${city.nameEn} • $${effectiveUnitPrice.toLocaleString()}/u • Total -$${cost.toLocaleString()}`,
      severity: 'neutral',
      heatDelta: Math.round(heatGain * 10) / 10,
      factors: buildTradeBuyFactors({
        marketPrice: entry.price,
        brokerTaxRate: brokerTax,
        effectiveUnitPrice,
        qty: actualQty,
        totalCost: cost,
        heatGain,
        newAvgCost: newAvg,
      }),
    },
    { totalTradeCost: cost }
  );
}

export function sellCommodity(
  state: GameState,
  commodityId: string,
  qty: number,
  actorId: string = 'player'
): GameState {
  const safeQty = Number.isFinite(qty) ? Math.floor(qty) : 0;
  if (safeQty <= 0 || state.activeRaid || state.activeTrial || state.gameOver || state.council?.electionPending || isLayingLow(state)) return state;
  const item = COMMODITY_MAP[commodityId];
  const owned = state.inventory[commodityId];
  const entry = state.prices[commodityId];
  if (!item || !owned || !entry) return state;

  const availableDemand = entry.demand ?? 9999;
  const actualQty = Math.min(safeQty, owned.qty, availableDemand);
  if (actualQty <= 0) return state;

  const brokerTax = getEffectiveBrokerTax(state);
  const purityMult = owned.purity ?? 1;
  const thirstVal = entry.thirst ?? state.thirst?.[state.cityId]?.[commodityId] ?? 0;
  const monEval = getMonopolyPolicySellMultiplier(
    state,
    state.cityId,
    commodityId,
    thirstVal,
    actorId
  );
  const policyMult = monEval.mult;

  const effectiveUnitPrice = Math.max(
    1,
    Math.round(entry.price * purityMult * policyMult * (1 - brokerTax))
  );
  const revenue = effectiveUnitPrice * actualQty;

  const remaining = owned.qty - actualQty;
  const nextInv = { ...state.inventory };
  if (remaining <= 0) {
    delete nextInv[commodityId];
  } else {
    nextInv[commodityId] = { ...owned, qty: remaining };
  }

  const city = CITY_MAP[state.cityId];
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const stealthMult = 1 - getDistributionStealthReduction(state.gang);

  const evPolMult = getCityCustomsEventModifiers(state.mapEvents, state.cityId).policeMult;
  const itemDemandCap = Math.max(
    8,
    entry.maxDemand || getEffectiveItemMarketCap(city, commodityId, 'demand')
  );
  const heatGain = computeTradeHeatGain({
    qty: actualQty,
    weightPerUnit: item.weight,
    tradeValue: revenue,
    itemHeatFactor: item.heatFactor,
    cityMarketCapacity: city.marketCapacity,
    effectiveItemCap: itemDemandCap,
    cityPoliceMult: city.policeMult,
    eventPoliceMult: evPolMult,
    diffHeatGainMult: diff.heatGainMult,
    stealthMult,
    wantedStars: getPlayerWantedStars(state),
    isSell: true,
  });

  const nextSat = applyTradeSaturation(
    state.saturation,
    state.cityId,
    commodityId,
    actualQty
  );

  const thirstRelief = -Math.min(28, (actualQty / itemDemandCap) * 20);
  const nextThirst = adjustCityThirst(
    state.thirst,
    state.cityId,
    commodityId,
    thirstRelief
  );

  // Phase 3 + P1-02 Anti-Exploit: Strictly proportional Market Share (zero 0.5% per-click floor so 1u split-sale spamming cannot mint instant monopolies!)
  const rawShareGain =
    Math.min(14, (actualQty / Math.max(8, itemDemandCap)) * 12) *
    (monEval.policy === 'undercut' ? MONOPOLY_CONFIG.undercutShareMult : 1.0);
  const nextMarketControl = applyMarketShareGain(
    state.marketControl,
    state.cityId,
    commodityId,
    actorId,
    rawShareGain
  );

  let nextState: GameState = {
    ...state,
    dirtyCash: state.dirtyCash + revenue,
    heat: Math.min(100, Math.round((state.heat + heatGain) * 10) / 10),
    inventory: nextInv,
    prices: {
      ...state.prices,
      [commodityId]: {
        ...entry,
        demand: Math.max(0, availableDemand - actualQty),
        thirst: Math.round(nextThirst[state.cityId]?.[commodityId] ?? 0),
      },
    },
    saturation: nextSat,
    thirst: nextThirst,
    marketControl: nextMarketControl,
  };

  const realizedProfit = (effectiveUnitPrice - owned.avgCost) * actualQty;
  const tradeRp = computeTradeProfitRp(realizedProfit, purityMult);
  if (tradeRp > 0) {
    nextState = awardReputation(
      nextState,
      tradeRp,
      `صفقة مربحة (${item.nameAr})`,
      `Profitable sale (${item.nameEn})`,
      { isTradeProfit: true, actorId }
    );
  }
  if (purityMult >= 1.2 && realizedProfit > 0) {
    nextState = awardReputation(
      nextState,
      40,
      'إنجاز: أول صفقة بضاعة فائقة النقاء (1.2x+)',
      'Milestone: First high-purity (1.2x+) sale',
      { milestoneKey: 'pure_sale', actorId }
    );
  }

  if (realizedProfit >= 2000 && revenue > 0 && realizedProfit / revenue >= 0.15) {
    const uwGain = purityMult >= 1.15 ? 18 : 10;
    nextState = shiftUnderworldRep(
      nextState,
      uwGain,
      `صفقة تجارية نظيفة وموثوقة (${item.nameAr})`,
      `Clean reliable trade (${item.nameEn})`
    );
  }

  return recordLedger(
    nextState,
    {
      category: 'trade',
      kind: 'sell',
      cityId: state.cityId,
      itemId: commodityId,
      qty: actualQty,
      unitPrice: effectiveUnitPrice,
      cashDelta: revenue,
      profit: realizedProfit,
      titleAr: `بيع ${actualQty} ${item.nameAr}`,
      titleEn: `Sold ${actualQty}x ${item.nameEn}`,
      detailAr: `${city.nameAr} • $${effectiveUnitPrice.toLocaleString()}/وحدة (متوسط $${owned.avgCost.toLocaleString()}) • صافي: ${realizedProfit === 0 ? '$0' : realizedProfit > 0 ? `+$${realizedProfit.toLocaleString()}` : `-$${Math.abs(realizedProfit).toLocaleString()}`}`,
      detailEn: `${city.nameEn} • $${effectiveUnitPrice.toLocaleString()}/u (avg $${owned.avgCost.toLocaleString()}) • P&L: ${realizedProfit === 0 ? '$0' : realizedProfit > 0 ? `+$${realizedProfit.toLocaleString()}` : `-$${Math.abs(realizedProfit).toLocaleString()}`}`,
      severity: realizedProfit >= 0 ? 'positive' : 'warn',
      heatDelta: Math.round(heatGain * 10) / 10,
      ...(tradeRp > 0 ? { rpDelta: tradeRp } : {}),
      factors: buildTradeSellFactors({
        marketPrice: entry.price,
        purityMult,
        policyMult,
        brokerTaxRate: brokerTax,
        effectiveUnitPrice,
        avgCost: owned.avgCost,
        qty: actualQty,
        revenue,
        realizedProfit,
        heatGain,
        tradeRp,
      }),
    },
    {
      totalTradeRevenue: revenue,
      totalRealizedProfit: realizedProfit,
    }
  );
}

/**
 * Tactical Custom Cargo Dump:
 * Discards a chosen quantity of a pocket commodity for $0 cash.
 * Does NOT lower global Heat (anti-exploit), but immediately lowers carried weight,
 * cross-border customs risk, border bribe cost, and arrest seizure value.
 */
export function dumpCargo(
  state: GameState,
  commodityId: string,
  qty: number,
  actorId: string = 'player'
): GameState {
  if (!Number.isFinite(qty) || qty <= 0 || state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return state;
  }
  const item = COMMODITY_MAP[commodityId];
  const owned = state.inventory[commodityId];
  if (!item || !owned || owned.qty <= 0) return state;

  const dumpQty = Math.floor(Math.min(qty, owned.qty));
  if (dumpQty <= 0) return state;

  const remaining = owned.qty - dumpQty;
  const nextInv = { ...state.inventory };
  if (remaining <= 0) {
    delete nextInv[commodityId];
  } else {
    nextInv[commodityId] = { ...owned, qty: remaining };
  }

  const bookLoss = Math.round(dumpQty * owned.avgCost);
  const weightFreed = Math.round(dumpQty * item.weight * 100) / 100;

  let next = appendLog(
    { ...state, inventory: nextInv },
    'warn',
    `تخلصت من ${dumpQty} ${item.nameAr} (-${weightFreed}w) لتخفيف خطر الجمارك والمضبوطات.`,
    `Dumped ${dumpQty}x ${item.nameEn} (-${weightFreed}w) to reduce customs & seizure exposure.`
  );

  next = recordLedger(
    next,
    {
      category: 'trade',
      kind: 'dump_cargo',
      cityId: state.cityId,
      itemId: commodityId,
      qty: dumpQty,
      unitPrice: owned.avgCost,
      profit: bookLoss > 0 ? -bookLoss : undefined,
      titleAr: `التخلص من بضاعة: ${dumpQty} ${item.nameAr}`,
      titleEn: `Dumped Cargo: ${dumpQty}x ${item.nameEn}`,
      detailAr: `تحرير ${weightFreed}w • خسارة دفترية ${bookLoss > 0 ? `-$${bookLoss.toLocaleString()}` : '$0'} (بدون خفض Heat)`,
      detailEn: `Freed ${weightFreed}w • Book loss ${bookLoss > 0 ? `-$${bookLoss.toLocaleString()}` : '$0'} (Heat unchanged)`,
      severity: 'warn',
    },
    {
      totalCargoDumpedUnits: dumpQty,
    }
  );

  return checkBankruptcy(next, actorId);
}

export function payDebt(
  state: GameState,
  amount: number,
  actorId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || !Number.isFinite(amount) || amount <= 0) return state;
  const totalCash = state.dirtyCash + state.cleanCash;
  const amt = Math.floor(Math.min(amount, state.debt, totalCash));
  if (amt <= 0) return state;

  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  if (dirtyCash >= amt) {
    dirtyCash -= amt;
  } else {
    const rem = amt - dirtyCash;
    dirtyCash = 0;
    cleanCash -= rem;
  }

  const prevLoanShark = normalizeLoanSharkState(state.loanShark);
  const nextDebt = state.debt - amt;
  const nextLoanShark = onDebtRepaidLoanShark(state, amt, nextDebt);
  let next = appendLog(
    { ...state, dirtyCash, cleanCash, debt: nextDebt, loanShark: nextLoanShark },
    'success',
    `سددت $${amt.toLocaleString()} من الدين.`,
    `Paid $${amt.toLocaleString()} toward your debt.`
  );
  next = recordLedger(
    next,
    {
      category: 'finance',
      kind: 'pay_debt',
      cityId: state.cityId,
      cashDelta: -amt,
      debtDelta: -amt,
      titleAr: `سداد دين (-$${amt.toLocaleString()})`,
      titleEn: `Debt Repayment (-$${amt.toLocaleString()})`,
      detailAr: `الدين المتبقي: $${nextDebt.toLocaleString()}`,
      detailEn: `Remaining Debt: $${nextDebt.toLocaleString()}`,
      severity: nextDebt === 0 ? 'positive' : 'neutral',
    },
    { totalDebtPaid: amt }
  );
  if (state.debt > 0 && nextDebt === 0) {
    next = awardReputation(
      next,
      65,
      'إنجاز: سداد كامل الديون والتحرر المالي',
      'Milestone: Cleared all Debt completely',
      { milestoneKey: 'debt_free', actorId }
    );
    if (prevLoanShark.loansTaken > 0) {
      next = shiftUnderworldRep(
        next,
        30,
        'سداد كامل قرض المرابي بكلمة شرف',
        'Honored full Loan Shark debt payoff'
      );
    }
  }
  return checkBankruptcy(next, actorId);
}

export function takeEmergencyLoan(state: GameState): GameState {
  const status = getLoanSharkStatus(state);
  if (!status.eligible) {
    return state;
  }

  const prevLs = normalizeLoanSharkState(state.loanShark);
  const loanAmount = status.loanAmount;
  const debtAdded = status.debtAdded;
  const feePct = Math.round(status.feeRate * 100);
  const nextCollectorDue =
    prevLs.collectorDueDay > state.day
      ? prevLs.collectorDueDay
      : state.day + status.graceDays;

  let loaned = appendLog(
    {
      ...state,
      dirtyCash: state.dirtyCash + loanAmount,
      debt: state.debt + debtAdded,
      heat: Math.min(100, state.heat + 5),
      loanShark: {
        ...prevLs,
        loansTaken: prevLs.loansTaken + 1,
        lastLoanDay: state.day,
        collectorDueDay: nextCollectorDue,
      },
    },
    'warn',
    `اقترضت $${loanAmount.toLocaleString()} من المرابي (عمولة +${feePct}% = +$${debtAdded.toLocaleString()} دين • مهلة المحصّلين: ${status.graceDays} يوم).`,
    `Borrowed $${loanAmount.toLocaleString()} from Loan Shark (+${feePct}% fee = +$${debtAdded.toLocaleString()} debt • Collector grace: ${status.graceDays}d).`
  );

  loaned = recordLedger(
    loaned,
    {
      category: 'finance',
      kind: 'loan_shark',
      cityId: state.cityId,
      cashDelta: loanAmount,
      debtDelta: debtAdded,
      titleAr: `قرض مرابي (+$${loanAmount.toLocaleString()})`,
      titleEn: `Loan Shark Borrow (+$${loanAmount.toLocaleString()})`,
      detailAr: `عمولة +${feePct}% (+$${debtAdded.toLocaleString()} للدين) • مهلة المحصّلين حتى يوم ${nextCollectorDue}`,
      detailEn: `+${feePct}% fee (+$${debtAdded.toLocaleString()} debt) • Collectors due Day ${nextCollectorDue}`,
      severity: 'warn',
    },
    { totalLoansBorrowed: loanAmount }
  );

  return penalizeReputation(loaned, {
    flatPenalty: REPUTATION_CONSTANTS.loanSharkRpPenalty,
    reasonAr: 'الاقتراض من المرابي يضعف هيبتك',
    reasonEn: 'Borrowed from Loan Shark',
  });
}

export function doStreetHustle(state: GameState): GameState {
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  if (
    !diff.allowStreetHustle ||
    state.hustledToday ||
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending ||
    isLayingLow(state)
  ) {
    return state;
  }
  const totalLiquidFunds =
    state.dirtyCash + state.cleanCash + (state.bank.checking || 0) + (state.bank.offshore || 0);
  const invCount = Object.values(state.inventory || {}).filter((x) => x && x.qty > 0).length;
  const hasAssetsOrStash =
    (state.assets?.length ?? 0) > 0 ||
    Object.values(state.stashHouses || {}).some((h) =>
      Object.values(h?.items || {}).some((it) => it && it.qty > 0)
    );
  if (totalLiquidFunds >= 500 || invCount > 0 || hasAssetsOrStash) return state;

  const payout = 1000;
  const hustled = appendLog(
    {
      ...state,
      dirtyCash: state.dirtyCash + payout,
      heat: Math.min(100, Math.round((state.heat + 15) * 10) / 10),
      hustledToday: true,
    },
    'warn',
    `نفذت شغلانة شارع سريعة وكسبت $${payout.toLocaleString()} (+15% Heat).`,
    `Pulled a quick Street Hustle for $${payout.toLocaleString()} (+15% Heat).`
  );
  return recordLedger(hustled, {
    category: 'finance',
    kind: 'street_hustle',
    cityId: state.cityId,
    cashDelta: payout,
    titleAr: `شغلانة شارع طارئة (+$${payout.toLocaleString()})`,
    titleEn: `Emergency Street Hustle (+$${payout.toLocaleString()})`,
    detailAr: 'دخل كاش قذر طارئ (+15% Heat)',
    detailEn: 'Emergency dirty cash (+15% Heat)',
    severity: 'warn',
  });
}

export function launderMoney(state: GameState, amount: number): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending || !Number.isFinite(amount) || amount <= 0) return state;
  const amt = Math.floor(Math.min(amount, state.dirtyCash));
  if (amt <= 0) return state;

  const front = FRONT_UPGRADES[state.frontLevel];
  const effectiveCap = getEffectiveDailyLaunderCap(state);
  const citySuspMult = CITY_MAP[state.cityId]?.traits?.launderSuspMult ?? 1.0;
  const netClean = Math.round(amt * (1 - front.feeRate));
  const nextLaunderedToday = state.launderedToday + amt;

  const diffSuspMult = DIFFICULTY_CONFIGS[state.difficulty || 'medium'].suspicionMult;
  let suspicionGain = 0;
  if (nextLaunderedToday > effectiveCap) {
    const excessRatio = (nextLaunderedToday - effectiveCap) / Math.max(1, effectiveCap);
    suspicionGain = Math.round((8 + excessRatio * 28) * citySuspMult * diffSuspMult);
  }

  let next: GameState = {
    ...state,
    dirtyCash: state.dirtyCash - amt,
    cleanCash: state.cleanCash + netClean,
    launderedToday: nextLaunderedToday,
    suspicion: Math.min(100, state.suspicion + suspicionGain),
  };

  if (suspicionGain > 0) {
    next = appendLog(
      next,
      'warn',
      `تجاوزت السعة الآمنة للغسيل اليوم! ارتفع الشك المالي (+${suspicionGain}%).`,
      `Exceeded safe daily laundering cap! Audit suspicion rose (+${suspicionGain}%).`
    );
  }
  const launderFee = amt - netClean;
  return recordLedger(
    next,
    {
      category: 'finance',
      kind: 'launder',
      cityId: state.cityId,
      cashDelta: launderFee > 0 ? -launderFee : undefined,
      titleAr: `غسيل أموال ($${amt.toLocaleString()} ← $${netClean.toLocaleString()} نضيف)`,
      titleEn: `Laundered $${amt.toLocaleString()} → $${netClean.toLocaleString()} Clean`,
      detailAr: `عمولة الواجهة (${Math.round(front.feeRate * 100)}%): ${launderFee > 0 ? `-$${launderFee.toLocaleString()}` : '$0'}${suspicionGain > 0 ? ` • +${suspicionGain}% شك` : ''}`,
      detailEn: `Front fee (${Math.round(front.feeRate * 100)}%): ${launderFee > 0 ? `-$${launderFee.toLocaleString()}` : '$0'}${suspicionGain > 0 ? ` • +${suspicionGain}% Suspicion` : ''}`,
      severity: suspicionGain > 0 ? 'warn' : 'neutral',
    },
    { totalLaunderFees: launderFee }
  );
}

export function upgradeFront(state: GameState): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  const nextLvl = state.frontLevel + 1;
  const target = FRONT_UPGRADES[nextLvl];
  if (!target) return state;

  const paid = spendCash(state, target.cost, true);
  if (!paid) return state;

  const next = appendLog(
    { ...paid, frontLevel: nextLvl },
    'success',
    `تم تطوير الواجهة الشرعية إلى: ${target.nameAr}!`,
    `Upgraded Legal Front to: ${target.nameEn}!`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'upgrade_front',
    cityId: state.cityId,
    cashDelta: -target.cost,
    titleAr: `ترقية الواجهة الشرعية: ${target.nameAr}`,
    titleEn: `Upgraded Legal Front: ${target.nameEn}`,
    detailAr: `سقف الغسيل $${target.dailyCap.toLocaleString()}/يوم • دخل نضيف +$${target.passiveIncome.toLocaleString()}/يوم`,
    detailEn: `Safe cap $${target.dailyCap.toLocaleString()}/d • Clean income +$${target.passiveIncome.toLocaleString()}/d`,
    severity: 'positive',
  });
}

export function upgradeCargo(state: GameState): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  const nextLvl = state.cargoLevel + 1;
  const target = CARGO_UPGRADES[nextLvl];
  if (!target) return state;

  const paid = spendCash(state, target.cost, true);
  if (!paid) return state;

  const next = appendLog(
    { ...paid, cargoLevel: nextLvl },
    'success',
    `تم تطوير اللوجستيات إلى: ${target.nameAr} (سعة ${target.capacity}).`,
    `Upgraded Logistics to: ${target.nameEn} (${target.capacity} capacity).`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'upgrade_cargo',
    cityId: state.cityId,
    cashDelta: -target.cost,
    titleAr: `ترقية اللوجستيات: ${target.nameAr}`,
    titleEn: `Upgraded Cargo Fleet: ${target.nameEn}`,
    detailAr: `السعة الجديدة: ${target.capacity}w`,
    detailEn: `New capacity: ${target.capacity}w`,
    severity: 'positive',
  });
}


export function getFrontDowngradeStatus(state: GameState): {
  eligible: boolean;
  refund: number;
  targetLevel: number;
  reasonAr: string;
  reasonEn: string;
} {
  if (state.frontLevel <= 0) {
    return { eligible: false, refund: 0, targetLevel: 0, reasonAr: '', reasonEn: '' };
  }
  const prevLvl = state.frontLevel - 1;
  const curFront = FRONT_UPGRADES[state.frontLevel];
  const refund = Math.round(curFront.cost * LIQUIDATION_REFUND_RATE);

  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: 'مغلق أثناء الأزمات أو الانتخابات.',
      reasonEn: 'Blocked during active crisis or election.',
    };
  }

  const assets = state.assets || [];
  const nextAssetCap = getMaxAssets(prevLvl);
  if (assets.length > nextAssetCap) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `لديك ${assets.length} منشآت، والحد الأقصى لـ Lv.${prevLvl + 1} هو ${nextAssetCap}. صفِّ منشأة أولاً.`,
      reasonEn: `You own ${assets.length} facilities; Front Lv.${prevLvl + 1} cap is ${nextAssetCap}. Liquidate first.`,
    };
  }

  for (const a of assets) {
    const bp = ASSET_BLUEPRINT_MAP[a.typeId];
    const mCfg = PRODUCTION_METHODS[a.method];
    const cCfg = INPUT_CONTRACTS[a.inputContract];
    if (
      (bp && bp.unlockFrontLevel > prevLvl) ||
      (mCfg && mCfg.minFrontLevel > prevLvl) ||
      (cCfg && cCfg.minFrontLevel > prevLvl)
    ) {
      return {
        eligible: false,
        refund,
        targetLevel: prevLvl,
        reasonAr: `أحد مصانعك (أو أسلوبه/عقده) يتطلب واجهة Lv.${state.frontLevel + 1}. عدّله أو صفّه أولاً.`,
        reasonEn: `An active facility (or its method/contract) requires Front Lv.${state.frontLevel + 1}. Adjust or liquidate first.`,
      };
    }
  }

  const norm = normalizeGangState(state.gang);
  const nextEnfCap = getMaxEnforcers(prevLvl);
  if (norm.enforcers > nextEnfCap) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `لديك ${norm.enforcers} مقاتل، وحد Lv.${prevLvl + 1} هو ${nextEnfCap}. سرّح الزيادة أولاً.`,
      reasonEn: `You have ${norm.enforcers} fighters; Front Lv.${prevLvl + 1} cap is ${nextEnfCap}. Dismiss excess first.`,
    };
  }

  for (const r of COMBAT_RANKS) {
    if (norm.combatUnits[r.id] > 0 && r.minFrontLevel > prevLvl) {
      return {
        eligible: false,
        refund,
        targetLevel: prevLvl,
        reasonAr: `رتبة ${r.nameAr} تتطلب واجهة Lv.${r.minFrontLevel + 1}. سرّحهم أولاً.`,
        reasonEn: `${r.nameEn} require Front Lv.${r.minFrontLevel + 1}. Dismiss them first.`,
      };
    }
  }

  return { eligible: true, refund, targetLevel: prevLvl, reasonAr: '', reasonEn: '' };
}

export function downgradeFront(state: GameState): GameState {
  const st = getFrontDowngradeStatus(state);
  if (!st.eligible) return state;

  const prev = FRONT_UPGRADES[st.targetLevel];
  const sold = FRONT_UPGRADES[state.frontLevel];
  // Selling a legitimate business front credits Clean Cash, but leaves a +8% IRS audit trail (closes 0-suspicion cap bypass)
  const suspGain = 8;
  const nextSusp = Math.min(100, Math.round((state.suspicion + suspGain) * 10) / 10);
  const actualSuspDelta = Math.round((nextSusp - state.suspicion) * 10) / 10;
  const next = appendLog(
    {
      ...state,
      cleanCash: state.cleanCash + st.refund,
      suspicion: nextSusp,
      frontLevel: st.targetLevel,
    },
    'info',
    `بعت/خفّضت الواجهة الشرعية (${sold.nameAr} ← ${prev.nameAr}) واسترددت +$${st.refund.toLocaleString()} كاش نضيف (+${suspGain}% شك ضريبي).`,
    `Downgraded Legal Front (${sold.nameEn} → ${prev.nameEn}) for +$${st.refund.toLocaleString()} Clean Cash (+${suspGain}% Audit Suspicion).`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'downgrade_front',
    cityId: state.cityId,
    cashDelta: st.refund,
    suspicionDelta: actualSuspDelta > 0 ? actualSuspDelta : undefined,
    titleAr: `تخفيض الواجهة الشرعية: ${prev.nameAr}`,
    titleEn: `Downgraded Legal Front: ${prev.nameEn}`,
    detailAr: `تصفية 55% إلى الكاش النظيف: +$${st.refund.toLocaleString()} • أثر ضريبي +${suspGain}% شك`,
    detailEn: `55% sale to Clean Cash: +$${st.refund.toLocaleString()} • +${suspGain}% audit trail`,
    severity: 'neutral',
  });
}

export function getCargoDowngradeStatus(state: GameState): {
  eligible: boolean;
  refund: number;
  targetLevel: number;
  reasonAr: string;
  reasonEn: string;
} {
  if (state.cargoLevel <= 0) {
    return { eligible: false, refund: 0, targetLevel: 0, reasonAr: '', reasonEn: '' };
  }
  const prevLvl = state.cargoLevel - 1;
  const curCargo = CARGO_UPGRADES[state.cargoLevel];
  const refund = Math.round(curCargo.cost * LIQUIDATION_REFUND_RATE);

  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: 'مغلق أثناء الأزمات أو الانتخابات.',
      reasonEn: 'Blocked during active crisis or election.',
    };
  }

  const usedCargo = getCargoUsed(state.inventory);
  const nextCap = getCargoCapacity({ ...state, cargoLevel: prevLvl });
  if (usedCargo > nextCap) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `حمولة جيبك (${usedCargo}w) تتجاوز السعة الجديدة (${nextCap}w). خفّف الشحنة أولاً.`,
      reasonEn: `Pocket cargo (${usedCargo}w) exceeds downgraded cap (${nextCap}w). Unload cargo first.`,
    };
  }

  const norm = normalizeGangState(state.gang);
  const nextRunCap = getMaxRunners(prevLvl);
  if (norm.runners > nextRunCap) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `لديك ${norm.runners} موزّع، وحد Lv.${prevLvl + 1} هو ${nextRunCap}. سرّح الزيادة أولاً.`,
      reasonEn: `You have ${norm.runners} distributors; Cargo Lv.${prevLvl + 1} cap is ${nextRunCap}. Dismiss excess first.`,
    };
  }

  for (const r of RUNNER_RANKS) {
    if (norm.runnerUnits[r.id] > 0 && r.minCargoLevel > prevLvl) {
      return {
        eligible: false,
        refund,
        targetLevel: prevLvl,
        reasonAr: `رتبة ${r.nameAr} تتطلب أسطول شحن Lv.${r.minCargoLevel + 1}. سرّحهم أولاً.`,
        reasonEn: `${r.nameEn} require Cargo Lv.${r.minCargoLevel + 1}. Dismiss them first.`,
      };
    }
  }

  return { eligible: true, refund, targetLevel: prevLvl, reasonAr: '', reasonEn: '' };
}

export function downgradeCargo(state: GameState): GameState {
  const st = getCargoDowngradeStatus(state);
  if (!st.eligible) return state;

  const prev = CARGO_UPGRADES[st.targetLevel];
  const sold = CARGO_UPGRADES[state.cargoLevel];
  const next = appendLog(
    {
      ...state,
      dirtyCash: state.dirtyCash + st.refund,
      cargoLevel: st.targetLevel,
    },
    'info',
    `بعت/خفّضت أسطول الشحن (${sold.nameAr} ← ${prev.nameAr}) واسترددت +$${st.refund.toLocaleString()}.`,
    `Downgraded Cargo Fleet (${sold.nameEn} → ${prev.nameEn}) for +$${st.refund.toLocaleString()}.`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'downgrade_cargo',
    cityId: state.cityId,
    cashDelta: st.refund,
    titleAr: `تخفيض أسطول الشحن: ${prev.nameAr}`,
    titleEn: `Downgraded Cargo Fleet: ${prev.nameEn}`,
    detailAr: `تصفية 55%: +$${st.refund.toLocaleString()} • السعة ${prev.capacity}w • التشغيل $${prev.dailyUpkeep.toLocaleString()}/يوم`,
    detailEn: `55% sale: +$${st.refund.toLocaleString()} • ${prev.capacity}w cap • upkeep $${prev.dailyUpkeep.toLocaleString()}/d`,
    severity: 'neutral',
  });
}

export function getArmoryDowngradeStatus(state: GameState): {
  eligible: boolean;
  refund: number;
  targetLevel: number;
  reasonAr: string;
  reasonEn: string;
} {
  const norm = normalizeGangState(state.gang);
  if (norm.armoryLevel <= 0) {
    return { eligible: false, refund: 0, targetLevel: 0, reasonAr: '', reasonEn: '' };
  }
  const prevLvl = norm.armoryLevel - 1;
  const cur = ARMORY_UPGRADES[norm.armoryLevel];
  const prev = ARMORY_UPGRADES[prevLvl];
  const refund = Math.round(cur.cost * LIQUIDATION_REFUND_RATE);

  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return { eligible: false, refund, targetLevel: prevLvl, reasonAr: 'مغلق أثناء الأزمات أو الانتخابات.', reasonEn: 'Blocked during crisis or election.' };
  }

  const usedWeapons = getTotalArsenalWeapons(norm.arsenal);
  if (usedWeapons > prev.weaponCapacity) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `لديك ${usedWeapons} سلاح وسعة Lv.${prevLvl + 1} هي ${prev.weaponCapacity}. بِع الزيادة أولاً.`,
      reasonEn: `You own ${usedWeapons} guns; Armory Lv.${prevLvl + 1} holds ${prev.weaponCapacity}. Sell excess first.`,
    };
  }

  for (const w of WEAPON_CATALOG) {
    if ((norm.arsenal[w.id]?.qty ?? 0) > 0 && w.tier > prev.maxWeaponTier) {
      return {
        eligible: false,
        refund,
        targetLevel: prevLvl,
        reasonAr: `تملك ${w.nameAr} (T${w.tier}) ويتطلب مخزن Lv.${norm.armoryLevel + 1}. بِعه أولاً.`,
        reasonEn: `You still own ${w.nameEn} (T${w.tier}). Sell high-tier guns first.`,
      };
    }
  }

  return { eligible: true, refund, targetLevel: prevLvl, reasonAr: '', reasonEn: '' };
}

export function getAmmoDepotDowngradeStatus(state: GameState): {
  eligible: boolean;
  refund: number;
  targetLevel: number;
  reasonAr: string;
  reasonEn: string;
} {
  const norm = normalizeGangState(state.gang);
  if (norm.ammoDepotLevel <= 0) {
    return { eligible: false, refund: 0, targetLevel: 0, reasonAr: '', reasonEn: '' };
  }
  const prevLvl = norm.ammoDepotLevel - 1;
  const cur = AMMO_DEPOT_UPGRADES[norm.ammoDepotLevel];
  const prev = AMMO_DEPOT_UPGRADES[prevLvl];
  const refund = Math.round(cur.cost * LIQUIDATION_REFUND_RATE);

  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) {
    return { eligible: false, refund, targetLevel: prevLvl, reasonAr: 'مغلق أثناء الأزمات أو الانتخابات.', reasonEn: 'Blocked during crisis or election.' };
  }

  const usedAmmo = getTotalArsenalAmmo(norm.arsenal);
  if (usedAmmo > prev.ammoCapacity) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `الذخيرة الحالية (${usedAmmo}) تتجاوز سعة Lv.${prevLvl + 1} (${prev.ammoCapacity}). بِع الفائض أولاً.`,
      reasonEn: `Current ammo (${usedAmmo}) exceeds Depot Lv.${prevLvl + 1} cap (${prev.ammoCapacity}). Sell excess first.`,
    };
  }

  return { eligible: true, refund, targetLevel: prevLvl, reasonAr: '', reasonEn: '' };
}

export function spendCash(
  state: GameState,
  cost: number,
  allowChecking: boolean = false
): GameState | null {
  if (!Number.isFinite(cost) || cost < 0) return null;
  const cleanCost = Math.round(cost);
  const available =
    state.dirtyCash + state.cleanCash + (allowChecking ? state.bank.checking : 0);
  if (available < cleanCost) return null;

  let rem = cleanCost;
  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  let checking = state.bank.checking;

  if (dirtyCash >= rem) {
    dirtyCash -= rem;
    rem = 0;
  } else {
    rem -= dirtyCash;
    dirtyCash = 0;
  }

  if (rem > 0) {
    if (cleanCash >= rem) {
      cleanCash -= rem;
      rem = 0;
    } else {
      rem -= cleanCash;
      cleanCash = 0;
    }
  }

  if (rem > 0 && allowChecking) {
    checking = Math.max(0, checking - rem);
  }

  return {
    ...state,
    dirtyCash,
    cleanCash,
    bank: { ...state.bank, checking },
  };
}

export type GangActionType =
  | 'hire_runner'
  | 'hire_enforcer'
  | `hire_combat:${CombatRankId}`
  | `dismiss_combat:${CombatRankId}`
  | `hire_runner_rank:${RunnerRankId}`
  | `dismiss_runner:${RunnerRankId}`
  | 'upgrade_runner_tier'
  | 'downgrade_runner_tier'
  | 'upgrade_enforcer_tier'
  | 'downgrade_enforcer_tier'
  | 'upgrade_armory'
  | 'downgrade_armory'
  | 'upgrade_ammo_depot'
  | 'downgrade_ammo_depot'
  | 'hire_driver'
  | 'fire_driver'
  | 'hire_lawyer'
  | 'fire_lawyer'
  | 'pay_bonus'
  | 'buy_light'
  | 'buy_medium'
  | 'buy_heavy'
  | `buy_weapon:${WeaponId}`
  | `sell_weapon:${WeaponId}`
  | `restock_ammo:${WeaponId}`
  | `sell_ammo:${WeaponId}`
  | `maintain_weapon:${WeaponId}`
  | 'restock_all_ammo'
  | 'maintain_all_weapons'
  | 'buy_safehouse'
  | 'sell_safehouse'
  | 'buy_passport'
  | 'buy_vehicle'
  | 'sell_vehicle';

export function gangAction(state: GameState, action: GangActionType, actorId: string = 'player'): GameState {
  const result = executeGangAction(state, action, actorId);
  if (result === state) return state;

  const prevFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const nextFunds = result.dirtyCash + result.cleanCash + result.bank.checking;
  const netDelta = nextFunds - prevFunds; // negative = spent, positive = sold/refunded, 0 = dismissal
  const spent = Math.max(0, -netDelta);
  const earned = Math.max(0, netDelta);

  let titleAr = 'عملية عصابة وتسليح';
  let titleEn = 'Syndicate Operation';
  let detailAr =
    earned > 0
      ? `تصفية واسترداد: +$${earned.toLocaleString()}`
      : spent > 0
      ? `المصروف: -$${spent.toLocaleString()}`
      : 'إعادة هيكلة وخفض مصاريف التشغيل اليومية';
  let detailEn =
    earned > 0
      ? `Liquidation proceeds: +$${earned.toLocaleString()}`
      : spent > 0
      ? `Cost: -$${spent.toLocaleString()}`
      : 'Restructured crew & lowered daily payroll';

  if (action === 'hire_enforcer' || action.startsWith('hire_combat:')) {
    const rankId = (action === 'hire_enforcer' ? 'soldiers' : action.slice('hire_combat:'.length)) as CombatRankId;
    const cfg = COMBAT_RANK_MAP[rankId];
    titleAr = `تجنيد مقاتل: ${cfg?.nameAr || rankId}`;
    titleEn = `Recruited Fighter: ${cfg?.nameEn || rankId}`;
  } else if (action === 'hire_runner' || action.startsWith('hire_runner_rank:')) {
    const rankId = (action === 'hire_runner' ? 'mules' : action.slice('hire_runner_rank:'.length)) as RunnerRankId;
    const cfg = RUNNER_RANK_MAP[rankId];
    titleAr = `تجنيد موزّع: ${cfg?.nameAr || rankId}`;
    titleEn = `Recruited Distributor: ${cfg?.nameEn || rankId}`;
  } else if (action === 'buy_light' || action === 'buy_medium' || action === 'buy_heavy' || action.startsWith('buy_weapon:')) {
    const wId = (
      action === 'buy_light'
        ? 'pistol_9mm'
        : action === 'buy_medium'
        ? 'smg_mp5'
        : action === 'buy_heavy'
        ? 'rifle_ak'
        : action.slice('buy_weapon:'.length)
    ) as WeaponId;
    const w = WEAPON_MAP[wId];
    titleAr = `شراء سلاح: ${w?.nameAr || wId}`;
    titleEn = `Bought Weapon: ${w?.nameEn || wId}`;
  } else if (action.startsWith('restock_ammo:')) {
    const wId = action.slice('restock_ammo:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    titleAr = `شراء ذخيرة: ${w?.nameAr || wId}`;
    titleEn = `Restocked Ammo: ${w?.nameEn || wId}`;
  } else if (action === 'restock_all_ammo') {
    titleAr = 'تعبئة شاملة لكل الذخيرة';
    titleEn = 'Bulk Ammo Restock (All Weapons)';
  } else if (action.startsWith('maintain_weapon:')) {
    const wId = action.slice('maintain_weapon:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    titleAr = `صيانة سلاح: ${w?.nameAr || wId}`;
    titleEn = `Weapon Maintenance: ${w?.nameEn || wId}`;
  } else if (action === 'maintain_all_weapons') {
    titleAr = 'صيانة شاملة لكل الترسانة';
    titleEn = 'Full Arsenal Maintenance';
  } else if (action === 'upgrade_armory') {
    titleAr = 'توسعة مخزن السلاح (Armory)';
    titleEn = 'Expanded Syndicate Armory';
  } else if (action === 'upgrade_ammo_depot') {
    titleAr = 'توسعة مخزن الذخيرة (Ammo Depot)';
    titleEn = 'Expanded Ammo Depot';
  } else if (action === 'upgrade_enforcer_tier') {
    titleAr = 'ترقية عقيدة الجناح القتالي';
    titleEn = 'Upgraded Paramilitary Doctrine';
  } else if (action === 'upgrade_runner_tier') {
    titleAr = 'ترقية عقيدة شبكة التوزيع';
    titleEn = 'Upgraded Distribution Doctrine';
  } else if (action === 'hire_driver') {
    titleAr = 'تعيين سائق هروب محترف';
    titleEn = 'Hired Getaway Driver';
  } else if (action === 'hire_lawyer') {
    titleAr = 'التعاقد مع محامي فاسد';
    titleEn = 'Retained Corrupt Lawyer';
  } else if (action === 'pay_bonus') {
    titleAr = 'توزيع مكافآت ولاء العصابة (+20%)';
    titleEn = 'Paid Syndicate Loyalty Bonuses (+20%)';
  } else if (action === 'buy_safehouse') {
    titleAr = 'شراء مخبأ سري (+15% هروب)';
    titleEn = 'Bought Safe House (+15% Escape)';
  } else if (action === 'buy_passport') {
    titleAr = 'شراء جواز سفر مزوّر';
    titleEn = 'Bought Fake Passport';
  } else if (action === 'buy_vehicle') {
    titleAr = 'شراء مركبة هروب (+13% هروب)';
    titleEn = 'Bought Escape Vehicle (+13% Escape)';
  } else if (action.startsWith('dismiss_combat:')) {
    const rankId = action.slice('dismiss_combat:'.length) as CombatRankId;
    const cfg = COMBAT_RANK_MAP[rankId];
    titleAr = `تسريح مقاتل: ${cfg?.nameAr || rankId}`;
    titleEn = `Dismissed Fighter: ${cfg?.nameEn || rankId}`;
    detailAr = 'توقف الراتب اليومي (-2 ولاء)';
    detailEn = 'Daily wage stopped (-2 Loyalty)';
  } else if (action.startsWith('dismiss_runner:')) {
    const rankId = action.slice('dismiss_runner:'.length) as RunnerRankId;
    const cfg = RUNNER_RANK_MAP[rankId];
    titleAr = `تسريح موزّع: ${cfg?.nameAr || rankId}`;
    titleEn = `Dismissed Distributor: ${cfg?.nameEn || rankId}`;
    detailAr = 'توقف الراتب اليومي (-2 ولاء)';
    detailEn = 'Daily wage stopped (-2 Loyalty)';
  } else if (action === 'downgrade_enforcer_tier') {
    titleAr = 'تخفيض عقيدة الجناح القتالي';
    titleEn = 'Stepped Down Paramilitary Doctrine';
    detailAr = 'خفض الأجر الإضافي اليومي (-3 ولاء)';
    detailEn = 'Reduced extra daily wages (-3 Loyalty)';
  } else if (action === 'downgrade_runner_tier') {
    titleAr = 'تخفيض عقيدة شبكة التوزيع';
    titleEn = 'Stepped Down Distribution Doctrine';
    detailAr = 'خفض الأجر الإضافي اليومي (-3 ولاء)';
    detailEn = 'Reduced extra daily wages (-3 Loyalty)';
  } else if (action === 'downgrade_armory') {
    titleAr = 'تخفيض مخزن السلاح (Armory)';
    titleEn = 'Downgraded Syndicate Armory';
  } else if (action === 'downgrade_ammo_depot') {
    titleAr = 'تخفيض مخزن الذخيرة (Ammo Depot)';
    titleEn = 'Downgraded Ammo Depot';
  } else if (action.startsWith('sell_weapon:')) {
    const wId = action.slice('sell_weapon:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    titleAr = `بيع سلاح: ${w?.nameAr || wId}`;
    titleEn = `Sold Weapon: ${w?.nameEn || wId}`;
  } else if (action.startsWith('sell_ammo:')) {
    const wId = action.slice('sell_ammo:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    titleAr = `بيع ذخيرة: ${w?.nameAr || wId}`;
    titleEn = `Sold Ammo: ${w?.nameEn || wId}`;
  } else if (action === 'fire_driver') {
    titleAr = 'إنهاء عقد سائق الهروب';
    titleEn = 'Dismissed Getaway Driver';
    detailAr = `توفير $${GANG_PRICES.driverDailyWage}/يوم (-5 ولاء)`;
    detailEn = `Saved $${GANG_PRICES.driverDailyWage}/d (-5 Loyalty)`;
  } else if (action === 'fire_lawyer') {
    titleAr = 'إنهاء عقد المحامي الفاسد';
    titleEn = 'Dismissed Corrupt Lawyer';
    detailAr = `توفير $${GANG_PRICES.lawyerDailyWage}/يوم (-5 ولاء)`;
    detailEn = `Saved $${GANG_PRICES.lawyerDailyWage}/d (-5 Loyalty)`;
  } else if (action === 'sell_safehouse') {
    titleAr = 'بيع المخبأ السري (55%)';
    titleEn = 'Sold Safe House (55%)';
  } else if (action === 'sell_vehicle') {
    titleAr = 'بيع مركبة الهروب (55%)';
    titleEn = 'Sold Escape Vehicle (55%)';
  }

  const gangHeatDelta = Math.round((result.heat - state.heat) * 10) / 10;
  const gangLoyaltyDelta = Math.round(result.gang.loyalty - state.gang.loyalty);
  const recorded = recordLedger(
    result,
    {
      category: 'gang',
      kind: `gang_${action.split(':')[0]}`,
      cityId: result.cityId,
      cashDelta: netDelta,
      ...(gangHeatDelta !== 0 ? { heatDelta: gangHeatDelta } : {}),
      ...(gangLoyaltyDelta !== 0 ? { loyaltyDelta: gangLoyaltyDelta } : {}),
      titleAr,
      titleEn,
      detailAr,
      detailEn,
      severity: earned > 0 ? 'positive' : 'neutral',
    },
    spent > 0 ? { totalGangSpend: spent } : undefined
  );
  return spent > 0 ? checkBankruptcy(recorded, actorId) : recorded;
}

function executeGangAction(state: GameState, action: GangActionType, actorId: string = 'player'): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial || state.council?.electionPending) return state;
  if (
    isLayingLow(state) &&
    (action.startsWith('buy_') ||
      action.startsWith('hire_') ||
      action.startsWith('restock_') ||
      action.startsWith('sell_weapon:') ||
      action.startsWith('sell_ammo:'))
  ) {
    return state;
  }

  const norm = normalizeGangState(state.gang);
  const maxRunners = getMaxRunners(state.cargoLevel);
  const maxEnforcers = getMaxEnforcers(state.frontLevel);
  const armory = ARMORY_UPGRADES[norm.armoryLevel];
  const ammoDepot = AMMO_DEPOT_UPGRADES[norm.ammoDepotLevel];

  // Legacy aliases mapped cleanly (avoid double-logging via executeGangAction)
  if (action === 'hire_runner') {
    return executeGangAction(state, 'hire_runner_rank:mules');
  }
  if (action === 'hire_enforcer') {
    return executeGangAction(state, 'hire_combat:soldiers');
  }
  if (action === 'buy_light') {
    return executeGangAction(state, 'buy_weapon:pistol_9mm');
  }
  if (action === 'buy_medium') {
    return executeGangAction(state, 'buy_weapon:smg_mp5');
  }
  if (action === 'buy_heavy') {
    return executeGangAction(state, 'buy_weapon:rifle_ak');
  }

  // 1. Hire Hierarchical Combat Units
  if (action.startsWith('hire_combat:')) {
    const rankId = action.slice('hire_combat:'.length) as CombatRankId;
    const cfg = COMBAT_RANK_MAP[rankId];
    if (!cfg || state.frontLevel < cfg.minFrontLevel) return state;
    if (norm.enforcers >= maxEnforcers) return state;

    const uwDisc = getPlayerUnderworldAlignment(state).combatHireDiscount;
    const effectiveHireCost = Math.max(500, Math.round(cfg.hireCost * (1 - uwDisc)));
    const paid = spendCash(state, effectiveHireCost, true);
    if (!paid) return state;

    const nextGang = normalizeGangState({
      ...norm,
      combatUnits: {
        ...norm.combatUnits,
        [rankId]: norm.combatUnits[rankId] + 1,
      },
    });
    return appendLog(
      { ...paid, gang: nextGang },
      'success',
      `تم تجنيد ${cfg.nameAr} (${nextGang.enforcers}/${maxEnforcers}).`,
      `Recruited ${cfg.nameEn} (${nextGang.enforcers}/${maxEnforcers}).`
    );
  }

  // 2. Hire Hierarchical Distribution Units
  if (action.startsWith('hire_runner_rank:')) {
    const rankId = action.slice('hire_runner_rank:'.length) as RunnerRankId;
    const cfg = RUNNER_RANK_MAP[rankId];
    if (!cfg || state.cargoLevel < cfg.minCargoLevel) return state;
    if (norm.runners >= maxRunners) return state;

    const paid = spendCash(state, cfg.hireCost, true);
    if (!paid) return state;

    const nextGang = normalizeGangState({
      ...norm,
      runnerUnits: {
        ...norm.runnerUnits,
        [rankId]: norm.runnerUnits[rankId] + 1,
      },
    });
    return appendLog(
      { ...paid, gang: nextGang },
      'success',
      `تم تجنيد ${cfg.nameAr} (${nextGang.runners}/${maxRunners}).`,
      `Recruited ${cfg.nameEn} (${nextGang.runners}/${maxRunners}).`
    );
  }

  // 3. Upgrade Division Doctrine Tiers
  if (action === 'upgrade_runner_tier') {
    const nextTier = RUNNER_TIERS[norm.runnerTier];
    if (!nextTier) return state;
    const paid = spendCash(state, nextTier.cost, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, runnerTier: nextTier.tier }) },
      'success',
      `تمت ترقية عقيدة شبكة التوزيع إلى: ${nextTier.nameAr} (${nextTier.multiplier}x)!`,
      `Upgraded Distribution Division to Tier ${nextTier.tier}: ${nextTier.nameEn} (${nextTier.multiplier}x)!`
    );
  }

  if (action === 'upgrade_enforcer_tier') {
    const nextTier = ENFORCER_TIERS[norm.enforcerTier];
    if (!nextTier) return state;
    const paid = spendCash(state, nextTier.cost, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, enforcerTier: nextTier.tier }) },
      'success',
      `تمت ترقية عقيدة الجناح القتالي إلى: ${nextTier.nameAr} (${nextTier.multiplier}x قوة نارية)!`,
      `Upgraded Paramilitary Division to Tier ${nextTier.tier}: ${nextTier.nameEn} (${nextTier.multiplier}x firepower)!`
    );
  }

  // 4. Upgrade Armory (Weapons Storage) & Ammo Depot (Cheaper Munitions Storage)
  if (action === 'upgrade_armory') {
    const nextArmory = ARMORY_UPGRADES[norm.armoryLevel + 1];
    if (!nextArmory) return state;
    const paid = spendCash(state, nextArmory.cost, true);
    if (!paid) return state;
    return appendLog(
      {
        ...paid,
        gang: normalizeGangState({ ...norm, armoryLevel: nextArmory.level }),
      },
      'success',
      `تم توسيع مخزن السلاح إلى: ${nextArmory.nameAr} (سعة ${nextArmory.weaponCapacity} سلاح)!`,
      `Expanded Armory to: ${nextArmory.nameEn} (${nextArmory.weaponCapacity} weapon cap)!`
    );
  }

  if (action === 'upgrade_ammo_depot') {
    const nextDepot = AMMO_DEPOT_UPGRADES[norm.ammoDepotLevel + 1];
    if (!nextDepot) return state;
    const paid = spendCash(state, nextDepot.cost, true);
    if (!paid) return state;
    return appendLog(
      {
        ...paid,
        gang: normalizeGangState({ ...norm, ammoDepotLevel: nextDepot.level }),
      },
      'success',
      `تم توسيع مخزن الذخيرة إلى: ${nextDepot.nameAr} (سعة ${nextDepot.ammoCapacity} مخزن)!`,
      `Expanded Ammo Depot to: ${nextDepot.nameEn} (${nextDepot.ammoCapacity} ammo cap)!`
    );
  }

  // 5. Buy Weapon (Stored in Armory + includes starter ammo if Ammo Depot has room)
  if (action.startsWith('buy_weapon:')) {
    const wId = action.slice('buy_weapon:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    if (!w || w.tier > armory.maxWeaponTier) return state;

    const usedWeapons = getTotalArsenalWeapons(norm.arsenal);
    if (usedWeapons >= armory.weaponCapacity) return state;

    const unitBuyCost = getEffectiveWeaponBuyCost(wId, state.cityId, state.cargoLevel);
    const paid = spendCash(state, unitBuyCost, true);
    if (!paid) return state;

    const prev = norm.arsenal[wId];
    const newQty = prev.qty + 1;
    const nextCond =
      prev.qty === 0 ? 100 : Math.min(100, Math.round((prev.condition * prev.qty + 100) / newQty));

    const usedAmmo = getTotalArsenalAmmo(norm.arsenal);
    const freeAmmoSpace = Math.max(0, ammoDepot.ammoCapacity - usedAmmo);
    const starterAmmo = Math.min(freeAmmoSpace, w.ammoPerFight * 2);
    const armsSmuggleHeat = getUnderworldWeaponBuyHeat(wId, state.cityId, state.cargoLevel);

    const nextGang = normalizeGangState({
      ...norm,
      arsenal: {
        ...norm.arsenal,
        [wId]: {
          qty: newQty,
          ammo: prev.ammo + starterAmmo,
          condition: nextCond,
        },
      },
    });
    return {
      ...paid,
      heat:
        armsSmuggleHeat > 0
          ? Math.min(100, Math.round((paid.heat + armsSmuggleHeat) * 10) / 10)
          : paid.heat,
      gang: nextGang,
    };
  }

  // 6. Restock Ammo for Specific Weapon
  if (action.startsWith('restock_ammo:')) {
    const wId = action.slice('restock_ammo:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    if (!w) return state;

    const usedAmmo = getTotalArsenalAmmo(norm.arsenal);
    const freeSpace = Math.max(0, ammoDepot.ammoCapacity - usedAmmo);
    if (freeSpace <= 0) return state;

    const addAmt = Math.min(w.ammoPackSize, freeSpace);
    const packCost = getEffectiveAmmoRestockCost(wId, norm.ammoDepotLevel, state.cityId, state.cargoLevel);
    const cost = Math.max(20, Math.round((packCost * addAmt) / w.ammoPackSize));

    const paid = spendCash(state, cost, true);
    if (!paid) return state;

    const prev = norm.arsenal[wId];
    const nextGang = normalizeGangState({
      ...norm,
      arsenal: {
        ...norm.arsenal,
        [wId]: { ...prev, ammo: prev.ammo + addAmt },
      },
    });
    return { ...paid, gang: nextGang };
  }

  // 7. Restock All Owned Weapons
  if (action === 'restock_all_ammo') {
    let freeSpace = Math.max(0, ammoDepot.ammoCapacity - getTotalArsenalAmmo(norm.arsenal));
    if (freeSpace <= 0) return state;

    const nextArsenal = { ...norm.arsenal };
    let totalCost = 0;
    let totalAdded = 0;

    const desc = [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower);
    for (const w of desc) {
      const st = norm.arsenal[w.id];
      if (!st || st.qty <= 0 || freeSpace <= 0) continue;
      const targetAmmo = st.qty * w.ammoPerFight * 3;
      const needed = Math.max(0, targetAmmo - st.ammo);
      const add = Math.min(needed, freeSpace);
      if (add <= 0) continue;

      const unitPrice = getEffectiveAmmoRestockCost(w.id, norm.ammoDepotLevel, state.cityId, state.cargoLevel) / w.ammoPackSize;
      totalCost += Math.round(add * unitPrice);
      totalAdded += add;
      freeSpace -= add;
      nextArsenal[w.id] = { ...st, ammo: st.ammo + add };
    }

    if (totalAdded <= 0 || totalCost <= 0) return state;
    const paid = spendCash(state, totalCost, true);
    if (!paid) return state;

    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, arsenal: nextArsenal }) },
      'success',
      `تمت تعبئة الذخيرة بالكامل (+${totalAdded} مخزن مقابل $${totalCost.toLocaleString()}).`,
      `Restocked all weapon ammo (+${totalAdded} rounds for $${totalCost.toLocaleString()}).`
    );
  }

  // 8. Maintain Specific Weapon
  if (action.startsWith('maintain_weapon:')) {
    const wId = action.slice('maintain_weapon:'.length) as WeaponId;
    const st = norm.arsenal[wId];
    if (!st || st.qty <= 0 || st.condition >= 100) return state;

    const cost = getEffectiveWeaponMaintainCost(wId, st, norm.armoryLevel, state.cityId);
    const paid = spendCash(state, cost, true);
    if (!paid) return state;

    const nextGang = normalizeGangState({
      ...norm,
      arsenal: {
        ...norm.arsenal,
        [wId]: { ...st, condition: 100 },
      },
    });
    return appendLog(
      { ...paid, gang: nextGang },
      'success',
      `تمت صيانة ${WEAPON_MAP[wId].nameAr} بالكامل (100% مقابل $${cost.toLocaleString()}).`,
      `Fully maintained ${WEAPON_MAP[wId].nameEn} (100% for $${cost.toLocaleString()}).`
    );
  }

  // 9. Maintain All Weapons
  if (action === 'maintain_all_weapons') {
    const nextArsenal = { ...norm.arsenal };
    let totalCost = 0;

    for (const w of WEAPON_CATALOG) {
      const st = norm.arsenal[w.id];
      if (!st || st.qty <= 0 || st.condition >= 100) continue;
      totalCost += getEffectiveWeaponMaintainCost(w.id, st, norm.armoryLevel, state.cityId);
      nextArsenal[w.id] = { ...st, condition: 100 };
    }

    if (totalCost <= 0) return state;
    const paid = spendCash(state, totalCost, true);
    if (!paid) return state;

    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, arsenal: nextArsenal }) },
      'success',
      `تمت صيانة كامل الترسانة إلى 100% مقابل $${totalCost.toLocaleString()}.`,
      `Maintained entire arsenal to 100% condition for $${totalCost.toLocaleString()}.`
    );
  }

  // 10. Specialists & Escape Gear
  if (action === 'hire_driver' && !norm.hasDriver) {
    const paid = spendCash(state, GANG_PRICES.driverHire, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, hasDriver: true }) },
      'success',
      'تم تعيين سائق هروب محترف (+22% فرصة نجاة).',
      'Hired a Getaway Driver (+22% escape odds).'
    );
  }

  if (action === 'hire_lawyer' && !norm.hasLawyer) {
    const paid = spendCash(state, GANG_PRICES.lawyerHire, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: normalizeGangState({ ...norm, hasLawyer: true }) },
      'success',
      'تم التعاقد مع محامي فاسد (يقلل الغرامات ويدافع عنك في المحكمة الفيدرالية).',
      'Retained a Corrupt Lawyer (reduces fines & strengthens Police/FBI legal defense).'
    );
  }

  // 11. Loyalty Bonus — strictly blocked at 100% & scales with Wealth + Payroll!
  if (action === 'pay_bonus') {
    if (norm.loyalty >= 100) return state;
    const cost = getEffectiveGangBonusCost(norm, getNetWorth(state, actorId), state, actorId);
    const paid = spendCash(state, cost, true);
    if (!paid) return state;
    return appendLog(
      {
        ...paid,
        gang: normalizeGangState({
          ...norm,
          loyalty: Math.min(100, norm.loyalty + 20),
        }),
      },
      'success',
      `وزعت مكافآت كارتيل ($${cost.toLocaleString()}) وارتفع ولاء العصابة إلى ${Math.min(
        100,
        norm.loyalty + 20
      )}%.`,
      `Paid syndicate bonuses ($${cost.toLocaleString()}); loyalty rose to ${Math.min(
        100,
        norm.loyalty + 20
      )}%.`
    );
  }

  if (action === 'buy_safehouse' && !norm.hasSafeHouse) {
    const paid = spendCash(state, GANG_PRICES.safeHouseCost, true);
    if (!paid) return state;
    return { ...paid, gang: normalizeGangState({ ...norm, hasSafeHouse: true }) };
  }

  if (action === 'buy_passport' && !norm.hasFakePassport) {
    const paid = spendCash(state, GANG_PRICES.fakePassportCost, true);
    if (!paid) return state;
    return { ...paid, gang: normalizeGangState({ ...norm, hasFakePassport: true }) };
  }

  if (action === 'buy_vehicle' && !norm.hasEscapeVehicle) {
    const paid = spendCash(state, GANG_PRICES.escapeVehicleCost, true);
    if (!paid) return state;
    return { ...paid, gang: normalizeGangState({ ...norm, hasEscapeVehicle: true }) };
  }

  // 12. Dismiss Combat / Runner Personnel ($0 refund, immediate wage stop, -2 Loyalty)
  if (action.startsWith('dismiss_combat:')) {
    const rankId = action.slice('dismiss_combat:'.length) as CombatRankId;
    const cfg = COMBAT_RANK_MAP[rankId];
    if (!cfg || norm.combatUnits[rankId] <= 0) return state;
    // Guard: cannot dismiss if all combat fighters are currently garrisoned at assets
    if (getAvailableEnforcers(state) <= 0) return state;

    const nextGang = normalizeGangState({
      ...norm,
      loyalty: Math.max(0, norm.loyalty - 2),
      combatUnits: {
        ...norm.combatUnits,
        [rankId]: norm.combatUnits[rankId] - 1,
      },
    });
    return appendLog(
      { ...state, gang: nextGang },
      'info',
      `سرّحت عنصرًا من ${cfg.nameAr} (توقف الراتب اليومي، -2 ولاء).`,
      `Dismissed 1 ${cfg.nameEn} (daily wage stopped, -2 Loyalty).`
    );
  }

  if (action.startsWith('dismiss_runner:')) {
    const rankId = action.slice('dismiss_runner:'.length) as RunnerRankId;
    const cfg = RUNNER_RANK_MAP[rankId];
    if (!cfg || norm.runnerUnits[rankId] <= 0) return state;

    const candidateGang = normalizeGangState({
      ...norm,
      loyalty: Math.max(0, norm.loyalty - 2),
      runnerUnits: {
        ...norm.runnerUnits,
        [rankId]: norm.runnerUnits[rankId] - 1,
      },
    });
    // Guard: cannot drop cargo capacity below currently carried inventory weight
    const usedCargo = getCargoUsed(state.inventory);
    const nextCap = getCargoCapacity({ ...state, gang: candidateGang });
    if (usedCargo > nextCap) return state;

    return appendLog(
      { ...state, gang: candidateGang },
      'info',
      `سرّحت عنصرًا من ${cfg.nameAr} (توقف الراتب اليومي، -2 ولاء).`,
      `Dismissed 1 ${cfg.nameEn} (daily wage stopped, -2 Loyalty).`
    );
  }

  // 13. Step Down Division Doctrines ($0 refund, cuts extra per-member daily wage, -3 Loyalty)
  if (action === 'downgrade_enforcer_tier') {
    if (norm.enforcerTier <= 1) return state;
    const prevTier = ENFORCER_TIERS[norm.enforcerTier - 2];
    return appendLog(
      {
        ...state,
        gang: normalizeGangState({
          ...norm,
          enforcerTier: prevTier.tier,
          loyalty: Math.max(0, norm.loyalty - 3),
        }),
      },
      'info',
      `خفّضت عقيدة الجناح القتالي إلى Tier ${prevTier.tier}: ${prevTier.nameAr} (تقليص مصاريف الأجور).`,
      `Stepped down Paramilitary Doctrine to Tier ${prevTier.tier}: ${prevTier.nameEn}.`
    );
  }

  if (action === 'downgrade_runner_tier') {
    if (norm.runnerTier <= 1) return state;
    const prevTier = RUNNER_TIERS[norm.runnerTier - 2];
    const candidateGang = normalizeGangState({
      ...norm,
      runnerTier: prevTier.tier,
      loyalty: Math.max(0, norm.loyalty - 3),
    });
    if (getCargoUsed(state.inventory) > getCargoCapacity({ ...state, gang: candidateGang })) {
      return state;
    }
    return appendLog(
      { ...state, gang: candidateGang },
      'info',
      `خفّضت عقيدة شبكة التوزيع إلى Tier ${prevTier.tier}: ${prevTier.nameAr} (تقليص مصاريف الأجور).`,
      `Stepped down Distribution Doctrine to Tier ${prevTier.tier}: ${prevTier.nameEn}.`
    );
  }

  // 14. Downgrade Armory & Ammo Depot (55% liquidation refund, strictly guarded)
  if (action === 'downgrade_armory') {
    const st = getArmoryDowngradeStatus(state);
    if (!st.eligible) return state;
    const prevArmory = ARMORY_UPGRADES[st.targetLevel];
    return appendLog(
      {
        ...state,
        dirtyCash: state.dirtyCash + st.refund,
        gang: normalizeGangState({ ...norm, armoryLevel: st.targetLevel }),
      },
      'info',
      `خفّضت مخزن السلاح إلى: ${prevArmory.nameAr} واسترددت +$${st.refund.toLocaleString()}.`,
      `Downgraded Armory to ${prevArmory.nameEn} for +$${st.refund.toLocaleString()}.`
    );
  }

  if (action === 'downgrade_ammo_depot') {
    const st = getAmmoDepotDowngradeStatus(state);
    if (!st.eligible) return state;
    const prevDepot = AMMO_DEPOT_UPGRADES[st.targetLevel];
    return appendLog(
      {
        ...state,
        dirtyCash: state.dirtyCash + st.refund,
        gang: normalizeGangState({ ...norm, ammoDepotLevel: st.targetLevel }),
      },
      'info',
      `خفّضت مخزن الذخيرة إلى: ${prevDepot.nameAr} واسترددت +$${st.refund.toLocaleString()}.`,
      `Downgraded Ammo Depot to ${prevDepot.nameEn} for +$${st.refund.toLocaleString()}.`
    );
  }

  // 15. Sell Weapons (55% * condition) & Sell Ammo (45% base pack price)
  if (action.startsWith('sell_weapon:')) {
    const wId = action.slice('sell_weapon:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    const st = norm.arsenal[wId];
    if (!w || !st || st.qty <= 0) return state;

    const proceeds = getEffectiveWeaponSellValue(wId, st.condition, state.cityId, state.cargoLevel);
    const nextQty = st.qty - 1;
    const nextGang = normalizeGangState({
      ...norm,
      arsenal: {
        ...norm.arsenal,
        [wId]: {
          ...st,
          qty: nextQty,
          condition: nextQty === 0 ? 100 : st.condition,
        },
      },
    });
    return appendLog(
      { ...state, dirtyCash: state.dirtyCash + proceeds, gang: nextGang },
      'info',
      `بعت قطعة ${w.nameAr} في السوق السوداء مقابل +$${proceeds.toLocaleString()}.`,
      `Sold 1x ${w.nameEn} on the black market for +$${proceeds.toLocaleString()}.`
    );
  }

  if (action.startsWith('sell_ammo:')) {
    const wId = action.slice('sell_ammo:'.length) as WeaponId;
    const w = WEAPON_MAP[wId];
    const st = norm.arsenal[wId];
    if (!w || !st || st.ammo <= 0) return state;

    const soldAmt = Math.min(w.ammoPackSize, st.ammo);
    const proceeds = getAmmoSellValue(wId, soldAmt);
    const nextGang = normalizeGangState({
      ...norm,
      arsenal: {
        ...norm.arsenal,
        [wId]: { ...st, ammo: st.ammo - soldAmt },
      },
    });
    return { ...state, dirtyCash: state.dirtyCash + proceeds, gang: nextGang };
  }

  // 16. Fire Specialists & Sell Escape Gear (Safe House guarded against Go Dark!)
  if (action === 'fire_driver' && norm.hasDriver) {
    return appendLog(
      {
        ...state,
        gang: normalizeGangState({
          ...norm,
          hasDriver: false,
          loyalty: Math.max(0, norm.loyalty - 5),
        }),
      },
      'info',
      `أنهيت عقد سائق الهروب (توفير $${GANG_PRICES.driverDailyWage}/يوم، -5 ولاء).`,
      `Dismissed Getaway Driver (saved $${GANG_PRICES.driverDailyWage}/d, -5 Loyalty).`
    );
  }

  if (action === 'fire_lawyer' && norm.hasLawyer) {
    return appendLog(
      {
        ...state,
        gang: normalizeGangState({
          ...norm,
          hasLawyer: false,
          loyalty: Math.max(0, norm.loyalty - 5),
        }),
      },
      'info',
      `أنهيت عقد المحامي الفاسد (توفير $${GANG_PRICES.lawyerDailyWage}/يوم، -5 ولاء).`,
      `Dismissed Corrupt Lawyer (saved $${GANG_PRICES.lawyerDailyWage}/d, -5 Loyalty).`
    );
  }

  if (action === 'sell_safehouse' && norm.hasSafeHouse) {
    if (isLayingLow(state)) return state;
    const proceeds = Math.round(GANG_PRICES.safeHouseCost * LIQUIDATION_REFUND_RATE);
    return appendLog(
      {
        ...state,
        dirtyCash: state.dirtyCash + proceeds,
        gang: normalizeGangState({ ...norm, hasSafeHouse: false }),
      },
      'info',
      `بعت المخبأ السري (55%) مقابل +$${proceeds.toLocaleString()}.`,
      `Liquidated Safe House (55%) for +$${proceeds.toLocaleString()}.`
    );
  }

  if (action === 'sell_vehicle' && norm.hasEscapeVehicle) {
    const proceeds = Math.round(GANG_PRICES.escapeVehicleCost * LIQUIDATION_REFUND_RATE);
    return appendLog(
      {
        ...state,
        dirtyCash: state.dirtyCash + proceeds,
        gang: normalizeGangState({ ...norm, hasEscapeVehicle: false }),
      },
      'info',
      `بعت مركبة الهروب (55%) مقابل +$${proceeds.toLocaleString()}.`,
      `Liquidated Escape Vehicle (55%) for +$${proceeds.toLocaleString()}.`
    );
  }

  return state;
}

export function advanceDays(
  state: GameState,
  days: number,
  targetCityId?: string,
  withCustomsBribe: boolean = false,
  actorId: string = 'player',
  generateMarketMakers: boolean = true,
  skipTravelCost: boolean = false,
  isExternalTransitOrCustody: boolean = false
): GameState {
  if (
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending
  ) {
    return state;
  }

  let current: GameState = {
    ...state,
    routeHeat: state.routeHeat || {},
    thirst: state.thirst || {},
    stashHouses: state.stashHouses || {},
    wholesaleListings: state.wholesaleListings || [],
    cartelPolicy: state.cartelPolicy || 'balanced',
    precursors: state.precursors ?? 0,
    assets: state.assets || [],
    activeTrial: state.activeTrial ?? null,
    gang: normalizeGangState(state.gang),
    // P1-04 Fix: Never resurrect eliminated Commission Dons during Domination Continue Endless!
    rivals:
      Array.isArray(state.rivals) &&
      (state.rivals.length > 0 ||
        (state.warfare?.eliminatedCount ?? 0) > 0 ||
        (state.syndicateWorld?.fallenSyndicates?.length ?? 0) > 0)
        ? state.rivals
        : createInitialRivals(state.difficulty || 'medium'),
    council: state.council || createInitialCouncil(),
  };

  let pendingArrival: {
    cityId: string;
    nameAr: string;
    nameEn: string;
    bribed: boolean;
    crossBorder: boolean;
    cargoWeight: number;
  } | null = null;
  let pendingCustomsIntercept: {
    agency: 'police' | 'fbi';
    targetNameAr: string;
    targetNameEn: string;
  } | null = null;

  if (targetCityId && targetCityId !== current.cityId) {
    if (isLayingLow(current)) {
      return appendLog(
        current,
        'warn',
        'لا يمكنك السفر أثناء الاختفاء في المخبأ السري (Go Dark). اخرج من الاختفاء أولاً.',
        'Cannot travel while Laying Low (Go Dark). Break cover first.'
      );
    }
    const target = CITY_MAP[targetCityId];
    if (!target) return state;
    if (
      !skipTravelCost &&
      target.unlockMinNetWorth > 0 &&
      calculateNetWorth(current, actorId) < target.unlockMinNetWorth
    ) {
      return appendLog(
        current,
        'warn',
        `وجهة ${target.nameAr} مغلقة — تتطلب صافي ثروة $${target.unlockMinNetWorth.toLocaleString()} على الأقل.`,
        `${target.nameEn} is locked — requires at least $${target.unlockMinNetWorth.toLocaleString()} Net Worth.`
      );
    }
    const heatFx = getHeatEffects(current.heat);
    const crossBorder = isCrossBorderRoute(current.cityId, targetCityId);
    const bribeApplicable =
      withCustomsBribe && doesCustomsBribeApply(current, targetCityId);

    if (
      !skipTravelCost &&
      crossBorder &&
      (heatFx.internationalBlocked || isWantedNoFlyActive(current)) &&
      !current.gang.hasFakePassport &&
      !bribeApplicable
    ) {
      return appendLog(
        current,
        'danger',
        'أنت على قائمة الترقب الدولية (Heat 80%+)! تحتاج لجواز سفر مزور أو رشوة الجمارك للسفر دوليًا.',
        'International No-Fly Alert (Heat 80%+)! You need a Fake Passport or Customs Bribe to travel abroad.'
      );
    }

    const bribe = bribeApplicable ? getCustomsBribeCost(current, targetCityId) : 0;
    const totalTravelCost = skipTravelCost ? 0 : target.travelCost + bribe;
    if (totalTravelCost > 0) {
      const paid = spendCash(current, totalTravelCost, true);
      if (!paid) return state;
      current = paid;
    }
    if (totalTravelCost > 0) {
      current = recordLedger(
        current,
        {
          category: 'empire',
          kind: 'travel',
          cityId: targetCityId,
          cashDelta: -totalTravelCost,
          titleAr: `سفر إلى ${target.nameAr}${bribe > 0 ? ' (برشوة جمارك)' : ''}`,
          titleEn: `Traveled to ${target.nameEn}${bribe > 0 ? ' (Customs Bribed)' : ''}`,
          detailAr: `تذكرة $${target.travelCost.toLocaleString()}${bribe > 0 ? ` • رشوة جمارك $${bribe.toLocaleString()}` : ''}`,
          detailEn: `Ticket $${target.travelCost.toLocaleString()}${bribe > 0 ? ` • Customs bribe $${bribe.toLocaleString()}` : ''}`,
          severity: 'neutral',
        },
        bribe > 0 ? { totalFinesAndBribes: bribe } : undefined
      );
    }

    const cargoUsed = getCargoUsed(current.inventory);
    const customsRisk = calculateCustomsRisk(current, targetCityId, bribeApplicable);

    if (cargoUsed > 0) {
      const rKey = getRouteKey(current.cityId, targetCityId);
      const prevRouteHeat = current.routeHeat[rKey] ?? 0;
      const routeMult = Math.max(
        CITY_MAP[current.cityId]?.traits?.routeHeatGainMult ?? 1.0,
        target.traits?.routeHeatGainMult ?? 1.0
      );
      const routeGain = Math.round(20 * routeMult);
      current.routeHeat = {
        ...current.routeHeat,
        [rKey]: Math.min(100, prevRouteHeat + routeGain),
      };
    }

    if (customsRisk > 0) {
      const r = nextRand(current.prngState);
      current.prngState = r.nextState;
      if (r.value < customsRisk) {
        pendingCustomsIntercept = {
          agency: customsRisk > 0.38 || current.heat >= 70 ? 'fbi' : 'police',
          targetNameAr: target.nameAr,
          targetNameEn: target.nameEn,
        };
      }
    }

    pendingArrival = {
      cityId: targetCityId,
      nameAr: target.nameAr,
      nameEn: target.nameEn,
      bribed: bribeApplicable,
      crossBorder,
      cargoWeight: cargoUsed,
    };
  }

  for (let i = 0; i < days; i++) {
    // Ledger v2: Capture exact pre-tick balances for mathematically reconciled Opening -> Closing Day Bridge
    const dayCashStart = getTotalLiquidAndBank(current);
    const dayNetWorthStart = Math.round(calculateNetWorth(current, actorId));
    const dayDebtStart = Math.round(current.debt);
    const dayHeatStart = Math.round(current.heat * 10) / 10;
    const daySuspStart = Math.round(current.suspicion * 10) / 10;
    const dayLoyaltyStart = Math.round(current.gang.loyalty);
    const dayRpStart = Math.round(current.reputation?.rp ?? 0);

    const prevUltId = current.warfare?.pendingUltimatum?.id ?? null;
    const prevPetId = current.syndicateWorld?.pendingPetition?.id ?? null;

    current.day += 1;
    current.launderedToday = 0;
    current.bankDepositedToday = 0;
    current.bankWithdrawnToday = 0;
    current.offshoreWithdrawnToday = 0;
    current.streetBoughtToday = {};
    current.hustledToday = false;
    const diff = DIFFICULTY_CONFIGS[current.difficulty || 'medium'];

    // ENG-58: Switch cityId ONLY upon arrival day so destination city traits never apply mid-flight
    const isInTransitToday = (pendingArrival !== null && i < days - 1) || isExternalTransitOrCustody;
    if (pendingArrival && i === days - 1) {
      current.cityId = pendingArrival.cityId;
    }

    if (pendingArrival && i === days - 1 && !pendingCustomsIntercept) {
      const arr = pendingArrival;
      current = appendLog(
        current,
        'info',
        `وصلت إلى ${arr.nameAr}${arr.bribed ? ' (بعد رشوة الجمارك)' : ''}.`,
        `Arrived in ${arr.nameEn}${arr.bribed ? ' (customs bribed)' : ''}.`
      );
      if (arr.crossBorder && arr.cargoWeight >= 25) {
        const smuggleRp = Math.min(
          45,
          Math.round((15 + arr.cargoWeight / 28) * (arr.bribed ? 0.7 : 1.0))
        );
        current = awardReputation(
          current,
          smuggleRp,
          `تهريب دولي ناجح إلى ${arr.nameAr}`,
          `Successful international smuggle to ${arr.nameEn}`,
          { actorId }
        );
        current = awardReputation(
          current,
          45,
          'إنجاز: أول عملية تهريب دولية ناجحة',
          'Milestone: First successful international smuggling run',
          { milestoneKey: 'first_intl_smuggle', actorId }
        );
      }
      pendingArrival = null;
    }

    let dayDebtInterest = 0;
    if (current.debt > 0) {
      const prevDebt = current.debt;
      const isOpeningGrace =
        (current.difficulty === 'legendary' || current.difficulty === 'hard') &&
        (current.durationMode === '30d' || current.durationMode === '90d') &&
        current.day <= 4;
      const effectiveDebtRate = isOpeningGrace
        ? current.debtInterestRate * 0.5
        : current.debtInterestRate;
      current.debt = Math.round(current.debt * (1 + effectiveDebtRate));
      dayDebtInterest = Math.max(0, current.debt - prevDebt);
    }

    const heatOpsNorm = normalizeHeatOpsState(current.heatOps);
    const layingLowToday = heatOpsNorm.layingLowDaysLeft > 0;
    const hideoutUpkeep = layingLowToday ? HEAT_OPS_CONFIG.goDarkDailyUpkeep : 0;

    const front = FRONT_UPGRADES[current.frontLevel];
    const cargo = CARGO_UPGRADES[current.cargoLevel];
    const gangWages = getGangDailyWages(current.gang);

    // Difficulty 2.0 + P1-06 Ledger Seal: Scale each core upkeep line identically to ledgerAnalytics.ts so sum(cashFactors) === cashDelta!
    const scaledFrontUpkeep = Math.round(front.dailyUpkeep * diff.upkeepMult);
    const scaledCargoUpkeep = Math.round(cargo.dailyUpkeep * diff.upkeepMult);
    const scaledGangWages = Math.round(gangWages * diff.upkeepMult);
    const scaledFrontCargoUpkeep = scaledFrontUpkeep + scaledCargoUpkeep;
    const totalUpkeep = scaledFrontCargoUpkeep + scaledGangWages + hideoutUpkeep;
    current.cleanCash += front.passiveIncome;

    // ENG-52: Keep $0 floor + -8 loyalty penalty (no auto-debt), while tracking actual cash paid vs unpaid shortfall
    let actualCoreUpkeepPaid = 0;
    let unpaidCoreUpkeep = 0;
    if (totalUpkeep > 0) {
      if (current.dirtyCash >= totalUpkeep) {
        current.dirtyCash -= totalUpkeep;
        actualCoreUpkeepPaid = totalUpkeep;
      } else {
        const paidDirty = current.dirtyCash;
        const rem = totalUpkeep - paidDirty;
        current.dirtyCash = 0;
        if (current.cleanCash >= rem) {
          current.cleanCash -= rem;
          actualCoreUpkeepPaid = totalUpkeep;
        } else {
          const paidClean = current.cleanCash;
          actualCoreUpkeepPaid = paidDirty + paidClean;
          unpaidCoreUpkeep = Math.max(0, totalUpkeep - actualCoreUpkeepPaid);
          current.cleanCash = 0;
          current.gang = normalizeGangState({
            ...current.gang,
            loyalty: Math.max(0, current.gang.loyalty - 8),
          });
        }
      }
    }

    let dayAssetOpEx = 0;
    let dayAssetInputs = 0;
    let dayAssetHeat = 0;
    let dayAssetMutinyOrRaid = false;
    // Production Assets daily tick (paused/quiet while Laying Low in Safe House)
    if (current.assets.length > 0 && !layingLowToday) {
      const assetRes = processDailyAssetsTick(current);
      dayAssetOpEx = assetRes.opExSpent;
      dayAssetInputs = assetRes.inputCostSpent;
      dayAssetHeat = assetRes.heatDelta;
      dayAssetMutinyOrRaid = assetRes.ledgerEntries.length > 0;
      current.assets = assetRes.nextAssets;
      current.dirtyCash = assetRes.dirtyCash;
      current.cleanCash = assetRes.cleanCash;
      current.bank = { ...current.bank, checking: assetRes.checking };
      current.precursors = assetRes.precursors;
      current.prngState = assetRes.nextPrng;
      current.heat = Math.min(100, current.heat + assetRes.heatDelta);
      current.suspicion = Math.min(
        100,
        Math.round((current.suspicion + assetRes.suspicionDelta) * 10) / 10
      );
      if (assetRes.enforcersLost > 0 || assetRes.loyaltyDelta !== 0) {
        const afterLoss =
          assetRes.enforcersLost > 0
            ? deductCombatUnits(current.gang, assetRes.enforcersLost)
            : normalizeGangState(current.gang);
        current.gang = normalizeGangState({
          ...afterLoss,
          loyalty: Math.max(
            0,
            Math.min(100, afterLoss.loyalty + assetRes.loyaltyDelta)
          ),
        });
      }
      for (const l of assetRes.logs) {
        current = appendLog(current, l.type, l.ar, l.en);
      }
      for (const le of assetRes.ledgerEntries) {
        current = recordLedger(
          current,
          le,
          le.kind === 'asset_raid_repelled' && assetRes.enforcersLost > 0
            ? { totalFightersLost: assetRes.enforcersLost }
            : undefined
        );
      }
      if (assetRes.repelledSiteRaids > 0) {
        current = awardReputation(
          current,
          40 * assetRes.repelledSiteRaids,
          'صدّ مداهمة أمنية على منشأتك',
          'Garrison repelled a facility Site Raid',
          { actorId }
        );
        current = addWantedPoints(current, 55 * assetRes.repelledSiteRaids, {
          identifyOnAdd: false,
          frontCoverApplies: true,
          godfatherApplies: true,
          actorId,
          agency: 'local_pd',
        });
        current = shiftUnderworldRep(
          current,
          -40 * assetRes.repelledSiteRaids,
          'اشتباك حامية المصنع وصدّ مداهمة أمنية',
          'Facility garrison repelled an armed Site Raid'
        );
      }
      const lostSites = assetRes.dismantledSites + assetRes.sealedSites;
      if (lostSites > 0) {
        current = addWantedPoints(current, 95 * lostSites, {
          identifyOnAdd: false,
          frontCoverApplies: true,
          godfatherApplies: true,
          actorId,
          agency: 'fbi',
        });
      }
      if (assetRes.dismantledSites > 0) {
        current = penalizeReputation(current, {
          flatPenalty: REPUTATION_CONSTANTS.siteDismantledRpPenalty * assetRes.dismantledSites,
          reasonAr: 'تفكيك منشأة إنتاجية في مداهمة',
          reasonEn: 'Production facility dismantled in raid',
          actorId,
        });
      }
    }

    // Living Economy daily tick (Stash Houses, Drip, Wholesale Board, Magnet & Thirst; Drip/WL paused during Go Dark)
    const ecoRes = processLivingEconomyTick(current, actorId, generateMarketMakers, layingLowToday);
    current.stashHouses = ecoRes.stashHouses;
    current.wholesaleListings = ecoRes.wholesaleListings;
    current.thirst = ecoRes.thirst;
    current.saturation = ecoRes.saturation;
    current.marketControl = ecoRes.marketControl;
    current.prngState = ecoRes.nextPrng;
    current.heat = Math.min(100, Math.round((current.heat + ecoRes.heatDelta) * 10) / 10);
    let unpaidEcoUpkeep = 0;
    if (ecoRes.dirtyCashDelta >= 0) {
      current.dirtyCash += ecoRes.dirtyCashDelta;
    } else {
      const cost = -ecoRes.dirtyCashDelta;
      const paid = spendCash(current, cost, true);
      if (paid) {
        current.dirtyCash = paid.dirtyCash;
        current.cleanCash = paid.cleanCash;
        current.bank = paid.bank;
      } else {
        const paidPartial = current.dirtyCash;
        unpaidEcoUpkeep = Math.max(0, cost - paidPartial);
        current.dirtyCash = 0;
        current.gang = normalizeGangState({
          ...current.gang,
          loyalty: Math.max(0, current.gang.loyalty - 4),
        });
      }
    }
    if (ecoRes.loyaltyDelta !== 0) {
      current.gang = normalizeGangState({
        ...current.gang,
        loyalty: Math.max(0, Math.min(100, current.gang.loyalty + ecoRes.loyaltyDelta)),
      });
    }
    for (const l of ecoRes.logs) {
      current = appendLog(current, l.type, l.ar, l.en);
    }
    if (ecoRes.tradeRpEarned > 0) {
      current = awardReputation(
        current,
        ecoRes.tradeRpEarned,
        'أرباح التقطير وبورصة الجملة',
        'Drip & Wholesale trade profits',
        { isTradeProfit: true, actorId }
      );
    }

    // Bank tick (ENG-10 catch-up offshore interest + ENG-11 individual ledger entries)
    const bankTick = processDailyBankTick(current);
    current.bank = bankTick.nextBank;
    current.prngState = bankTick.nextPrng;
    for (const l of bankTick.logs) {
      current = appendLog(current, l.type, l.ar, l.en);
    }
    for (const ble of bankTick.ledgerEntries) {
      current = recordLedger(current, ble);
    }

    // Debt Collector enforcement (only triggers if Loan Shark overdue)
    let collectorCashSeized = 0;
    let collectorHeatGain = 0;
    const collRes = processDebtCollectorTick(current);
    if (collRes.triggered) {
      collectorCashSeized = Math.max(
        0,
        getTotalLiquidAndBank(current) - getTotalLiquidAndBank(collRes.nextState)
      );
      collectorHeatGain = Math.max(
        0,
        Math.round((collRes.nextState.heat - current.heat) * 10) / 10
      );
      current = appendLog(collRes.nextState, 'danger', collRes.logAr, collRes.logEn);
    }

    // Global Map Events daily tick runs BEFORE Heat floor evaluation using a deterministic sub-seed
    // so new DEA crackdowns align with Heat floors without shifting the main Rivals/Council PRNG stream
    if (generateMarketMakers) {
      const evSeed = ((current.prngState ^ Math.imul(current.day, 0x9e3779b9)) >>> 0);
      const evTick = processGlobalMapEventsTick(
        current.mapEvents,
        current.day,
        evSeed
      );
      current.mapEvents = evTick.nextEvents;
      for (const l of evTick.logs) {
        current = appendLog(current, l.type, l.ar, l.en);
      }
    } else {
      current.mapEvents = normalizeMapEvents(current.mapEvents);
    }

    // Heat 3.0 cooling (0% when calm; only temporary situational floors apply) & Route Heat decay
    const netWorth = calculateNetWorth(current, actorId);
    const heatFloor = getPlayerHeatFloor(current, actorId);

    // Capture Heat BEFORE tonight's cooling so 85%+ FBI Manhunts cannot be dodged via +7d or Go Dark cooling order
    const preCoolHeat = current.heat;

    // ENG-58: Do not grant destination or street city traits while mid-flight in transit
    const activeCityTraits = isInTransitToday ? undefined : CITY_MAP[current.cityId]?.traits;
    const cityCoolBonus = activeCityTraits?.heatDecayBonus ?? 0;
    const suspDecayMult = activeCityTraits?.suspicionDecayMult ?? 1.0;
    const lawyerCool = current.gang.hasLawyer ? 1.5 : 0;
    const godfatherCool = current.council.godfatherId === actorId ? 1.2 : 0;
    const goDarkCool = layingLowToday ? getEffectiveGoDarkDailyCool(current) : 0;
    const bonusCool =
      front.heatDecayBonus + lawyerCool + godfatherCool + cityCoolBonus + goDarkCool;
    const heatDecay = Math.round((2.0 + bonusCool * diff.heatCoolMult) * 10) / 10;
    const rawCooledHeat = Math.round((current.heat - heatDecay) * 10) / 10;
    const clampedByHeatFloor = heatFloor > 0 && rawCooledHeat < heatFloor;
    current.heat = Math.max(heatFloor, rawCooledHeat);
    const suspDecayTotal = (3 + (front.suspicionDecayBonus ?? 0)) * suspDecayMult;
    current.suspicion = Math.max(
      0,
      Math.round((current.suspicion - suspDecayTotal) * 10) / 10
    );
    current.routeHeat = decayRouteHeat(
      current.routeHeat,
      1,
      current.gang.hasDriver ? 1 : 0
    );

    // 3-Pillar Daily Wanted Tick (Post-Firefight Aftermath decay + Lawyer-boosted Cold-Case Decay)
    const durCfg = DURATION_CONFIGS[current.durationMode || '90d'];
    current = processDailyWantedTick(current, {
      layingLow: layingLowToday,
      pacingMult: durCfg?.pacingMult ?? 1.0,
    });
    current = refreshBulkTenders(current, false);

    // Anti-Passive Retirement Loophole (Power Vacuum Extortion)
    let powerVacuumExtorted = 0;
    if (
      netWorth >= 2_000_000 &&
      !layingLowToday &&
      !isInTransitToday &&
      !current.activeRaid &&
      !current.activeTrial &&
      !getPlayerUnderworldAlignment(current).detersRivalExtortion
    ) {
      const fp = getActiveFirepower(current);
      if (fp < 120) {
        const extRoll = nextRand(current.prngState);
        current.prngState = extRoll.nextState;
        if (extRoll.value < 0.12) {
          const liquidPool = current.dirtyCash + current.cleanCash + current.bank.checking;
          const tribute = Math.min(75_000, Math.max(5_000, Math.round(liquidPool * 0.015)));
          if (liquidPool >= tribute) {
            let rem = tribute;
            const takeDirty = Math.min(current.dirtyCash, rem);
            current.dirtyCash -= takeDirty;
            rem -= takeDirty;
            const takeClean = Math.min(current.cleanCash, rem);
            current.cleanCash -= takeClean;
            rem -= takeClean;
            if (rem > 0) {
              current.bank = {
                ...current.bank,
                checking: Math.max(0, current.bank.checking - rem),
              };
            }
            powerVacuumExtorted = tribute;
            current = appendLog(
              current,
              'warn',
              `فراغ أمني: عصابة منافسة فرضت إتاوة حماية (-$${tribute.toLocaleString()}) لضعف ردع عصابتك (${fp} FP)!`,
              `Power Vacuum: Rival syndicate extorted $${tribute.toLocaleString()} due to weak gang deterrence (${fp} FP)!`
            );
            current = recordLedger(
              current,
              {
                category: 'gang',
                kind: 'power_vacuum_extort',
                cityId: current.cityId,
                cashDelta: -tribute,
                titleAr: `فراغ أمني: إتاوة عصابة منافسة (-$${tribute.toLocaleString()})`,
                titleEn: `Power Vacuum Extortion (-$${tribute.toLocaleString()})`,
                detailAr: `ضعف الردع (${fp} FP) سمح لعصابة منافسة بفرض إتاوة حماية`,
                detailEn: `Weak gang deterrence (${fp} FP) let a rival syndicate extort protection tribute`,
                severity: 'danger',
              },
              { totalFinesAndBribes: tribute }
            );
          }
        }
      }
    }

    // Saturation decay & 7 Rivals (Market Makers) + Godfather Council turn (once per room turn!)
    let councilDirtyCashDelta = 0;
    let godfatherTributeDelta = 0;
    let vassalTributeDelta = 0;
    let monopolySkimDelta = 0;
    let councilHeatDelta = 0;
    if (generateMarketMakers) {
      current.saturation = decayAllSaturation(current.saturation, 1);
      const councilRes = processRivalsAndCouncilTurn(current, actorId);
      current.rivals = councilRes.nextRivals;
      current.council = councilRes.nextCouncil;
      current.saturation = councilRes.nextSaturation;
      current.thirst = councilRes.nextThirst;
      current.prngState = councilRes.nextPrng;
      godfatherTributeDelta = Math.max(0, councilRes.dirtyCashDelta);
      councilDirtyCashDelta = godfatherTributeDelta;
      councilHeatDelta = councilRes.heatDelta;
      current.dirtyCash += councilRes.dirtyCashDelta;
      current.heat = Math.min(100, current.heat + councilRes.heatDelta);

      const marco = current.rivals[0];
      if (marco) {
        current.rival = {
          ...current.rival,
          cityId: marco.cityId,
          netWorth: marco.netWorth,
          lastActionAr: marco.lastActionAr,
          lastActionEn: marco.lastActionEn,
        };
      }

      for (const l of councilRes.logs) {
        current = appendLog(current, l.type, l.ar, l.en);
      }

      // Phase 2: Actor-Agnostic Syndicate World tick (Dons real assets, Rising Crews, Patronage tribute & Commission Petitions)
      const synTick = processDailySyndicateWorldTick(current, actorId);
      current.syndicateWorld = synTick.nextWorld;
      current.rivals = synTick.nextRivals;
      if (synTick.tributeDirtyCashDelta > 0) {
        vassalTributeDelta = synTick.tributeDirtyCashDelta;
        councilDirtyCashDelta += synTick.tributeDirtyCashDelta;
        current.dirtyCash += synTick.tributeDirtyCashDelta;
      }
      for (const l of synTick.logs) {
        current = appendLog(current, l.type, l.ar, l.en);
      }

      // Phase 3: Daily Monopoly maintenance, Rival Counter-Dumping, Street Skim & Kingpin Scrutiny
      const monTick = processDailyMonopolyTick(current, actorId);
      current.marketControl = monTick.nextMarketControl;
      if (monTick.streetSkimDirtyCash > 0) {
        monopolySkimDelta = monTick.streetSkimDirtyCash;
        councilDirtyCashDelta += monTick.streetSkimDirtyCash;
        current.dirtyCash += monTick.streetSkimDirtyCash;
      }
      if (monTick.scrutinyHeatDelta > 0) {
        councilHeatDelta = Math.round((councilHeatDelta + monTick.scrutinyHeatDelta) * 10) / 10;
        current.heat = Math.min(100, Math.round((current.heat + monTick.scrutinyHeatDelta) * 10) / 10);
      }
      if (monTick.scrutinyWpDelta > 0) {
        current = addWantedPoints(current, monTick.scrutinyWpDelta, {
          identifyOnAdd: false,
          frontCoverApplies: true,
          godfatherApplies: true,
          actorId,
          agency: 'fbi',
        });
      }
      for (const l of monTick.logs) {
        current = appendLog(current, l.type, l.ar, l.en);
      }

      // Phase 4: Daily Cartel Warfare tick (active Blood Feuds, Ultimatums, Bankruptcy Eliminations & Last Don Standing)
      current = processDailyWarfareTick(current, actorId);
      if (current.gameOver) {
        break;
      }
    }

    // Emit single clean Daily P&L Ledger Summary (ENG-47 & ENG-52: reconciles exact real cash paid + wholesale fees/liquidations!)
    const dayUpkeepPlanned =
      totalUpkeep +
      dayAssetOpEx +
      dayAssetInputs +
      ecoRes.stashUpkeepTotal +
      ecoRes.wholesaleCarryFeesTotal;
    const totalUnpaidUpkeep = unpaidCoreUpkeep + unpaidEcoUpkeep;
    const actualDayUpkeepPaid = Math.max(0, dayUpkeepPlanned - totalUnpaidUpkeep);
    const dayPassive = front.passiveIncome + Math.max(0, councilDirtyCashDelta);
    const dayAutoSales =
      ecoRes.dripRevenueTotal +
      ecoRes.wholesaleRevenueTotal +
      ecoRes.wholesaleExpiryLiquidationTotal;
    const dayBankYield = bankTick.bankYieldEarned;
    const dayNetCash = dayPassive + dayAutoSales + dayBankYield - actualDayUpkeepPaid;

    if (
      dayUpkeepPlanned > 0 ||
      dayPassive > 0 ||
      dayAutoSales > 0 ||
      dayBankYield > 0 ||
      dayDebtInterest > 0
    ) {
      const detAr: string[] = [];
      const detEn: string[] = [];
      if (front.passiveIncome > 0) {
        detAr.push(`دخل واجهة +$${front.passiveIncome.toLocaleString()}`);
        detEn.push(`Front +$${front.passiveIncome.toLocaleString()}`);
      }
      if (godfatherTributeDelta > 0) {
        detAr.push(`إتاوة عرّاب +$${godfatherTributeDelta.toLocaleString()}`);
        detEn.push(`Godfather Tribute +$${godfatherTributeDelta.toLocaleString()}`);
      }
      if (vassalTributeDelta > 0) {
        detAr.push(`إتاوة تابعين +$${vassalTributeDelta.toLocaleString()}`);
        detEn.push(`Vassal Tribute +$${vassalTributeDelta.toLocaleString()}`);
      }
      if (monopolySkimDelta > 0) {
        detAr.push(`كشط احتكار +$${monopolySkimDelta.toLocaleString()}`);
        detEn.push(`Monopoly Skim +$${monopolySkimDelta.toLocaleString()}`);
      }
      if (ecoRes.dripRevenueTotal + ecoRes.wholesaleRevenueTotal > 0) {
        const autoRev = ecoRes.dripRevenueTotal + ecoRes.wholesaleRevenueTotal;
        detAr.push(`تقطير/جملة +$${autoRev.toLocaleString()}`);
        detEn.push(`Drip/WL +$${autoRev.toLocaleString()}`);
      }
      if (ecoRes.wholesaleExpiryLiquidationTotal > 0) {
        detAr.push(`تصفية جملة (65%) +$${ecoRes.wholesaleExpiryLiquidationTotal.toLocaleString()}`);
        detEn.push(`WL Expiry Liq (65%) +$${ecoRes.wholesaleExpiryLiquidationTotal.toLocaleString()}`);
      }
      if (dayBankYield > 0) {
        detAr.push(`عوائد بنك +$${dayBankYield.toLocaleString()}`);
        detEn.push(`Bank Yield +$${dayBankYield.toLocaleString()}`);
      }
      if (actualCoreUpkeepPaid > 0) {
        if (scaledFrontCargoUpkeep > 0) {
          detAr.push(`واجهة/شحن -$${scaledFrontCargoUpkeep.toLocaleString()}`);
          detEn.push(`Front/Cargo -$${scaledFrontCargoUpkeep.toLocaleString()}`);
        }
        if (scaledGangWages > 0) {
          detAr.push(`رواتب عصابة -$${scaledGangWages.toLocaleString()}`);
          detEn.push(`Crew Wages -$${scaledGangWages.toLocaleString()}`);
        }
        if (hideoutUpkeep > 0) {
          detAr.push(`اختفاء بالمخبأ -$${hideoutUpkeep.toLocaleString()}`);
          detEn.push(`Safe House Hideout -$${hideoutUpkeep.toLocaleString()}`);
        }
      }
      if (dayAssetOpEx + dayAssetInputs > 0) {
        detAr.push(`مصانع -$${(dayAssetOpEx + dayAssetInputs).toLocaleString()}`);
        detEn.push(`Assets -$${(dayAssetOpEx + dayAssetInputs).toLocaleString()}`);
      }
      if (ecoRes.stashUpkeepTotal > 0) {
        detAr.push(`مخازن -$${ecoRes.stashUpkeepTotal.toLocaleString()}`);
        detEn.push(`Stash -$${ecoRes.stashUpkeepTotal.toLocaleString()}`);
      }
      if (ecoRes.wholesaleCarryFeesTotal > 0) {
        detAr.push(`رسوم جملة -$${ecoRes.wholesaleCarryFeesTotal.toLocaleString()}`);
        detEn.push(`WL Carry -$${ecoRes.wholesaleCarryFeesTotal.toLocaleString()}`);
      }
      if (totalUnpaidUpkeep > 0) {
        const loyaltyHit = (unpaidCoreUpkeep > 0 ? 8 : 0) + (unpaidEcoUpkeep > 0 ? 4 : 0);
        detAr.push(`عجز مصاريف $${totalUnpaidUpkeep.toLocaleString()} (ولاء -${loyaltyHit})`);
        detEn.push(`Unpaid upkeep $${totalUnpaidUpkeep.toLocaleString()} (-${loyaltyHit} Loyalty)`);
      }
      if (dayDebtInterest > 0) {
        detAr.push(`فائدة دين +$${dayDebtInterest.toLocaleString()}`);
        detEn.push(`Debt Int +$${dayDebtInterest.toLocaleString()}`);
      }

      const dailyPnlFactors = buildDailyCashFactors({
        frontPassive: front.passiveIncome,
        councilTribute: godfatherTributeDelta,
        vassalTribute: vassalTributeDelta,
        monopolySkim: monopolySkimDelta,
        dripRevenue: ecoRes.dripRevenueTotal,
        wholesaleRevenue: ecoRes.wholesaleRevenueTotal,
        wholesaleExpiryLiq: ecoRes.wholesaleExpiryLiquidationTotal,
        bankYield: dayBankYield,
        bondDefaultLoss: 0,
        frontCargoUpkeep: scaledFrontCargoUpkeep,
        gangWages: scaledGangWages,
        hideoutUpkeep,
        actualCoreUpkeepPaid,
        assetOpExAndInputs: dayAssetOpEx + dayAssetInputs,
        stashUpkeep: ecoRes.stashUpkeepTotal,
        wholesaleCarryFees: ecoRes.wholesaleCarryFeesTotal,
        actualEcoUpkeepPaid: Math.max(
          0,
          ecoRes.stashUpkeepTotal + ecoRes.wholesaleCarryFeesTotal - unpaidEcoUpkeep
        ),
        unpaidUpkeepShortfall: totalUnpaidUpkeep,
        collectorCashSeized: 0,
        taxAuditActualFine: 0,
      });

      current = recordLedger(
        current,
        {
          category: 'finance',
          kind: 'daily_pnl',
          cityId: current.cityId,
          cashDelta: dayNetCash !== 0 ? dayNetCash : undefined,
          debtDelta: dayDebtInterest > 0 ? dayDebtInterest : undefined,
          titleAr: `ملخص اليوم ${current.day} (Daily P&L)`,
          titleEn: `Day ${current.day} Financial Summary (P&L)`,
          detailAr: detAr.join(' • '),
          detailEn: detEn.join(' • '),
          severity: totalUnpaidUpkeep > 0 ? 'warn' : dayNetCash >= 0 ? 'positive' : 'neutral',
          loyaltyDelta:
            totalUnpaidUpkeep > 0
              ? -((unpaidCoreUpkeep > 0 ? 8 : 0) + (unpaidEcoUpkeep > 0 ? 4 : 0))
              : undefined,
          factors: dailyPnlFactors,
        },
        {
          totalUpkeepPaid: actualDayUpkeepPaid,
          totalPassiveIncome: dayPassive,
          totalInterestAccrued: dayDebtInterest,
          totalBankYield: dayBankYield,
          totalTradeRevenue: dayAutoSales,
          totalRealizedProfit: ecoRes.dripProfitTotal,
        }
      );
    }

    // Ledger v2: Helper to commit a mathematically exact Daily Opening->Closing Snapshot before any exit
    let taxAuditActualFine = 0;
    let taxAuditHeatGain = 0;
    let daySnapshotCommitted = false;
    const commitDaySnapshot = (extraFlags: string[] = []) => {
      if (daySnapshotCommitted) return;
      daySnapshotCommitted = true;
      const dayCashEnd = getTotalLiquidAndBank(current);
      const dayNetWorthEnd = Math.round(calculateNetWorth(current, actorId));
      const dayHeatEnd = Math.round(current.heat * 10) / 10;
      const daySuspEnd = Math.round(current.suspicion * 10) / 10;
      const dayLoyaltyEnd = Math.round(current.gang.loyalty);
      const dayRpEnd = Math.round(current.reputation?.rp ?? 0);
      const dayDebtEnd = Math.round(current.debt);

      const flags: string[] = [...extraFlags];
      if (totalUnpaidUpkeep > 0) flags.push('unpaid_upkeep');
      if (bankTick.bondDefaultLoss > 0) flags.push('bond_default');
      if (collectorCashSeized > 0 || collRes.triggered) flags.push('debt_collector');
      if (dayAssetMutinyOrRaid) flags.push('site_incident');
      if (taxAuditActualFine > 0 || taxAuditHeatGain > 0) flags.push('tax_audit');
      if (powerVacuumExtorted > 0) flags.push('power_vacuum');
      if (current.activeRaid) flags.push('raid');

      const cashFactors = buildDailyCashFactors({
        frontPassive: front.passiveIncome,
        councilTribute: godfatherTributeDelta,
        vassalTribute: vassalTributeDelta,
        monopolySkim: monopolySkimDelta,
        dripRevenue: ecoRes.dripRevenueTotal,
        wholesaleRevenue: ecoRes.wholesaleRevenueTotal,
        wholesaleExpiryLiq: ecoRes.wholesaleExpiryLiquidationTotal,
        bankYield: dayBankYield,
        bondDefaultLoss: bankTick.bondDefaultLoss,
        frontCargoUpkeep: scaledFrontCargoUpkeep,
        gangWages: scaledGangWages,
        hideoutUpkeep,
        actualCoreUpkeepPaid,
        assetOpExAndInputs: dayAssetOpEx + dayAssetInputs,
        stashUpkeep: ecoRes.stashUpkeepTotal,
        wholesaleCarryFees: ecoRes.wholesaleCarryFeesTotal,
        actualEcoUpkeepPaid: Math.max(
          0,
          ecoRes.stashUpkeepTotal + ecoRes.wholesaleCarryFeesTotal - unpaidEcoUpkeep
        ),
        unpaidUpkeepShortfall: totalUnpaidUpkeep,
        collectorCashSeized,
        taxAuditActualFine,
        powerVacuumExtorted,
      });

      const heatFactors = buildDailyHeatFactors({
        assetHeat: dayAssetHeat,
        ecoHeat: ecoRes.heatDelta,
        collectorHeat: collectorHeatGain,
        councilHeat: councilHeatDelta,
        auditHeat: taxAuditHeatGain,
        baseCool: 2.0,
        frontCool: front.heatDecayBonus,
        lawyerCool,
        godfatherCool,
        goDarkCool,
        cityCool: cityCoolBonus,
        heatFloor,
        clampedByFloor: clampedByHeatFloor,
      });

      current = recordDailySnapshot(current, {
        day: current.day,
        cityId: current.cityId,
        ...(layingLowToday ? { layingLow: true } : {}),
        ...(isInTransitToday ? { inTransit: true } : {}),
        dirtyCash: Math.round(current.dirtyCash),
        cleanCash: Math.round(current.cleanCash),
        bankTotal: getBankTotal(current),
        debt: dayDebtEnd,
        netWorth: dayNetWorthEnd,
        heat: dayHeatEnd,
        suspicion: daySuspEnd,
        loyalty: dayLoyaltyEnd,
        rp: dayRpEnd,
        cashStart: dayCashStart,
        cashEnd: dayCashEnd,
        cashDelta: dayCashEnd - dayCashStart,
        netWorthStart: dayNetWorthStart,
        netWorthDelta: dayNetWorthEnd - dayNetWorthStart,
        debtDelta: dayDebtEnd - dayDebtStart,
        heatStart: dayHeatStart,
        heatDelta: Math.round((dayHeatEnd - dayHeatStart) * 10) / 10,
        suspicionDelta: Math.round((daySuspEnd - daySuspStart) * 10) / 10,
        loyaltyDelta: dayLoyaltyEnd - dayLoyaltyStart,
        rpDelta: dayRpEnd - dayRpStart,
        cashFactors,
        heatFactors,
        ...(flags.length > 0 ? { riskFlags: Array.from(new Set(flags)) } : {}),
      });
    };

    // Refresh city prices, stock, demand, thirst, Asset-Backed Supply, Category Lock & Source Bottleneck
    const worldMarketCtx = buildWorldMarketContext(current, current.cityId);
    const pRes = generateCityPrices(
      current.cityId,
      current.saturation,
      current.prices,
      current.prngState,
      current.difficulty,
      false,
      current.thirst,
      current.mapEvents,
      current.gang,
      current.reputation?.rank ?? 1,
      worldMarketCtx
    );
    current.prices = pRes.prices;
    current.prngState = pRes.nextPrng;

    // Optional Tycoon Victory Goal Evaluation (inactive when victoryGoal === 'open'!)
    if (
      current.gameMode !== 'domination' &&
      current.victoryGoal &&
      current.victoryGoal !== 'open'
    ) {
      const goalStatus = evaluateVictoryGoalStatus(current, actorId);
      if (goalStatus.won || goalStatus.lost) {
        current.gameOver = true;
        current.victory = goalStatus.won;
        current.endReasonAr = goalStatus.reasonAr;
        current.endReasonEn = goalStatus.reasonEn;
        commitDaySnapshot();
        break;
      }
    }

    if (current.maxDays !== null && current.day >= current.maxDays) {
      if (pendingArrival) {
        current = appendLog(
          current,
          'info',
          `وصلت إلى ${pendingArrival.nameAr}${
            pendingArrival.bribed ? ' (بعد رشوة الجمارك)' : ''
          }.`,
          `Arrived in ${pendingArrival.nameEn}${
            pendingArrival.bribed ? ' (customs bribed)' : ''
          }.`
        );
        pendingArrival = null;
      }
      const chosenGoal = current.victoryGoal || 'open';
      current.gameOver = true;
      if (chosenGoal !== 'open' && current.gameMode !== 'domination') {
        const finalEval = evaluateVictoryGoalStatus(current, actorId);
        current.victory = finalEval.won;
        current.endReasonAr = finalEval.won
          ? finalEval.reasonAr
          : `انتهت مدة الجولة (${current.maxDays} يوم) قبل إتمام هدف الفوز المختار (${finalEval.labelAr}).`;
        current.endReasonEn = finalEval.won
          ? finalEval.reasonEn
          : `Time expired (${current.maxDays}d) before completing your chosen Victory Goal (${finalEval.labelEn}).`;
      } else {
        current.victory = true;
        current.endReasonAr = `أنهيت مدة الجولة (${current.maxDays} يوم) بنجاح!`;
        current.endReasonEn = `You completed the ${current.maxDays}-day run!`;
      }
      commitDaySnapshot();
      break;
    }

    if (pendingCustomsIntercept && i === days - 1) {
      const ci = pendingCustomsIntercept;
      pendingCustomsIntercept = null;
      pendingArrival = null;
      current.activeRaid = createRaidEncounter(
        current,
        ci.agency,
        `كمين جمارك مشدد أثناء العبور إلى ${ci.targetNameAr}!`,
        `Heavy customs interception while crossing into ${ci.targetNameEn}!`,
        actorId
      );
      current = appendLog(
        current,
        'danger',
        `إنذار أحمر! تم إيقافك في جمارك ${ci.targetNameAr}.`,
        `RED ALERT! Intercepted at ${ci.targetNameEn} customs.`
      );
      commitDaySnapshot(['raid']);
      break;
    }

    if (layingLowToday) {
      const remLayLow = Math.max(0, heatOpsNorm.layingLowDaysLeft - 1);
      current.heatOps = {
        ...heatOpsNorm,
        layingLowDaysLeft: remLayLow,
        goDarkImmediateDropped: remLayLow === 0 ? 0 : heatOpsNorm.goDarkImmediateDropped,
      };
      if (remLayLow === 0) {
        current = appendLog(
          current,
          'success',
          `انتهت فترة الاختفاء في المخبأ السري! عدت للشارع بحرارة ${Math.round(current.heat)}%.`,
          `Safe House Lay-Low completed! Back on the streets at ${Math.round(current.heat)}% Heat.`
        );
      }
    }

    if (pendingArrival !== null) {
      commitDaySnapshot();
      continue;
    }

    if (current.council.electionPending) {
      commitDaySnapshot();
      break;
    }

    const auditMinSusp = diff.auditThreshold;
    const severeAuditSusp = Math.min(95, auditMinSusp + 20);
    if (current.suspicion >= auditMinSusp) {
      const rAud = nextRand(current.prngState);
      current.prngState = rAud.nextState;
      const isSevereAudit = current.suspicion >= severeAuditSusp;
      const auditProb = isSevereAudit ? 0.45 : 0.25;
      if (rAud.value < auditProb) {
        const prevSusp = current.suspicion;
        const prevClean = current.cleanCash;
        const prevChecking = current.bank.checking;
        const auditMult = CITY_MAP[current.cityId]?.traits?.auditFineMult ?? 1.0;
        // Audit Suspicion 2.0: Assesses Clean Cash (25%) + Domestic Checking (15%, or 22% at 85%+) + $2,500
        // Closes the "$0 fine by parking Clean Cash in Checking" loophole while leaving Offshore strictly untouched!
        const checkingRate = isSevereAudit ? 0.22 : 0.15;
        const fine = Math.round(
          (current.cleanCash * 0.25 + current.bank.checking * checkingRate + 2500) * auditMult
        );
        let remFine = fine;
        if (current.cleanCash >= remFine) {
          current.cleanCash -= remFine;
          remFine = 0;
        } else {
          remFine -= current.cleanCash;
          current.cleanCash = 0;
        }
        if (remFine > 0 && current.bank.checking > 0) {
          const fromChecking = Math.min(current.bank.checking, remFine);
          current.bank = { ...current.bank, checking: current.bank.checking - fromChecking };
          remFine -= fromChecking;
        }
        taxAuditActualFine =
          Math.max(0, prevClean - current.cleanCash) +
          Math.max(0, prevChecking - current.bank.checking);
        current.suspicion = 20;
        const prevHeatAud = current.heat;
        const auditHeatBump = isSevereAudit ? 18 : 15;
        current.heat = Math.min(100, current.heat + auditHeatBump);
        taxAuditHeatGain = Math.round((current.heat - prevHeatAud) * 10) / 10;
        current = addWantedPoints(current, Math.round((isSevereAudit ? 100 : 75) * diff.wantedGainMult), {
          identifyOnAdd: false,
          frontCoverApplies: true,
          godfatherApplies: true,
          actorId,
          agency: 'fbi',
        });
        current = appendLog(
          current,
          'danger',
          isSevereAudit
            ? `تفتيش ضريبي فيدرالي شديد (شك ${Math.round(prevSusp)}%)! خُصمت غرامة $${taxAuditActualFine.toLocaleString()} من النظيف والجاري وارتفع الـ Heat +${auditHeatBump}%.`
            : `تفتيش ضريبي مفاجئ! غرامة $${taxAuditActualFine.toLocaleString()} من الكاش النظيف والجاري وارتفاع الـ Heat.`,
          isSevereAudit
            ? `Severe Federal Tax Audit (${Math.round(prevSusp)}% Suspicion)! Seized $${taxAuditActualFine.toLocaleString()} from Clean Cash & Checking (+${auditHeatBump}% Heat).`
            : `Surprise financial audit! Fined $${taxAuditActualFine.toLocaleString()} from Clean Cash & Checking and Heat spiked.`
        );
        current = recordLedger(
          current,
          {
            category: 'finance',
            kind: 'tax_audit',
            cityId: current.cityId,
            cashDelta: taxAuditActualFine > 0 ? -taxAuditActualFine : undefined,
            heatDelta: taxAuditHeatGain,
            suspicionDelta: Math.round((20 - prevSusp) * 10) / 10,
            titleAr: `غرامة تفتيش ضريبي (-$${taxAuditActualFine.toLocaleString()})`,
            titleEn: `Tax Audit Fine (-$${taxAuditActualFine.toLocaleString()})`,
            detailAr: `خصم من النظيف/الجاري (دون الأوفشور) • +${auditHeatBump}% Heat`,
            detailEn: `Deducted from Clean/Checking (Offshore safe) • +${auditHeatBump}% Heat`,
            severity: 'danger',
            factors: [
              { code: 'suspicion_trigger', val: Math.round(prevSusp), unit: '%', tone: 'warn' },
              { code: 'audit_fine_assessed', val: -fine, unit: '$', tone: 'neg' },
              ...(taxAuditActualFine > 0
                ? [{ code: 'tax_audit_fine', val: -taxAuditActualFine, unit: '$' as const, tone: 'neg' as const }]
                : []),
              { code: 'heat_audit', val: taxAuditHeatGain, unit: '%', tone: 'neg' },
            ],
          },
          taxAuditActualFine > 0 ? { totalFinesAndBribes: taxAuditActualFine } : undefined
        );
        commitDaySnapshot(['tax_audit']);
        break;
      }
    }

    const raidHeatRef = preCoolHeat >= 85 ? preCoolHeat : current.heat;
    const isFbiThreat = raidHeatRef >= 76 || getPlayerWantedStars(current) >= 3;
    const hasRaidImmunity =
      current.day < (current.raidImmunityUntilDay ?? 0) ||
      (!isFbiThreat && current.day < (current.policeRaidImmunityUntilDay ?? 0));
    if (!isInTransitToday && !hasRaidImmunity && raidHeatRef >= diff.raidHeatThreshold) {
      const rRaid = nextRand(current.prngState);
      current.prngState = rRaid.nextState;
      const baseRaidProb =
        raidHeatRef >= 85 ? 0.36 : raidHeatRef >= 70 ? 0.22 : raidHeatRef >= 55 ? 0.13 : 0.08;
      // Realistic Gang Perk: Street firepower deters Local Police (-40%), NOT Federal FBI Task Forces
      const deterrenceMult = isFbiThreat
        ? 1
        : 1 - getActiveRaidDeterrence(getActiveFirepower(current));
      const moleSupp = getAgencySuppression(current, isFbiThreat ? 'fbi' : 'local_pd');
      const rawRaidProb = Math.min(
        0.65,
        baseRaidProb * diff.raidProbMult * deterrenceMult * (1 - moleSupp)
      );
      const hideMult =
        raidHeatRef >= 80
          ? HEAT_OPS_CONFIG.goDarkManhuntRaidMult
          : HEAT_OPS_CONFIG.goDarkRaidMult;
      const raidProb = layingLowToday ? rawRaidProb * hideMult : rawRaidProb;

      if (rRaid.value < raidProb) {
        const isFBI = isFbiThreat;
        current.activeRaid = createRaidEncounter(
          current,
          isFBI ? 'fbi' : 'police',
          isFBI
            ? 'الـ FBI حاصر موقعك بسبب نشاطك المرتفع!'
            : 'فرقة مكافحة المخدرات داهمت الحي!',
          isFBI
            ? 'The FBI surrounded your location due to extreme Heat!'
            : 'Local narcotics squad raided your district!',
          actorId
        );
        current = appendLog(
          current,
          'danger',
          isFBI ? 'مداهمة FBI فورية! اختر خطة النجاة.' : 'كبسة شرطة! اختر خطتك.',
          isFBI
            ? 'IMMEDIATE FBI RAID! Choose your survival plan.'
            : 'Police raid! Choose your move.'
        );
        commitDaySnapshot(['raid']);
        break;
      }
    }

    current = reconcileReputationRank(current, actorId);
    current = checkBankruptcy(current, actorId);
    commitDaySnapshot();
    if (current.gameOver) {
      break;
    }
    const newUltId = current.warfare?.pendingUltimatum?.id ?? null;
    const newPetId = current.syndicateWorld?.pendingPetition?.id ?? null;
    if ((newUltId && newUltId !== prevUltId) || (newPetId && newPetId !== prevPetId)) {
      break;
    }
  }

  if (!current.gameOver) {
    current = reconcileReputationRank(current, actorId);
    current = checkBankruptcy(current, actorId);
  }

  return current;
}
