import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  CARGO_UPGRADES,
  ENFORCER_TIERS,
  GANG_PRICES,
} from '../data/upgrades';
import { GameState, LegalCase, RaidEncounter } from './types';
import { nextRand } from './prng';
import {
  decayAllSaturation,
  decayRouteHeat,
  generateCityPrices,
} from './market';

function applyRelocationAndTime(
  state: GameState,
  rng: number,
  targetCityId: string,
  daysElapsed: number
): Pick<
  GameState,
  | 'day'
  | 'cityId'
  | 'saturation'
  | 'routeHeat'
  | 'prices'
  | 'prngState'
  | 'launderedToday'
  | 'hustledToday'
  | 'gameOver'
  | 'victory'
  | 'endReasonAr'
  | 'endReasonEn'
> {
  const rawNextDay = state.day + daysElapsed;
  const reachedMax = state.maxDays !== null && rawNextDay >= state.maxDays;
  const nextDay = reachedMax && state.maxDays !== null ? state.maxDays : rawNextDay;

  const nextSat =
    daysElapsed > 0 ? decayAllSaturation(state.saturation, daysElapsed) : state.saturation;
  const nextRouteHeat =
    daysElapsed > 0 ? decayRouteHeat(state.routeHeat, daysElapsed) : state.routeHeat;

  const pRes = generateCityPrices(
    targetCityId,
    nextSat,
    null,
    rng,
    state.difficulty || 'medium'
  );

  return {
    day: nextDay,
    cityId: targetCityId,
    saturation: nextSat,
    routeHeat: nextRouteHeat,
    prices: pRes.prices,
    prngState: pRes.nextPrng,
    launderedToday: daysElapsed > 0 ? 0 : state.launderedToday,
    hustledToday: daysElapsed > 0 ? false : state.hustledToday,
    gameOver: reachedMax ? true : state.gameOver,
    victory: reachedMax ? true : state.victory,
    endReasonAr: reachedMax
      ? `أنهيت مدة الجولة (${state.maxDays} يوم) بنجاح!`
      : state.endReasonAr,
    endReasonEn: reachedMax
      ? `You completed the ${state.maxDays}-day run!`
      : state.endReasonEn,
  };
}

export function spendCashOrChecking(
  state: GameState,
  cost: number
): {
  dirtyCash: number;
  cleanCash: number;
  checking: number;
  usedFromChecking: number;
} | null {
  const available = state.dirtyCash + state.cleanCash + state.bank.checking;
  if (available < cost) return null;

  let rem = cost;
  let dirtyCash = state.dirtyCash;
  let cleanCash = state.cleanCash;
  let checking = state.bank.checking;
  let usedFromChecking = 0;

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

  if (rem > 0) {
    usedFromChecking = Math.min(checking, rem);
    checking = Math.max(0, checking - rem);
  }

  return { dirtyCash, cleanCash, checking, usedFromChecking };
}

export function getActiveFirepower(state: GameState): number {
  const city = CITY_MAP[state.cityId];
  const canUseHeavy =
    !city.isInternational ||
    (CARGO_UPGRADES[state.cargoLevel]?.allowsHeavyWeaponTransit ?? false);

  const tierIdx = Math.max(
    0,
    Math.min(ENFORCER_TIERS.length - 1, (state.gang.enforcerTier || 1) - 1)
  );
  const tierMult = ENFORCER_TIERS[tierIdx].multiplier;

  const enforcerPower = state.gang.enforcers * GANG_PRICES.enforcerFirepower;
  const lightPower = state.gang.lightWeapons * GANG_PRICES.lightWeaponPower;
  const mediumPower = canUseHeavy
    ? state.gang.mediumWeapons * GANG_PRICES.mediumWeaponPower
    : 0;
  const heavyPower = canUseHeavy
    ? state.gang.heavyWeapons * GANG_PRICES.heavyWeaponPower
    : 0;

  return Math.round((enforcerPower + lightPower + mediumPower + heavyPower) * tierMult);
}

export function getEscapeChance(state: GameState, isFBI: boolean): number {
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  let chance = isFBI ? 20 : 38;
  if (state.gang.hasDriver) chance += 24;
  if (state.gang.hasSafeHouse) chance += 16;
  if (state.gang.hasFakePassport) chance += 14;
  if (state.gang.hasEscapeVehicle) chance += 14;
  if (diff.id === 'legendary') chance -= 10;
  else if (diff.id === 'hard') chance -= 5;
  return Math.max(10, Math.min(90, chance));
}

