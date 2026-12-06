import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  CARGO_UPGRADES,
  COMBAT_RANKS,
  COMBAT_RANK_MAP,
  ENFORCER_TIERS,
  WEAPON_CATALOG,
  WEAPON_MAP,
  normalizeGangState,
} from '../data/upgrades';
import {
  CombatRankId,
  GameState,
  LegalCase,
  RaidEncounter,
  RunnerRankId,
  WeaponId,
} from './types';
import { nextRand } from './prng';
import {
  awardReputation,
  getReputationEffects,
  penalizeReputation,
} from './reputation';
import { REPUTATION_CONSTANTS } from '../data/reputation';
import { recordLedger } from './ledger';
import {
  decayAllSaturation,
  decayRouteHeat,
  generateCityPrices,
  getCargoCapacity,
  getCargoUsed,
  getNetWorth,
} from './market';
import { getPlayerHeatFloor, normalizeHeatOpsState } from './heatOps';
import {
  addWantedPoints,
  applyPostFirefightAftermath,
  reduceWantedPoints,
} from './wanted';
import { shiftUnderworldRep } from './underworld';
import { evaluateVictoryGoalStatus } from './victory';
import { buildWorldMarketContext } from './monopoly';

export interface WeaponAssignment {
  rankId: CombatRankId;
  weaponId: WeaponId;
  count: number;
  ammoPerFight: number;
  condition: number;
  firepower: number;
}

export interface CombatDeployment {
  totalFirepower: number;
  totalFighters: number;
  armedFighters: number;
  unarmedFighters: number;
  unloadedWeapons: number;
  jammedWeapons: number;
  hqLockedWeapons: number;
  canUseHeavy: boolean;
  divisionMult: number;
  assignments: WeaponAssignment[];
}

/**
 * Top-Down Tactical Weapon Assignment:
 * Strongest ready weapons go to the HIGHEST available combat rank first
 * (SpecOps -> Militia -> Sicarios -> Soldiers). If top rank is unavailable
 * or already armed, remaining strongest weapons cascade down to lower ranks.
 */
export function computeCombatDeployment(state: GameState): CombatDeployment {
  const norm = normalizeGangState(state.gang);
  const city = CITY_MAP[state.cityId];
  const canUseHeavy =
    !city?.isInternational ||
    (CARGO_UPGRADES[state.cargoLevel]?.allowsHeavyWeaponTransit ?? false);

  const tierCfg = ENFORCER_TIERS[norm.enforcerTier - 1];
  const divisionMult = tierCfg?.multiplier ?? 1.0;

  // Build available weapon pools sorted STRONGEST -> WEAKEST
  const weaponsDesc = [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower);
  const readyPools: { id: WeaponId; remaining: number; condMult: number; condition: number }[] = [];
  let unloadedWeapons = 0;
  let jammedWeapons = 0;
  let hqLockedWeapons = 0;

  for (const w of weaponsDesc) {
    const st = norm.arsenal[w.id];
    if (!st || st.qty <= 0) continue;
    if (!w.portable && !canUseHeavy) {
      hqLockedWeapons += st.qty;
      continue;
    }

    if (st.condition <= 10) {
      jammedWeapons += st.qty;
      continue;
    }

    const ammoSupported = Math.floor(st.ammo / Math.max(1, w.ammoPerFight));
    const readyCount = Math.min(st.qty, ammoSupported);
    if (st.qty > readyCount) {
      unloadedWeapons += st.qty - readyCount;
    }

    if (readyCount > 0) {
      const condMult =
        st.condition >= 75
          ? 1.0
          : st.condition >= 40
          ? 0.65 + ((st.condition - 40) / 35) * 0.35
          : 0.42;
      readyPools.push({
        id: w.id,
        remaining: readyCount,
        condMult,
        condition: st.condition,
      });
    }
  }

  // ENG-40: Fighters stationed at production assets in OTHER cities cannot teleport into local street firefights
  let remoteGarrison = (state.assets || []).reduce(
    (sum, a) => (a.cityId !== state.cityId ? sum + Math.max(0, a.garrison || 0) : sum),
    0
  );
  const availableCombat: Record<CombatRankId, number> = { ...norm.combatUnits };
  for (const rId of ['soldiers', 'sicarios', 'militia', 'specops'] as CombatRankId[]) {
    if (remoteGarrison <= 0) break;
    const take = Math.min(remoteGarrison, availableCombat[rId] || 0);
    availableCombat[rId] = Math.max(0, (availableCombat[rId] || 0) - take);
    remoteGarrison -= take;
  }

  // Assign from HIGHEST combat rank down to LOWEST combat rank
  const ranksDesc = [...COMBAT_RANKS].sort((a, b) => b.rankLevel - a.rankLevel);
  const assignments: WeaponAssignment[] = [];
  let rawFirepower = 0;
  let totalFighters = 0;
  let armedFighters = 0;

  for (const rank of ranksDesc) {
    let fightersLeft = availableCombat[rank.id] || 0;
    totalFighters += fightersLeft;
    if (fightersLeft <= 0) continue;

    for (const pool of readyPools) {
      if (fightersLeft <= 0) break;
      if (pool.remaining <= 0) continue;

      const assignCount = Math.min(fightersLeft, pool.remaining);
      const wCfg = WEAPON_MAP[pool.id];
      const unitPower =
        (rank.baseFirepower + wCfg.firepower * pool.condMult * rank.weaponSynergy) *
        divisionMult;
      const groupFP = Math.round(assignCount * unitPower);

      assignments.push({
        rankId: rank.id,
        weaponId: pool.id,
        count: assignCount,
        ammoPerFight: wCfg.ammoPerFight,
        condition: pool.condition,
        firepower: groupFP,
      });

      rawFirepower += assignCount * unitPower;
      fightersLeft -= assignCount;
      pool.remaining -= assignCount;
      armedFighters += assignCount;
    }

    // Remaining fighters in this rank fight with sidearms / bare minimum
    if (fightersLeft > 0) {
      rawFirepower += fightersLeft * rank.baseFirepower * 0.72 * divisionMult;
    }
  }

  return {
    totalFirepower: Math.round(rawFirepower),
    totalFighters,
    armedFighters,
    unarmedFighters: Math.max(0, totalFighters - armedFighters),
    unloadedWeapons,
    jammedWeapons,
    hqLockedWeapons,
    canUseHeavy,
    divisionMult,
    assignments,
  };
}

export function getActiveFirepower(state: GameState): number {
  return computeCombatDeployment(state).totalFirepower;
}

export function getEscapeChance(state: GameState, isFBI: boolean): number {
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const norm = normalizeGangState(state.gang);
  const city = CITY_MAP[state.cityId];
  const cargoUsed = getCargoUsed(state.inventory);

  let chance = isFBI ? 22 : 40;

  // Difficulty modifier (Easy now rewards players fairly vs Medium!)
  if (diff.id === 'easy') chance += 8;
  else if (diff.id === 'hard') chance -= 6;
  else if (diff.id === 'legendary') chance -= 12;

  // Escape gear & specialists
  if (norm.hasDriver) chance += 22;
  if (norm.hasSafeHouse) chance += 15;
  if (norm.hasFakePassport) chance += 13;
  if (norm.hasEscapeVehicle) chance += 13;

  // Heat pressure (-1% per 5% Heat above 55%, up to -9%)
  const heatPenalty = Math.min(9, Math.max(0, Math.floor((state.heat - 55) / 5)));
  chance -= heatPenalty;

  // Cargo mobility: running light (0w) helps (+8%); heavy cargo (>150w) slows you down unless Driver or Escape Vehicle covers extraction
  if (cargoUsed <= 0) {
    chance += 8;
  } else if (cargoUsed > 150 && !norm.hasDriver && !norm.hasEscapeVehicle) {
    chance -= Math.min(8, Math.floor((cargoUsed - 150) / 60));
  }

  // City police density
  const policeMult = city?.policeMult ?? 1.0;
  if (policeMult < 1.0) chance += 5;
  else if (policeMult >= 1.8) chance -= 8;
  else if (policeMult >= 1.45) chance -= 4;

  // Syndicate street network (Runners know the back alleys: +1% per 2 runners, cap +8%)
  chance += Math.min(8, Math.floor(norm.runners / 2));

  return Math.max(8, Math.min(92, Math.round(chance)));
}

export interface FallGuyAssessment {
  eligible: boolean;
  cost: number;
  loyaltyHit: number;
  summaryAr: string;
  summaryEn: string;
  reasonIfLockedAr: string;
  reasonIfLockedEn: string;
  sacrificeCombat: Partial<Record<CombatRankId, number>>;
  sacrificeRunners: Partial<Record<RunnerRankId, number>>;
}

/**
 * Evaluates proportional Fall Guy requirements so players cannot sacrifice
 * a cheap street runner to dodge a half-million dollar FBI federal case.
 */
