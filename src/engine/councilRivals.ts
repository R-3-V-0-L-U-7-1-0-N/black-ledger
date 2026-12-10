import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { getParamilitaryCouncilInfluence } from '../data/upgrades';
import { deductWalletFunds } from './assetEconomics';
import {
  COUNCIL_V2_CONFIG,
  evaluateCouncilCoup,
  getActiveCouncilDecrees,
  getCouncilLegitimacy,
} from './councilDecrees';
import { DIFFICULTY_MARKET_MAKER_MULT, adjustCityThirst } from './economy';
import { recordLedger } from './ledger';
import { applyTradeSaturation, getNetWorth } from './market';
import {
  formatUsd,
  isActionCrisisLocked,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import { nextRand } from './prng';
import {
  awardReputation,
  getEffectiveLobbyCost,
  getReputationEffects,
} from './reputation';
import {
  ActiveCouncilDecree,
  AutoVoteMode,
  CouncilRival,
  CouncilState,
  DifficultyLevel,
  ElectionCandidate,
  GameState,
  PagerMessage,
} from './types';
import { getPlayerUnderworldAlignment } from './underworld';

export const ELECTION_CYCLE_DAYS = 30;
export const ELECTION_WINDOW_SECONDS = 10;

export const COUNCIL_CONSTANTS = {
  maxRivalNetWorth: 250_000_000,
  minIntactRivalNwFloor: 12_000,
  pagerLogCap: 80,
  disruptedThirstAdd: 8,
  disruptedUpkeepRate: 0.012,
  disruptedUpkeepMin: 450,
  zeroAssetsBurnRate: 0.035,
  zeroAssetsBurnMin: 1_500,
  passiveRollCutoff: 0.44,
  passiveWealthRate: 0.0075,
  passiveWealthFlat: 320,
  passiveOverheadRate: 0.0008,
  passiveOverheadFlat: 100,
  passiveBustMinNw: 250_000,
  passiveBustChance: 0.04,
  passiveBustBaseRate: 0.018,
  passiveBustSpanRate: 0.025,
  passiveMultCap: 1.4,
  minUnlockNetWorthFloor: 30_000,
  specialtyPickRollMax: 0.3,
  dumpRollMin: 0.48,
  whaleBaseQty: 40,
  stdBaseQty: 18,
  qtySpan: 25,
  dumpThirstDrop: -10,
  buyThirstAdd: 9,
  whaleGrowthRate: 0.022,
  sharkGrowthRate: 0.019,
  stdGrowthRate: 0.016,
  growthFlatBonus: 650,
  tradeLossNaturalCutoff: 0.07,
  tradeLossSatCutoff: 0.35,
  tradeLossCrackdownChance: 0.45,
  tradeLossBaseRate: 0.014,
  tradeLossSpanRate: 0.022,
  tradeLossFlat: 300,
  majorSetbackLogThreshold: 15_000,
  taperTier1Nw: 1_000_000,
  taperTier2Nw: 10_000_000,
  taperTier3Nw: 50_000_000,
  localLogRollMax: 0.25,
  snitchTipRollMax: 0.08,
  snitchTargetMinNetWorth: 100_000,
  snitchHeatGain: 6,
  marketTaxTributeRate: 0.008,
  marketTaxTributeCap: 25_000,
  aiDecreeMinDay: 20,
  aiDecreeHostileRelMax: -40,
  aiDecreeTriggerChance: 0.08,
  aiDecreeCooldownDays: 8,
  aiDecreeThirstSpike: 18,
  coupResetLegitimacy: 45,
  botSelfVoteWeightMult: 1.35,
  botHostileRelCutoff: -35,
  botHostileHumanWeightMult: 0.15,
  botFriendlyRelCutoff: 15,
  botFriendlyHumanWeightMult: 1.65,
  botNeutralHumanWeightMult: 1.1,
  minCandidateScore: 5,
  minHumanMpScore: 6,
  voteFriendlyAutoSupportRel: 45,
  votedForRivalRelBoost: 25,
  electionWinRp: 120,
  firstGodfatherMilestoneRp: 100,
  lobbyRelBoost: 30,
  decreeBaseCooldownDays: 3,
  marketTaxDurationDays: 5,
  marketTaxRelPenalty: 15,
  marketTaxLegitPenalty: 10,
  marketTaxRpReward: 20,
  bribePrecinctCost: 8_000,
  bribePrecinctHeatDrop: 25,
  martialLawRelPenalty: 25,
  martialLawCooldownDays: 7,
  martialLawDelayDays: 5,
  martialLawHeatGain: 20,
  martialLawLegitPenalty: 22,
  martialLawInfamyShift: -75,
  fbiTipoffCost: 10_000,
  fbiTipoffThirstSpike: 30,
  fbiTipoffWealthRetention: 0.82,
  fbiTipoffMinNetWorth: 5_000,
  fbiTipoffMinCash: 2_000,
  fbiTipoffDisruptDays: 5,
  fbiTipoffLegitPenalty: 15,
  fbiTipoffRpReward: 25,
  fbiTipoffInfamyShift: -110,
  embargoThirstSpike: 20,
  embargoHostileRelDrop: 15,
  priceFloorRelBoost: 6,
  precursorQuotaRelDrop: 8,
  corridorRelBoost: 8,
  paxMafiosaRelBoost: 10,
  paxMafiosaHonorShift: 55,
  sanctionDisruptDays: 5,
  sanctionPriorCbLegitDelta: -5,
  sanctionGrievanceCap: 40,
} as const;

const VALID_AUTO_VOTE_MODES = new Set<string>(['manual', 'self', 'random']);

/** Cycle-free pager log helper identical in shape to `turnProcessor.appendLog`. */
export function appendCouncilLog(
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
      { id: `log-${state.day}-${nextSeq}`, day: state.day, type, textAr, textEn },
      ...state.pagerLog,
    ].slice(0, COUNCIL_CONSTANTS.pagerLogCap),
  };
}

