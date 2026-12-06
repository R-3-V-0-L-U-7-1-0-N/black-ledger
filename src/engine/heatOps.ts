import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  CARGO_UPGRADES,
  COMBAT_RANKS,
  ENFORCER_TIERS,
  FRONT_UPGRADES,
  WEAPON_CATALOG,
  WEAPON_MAP,
  getActiveRaidDeterrence,
  normalizeGangState,
} from '../data/upgrades';
import {
  CombatRankId,
  GameState,
  HeatOpsState,
  PagerMessage,
  RunnerRankId,
} from './types';
import { getCargoCapacity, getCargoUsed, getHeatEffects, getNetWorth } from './market';
import { penalizeReputation } from './reputation';
import { recordLedger } from './ledger';
import {
  WANTED_CONFIG,
  getAgencySuppression,
  getPlayerWantedStars,
  normalizeWantedState,
  reduceWantedPoints,
} from './wanted';
import { shiftUnderworldRep } from './underworld';

export const HEAT_OPS_CONFIG = {
  // 1. Go Dark (Safe House Lay-Low — Day-by-Day)
  goDarkDays: 3,
  goDarkImmediateCool: 14,
  goDarkDailyCool: 10,
  goDarkDailyUpkeep: 600,
  goDarkRaidMult: 0.35,        // -65% nightly raid probability while hiding (normal)
  goDarkManhuntRaidMult: 0.55, // Only -45% when hiding during active 80%+ FBI Manhunt
  goDarkHotCargoThreshold: 80, // Carrying >80w hot contraband in pocket halves daily Safe House cooling
  goDarkCooldownDays: 10,
  goDarkBurnoutWindowDays: 25, // Repeating Go Dark within 25d escalates cooldown: 10d -> 18d -> 26d
  goDarkBurnoutStepDays: 8,
  goDarkMaxCooldownDays: 26,

  // 2. Burn the Dossier (Federal Fixer — Clean Cash / Checking Only)
  dossierCool: 20,
  dossierMinFrontLevel: 1, // Front Lv.2+ (Car Wash or higher)
  dossierBaseCost: 12000,
  dossierWealthRate: 0.032,
  dossierMaxBaseCost: 280000,
  dossierSuspicionGain: 10,
  dossierCooldownDays: 6,
  dossierEscalationWindowDays: 15,
  dossierEscalationMult: 1.6,

  // 3. Preemptive Scapegoat (Rank 2+/3+ Operatives + Pocket Cargo)
  scapegoatCool: 32,
  scapegoatMinCargoValue: 2000,
  scapegoatCargoShare: 0.35,
  scapegoatFullSacrificeCutoff: 6000,
  scapegoatLoyaltyHit: 20,
  scapegoatRpPenalty: 35,
  scapegoatCooldownDays: 8,
};

export function createInitialHeatOps(): HeatOpsState {
  return {
    layingLowDaysLeft: 0,
    goDarkCooldownUntil: 1,
    goDarkUseCount: 0,
    lastGoDarkDay: 0,
    dossierCooldownUntil: 1,
    dossierBurnCount: 0,
    lastDossierBurnDay: 0,
    scapegoatCooldownUntil: 1,
  };
}

export function normalizeHeatOpsState(h?: HeatOpsState | null): HeatOpsState {
  if (!h || typeof h !== 'object') return createInitialHeatOps();
  const rawDropped = Number(h.goDarkImmediateDropped);
  return {
    layingLowDaysLeft: Math.max(0, Math.floor(Number(h.layingLowDaysLeft) || 0)),
    goDarkImmediateDropped:
      h.goDarkImmediateDropped !== undefined && Number.isFinite(rawDropped)
        ? Math.max(0, Math.min(HEAT_OPS_CONFIG.goDarkImmediateCool, Math.round(rawDropped * 10) / 10))
        : undefined,
    goDarkCooldownUntil: Math.max(1, Math.floor(Number(h.goDarkCooldownUntil) || 1)),
    goDarkUseCount: Math.max(0, Math.floor(Number(h.goDarkUseCount) || 0)),
    lastGoDarkDay: Math.max(0, Math.floor(Number(h.lastGoDarkDay) || 0)),
    dossierCooldownUntil: Math.max(1, Math.floor(Number(h.dossierCooldownUntil) || 1)),
    dossierBurnCount: Math.max(0, Math.floor(Number(h.dossierBurnCount) || 0)),
    lastDossierBurnDay: Math.max(0, Math.floor(Number(h.lastDossierBurnDay) || 0)),
    scapegoatCooldownUntil: Math.max(1, Math.floor(Number(h.scapegoatCooldownUntil) || 1)),
  };
}

