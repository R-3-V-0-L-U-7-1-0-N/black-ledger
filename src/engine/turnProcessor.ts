import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import {
  CARGO_UPGRADES,
  DURATION_CONFIGS,
  FRONT_UPGRADES,
  GANG_PRICES,
} from '../data/upgrades';
import { DurationMode, GameState, PagerMessage } from './types';
import { nextRand } from './prng';
import {
  applyTradeSaturation,
  calculateCustomsRisk,
  decayAllSaturation,
  generateCityPrices,
  getCargoCapacity,
  getCargoUsed,
  getCustomsBribeCost,
} from './market';
import { processDailyBankTick } from './bank';
import { createRaidEncounter } from './combat';
import { processRivalTurn } from './bot';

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
  seed: number = Math.floor(Date.now() % 1000000)
): GameState {
  const cfg = DURATION_CONFIGS[durationMode];
  const { prices, nextPrng } = generateCityPrices('bronx', {}, null, seed);

  const initial: GameState = {
    seed,
    prngState: nextPrng,
    day: 1,
    maxDays: cfg.days,
    durationMode,
    cityId: 'bronx',

    dirtyCash: 3500,
    cleanCash: 500,
    debt: 5000,
    debtInterestRate: cfg.debtInterest,

    heat: 5,
    suspicion: 0,
    launderedToday: 0,

    frontLevel: 0,
    cargoLevel: 0,

    inventory: {},
    saturation: {},
    prices,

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
    rival: {
      name: 'Marco the Whale',
      cityId: 'local_docks',
      netWorth: 12000,
      truceDaysLeft: 0,
      lastActionAr: 'يتحرك في الميناء المحلي.',
      lastActionEn: 'Operating at the Local Docks.',
    },

    activeRaid: null,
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
        textAr: 'أهلاً بك في Black Ledger. ابدأ بالتجارة في البرونكس، اغسل أرباحك، وابنِ إمبراطوريتك.',
        textEn: 'Welcome to Black Ledger. Start trading in The Bronx, launder profits, and build your empire.',
      },
    ],
  };

  return initial;
}

export function buyCommodity(
  state: GameState,
  commodityId: string,
  qty: number
): GameState {
  if (qty <= 0 || state.activeRaid || state.gameOver) return state;
  const item = COMMODITY_MAP[commodityId];
  const price = state.prices[commodityId]?.price;
  if (!item || !price) return state;

  const cost = price * qty;
  const cap = getCargoCapacity(state);
  const used = getCargoUsed(state.inventory);
  if (used + qty * item.weight > cap + 0.001) return state;

  // Spend Dirty Cash first, then Clean Cash if needed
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

  const prev = state.inventory[commodityId] || { qty: 0, avgCost: 0 };
  const newQty = prev.qty + qty;
  const newAvg = Math.round((prev.qty * prev.avgCost + cost) / newQty);

  const city = CITY_MAP[state.cityId];
  const heatGain = Math.min(
    18,
    (qty * item.weight * 0.06 + (cost / 30000)) * item.heatFactor * city.policeMult
  );

  const nextSat = applyTradeSaturation(state.saturation, state.cityId, commodityId, -qty);

  return {
    ...state,
    dirtyCash,
    cleanCash,
    heat: Math.min(100, Math.round((state.heat + heatGain) * 10) / 10),
    inventory: {
      ...state.inventory,
      [commodityId]: { qty: newQty, avgCost: newAvg },
    },
    saturation: nextSat,
  };
}