/** Cycle-free, NaN-safe wallet spend replacing `turnProcessor.spendCash` inside council modules. */
export function spendCouncilCash(
  state: GameState,
  cost: number,
  allowChecking: boolean = false
): GameState | null {
  if (!Number.isFinite(cost) || cost < 0) return null;
  const cleanCost = Math.round(cost);
  const paid = deductWalletFunds(
    {
      dirtyCash: state.dirtyCash,
      cleanCash: state.cleanCash,
      checking: state.bank?.checking ?? 0,
    },
    cleanCost,
    allowChecking
  );
  if (!paid) return null;
  return {
    ...state,
    dirtyCash: paid.dirtyCash,
    cleanCash: paid.cleanCash,
    bank: { ...state.bank, checking: paid.checking },
  };
}

/**
 * Smooth diminishing-returns taper for Market Maker Dons so they remain strong cartels
 * early/mid-game while plateauing realistically ($20M–$150M, hard cap $250M) instead of $100B runaway.
 */
export function getRivalGrowthTaper(netWorth: number): number {
  const nw = safeNonNeg(netWorth);
  const c = COUNCIL_CONSTANTS;
  if (nw <= c.taperTier1Nw) return 1.0;
  if (nw <= c.taperTier2Nw) {
    return 1.0 - ((nw - c.taperTier1Nw) / (c.taperTier2Nw - c.taperTier1Nw)) * 0.58;
  }
  if (nw <= c.taperTier3Nw) {
    return 0.42 - ((nw - c.taperTier2Nw) / (c.taperTier3Nw - c.taperTier2Nw)) * 0.3;
  }
  return 0.05;
}

export function createInitialRivals(
  difficulty: DifficultyLevel = 'medium'
): CouncilRival[] {
  const mm = DIFFICULTY_MARKET_MAKER_MULT[difficulty] ?? 1.0;

  return [
    {
      id: 'marco',
      nameAr: 'فيتو كاستيلّانو (قيصر الأرصفة)',
      nameEn: 'Vito Castellano ("The Dockmaster")',
      roleAr: 'بارون الحاويات المهيمن على أرصفة الميناء المحلي',
      roleEn: 'Ironfisted container baron commanding Local Docks',
      archetype: 'whale',
      cityId: 'local_docks',
      homeCityId: 'local_docks',
      specialtyCommodities: ['captagon', 'cocaine', 'ecstasy'],
      marketPower: mm,
      disruptedDaysLeft: 0,
      netWorth: Math.round(18000 * mm),
      influence: 25,
      relation: 0,
      bribedForElection: false,
      lastActionAr: 'يطرح شحنات جملة في الميناء المحلي.',
      lastActionEn: 'Supplying wholesale lots at Local Docks.',
    },
    {
      id: 'viktor',
      nameAr: 'نقولا ديميتروف (شبح صوفيا)',
      nameEn: 'Nikolai Dimitrov ("Ghost of Sofia")',
      roleAr: 'صراف الظل وسيد خطوط قنب الشفشاون السرية',
      roleEn: 'Shadow financier running silent Chefchaouen hashish corridors',
      archetype: 'ghost',
      cityId: 'bronx',
      homeCityId: 'chefchaouen',
      specialtyCommodities: ['hashish', 'weed', 'shrooms'],
      marketPower: mm,
      disruptedDaysLeft: 0,
      netWorth: Math.round(15000 * mm),
      influence: 20,
      relation: 5,
      bribedForElection: false,
      lastActionAr: 'يدير خط إمداد الحشيش للبرونكس.',
      lastActionEn: 'Managing hashish supply into The Bronx.',
    },
    {
      id: 'elena',
      nameAr: 'فاليريا فورونوفا (الأرملة البيضاء)',
      nameEn: 'Valeria Voronova ("The White Widow")',
      roleAr: 'سيدة معامل البراتفا في براغ للمنشطات والمهلوسات الفائقة',
      roleEn: 'Bratva master chemist ruling Prague apex synths & hallucinogens',
      archetype: 'chemist',
      cityId: 'manhattan',
      homeCityId: 'prague',
      specialtyCommodities: ['meth', 'lsd', 'dmt', 'oxycodone'],
      marketPower: mm,
      disruptedDaysLeft: 0,
      netWorth: Math.round(22000 * mm),
      influence: 22,
      relation: -5,
      bribedForElection: false,
      lastActionAr: 'تطرح دفعات نقية في مانهاتن.',
      lastActionEn: 'Supplying high-purity lots in Manhattan.',
    },
    {
      id: 'salem',
      nameAr: 'أوكتافيو ميندوزا (إل باترون)',
      nameEn: 'Octavio Mendoza ("El Patrón")',
      roleAr: 'بارون كارتيل ميديلين وسيد خطوط الكوكايين إلى ميامي',
      roleEn: 'Medellin cartel lord commanding rapid Miami cocaine corridors',
      archetype: 'smuggler',
      cityId: 'miami',
      homeCityId: 'medellin',
      specialtyCommodities: ['cocaine', 'codeine', 'crack'],
      marketPower: mm,
      disruptedDaysLeft: 0,
      netWorth: Math.round(14000 * mm),
      influence: 15,
      relation: 10,
      bribedForElection: false,
      lastActionAr: 'يشحن قافلة من ميديلين إلى ميامي.',
      lastActionEn: 'Running convoys from Medellin to Miami.',
    },
    {
      id: 'carlo',
      nameAr: 'الدون سالفاتوري موريلّي (العجوز)',
      nameEn: 'Don Salvatore Morelli ("Il Vecchio")',
      roleAr: 'بطريرك اللجنة الصقلية في مانهاتن وشبكة الأدوية الفاخرة',
      roleEn: 'Patriarch of Manhattan’s Old Sicilian Commission & luxury pharma',
      archetype: 'enforcer',
      cityId: 'manhattan',
      homeCityId: 'manhattan',
      specialtyCommodities: ['oxycodone', 'xanax', 'cocaine'],
      marketPower: mm,
      disruptedDaysLeft: 0,
      netWorth: Math.round(25000 * mm),
      influence: 35,
      relation: -10,
      bribedForElection: false,
      lastActionAr: 'يحشد الأصوات ويدير سوق الأدوية.',
      lastActionEn: 'Rallying council votes and pharma hubs.',
    },
    {
      id: 'raven',
      nameAr: 'إيميليو فاسكيز (القبر المفتوح)',
      nameEn: 'Emilio Vasquez ("El Soplón")',
      roleAr: 'سمسار استخبارات غادر يبيع المتصدرين للادعاء الفيدرالي',
      roleEn: 'Treacherous Bronx intel broker selling leaders to federal agents',
      archetype: 'snitch',
      cityId: 'bronx',
      homeCityId: 'bronx',
      specialtyCommodities: ['spice', 'speed', 'pcp'],
      marketPower: mm,
      disruptedDaysLeft: 0,
      netWorth: Math.round(11000 * mm),
      influence: 18,
      relation: -15,
      bribedForElection: false,
      lastActionAr: 'يجمع معلومات عن المنافسين.',
      lastActionEn: 'Gathering intel on rivals.',
    },
    {
      id: 'yuki',
      nameAr: 'كوميكو كوروغاوا (الأفعى القرمزية)',
      nameEn: 'Kumiko Kurogawa ("Crimson Viper")',
      roleAr: 'ممولة ثالوث هونج كونج وسيدة الأفيونيات الثقيلة في آسيا',
      roleEn: 'Hong Kong Triad financier ruling Asian heavy opiates & credit',
      archetype: 'shark',
      cityId: 'local_docks',
      homeCityId: 'hongkong',
      specialtyCommodities: ['heroin', 'morphine', 'ketamine', 'fentanyl'],
      marketPower: mm,
      disruptedDaysLeft: 0,
      netWorth: Math.round(20000 * mm),
      influence: 28,
      relation: 0,
      bribedForElection: false,
      lastActionAr: 'تموّل شحنات آسيا وتستغل الأزمات.',
      lastActionEn: 'Financing Asian supply & liquidity spikes.',
    },
  ];
}

