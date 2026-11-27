import { CITY_MAP } from '../data/cities';
import { CARGO_UPGRADES, GANG_PRICES } from '../data/upgrades';
import { GameState, RaidEncounter } from './types';
import { nextRand } from './prng';

function spendCashOrChecking(
  state: GameState,
  cost: number
): { dirtyCash: number; cleanCash: number; checking: number } | null {
  const available = state.dirtyCash + state.cleanCash + state.bank.checking;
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

  if (rem > 0) {
    checking = Math.max(0, checking - rem);
  }

  return { dirtyCash, cleanCash, checking };
}

export function getActiveFirepower(state: GameState): number {
  const city = CITY_MAP[state.cityId];
  const canUseHeavy =
    !city.isInternational ||
    (CARGO_UPGRADES[state.cargoLevel]?.allowsHeavyWeaponTransit ?? false);

  const enforcerPower = state.gang.enforcers * GANG_PRICES.enforcerFirepower;
  const lightPower = state.gang.lightWeapons * GANG_PRICES.lightWeaponPower;
  const mediumPower = canUseHeavy
    ? state.gang.mediumWeapons * GANG_PRICES.mediumWeaponPower
    : 0;
  const heavyPower = canUseHeavy
    ? state.gang.heavyWeapons * GANG_PRICES.heavyWeaponPower
    : 0;

  return enforcerPower + lightPower + mediumPower + heavyPower;
}

export function getEscapeChance(state: GameState, isFBI: boolean): number {
  let chance = isFBI ? 22 : 38;
  if (state.gang.hasDriver) chance += 25;
  if (state.gang.hasSafeHouse) chance += 18;
  if (state.gang.hasFakePassport) chance += 14;
  if (state.gang.hasEscapeVehicle) chance += 15;
  return Math.max(10, Math.min(92, chance));
}

export function createRaidEncounter(
  state: GameState,
  agency: 'police' | 'fbi',
  reasonAr: string,
  reasonEn: string
): RaidEncounter {
  const isFBI = agency === 'fbi';
  const severity = isFBI
    ? Math.min(10, Math.max(5, Math.round(state.heat / 10)))
    : Math.min(6, Math.max(2, Math.round(state.heat / 16)));

  const requiredFirepower = isFBI ? 50 + severity * 14 : 20 + severity * 8;
  const myPower = getActiveFirepower(state);
  const ratio = myPower / Math.max(1, requiredFirepower);
  const firefightChance = Math.max(8, Math.min(92, Math.round(ratio * 65)));

  const lawyerDiscount = state.gang.hasLawyer ? 0.65 : 1.0;
  const bribeCost = Math.round(
    (isFBI ? 45000 + severity * 12000 : 8000 + severity * 3000) * lawyerDiscount
  );
  const bailCost = Math.round(
    (isFBI ? 25000 + severity * 6000 : 5000 + severity * 1500) * lawyerDiscount
  );

  return {
    agency,
    severity,
    requiredFirepower,
    bribeCost,
    bailCost,
    escapeChance: getEscapeChance(state, isFBI),
    firefightChance,
    reasonAr,
    reasonEn,
  };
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
    return { nextState: state, logType: 'info' as 'warn', ar: '', en: '' };
  }

  const r = nextRand(state.prngState);
  let rng = r.nextState;
  const roll = r.value * 100;

  // 1. Tactical Escape
  if (choice === 'escape') {
    if (roll <= raid.escapeChance) {
      const dirtyLost = Math.round(state.dirtyCash * 0.45);
      return {
        nextState: {
          ...state,
          prngState: rng,
          cityId: 'bronx',
          dirtyCash: state.dirtyCash - dirtyLost,
          inventory: {},
          heat: Math.max(25, state.heat - 25),
          activeRaid: null,
        },
        logType: 'warn',
        ar: `نجحت في الهروب التكتيكي! خسرت بضاعة جيبك و$${dirtyLost.toLocaleString()} كاش قذر، لكنك حي وأموالك البنكية والأوفشور سليمة.`,
        en: `Tactical escape succeeded! Lost pocket cargo & $${dirtyLost.toLocaleString()} dirty cash, but you survived with Bank & Offshore intact.`,
      };
    }
    return handleCapture(state, rng, raid.agency === 'fbi');
  }

  // 2. Armed Firefight
  if (choice === 'firefight') {
    if (roll <= raid.firefightChance) {
      const lostEnforcers = Math.min(
        state.gang.enforcers,
        Math.max(1, Math.floor(raid.severity / 4))
      );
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
        ar: `كسرت الحصار في اشتباك مسلح! احتفظت بكامل بضاعتك، لكنك فقدت ${lostEnforcers} من الحراس والـ Heat وصل 100%.`,
        en: `Broke the siege in a firefight! Kept all cargo, lost ${lostEnforcers} enforcers, and Heat maxed at 100%.`,
      };
    }
    return handleCapture(state, rng, raid.agency === 'fbi');
  }

  // 3. Fall Guy + Lawyer Bail (uses Cash + Bank Checking)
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
      ar: `ضحّيت بأحد رجالك ككبش فداء ودفعت كفالة $${raid.bailCost.toLocaleString()}. خرجت من المأزق لكن ولاء العصابة انهار (-30).`,
      en: `Sacrificed a gang member as fall guy and paid $${raid.bailCost.toLocaleString()} bail. Escaped prison, but gang loyalty plunged (-30).`,
    };
  }

  // 4. Emergency Bribe (uses Cash + Bank Checking)
  const paid = spendCashOrChecking(state, raid.bribeCost);
  if (!paid) {
    return {
      nextState: state,
      logType: 'warn',
      ar: 'لا تملك رصيدًا كافيًا (كاش أو بنك جاري) لدفع الرشوة الطارئة.',
      en: 'Not enough funds (cash or checking) for the emergency bribe.',
    };
  }

  const acceptChance = raid.agency === 'fbi' ? 60 : 88;
  if (roll <= acceptChance) {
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
      ar: `تم قبول الرشوة ($${raid.bribeCost.toLocaleString()}) وإغلاق ملف المداهمة مؤقتًا.`,
      en: `Bribe ($${raid.bribeCost.toLocaleString()}) accepted! Raid file closed for now.`,
    };
  }

  return handleCapture(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      bank: { ...state.bank, checking: paid.checking },
    },
    rng,
    raid.agency === 'fbi'
  );
}