export function createRaidEncounter(
  state: GameState,
  agency: 'police' | 'fbi',
  reasonAr: string,
  reasonEn: string
): RaidEncounter {
  const isFBI = agency === 'fbi';
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const severity = isFBI
    ? Math.min(10, Math.max(5, Math.round(state.heat / 10)))
    : Math.min(6, Math.max(2, Math.round(state.heat / 16)));

  const baseReq = isFBI ? 65 + severity * 18 : 25 + severity * 10;
  const requiredFirepower = Math.round(baseReq * diff.raidPowerMult);
  const myPower = getActiveFirepower(state);
  const ratio = myPower / Math.max(1, requiredFirepower);
  const firefightChance = Math.max(8, Math.min(90, Math.round(ratio * 65)));

  const lawyerDiscount = state.gang.hasLawyer ? 0.65 : 1.0;
  const bribeCost = Math.round(
    (isFBI ? 45000 + severity * 14000 : 8000 + severity * 3000) * lawyerDiscount
  );
  const bailCost = Math.round(
    (isFBI ? 25000 + severity * 7000 : 5000 + severity * 1500) * lawyerDiscount
  );
  const bribeChance = isFBI ? 60 : 88;

  return {
    agency,
    severity,
    requiredFirepower,
    bribeCost,
    bribeChance,
    bailCost,
    escapeChance: getEscapeChance(state, isFBI),
    firefightChance,
    reasonAr,
    reasonEn,
  };
}

function getInventoryValue(state: GameState): number {
  let total = 0;
  for (const [id, item] of Object.entries(state.inventory)) {
    const p = state.prices[id]?.price ?? COMMODITY_MAP[id]?.basePrice ?? 0;
    total += item.qty * p;
  }
  return Math.round(total);
}