export function createInitialCouncil(): CouncilState {
  return {
    godfatherId: 'carlo',
    godfatherNameAr: 'الدون سالفاتوري موريلّي (العجوز)',
    godfatherNameEn: 'Don Salvatore Morelli ("Il Vecchio")',
    nextElectionDay: ELECTION_CYCLE_DAYS,
    electionInterval: ELECTION_CYCLE_DAYS,
    electionPending: false,
    decreeCooldownUntil: 1,
    marketTaxActiveUntil: 0,
    autoVoteMode: 'manual',
    electionDeadlineTs: null,
    legitimacy: COUNCIL_V2_CONFIG.initialLegitimacy,
    activeDecrees: [],
    lastElectionSummaryAr: `الدون سالفاتوري موريلّي يترأس المجلس حاليًا. الانتخابات شهرية (كل ${ELECTION_CYCLE_DAYS} يوم).`,
    lastElectionSummaryEn: `Don Salvatore Morelli currently chairs the Commission. Elections are monthly (every ${ELECTION_CYCLE_DAYS} days).`,
  };
}

export function setAutoVoteMode(state: GameState, mode: AutoVoteMode): GameState {
  if (state.gameOver || !VALID_AUTO_VOTE_MODES.has(mode)) return state;
  return {
    ...state,
    council: { ...state.council, autoVoteMode: mode },
  };
}

export function pickAutoVoteTarget(
  candidateIds: string[],
  myActorId: string,
  mode: AutoVoteMode,
  prngState?: number
): string {
  if (mode === 'random' && candidateIds.length > 0) {
    let seed = typeof prngState === 'number' && Number.isFinite(prngState) ? prngState : 0x9e3779b9;
    for (let i = 0; i < myActorId.length; i++) {
      seed = (Math.imul(seed, 31) + myActorId.charCodeAt(i)) | 0;
    }
    const r = nextRand(seed);
    return candidateIds[Math.floor(r.value * candidateIds.length)];
  }
  return myActorId;
}

type CouncilLog = { type: 'rival' | 'info' | 'warn' | 'success' | 'danger'; ar: string; en: string };

