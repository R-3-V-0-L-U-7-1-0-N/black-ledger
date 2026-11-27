import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  CARGO_UPGRADES,
  DURATION_CONFIGS,
  FRONT_UPGRADES,
  GANG_PRICES,
} from '../data/upgrades';
import { DifficultyLevel, DurationMode, GameState, PagerMessage } from './types';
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
import {
  createInitialCouncil,
  createInitialRivals,
  processRivalsAndCouncilTurn,
} from './council';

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
  const { prices, nextPrng } = generateCityPrices('bronx', {}, null, seed);
  const rivals = createInitialRivals();
  const council = createInitialCouncil();

  const initial: GameState = {
    seed,
    prngState: nextPrng,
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
        textAr: 'أهلاً بك في Black Ledger. نافس العصابات الـ 7 واكسب كرسي العرّاب!',
        textEn: 'Welcome to Black Ledger. Outsmart the 7 syndicates and claim the Godfather seat!',
      },
    ],
  };

  return initial;
}

export function calculateNetWorth(state: GameState): number {
  const invValue = Object.entries(state.inventory).reduce((sum, [id, item]) => {
    const p = state.prices[id]?.price ?? item.avgCost;
    return sum + item.qty * p;
  }, 0);
  const cdsVal = state.bank.cds.reduce((s, c) => s + c.principal, 0);
  const bondsVal = state.bank.bonds.reduce((s, b) => s + b.principal, 0);
  return (
    state.dirtyCash +
    state.cleanCash +
    state.bank.checking +
    state.bank.offshore +
    cdsVal +
    bondsVal +
    invValue -
    state.debt
  );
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
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const heatGain = Math.min(
    22,
    (qty * item.weight * 0.06 + cost / 30000) *
      item.heatFactor *
      city.policeMult *
      diff.heatGainMult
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
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const heatGain = Math.min(
    25,
    (qty * item.weight * 0.08 + revenue / 25000) *
      item.heatFactor *
      city.policeMult *
      diff.heatGainMult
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

export function takeEmergencyLoan(state: GameState): GameState {
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  if (!diff.allowLoanShark || state.gameOver || state.activeRaid) return state;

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
  if (!diff.allowStreetHustle || state.hustledToday || state.gameOver || state.activeRaid) {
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
  if (state.gameOver || state.activeRaid || state.council?.electionPending) return state;
  let current: GameState = {
    ...state,
    rivals: state.rivals?.length ? state.rivals : createInitialRivals(),
    council: state.council || createInitialCouncil(),
  };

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
    current.hustledToday = false;
    const diff = DIFFICULTY_CONFIGS[current.difficulty || 'medium'];

    if (current.debt > 0) {
      current.debt = Math.round(current.debt * (1 + current.debtInterestRate));
    }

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

    const bankTick = processDailyBankTick(current);
    current.bank = bankTick.nextBank;
    current.cleanCash += bankTick.cleanCashAdded;
    current.prngState = bankTick.nextPrng;
    for (const l of bankTick.logs) {
      current = appendLog(current, l.type, l.ar, l.en);
    }

    const netWorth = calculateNetWorth(current);
    const heatFloor =
      netWorth >= 10_000_000
        ? diff.heatFloorTenMil
        : netWorth >= 1_000_000
        ? diff.heatFloorMillion
        : 0;

    const lawyerCool = current.gang.hasLawyer ? 1.5 : 0;
    const godfatherCool = current.council.godfatherId === 'player' ? 1.2 : 0;
    const heatDecay = 2.2 + front.heatDecayBonus + lawyerCool + godfatherCool;
    current.heat = Math.max(
      heatFloor,
      Math.round((current.heat - heatDecay) * 10) / 10
    );
    current.suspicion = Math.max(0, current.suspicion - 3);

    if (netWorth > diff.upkeepThreshold) {
      const excess = netWorth - diff.upkeepThreshold;
      const empireTax = Math.round(excess * diff.upkeepRate);
      if (empireTax > 0) {
        if (current.dirtyCash >= empireTax) {
          current.dirtyCash -= empireTax;
        } else {
          const rem = empireTax - current.dirtyCash;
          current.dirtyCash = 0;
          current.cleanCash = Math.max(0, current.cleanCash - rem);
        }
        if (current.day % 5 === 0) {
          current = appendLog(
            current,
            'warn',
            `مصاريف حماية الإمبراطورية اليومية: -$${empireTax.toLocaleString()}`,
            `Daily Empire Protection Upkeep: -$${empireTax.toLocaleString()}`
          );
        }
      }
    }

    // 5. Saturation decay & 7 Rivals + Godfather Council turn
    current.saturation = decayAllSaturation(current.saturation, 1);
    const councilRes = processRivalsAndCouncilTurn(current);
    current.rivals = councilRes.nextRivals;
    current.council = councilRes.nextCouncil;
    current.saturation = councilRes.nextSaturation;
    current.prngState = councilRes.nextPrng;
    current.dirtyCash += councilRes.dirtyCashDelta;
    current.heat = Math.min(100, current.heat + councilRes.heatDelta);

    // Keep legacy `rival` synced with Marco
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

    const pRes = generateCityPrices(
      current.cityId,
      current.saturation,
      current.prices,
      current.prngState
    );
    current.prices = pRes.prices;
    current.prngState = pRes.nextPrng;

    // Pause immediately if Godfather Election Day triggered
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
          `تفتيش ضريبي مفاجئ! غرامة $${fine.toLocaleString()} وارتفاع الـ Heat.`,
          `Surprise financial audit! Fined $${fine.toLocaleString()} and Heat spiked.`
        );
        break;
      }
    }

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
        break;
      }
    }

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