export function getEffectiveGoDarkDailyCool(state: GameState): number {
  const cargoUsed = getCargoUsed(state.inventory);
  return cargoUsed > HEAT_OPS_CONFIG.goDarkHotCargoThreshold
    ? HEAT_OPS_CONFIG.goDarkDailyCool * 0.5
    : HEAT_OPS_CONFIG.goDarkDailyCool;
}

export function isLayingLow(state: GameState): boolean {
  return (state.heatOps?.layingLowDaysLeft ?? 0) > 0;
}

/**
 * Heat 3.0 — Zero Permanent Floors:
 * Tactical Heat cools all the way to 0% in calm operations.
 * Only temporary, situational causes hold a floor until the cause ends:
 *  1) Post-Firefight Aftermath (18%-25% for 2-3 days after armed combat, 2x faster decay in Go Dark)
 *  2) Active City DEA Crackdown event in current city (12%, clears on leaving city or event expiry)
 *  3) Hot Pocket Contraband (>60% pocket capacity filled with high-heat drugs, 10%, clears on stash/sell)
 */
export function getPlayerHeatFloor(
  state: GameState,
  _actorId: string = 'player'
): number {
  const w = normalizeWantedState(state.wanted);
  const aftermathFloor = w.aftermathDaysLeft > 0 ? w.aftermathFloor : 0;

  const hasCityCrackdown = (state.mapEvents || []).some(
    (ev) =>
      ev.kind === 'dea_crackdown' &&
      ev.cityId === state.cityId &&
      ev.expiresDay > state.day
  );
  const crackdownFloor = hasCityCrackdown ? 12 : 0;

  let hotCargoWeight = 0;
  for (const [cid, inv] of Object.entries(state.inventory || {})) {
    if (!inv || inv.qty <= 0) continue;
    const item = COMMODITY_MAP[cid];
    if (item && item.heatFactor >= 1.35) {
      hotCargoWeight += inv.qty * item.weight;
    }
  }
  const pocketCap = Math.max(50, getCargoCapacity(state));
  const hotCargoFloor = hotCargoWeight > pocketCap * 0.6 ? 10 : 0;

  return Math.max(aftermathFloor, crackdownFloor, hotCargoFloor);
}

function getPocketCargoLiveValue(state: GameState): number {
  let total = 0;
  for (const [cid, inv] of Object.entries(state.inventory || {})) {
    if (!inv || inv.qty <= 0) continue;
    const unit = state.prices[cid]?.price ?? COMMODITY_MAP[cid]?.basePrice ?? inv.avgCost;
    total += inv.qty * unit;
  }
  return Math.round(total);
}

function pushHeatLog(
  state: GameState,
  type: PagerMessage['type'],
  textAr: string,
  textEn: string
): GameState {
  const nextSeq = state.logSeq + 1;
  return {
    ...state,
    logSeq: nextSeq,
    pagerLog: [
      {
        id: `log-${state.day}-${nextSeq}`,
        day: state.day,
        type,
        textAr,
        textEn,
      },
      ...state.pagerLog,
    ].slice(0, 80),
  };
}

export interface HeatOpsStatus {
  heatFloor: number;
  dailyCoolRate: number;
  tonightRaidChancePct: number;
  layingLowDaysLeft: number;

  // 1. Go Dark
  goDarkEligible: boolean;
  goDarkCooldownLeft: number;
  goDarkLockAr: string;
  goDarkLockEn: string;

  // 2. Burn Dossier
  dossierEligible: boolean;
  dossierCost: number;
  dossierCooldownLeft: number;
  dossierCleanAvailable: number;
  dossierEscalationLevel: number;
  dossierLockAr: string;
  dossierLockEn: string;

  // 3. Preemptive Scapegoat
  scapegoatEligible: boolean;
  scapegoatCooldownLeft: number;
  scapegoatPocketVal: number;
  scapegoatSummaryAr: string;
  scapegoatSummaryEn: string;
  scapegoatLockAr: string;
  scapegoatLockEn: string;
  scapegoatUseSenior: boolean;
}