/** Pure per-rival turn step preserving exact r1 -> r2 -> r3 PRNG draw order. */
function tickSingleRival(params: {
  rival: CouncilRival;
  state: GameState;
  actorId: string;
  mm: number;
  saturation: GameState['saturation'];
  thirst: Record<string, Record<string, number>>;
  rngStart: number;
}): {
  nextRival: CouncilRival;
  saturation: GameState['saturation'];
  thirst: Record<string, Record<string, number>>;
  heatDelta: number;
  nextPrng: number;
  logs: CouncilLog[];
} {
  const c = COUNCIL_CONSTANTS;
  const { rival, state, actorId, mm } = params;
  let rng = params.rngStart;
  let nextSaturation = params.saturation;
  let nextThirst = params.thirst;
  let heatDelta = 0;
  const logs: CouncilLog[] = [];

  const r1 = nextRand(rng);
  rng = r1.nextState;
  const r2 = nextRand(rng);
  rng = r2.nextState;
  const r3 = nextRand(rng);
  rng = r3.nextState;

  const rivalNw = safeNonNeg(rival.netWorth);
  const donActor = state.syndicateWorld?.dons?.[rival.id];
  const hasZeroActiveAssets = Boolean(
    donActor && (donActor.assets || []).filter((a) => safeNonNeg(a.sealedDaysLeft) <= 0).length === 0
  );
  const floorNw = hasZeroActiveAssets ? 0 : Math.min(rivalNw, c.minIntactRivalNwFloor);

  if (safeNonNegInt(rival.disruptedDaysLeft) > 0) {
    const nextDis = safeNonNegInt(rival.disruptedDaysLeft, 1) - 1;
    const burn = Math.round(Math.max(c.disruptedUpkeepMin, rivalNw * c.disruptedUpkeepRate));
    const burnedNw = Math.max(floorNw, rivalNw - burn);
    for (const cid of rival.specialtyCommodities || []) {
      nextThirst = adjustCityThirst(nextThirst, rival.cityId, cid, c.disruptedThirstAdd);
    }
    return {
      nextRival: {
        ...rival,
        netWorth: burnedNw,
        disruptedDaysLeft: nextDis,
        lastActionAr:
          nextDis > 0
            ? `قوافله معطّلة (${nextDis} يوم متبقي) وينزف -$${formatUsd(burn)} مصاريف تشغيل.`
            : 'أعاد تشغيل خطوط إمداده للتو.',
        lastActionEn:
          nextDis > 0
            ? `Supply convoys disrupted (${nextDis}d left) — bleeding -$${formatUsd(burn)} upkeep.`
            : 'Just restored supply convoys.',
      },
      saturation: nextSaturation,
      thirst: nextThirst,
      heatDelta: 0,
      nextPrng: rng,
      logs,
    };
  }

  // Stripped of all active facilities -> genuine operating burn toward bankruptcy (no phantom growth!)
  if (hasZeroActiveAssets) {
    const upkeepBurn = Math.round(Math.max(c.zeroAssetsBurnMin, rivalNw * c.zeroAssetsBurnRate));
    const nextNw = Math.max(0, rivalNw - upkeepBurn);
    return {
      nextRival: {
        ...rival,
        netWorth: nextNw,
        lastActionAr: `بلا منشآت نشطة — ينزف -$${formatUsd(upkeepBurn)} يوميًا نحو الإفلاس.`,
        lastActionEn: `Zero active facilities — bleeding -$${formatUsd(upkeepBurn)}/day toward bankruptcy.`,
      },
      saturation: nextSaturation,
      thirst: nextThirst,
      heatDelta: 0,
      nextPrng: rng,
      logs,
    };
  }

  const taper = getRivalGrowthTaper(rivalNw);

  if (r1.value > c.passiveRollCutoff) {
    // High-NW Market Makers face occasional customs/law enforcement seizures just like the player
    if (rivalNw >= c.passiveBustMinNw && r2.value < c.passiveBustChance) {
      const bustLoss = Math.round(
        rivalNw * (c.passiveBustBaseRate + r3.value * c.passiveBustSpanRate)
      );
      const nextNw = Math.max(floorNw, rivalNw - bustLoss);
      const cityAr = CITY_MAP[rival.cityId]?.nameAr || rival.cityId;
      const cityEn = CITY_MAP[rival.cityId]?.nameEn || rival.cityId;
      const actAr = `تعرّض لمصادرة أمنية (-$${formatUsd(bustLoss)}) في ${cityAr}`;
      const actEn = `Hit by enforcement seizure (-$${formatUsd(bustLoss)}) in ${cityEn}`;
      if (bustLoss >= c.majorSetbackLogThreshold && r3.value < 0.45) {
        logs.push({
          type: 'rival',
          ar: `ضربة أمنية لمنافس: ${rival.nameAr} ${actAr}!`,
          en: `Rival Bust: ${rival.nameEn} ${actEn}!`,
        });
      }
      return {
        nextRival: {
          ...rival,
          netWorth: nextNw,
          lastActionAr: actAr,
          lastActionEn: actEn,
        },
        saturation: nextSaturation,
        thirst: nextThirst,
        heatDelta: 0,
        nextPrng: rng,
        logs,
      };
    }

    const grossPassive =
      (rivalNw * c.passiveWealthRate * taper + c.passiveWealthFlat) * Math.min(c.passiveMultCap, mm);
    const overhead = rivalNw * c.passiveOverheadRate + c.passiveOverheadFlat;
    const netPassive = Math.round(grossPassive - overhead);
    return {
      nextRival: {
        ...rival,
        netWorth: Math.min(c.maxRivalNetWorth, Math.max(floorNw, rivalNw + netPassive)),
      },
      saturation: nextSaturation,
      thirst: nextThirst,
      heatDelta: 0,
      nextPrng: rng,
      logs,
    };
  }

  const unlocked = CITIES.filter(
    (ct) => ct.unlockMinNetWorth <= Math.max(rivalNw, c.minUnlockNetWorthFloor)
  );
  const targetCity = unlocked[Math.floor(r2.value * unlocked.length)] || CITIES[0];
  const specs = rival.specialtyCommodities || [];
  const targetCommodity =
    specs.length > 0 && r1.value < c.specialtyPickRollMax
      ? COMMODITIES.find((cm) => cm.id === specs[Math.floor(r3.value * specs.length)]) ||
        COMMODITIES[Math.floor(r3.value * COMMODITIES.length)]
      : COMMODITIES[Math.floor(r3.value * COMMODITIES.length)];

  const isDumping = r3.value > c.dumpRollMin;
  const preTradeSat = nextSaturation[targetCity.id]?.[targetCommodity.id] ?? 0;
  const baseQty = (rival.archetype === 'whale' ? c.whaleBaseQty : c.stdBaseQty) * mm;
  const qty = Math.round(baseQty + r2.value * c.qtySpan * mm);
  nextSaturation = applyTradeSaturation(nextSaturation, targetCity.id, targetCommodity.id, isDumping ? qty : -qty);
  nextThirst = adjustCityThirst(
    nextThirst,
    targetCity.id,
    targetCommodity.id,
    isDumping ? c.dumpThirstDrop : c.buyThirstAdd
  );

  const hasCityCrackdown = (state.mapEvents || []).some(
    (ev) => ev.cityId === targetCity.id && ev.kind === 'dea_crackdown' && ev.expiresDay >= state.day
  );
  const hitCrackdownBust = hasCityCrackdown && r2.value < c.tradeLossCrackdownChance;
  const hitSaturatedDumpLoss = isDumping && preTradeSat > c.tradeLossSatCutoff;
  const hitBadTrade = hitCrackdownBust || hitSaturatedDumpLoss || r1.value < c.tradeLossNaturalCutoff;

  const cityAr = CITY_MAP[targetCity.id]?.nameAr || targetCity.id;
  const cityEn = CITY_MAP[targetCity.id]?.nameEn || targetCity.id;

  let nextNw: number;
  let lastActionAr: string;
  let lastActionEn: string;

  if (hitBadTrade) {
    const lossMult = hitCrackdownBust ? 1.35 : 1.0;
    const tradeLoss = Math.round(
      (rivalNw * (c.tradeLossBaseRate + r2.value * c.tradeLossSpanRate) + c.tradeLossFlat) *
        Math.max(0.3, taper) *
        lossMult
    );
    nextNw = Math.max(floorNw, rivalNw - tradeLoss);
    lastActionAr = hitCrackdownBust
      ? `تعرّض لمصادرة DEA في ${cityAr} (-$${formatUsd(tradeLoss)}) أثناء تداول ${targetCommodity.nameAr}`
      : `تكبّد خسارة تجارية (-$${formatUsd(tradeLoss)}) على ${targetCommodity.nameAr} في ${cityAr}`;
    lastActionEn = hitCrackdownBust
      ? `Lost -$${formatUsd(tradeLoss)} to a DEA bust trading ${targetCommodity.nameEn} in ${cityEn}`
      : `Took a -$${formatUsd(tradeLoss)} trading loss on ${targetCommodity.nameEn} in ${cityEn}`;

    if (
      (targetCity.id === state.cityId || tradeLoss >= c.majorSetbackLogThreshold) &&
      r1.value < c.localLogRollMax
    ) {
      logs.push({
        type: 'rival',
        ar: `${rival.nameAr} ${lastActionAr}!`,
        en: `${rival.nameEn} ${lastActionEn}!`,
      });
    }
  } else {
    const growthRate =
      rival.archetype === 'whale'
        ? c.whaleGrowthRate
        : rival.archetype === 'shark'
        ? c.sharkGrowthRate
        : c.stdGrowthRate;
    const profit = Math.round(
      (rivalNw * growthRate * taper + c.growthFlatBonus) * (0.75 + r1.value * 0.65)
    );
    nextNw = Math.min(c.maxRivalNetWorth, rivalNw + profit);
    lastActionAr = isDumping
      ? `أغرق سوق ${cityAr} بـ ${targetCommodity.nameAr}`
      : `سحب كمية من ${targetCommodity.nameAr} في ${cityAr}`;
    lastActionEn = isDumping
      ? `Dumped ${targetCommodity.nameEn} in ${cityEn}`
      : `Bought out ${targetCommodity.nameEn} in ${cityEn}`;

    if (targetCity.id === state.cityId && r1.value < c.localLogRollMax) {
      logs.push({
        type: 'rival',
        ar: `${rival.nameAr} ${lastActionAr} في مدينتك!`,
        en: `${rival.nameEn} ${lastActionEn} in your city!`,
      });
    }
  }

  if (
    rival.archetype === 'snitch' &&
    r2.value < c.snitchTipRollMax &&
    getNetWorth(state, actorId) > c.snitchTargetMinNetWorth
  ) {
    heatDelta += c.snitchHeatGain;
    logs.push({
      type: 'warn',
      ar: `إيميليو فاسكيز (القبر المفتوح) سرّب معلومات عنك للشرطة! (+${c.snitchHeatGain}% Heat)`,
      en: `Emilio Vasquez ("El Soplón") tipped off the police on you! (+${c.snitchHeatGain}% Heat)`,
    });
  }

  return {
    nextRival: {
      ...rival,
      cityId: targetCity.id,
      netWorth: nextNw,
      lastActionAr,
      lastActionEn,
    },
    saturation: nextSaturation,
    thirst: nextThirst,
    heatDelta,
    nextPrng: rng,
    logs,
  };
}