export function sellCommodity(
  state: GameState,
  commodityId: string,
  qty: number
): GameState {
  if (qty <= 0 || state.activeRaid || state.gameOver) return state;
  const item = COMMODITY_MAP[commodityId];
  const owned = state.inventory[commodityId];
  const price = state.prices[commodityId]?.price;
  if (!item || !owned || owned.qty < qty || !price) return state;

  const revenue = price * qty;
  const remaining = owned.qty - qty;
  const nextInv = { ...state.inventory };
  if (remaining <= 0) {
    delete nextInv[commodityId];
  } else {
    nextInv[commodityId] = { ...owned, qty: remaining };
  }

  const city = CITY_MAP[state.cityId];
  const heatGain = Math.min(
    22,
    (qty * item.weight * 0.08 + revenue / 25000) * item.heatFactor * city.policeMult
  );

  const nextSat = applyTradeSaturation(state.saturation, state.cityId, commodityId, qty);

  return {
    ...state,
    dirtyCash: state.dirtyCash + revenue,
    heat: Math.min(100, Math.round((state.heat + heatGain) * 10) / 10),
    inventory: nextInv,
    saturation: nextSat,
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

  const totalCash = state.cleanCash + state.dirtyCash;
  if (totalCash < target.cost) return state;

  let cleanCash = state.cleanCash;
  let dirtyCash = state.dirtyCash;
  if (cleanCash >= target.cost) {
    cleanCash -= target.cost;
  } else {
    const rem = target.cost - cleanCash;
    cleanCash = 0;
    dirtyCash -= rem;
  }

  return appendLog(
    { ...state, cleanCash, dirtyCash, frontLevel: nextLvl },
    'success',
    `تم تطوير الواجهة الشرعية إلى: ${target.nameAr}!`,
    `Upgraded Legal Front to: ${target.nameEn}!`
  );
}

export function upgradeCargo(state: GameState): GameState {
  const nextLvl = state.cargoLevel + 1;
  const target = CARGO_UPGRADES[nextLvl];
  if (!target) return state;

  const totalCash = state.dirtyCash + state.cleanCash;
  if (totalCash < target.cost) return state;

  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  if (dirtyCash >= target.cost) {
    dirtyCash -= target.cost;
  } else {
    const rem = target.cost - dirtyCash;
    dirtyCash = 0;
    cleanCash -= rem;
  }

  return appendLog(
    { ...state, dirtyCash, cleanCash, cargoLevel: nextLvl },
    'success',
    `تم تطوير اللوجستيات إلى: ${target.nameAr} (سعة ${target.capacity}).`,
    `Upgraded Logistics to: ${target.nameEn} (${target.capacity} capacity).`
  );
}

export function spendCash(state: GameState, cost: number): GameState | null {
  if (state.dirtyCash + state.cleanCash < cost) return null;
  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  if (dirtyCash >= cost) {
    dirtyCash -= cost;
  } else {
    const rem = cost - dirtyCash;
    dirtyCash = 0;
    cleanCash -= rem;
  }
  return { ...state, dirtyCash, cleanCash };
}

export function gangAction(
  state: GameState,
  action:
    | 'hire_runner'
    | 'hire_enforcer'
    | 'hire_driver'
    | 'hire_lawyer'
    | 'pay_bonus'
    | 'buy_light'
    | 'buy_medium'
    | 'buy_heavy'
    | 'buy_safehouse'
    | 'buy_passport'
    | 'buy_vehicle'
): GameState {
  if (action === 'hire_runner') {
    const paid = spendCash(state, GANG_PRICES.runnerHire);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: { ...paid.gang, runners: paid.gang.runners + 1 } },
      'success',
      'تم تجنيد موزّع جديد (+40 سعة شحن).',
      'Hired a new Runner (+40 cargo capacity).'
    );
  }
  if (action === 'hire_enforcer') {
    const paid = spendCash(state, GANG_PRICES.enforcerHire);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: { ...paid.gang, enforcers: paid.gang.enforcers + 1 } },
      'success',
      'تم تجنيد حارس مسلح جديد (+12 قوة نارية).',
      'Hired a new Enforcer (+12 firepower).'
    );
  }
  if (action === 'hire_driver' && !state.gang.hasDriver) {
    const paid = spendCash(state, GANG_PRICES.driverHire);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: { ...paid.gang, hasDriver: true } },
      'success',
      'تم تعيين سائق هروب محترف (+25% فرصة نجاة).',
      'Hired a Getaway Driver (+25% escape odds).'
    );
  }
  if (action === 'hire_lawyer' && !state.gang.hasLawyer) {
    const paid = spendCash(state, GANG_PRICES.lawyerHire);
    if (!paid) return state;
    return appendLog(
      { ...paid, gang: { ...paid.gang, hasLawyer: true } },
      'success',
      'تم التعاقد مع محامي فاسد (يقلل الكفالات والغرامات ويبرّد الـ Heat).',
      'Retained a Corrupt Lawyer (reduces bail, bribes, and cools Heat).'
    );
  }
  if (action === 'pay_bonus') {
    const members = Math.max(1, state.gang.runners + state.gang.enforcers);
    const cost = members * GANG_PRICES.bonusCostPerMember;
    const paid = spendCash(state, cost);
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
    const paid = spendCash(state, GANG_PRICES.lightWeaponCost);
    if (!paid) return state;
    return {
      ...paid,
      gang: { ...paid.gang, lightWeapons: paid.gang.lightWeapons + 1 },
    };
  }
  if (action === 'buy_medium') {
    const paid = spendCash(state, GANG_PRICES.mediumWeaponCost);
    if (!paid) return state;
    return {
      ...paid,
      gang: { ...paid.gang, mediumWeapons: paid.gang.mediumWeapons + 1 },
    };
  }
  if (action === 'buy_heavy') {
    const paid = spendCash(state, GANG_PRICES.heavyWeaponCost);
    if (!paid) return state;
    return {
      ...paid,
      gang: { ...paid.gang, heavyWeapons: paid.gang.heavyWeapons + 1 },
    };
  }
  if (action === 'buy_safehouse' && !state.gang.hasSafeHouse) {
    const paid = spendCash(state, GANG_PRICES.safeHouseCost);
    if (!paid) return state;
    return { ...paid, gang: { ...paid.gang, hasSafeHouse: true } };
  }
  if (action === 'buy_passport' && !state.gang.hasFakePassport) {
    const paid = spendCash(state, GANG_PRICES.fakePassportCost);
    if (!paid) return state;
    return { ...paid, gang: { ...paid.gang, hasFakePassport: true } };
  }
  if (action === 'buy_vehicle' && !state.gang.hasEscapeVehicle) {
    const paid = spendCash(state, GANG_PRICES.escapeVehicleCost);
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
  if (state.gameOver || state.activeRaid) return state;
  let current = { ...state };

  // Handle travel cost & customs check once before ticking days
  if (targetCityId && targetCityId !== current.cityId) {
    const target = CITY_MAP[targetCityId];
    const bribe = withCustomsBribe ? getCustomsBribeCost(current, targetCityId) : 0;
    const totalTravelCost = target.travelCost + bribe;
    const paid = spendCash(current, totalTravelCost);
    if (!paid) return state;
    current = paid;

    const customsRisk = calculateCustomsRisk(current, targetCityId, withCustomsBribe);
    if (customsRisk > 0) {
      const r = nextRand(current.prngState);
      current.prngState = r.nextState;
      if (r.value < customsRisk) {
        current.cityId = targetCityId;
        current.activeRaid = createRaidEncounter(
          current,
          customsRisk > 0.35 ? 'fbi' : 'police',
          `كمين جمارك أثناء العبور إلى ${target.nameAr}!`,
          `Customs interception while crossing into ${target.nameEn}!`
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
    current = appendLog(
      current,
      'info',
      `وصلت إلى ${target.nameAr}${withCustomsBribe ? ' (بعد رشوة الجمارك)' : ''}.`,
      `Arrived in ${target.nameEn}${withCustomsBribe ? ' (customs bribed)' : ''}.`
    );
  }

  for (let i = 0; i < days; i++) {
    current.day += 1;
    current.launderedToday = 0;

    // 1. Debt interest
    if (current.debt > 0) {
      current.debt = Math.round(current.debt * (1 + current.debtInterestRate));
    }

    // 2. Front passive income & daily upkeep (Front + Cargo + Gang wages)
    const front = FRONT_UPGRADES[current.frontLevel];
    const cargo = CARGO_UPGRADES[current.cargoLevel];
    const gangWages =
      current.gang.runners * GANG_PRICES.runnerDailyWage +
      current.gang.enforcers * GANG_PRICES.enforcerDailyWage +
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

    // 3. Bank tick
    const bankTick = processDailyBankTick(current);
    current.bank = bankTick.nextBank;
    current.cleanCash += bankTick.cleanCashAdded;
    current.prngState = bankTick.nextPrng;
    for (const l of bankTick.logs) {
      current = appendLog(current, l.type, l.ar, l.en);
    }

    // 4. Heat & Suspicion natural decay
    const lawyerCool = current.gang.hasLawyer ? 1.5 : 0;
    const heatDecay = 2.2 + front.heatDecayBonus + lawyerCool;
    current.heat = Math.max(0, Math.round((current.heat - heatDecay) * 10) / 10);
    current.suspicion = Math.max(0, current.suspicion - 3);

    // 5. Saturation decay & Rival Marco turn
    current.saturation = decayAllSaturation(current.saturation, 1);
    const rivalRes = processRivalTurn(current);
    current.rival = rivalRes.nextRival;
    current.saturation = rivalRes.nextSaturation;
    current.prngState = rivalRes.nextPrng;
    if (rivalRes.log) {
      current = appendLog(current, 'rival', rivalRes.log.ar, rivalRes.log.en);
    }

    // 6. Regenerate prices for current city
    const pRes = generateCityPrices(
      current.cityId,
      current.saturation,
      current.prices,
      current.prngState
    );
    current.prices = pRes.prices;
    current.prngState = pRes.nextPrng;

    // 7. Audit check if Suspicion is high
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
          `تفتيش ضريبي مفاجئ! غرامة $${fine.toLocaleString()} وارتفاع الـ Heat.`,
          `Surprise financial audit! Fined $${fine.toLocaleString()} and Heat spiked.`
        );
        break;
      }
    }

    // 8. Raid trigger if Heat is high
    if (current.heat >= 55) {
      const rRaid = nextRand(current.prngState);
      current.prngState = rRaid.nextState;
      const raidProb = current.heat >= 85 ? 0.35 : 0.14;
      if (rRaid.value < raidProb) {
        const isFBI = current.heat >= 78;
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
        break; // Stop week skip on urgent encounter
      }
    }

    // 9. Check end of duration
    if (current.maxDays !== null && current.day >= current.maxDays) {
      current.gameOver = true;
      current.victory = true;
      current.endReasonAr = `أنهيت مدة الجولة (${current.maxDays} يوم) بنجاح!`;
      current.endReasonEn = `You completed the ${current.maxDays}-day run!`;
      break;
    }
  }

  return current;
}