export function getHeatOpsStatus(
  state: GameState,
  actorId: string = 'player'
): HeatOpsStatus {
  const ops = normalizeHeatOpsState(state.heatOps);
  const normGang = normalizeGangState(state.gang);
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const front = FRONT_UPGRADES[state.frontLevel];
  const heatFx = getHeatEffects(state.heat);
  const netWorth = getNetWorth(state, actorId);
  const heatFloor = getPlayerHeatFloor(state, actorId);

  const isBlocked =
    state.gameOver ||
    Boolean(state.activeRaid) ||
    Boolean(state.activeTrial) ||
    Boolean(state.council?.electionPending);

  const atFloor = state.heat <= heatFloor + 0.1;

  // P2-09 Fix: Exact Difficulty 2.0 parity with turnProcessor.ts & computeMathXRay (heatCoolMult + raidHeatThreshold + exact local firepower)
  const lawyerCool = normGang.hasLawyer ? 1.5 : 0;
  const godfatherCool = state.council?.godfatherId === actorId ? 1.2 : 0;
  const layLowCool = ops.layingLowDaysLeft > 0 ? getEffectiveGoDarkDailyCool(state) : 0;
  const cityCoolBonus = CITY_MAP[state.cityId]?.traits?.heatDecayBonus ?? 0;
  const bonusCool = front.heatDecayBonus + lawyerCool + godfatherCool + layLowCool + cityCoolBonus;
  const dailyCoolRate = Number((2.0 + bonusCool * diff.heatCoolMult).toFixed(1));

  // Compute exact local combat firepower (identical to computeCombatDeployment, zero circular import!)
  const cityCfg = CITY_MAP[state.cityId];
  const canUseHeavy =
    !cityCfg?.isInternational ||
    (CARGO_UPGRADES[state.cargoLevel]?.allowsHeavyWeaponTransit ?? false);
  const divisionMult = ENFORCER_TIERS[normGang.enforcerTier - 1]?.multiplier ?? 1.0;
  const readyPools: { id: keyof typeof WEAPON_MAP; remaining: number; condMult: number }[] = [];
  for (const w of [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower)) {
    const st = normGang.arsenal[w.id];
    if (!st || st.qty <= 0 || (!w.portable && !canUseHeavy) || st.condition <= 10) continue;
    const readyCount = Math.min(st.qty, Math.floor(st.ammo / Math.max(1, w.ammoPerFight)));
    if (readyCount > 0) {
      const condMult =
        st.condition >= 75
          ? 1.0
          : st.condition >= 40
          ? 0.65 + ((st.condition - 40) / 35) * 0.35
          : 0.42;
      readyPools.push({ id: w.id, remaining: readyCount, condMult });
    }
  }
  let remoteGar = (state.assets || []).reduce(
    (sum, a) => (a.cityId !== state.cityId ? sum + Math.max(0, a.garrison || 0) : sum),
    0
  );
  const availCombat: Record<CombatRankId, number> = { ...normGang.combatUnits };
  for (const rId of ['soldiers', 'sicarios', 'militia', 'specops'] as CombatRankId[]) {
    if (remoteGar <= 0) break;
    const take = Math.min(remoteGar, availCombat[rId] || 0);
    availCombat[rId] = Math.max(0, (availCombat[rId] || 0) - take);
    remoteGar -= take;
  }
  let rawFp = 0;
  for (const rank of [...COMBAT_RANKS].sort((a, b) => b.rankLevel - a.rankLevel)) {
    let left = availCombat[rank.id] || 0;
    if (left <= 0) continue;
    for (const pool of readyPools) {
      if (left <= 0) break;
      if (pool.remaining <= 0) continue;
      const take = Math.min(left, pool.remaining);
      const wCfg = WEAPON_MAP[pool.id];
      rawFp += take * (rank.baseFirepower + wCfg.firepower * pool.condMult * rank.weaponSynergy) * divisionMult;
      left -= take;
      pool.remaining -= take;
    }
    if (left > 0) {
      rawFp += left * rank.baseFirepower * 0.72 * divisionMult;
    }
  }
  const activeLocalFp = Math.round(rawFp);

  // Tonight's raid probability (100% synced with turnProcessor & Difficulty 2.0!)
  let tonightRaidChancePct = 0;
  const isFbiThreat = state.heat >= 76 || getPlayerWantedStars(state) >= 3;
  const hasRaidImmunity =
    state.day < (state.raidImmunityUntilDay ?? 0) ||
    (!isFbiThreat && state.day < (state.policeRaidImmunityUntilDay ?? 0));
  if (state.heat >= diff.raidHeatThreshold && !hasRaidImmunity) {
    const baseProb =
      state.heat >= 85 ? 0.36 : state.heat >= 70 ? 0.22 : state.heat >= 55 ? 0.13 : 0.08;
    const deterrenceMult = isFbiThreat ? 1 : 1 - getActiveRaidDeterrence(activeLocalFp);
    const moleSupp = getAgencySuppression(state, isFbiThreat ? 'fbi' : 'local_pd');
    const rawProb = Math.min(
      0.65,
      baseProb * diff.raidProbMult * deterrenceMult * (1 - moleSupp)
    );
    const hideMult =
      state.heat >= 80 ? HEAT_OPS_CONFIG.goDarkManhuntRaidMult : HEAT_OPS_CONFIG.goDarkRaidMult;
    const effProb = ops.layingLowDaysLeft > 0 ? rawProb * hideMult : rawProb;
    tonightRaidChancePct = Math.round(effProb * 100);
  }

  // --- 1. Go Dark ---
  const goDarkCooldownLeft = Math.max(0, ops.goDarkCooldownUntil - state.day);
  let goDarkLockAr = '';
  let goDarkLockEn = '';
  if (isBlocked) {
    goDarkLockAr = 'غير متاح أثناء الأزمات أو الانتخابات.';
    goDarkLockEn = 'Unavailable during active crises or elections.';
  } else if (ops.layingLowDaysLeft > 0) {
    goDarkLockAr = `أنت مختبئ في الوكر بالفعل (${ops.layingLowDaysLeft} يوم متبقي).`;
    goDarkLockEn = `Already laying low (${ops.layingLowDaysLeft}d remaining).`;
  } else if (!normGang.hasSafeHouse) {
    goDarkLockAr = 'يتطلب شراء «المخبأ السري (Safe House)» من تبويب العصابة أولاً ($40,000).';
    goDarkLockEn = 'Requires owning a Safe House ($40,000 in Gang → Specialists).';
  } else if (goDarkCooldownLeft > 0) {
    goDarkLockAr = `فترة انتظار: متاح بعد ${goDarkCooldownLeft} يوم.`;
    goDarkLockEn = `Cooldown active: available in ${goDarkCooldownLeft}d.`;
  } else if (atFloor) {
    goDarkLockAr = 'حرارتك عند الحد الأدنى بالفعل.';
    goDarkLockEn = 'Your Heat is already at its minimum floor.';
  }

  // --- 2. Burn Dossier ---
  const dossierCooldownLeft = Math.max(0, ops.dossierCooldownUntil - state.day);
  const recentBurnActive =
    ops.lastDossierBurnDay > 0 &&
    state.day - ops.lastDossierBurnDay <= HEAT_OPS_CONFIG.dossierEscalationWindowDays;
  const dossierEscalationLevel = recentBurnActive ? ops.dossierBurnCount : 0;
  const escMult = Math.pow(
    HEAT_OPS_CONFIG.dossierEscalationMult,
    Math.min(3, dossierEscalationLevel)
  );
  const baseDossier = Math.min(
    HEAT_OPS_CONFIG.dossierMaxBaseCost,
    Math.max(
      HEAT_OPS_CONFIG.dossierBaseCost,
      HEAT_OPS_CONFIG.dossierBaseCost + Math.max(0, netWorth) * HEAT_OPS_CONFIG.dossierWealthRate
    )
  );
  const lawyerDiscountMult = normGang.hasLawyer ? 0.75 : 1.0;
  const dossierCost = Math.round((baseDossier * heatFx.bribeMult * escMult * lawyerDiscountMult) / 100) * 100;
  const dossierCleanAvailable = state.cleanCash + state.bank.checking;

  let dossierLockAr = '';
  let dossierLockEn = '';
  if (isBlocked) {
    dossierLockAr = 'غير متاح أثناء الأزمات أو الانتخابات.';
    dossierLockEn = 'Unavailable during active crises or elections.';
  } else if (!normGang.hasLawyer || state.frontLevel < HEAT_OPS_CONFIG.dossierMinFrontLevel) {
    dossierLockAr = 'يتطلب «المحامي الفاسد» + واجهة شرعية Lv.2 على الأقل.';
    dossierLockEn = 'Requires Corrupt Lawyer + Legal Front Lv.2 or higher.';
  } else if (dossierCooldownLeft > 0) {
    dossierLockAr = `فترة انتظار: متاح بعد ${dossierCooldownLeft} يوم.`;
    dossierLockEn = `Cooldown active: available in ${dossierCooldownLeft}d.`;
  } else if (atFloor) {
    dossierLockAr = 'حرارتك عند الحد الأدنى بالفعل.';
    dossierLockEn = 'Your Heat is already at its minimum floor.';
  } else if (dossierCleanAvailable < dossierCost) {
    dossierLockAr = `يُدفع من الكاش النظيف/الجاري فقط (المتوفر $${dossierCleanAvailable.toLocaleString()} من $${dossierCost.toLocaleString()}).`;
    dossierLockEn = `Must be paid in Clean Cash / Checking ($${dossierCleanAvailable.toLocaleString()} / $${dossierCost.toLocaleString()}).`;
  }

  // --- 3. Preemptive Scapegoat ---
  const scapegoatCooldownLeft = Math.max(0, ops.scapegoatCooldownUntil - state.day);
  const seniorCount =
    normGang.runnerUnits.lieutenants +
    normGang.runnerUnits.capos +
    normGang.combatUnits.militia +
    normGang.combatUnits.specops;
  const midPlusCount =
    seniorCount + normGang.runnerUnits.couriers + normGang.combatUnits.sicarios;
  const scapegoatUseSenior = seniorCount >= 1;
  const hasOperatives = scapegoatUseSenior || midPlusCount >= 2;
  const scapegoatPocketVal = getPocketCargoLiveValue(state);
  const hasCargo = scapegoatPocketVal >= HEAT_OPS_CONFIG.scapegoatMinCargoValue;

  const cargoTagAr =
    scapegoatPocketVal < HEAT_OPS_CONFIG.scapegoatFullSacrificeCutoff
      ? 'كامل بضاعة الجيب'
      : '35% من بضاعة الجيب';
  const cargoTagEn =
    scapegoatPocketVal < HEAT_OPS_CONFIG.scapegoatFullSacrificeCutoff
      ? 'all pocket cargo'
      : '35% of pocket cargo';

  const scapegoatSummaryAr = scapegoatUseSenior
    ? `تسليم 1 قائد (رتبة 3+) + ${cargoTagAr} • -20 ولاء • -35 RP`
    : `تسليم 2 عناصر (رتبة 2+) + ${cargoTagAr} • -20 ولاء • -35 RP`;
  const scapegoatSummaryEn = scapegoatUseSenior
    ? `Sacrifice 1 Senior Officer (R3+) + ${cargoTagEn} • -20 Loyalty • -35 RP`
    : `Sacrifice 2 Mid Operatives (R2+) + ${cargoTagEn} • -20 Loyalty • -35 RP`;

  let scapegoatLockAr = '';
  let scapegoatLockEn = '';
  if (isBlocked) {
    scapegoatLockAr = 'غير متاح أثناء الأزمات أو الانتخابات.';
    scapegoatLockEn = 'Unavailable during active crises or elections.';
  } else if (scapegoatCooldownLeft > 0) {
    scapegoatLockAr = `فترة انتظار: متاح بعد ${scapegoatCooldownLeft} يوم.`;
    scapegoatLockEn = `Cooldown active: available in ${scapegoatCooldownLeft}d.`;
  } else if (atFloor) {
    scapegoatLockAr = 'حرارتك عند الحد الأدنى بالفعل.';
    scapegoatLockEn = 'Your Heat is already at its minimum floor.';
  } else if (!hasOperatives) {
    scapegoatLockAr =
      'يتطلب 1 قيادي (رتبة 3+) أو 2 عناصر (رتبة 2+: سعاة/قتلة) — الشرطة ترفض الرتبة الأولى!';
    scapegoatLockEn =
      'Requires 1 Senior Officer (R3+) or 2 Rank 2+ operatives (Couriers/Sicarios) — Rank 1 rejected!';
  } else if (!hasCargo) {
    scapegoatLockAr = `يتطلب بضاعة في جيبك بقيمة لا تقل عن $${HEAT_OPS_CONFIG.scapegoatMinCargoValue.toLocaleString()} لتسليمها كدليل.`;
    scapegoatLockEn = `Requires at least $${HEAT_OPS_CONFIG.scapegoatMinCargoValue.toLocaleString()} of pocket cargo to hand over as evidence.`;
  }

  return {
    heatFloor,
    dailyCoolRate,
    tonightRaidChancePct,
    layingLowDaysLeft: ops.layingLowDaysLeft,
    goDarkEligible: !goDarkLockEn,
    goDarkCooldownLeft,
    goDarkLockAr,
    goDarkLockEn,
    dossierEligible: !dossierLockEn,
    dossierCost,
    dossierCooldownLeft,
    dossierCleanAvailable,
    dossierEscalationLevel,
    dossierLockAr,
    dossierLockEn,
    scapegoatEligible: !scapegoatLockEn,
    scapegoatCooldownLeft,
    scapegoatPocketVal,
    scapegoatSummaryAr,
    scapegoatSummaryEn,
    scapegoatLockAr,
    scapegoatLockEn,
    scapegoatUseSenior,
  };
}