export function evaluateFallGuy(
  state: GameState,
  raid: RaidEncounter,
  actorId: string = 'player'
): FallGuyAssessment {
  const norm = normalizeGangState(state.gang);
  const netWorth = getNetWorth(state, actorId);
  const lawyerDisc = norm.hasLawyer ? 0.65 : 1.0;

  const isFBI = raid.agency === 'fbi';
  const severity = raid.severity;

  const cost =
    raid.fallGuyCost ??
    Math.round(
      (isFBI
        ? Math.min(
            Math.max(420000, netWorth * 0.14),
            Math.max(35000, raid.bailCost * 0.65 + netWorth * 0.035)
          )
        : Math.min(
            Math.max(120000, netWorth * 0.06),
            Math.max(5000, raid.bailCost + netWorth * 0.015)
          )) * lawyerDisc
    );

  const loyaltyHit =
    raid.fallGuyLoyaltyHit ?? (isFBI ? (severity >= 8 ? 44 : 36) : severity >= 5 ? 30 : 24);

  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const sacrificeCombat: Partial<Record<CombatRankId, number>> = {};
  const sacrificeRunners: Partial<Record<RunnerRankId, number>> = {};

  const pickUnits = (
    needed: number,
    combatOrder: CombatRankId[],
    runnerOrder: RunnerRankId[]
  ): boolean => {
    let rem = needed;
    // Prefer consuming from runners then combat (lowest qualifying rank first)
    for (const rId of runnerOrder) {
      if (rem <= 0) break;
      const avail = norm.runnerUnits[rId] || 0;
      if (avail > 0) {
        const take = Math.min(rem, avail);
        sacrificeRunners[rId] = (sacrificeRunners[rId] || 0) + take;
        rem -= take;
      }
    }
    for (const cId of combatOrder) {
      if (rem <= 0) break;
      const avail = norm.combatUnits[cId] || 0;
      if (avail > 0) {
        const take = Math.min(rem, avail);
        sacrificeCombat[cId] = (sacrificeCombat[cId] || 0) + take;
        rem -= take;
      }
    }
    return rem <= 0;
  };

  let hasPersonnel = false;
  let summaryAr = '';
  let summaryEn = '';
  let lockAr = '';
  let lockEn = '';

  if (!isFBI && severity <= 4) {
    const reqCount = netWorth >= 500_000 ? 2 : 1;
    hasPersonnel = pickUnits(
      reqCount,
      ['soldiers', 'sicarios', 'militia', 'specops'],
      ['mules', 'couriers', 'lieutenants', 'capos']
    );
    summaryAr = `تضحية بـ ${reqCount} فرد + تسوية $${cost.toLocaleString()} (-${loyaltyHit} ولاء).`;
    summaryEn = `Sacrifice ${reqCount} member(s) + $${cost.toLocaleString()} settlement (-${loyaltyHit} loyalty).`;
    lockAr = `تحتاج ${reqCount} من أفراد العصابة على الأقل.`;
    lockEn = `Requires at least ${reqCount} gang member(s).`;
  } else if (!isFBI) {
    // Heavy Police Raid: requires 2 operatives (Rank 2+ preferred/required)
    const reqCount = 2;
    hasPersonnel = pickUnits(
      reqCount,
      ['sicarios', 'militia', 'specops'],
      ['couriers', 'lieutenants', 'capos']
    );
    summaryAr = `تضحية بـ ${reqCount} عناصر متوسطة/عليا (رتبة 2+) + تسوية $${cost.toLocaleString()} (-${loyaltyHit} ولاء).`;
    summaryEn = `Sacrifice ${reqCount} Rank 2+ operatives + $${cost.toLocaleString()} settlement (-${loyaltyHit} loyalty).`;
    lockAr = `القضية ثقيلة: الشرطة ترفض صغار الشارع وتحتاج ${reqCount} عناصر رتبة 2+ (سعاة/قتلة أو أعلى).`;
    lockEn = `Heavy case: Police refuse street mules — requires ${reqCount} Rank 2+ operatives.`;
  } else {
    // FBI Federal Raid: demands Senior Officer(s) Rank 3+ OR a large Rank 2+ squad
    const seniorNeed = severity >= 8 ? 2 : 1;
    const altNeed = severity >= 8 ? 6 : 4;

    const seniorCount =
      norm.runnerUnits.lieutenants +
      norm.runnerUnits.capos +
      norm.combatUnits.militia +
      norm.combatUnits.specops;

    if (seniorCount >= seniorNeed) {
      hasPersonnel = pickUnits(
        seniorNeed,
        ['militia', 'specops'],
        ['lieutenants', 'capos']
      );
      summaryAr = `تسليم ${seniorNeed} قيادي كبير (رتبة 3+: ملازم/ميليشيا/كابو) + تسوية $${cost.toLocaleString()} (-${loyaltyHit} ولاء).`;
      summaryEn = `Hand over ${seniorNeed} Senior Officer(s) (Rank 3+) + $${cost.toLocaleString()} settlement (-${loyaltyHit} loyalty).`;
    } else {
      hasPersonnel = pickUnits(
        altNeed,
        ['sicarios', 'militia', 'specops'],
        ['couriers', 'lieutenants', 'capos']
      );
      summaryAr = `تسليم خلية كاملة (${altNeed} عناصر رتبة 2+) + تسوية $${cost.toLocaleString()} (-${loyaltyHit} ولاء).`;
      summaryEn = `Hand over a full cell (${altNeed} Rank 2+ operatives) + $${cost.toLocaleString()} settlement (-${loyaltyHit} loyalty).`;
      lockAr = `الـ FBI يرفض صغار الشارع! يحتاج ${seniorNeed} قيادي (رتبة 3+) أو ${altNeed} عناصر (رتبة 2+).`;
      lockEn = `FBI refuses low-level mules! Demands ${seniorNeed} Senior Officer(s) (Rank 3+) or ${altNeed} Rank 2+ operatives.`;
    }
  }

  if (hasPersonnel && totalFunds < cost) {
    lockAr = `رصيدك غير كافٍ لدفع تسوية الإغلاق ($${cost.toLocaleString()}).`;
    lockEn = `Insufficient funds for settlement ($${cost.toLocaleString()}).`;
  }

  return {
    eligible: hasPersonnel && totalFunds >= cost,
    cost,
    loyaltyHit,
    summaryAr,
    summaryEn,
    reasonIfLockedAr: lockAr,
    reasonIfLockedEn: lockEn,
    sacrificeCombat,
    sacrificeRunners,
  };
}

function clampAssetGarrisons(
  assets: GameState['assets'],
  totalEnforcers: number
): GameState['assets'] {
  if (!assets || assets.length === 0) return assets;
  let pool = Math.max(0, totalEnforcers);
  return assets.map((a) => {
    const clamped = Math.min(Math.max(0, a.garrison || 0), pool);
    pool = Math.max(0, pool - clamped);
    return clamped === a.garrison ? a : { ...a, garrison: clamped };
  });
}

