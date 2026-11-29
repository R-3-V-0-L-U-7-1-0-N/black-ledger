import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  CARGO_UPGRADES,
  DURATION_CONFIGS,
  ENFORCER_TIERS,
  FRONT_UPGRADES,
  GANG_PRICES,
  RUNNER_TIERS,
  getMaxEnforcers,
  getMaxRunners,
  getMaxWeaponsPerCategory,
} from '../data/upgrades';
import { DifficultyLevel, DurationMode, GameState, PagerMessage } from './types';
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
    gang: {
      runners: 0,
      enforcers: 0,
      runnerTier: 1,
      enforcerTier: 1,
      hasDriver: false,
      hasLawyer: false,
      loyalty: 80,
      lightWeapons: 0,
      mediumWeapons: 0,
      heavyWeapons: 0,
      hasSafeHouse: false,
      hasFakePassport: false,
      hasEscapeVehicle: false,
    },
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
        textAr: 'أهلاً بك في Black Ledger. ابنِ إمبراطورية أصولك الإنتاجية، عطّش الأسواق، ونافس على كرسي العرّاب!',
        textEn: 'Welcome to Black Ledger. Build your cartel empire, squeeze markets, and claim the Godfather seat!',
      },
    ],
  };
}

export function calculateNetWorth(state: GameState): number {
  return getNetWorth(state);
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
  const runnerTier = RUNNER_TIERS[Math.max(0, (state.gang.runnerTier || 1) - 1)];
  const stealthMult = 1 - (runnerTier?.heatReduction ?? 0);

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

  const thirstDelta = Math.min(22, (actualQty / Math.max(15, city.marketCapacity * 0.65)) * 18);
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
  const runnerTier = RUNNER_TIERS[Math.max(0, (state.gang.runnerTier || 1) - 1)];
  const stealthMult = 1 - (runnerTier?.heatReduction ?? 0);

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

  const thirstRelief = -Math.min(28, (actualQty / Math.max(15, city.marketCapacity * 0.5)) * 20);
  const nextThirst = adjustCityThirst(state.thirst, state.cityId, commodityId, thirstRelief);

  return {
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
}

export function payDebt(state: GameState, amount: number): GameState {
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

  return appendLog(
    { ...state, dirtyCash, cleanCash, debt: state.debt - amt },
    'success',
    `سددت $${amt.toLocaleString()} من الدين.`,
    `Paid $${amt.toLocaleString()} toward your debt.`
  );
}

export function takeEmergencyLoan(state: GameState): GameState {
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  if (!diff.allowLoanShark || state.gameOver || state.activeRaid || state.activeTrial) {
    return state;
  }

  const loanAmount = 3000;
  const debtAdded = Math.round(loanAmount * 1.15);
  return appendLog(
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
  | 'upgrade_runner_tier'
  | 'upgrade_enforcer_tier'
  | 'hire_driver'
  | 'hire_lawyer'
  | 'pay_bonus'
  | 'buy_light'
  | 'buy_medium'
  | 'buy_heavy'
  | 'buy_safehouse'
  | 'buy_passport'
  | 'buy_vehicle';

export function gangAction(state: GameState, action: GangActionType): GameState {
  if (state.gameOver || state.activeRaid || state.activeTrial) return state;

  const maxRunners = getMaxRunners(state.cargoLevel);
  const maxEnforcers = getMaxEnforcers(state.frontLevel);
  const maxWeapons = getMaxWeaponsPerCategory(state.gang.enforcers);

  if (action === 'hire_runner') {
    if (state.gang.runners >= maxRunners) return state;
    const paid = spendCash(state, GANG_PRICES.runnerHire, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: { ...paid.gang, runners: paid.gang.runners + 1 } },
      'success',
      `تم تجنيد موزّع جديد (${paid.gang.runners + 1}/${maxRunners}).`,
      `Hired a new Runner (${paid.gang.runners + 1}/${maxRunners}).`
    );
  }

  if (action === 'hire_enforcer') {
    if (state.gang.enforcers >= maxEnforcers) return state;
    const paid = spendCash(state, GANG_PRICES.enforcerHire, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: { ...paid.gang, enforcers: paid.gang.enforcers + 1 } },
      'success',
      `تم تجنيد حارس مسلح جديد (${paid.gang.enforcers + 1}/${maxEnforcers}).`,
      `Hired a new Enforcer (${paid.gang.enforcers + 1}/${maxEnforcers}).`
    );
  }

  if (action === 'upgrade_runner_tier') {
    const currentTier = state.gang.runnerTier || 1;
    const nextTier = RUNNER_TIERS[currentTier];
    if (!nextTier) return state;
    const paid = spendCash(state, nextTier.cost, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: { ...paid.gang, runnerTier: nextTier.tier } },
      'success',
      `تمت ترقية كفاءة الموزعين إلى: ${nextTier.nameAr} (${nextTier.multiplier}x)!`,
      `Upgraded Runners to Tier ${nextTier.tier}: ${nextTier.nameEn} (${nextTier.multiplier}x)!`
    );
  }

  if (action === 'upgrade_enforcer_tier') {
    const currentTier = state.gang.enforcerTier || 1;
    const nextTier = ENFORCER_TIERS[currentTier];
    if (!nextTier) return state;
    const paid = spendCash(state, nextTier.cost, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: { ...paid.gang, enforcerTier: nextTier.tier } },
      'success',
      `تمت ترقية تدريب الحراس إلى: ${nextTier.nameAr} (${nextTier.multiplier}x قوة نارية)!`,
      `Upgraded Enforcers to Tier ${nextTier.tier}: ${nextTier.nameEn} (${nextTier.multiplier}x firepower)!`
    );
  }

  if (action === 'hire_driver' && !state.gang.hasDriver) {
    const paid = spendCash(state, GANG_PRICES.driverHire, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: { ...paid.gang, hasDriver: true } },
      'success',
      'تم تعيين سائق هروب محترف (+24% فرصة نجاة).',
      'Hired a Getaway Driver (+24% escape odds).'
    );
  }

  if (action === 'hire_lawyer' && !state.gang.hasLawyer) {
    const paid = spendCash(state, GANG_PRICES.lawyerHire, true);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: { ...paid.gang, hasLawyer: true } },
      'success',
      'تم التعاقد مع محامي فاسد (يقلل الغرامات ويدافع عنك في المحكمة الفيدرالية).',
      'Retained a Corrupt Lawyer (reduces fines & strengthens Police/FBI legal defense).'
    );
  }

  if (action === 'pay_bonus') {
    const members = Math.max(1, state.gang.runners + state.gang.enforcers);
    const cost = members * GANG_PRICES.bonusCostPerMember;
    const paid = spendCash(state, cost, true);
    if (!paid) return state;
    return appendLog(
      {
        ...paid,
        gang: { ...paid.gang, loyalty: Math.min(100, paid.gang.loyalty + 20) },
      },
      'success',
      `وزعت مكافآت ($${cost.toLocaleString()}) وارتفع ولاء العصابة.`,
      `Paid gang bonuses ($${cost.toLocaleString()}); loyalty increased.`
    );
  }

  if (action === 'buy_light') {
    if (state.gang.lightWeapons >= maxWeapons) return state;
    const paid = spendCash(state, GANG_PRICES.lightWeaponCost, true);
    if (!paid) return state;
    return {
      ...paid,
      gang: { ...paid.gang, lightWeapons: paid.gang.lightWeapons + 1 },
    };
  }

  if (action === 'buy_medium') {
    if (state.gang.mediumWeapons >= maxWeapons) return state;
    const paid = spendCash(state, GANG_PRICES.mediumWeaponCost, true);
    if (!paid) return state;
    return {
      ...paid,
      gang: { ...paid.gang, mediumWeapons: paid.gang.mediumWeapons + 1 },
    };
  }

  if (action === 'buy_heavy') {
    if (state.gang.heavyWeapons >= maxWeapons) return state;
    const paid = spendCash(state, GANG_PRICES.heavyWeaponCost, true);
    if (!paid) return state;
    return {
      ...paid,
      gang: { ...paid.gang, heavyWeapons: paid.gang.heavyWeapons + 1 },
    };
  }

  if (action === 'buy_safehouse' && !state.gang.hasSafeHouse) {
    const paid = spendCash(state, GANG_PRICES.safeHouseCost, true);
    if (!paid) return state;
    return { ...paid, gang: { ...paid.gang, hasSafeHouse: true } };
  }

  if (action === 'buy_passport' && !state.gang.hasFakePassport) {
    const paid = spendCash(state, GANG_PRICES.fakePassportCost, true);
    if (!paid) return state;
    return { ...paid, gang: { ...paid.gang, hasFakePassport: true } };
  }

  if (action === 'buy_vehicle' && !state.gang.hasEscapeVehicle) {
    const paid = spendCash(state, GANG_PRICES.escapeVehicleCost, true);
    if (!paid) return state;
    return { ...paid, gang: { ...paid.gang, hasEscapeVehicle: true } };
  }

  return state;
}

