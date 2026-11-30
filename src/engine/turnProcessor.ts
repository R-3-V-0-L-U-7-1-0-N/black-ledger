import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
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
  WEAPON_CATALOG,
  WEAPON_MAP,
  createDefaultGangState,
  deductCombatUnits,
  getDistributionStealthReduction,
  getGangDailyWages,
  getMaxEnforcers,
  getMaxRunners,
  getTotalArsenalAmmo,
  getTotalArsenalWeapons,
  getWeaponMaintainCost,
  getWeaponRestockCost,
  normalizeGangState,
} from '../data/upgrades';
import {
  CombatRankId,
  DifficultyLevel,
  DurationMode,
  GameState,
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
  getHeatEffects,
  getNetWorth,
  getRouteKey,
  isCrossBorderRoute,
} from './market';
import {
  CARTEL_POLICY_CONFIG,
  adjustCityThirst,
  createInitialMarketMakerListings,
  processLivingEconomyTick,
} from './economy';
import { processDailyBankTick } from './bank';
import { createRaidEncounter } from './combat';
import {
  createInitialCouncil,
  createInitialRivals,
  processRivalsAndCouncilTurn,
} from './council';
import { processDailyAssetsTick } from './assets';
import {
  awardReputation,
  computeTradeProfitRp,
  createInitialReputation,
  getEffectiveGangBonusCost,
  penalizeReputation,
  reconcileReputationRank,
} from './reputation';
import { REPUTATION_CONSTANTS } from '../data/reputation';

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
  difficulty: DifficultyLevel = 'medium'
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
  const council = createInitialCouncil();
  const mmInit = createInitialMarketMakerListings(rivals, difficulty, nextPrng);

  return {
    seed,
    prngState: mmInit.nextPrng,
    day: 1,
    maxDays: cfg.days,
    durationMode,
    difficulty,
    cityId: 'bronx',

    dirtyCash: diff.startDirtyCash,
    cleanCash: diff.startCleanCash,
    debt: diff.startDebt,
    debtInterestRate: Number((cfg.debtInterest * diff.debtInterestMult).toFixed(4)),

    heat: 5,
    suspicion: 0,
    launderedToday: 0,
    hustledToday: false,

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
    precursors: 0,

    bank: {
      checking: 0,
      offshore: 0,
      offshoreUnlocked: false,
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
    council,
    reputation: createInitialReputation(),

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
  if (diff.allowLoanShark || diff.allowStreetHustle) return false;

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

  // 4. Stash house inventory across all cities
  const hasStashStock = Object.values(state.stashHouses || {}).some((sh) =>
    Object.values(sh?.items || {}).some((it) => it && it.qty > 0)
  );
  if (hasStashStock) return false;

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
  const totalUpkeep =
    front.dailyUpkeep +
    cargo.dailyUpkeep +
    getGangDailyWages(state.gang) +
    stashUpkeep;

  if (front.passiveIncome > totalUpkeep) return false;

  if (
    state.council?.godfatherId === actorId &&
    state.day <= (state.council.marketTaxActiveUntil || 0)
  ) {
    return false;
  }

  // 7. Liquid cash across Dirty Cash, Clean Cash, Checking, and Offshore
  const totalLiquid =
    state.dirtyCash +
    state.cleanCash +
    (state.bank.checking || 0) +
    (state.bank.offshore || 0);

  if (totalLiquid <= 0) return true;

  // Also detect hopeless dust cash: cannot buy a single in-stock unit today
  // AND advancing 1 day drains remaining cash to $0 (or cash is below $5 market floor)
  const heatFx = getHeatEffects(state.heat);
  let cheapestBuyPrice = Infinity;
  for (const entry of Object.values(state.prices || {})) {
    if (!entry || (entry.stock ?? 0) <= 0) continue;
    const eff = Math.round(entry.price * (1 + heatFx.brokerTax));
    if (eff < cheapestBuyPrice) cheapestBuyPrice = eff;
  }

  const netDailyDrain = Math.max(0, totalUpkeep - front.passiveIncome);
  if (
    cheapestBuyPrice !== Infinity &&
    totalLiquid < cheapestBuyPrice &&
    (netDailyDrain >= totalLiquid || totalLiquid < 5)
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

export function buyCommodity(
  state: GameState,
  commodityId: string,
  qty: number
): GameState {
  if (qty <= 0 || state.activeRaid || state.activeTrial || state.gameOver) return state;
  const item = COMMODITY_MAP[commodityId];
  const entry = state.prices[commodityId];
  if (!item || !entry) return state;

  const availableStock = entry.stock ?? 9999;
  const actualQty = Math.min(qty, availableStock);
  if (actualQty <= 0) return state;

  const heatFx = getHeatEffects(state.heat);
  const effectiveUnitPrice = Math.round(entry.price * (1 + heatFx.brokerTax));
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

  const volumeHeat = actualQty * item.weight * 0.08;
  const valueHeat = Math.pow(cost / 12000, 0.78) * 3.2;
  const heatGain =
    (volumeHeat + valueHeat) *
    item.heatFactor *
    city.policeMult *
    diff.heatGainMult *
    stealthMult;

  const nextSat = applyTradeSaturation(
    state.saturation,
    state.cityId,
    commodityId,
    -actualQty
  );

  const thirstDelta = Math.min(
    22,
    (actualQty / Math.max(15, city.marketCapacity * 0.65)) * 18
  );
  const nextThirst = adjustCityThirst(state.thirst, state.cityId, commodityId, thirstDelta);

  return {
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
    saturation: nextSat,
    thirst: nextThirst,
  };
}

export function sellCommodity(
  state: GameState,
  commodityId: string,
  qty: number
): GameState {
  if (qty <= 0 || state.activeRaid || state.activeTrial || state.gameOver) return state;
  const item = COMMODITY_MAP[commodityId];
  const owned = state.inventory[commodityId];
  const entry = state.prices[commodityId];
  if (!item || !owned || !entry) return state;

  const availableDemand = entry.demand ?? 9999;
  const actualQty = Math.min(qty, owned.qty, availableDemand);
  if (actualQty <= 0) return state;

  const heatFx = getHeatEffects(state.heat);
  const purityMult = owned.purity ?? 1;
  const thirstVal = entry.thirst ?? state.thirst?.[state.cityId]?.[commodityId] ?? 0;
  const policyMult =
    thirstVal >= 40
      ? CARTEL_POLICY_CONFIG[state.cartelPolicy || 'balanced'].priceMult
      : 1.0;

  const effectiveUnitPrice = Math.max(
    1,
    Math.round(entry.price * purityMult * policyMult * (1 - heatFx.brokerTax))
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

  const volumeHeat = actualQty * item.weight * 0.1;
  const valueHeat = Math.pow(revenue / 10000, 0.8) * 3.8;
  const heatGain =
    (volumeHeat + valueHeat) *
    item.heatFactor *
    city.policeMult *
    diff.heatGainMult *
    stealthMult;

  const nextSat = applyTradeSaturation(
    state.saturation,
    state.cityId,
    commodityId,
    actualQty
  );

  const thirstRelief = -Math.min(
    28,
    (actualQty / Math.max(15, city.marketCapacity * 0.5)) * 20
  );
  const nextThirst = adjustCityThirst(
    state.thirst,
    state.cityId,
    commodityId,
    thirstRelief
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
  };

  const realizedProfit = (effectiveUnitPrice - owned.avgCost) * actualQty;
  const tradeRp = computeTradeProfitRp(realizedProfit, purityMult);
  if (tradeRp > 0) {
    nextState = awardReputation(
      nextState,
      tradeRp,
      `صفقة مربحة (${item.nameAr})`,
      `Profitable sale (${item.nameEn})`,
      { isTradeProfit: true }
    );
  }
  if (purityMult >= 1.2 && realizedProfit > 0) {
    nextState = awardReputation(
      nextState,
      40,
      'إنجاز: أول صفقة بضاعة فائقة النقاء (1.2x+)',
      'Milestone: First high-purity (1.2x+) sale',
      { milestoneKey: 'pure_sale' }
    );
  }

  return nextState;
}

export function payDebt(
  state: GameState,
  amount: number,
  actorId: string = 'player'
): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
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

  const nextDebt = state.debt - amt;
  let next = appendLog(
    { ...state, dirtyCash, cleanCash, debt: nextDebt },
    'success',
    `سددت $${amt.toLocaleString()} من الدين.`,
    `Paid $${amt.toLocaleString()} toward your debt.`
  );
  if (state.debt > 0 && nextDebt === 0) {
    next = awardReputation(
      next,
      65,
      'إنجاز: سداد كامل الديون والتحرر المالي',
      'Milestone: Cleared all Debt completely',
      { milestoneKey: 'debt_free', actorId }
    );
  }
  return checkBankruptcy(next, actorId);
}

export function takeEmergencyLoan(state: GameState): GameState {
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  if (!diff.allowLoanShark || state.gameOver || state.activeRaid || state.activeTrial) {
    return state;
  }

  const loanAmount = 3000;
  const debtAdded = Math.round(loanAmount * 1.15);
  const loaned = appendLog(
    {
      ...state,
      dirtyCash: state.dirtyCash + loanAmount,
      debt: state.debt + debtAdded,
      heat: Math.min(100, state.heat + 5),
    },
    'warn',
    `اقترضت $${loanAmount.toLocaleString()} من المرابي (+$${debtAdded.toLocaleString()} للدين).`,
    `Borrowed $${loanAmount.toLocaleString()} from Loan Shark (+$${debtAdded.toLocaleString()} debt).`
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
    state.activeTrial
  ) {
    return state;
  }
  const totalCash = state.dirtyCash + state.cleanCash;
  const invCount = Object.keys(state.inventory).length;
  if (totalCash >= 500 || invCount > 0) return state;

  const payout = 1000;
  return appendLog(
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
}

export function launderMoney(state: GameState, amount: number): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  const amt = Math.floor(Math.min(amount, state.dirtyCash));
  if (amt <= 0) return state;

  const front = FRONT_UPGRADES[state.frontLevel];
  const netClean = Math.round(amt * (1 - front.feeRate));
  const nextLaunderedToday = state.launderedToday + amt;

  let suspicionGain = 0;
  if (nextLaunderedToday > front.dailyCap) {
    const excessRatio = (nextLaunderedToday - front.dailyCap) / front.dailyCap;
    suspicionGain = Math.round(8 + excessRatio * 28);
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
  return next;
}

export function upgradeFront(state: GameState): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  const nextLvl = state.frontLevel + 1;
  const target = FRONT_UPGRADES[nextLvl];
  if (!target) return state;

  const paid = spendCash(state, target.cost, true);
  if (!paid) return state;

  return appendLog(
    { ...paid, frontLevel: nextLvl },
    'success',
    `تم تطوير الواجهة الشرعية إلى: ${target.nameAr}!`,
    `Upgraded Legal Front to: ${target.nameEn}!`
  );
}

export function upgradeCargo(state: GameState): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;
  const nextLvl = state.cargoLevel + 1;
  const target = CARGO_UPGRADES[nextLvl];
  if (!target) return state;

  const paid = spendCash(state, target.cost, true);
  if (!paid) return state;

  return appendLog(
    { ...paid, cargoLevel: nextLvl },
    'success',
    `تم تطوير اللوجستيات إلى: ${target.nameAr} (سعة ${target.capacity}).`,
    `Upgraded Logistics to: ${target.nameEn} (${target.capacity} capacity).`
  );
}

export function spendCash(
  state: GameState,
  cost: number,
  allowChecking: boolean = false
): GameState | null {
  const available =
    state.dirtyCash + state.cleanCash + (allowChecking ? state.bank.checking : 0);
  if (available < cost) return null;

  let rem = cost;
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
  | `hire_runner_rank:${RunnerRankId}`
  | 'upgrade_runner_tier'
  | 'upgrade_enforcer_tier'
  | 'upgrade_armory'
  | 'upgrade_ammo_depot'
  | 'hire_driver'
  | 'hire_lawyer'
  | 'pay_bonus'
  | 'buy_light'
  | 'buy_medium'
  | 'buy_heavy'
  | `buy_weapon:${WeaponId}`
  | `restock_ammo:${WeaponId}`
  | `maintain_weapon:${WeaponId}`
  | 'restock_all_ammo'
  | 'maintain_all_weapons'
  | 'buy_safehouse'
  | 'buy_passport'
  | 'buy_vehicle';

export function gangAction(state: GameState, action: GangActionType): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;

  const norm = normalizeGangState(state.gang);
  const maxRunners = getMaxRunners(state.cargoLevel);
  const maxEnforcers = getMaxEnforcers(state.frontLevel);
  const armory = ARMORY_UPGRADES[norm.armoryLevel];
  const ammoDepot = AMMO_DEPOT_UPGRADES[norm.ammoDepotLevel];

  // Legacy aliases mapped cleanly
  if (action === 'hire_runner') {
    return gangAction(state, 'hire_runner_rank:mules');
  }
  if (action === 'hire_enforcer') {
    return gangAction(state, 'hire_combat:soldiers');
  }
  if (action === 'buy_light') {
    return gangAction(state, 'buy_weapon:pistol_9mm');
  }
  if (action === 'buy_medium') {
    return gangAction(state, 'buy_weapon:smg_mp5');
  }
  if (action === 'buy_heavy') {
    return gangAction(state, 'buy_weapon:rifle_ak');
  }

  // 1. Hire Hierarchical Combat Units
  if (action.startsWith('hire_combat:')) {
    const rankId = action.slice('hire_combat:'.length) as CombatRankId;
    const cfg = COMBAT_RANK_MAP[rankId];
    if (!cfg || state.frontLevel < cfg.minFrontLevel) return state;
    if (norm.enforcers >= maxEnforcers) return state;

    const paid = spendCash(state, cfg.hireCost, true);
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

    const paid = spendCash(state, w.unitCost, true);
    if (!paid) return state;

    const prev = norm.arsenal[wId];
    const newQty = prev.qty + 1;
    const nextCond =
      prev.qty === 0 ? 100 : Math.min(100, Math.round((prev.condition * prev.qty + 100) / newQty));

    const usedAmmo = getTotalArsenalAmmo(norm.arsenal);
    const freeAmmoSpace = Math.max(0, ammoDepot.ammoCapacity - usedAmmo);
    const starterAmmo = Math.min(freeAmmoSpace, w.ammoPerFight * 2);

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
    return { ...paid, gang: nextGang };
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
    const packCost = getWeaponRestockCost(wId, norm.ammoDepotLevel);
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

      const unitPrice = getWeaponRestockCost(w.id, norm.ammoDepotLevel) / w.ammoPackSize;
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

    const cost = getWeaponMaintainCost(wId, st, norm.armoryLevel);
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
      totalCost += getWeaponMaintainCost(w.id, st, norm.armoryLevel);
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
      'تم تعيين سائق هروب محترف (+24% فرصة نجاة).',
      'Hired a Getaway Driver (+24% escape odds).'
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
    const cost = getEffectiveGangBonusCost(norm, getNetWorth(state), state);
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

  return state;
}

export function advanceDays(
  state: GameState,
  days: number,
  targetCityId?: string,
  withCustomsBribe: boolean = false,
  actorId: string = 'player',
  generateMarketMakers: boolean = true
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
    rivals: state.rivals?.length
      ? state.rivals
      : createInitialRivals(state.difficulty || 'medium'),
    council: state.council || createInitialCouncil(),
  };

  let pendingArrival: {
    nameAr: string;
    nameEn: string;
    bribed: boolean;
    crossBorder: boolean;
    cargoWeight: number;
  } | null = null;

  if (targetCityId && targetCityId !== current.cityId) {
    const target = CITY_MAP[targetCityId];
    const heatFx = getHeatEffects(current.heat);
    const crossBorder = isCrossBorderRoute(current.cityId, targetCityId);
    const bribeApplicable =
      withCustomsBribe && doesCustomsBribeApply(current, targetCityId);

    if (
      crossBorder &&
      heatFx.internationalBlocked &&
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
    const totalTravelCost = target.travelCost + bribe;
    const paid = spendCash(current, totalTravelCost, true);
    if (!paid) return state;
    current = paid;

    const cargoUsed = getCargoUsed(current.inventory);
    const customsRisk = calculateCustomsRisk(current, targetCityId, bribeApplicable);

    if (cargoUsed > 0) {
      const rKey = getRouteKey(current.cityId, targetCityId);
      const prevRouteHeat = current.routeHeat[rKey] ?? 0;
      current.routeHeat = {
        ...current.routeHeat,
        [rKey]: Math.min(100, prevRouteHeat + 20),
      };
    }

    if (customsRisk > 0) {
      const r = nextRand(current.prngState);
      current.prngState = r.nextState;
      if (r.value < customsRisk) {
        current.cityId = targetCityId;
        const pRes = generateCityPrices(
          targetCityId,
          current.saturation,
          null,
          current.prngState,
          current.difficulty,
          false,
          current.thirst
        );
        current.prices = pRes.prices;
        current.prngState = pRes.nextPrng;
        current.activeRaid = createRaidEncounter(
          current,
          customsRisk > 0.38 || current.heat >= 70 ? 'fbi' : 'police',
          `كمين جمارك مشدد أثناء العبور إلى ${target.nameAr}!`,
          `Heavy customs interception while crossing into ${target.nameEn}!`
        );
        return appendLog(
          current,
          'danger',
          `إنذار أحمر! تم إيقافك في جمارك ${target.nameAr}.`,
          `RED ALERT! Intercepted at ${target.nameEn} customs.`
        );
      }
    }

    current.cityId = targetCityId;
    pendingArrival = {
      nameAr: target.nameAr,
      nameEn: target.nameEn,
      bribed: bribeApplicable,
      crossBorder,
      cargoWeight: cargoUsed,
    };
  }

  for (let i = 0; i < days; i++) {
    current.day += 1;
    current.launderedToday = 0;
    current.hustledToday = false;
    const diff = DIFFICULTY_CONFIGS[current.difficulty || 'medium'];

    if (pendingArrival && i === days - 1) {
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

    if (current.debt > 0) {
      current.debt = Math.round(current.debt * (1 + current.debtInterestRate));
    }

    const front = FRONT_UPGRADES[current.frontLevel];
    const cargo = CARGO_UPGRADES[current.cargoLevel];
    const gangWages = getGangDailyWages(current.gang);

    const totalUpkeep = front.dailyUpkeep + cargo.dailyUpkeep + gangWages;
    current.cleanCash += front.passiveIncome;

    if (totalUpkeep > 0) {
      if (current.dirtyCash >= totalUpkeep) {
        current.dirtyCash -= totalUpkeep;
      } else {
        const rem = totalUpkeep - current.dirtyCash;
        current.dirtyCash = 0;
        if (current.cleanCash >= rem) {
          current.cleanCash -= rem;
        } else {
          current.cleanCash = 0;
          current.gang = normalizeGangState({
            ...current.gang,
            loyalty: Math.max(0, current.gang.loyalty - 8),
          });
        }
      }
    }

    // Production Assets daily tick (3-Physics)
    if (current.assets.length > 0) {
      const assetRes = processDailyAssetsTick(current);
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
      if (assetRes.repelledSiteRaids > 0) {
        current = awardReputation(
          current,
          40 * assetRes.repelledSiteRaids,
          'صدّ مداهمة أمنية على منشأتك',
          'Garrison repelled a facility Site Raid',
          { actorId }
        );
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

    // Living Economy daily tick (Stash Houses, Drip, Wholesale Board, Magnet & Thirst)
    const ecoRes = processLivingEconomyTick(current, actorId, generateMarketMakers);
    current.stashHouses = ecoRes.stashHouses;
    current.wholesaleListings = ecoRes.wholesaleListings;
    current.thirst = ecoRes.thirst;
    current.saturation = ecoRes.saturation;
    current.prngState = ecoRes.nextPrng;
    current.heat = Math.min(100, Math.round((current.heat + ecoRes.heatDelta) * 10) / 10);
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

    // Bank tick
    const bankTick = processDailyBankTick(current);
    current.bank = bankTick.nextBank;
    current.prngState = bankTick.nextPrng;
    for (const l of bankTick.logs) {
      current = appendLog(current, l.type, l.ar, l.en);
    }

    // Heat cooling & Route Heat decay
    const netWorth = calculateNetWorth(current, actorId);
    const heatFloor =
      netWorth >= 10_000_000
        ? diff.heatFloorTenMil
        : netWorth >= 1_000_000
        ? diff.heatFloorMillion
        : 0;

    const lawyerCool = current.gang.hasLawyer ? 1.5 : 0;
    const godfatherCool = current.council.godfatherId === actorId ? 1.2 : 0;
    const heatDecay = 2.0 + front.heatDecayBonus + lawyerCool + godfatherCool;
    current.heat = Math.max(
      heatFloor,
      Math.round((current.heat - heatDecay) * 10) / 10
    );
    current.suspicion = Math.max(0, Math.round((current.suspicion - 3) * 10) / 10);
    current.routeHeat = decayRouteHeat(current.routeHeat, 1);

    // Saturation decay & 7 Rivals (Market Makers) + Godfather Council turn
    current.saturation = decayAllSaturation(current.saturation, 1);
    const councilRes = processRivalsAndCouncilTurn(current);
    current.rivals = councilRes.nextRivals;
    current.council = councilRes.nextCouncil;
    current.saturation = councilRes.nextSaturation;
    current.thirst = councilRes.nextThirst;
    current.prngState = councilRes.nextPrng;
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

    // Refresh city prices, stock, demand, thirst & dynamic events
    const pRes = generateCityPrices(
      current.cityId,
      current.saturation,
      current.prices,
      current.prngState,
      current.difficulty,
      false,
      current.thirst
    );
    current.prices = pRes.prices;
    current.prngState = pRes.nextPrng;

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
      current.gameOver = true;
      current.victory = true;
      current.endReasonAr = `أنهيت مدة الجولة (${current.maxDays} يوم) بنجاح!`;
      current.endReasonEn = `You completed the ${current.maxDays}-day run!`;
      break;
    }

    if (pendingArrival !== null) {
      continue;
    }

    if (current.council.electionPending) {
      break;
    }

    if (current.suspicion >= 65) {
      const rAud = nextRand(current.prngState);
      current.prngState = rAud.nextState;
      if (rAud.value < 0.25) {
        const fine = Math.round(current.cleanCash * 0.25 + 2500);
        current.cleanCash = Math.max(0, current.cleanCash - fine);
        current.suspicion = 20;
        current.heat = Math.min(100, current.heat + 15);
        current = appendLog(
          current,
          'danger',
          `تفتيش ضريبي مفاجئ! غرامة $${fine.toLocaleString()} من الكاش النظيف وارتفاع الـ Heat.`,
          `Surprise financial audit! Fined $${fine.toLocaleString()} from Clean Cash and Heat spiked.`
        );
        break;
      }
    }

    if (current.heat >= 55) {
      const rRaid = nextRand(current.prngState);
      current.prngState = rRaid.nextState;
      const baseRaidProb = current.heat >= 85 ? 0.36 : current.heat >= 70 ? 0.22 : 0.13;
      const raidProb = Math.min(0.65, baseRaidProb * diff.raidProbMult);

      if (rRaid.value < raidProb) {
        const isFBI = current.heat >= 76;
        current.activeRaid = createRaidEncounter(
          current,
          isFBI ? 'fbi' : 'police',
          isFBI
            ? 'الـ FBI حاصر موقعك بسبب نشاطك المرتفع!'
            : 'فرقة مكافحة المخدرات داهمت الحي!',
          isFBI
            ? 'The FBI surrounded your location due to extreme Heat!'
            : 'Local narcotics squad raided your district!'
        );
        current = appendLog(
          current,
          'danger',
          isFBI ? 'مداهمة FBI فورية! اختر خطة النجاة.' : 'كبسة شرطة! اختر خطتك.',
          isFBI
            ? 'IMMEDIATE FBI RAID! Choose your survival plan.'
            : 'Police raid! Choose your move.'
        );
        break;
      }
    }

    current = reconcileReputationRank(current, actorId);
    current = checkBankruptcy(current, actorId);
    if (current.gameOver) {
      break;
    }
  }

  if (!current.gameOver) {
    current = reconcileReputationRank(current, actorId);
    current = checkBankruptcy(current, actorId);
  }

  return current;
}