function applyRelocationAndTime(
  state: GameState,
  rng: number,
  targetCityId: string,
  daysElapsed: number,
  isConviction: boolean = false,
  actorId: string = 'player'
): Pick<
  GameState,
  | 'day'
  | 'cityId'
  | 'saturation'
  | 'routeHeat'
  | 'mapEvents'
  | 'wholesaleListings'
  | 'prices'
  | 'prngState'
  | 'launderedToday'
  | 'bankDepositedToday'
  | 'bankWithdrawnToday'
  | 'offshoreWithdrawnToday'
  | 'streetBoughtToday'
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
  const driverBonus = state.gang?.hasDriver ? 1 : 0;
  const nextRouteHeat =
    daysElapsed > 0 ? decayRouteHeat(state.routeHeat, daysElapsed, driverBonus) : state.routeHeat;
  const nextMapEvents =
    daysElapsed > 0
      ? (state.mapEvents || []).filter((ev) => ev.expiresDay > nextDay)
      : state.mapEvents || [];
  const nextListings =
    daysElapsed > 0
      ? (state.wholesaleListings || [])
          .filter((l) => l.qty > 0 && (l.isHuman || l.expiresDay > nextDay))
          .map((l) =>
            l.isHuman && l.expiresDay < nextDay
              ? { ...l, expiresDay: nextDay }
              : l
          )
      : state.wholesaleListings || [];

  const pRes = generateCityPrices(
    targetCityId,
    nextSat,
    null,
    rng,
    state.difficulty || 'medium',
    false,
    state.thirst,
    nextMapEvents,
    state.gang,
    state.reputation?.rank ?? 1,
    buildWorldMarketContext({ ...state, day: nextDay }, targetCityId)
  );

  // P2-04 Fix: Respect both isConviction AND optional Tycoon Victory Goals if run expires during jail/escape!
  let endVictory = state.victory;
  let endReasonAr = state.endReasonAr;
  let endReasonEn = state.endReasonEn;
  if (reachedMax) {
    if (isConviction) {
      endVictory = false;
      endReasonAr = `انتهت مدة الجولة (${state.maxDays} يوم) أثناء قضائك عقوبة السجن أو الاحتجاز القانوني.`;
      endReasonEn = `The ${state.maxDays}-day run expired while you were serving a prison or custody sentence.`;
    } else if (state.victoryGoal && state.victoryGoal !== 'open' && state.gameMode !== 'domination') {
      const evalGoal = evaluateVictoryGoalStatus({ ...state, day: nextDay, cityId: targetCityId }, actorId);
      endVictory = evalGoal.won;
      endReasonAr = evalGoal.won
        ? evalGoal.reasonAr
        : `انتهت مدة الجولة (${state.maxDays} يوم) قبل إتمام هدف الفوز المختار (${evalGoal.labelAr}).`;
      endReasonEn = evalGoal.won
        ? evalGoal.reasonEn
        : `Time expired (${state.maxDays}d) before completing your chosen Victory Goal (${evalGoal.labelEn}).`;
    } else {
      endVictory = true;
      endReasonAr = `أنهيت مدة الجولة (${state.maxDays} يوم) بنجاح!`;
      endReasonEn = `You completed the ${state.maxDays}-day run!`;
    }
  }

  return {
    day: nextDay,
    cityId: targetCityId,
    saturation: nextSat,
    routeHeat: nextRouteHeat,
    mapEvents: nextMapEvents,
    wholesaleListings: nextListings,
    prices: pRes.prices,
    prngState: pRes.nextPrng,
    launderedToday: daysElapsed > 0 ? 0 : state.launderedToday,
    bankDepositedToday: daysElapsed > 0 ? 0 : state.bankDepositedToday ?? 0,
    bankWithdrawnToday: daysElapsed > 0 ? 0 : state.bankWithdrawnToday ?? 0,
    offshoreWithdrawnToday: daysElapsed > 0 ? 0 : state.offshoreWithdrawnToday ?? 0,
    streetBoughtToday: daysElapsed > 0 ? {} : state.streetBoughtToday ?? {},
    hustledToday: daysElapsed > 0 ? false : state.hustledToday,
    gameOver: reachedMax ? true : state.gameOver,
    victory: endVictory,
    endReasonAr,
    endReasonEn,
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
  if (!Number.isFinite(cost) || cost < 0) return null;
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

export function createRaidEncounter(
  state: GameState,
  agency: 'police' | 'fbi',
  reasonAr: string,
  reasonEn: string,
  actorId: string = 'player'
): RaidEncounter {
  const isFBI = agency === 'fbi';
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const netWorth = getNetWorth(state, actorId);

  const severity = isFBI
    ? Math.min(10, Math.max(5, Math.round(state.heat / 10)))
    : Math.min(6, Math.max(2, Math.round(state.heat / 16)));

  // Rebalanced Combat ROI curve: armed cartels reliably outgun Police & compete fiercely vs FBI
  const wealthScale = isFBI
    ? Math.min(1400, Math.floor(Math.sqrt(Math.max(0, netWorth) / 1000) * 7.5))
    : Math.min(180, Math.floor(Math.sqrt(Math.max(0, netWorth) / 1000) * 2.3));

  const baseReq = isFBI ? 75 + severity * 30 + wealthScale : 18 + severity * 16 + wealthScale;
  const requiredFirepower = Math.round(baseReq * diff.raidPowerMult);

  const deployment = computeCombatDeployment(state);
  const myPower = deployment.totalFirepower;
  const ratio = myPower / Math.max(1, requiredFirepower);

  let firefightChance: number;
  if (deployment.totalFighters <= 0) {
    // Unarmed lone player cannot win an armed firefight
    firefightChance = 0;
  } else if (ratio <= 0) {
    firefightChance = 8;
  } else if (ratio < 1.0) {
    firefightChance = Math.round(12 + ratio * 58); // 12% -> 70%
  } else {
    firefightChance = Math.round(70 + (ratio - 1) * 28); // 70% -> 96%
  }
  if (deployment.totalFighters > 0) {
    firefightChance = Math.max(8, Math.min(96, firefightChance));
  }

  const lawyerDiscount = state.gang.hasLawyer ? 0.65 : 1.0;
  const repFx = getReputationEffects(state, actorId);
  const fbiProfileMult = isFBI ? repFx.federalScrutinyMult : 1.0;
  const bribeCost = Math.round(
    (isFBI
      ? 45000 + severity * 16000 + Math.min(350000, netWorth * 0.03)
      : 8000 + severity * 3500 + Math.min(60000, netWorth * 0.01)) *
      lawyerDiscount *
      fbiProfileMult *
      diff.bribeCostMult
  );
  const rawBail = isFBI
    ? 28000 + severity * 9000 + Math.min(280000, netWorth * 0.025)
    : 5000 + severity * 2000 + Math.min(45000, netWorth * 0.008);
  const bailCost = Math.round(rawBail * lawyerDiscount * diff.bribeCostMult);
  const diffBribeBonus =
    diff.id === 'easy' ? 6 : diff.id === 'hard' ? -6 : diff.id === 'legendary' ? -12 : 0;
  const bribeChance = Math.max(25, Math.min(95, (isFBI ? 60 : 88) + diffBribeBonus));

  const fallGuyCost = Math.round(
    (isFBI
      ? Math.min(
          Math.max(420000, netWorth * 0.14),
          Math.max(35000, rawBail * 0.65 + netWorth * 0.035)
        )
      : Math.min(
          Math.max(120000, netWorth * 0.06),
          Math.max(5000, rawBail + netWorth * 0.015)
        )) *
      lawyerDiscount *
      fbiProfileMult
  );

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
    fallGuyCost,
    fallGuyCount: isFBI ? (severity >= 8 ? 2 : 1) : severity >= 5 ? 2 : 1,
    fallGuyMinRank: isFBI ? 3 : severity >= 5 ? 2 : 1,
    fallGuyAltCount: isFBI ? (severity >= 8 ? 6 : 4) : 2,
    fallGuyLoyaltyHit: isFBI ? (severity >= 8 ? 44 : 36) : severity >= 5 ? 30 : 24,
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

/**
 * Applies realistic firefight attrition:
 * - Consumes ammo per deployed weapon
 * - Degrades weapon condition
 * - Kills fighters (frontline lowest ranks absorb losses first)
 * - Breaks heavily degraded guns & drops weapons carried by fallen fighters
 */
function applyFirefightAttrition(
  state: GameState,
  raid: RaidEncounter,
  won: boolean,
  rngStart: number
): {
  nextGang: GameState['gang'];
  nextPrng: number;
  casualties: number;
  weaponsLost: number;
  ammoSpent: number;
} {
  let rng = rngStart;
  const norm = normalizeGangState(state.gang);
  const deployment = computeCombatDeployment(state);
  const tierCfg = ENFORCER_TIERS[norm.enforcerTier - 1];
  const mitigation = tierCfg?.casualtyMitigation ?? 0;

  const nextCombat = { ...norm.combatUnits };
  const nextArsenal = { ...norm.arsenal };
  for (const w of WEAPON_CATALOG) {
    nextArsenal[w.id] = { ...norm.arsenal[w.id] };
  }

  let ammoSpent = 0;
  let weaponsLost = 0;

  // 1. Consume Ammo & Degrade Weapon Condition
  const baseWear = (raid.agency === 'fbi' ? 16 : 10) + raid.severity;
  const effectiveWear = Math.max(6, Math.round(baseWear * (1 - mitigation * 0.6)));
  const weaponUsedByType: Partial<Record<WeaponId, number>> = {};

  for (const asgn of deployment.assignments) {
    const spent = asgn.count * asgn.ammoPerFight;
    const st = nextArsenal[asgn.weaponId];
    const actualSpent = Math.min(st.ammo, spent);
    st.ammo -= actualSpent;
    ammoSpent += actualSpent;
    weaponUsedByType[asgn.weaponId] =
      (weaponUsedByType[asgn.weaponId] || 0) + asgn.count;
  }

  for (const [wIdStr, usedCount] of Object.entries(weaponUsedByType)) {
    const wId = wIdStr as WeaponId;
    const st = nextArsenal[wId];
    if (!st || !usedCount) continue;

    // Degrade condition proportional to how many of that gun fired
    const ratioUsed = Math.min(1, usedCount / Math.max(1, st.qty));
    const wear = Math.max(4, Math.round(effectiveWear * (0.45 + 0.55 * ratioUsed)));
    st.condition = Math.max(0, st.condition - wear);

    // Poorly maintained weapons (< 35%) risk catastrophic failure / destruction
    if (st.condition < 35 && st.qty > 0) {
      const rBreak = nextRand(rng);
      rng = rBreak.nextState;
      if (rBreak.value < (st.condition < 15 ? 0.75 : 0.45)) {
        const broken = Math.min(st.qty, Math.max(1, Math.ceil(usedCount * 0.25)));
        st.qty -= broken;
        weaponsLost += broken;
      }
    }
  }

  // 2. Combat Casualties (Lowest ranks absorb frontline fire first)
  let casualties = 0;
  if (deployment.totalFighters > 0) {
    const ratio = deployment.totalFirepower / Math.max(1, raid.requiredFirepower);
    let baseLoss: number;
    if (won) {
      if (
        (ratio >= 2.0 && mitigation >= 0.3) ||
        (ratio >= 1.8 && (raid.agency === 'police' || mitigation >= 0.15))
      ) {
        baseLoss = 0;
      } else {
        baseLoss = Math.max(
          0,
          Math.round(
            (raid.severity * (raid.agency === 'fbi' ? 0.28 : 0.16) / Math.max(0.75, ratio)) *
              (1 - mitigation)
          )
        );
        if (ratio >= 1.4) {
          baseLoss = Math.min(1, baseLoss);
        }
      }
    } else {
      baseLoss = Math.max(
        1,
        Math.round((1 + raid.severity * (raid.agency === 'fbi' ? 0.48 : 0.32)) * (1 - mitigation * 0.5))
      );
    }

    const targetDeaths = Math.min(deployment.totalFighters, baseLoss);
    let deathsLeft = targetDeaths;

    // Only fighters locally deployed (not garrisoned in remote cities) can take local firefight casualties
    let remoteGarrison = (state.assets || []).reduce(
      (sum, a) => (a.cityId !== state.cityId ? sum + Math.max(0, a.garrison || 0) : sum),
      0
    );
    const localAvailCombat: Record<CombatRankId, number> = { ...nextCombat };
    const casualtyOrder: CombatRankId[] = ['soldiers', 'sicarios', 'militia', 'specops'];
    for (const rId of casualtyOrder) {
      if (remoteGarrison <= 0) break;
      const take = Math.min(remoteGarrison, localAvailCombat[rId] || 0);
      localAvailCombat[rId] = Math.max(0, (localAvailCombat[rId] || 0) - take);
      remoteGarrison -= take;
    }

    for (const rankId of casualtyOrder) {
      if (deathsLeft <= 0) break;
      const avail = localAvailCombat[rankId];
      if (avail <= 0) continue;

      const rankCfg = COMBAT_RANK_MAP[rankId];
      // High-survivability elite ranks resist single stray casualties on decisive wins
      const rSurv = nextRand(rng);
      rng = rSurv.nextState;
      let take = Math.min(avail, deathsLeft);
      if (won && rankCfg.survivability >= 2.0 && take === 1 && rSurv.value < 0.45) {
        take = 0;
      }

      if (take > 0) {
        nextCombat[rankId] -= take;
        casualties += take;
        deathsLeft -= take;

        // Fallen fighters may drop/lose their assigned weapon in the firefight
        const rankWeapons = deployment.assignments.filter((a) => a.rankId === rankId);
        let droppedForRank = 0;
        for (let i = 0; i < take; i++) {
          const rDrop = nextRand(rng);
          rng = rDrop.nextState;
          if (rDrop.value < (won ? 0.45 : 0.72)) {
            const targetAsgn = rankWeapons[droppedForRank % Math.max(1, rankWeapons.length)];
            if (targetAsgn && nextArsenal[targetAsgn.weaponId].qty > 0) {
              nextArsenal[targetAsgn.weaponId].qty -= 1;
              weaponsLost += 1;
              droppedForRank += 1;
            }
          }
        }
      }
    }
  }

  const loyaltyLoss = won ? Math.min(12, 3 + casualties * 2) : Math.min(20, 8 + casualties * 2);

  const syncedGang = normalizeGangState({
    ...norm,
    combatUnits: nextCombat,
    arsenal: nextArsenal,
    loyalty: Math.max(5, norm.loyalty - loyaltyLoss),
  });

  return {
    nextGang: syncedGang,
    nextPrng: rng,
    casualties,
    weaponsLost,
    ammoSpent,
  };
}

function clearLayingLowState(state: GameState): GameState['heatOps'] {
  const normOps = normalizeHeatOpsState(state.heatOps);
  if (normOps.layingLowDaysLeft <= 0) return state.heatOps;
  return { ...normOps, layingLowDaysLeft: 0 };
}

export function resolveRaidChoice(
  state: GameState,
  choice: 'escape' | 'firefight' | 'fallguy' | 'bribe',
  actorId: string = 'player',
  deferTimeAdvance: boolean = false
): {
  nextState: GameState;
  logType: 'success' | 'warn' | 'danger';
  ar: string;
  en: string;
  deferredDays?: number;
} {
  const raid = state.activeRaid;
  if (!raid) {
    return { nextState: state, logType: 'warn', ar: '', en: '' };
  }

  const r = nextRand(state.prngState);
  const rng = r.nextState;
  const roll = r.value * 100;

  // 1. Tactical Escape (Rebalanced v9.2: organized cash retention, heatFloor respect & no free intl teleport!)
  if (choice === 'escape') {
    if (roll <= raid.escapeChance) {
      const normGang = normalizeGangState(state.gang);
      const cashLossRate =
        normGang.hasDriver && normGang.hasEscapeVehicle
          ? 0.25
          : normGang.hasDriver || normGang.hasEscapeVehicle
          ? 0.35
          : 0.45;
      const dirtyLost = Math.round(state.dirtyCash * cashLossRate);
      const curCity = CITY_MAP[state.cityId];
      const isIntl = Boolean(curCity?.isInternational);

      // Local -> slip to Bronx (0d); Abroad + Fake Passport -> 1d emergency flight to Bronx; Abroad without Passport -> hide in same city (0d)
      const destCity = !isIntl || normGang.hasFakePassport ? 'bronx' : state.cityId;
      const escapeDays = isIntl && normGang.hasFakePassport ? 1 : 0;
      const actualDays = deferTimeAdvance ? 0 : escapeDays;
      const relocated = applyRelocationAndTime(state, rng, destCity, actualDays, false, actorId);
      const heatFloor = getPlayerHeatFloor(state, actorId);
      const nextHeat = Math.max(
        heatFloor,
        Math.round((state.heat - 30) * 10) / 10
      );

      const moveNoteAr =
        isIntl && normGang.hasFakePassport
          ? ' • هروب جوي طارئ للبرونكس (يوم 1 بجواز مزوّر)'
          : isIntl
          ? ` • تواريت داخل ${curCity?.nameAr || state.cityId}`
          : '';
      const moveNoteEn =
        isIntl && normGang.hasFakePassport
          ? ' • 1d emergency flight to Bronx via Fake Passport'
          : isIntl
          ? ` • slipped away inside ${curCity?.nameEn || state.cityId}`
          : '';

      const escapedWithIntel = addWantedPoints(
        {
          ...state,
          ...relocated,
          dirtyCash: state.dirtyCash - dirtyLost,
          inventory: {},
          heat: nextHeat,
          heatOps: clearLayingLowState(state),
          activeRaid: null,
        },
        raid.agency === 'fbi' ? 55 : 25,
        {
          identifyOnAdd: false,
          frontCoverApplies: true,
          godfatherApplies: true,
          actorId,
          agency: raid.agency === 'fbi' ? 'fbi' : 'local_pd',
        }
      );
      const escapedState = recordLedger(
        escapedWithIntel,
        {
          category: 'gang',
          kind: 'raid_escape',
          cityId: state.cityId,
          cashDelta: dirtyLost > 0 ? -dirtyLost : undefined,
          titleAr: `هروب تكتيكي ناجح من ${raid.agency === 'fbi' ? 'الـ FBI' : 'الشرطة'}`,
          titleEn: `Tactical Escape from ${raid.agency === 'fbi' ? 'FBI' : 'Police'}`,
          detailAr: `خسرت بضاعة جيبك و$${dirtyLost.toLocaleString()} (${Math.round(cashLossRate * 100)}% كاش قذر)${moveNoteAr}`,
          detailEn: `Lost pocket cargo & $${dirtyLost.toLocaleString()} (${Math.round(cashLossRate * 100)}% dirty cash)${moveNoteEn}`,
          severity: 'warn',
          heatDelta: Math.round((nextHeat - state.heat) * 10) / 10,
          factors: [
            { code: 'escape_odds', val: Math.round(raid.escapeChance), unit: '%', tone: 'info' },
            ...(dirtyLost > 0 ? [{ code: 'dirty_cash_lost', val: -dirtyLost, unit: '$' as const, tone: 'neg' as const }] : []),
            { code: 'heat_change', val: Math.round((nextHeat - state.heat) * 10) / 10, unit: '%', tone: 'pos' },
          ],
        },
        { totalFinesAndBribes: dirtyLost }
      );
      return {
        nextState: escapedState,
        logType: 'warn',
        ar: `نجحت في الهروب التكتيكي! خسرت بضاعة جيبك و$${dirtyLost.toLocaleString()} (${Math.round(cashLossRate * 100)}% كاش قذر)${moveNoteAr}، والبنك والأوفشور سليمان.`,
        en: `Tactical escape succeeded! Lost pocket cargo & $${dirtyLost.toLocaleString()} (${Math.round(cashLossRate * 100)}% dirty cash)${moveNoteEn}; Bank & Offshore are safe.`,
        deferredDays: deferTimeAdvance ? escapeDays : 0,
      };
    }
    return initiateLegalCase(state, rng, raid.agency, raid.reasonAr, raid.reasonEn);
  }

  // 2. Armed Firefight (with Ammo, Condition Wear, Deaths & Dropped Weapons!)
  if (choice === 'firefight') {
    if (raid.firefightChance <= 0) {
      return initiateLegalCase(
        state,
        rng,
        raid.agency,
        'لا يوجد مقاتلون لخوض اشتباك مسلح — تم القبض عليك فورًا!',
        'No fighters available for an armed firefight — arrested immediately!'
      );
    }
    const won = roll <= raid.firefightChance;
    const attr = applyFirefightAttrition(state, raid, won, rng);

    if (won) {
      // Break Police Win -> Heat 100% FBI death spiral without ever REDUCING Heat if already > 82% (S1.8)
      const nextWinHeat =
        raid.agency === 'fbi'
          ? Math.min(100, Math.max(88, Math.round((state.heat + 6) * 10) / 10))
          : Math.min(100, Math.max(state.heat, Math.min(82, Math.round((state.heat + 18) * 10) / 10)));
      const immunityDays = raid.agency === 'fbi' ? 4 : 3;

      let winState: GameState = {
        ...state,
        prngState: attr.nextPrng,
        heat: nextWinHeat,
        raidImmunityUntilDay: Math.max(state.raidImmunityUntilDay ?? 0, state.day + immunityDays),
        heatOps: clearLayingLowState(state),
        gang: attr.nextGang,
        assets: clampAssetGarrisons(state.assets, attr.nextGang.enforcers),
        activeRaid: null,
      };
      winState = applyPostFirefightAftermath(winState, raid.agency);
      const winDiff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
      // P2-06 Fix: Winning a bloody firefight against Federal FBI identifies you (breaks Eternal 1★ Ghost!), while local street cops keep Ghost intact; RP throttled to 1x per 5d window!
      winState = addWantedPoints(
        winState,
        Math.round((raid.agency === 'fbi' ? 130 : 60) * winDiff.wantedGainMult),
        {
          identifyOnAdd: raid.agency === 'fbi',
          frontCoverApplies: true,
          godfatherApplies: true,
          actorId,
          agency: raid.agency === 'fbi' ? 'fbi' : 'local_pd',
        }
      );
      winState = shiftUnderworldRep(
        winState,
        raid.agency === 'fbi' ? -120 : -70,
        raid.agency === 'fbi' ? 'اشتباك دموي ضد الـ FBI' : 'اشتباك مسلح ضد الشرطة',
        raid.agency === 'fbi' ? 'Bloody firefight victory vs FBI' : 'Armed firefight victory vs Police'
      );
      winState = awardReputation(
        winState,
        raid.agency === 'fbi' ? 140 : 60,
        raid.agency === 'fbi' ? 'انتصار في اشتباك مسلح مع الـ FBI!' : 'انتصار في اشتباك مع الشرطة',
        raid.agency === 'fbi' ? 'Won armed firefight against FBI!' : 'Won armed firefight vs Police',
        { actorId, milestoneKey: `ff_win_${raid.agency}_w${Math.floor(state.day / 5)}` }
      );
      winState = awardReputation(
        winState,
        50,
        'إنجاز: أول انتصار في اشتباك مسلح',
        'Milestone: First armed firefight victory',
        { milestoneKey: 'first_firefight_win', actorId }
      );
      winState = recordLedger(
        winState,
        {
          category: 'gang',
          kind: 'firefight_win',
          cityId: state.cityId,
          titleAr: `انتصار في اشتباك مسلح ضد ${raid.agency === 'fbi' ? 'الـ FBI' : 'الشرطة'}`,
          titleEn: `Firefight Victory vs ${raid.agency === 'fbi' ? 'FBI' : 'Police'}`,
          detailAr: `الخسائر: ${attr.casualties} قتلى • ${attr.weaponsLost} أسلحة مفقودة/تالفة • ${attr.ammoSpent} ذخيرة مستهلكة`,
          detailEn: `Losses: ${attr.casualties} KIA • ${attr.weaponsLost} weapons lost/broken • ${attr.ammoSpent} ammo spent`,
          severity: 'positive',
          heatDelta: Math.round((nextWinHeat - state.heat) * 10) / 10,
          factors: [
            { code: 'firefight_odds', val: Math.round(raid.firefightChance), unit: '%', tone: 'info' },
            { code: 'fighters_lost', val: attr.casualties, unit: 'u', tone: attr.casualties > 0 ? 'neg' : 'pos' },
            { code: 'weapons_lost', val: attr.weaponsLost, unit: 'u', tone: attr.weaponsLost > 0 ? 'warn' : 'pos' },
            { code: 'ammo_used', val: attr.ammoSpent, unit: 'u', tone: 'info' },
          ],
        },
        {
          firefightsWon: 1,
          totalFightersLost: attr.casualties,
          totalWeaponsLost: attr.weaponsLost,
          totalAmmoSpent: attr.ammoSpent,
        }
      );
      return {
        nextState: winState,
        logType: 'success',
        ar: `كسرت الحصار في اشتباك مسلح! احتفظت بكامل بضاعتك — الخسائر: ${attr.casualties} قتلى، ${attr.weaponsLost} أسلحة تالفة/مفقودة، استهلاك ${attr.ammoSpent} ذخيرة. الـ Heat الآن ${Math.round(nextWinHeat)}%.`,
        en: `Broke the siege in a firefight! Kept all cargo — Losses: ${attr.casualties} KIA, ${attr.weaponsLost} weapons lost/broken, ${attr.ammoSpent} ammo spent. Heat is now ${Math.round(nextWinHeat)}%.`,
      };
    }

    const battleState: GameState = recordLedger(
      {
        ...state,
        gang: attr.nextGang,
        assets: clampAssetGarrisons(state.assets, attr.nextGang.enforcers),
      },
      {
        category: 'gang',
        kind: 'firefight_loss',
        cityId: state.cityId,
        titleAr: `هزيمة في اشتباك مسلح ضد ${raid.agency === 'fbi' ? 'الـ FBI' : 'الشرطة'}`,
        titleEn: `Firefight Defeat vs ${raid.agency === 'fbi' ? 'FBI' : 'Police'}`,
        detailAr: `الخسائر: ${attr.casualties} قتلى • ${attr.weaponsLost} أسلحة مفقودة • ${attr.ammoSpent} ذخيرة • إحالة للاعتقال`,
        detailEn: `Losses: ${attr.casualties} KIA • ${attr.weaponsLost} weapons lost • ${attr.ammoSpent} ammo spent • Arrested`,
        severity: 'danger',
        factors: [
          { code: 'firefight_odds', val: Math.round(raid.firefightChance), unit: '%', tone: 'warn' },
          { code: 'fighters_lost', val: attr.casualties, unit: 'u', tone: 'neg' },
          { code: 'weapons_lost', val: attr.weaponsLost, unit: 'u', tone: 'neg' },
          { code: 'ammo_used', val: attr.ammoSpent, unit: 'u', tone: 'info' },
        ],
      },
      {
        firefightsLost: 1,
        totalFightersLost: attr.casualties,
        totalWeaponsLost: attr.weaponsLost,
        totalAmmoSpent: attr.ammoSpent,
      }
    );
    const legalRes = initiateLegalCase(
      battleState,
      attr.nextPrng,
      raid.agency,
      `${raid.reasonAr} (خسرت الاشتباك: ${attr.casualties} قتلى و${attr.weaponsLost} أسلحة مفقودة)`,
      `${raid.reasonEn} (Lost firefight: ${attr.casualties} KIA & ${attr.weaponsLost} weapons lost)`
    );
    return legalRes;
  }

  // 3. Dynamic Proportional Fall Guy + Settlement
  if (choice === 'fallguy') {
    const evalFg = evaluateFallGuy(state, raid, actorId);
    if (!evalFg.eligible) {
      return {
        nextState: state,
        logType: 'warn',
        ar: evalFg.reasonIfLockedAr || 'شروط كبش الفداء غير مكتملة.',
        en: evalFg.reasonIfLockedEn || 'Fall Guy requirements not met.',
      };
    }

    const paid = spendCashOrChecking(state, evalFg.cost);
    if (!paid) {
      return {
        nextState: state,
        logType: 'warn',
        ar: 'لا تملك رصيدًا كافيًا لدفع تسوية الإغلاق.',
        en: 'Insufficient funds for settlement.',
      };
    }

    const norm = normalizeGangState(state.gang);
    const nextCombat = { ...norm.combatUnits };
    const nextRunners = { ...norm.runnerUnits };

    for (const [k, v] of Object.entries(evalFg.sacrificeCombat)) {
      const id = k as CombatRankId;
      nextCombat[id] = Math.max(0, nextCombat[id] - (v || 0));
    }
    for (const [k, v] of Object.entries(evalFg.sacrificeRunners)) {
      const id = k as RunnerRankId;
      nextRunners[id] = Math.max(0, nextRunners[id] - (v || 0));
    }

    const syncedGang = normalizeGangState({
      ...norm,
      combatUnits: nextCombat,
      runnerUnits: nextRunners,
      loyalty: Math.max(5, norm.loyalty - evalFg.loyaltyHit),
    });

    const bankNoteAr =
      paid.usedFromChecking > 0
        ? ` (سُحب $${paid.usedFromChecking.toLocaleString()} من البنك الجاري)`
        : '';
    const bankNoteEn =
      paid.usedFromChecking > 0
        ? ` ($${paid.usedFromChecking.toLocaleString()} drawn from Checking)`
        : '';

    const nextInvFg = { ...state.inventory };
    const newCapFg = getCargoCapacity({ ...state, gang: syncedGang });
    let excessFg = Math.round((getCargoUsed(nextInvFg) - newCapFg) * 100) / 100;
    if (excessFg > 0) {
      const remIds = Object.keys(nextInvFg).sort(
        (a, b) => (COMMODITY_MAP[b]?.weight ?? 1) - (COMMODITY_MAP[a]?.weight ?? 1)
      );
      for (const cid of remIds) {
        if (excessFg <= 0) break;
        const inv = nextInvFg[cid];
        const w = COMMODITY_MAP[cid]?.weight ?? 1;
        if (!inv || inv.qty <= 0 || w <= 0) continue;
        const needUnits = Math.min(inv.qty, Math.ceil(excessFg / w));
        if (needUnits <= 0) continue;
        excessFg = Math.round((excessFg - needUnits * w) * 100) / 100;
        const rem = inv.qty - needUnits;
        if (rem <= 0) delete nextInvFg[cid];
        else nextInvFg[cid] = { ...inv, qty: rem };
      }
    }

    const heatFloorFg = getPlayerHeatFloor(state, actorId);
    const fgState = penalizeReputation(
      {
        ...state,
        prngState: rng,
        dirtyCash: paid.dirtyCash,
        cleanCash: paid.cleanCash,
        inventory: nextInvFg,
        bank: { ...state.bank, checking: paid.checking },
        heat: Math.max(heatFloorFg, Math.max(15, state.heat - 35)),
        heatOps: clearLayingLowState(state),
        gang: syncedGang,
        assets: clampAssetGarrisons(state.assets, syncedGang.enforcers),
        activeRaid: null,
      },
      {
        flatPenalty: REPUTATION_CONSTANTS.fallGuyRpPenalty,
        reasonAr: 'التضحية بكبش فداء من رجالك',
        reasonEn: 'Sacrificed crew as Fall Guy',
        actorId,
      }
    );
    const fg3Pillar = shiftUnderworldRep(
      reduceWantedPoints(fgState, 180),
      -120,
      'التضحية بكبش فداء من عصابتك',
      'Sacrificed crew member as Fall Guy'
    );
    const fgLogged = recordLedger(
      fg3Pillar,
      {
        category: 'gang',
        kind: 'fallguy',
        cityId: state.cityId,
        cashDelta: -evalFg.cost,
        titleAr: `تسوية كبش فداء (${raid.agency === 'fbi' ? 'FBI' : 'شرطة'})`,
        titleEn: `Fall Guy Settlement (${raid.agency === 'fbi' ? 'FBI' : 'Police'})`,
        detailAr: evalFg.summaryAr,
        detailEn: evalFg.summaryEn,
        severity: 'warn',
      },
      { totalFinesAndBribes: evalFg.cost }
    );
    return {
      nextState: fgLogged,
      logType: 'warn',
      ar: `أغلقت القضية عبر كبش فداء! ${evalFg.summaryAr}${bankNoteAr}`,
      en: `Closed the raid via Fall Guy! ${evalFg.summaryEn}${bankNoteEn}`,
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
    const heatFloorBribe = getPlayerHeatFloor(state, actorId);
    const nextBribeHeat = Math.max(heatFloorBribe, Math.max(10, state.heat - 40));
    const actualBribeHeatDelta = Math.round((nextBribeHeat - state.heat) * 10) / 10;
    const bribedState = recordLedger(
      {
        ...state,
        prngState: rng,
        dirtyCash: paid.dirtyCash,
        cleanCash: paid.cleanCash,
        bank: { ...state.bank, checking: paid.checking },
        heat: nextBribeHeat,
        heatOps: clearLayingLowState(state),
        activeRaid: null,
      },
      {
        category: 'finance',
        kind: 'raid_bribe',
        cityId: state.cityId,
        cashDelta: -raid.bribeCost,
        titleAr: `رشوة طارئة (${raid.agency === 'fbi' ? 'FBI' : 'شرطة'})`,
        titleEn: `Emergency Raid Bribe (${raid.agency === 'fbi' ? 'FBI' : 'Police'})`,
        detailAr: `تم إغلاق الملف مؤقتًا وتبريد ${actualBribeHeatDelta}% Heat`,
        detailEn: `File closed & ${actualBribeHeatDelta}% Heat relief`,
        severity: 'warn',
        heatDelta: actualBribeHeatDelta,
        factors: [
          { code: 'bribe_odds', val: Math.round(raid.bribeChance), unit: '%', tone: 'info' },
          { code: 'bribe_paid', val: -raid.bribeCost, unit: '$', tone: 'neg' },
          { code: 'heat_change', val: actualBribeHeatDelta, unit: '%', tone: 'pos' },
        ],
      },
      { totalFinesAndBribes: raid.bribeCost }
    );
    return {
      nextState: bribedState,
      logType: 'success',
      ar: `تم قبول الرشوة ($${raid.bribeCost.toLocaleString()})${bankNoteAr} وإغلاق ملف المداهمة مؤقتًا.`,
      en: `Bribe ($${raid.bribeCost.toLocaleString()})${bankNoteEn} accepted! Raid file closed.`,
    };
  }

  // ENG-41: Log rejected Emergency Bribe cash loss to Ledger before arrest
  const afterBribeLoss = recordLedger(
    {
      ...state,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      bank: { ...state.bank, checking: paid.checking },
    },
    {
      category: 'finance',
      kind: 'raid_bribe_rejected',
      cityId: state.cityId,
      cashDelta: -raid.bribeCost,
      titleAr: `رفض الرشوة الطارئة (${raid.agency === 'fbi' ? 'FBI' : 'شرطة'})`,
      titleEn: `Emergency Bribe Rejected (${raid.agency === 'fbi' ? 'FBI' : 'Police'})`,
      detailAr: `صودرت الرشوة ($${raid.bribeCost.toLocaleString()}) وتم القبض عليك`,
      detailEn: `Bribe ($${raid.bribeCost.toLocaleString()}) confiscated — arrested`,
      severity: 'danger',
    },
    { totalFinesAndBribes: raid.bribeCost }
  );
  return initiateLegalCase(
    afterBribeLoss,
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

  const identifiedOnArrest = addWantedPoints(
    {
      ...state,
      prngState: rng,
      dirtyCash: Math.max(0, state.dirtyCash - seizedDirtyCash),
      inventory: {},
      heatOps: clearLayingLowState(state),
      activeRaid: null,
      activeTrial: legalCase,
    },
    isFBI ? 260 : 120,
    {
      identifyOnAdd: true,
      countArrest: true,
      frontCoverApplies: true,
      agency: isFBI ? 'fbi' : 'local_pd',
    }
  );
  const arrestedState = recordLedger(
    identifiedOnArrest,
    {
      category: 'gang',
      kind: 'arrest_seizure',
      cityId: state.cityId,
      cashDelta: seizedDirtyCash > 0 ? -seizedDirtyCash : undefined,
      titleAr: isFBI ? 'القبض عليك وإحالتك لمحكمة الـ FBI' : 'القبض عليك واحتجازك في قسم الشرطة',
      titleEn: isFBI ? 'Arrested & Indicted for FBI Federal Trial' : 'Arrested & Held in Police Custody',
      detailAr: `${reasonAr} • المصادرة: كاش قذر $${seizedDirtyCash.toLocaleString()} وبضاعة $${seizedCargoValue.toLocaleString()} • قوة الملف: ${caseStrength}%`,
      detailEn: `${reasonEn} • Seized: $${seizedDirtyCash.toLocaleString()} dirty cash & $${seizedCargoValue.toLocaleString()} cargo • Case: ${caseStrength}%`,
      severity: 'danger',
      factors: [
        { code: 'case_strength', val: caseStrength, unit: '%', tone: 'neg' },
        ...(seizedDirtyCash > 0 ? [{ code: 'dirty_cash_lost', val: -seizedDirtyCash, unit: '$' as const, tone: 'neg' as const }] : []),
        ...(seizedCargoValue > 0 ? [{ code: 'cargo_seized_val', val: -seizedCargoValue, unit: '$' as const, tone: 'neg' as const }] : []),
      ],
    }
  );

  return {
    nextState: arrestedState,
    logType: 'danger',
    ar: isFBI
      ? `تم القبض عليك من الـ FBI وإحالتك لمحاكمة فيدرالية! (صودرت البضاعة بقيمة $${seizedCargoValue.toLocaleString()} و$${seizedDirtyCash.toLocaleString()} كاش قذر).`
      : `تم احتجازك في قسم الشرطة! (صودرت البضاعة بقيمة $${seizedCargoValue.toLocaleString()} و$${seizedDirtyCash.toLocaleString()} كاش قذر). اختر مسارك القانوني.`,
    en: isFBI
      ? `Arrested by the FBI and indicted for Federal Trial! (Seized $${seizedCargoValue.toLocaleString()} cargo & $${seizedDirtyCash.toLocaleString()} dirty cash).`
      : `Detained at the Police Precinct! (Seized $${seizedCargoValue.toLocaleString()} cargo & $${seizedDirtyCash.toLocaleString()} dirty cash). Choose your legal move.`,
  };
}

export function resolveTrialChoice(
  state: GameState,
  choice: 'bail' | 'acquittal' | 'detention' | 'defense' | 'plea' | 'flip',
  targetRivalId?: string,
  actorId: string = 'player',
  deferTimeAdvance: boolean = false
): {
  nextState: GameState;
  logType: 'success' | 'warn' | 'danger';
  ar: string;
  en: string;
  deferredDays?: number;
} {
  const trial = state.activeTrial;
  if (!trial) {
    return { nextState: state, logType: 'warn', ar: '', en: '' };
  }

  const heatFloor = getPlayerHeatFloor(state, actorId);
  const r = nextRand(state.prngState);
  const rng = r.nextState;
  const roll = r.value * 100;

  // === POLICE CUSTODY OPTIONS ===
  if (trial.agency === 'police') {
    if (choice !== 'bail' && choice !== 'acquittal' && choice !== 'detention') {
      return { nextState: state, logType: 'warn', ar: '', en: '' };
    }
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
      const bailed = recordLedger(
        {
          ...state,
          prngState: rng,
          dirtyCash: paid.dirtyCash,
          cleanCash: paid.cleanCash,
          bank: { ...state.bank, checking: paid.checking },
          heat: Math.max(heatFloor, Math.max(15, state.heat - 30)),
          activeTrial: null,
        },
        {
          category: 'finance',
          kind: 'trial_bail',
          cityId: state.cityId,
          cashDelta: -trial.bailCost,
          titleAr: 'كفالة قسم الشرطة',
          titleEn: 'Police Precinct Bail',
          detailAr: 'إخلاء سبيل فوري بدون حبس',
          detailEn: 'Immediate release with zero jail time',
          severity: 'warn',
        },
        { totalFinesAndBribes: trial.bailCost }
      );
      return {
        nextState: bailed,
        logType: 'success',
        ar: `دفعت كفالة القسم ($${trial.bailCost.toLocaleString()}) وخرجت فورًا بدون سجن.`,
        en: `Posted precinct bail ($${trial.bailCost.toLocaleString()}) and walked out immediately.`,
      };
    }

    if (choice === 'acquittal') {
      if (roll <= trial.acquittalChance) {
        const acqPol = recordLedger(
          {
            ...state,
            prngState: rng,
            heat: Math.max(heatFloor, Math.max(10, state.heat - 35)),
            suspicion: Math.max(0, state.suspicion - 10),
            activeTrial: null,
          },
          {
            category: 'finance',
            kind: 'trial_police_acquittal',
            cityId: state.cityId,
            titleAr: 'براءة في قسم الشرطة (عدم كفاية الأدلة)',
            titleEn: 'Police Custody Acquittal (Dismissed)',
            detailAr: 'إخلاء سبيل فوري بدون غرامة أو حبس • تبريد -35% Heat',
            detailEn: 'Immediate free release with $0 fine & 0d jail • -35% Heat',
            severity: 'positive',
          }
        );
        return {
          nextState: acqPol,
          logType: 'success',
          ar: 'حكم القاضي بالبراءة لعدم كفاية الأدلة! خرجت فورًا بدون غرامة أو حبس.',
          en: 'Case dismissed for insufficient evidence! Acquitted with zero fine or jail time.',
        };
      }
      const fine = Math.min(state.dirtyCash + state.cleanCash + state.bank.checking, 2500);
      const paid = spendCashOrChecking(state, fine);
      const relocated = applyRelocationAndTime(state, rng, 'bronx', deferTimeAdvance ? 0 : 3, true, actorId);
      const spanAr = deferTimeAdvance ? '3 أيام احتجاز' : `3 أيام احتجاز (يوم ${state.day} ← ${relocated.day})`;
      const spanEn = deferTimeAdvance ? '3d detention' : `3d detention (Day ${state.day} → ${relocated.day})`;
      const deniedPol = recordLedger(
        {
          ...state,
          ...relocated,
          dirtyCash: paid ? paid.dirtyCash : state.dirtyCash,
          cleanCash: paid ? paid.cleanCash : state.cleanCash,
          bank: { ...state.bank, checking: paid ? paid.checking : state.bank.checking },
          heat: Math.max(heatFloor, 20),
          activeTrial: null,
        },
        {
          category: 'finance',
          kind: 'trial_police_detention',
          cityId: 'bronx',
          cashDelta: fine > 0 ? -fine : undefined,
          titleAr: 'رفض الطعن واحتجاز قسم الشرطة',
          titleEn: 'Motion Denied — Police Detention',
          detailAr: `${spanAr} • ${fine > 0 ? `غرامة $${fine.toLocaleString()}` : 'بدون غرامة ($0)'}`,
          detailEn: `${spanEn} • ${fine > 0 ? `Fine $${fine.toLocaleString()}` : 'No fine ($0)'}`,
          severity: 'warn',
        },
        fine > 0 ? { totalFinesAndBribes: fine } : undefined
      );
      return {
        nextState: deniedPol,
        logType: 'warn',
        ar: `رُفض الطعن! قضيت 3 أيام حبسًا في القسم مع غرامة $${fine.toLocaleString()} ثم خرجت لتكمل طريقك.`,
        en: `Dismissal motion denied! Served 3 days detention and fined $${fine.toLocaleString()}, now back on the streets.`,
        deferredDays: deferTimeAdvance ? 3 : 0,
      };
    }

    const relocated = applyRelocationAndTime(state, rng, 'bronx', deferTimeAdvance ? 0 : 3, true, actorId);
    const detSpanAr = deferTimeAdvance ? '3 أيام احتجاز' : `3 أيام احتجاز (يوم ${state.day} ← ${relocated.day})`;
    const detSpanEn = deferTimeAdvance ? '3d custody' : `3d custody (Day ${state.day} → ${relocated.day})`;
    const detPol = recordLedger(
      {
        ...state,
        ...relocated,
        heat: Math.max(heatFloor, 18),
        activeTrial: null,
      },
      {
        category: 'gang',
        kind: 'trial_police_detention',
        cityId: 'bronx',
        titleAr: 'احتجاز قصير في قسم الشرطة',
        titleEn: 'Police Precinct Short Detention',
        detailAr: `${detSpanAr} • البنك والأوفشور سليمان • الـ Heat هبط إلى 18%`,
        detailEn: `${detSpanEn} • Bank & Offshore untouched • Heat cooled to 18%`,
        severity: 'warn',
      }
    );
    return {
      nextState: detPol,
      logType: 'warn',
      ar: 'قضيت 3 أيام احتجاز لدى الشرطة وخرجت بحساباتك البنكية والأوفشور سليمة.',
      en: 'Served 3 days in police custody; Bank & Offshore accounts remained untouched.',
      deferredDays: deferTimeAdvance ? 3 : 0,
    };
  }

  // === FBI FEDERAL TRIAL OPTIONS ===
  if (choice !== 'plea' && choice !== 'flip' && choice !== 'defense') {
    return { nextState: state, logType: 'warn', ar: '', en: '' };
  }
  if (choice === 'plea') {
    const paid = spendCashOrChecking(state, trial.pleaFine);
    if (!paid) {
      return {
        nextState: state,
        logType: 'warn',
        ar: `لا تملك رصيدًا كافيًا ($${trial.pleaFine.toLocaleString()} في الكاش أو الجاري) لإبرام صفقة الإقرار بالذنب! اختر المرافعة أو الوشاية بمنافس.`,
        en: `Insufficient Cash/Checking ($${trial.pleaFine.toLocaleString()} required) for the Federal Plea Deal! Fight the charges or flip on a rival.`,
      };
    }

    const relocated = applyRelocationAndTime(state, rng, 'bronx', deferTimeAdvance ? 0 : 5, true, actorId);
    const spanAr = deferTimeAdvance ? '5 أيام سجن' : `5 أيام سجن (يوم ${state.day} ← ${relocated.day})`;
    const spanEn = deferTimeAdvance ? '5d prison' : `5d prison (Day ${state.day} → ${relocated.day})`;

    const pleaState = recordLedger(
      {
        ...state,
        ...relocated,
        dirtyCash: paid.dirtyCash,
        cleanCash: paid.cleanCash,
        bank: { ...state.bank, checking: paid.checking },
        heat: Math.max(heatFloor, 20),
        suspicion: 15,
        activeTrial: null,
      },
      {
        category: 'finance',
        kind: 'trial_plea',
        cityId: 'bronx',
        cashDelta: -trial.pleaFine,
        titleAr: 'صفقة إقرار بالذنب (محكمة فيدرالية)',
        titleEn: 'Federal Trial Plea Deal',
        detailAr: `غرامة $${trial.pleaFine.toLocaleString()} • ${spanAr} • حساب الأوفشور سليم`,
        detailEn: `Settlement fine $${trial.pleaFine.toLocaleString()} • ${spanEn} • Offshore safe`,
        severity: 'danger',
      },
      { totalFinesAndBribes: trial.pleaFine }
    );
    return {
      nextState: pleaState,
      logType: 'warn',
      ar: `وقّعت صفقة إقرار بالذنب! دفعت غرامة فيدرالية $${trial.pleaFine.toLocaleString()} وقضيت 5 أيام سجنًا، لكنك نجوت وحميت حساب الأوفشور.`,
      en: `Accepted Federal Plea Deal! Paid $${trial.pleaFine.toLocaleString()} fine and served 5 days, surviving with Offshore intact.`,
      deferredDays: deferTimeAdvance ? 5 : 0,
    };
  }

  if (choice === 'flip') {
    const target = targetRivalId ? state.rivals.find((rv) => rv.id === targetRivalId) : undefined;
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
    const paidCash = Math.min(available, reducedFine);
    const unpaidDebt = Math.max(0, reducedFine - paidCash);
    const paid = paidCash > 0 ? spendCashOrChecking(state, paidCash) : null;
    const relocated = applyRelocationAndTime(state, rng, 'bronx', deferTimeAdvance ? 0 : 2, true, actorId);

    const nextRivals = state.rivals.map((rv) => {
      if (rv.id === targetRivalId) {
        return {
          ...rv,
          netWorth: Math.max(5000, Math.round(rv.netWorth * 0.72)),
          relation: -100,
          bribedForElection: false,
          disruptedDaysLeft: Math.max(rv.disruptedDaysLeft ?? 0, 5),
          lastActionAr: 'تعرّض لملاحقة فيدرالية بسبب وشايتك ضده!',
          lastActionEn: 'Hit by a federal indictment after you flipped on them!',
        };
      }
      return {
        ...rv,
        relation: Math.max(-100, rv.relation - 20),
      };
    });
    const nextListings = (relocated.wholesaleListings || []).filter(
      (l) => l.sellerId !== targetRivalId
    );
    const normGang = normalizeGangState(state.gang);

    const flippedBase = shiftUnderworldRep(
      reduceWantedPoints(state, 220),
      -280,
      `وشاية فيدرالية ضد ${target.nameAr}`,
      `Turned informant against ${target.nameEn}`
    );
    // Sector D Fix #4: Sync SyndicateWorld Don wealth/disruption & grant betrayed Don valid Casus Belli!
    const flipDon = state.syndicateWorld?.dons?.[targetRivalId!];
    const nextSynWorldFlip = state.syndicateWorld
      ? {
          ...state.syndicateWorld,
          dons: flipDon
            ? {
                ...state.syndicateWorld.dons,
                [targetRivalId!]: {
                  ...flipDon,
                  netWorth: Math.max(5000, Math.round(flipDon.netWorth * 0.72)),
                  cash: Math.max(2000, Math.round(flipDon.cash * 0.72)),
                  relation: -100,
                  bribedForElection: false,
                  disruptedDaysLeft: Math.max(flipDon.disruptedDaysLeft ?? 0, 5),
                },
              }
            : state.syndicateWorld.dons,
        }
      : state.syndicateWorld;

    const nextWarfareFlip = state.warfare
      ? {
          ...state.warfare,
          grievances: [
            ...state.warfare.grievances,
            {
              id: `cb-flip-${targetRivalId}-${actorId}-${state.day}`,
              victimId: targetRivalId!,
              againstId: actorId,
              reasonAr: 'وشاية فيدرالية غادرة في المحكمة',
              reasonEn: 'Turned federal informant in court',
              createdDay: state.day,
              expiresDay: state.day + 15,
              consumed: false,
            },
          ].slice(-40),
        }
      : state.warfare;

    const flippedState = penalizeReputation(
      {
        ...flippedBase,
        ...relocated,
        dirtyCash: paid ? paid.dirtyCash : state.dirtyCash,
        cleanCash: paid ? paid.cleanCash : state.cleanCash,
        debt: state.debt + unpaidDebt,
        bank: { ...state.bank, checking: paid ? paid.checking : state.bank.checking },
        heat: Math.max(heatFloor, 15),
        suspicion: 10,
        rivals: nextRivals,
        syndicateWorld: nextSynWorldFlip,
        warfare: nextWarfareFlip,
        wholesaleListings: nextListings,
        gang: normalizeGangState({
          ...normGang,
          loyalty: Math.max(5, normGang.loyalty - 35),
        }),
        activeTrial: null,
      },
      {
        ratioPenalty: REPUTATION_CONSTANTS.flipRpPenaltyRatio,
        flatPenalty: REPUTATION_CONSTANTS.flipFlatPenalty,
        markSnitch: true,
        reasonAr: `وشاية فيدرالية ضد ${target.nameAr} (وسم وشّاي 15 يومًا)`,
        reasonEn: `Flipped on ${target.nameEn} (Marked Snitch for 15d)`,
        actorId,
      }
    );

    const spanAr = deferTimeAdvance ? 'يومان سجن' : `يومان سجن (يوم ${state.day} ← ${relocated.day})`;
    const spanEn = deferTimeAdvance ? '2d custody' : `2d custody (Day ${state.day} → ${relocated.day})`;
    const fineDescAr =
      paidCash > 0 && unpaidDebt > 0
        ? `دُفع $${paidCash.toLocaleString()} + رُحّل $${unpaidDebt.toLocaleString()} للدين`
        : unpaidDebt > 0
        ? `رُحّلت الغرامة ($${unpaidDebt.toLocaleString()}) للدين`
        : `غرامة مخففة $${paidCash.toLocaleString()}`;
    const fineDescEn =
      paidCash > 0 && unpaidDebt > 0
        ? `Paid $${paidCash.toLocaleString()} + $${unpaidDebt.toLocaleString()} added to Debt`
        : unpaidDebt > 0
        ? `$${unpaidDebt.toLocaleString()} fine added to Debt`
        : `Reduced fine $${paidCash.toLocaleString()}`;

    const flipLogged = recordLedger(
      flippedState,
      {
        category: 'empire',
        kind: 'trial_flip',
        cityId: 'bronx',
        cashDelta: paidCash > 0 ? -paidCash : undefined,
        debtDelta: unpaidDebt > 0 ? unpaidDebt : undefined,
        titleAr: `وشاية فيدرالية ضد ${target.nameAr}`,
        titleEn: `Flipped on ${target.nameEn} (FBI Informant)`,
        detailAr: `${fineDescAr} • ${spanAr} • وسم وشّاي 15 يومًا • -35 ولاء`,
        detailEn: `${fineDescEn} • ${spanEn} • Snitch 15d • -35 Loyalty`,
        severity: 'danger',
      },
      paidCash > 0 ? { totalFinesAndBribes: paidCash } : undefined
    );
    return {
      nextState: flipLogged,
      logType: 'warn',
      ar: `سلّمت ملف ${target.nameAr} للـ FBI! خرجت بعد يومين (${fineDescAr})، لكن سمعتك تضررت وانهار ولاء العصابة (-35).`,
      en: `Flipped on ${target.nameEn} to the FBI! Out in 2 days (${fineDescEn}), but Council hates you and Gang Loyalty plunged (-35).`,
      deferredDays: deferTimeAdvance ? 2 : 0,
    };
  }

  if (roll <= trial.defenseWinChance) {
    const available = state.dirtyCash + state.cleanCash + state.bank.checking;
    const paidFee = Math.min(available, trial.defenseLegalFee);
    const unpaidDebt = Math.max(0, trial.defenseLegalFee - paidFee);
    const paid = paidFee > 0 ? spendCashOrChecking(state, paidFee) : null;
    const acquittedState = awardReputation(
      {
        ...state,
        prngState: rng,
        dirtyCash: paid ? paid.dirtyCash : state.dirtyCash,
        cleanCash: paid ? paid.cleanCash : state.cleanCash,
        debt: state.debt + unpaidDebt,
        bank: { ...state.bank, checking: paid ? paid.checking : state.bank.checking },
        heat: Math.max(heatFloor, 22),
        suspicion: 10,
        activeTrial: null,
      },
      90,
      'براءة فيدرالية أمام محكمة الـ FBI',
      'Federal Trial Acquittal against FBI',
      { actorId, milestoneKey: `fed_acq_w${Math.floor(state.day / 7)}` }
    );
    const feeDescAr =
      paidFee > 0 && unpaidDebt > 0
        ? `دُفع $${paidFee.toLocaleString()} أتعاب + رُحّل $${unpaidDebt.toLocaleString()} للدين`
        : unpaidDebt > 0
        ? `رُحّلت أتعاب المحاماة ($${unpaidDebt.toLocaleString()}) للدين`
        : `أتعاب الدفاع القانوني: $${paidFee.toLocaleString()}`;
    const feeDescEn =
      paidFee > 0 && unpaidDebt > 0
        ? `Paid $${paidFee.toLocaleString()} legal fee + $${unpaidDebt.toLocaleString()} added to Debt`
        : unpaidDebt > 0
        ? `$${unpaidDebt.toLocaleString()} legal fee added to Debt`
        : `Legal defense fees: $${paidFee.toLocaleString()}`;

    const acqLogged = recordLedger(
      acquittedState,
      {
        category: 'finance',
        kind: 'trial_acquittal',
        cityId: state.cityId,
        cashDelta: paidFee > 0 ? -paidFee : undefined,
        debtDelta: unpaidDebt > 0 ? unpaidDebt : undefined,
        titleAr: 'براءة فيدرالية أمام محكمة الـ FBI',
        titleEn: 'Federal Trial Acquittal',
        detailAr: feeDescAr,
        detailEn: feeDescEn,
        severity: 'positive',
      },
      paidFee > 0 ? { totalFinesAndBribes: paidFee } : undefined
    );
    return {
      nextState: acqLogged,
      logType: 'success',
      ar: `براءة فيدرالية! نجح دفاعك القانوني في إسقاط التهم (${feeDescAr}) وحساباتك البنكية سليمة بالكامل.`,
      en: `FEDERAL ACQUITTAL! Your defense beat the charges (${feeDescEn}). All bank accounts remain intact!`,
    };
  }

  if (state.bank.offshore >= 10000) {
    const frozenDomestic =
      state.dirtyCash +
      state.cleanCash +
      state.bank.checking +
      state.bank.cds.reduce((s, c) => s + c.principal, 0) +
      state.bank.bonds.reduce((s, b) => s + b.principal, 0);
    const relocated = applyRelocationAndTime(state, rng, 'bronx', deferTimeAdvance ? 0 : 10, true, actorId);
    const spanAr = deferTimeAdvance ? '10 أيام سجن' : `10 أيام سجن (يوم ${state.day} ← ${relocated.day})`;
    const spanEn = deferTimeAdvance ? '10d prison' : `10d prison (Day ${state.day} → ${relocated.day})`;

    let prisonState = penalizeReputation(
      {
        ...state,
        ...relocated,
        dirtyCash: 0,
        cleanCash: 0,
        inventory: {},
        heat: Math.max(heatFloor, 20),
        suspicion: 10,
        bank: {
          ...state.bank,
          checking: 0,
          cds: [],
          bonds: [],
        },
        heatOps: clearLayingLowState(state),
        activeTrial: null,
      },
      {
        ratioPenalty: REPUTATION_CONSTANTS.federalPrisonRpPenaltyRatio,
        flatPenalty: REPUTATION_CONSTANTS.federalPrisonFlatPenalty,
        reasonAr: 'إدانة فيدرالية وتجميد الأصول المحلية',
        reasonEn: 'Federal conviction & domestic asset freeze',
        actorId,
      }
    );
    prisonState = addWantedPoints(prisonState, 220, {
      identifyOnAdd: true,
      frontCoverApplies: false,
      agency: 'fbi',
    });
    prisonState = recordLedger(
      prisonState,
      {
        category: 'finance',
        kind: 'trial_conviction_prison',
        cityId: 'bronx',
        cashDelta: frozenDomestic > 0 ? -frozenDomestic : undefined,
        titleAr: 'إدانة فيدرالية وتجميد الأصول المحلية',
        titleEn: 'Federal Conviction — Domestic Asset Freeze',
        detailAr: `${spanAr} • تجميد $${frozenDomestic.toLocaleString()} (كاش/جاري/شهادات/سندات) • نجاة عبر الأوفشور ($${state.bank.offshore.toLocaleString()})`,
        detailEn: `${spanEn} • Froze $${frozenDomestic.toLocaleString()} (Cash/Checking/CDs/Bonds) • Rescued by Offshore ($${state.bank.offshore.toLocaleString()})`,
        severity: 'danger',
      },
      frozenDomestic > 0 ? { totalFinesAndBribes: frozenDomestic } : undefined
    );
    return {
      nextState: prisonState,
      logType: 'danger',
      ar: 'خسرت المحاكمة الفيدرالية! تم تجميد حسابك الجاري وشهاداتك وسنداتك المحلية ومصادرة كاشك، لكن حساب الأوفشور أنقذك بعد 10 أيام سجن للعودة من جديد.',
      en: 'Convicted in Federal Court! Cash, Checking, CDs & Bonds frozen, but your Offshore account rescued you after 10 days to rebuild.',
      deferredDays: deferTimeAdvance ? 10 : 0,
    };
  }

  const gameOverState = recordLedger(
    {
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
    {
      category: 'finance',
      kind: 'trial_conviction_gameover',
      cityId: state.cityId,
      titleAr: 'إدانة فيدرالية نهائية (Game Over)',
      titleEn: 'Federal Conviction — Empire Collapsed',
      detailAr: 'مصادرة كامل الأصول المحلية بدون شبكة أمان أوفشور ($10,000+)',
      detailEn: 'All domestic assets seized without $10,000+ Offshore safety net',
      severity: 'danger',
    }
  );
  return {
    nextState: gameOverState,
    logType: 'danger',
    ar: 'انتهت الإمبراطورية! خسرت المحاكمة الفيدرالية بدون شبكة أمان أوفشور.',
    en: 'Game Over! Lost Federal Trial with no Offshore backup.',
  };
}