/** Phase 5 Bidirectional Politics: hostile AI Godfather may issue a Market Embargo. */
function maybeIssueHostileAiEmbargo(params: {
  state: GameState;
  actorId: string;
  nextRivals: CouncilRival[];
  nextCouncil: CouncilState;
  liveDecrees: ActiveCouncilDecree[];
  thirstIn: Record<string, Record<string, number>>;
  rngStart: number;
}): {
  council: CouncilState;
  thirst: Record<string, Record<string, number>>;
  nextPrng: number;
  log: CouncilLog | null;
} {
  const c = COUNCIL_CONSTANTS;
  const { state, actorId, nextRivals, nextCouncil, liveDecrees, thirstIn } = params;
  if (
    nextCouncil.godfatherId === actorId ||
    state.day < c.aiDecreeMinDay ||
    state.day < nextCouncil.decreeCooldownUntil ||
    liveDecrees.length >= COUNCIL_V2_CONFIG.maxActiveDecrees ||
    nextCouncil.electionPending
  ) {
    return { council: nextCouncil, thirst: thirstIn, nextPrng: params.rngStart, log: null };
  }

  const gfRival = nextRivals.find((r) => r.id === nextCouncil.godfatherId);
  if (!gfRival || gfRival.relation > c.aiDecreeHostileRelMax || safeNonNegInt(gfRival.disruptedDaysLeft) > 0) {
    return { council: nextCouncil, thirst: thirstIn, nextPrng: params.rngStart, log: null };
  }

  const rAiDec = nextRand(params.rngStart);
  if (rAiDec.value >= c.aiDecreeTriggerChance) {
    return { council: nextCouncil, thirst: thirstIn, nextPrng: rAiDec.nextState, log: null };
  }

  const targetCityId = CITY_MAP[state.cityId] ? state.cityId : 'bronx';
  const targetCommId = gfRival.specialtyCommodities?.[0] || 'cocaine';
  const cityObj = CITY_MAP[targetCityId];
  const commObj = COMMODITY_MAP[targetCommId];
  if (!cityObj || !commObj) {
    return { council: nextCouncil, thirst: thirstIn, nextPrng: rAiDec.nextState, log: null };
  }

  const aiDecree: ActiveCouncilDecree = {
    id: `dec-ai-${gfRival.id}-${state.day}`,
    kind: 'market_embargo',
    issuedBy: gfRival.id,
    issuedDay: state.day,
    expiresDay: state.day + COUNCIL_V2_CONFIG.decrees.market_embargo.durationDays,
    cityId: targetCityId,
    commodityId: targetCommId,
    titleAr: `حظر سوق (${commObj.nameAr} في ${cityObj.nameAr})`,
    titleEn: `Market Embargo (${commObj.nameEn} in ${cityObj.nameEn})`,
  };
  return {
    council: {
      ...nextCouncil,
      activeDecrees: [...liveDecrees, aiDecree],
      decreeCooldownUntil: state.day + c.aiDecreeCooldownDays,
    },
    thirst: adjustCityThirst(thirstIn, targetCityId, targetCommId, c.aiDecreeThirstSpike),
    nextPrng: rAiDec.nextState,
    log: {
      type: 'rival',
      ar: `مرسوم معادٍ من العرّاب ${gfRival.nameAr}! فرض حظر سوق لمدة 6 أيام على ${commObj.nameAr} في ${cityObj.nameAr}!`,
      en: `HOSTILE GODFATHER DECREE! ${gfRival.nameEn} imposed a 6-day Market Embargo on ${commObj.nameEn} in ${cityObj.nameEn}!`,
    },
  };
}