export function resolveRaidChoice(
  state: GameState,
  choice: 'escape' | 'firefight' | 'fallguy' | 'bribe'
): {
  nextState: GameState;
  logType: 'success' | 'warn' | 'danger';
  ar: string;
  en: string;
} {
  const raid = state.activeRaid;
  if (!raid) {
    return { nextState: state, logType: 'warn', ar: '', en: '' };
  }

  const r = nextRand(state.prngState);
  const rng = r.nextState;
  const roll = r.value * 100;

  // 1. Tactical Escape
  if (choice === 'escape') {
    if (roll <= raid.escapeChance) {
      const dirtyLost = Math.round(state.dirtyCash * 0.45);
      const relocated = applyRelocationAndTime(state, rng, 'bronx', 0);
      return {
        nextState: {
          ...state,
          ...relocated,
          dirtyCash: state.dirtyCash - dirtyLost,
          inventory: {},
          heat: Math.max(25, state.heat - 25),
          activeRaid: null,
        },
        logType: 'warn',
        ar: `نجحت في الهروب التكتيكي! خسرت بضاعة جيبك و$${dirtyLost.toLocaleString()} كاش قذر، لكنك حي وأموالك البنكية والأوفشور سليمة.`,
        en: `Tactical escape succeeded! Lost pocket cargo & $${dirtyLost.toLocaleString()} dirty cash, but Bank & Offshore are safe.`,
      };
    }
    return initiateLegalCase(state, rng, raid.agency, raid.reasonAr, raid.reasonEn);
  }

  // 2. Armed Firefight
  if (choice === 'firefight') {
    if (roll <= raid.firefightChance) {
      const tierReduction = (state.gang.enforcerTier || 1) >= 3 ? 1 : 0;
      const rawLoss = Math.max(1, Math.floor(raid.severity / 3) - tierReduction);
      const lostEnforcers = Math.min(state.gang.enforcers, rawLoss);
      return {
        nextState: {
          ...state,
          prngState: rng,
          heat: 100,
          gang: {
            ...state.gang,
            enforcers: state.gang.enforcers - lostEnforcers,
            loyalty: Math.max(10, state.gang.loyalty - 8),
          },
          activeRaid: null,
        },
        logType: 'success',
        ar: `كسرت الحصار في اشتباك مسلح! احتفظت ببضاعتك، لكنك فقدت ${lostEnforcers} من الحراس والـ Heat وصل 100%.`,
        en: `Broke the siege in a firefight! Kept all cargo, lost ${lostEnforcers} enforcers, Heat maxed at 100%.`,
      };
    }
    return initiateLegalCase(state, rng, raid.agency, raid.reasonAr, raid.reasonEn);
  }

  // 3. Fall Guy + Lawyer Bail (uses Cash + Checking)
  if (choice === 'fallguy') {
    const hasMember = state.gang.runners > 0 || state.gang.enforcers > 0;
    const paid = spendCashOrChecking(state, raid.bailCost);
    if (!hasMember || !paid) {
      return {
        nextState: state,
        logType: 'warn',
        ar: 'تحتاج لفرد عصابة على الأقل ورصيد كافٍ (كاش أو بنك جاري) لدفع الكفالة.',
        en: 'You need at least one gang member and enough funds (cash or checking) for bail.',
      };
    }

    const nextRunners =
      state.gang.runners > 0 ? state.gang.runners - 1 : state.gang.runners;
    const nextEnforcers =
      state.gang.runners === 0 && state.gang.enforcers > 0
        ? state.gang.enforcers - 1
        : state.gang.enforcers;

    const bankNoteAr =
      paid.usedFromChecking > 0
        ? ` (سُحب $${paid.usedFromChecking.toLocaleString()} من الحساب الجاري)`
        : '';
    const bankNoteEn =
      paid.usedFromChecking > 0
        ? ` ($${paid.usedFromChecking.toLocaleString()} drawn from Checking)`
        : '';

    return {
      nextState: {
        ...state,
        prngState: rng,
        dirtyCash: paid.dirtyCash,
        cleanCash: paid.cleanCash,
        bank: { ...state.bank, checking: paid.checking },
        heat: Math.max(15, state.heat - 35),
        gang: {
          ...state.gang,
          runners: nextRunners,
          enforcers: nextEnforcers,
          loyalty: Math.max(5, state.gang.loyalty - 30),
        },
        activeRaid: null,
      },
      logType: 'warn',
      ar: `ضحّيت بأحد رجالك ككبش فداء ودفعت كفالة $${raid.bailCost.toLocaleString()}${bankNoteAr}. انخفض الولاء (-30).`,
      en: `Sacrificed a gang member as fall guy and paid $${raid.bailCost.toLocaleString()} bail${bankNoteEn}. Loyalty dropped (-30).`,
    };
  }

  // 4. Emergency Bribe (uses Cash + Checking)
  const paid = spendCashOrChecking(state, raid.bribeCost);
  if (!paid) {
    return {
      nextState: state,
      logType: 'warn',
      ar: 'لا تملك رصيدًا كافيًا (كاش أو بنك جاري) لدفع الرشوة الطارئة.',
      en: 'Not enough funds (cash or checking) for the emergency bribe.',
    };
  }

  const bankNoteAr =
    paid.usedFromChecking > 0
      ? ` (سُحب $${paid.usedFromChecking.toLocaleString()} من البنك الجاري)`
      : '';
  const bankNoteEn =
    paid.usedFromChecking > 0
      ? ` ($${paid.usedFromChecking.toLocaleString()} from Checking)`
      : '';

  if (roll <= raid.bribeChance) {
    return {
      nextState: {
        ...state,
        prngState: rng,
        dirtyCash: paid.dirtyCash,
        cleanCash: paid.cleanCash,
        bank: { ...state.bank, checking: paid.checking },
        heat: Math.max(10, state.heat - 40),
        activeRaid: null,
      },
      logType: 'success',
      ar: `تم قبول الرشوة ($${raid.bribeCost.toLocaleString()})${bankNoteAr} وإغلاق ملف المداهمة مؤقتًا.`,
      en: `Bribe ($${raid.bribeCost.toLocaleString()})${bankNoteEn} accepted! Raid file closed.`,
    };
  }

  // Bribe rejected -> arrested & sent to Custody / Federal Trial!
  return initiateLegalCase(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      bank: { ...state.bank, checking: paid.checking },
    },
    rng,
    raid.agency,
    'تم رفض الرشوة والقبض عليك متلبسًا!',
    'Bribe rejected — arrested on the spot!'
  );
}

/**
 * Replaces instant Game Over with Police Custody or FBI Federal Trial.
 */