function handleCapture(
  state: GameState,
  rng: number,
  isFBI: boolean
): {
  nextState: GameState;
  logType: 'danger';
  ar: string;
  en: string;
} {
  if (state.bank.offshore >= 10000) {
    const frozenChecking = state.bank.checking;
    return {
      nextState: {
        ...state,
        prngState: rng,
        day: state.day + (isFBI ? 7 : 3),
        cityId: 'bronx',
        dirtyCash: 0,
        inventory: {},
        heat: 20,
        bank: {
          ...state.bank,
          checking: isFBI ? 0 : frozenChecking,
        },
        activeRaid: null,
      },
      logType: 'danger',
      ar: isFBI
        ? 'تم القبض عليك وتجميد حسابك الجاري ومصادرة الكاش القذر والبضاعة! لكن حساب الأوفشور أنقذك بعد 7 أيام للعودة من جديد.'
        : 'تم احتجازك لـ 3 أيام ومصادرة البضاعة والكاش القذر. حسابك البنكي والأوفشور أنقذاك.',
      en: isFBI
        ? 'Captured by the FBI! Dirty cash, cargo, and checking account frozen. Your Offshore account saved you—back on the streets after 7 days.'
        : 'Detained for 3 days; cargo & dirty cash seized. Your bank & offshore funds kept you in the game.',
    };
  }

  return {
    nextState: {
      ...state,
      prngState: rng,
      activeRaid: null,
      gameOver: true,
      victory: false,
      endReasonAr: isFBI
        ? 'تم القبض عليك من قبل الـ FBI ومصادرة كامل أصولك بدون حساب أوفشور للنجاة.'
        : 'تم القبض عليك ومصادرة كل ما تملك دون شبكة أمان مالية.',
      endReasonEn: isFBI
        ? 'Captured by the FBI with all assets seized and no Offshore safety net.'
        : 'Arrested with all assets confiscated and no financial safety net.',
    },
    logType: 'danger',
    ar: 'انتهت الرحلة! تم القبض عليك دون حساب أوفشور ينقذك.',
    en: 'Game Over! Captured with no Offshore safety net.',
  };
}