export function processRivalsAndCouncilTurn(
  state: GameState,
  actorId: string = 'player'
): {
  nextRivals: CouncilRival[];
  nextCouncil: CouncilState;
  nextSaturation: GameState['saturation'];
  nextThirst: Record<string, Record<string, number>>;
  nextPrng: number;
  dirtyCashDelta: number;
  heatDelta: number;
  logs: CouncilLog[];
} {
  const c = COUNCIL_CONSTANTS;
  let rng = state.prngState;
  let nextSaturation = state.saturation;
  let nextThirst = state.thirst || {};
  let dirtyCashDelta = 0;
  let heatDelta = 0;
  const logs: CouncilLog[] = [];
  const mm = DIFFICULTY_MARKET_MAKER_MULT[state.difficulty || 'medium'] ?? 1.0;

  const nextRivals: CouncilRival[] = [];
  for (const rival of state.rivals) {
    const step = tickSingleRival({
      rival,
      state,
      actorId,
      mm,
      saturation: nextSaturation,
      thirst: nextThirst,
      rngStart: rng,
    });
    nextRivals.push(step.nextRival);
    nextSaturation = step.saturation;
    nextThirst = step.thirst;
    heatDelta += step.heatDelta;
    rng = step.nextPrng;
    logs.push(...step.logs);
  }

  const liveDecrees = getActiveCouncilDecrees(state.council, state.day);
  const curLegit = getCouncilLegitimacy(state.council);
  const nextLegit =
    curLegit < COUNCIL_V2_CONFIG.initialLegitimacy && state.day > state.council.marketTaxActiveUntil
      ? Math.min(COUNCIL_V2_CONFIG.initialLegitimacy, curLegit + 1)
      : curLegit;

  let nextCouncil: CouncilState = {
    ...state.council,
    electionInterval: ELECTION_CYCLE_DAYS,
    legitimacy: nextLegit,
    activeDecrees: liveDecrees,
  };

  if (nextCouncil.godfatherId === actorId && state.day <= nextCouncil.marketTaxActiveUntil) {
    const totalRivalWealth = nextRivals.reduce((s, r) => s + safeNonNeg(r.netWorth), 0);
    dirtyCashDelta += Math.min(
      c.marketTaxTributeCap,
      Math.round(totalRivalWealth * c.marketTaxTributeRate)
    );
  }

  const aiDecRes = maybeIssueHostileAiEmbargo({
    state,
    actorId,
    nextRivals,
    nextCouncil,
    liveDecrees,
    thirstIn: nextThirst,
    rngStart: rng,
  });
  nextCouncil = aiDecRes.council;
  nextThirst = aiDecRes.thirst;
  rng = aiDecRes.nextPrng;
  if (aiDecRes.log) logs.push(aiDecRes.log);

  if (nextCouncil.godfatherId === actorId && !nextCouncil.electionPending) {
    const coup = evaluateCouncilCoup(nextCouncil, nextRivals);
    if (coup.triggered) {
      nextCouncil = {
        ...nextCouncil,
        electionPending: true,
        electionDeadlineTs: null,
        legitimacy: c.coupResetLegitimacy,
      };
      logs.push({
        type: 'danger',
        ar: `انقلاب في مجلس المافيا! انهارت شرعيتك (${coup.legitimacy}%) وتوحّد ${coup.hostileCount} دونات لعزلك — انتخابات طارئة فورية!`,
        en: `COMMISSION COUP! Your legitimacy collapsed (${coup.legitimacy}%) and ${coup.hostileCount} hostile Dons forced an Emergency Snap Election!`,
      });
    }
  }

  if (state.day >= nextCouncil.nextElectionDay && !nextCouncil.electionPending) {
    if (nextRivals.length === 0) {
      nextCouncil = {
        ...nextCouncil,
        nextElectionDay: state.day + ELECTION_CYCLE_DAYS,
        godfatherId: actorId,
        godfatherNameAr: 'أنت (الزعيم)',
        godfatherNameEn: 'You (Boss)',
        lastElectionSummaryAr: `أنت (الزعيم) تترأس مجلس العرّاب بالتزكية لعدم وجود منافسين.`,
        lastElectionSummaryEn: `You (Boss) currently chair the Commission unopposed.`,
      };
    } else {
      nextCouncil = {
        ...nextCouncil,
        electionPending: true,
        electionDeadlineTs: null,
      };
      logs.push({
        type: 'info',
        ar: `حان موعد انتخابات مجلس العرّاب الشهرية (${ELECTION_WINDOW_SECONDS} ثوانٍ للتصويت)!`,
        en: `Monthly Godfather Election Day (${ELECTION_WINDOW_SECONDS}s voting window)!`,
      });
    }
  }

  return {
    nextRivals,
    nextCouncil,
    nextSaturation,
    nextThirst,
    nextPrng: rng,
    dirtyCashDelta,
    heatDelta,
    logs,
  };
}