/**
 * 1. Go Dark (Safe House Lay-Low — Day-by-Day)
 */
export function activateGoDark(
  state: GameState,
  actorId: string = 'player'
): GameState {
  const status = getHeatOpsStatus(state, actorId);
  if (!status.goDarkEligible) return state;

  const ops = normalizeHeatOpsState(state.heatOps);
  const recentGoDark =
    (ops.lastGoDarkDay ?? 0) > 0 &&
    state.day - (ops.lastGoDarkDay ?? 0) <= HEAT_OPS_CONFIG.goDarkBurnoutWindowDays;
  const burnoutLevel = recentGoDark ? (ops.goDarkUseCount ?? 0) : 0;
  const effectiveCooldown = Math.min(
    HEAT_OPS_CONFIG.goDarkMaxCooldownDays,
    HEAT_OPS_CONFIG.goDarkCooldownDays + burnoutLevel * HEAT_OPS_CONFIG.goDarkBurnoutStepDays
  );

  const nextHeat = Math.max(
    status.heatFloor,
    Math.round((state.heat - HEAT_OPS_CONFIG.goDarkImmediateCool) * 10) / 10
  );
  const dropped = Math.round((state.heat - nextHeat) * 10) / 10;

  let next = pushHeatLog(
    {
      ...state,
      heat: nextHeat,
      heatOps: {
        ...ops,
        layingLowDaysLeft: HEAT_OPS_CONFIG.goDarkDays,
        goDarkImmediateDropped: dropped,
        goDarkCooldownUntil: state.day + effectiveCooldown,
        goDarkUseCount: burnoutLevel + 1,
        lastGoDarkDay: state.day,
      },
    },
    'success',
    `دخلت وضع الاختفاء في المخبأ السري (Go Dark لمدة ${HEAT_OPS_CONFIG.goDarkDays} أيام)! انخفضت الحرارة -${dropped}% فورًا وتنخفض -10%/يوم إضافية (-65% خطر مداهمة).`,
    `Went Dark in your Safe House (${HEAT_OPS_CONFIG.goDarkDays}d)! Heat dropped -${dropped}% instantly + -10%/day bonus cooling (-65% raid risk).`
  );

  next = recordLedger(next, {
    category: 'empire',
    kind: 'heat_go_dark',
    cityId: state.cityId,
    titleAr: `اختفاء في المخبأ السري (Go Dark • ${HEAT_OPS_CONFIG.goDarkDays} أيام)`,
    titleEn: `Went Dark in Safe House (${HEAT_OPS_CONFIG.goDarkDays}d Lay-Low)`,
    detailAr: `تبريد فوري -${dropped}% • -10%/يوم إضافي • تجميد السوق والسفر والمصانع • $${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/يوم`,
    detailEn: `Instant -${dropped}% Heat • -10%/d extra cool • Street/Travel/Assets paused • $${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/d`,
    severity: 'positive',
  });

  return next;
}