function initiateLegalCase(
  state: GameState,
  rng: number,
  agency: 'police' | 'fbi',
  reasonAr: string,
  reasonEn: string
): {
  nextState: GameState;
  logType: 'danger';
  ar: string;
  en: string;
} {
  const isFBI = agency === 'fbi';
  const seizedCargoValue = getInventoryValue(state);
  const seizedDirtyCash = isFBI
    ? state.dirtyCash
    : Math.round(state.dirtyCash * 0.35);

  const lawyerDisc = state.gang.hasLawyer ? 0.65 : 1.0;

  let caseStrength = isFBI ? 45 : 28;
  caseStrength += Math.round(state.heat * 0.35);
  caseStrength += Math.round(state.suspicion * 0.32);
  if (seizedCargoValue > 0)
    caseStrength += Math.min(25, Math.round(Math.log10(seizedCargoValue + 10) * 5));
  caseStrength -= state.frontLevel * 5;
  if (state.gang.hasLawyer) caseStrength -= 20;
  caseStrength = Math.max(12, Math.min(95, caseStrength));

  const liquidAndChecking =
    state.dirtyCash - seizedDirtyCash + state.cleanCash + state.bank.checking;

  const bailCost = Math.round(
    Math.max(3500, Math.min(60000, 4000 + seizedCargoValue * 0.12 + state.heat * 80)) *
      lawyerDisc
  );

  const pleaFine = Math.round(
    Math.max(15000, liquidAndChecking * 0.35 + seizedCargoValue * 0.15) * lawyerDisc
  );

  const defenseLegalFee = Math.round((isFBI ? 18000 : 4000) * lawyerDisc);

  const acquittalChance = Math.max(
    12,
    Math.min(
      88,
      Math.round(
        50 +
          (state.gang.hasLawyer ? 24 : 0) +
          (seizedCargoValue === 0 ? 22 : -12) -
          state.suspicion * 0.45 -
          state.heat * 0.18
      )
    )
  );

  const defenseWinChance = Math.max(
    10,
    Math.min(86, Math.round(100 - caseStrength + (state.gang.hasLawyer ? 12 : 0)))
  );

  const legalCase: LegalCase = {
    agency,
    caseStrength,
    bailCost,
    pleaFine,
    defenseLegalFee,
    acquittalChance,
    defenseWinChance,
    seizedCargoValue,
    seizedDirtyCash,
    reasonAr,
    reasonEn,
  };

  return {
    nextState: {
      ...state,
      prngState: rng,
      dirtyCash: Math.max(0, state.dirtyCash - seizedDirtyCash),
      inventory: {},
      activeRaid: null,
      activeTrial: legalCase,
    },
    logType: 'danger',
    ar: isFBI
      ? `تم القبض عليك من الـ FBI وإحالتك لمحاكمة فيدرالية! (صودرت البضاعة و$${seizedDirtyCash.toLocaleString()} كاش قذر).`
      : `تم احتجازك في قسم الشرطة! (صودرت البضاعة و$${seizedDirtyCash.toLocaleString()} كاش قذر). اختر مسارك القانوني.`,
    en: isFBI
      ? `Arrested by the FBI and indicted for Federal Trial! (Cargo & $${seizedDirtyCash.toLocaleString()} dirty cash seized).`
      : `Detained at the Police Precinct! (Cargo & $${seizedDirtyCash.toLocaleString()} dirty cash seized). Choose your legal move.`,
  };
}