function pickBotVoteTarget(
  voter: CouncilRival,
  candidates: { id: string; isHuman: boolean; score: number }[],
  rngState: number
): { targetId: string; nextPrng: number } {
  const c = COUNCIL_CONSTANTS;
  const weighted = candidates.map((cand) => {
    let w = Math.max(2, cand.score);
    if (cand.id === voter.id) {
      w *= c.botSelfVoteWeightMult;
    } else if (cand.isHuman) {
      if (voter.relation < c.botHostileRelCutoff) w *= c.botHostileHumanWeightMult;
      else if (voter.relation >= c.botFriendlyRelCutoff) w *= c.botFriendlyHumanWeightMult;
      else w *= c.botNeutralHumanWeightMult;
    }
    return { id: cand.id, weight: w };
  });

  const totalWeight = weighted.reduce((s, x) => s + x.weight, 0);
  const r = nextRand(rngState);
  let roll = r.value * totalWeight;
  for (const entry of weighted) {
    roll -= entry.weight;
    if (roll <= 0) return { targetId: entry.id, nextPrng: r.nextState };
  }
  return { targetId: weighted[0].id, nextPrng: r.nextState };
}

export function castElectionVote(state: GameState, candidateId: string): GameState {
  if (!state.council.electionPending || state.gameOver) return state;

  const c = COUNCIL_CONSTANTS;
  let rng = state.prngState;
  const playerNet = getNetWorth(state);
  const repFx = getReputationEffects(state);
  const gangClout = getParamilitaryCouncilInfluence(state.gang);

  const candidates = [
    {
      id: 'player',
      nameAr: 'أنت (الزعيم)',
      nameEn: 'You (Boss)',
      isHuman: true,
      score: Math.max(
        c.minCandidateScore,
        (Math.sqrt(safeNonNeg(playerNet)) / 8 +
          safeNonNegInt(state.frontLevel) * 12 +
          repFx.councilInfluenceBonus +
          gangClout) *
          getPlayerUnderworldAlignment(state).councilWeightMult
      ),
      votes: 0,
    },
    ...state.rivals.map((r) => ({
      id: r.id,
      nameAr: r.nameAr,
      nameEn: r.nameEn,
      isHuman: false,
      score: Math.max(c.minCandidateScore, Math.sqrt(safeNonNeg(r.netWorth)) / 8 + safeNonNeg(r.influence) * 0.55),
      votes: 0,
    })),
  ];

  const playerChoice = candidates.find((cand) => cand.id === candidateId) || candidates[0];
  playerChoice.votes += 1;

  const nextRivals = state.rivals.map((voter) => {
    if (voter.bribedForElection || voter.relation >= c.voteFriendlyAutoSupportRel) {
      candidates[0].votes += 1;
    } else {
      const pick = pickBotVoteTarget(voter, candidates, rng);
      rng = pick.nextPrng;
      const chosen = candidates.find((cand) => cand.id === pick.targetId);
      if (chosen) chosen.votes += 1;
    }

    return {
      ...voter,
      bribedForElection: false,
      relation:
        voter.id === candidateId
          ? Math.min(100, voter.relation + c.votedForRivalRelBoost)
          : voter.relation,
    };
  });

  candidates.sort((a, b) => b.votes - a.votes || b.score - a.score);
  const winner = candidates[0];
  const totalVoters = 1 + state.rivals.length;

  const nextCouncil: CouncilState = {
    ...state.council,
    godfatherId: winner.id,
    godfatherNameAr: winner.nameAr,
    godfatherNameEn: winner.nameEn,
    electionPending: false,
    electionDeadlineTs: null,
    electionInterval: ELECTION_CYCLE_DAYS,
    nextElectionDay: state.day + ELECTION_CYCLE_DAYS,
    legitimacy: COUNCIL_V2_CONFIG.initialLegitimacy,
    lastElectionSummaryAr: `فاز ${winner.nameAr} بانتخابات العرّاب (${winner.votes} أصوات من ${totalVoters})!`,
    lastElectionSummaryEn: `${winner.nameEn} won the Godfather Election (${winner.votes}/${totalVoters} votes)!`,
  };

  let next = appendCouncilLog(
    { ...state, prngState: rng, rivals: nextRivals, council: nextCouncil },
    winner.id === 'player' ? 'success' : 'rival',
    `نتيجة الانتخابات: ${nextCouncil.lastElectionSummaryAr}`,
    `Election Result: ${nextCouncil.lastElectionSummaryEn}`
  );
  if (winner.id === 'player') {
    next = awardReputation(
      next,
      c.electionWinRp,
      'الفوز بانتخابات مجلس العرّاب!',
      'Won the Godfather Council Election!'
    );
    next = awardReputation(
      next,
      c.firstGodfatherMilestoneRp,
      'إنجاز: تنصيبك عرّابًا للمرة الأولى',
      'Milestone: First Godfather Election Victory',
      { milestoneKey: 'first_godfather' }
    );
  }
  return next;
}