/**
 * Early Exit from Go Dark:
 * - After >= 1 full night hidden: keeps all cooling earned.
 * - Breaking cover on the SAME day (0 nights hidden): reverses the instant -14% Heat drop
 *   to prevent zero-day free Heat-cooling toggle exploits!
 */
export function breakCoverEarly(state: GameState): GameState {
  const ops = normalizeHeatOpsState(state.heatOps);
  if (
    ops.layingLowDaysLeft <= 0 ||
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial
  ) {
    return state;
  }

  // ENG-21: Restore only the exact instant drop that occurred (never raise Heat above original!)
  const sameDayAbort = ops.layingLowDaysLeft >= HEAT_OPS_CONFIG.goDarkDays;
  const revertDelta =
    ops.goDarkImmediateDropped !== undefined
      ? ops.goDarkImmediateDropped
      : HEAT_OPS_CONFIG.goDarkImmediateCool;
  const nextHeat = sameDayAbort
    ? Math.min(100, Math.round((state.heat + revertDelta) * 10) / 10)
    : state.heat;

  let next = pushHeatLog(
    {
      ...state,
      heat: nextHeat,
      heatOps: {
        ...ops,
        layingLowDaysLeft: 0,
        goDarkImmediateDropped: 0,
      },
    },
    sameDayAbort ? 'warn' : 'info',
    sameDayAbort
      ? `ألغيت الاختفاء في نفس اليوم (0 ليالٍ مخفيًا) — تم إلغاء التبريد الفوري وعادت الحرارة إلى ${Math.round(nextHeat)}%.`
      : 'خرجت مبكرًا من المخبأ السري وعدت للشارع — السوق والسفر والمصانع مفتوحة الآن.',
    sameDayAbort
      ? `Aborted Go Dark on the same day (0 nights hidden) — instant cooling reverted (Heat back to ${Math.round(nextHeat)}%).`
      : 'Broke cover early and returned to the streets — Market, Travel & Assets unlocked.'
  );

  next = recordLedger(next, {
    category: 'empire',
    kind: 'heat_break_cover',
    cityId: state.cityId,
    titleAr: sameDayAbort ? 'إلغاء الاختفاء بنفس اليوم (تراجع التبريد)' : 'خروج مبكر من الاختفاء (Break Cover)',
    titleEn: sameDayAbort ? 'Aborted Go Dark Same-Day (Cool Reverted)' : 'Broke Cover Early (Exited Lay-Low)',
    detailAr: `العودة للنشاط بحرارة ${Math.round(nextHeat)}%`,
    detailEn: `Returned to active operations at ${Math.round(nextHeat)}% Heat`,
    severity: sameDayAbort ? 'warn' : 'neutral',
  });

  return next;
}