export function resolveTrialChoice(
  state: GameState,
  choice: 'bail' | 'acquittal' | 'detention' | 'defense' | 'plea' | 'flip',
  targetRivalId?: string
): {
  nextState: GameState;
  logType: 'success' | 'warn' | 'danger';
  ar: string;
  en: string;
} {
  const trial = state.activeTrial;
  if (!trial) {
    return { nextState: state, logType: 'warn', ar: '', en: '' };
  }

  const r = nextRand(state.prngState);
  const rng = r.nextState;
  const roll = r.value * 100;

  // === POLICE CUSTODY OPTIONS ===
  if (trial.agency === 'police') {
    if (choice === 'bail') {
      const paid = spendCashOrChecking(state, trial.bailCost);
      if (!paid) {
        return {
          nextState: state,
          logType: 'warn',
          ar: 'لا تملك رصيدًا كافيًا (كاش أو بنك جاري) لدفع الكفالة.',
          en: 'Not enough funds (cash or checking) to post bail.',
        };
      }
      return {
        nextState: {
          ...state,
          prngState: rng,
          dirtyCash: paid.dirtyCash,
          cleanCash: paid.cleanCash,
          bank: { ...state.bank, checking: paid.checking },
          heat: Math.max(15, state.heat - 30),
          activeTrial: null,
        },
        logType: 'success',
        ar: `دفعت كفالة القسم ($${trial.bailCost.toLocaleString()}) وخرجت فورًا بدون سجن.`,
        en: `Posted precinct bail ($${trial.bailCost.toLocaleString()}) and walked out immediately.`,
      };
    }

    if (choice === 'acquittal') {
      if (roll <= trial.acquittalChance) {
        return {
          nextState: {
            ...state,
            prngState: rng,
            heat: Math.max(10, state.heat - 35),
            suspicion: Math.max(0, state.suspicion - 10),
            activeTrial: null,
          },
          logType: 'success',
          ar: 'حكم القاضي بالبراءة لعدم كفاية الأدلة! خرجت فورًا بدون غرامة أو حبس.',
          en: 'Case dismissed for insufficient evidence! Acquitted with zero fine or jail time.',
        };
      }
      const fine = Math.min(state.cleanCash + state.bank.checking, 2500);
      const paid = spendCashOrChecking(state, fine);
      const relocated = applyRelocationAndTime(state, rng, 'bronx', 3);
      return {
        nextState: {
          ...state,
          ...relocated,
          dirtyCash: paid ? paid.dirtyCash : state.dirtyCash,
          cleanCash: paid ? paid.cleanCash : state.cleanCash,
          bank: { ...state.bank, checking: paid ? paid.checking : state.bank.checking },
          heat: 20,
          activeTrial: null,
        },
        logType: 'warn',
        ar: `رُفض الطعن! قضيت 3 أيام حبسًا في القسم مع غرامة $${fine.toLocaleString()} ثم خرجت لتكمل طريقك.`,
        en: `Dismissal motion denied! Served 3 days detention and fined $${fine.toLocaleString()}, now back on the streets.`,
      };
    }

    // Short Detention (guaranteed non-lethal)
    const relocated = applyRelocationAndTime(state, rng, 'bronx', 3);
    return {
      nextState: {
        ...state,
        ...relocated,
        heat: 18,
        activeTrial: null,
      },
      logType: 'warn',
      ar: 'قضيت 3 أيام احتجاز لدى الشرطة وخرجت بحساباتك البنكية والأوفشور سليمة.',
      en: 'Served 3 days in police custody; Bank & Offshore accounts remained untouched.',
    };
  }

  // === FBI FEDERAL TRIAL OPTIONS ===

  // 1. Plea Deal
  if (choice === 'plea') {
    const available = state.dirtyCash + state.cleanCash + state.bank.checking;
    const actualFine = Math.min(available, trial.pleaFine);
    const paid = spendCashOrChecking(state, actualFine);
    const relocated = applyRelocationAndTime(state, rng, 'bronx', 5);

    return {
      nextState: {
        ...state,
        ...relocated,
        dirtyCash: paid ? paid.dirtyCash : 0,
        cleanCash: paid ? paid.cleanCash : 0,
        bank: { ...state.bank, checking: paid ? paid.checking : 0 },
        heat: 20,
        suspicion: 15,
        activeTrial: null,
      },
      logType: 'warn',
      ar: `وقّعت صفقة إقرار بالذنب! دفعت غرامة فيدرالية $${actualFine.toLocaleString()} وقضيت 5 أيام سجنًا، لكنك نجوت وحميت حساب الأوفشور.`,
      en: `Accepted Federal Plea Deal! Paid $${actualFine.toLocaleString()} fine and served 5 days, surviving with Offshore intact.`,
    };
  }

  // 2. Flip / Informant against a Council Rival
  if (choice === 'flip' && targetRivalId) {
    const target = state.rivals.find((rv) => rv.id === targetRivalId);
    if (!target) {
      return {
        nextState: state,
        logType: 'warn',
        ar: 'اختر منافسًا للوشاية به أولاً.',
        en: 'Select a rival to flip on first.',
      };
    }

    const reducedFine = Math.round(trial.pleaFine * 0.25);
    const available = state.dirtyCash + state.cleanCash + state.bank.checking;
    const actualFine = Math.min(available, reducedFine);
    const paid = spendCashOrChecking(state, actualFine);
    const relocated = applyRelocationAndTime(state, rng, 'bronx', 2);

    const nextRivals = state.rivals.map((rv) => {
      if (rv.id === targetRivalId) {
        return {
          ...rv,
          netWorth: Math.max(5000, Math.round(rv.netWorth * 0.72)),
          relation: -100,
          bribedForElection: false,
          lastActionAr: 'تعرّض لملاحقة فيدرالية بسبب وشايتك ضده!',
          lastActionEn: 'Hit by a federal indictment after you flipped on them!',
        };
      }
      return {
        ...rv,
        relation: Math.max(-100, rv.relation - 20),
      };
    });

    return {
      nextState: {
        ...state,
        ...relocated,
        dirtyCash: paid ? paid.dirtyCash : state.dirtyCash,
        cleanCash: paid ? paid.cleanCash : state.cleanCash,
        bank: { ...state.bank, checking: paid ? paid.checking : state.bank.checking },
        heat: 15,
        suspicion: 10,
        rivals: nextRivals,
        gang: {
          ...state.gang,
          loyalty: Math.max(5, state.gang.loyalty - 35),
        },
        activeTrial: null,
      },
      logType: 'warn',
      ar: `سلّمت ملف ${target.nameAr} للـ FBI! خرجت بعد يومين بغرامة مخففة ($${actualFine.toLocaleString()})، لكن سمعتك تضررت وانهار ولاء العصابة (-35).`,
      en: `Flipped on ${target.nameEn} to the FBI! Out in 2 days with a light fine ($${actualFine.toLocaleString()}), but Council hates you and Gang Loyalty plunged (-35).`,
    };
  }

  // 3. Full Legal Defense
  if (roll <= trial.defenseWinChance) {
    const fee = Math.min(
      state.dirtyCash + state.cleanCash + state.bank.checking,
      trial.defenseLegalFee
    );
    const paid = spendCashOrChecking(state, fee);
    return {
      nextState: {
        ...state,
        prngState: rng,
        dirtyCash: paid ? paid.dirtyCash : state.dirtyCash,
        cleanCash: paid ? paid.cleanCash : state.cleanCash,
        bank: { ...state.bank, checking: paid ? paid.checking : state.bank.checking },
        heat: 22,
        suspicion: 10,
        activeTrial: null,
      },
      logType: 'success',
      ar: `براءة فيدرالية! نجح دفاعك القانوني في إسقاط التهم مقابل أتعاب $${fee.toLocaleString()} وحساباتك البنكية سليمة بالكامل.`,
      en: `FEDERAL ACQUITTAL! Your defense beat the charges for $${fee.toLocaleString()} in legal fees. All bank accounts remain intact!`,
    };
  }

  // Lost Federal Trial -> Asset Freeze! Survive ONLY if Offshore >= $10,000
  if (state.bank.offshore >= 10000) {
    const relocated = applyRelocationAndTime(state, rng, 'bronx', 10);
    return {
      nextState: {
        ...state,
        ...relocated,
        dirtyCash: 0,
        cleanCash: 0,
        inventory: {},
        heat: 20,
        suspicion: 10,
        bank: {
          ...state.bank,
          checking: 0,
        },
        activeTrial: null,
      },
      logType: 'danger',
      ar: 'خسرت المحاكمة الفيدرالية! تم تجميد حسابك الجاري ومصادرة كاشك، لكن حساب الأوفشور أنقذك بعد 10 أيام سجن للعودة من جديد.',
      en: 'Convicted in Federal Court! Cash & Checking frozen, but your Offshore account rescued you after 10 days to rebuild.',
    };
  }

  return {
    nextState: {
      ...state,
      prngState: rng,
      activeTrial: null,
      gameOver: true,
      victory: false,
      endReasonAr:
        'أُدنت في المحكمة الفيدرالية وتمت مصادرة كامل أصولك المحلية دون حساب أوفشور ($10K+) للنجاة.',
      endReasonEn:
        'Convicted in Federal Trial with all domestic assets seized and no Offshore safety net ($10K+).',
    },
    logType: 'danger',
    ar: 'انتهت الإمبراطورية! خسرت المحاكمة الفيدرالية بدون شبكة أمان أوفشور.',
    en: 'Game Over! Lost Federal Trial with no Offshore backup.',
  };
}