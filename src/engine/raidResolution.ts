import { CITY_MAP } from '../data/cities';
import { REPUTATION_CONSTANTS } from '../data/reputation';
import { normalizeGangState } from '../data/upgrades';
import {
  COMBAT_CONSTANTS,
  applyFirefightAttrition,
  applyRelocationAndTime,
  clampGarrisonAllocations,
  clearLayingLowState,
  evaluateFallGuy,
  initiateLegalCase,
  spendCashOrChecking,
  trimExcessInventoryToCapacity,
} from './combatCore';
import { getPlayerHeatFloor } from './heatOps';
import { recordLedger } from './ledger';
import { getCargoCapacity } from './market';
import { clamp, formatUsd, getDifficultyConfig, roundTo, safeNonNeg } from './mathGuards';
import { nextRand } from './prng';
import { awardReputation, penalizeReputation } from './reputation';
import { CombatRankId, GameState, RaidEncounter, RunnerRankId } from './types';
import { shiftUnderworldRep } from './underworld';
import {
  addWantedPoints,
  applyPostFirefightAftermath,
  reduceWantedPoints,
} from './wanted';

export interface RaidResolutionResult {
  nextState: GameState;
  logType: 'success' | 'warn' | 'danger';
  ar: string;
  en: string;
  deferredDays?: number;
}

function resolveRaidEscape(
  state: GameState,
  raid: RaidEncounter,
  roll: number,
  rng: number,
  actorId: string,
  deferTimeAdvance: boolean
): RaidResolutionResult {
  if (roll > raid.escapeChance) {
    return initiateLegalCase(state, rng, raid.agency, raid.reasonAr, raid.reasonEn);
  }

  const esc = COMBAT_CONSTANTS.escape;
  const normGang = normalizeGangState(state.gang);
  const cashLossRate =
    normGang.hasDriver && normGang.hasEscapeVehicle
      ? esc.cashLossFullKit
      : normGang.hasDriver || normGang.hasEscapeVehicle
      ? esc.cashLossPartialKit
      : esc.cashLossNoKit;
  const safeDirty = safeNonNeg(state.dirtyCash);
  const safeHeat = safeNonNeg(state.heat);
  const dirtyLost = Math.round(safeDirty * cashLossRate);
  const curCity = CITY_MAP[state.cityId];
  const isIntl = Boolean(curCity?.isInternational);

  const destCity = !isIntl || normGang.hasFakePassport ? 'bronx' : state.cityId;
  const escapeDays = isIntl && normGang.hasFakePassport ? 1 : 0;
  const relocated = applyRelocationAndTime(
    state,
    rng,
    destCity,
    deferTimeAdvance ? 0 : escapeDays,
    false,
    actorId
  );
  const heatFloor = getPlayerHeatFloor(state, actorId);
  const nextHeat = Math.max(heatFloor, roundTo(safeHeat - esc.heatRelief, 1));
  const heatDelta = roundTo(nextHeat - safeHeat, 1);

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
      dirtyCash: Math.max(0, safeDirty - dirtyLost),
      inventory: {},
      heat: nextHeat,
      heatOps: clearLayingLowState(state),
      activeRaid: null,
    },
    raid.agency === 'fbi' ? esc.wpGainFbi : esc.wpGainPolice,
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
      detailAr: `خسرت بضاعة جيبك و$${formatUsd(dirtyLost)} (${Math.round(cashLossRate * 100)}% كاش قذر)${moveNoteAr}`,
      detailEn: `Lost pocket cargo & $${formatUsd(dirtyLost)} (${Math.round(cashLossRate * 100)}% dirty cash)${moveNoteEn}`,
      severity: 'warn',
      heatDelta,
      factors: [
        { code: 'escape_odds', val: Math.round(raid.escapeChance), unit: '%', tone: 'info' },
        ...(dirtyLost > 0 ? [{ code: 'dirty_cash_lost', val: -dirtyLost, unit: '$' as const, tone: 'neg' as const }] : []),
        { code: 'heat_change', val: heatDelta, unit: '%', tone: 'pos' },
      ],
    },
    { totalFinesAndBribes: dirtyLost }
  );

  return {
    nextState: escapedState,
    logType: 'warn',
    ar: `نجحت في الهروب التكتيكي! خسرت بضاعة جيبك و$${formatUsd(dirtyLost)} (${Math.round(cashLossRate * 100)}% كاش قذر)${moveNoteAr}، والبنك والأوفشور سليمان.`,
    en: `Tactical escape succeeded! Lost pocket cargo & $${formatUsd(dirtyLost)} (${Math.round(cashLossRate * 100)}% dirty cash)${moveNoteEn}; Bank & Offshore are safe.`,
    deferredDays: deferTimeAdvance ? escapeDays : 0,
  };
}