/**
 * 2. Burn the Dossier (Federal Fixer — Clean Cash / Checking Only)
 */
export function burnFederalDossier(
  state: GameState,
  actorId: string = 'player'
): GameState {
  const status = getHeatOpsStatus(state, actorId);
  if (!status.dossierEligible) return state;

  const cost = status.dossierCost;
  let cleanCash = state.cleanCash;
  let checking = state.bank.checking;
  if (cleanCash >= cost) {
    cleanCash -= cost;
  } else {
    const rem = cost - cleanCash;
    cleanCash = 0;
    checking = Math.max(0, checking - rem);
  }

  const ops = normalizeHeatOpsState(state.heatOps);
  const nextHeat = Math.max(
    status.heatFloor,
    Math.round((state.heat - HEAT_OPS_CONFIG.dossierCool) * 10) / 10
  );
  const dropped = Math.round((state.heat - nextHeat) * 10) / 10;
  const nextSusp = Math.min(100, Math.round((state.suspicion + HEAT_OPS_CONFIG.dossierSuspicionGain) * 10) / 10);

  let next = pushHeatLog(
    {
      ...state,
      cleanCash,
      bank: { ...state.bank, checking },
      heat: nextHeat,
      suspicion: nextSusp,
      heatOps: {
        ...ops,
        dossierCooldownUntil: state.day + HEAT_OPS_CONFIG.dossierCooldownDays,
        dossierBurnCount: status.dossierEscalationLevel + 1,
        lastDossierBurnDay: state.day,
      },
    },
    'success',
    `نجحت عملية طمس الملفات! دفعت $${cost.toLocaleString()} (نضيف/بنك) وانخفضت الحرارة -${dropped}% (+${HEAT_OPS_CONFIG.dossierSuspicionGain}% شك مالي).`,
    `Burned the Federal Dossier! Paid $${cost.toLocaleString()} (Clean/Checking) — Heat dropped -${dropped}% (+${HEAT_OPS_CONFIG.dossierSuspicionGain}% Suspicion).`
  );

  next = reduceWantedPoints(next, WANTED_CONFIG.dossierWantedReduction);
  next = recordLedger(
    next,
    {
      category: 'finance',
      kind: 'heat_burn_dossier',
      cityId: state.cityId,
      cashDelta: -cost,
      titleAr: `طمس الملفات الفيدرالية (-${dropped}% Heat / -${WANTED_CONFIG.dossierWantedReduction} WP)`,
      titleEn: `Burned Federal Dossier (-${dropped}% Heat / -${WANTED_CONFIG.dossierWantedReduction} WP)`,
      detailAr: `دُفع من الكاش النظيف/الجاري • +${HEAT_OPS_CONFIG.dossierSuspicionGain}% شك مالي`,
      detailEn: `Paid from Clean/Checking • +${HEAT_OPS_CONFIG.dossierSuspicionGain}% Audit Suspicion`,
      severity: 'warn',
    },
    { totalFinesAndBribes: cost }
  );

  return next;
}