export function advanceDays(
  state: GameState,
  days: number,
  targetCityId?: string,
  withCustomsBribe: boolean = false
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
    gang: {
      ...state.gang,
      runnerTier: state.gang.runnerTier || 1,
      enforcerTier: state.gang.enforcerTier || 1,
    },
    rivals: state.rivals?.length
      ? state.rivals
      : createInitialRivals(state.difficulty || 'medium'),
    council: state.council || createInitialCouncil(),
  };

  let pendingArrival: { nameAr: string; nameEn: string; bribed: boolean } | null =
    null;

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
    };
  }

  for (let i = 0; i < days; i++) {
    current.day += 1;
    current.launderedToday = 0;
    current.hustledToday = false;
    const diff = DIFFICULTY_CONFIGS[current.difficulty || 'medium'];

    if (pendingArrival && i === days - 1) {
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

    if (current.debt > 0) {
      current.debt = Math.round(current.debt * (1 + current.debtInterestRate));
    }

    const front = FRONT_UPGRADES[current.frontLevel];
    const cargo = CARGO_UPGRADES[current.cargoLevel];
    const runnerTier = RUNNER_TIERS[Math.max(0, (current.gang.runnerTier || 1) - 1)];
    const enforcerTier = ENFORCER_TIERS[Math.max(0, (current.gang.enforcerTier || 1) - 1)];

    const gangWages =
      current.gang.runners *
        (GANG_PRICES.runnerDailyWage + (runnerTier?.extraWagePerMember ?? 0)) +
      current.gang.enforcers *
        (GANG_PRICES.enforcerDailyWage + (enforcerTier?.extraWagePerMember ?? 0)) +
      (current.gang.hasDriver ? GANG_PRICES.driverDailyWage : 0) +
      (current.gang.hasLawyer ? GANG_PRICES.lawyerDailyWage : 0);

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
          current.gang = {
            ...current.gang,
            loyalty: Math.max(0, current.gang.loyalty - 8),
          };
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
        current.gang = {
          ...current.gang,
          enforcers: Math.max(0, current.gang.enforcers - assetRes.enforcersLost),
          loyalty: Math.max(
            0,
            Math.min(100, current.gang.loyalty + assetRes.loyaltyDelta)
          ),
        };
      }
      for (const l of assetRes.logs) {
        current = appendLog(current, l.type, l.ar, l.en);
      }
    }

    // Living Economy daily tick (Stash Houses, Drip, Wholesale Board, Magnet & Thirst)
    const ecoRes = processLivingEconomyTick(current);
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
        current.gang = {
          ...current.gang,
          loyalty: Math.max(0, current.gang.loyalty - 4),
        };
      }
    }
    if (ecoRes.loyaltyDelta !== 0) {
      current.gang = {
        ...current.gang,
        loyalty: Math.max(0, Math.min(100, current.gang.loyalty + ecoRes.loyaltyDelta)),
      };
    }
    for (const l of ecoRes.logs) {
      current = appendLog(current, l.type, l.ar, l.en);
    }

    // Bank tick
    const bankTick = processDailyBankTick(current);
    current.bank = bankTick.nextBank;
    current.prngState = bankTick.nextPrng;
    for (const l of bankTick.logs) {
      current = appendLog(current, l.type, l.ar, l.en);
    }

    // Heat cooling & Route Heat decay
    const netWorth = calculateNetWorth(current);
    const heatFloor =
      netWorth >= 10_000_000
        ? diff.heatFloorTenMil
        : netWorth >= 1_000_000
        ? diff.heatFloorMillion
        : 0;

    const lawyerCool = current.gang.hasLawyer ? 1.5 : 0;
    const godfatherCool = current.council.godfatherId === 'player' ? 1.2 : 0;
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
          isFBI ? 'IMMEDIATE FBI RAID! Choose your survival plan.' : 'Police raid! Choose your move.'
        );
        break;
      }
    }
  }

  return current;
}