function resolveRaidFirefight(
  state: GameState,
  raid: RaidEncounter,
  roll: number,
  rng: number,
  actorId: string
): RaidResolutionResult {
  if (raid.firefightChance <= 0) {
    return initiateLegalCase(
      state,
      rng,
      raid.agency,
      'لا يوجد مقاتلون لخوض اشتباك مسلح — تم القبض عليك فورًا!',
      'No fighters available for an armed firefight — arrested immediately!'
    );
  }

  const rd = COMBAT_CONSTANTS.raid;
  const won = roll <= raid.firefightChance;
  const attr = applyFirefightAttrition(state, raid, won, rng);
  const clampedAssets = clampGarrisonAllocations(state.assets, attr.nextGang.enforcers, attr.nextGang.combatUnits);

  if (won) {
    const safeHeat = safeNonNeg(state.heat);
    const nextWinHeat =
      raid.agency === 'fbi'
        ? clamp(Math.max(rd.fbiWinHeatFloor, roundTo(safeHeat + rd.fbiWinHeatAdd, 1)), 0, 100)
        : clamp(Math.max(safeHeat, Math.min(rd.policeWinHeatCap, roundTo(safeHeat + rd.policeWinHeatAdd, 1))), 0, 100);
    const immunityDays = raid.agency === 'fbi' ? rd.fbiWinImmunityDays : rd.policeWinImmunityDays;

    let winState: GameState = {
      ...state,
      prngState: attr.nextPrng,
      heat: nextWinHeat,
      raidImmunityUntilDay: Math.max(safeNonNeg(state.raidImmunityUntilDay), state.day + immunityDays),
      heatOps: clearLayingLowState(state),
      gang: attr.nextGang,
      assets: clampedAssets,
      activeRaid: null,
    };
    winState = applyPostFirefightAftermath(winState, raid.agency);
    const winDiff = getDifficultyConfig(state.difficulty);
    winState = addWantedPoints(
      winState,
      Math.round((raid.agency === 'fbi' ? rd.fbiWinWpBase : rd.policeWinWpBase) * winDiff.wantedGainMult),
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
      raid.agency === 'fbi' ? rd.fbiWinUnderworldDelta : rd.policeWinUnderworldDelta,
      raid.agency === 'fbi' ? 'اشتباك دموي ضد الـ FBI' : 'اشتباك مسلح ضد الشرطة',
      raid.agency === 'fbi' ? 'Bloody firefight victory vs FBI' : 'Armed firefight victory vs Police'
    );
    winState = awardReputation(
      winState,
      raid.agency === 'fbi' ? rd.fbiWinRpReward : rd.policeWinRpReward,
      raid.agency === 'fbi' ? 'انتصار في اشتباك مسلح مع الـ FBI!' : 'انتصار في اشتباك مع الشرطة',
      raid.agency === 'fbi' ? 'Won armed firefight against FBI!' : 'Won armed firefight vs Police',
      { actorId, milestoneKey: `ff_win_${raid.agency}_w${Math.floor(state.day / rd.firefightRpWindowDays)}` }
    );
    winState = awardReputation(
      winState,
      rd.firstFirefightMilestoneRp,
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
        heatDelta: roundTo(nextWinHeat - safeHeat, 1),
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
    { ...state, gang: attr.nextGang, assets: clampedAssets },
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
  return initiateLegalCase(
    battleState,
    attr.nextPrng,
    raid.agency,
    `${raid.reasonAr} (خسرت الاشتباك: ${attr.casualties} قتلى و${attr.weaponsLost} أسلحة مفقودة)`,
    `${raid.reasonEn} (Lost firefight: ${attr.casualties} KIA & ${attr.weaponsLost} weapons lost)`
  );
}

function resolveRaidFallGuy(
  state: GameState,
  raid: RaidEncounter,
  rng: number,
  actorId: string
): RaidResolutionResult {
  const fg = COMBAT_CONSTANTS.fallGuy;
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
    loyalty: Math.max(COMBAT_CONSTANTS.minLoyaltyFloor, norm.loyalty - evalFg.loyaltyHit),
  });

  const bankNoteAr =
    paid.usedFromChecking > 0 ? ` (سُحب $${formatUsd(paid.usedFromChecking)} من البنك الجاري)` : '';
  const bankNoteEn =
    paid.usedFromChecking > 0 ? ` ($${formatUsd(paid.usedFromChecking)} drawn from Checking)` : '';

  const newCapFg = getCargoCapacity({ ...state, gang: syncedGang });
  const nextInvFg = trimExcessInventoryToCapacity(state.inventory, newCapFg);
  const heatFloorFg = getPlayerHeatFloor(state, actorId);

  const fgState = penalizeReputation(
    {
      ...state,
      prngState: rng,
      dirtyCash: paid.dirtyCash,
      cleanCash: paid.cleanCash,
      inventory: nextInvFg,
      bank: { ...state.bank, checking: paid.checking },
      heat: Math.max(heatFloorFg, Math.max(fg.heatMin, safeNonNeg(state.heat) - fg.heatRelief)),
      heatOps: clearLayingLowState(state),
      gang: syncedGang,
      assets: clampGarrisonAllocations(state.assets, syncedGang.enforcers, syncedGang.combatUnits),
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
    reduceWantedPoints(fgState, fg.wpReduction),
    fg.underworldPenalty,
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

function resolveRaidBribe(
  state: GameState,
  raid: RaidEncounter,
  roll: number,
  rng: number,
  actorId: string
): RaidResolutionResult {
  const rd = COMBAT_CONSTANTS.raid;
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
    paid.usedFromChecking > 0 ? ` (سُحب $${formatUsd(paid.usedFromChecking)} من البنك الجاري)` : '';
  const bankNoteEn =
    paid.usedFromChecking > 0 ? ` ($${formatUsd(paid.usedFromChecking)} from Checking)` : '';

  if (roll <= raid.bribeChance) {
    const safeHeat = safeNonNeg(state.heat);
    const heatFloorBribe = getPlayerHeatFloor(state, actorId);
    // BL-13: An accepted raid bribe cools Heat down to at least bribeHeatMin (10%),
    // but MUST NEVER increase Heat that was already below 10%!
    const cooledTarget =
      safeHeat <= rd.bribeHeatMin
        ? safeHeat
        : Math.max(rd.bribeHeatMin, safeHeat - rd.bribeHeatRelief);
    const nextBribeHeat = roundTo(Math.min(safeHeat, Math.max(heatFloorBribe, cooledTarget)), 1);
    const actualBribeHeatDelta = roundTo(nextBribeHeat - safeHeat, 1);
    const detailAr =
      actualBribeHeatDelta < 0
        ? `تم إغلاق الملف مؤقتًا وتبريد ${actualBribeHeatDelta}% Heat`
        : `تم إغلاق الملف مؤقتًا (بقيت الحرارة ${nextBribeHeat}% دون زيادة)`;
    const detailEn =
      actualBribeHeatDelta < 0
        ? `File closed & ${actualBribeHeatDelta}% Heat relief`
        : `File closed (Heat unchanged at ${nextBribeHeat}%)`;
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
        detailAr,
        detailEn,
        severity: 'warn',
        heatDelta: actualBribeHeatDelta !== 0 ? actualBribeHeatDelta : undefined,
        factors: [
          { code: 'bribe_odds', val: Math.round(raid.bribeChance), unit: '%', tone: 'info' },
          { code: 'bribe_paid', val: -raid.bribeCost, unit: '$', tone: 'neg' },
          ...(actualBribeHeatDelta !== 0
            ? [{ code: 'heat_change', val: actualBribeHeatDelta, unit: '%' as const, tone: 'pos' as const }]
            : []),
        ],
      },
      { totalFinesAndBribes: raid.bribeCost }
    );
    return {
      nextState: bribedState,
      logType: 'success',
      ar: `تم قبول الرشوة ($${formatUsd(raid.bribeCost)})${bankNoteAr} وإغلاق ملف المداهمة مؤقتًا.`,
      en: `Bribe ($${formatUsd(raid.bribeCost)})${bankNoteEn} accepted! Raid file closed.`,
    };
  }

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
      detailAr: `صودرت الرشوة ($${formatUsd(raid.bribeCost)}) وتم القبض عليك`,
      detailEn: `Bribe ($${formatUsd(raid.bribeCost)}) confiscated — arrested`,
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

export function resolveRaidChoice(
  state: GameState,
  choice: 'escape' | 'firefight' | 'fallguy' | 'bribe',
  actorId: string = 'player',
  deferTimeAdvance: boolean = false
): RaidResolutionResult {
  const raid = state.activeRaid;
  if (!raid) {
    return { nextState: state, logType: 'warn', ar: '', en: '' };
  }

  const r = nextRand(state.prngState);
  const rng = r.nextState;
  const roll = r.value * 100;

  if (choice === 'escape') {
    return resolveRaidEscape(state, raid, roll, rng, actorId, deferTimeAdvance);
  }
  if (choice === 'firefight') {
    return resolveRaidFirefight(state, raid, roll, rng, actorId);
  }
  if (choice === 'fallguy') {
    return resolveRaidFallGuy(state, raid, rng, actorId);
  }
  return resolveRaidBribe(state, raid, roll, rng, actorId);
}