/**
 * 3. Preemptive Scapegoat (Rank 2+/3+ Operatives + Pocket Cargo)
 */
export function executePreemptiveScapegoat(
  state: GameState,
  actorId: string = 'player'
): GameState {
  const status = getHeatOpsStatus(state, actorId);
  if (!status.scapegoatEligible) return state;

  const norm = normalizeGangState(state.gang);
  const nextCombat = { ...norm.combatUnits };
  const nextRunners = { ...norm.runnerUnits };

  let fightersSacrificed = 0;
  const takeUnits = (
    needed: number,
    runnerOrder: RunnerRankId[],
    combatOrder: CombatRankId[]
  ) => {
    let rem = needed;
    for (const rId of runnerOrder) {
      if (rem <= 0) break;
      const avail = nextRunners[rId] || 0;
      if (avail > 0) {
        const take = Math.min(rem, avail);
        nextRunners[rId] -= take;
        rem -= take;
      }
    }
    for (const cId of combatOrder) {
      if (rem <= 0) break;
      const avail = nextCombat[cId] || 0;
      if (avail > 0) {
        const take = Math.min(rem, avail);
        nextCombat[cId] -= take;
        fightersSacrificed += take;
        rem -= take;
      }
    }
  };

  if (status.scapegoatUseSenior) {
    takeUnits(1, ['lieutenants', 'capos'], ['militia', 'specops']);
  } else {
    takeUnits(
      2,
      ['couriers', 'lieutenants', 'capos'],
      ['sicarios', 'militia', 'specops']
    );
  }

  // Sacrifice pocket cargo evidence
  const nextInv = { ...state.inventory };
  const fullSacrifice =
    status.scapegoatPocketVal < HEAT_OPS_CONFIG.scapegoatFullSacrificeCutoff;
  let sacrificedUnits = 0;

  for (const [cid, inv] of Object.entries(state.inventory)) {
    if (!inv || inv.qty <= 0) continue;
    const take = fullSacrifice
      ? inv.qty
      : Math.max(1, Math.ceil(inv.qty * HEAT_OPS_CONFIG.scapegoatCargoShare));
    sacrificedUnits += take;
    const rem = inv.qty - take;
    if (rem <= 0) delete nextInv[cid];
    else nextInv[cid] = { ...inv, qty: rem };
  }

  const nextGang = normalizeGangState({
    ...norm,
    combatUnits: nextCombat,
    runnerUnits: nextRunners,
    loyalty: Math.max(5, norm.loyalty - HEAT_OPS_CONFIG.scapegoatLoyaltyHit),
  });

  // ENG-22: If sacrificing Runners reduced cargo capacity below remaining inventory, trim minimal excess into evidence
  const newCargoCap = getCargoCapacity({ ...state, gang: nextGang });
  let excessWeight = Math.round((getCargoUsed(nextInv) - newCargoCap) * 100) / 100;
  if (excessWeight > 0) {
    const remainingIds = Object.keys(nextInv).sort((a, b) => {
      const wa = COMMODITY_MAP[a]?.weight ?? 1;
      const wb = COMMODITY_MAP[b]?.weight ?? 1;
      return wb - wa;
    });
    for (const cid of remainingIds) {
      if (excessWeight <= 0) break;
      const inv = nextInv[cid];
      const w = COMMODITY_MAP[cid]?.weight ?? 1;
      if (!inv || inv.qty <= 0 || w <= 0) continue;
      const needUnits = Math.min(inv.qty, Math.ceil(excessWeight / w));
      if (needUnits <= 0) continue;
      sacrificedUnits += needUnits;
      excessWeight = Math.round((excessWeight - needUnits * w) * 100) / 100;
      const rem = inv.qty - needUnits;
      if (rem <= 0) delete nextInv[cid];
      else nextInv[cid] = { ...inv, qty: rem };
    }
  }

  // Clamp facility garrisons so sacrificed fighters can never cause GARRISON_OVERFLOW
  let garrisonPool = nextGang.enforcers;
  const clampedAssets = (state.assets || []).map((a) => {
    const keep = Math.min(Math.max(0, a.garrison || 0), garrisonPool);
    garrisonPool = Math.max(0, garrisonPool - keep);
    return keep === a.garrison ? a : { ...a, garrison: keep };
  });

  const ops = normalizeHeatOpsState(state.heatOps);
  const nextHeat = Math.max(
    status.heatFloor,
    Math.round((state.heat - HEAT_OPS_CONFIG.scapegoatCool) * 10) / 10
  );
  const dropped = Math.round((state.heat - nextHeat) * 10) / 10;

  let next: GameState = {
    ...state,
    heat: nextHeat,
    inventory: nextInv,
    gang: nextGang,
    assets: clampedAssets,
    heatOps: {
      ...ops,
      scapegoatCooldownUntil: state.day + HEAT_OPS_CONFIG.scapegoatCooldownDays,
    },
  };

  next = pushHeatLog(
    next,
    'warn',
    `كبش فداء استباقي! سلّمت كوادر و${sacrificedUnits} وحدة بضاعة — هبطت الحرارة -${dropped}% (-${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} ولاء، -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP).`,
    `Preemptive Scapegoat executed! Handed over crew & ${sacrificedUnits} cargo unit(s) — Heat plunged -${dropped}% (-${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} Loyalty, -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP).`
  );

  next = reduceWantedPoints(next, WANTED_CONFIG.scapegoatWantedReduction);
  next = shiftUnderworldRep(
    next,
    -145,
    'تسليم رجالك ككبش فداء (سمعة قاسية)',
    'Sacrificed own crew as Preemptive Scapegoat'
  );
  next = penalizeReputation(next, {
    flatPenalty: HEAT_OPS_CONFIG.scapegoatRpPenalty,
    reasonAr: 'تسليم رجالك وبضاعتك ككبش فداء استباقي',
    reasonEn: 'Sacrificed crew & cargo as Preemptive Scapegoat',
    actorId,
  });

  next = recordLedger(
    next,
    {
      category: 'gang',
      kind: 'heat_scapegoat',
      cityId: state.cityId,
      qty: sacrificedUnits,
      titleAr: `كبش فداء استباقي (-${dropped}% Heat)`,
      titleEn: `Preemptive Scapegoat (-${dropped}% Heat)`,
      detailAr: `${status.scapegoatSummaryAr} • ${sacrificedUnits} وحدة بضاعة`,
      detailEn: `${status.scapegoatSummaryEn} • ${sacrificedUnits} cargo unit(s)`,
      severity: 'danger',
    },
    {
      ...(fightersSacrificed > 0 ? { totalFightersLost: fightersSacrificed } : {}),
      totalCargoDumpedUnits: sacrificedUnits,
    }
  );

  return next;
}