export function resolveMultiplayerElection(
  rivals: CouncilRival[],
  council: CouncilState,
  day: number,
  humanPlayers: {
    socketId: string;
    name: string;
    netWorth: number;
    frontLevel: number;
    bribedRivalIds: string[];
    reputationBonus?: number;
    paramilitaryBonus?: number;
    underworldWeightMult?: number;
  }[],
  humanVotes: Record<string, string>,
  prngState: number
): {
  nextRivals: CouncilRival[];
  nextCouncil: CouncilState;
  nextPrng: number;
} {
  const c = COUNCIL_CONSTANTS;
  let rng = prngState;

  const candidates: (ElectionCandidate & { score: number; votes: number })[] = [
    ...humanPlayers.map((p) => ({
      id: p.socketId,
      nameAr: p.name,
      nameEn: p.name,
      isHuman: true,
      netWorth: safeNonNeg(p.netWorth),
      influence: Math.max(
        c.minCandidateScore,
        15 + safeNonNegInt(p.frontLevel) * 10 + safeNonNeg(p.reputationBonus) + safeNonNeg(p.paramilitaryBonus)
      ),
      score: Math.max(
        c.minHumanMpScore,
        (Math.sqrt(safeNonNeg(p.netWorth)) / 8 +
          safeNonNegInt(p.frontLevel) * 12 +
          safeNonNeg(p.reputationBonus) +
          safeNonNeg(p.paramilitaryBonus)) *
          (safeNonNeg(p.underworldWeightMult, 1) || 1)
      ),
      votes: 0,
    })),
    ...rivals.map((r) => ({
      id: r.id,
      nameAr: r.nameAr,
      nameEn: r.nameEn,
      isHuman: false,
      netWorth: safeNonNeg(r.netWorth),
      influence: safeNonNeg(r.influence),
      score: Math.max(c.minCandidateScore, Math.sqrt(safeNonNeg(r.netWorth)) / 8 + safeNonNeg(r.influence) * 0.55),
      votes: 0,
    })),
  ];

  for (const p of humanPlayers) {
    const chosenId = humanVotes[p.socketId] || p.socketId;
    const target = candidates.find((cand) => cand.id === chosenId) || candidates[0];
    if (target) target.votes += 1;
  }

  const nextRivals = rivals.map((bot) => {
    const bribers = humanPlayers.filter((p) => p.bribedRivalIds.includes(bot.id));
    if (bribers.length > 0) {
      const topBriber = [...bribers].sort((a, b) => b.netWorth - a.netWorth)[0];
      const chosen = candidates.find((cand) => cand.id === topBriber.socketId);
      if (chosen) chosen.votes += 1;
    } else {
      const pick = pickBotVoteTarget(bot, candidates, rng);
      rng = pick.nextPrng;
      const chosen = candidates.find((cand) => cand.id === pick.targetId);
      if (chosen) chosen.votes += 1;
    }

    return { ...bot, bribedForElection: false };
  });

  candidates.sort((a, b) => b.votes - a.votes || b.score - a.score);
  const winner = candidates[0];
  const totalVoters = humanPlayers.length + rivals.length;

  const nextCouncil: CouncilState = {
    ...council,
    godfatherId: winner.id,
    godfatherNameAr: winner.nameAr,
    godfatherNameEn: winner.nameEn,
    electionPending: false,
    electionDeadlineTs: null,
    electionInterval: ELECTION_CYCLE_DAYS,
    nextElectionDay: day + ELECTION_CYCLE_DAYS,
    legitimacy: COUNCIL_V2_CONFIG.initialLegitimacy,
    candidates: candidates.map(({ id, nameAr, nameEn, isHuman, netWorth, influence }) => ({
      id,
      nameAr,
      nameEn,
      isHuman,
      netWorth,
      influence,
    })),
    lastElectionSummaryAr: `فاز ${winner.nameAr} بانتخابات العرّاب المشتركة (${winner.votes} أصوات من ${totalVoters})!`,
    lastElectionSummaryEn: `${winner.nameEn} won the shared Godfather Election (${winner.votes}/${totalVoters} votes)!`,
  };

  return { nextRivals, nextCouncil, nextPrng: rng };
}

export function lobbyRival(
  state: GameState,
  rivalId: string,
  actorId: string = 'player'
): GameState {
  const rival = state.rivals.find((r) => r.id === rivalId);
  if (!rival || rival.bribedForElection || isActionCrisisLocked(state)) {
    return state;
  }

  const cost = getEffectiveLobbyCost(rival.netWorth, state, actorId);
  const paid = spendCouncilCash(state, cost, false);
  if (!paid) return state;

  const c = COUNCIL_CONSTANTS;
  const nextRivals = paid.rivals.map((r) =>
    r.id === rivalId
      ? { ...r, relation: Math.min(100, r.relation + c.lobbyRelBoost), bribedForElection: true }
      : r
  );

  const nextState = appendCouncilLog(
    { ...paid, rivals: nextRivals },
    'success',
    `دفعت رشوة سياسية ($${formatUsd(cost)}) لـ ${rival.nameAr} — ضمنت صوته في الانتخابات القادمة!`,
    `Lobbied ${rival.nameEn} ($${formatUsd(cost)}) — secured their vote for the next election!`
  );
  return recordLedger(
    nextState,
    {
      category: 'empire',
      kind: 'council_lobby',
      cityId: state.cityId,
      cashDelta: -cost,
      titleAr: `رشوة سياسية: ${rival.nameAr}`,
      titleEn: `Council Lobby: ${rival.nameEn}`,
      detailAr: `ضمان صوته في انتخابات العرّاب القادمة (+${c.lobbyRelBoost} علاقة)`,
      detailEn: `Secured vote for next Godfather election (+${c.lobbyRelBoost} relation)`,
      severity: 'neutral',
    },
    { totalFinesAndBribes: cost }
  );
}
