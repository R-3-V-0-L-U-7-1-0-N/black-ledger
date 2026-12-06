import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITIES, COMMODITY_MAP } from '../data/commodities';
import { getModeConfig } from '../data/modes';
import { getParamilitaryCouncilInfluence } from '../data/upgrades';
import {
  ActiveCouncilDecree,
  AutoVoteMode,
  CommodityCategory,
  CouncilRival,
  CouncilState,
  DifficultyLevel,
  ElectionCandidate,
  ExpandedCouncilDecreeKind,
  ExpandedDecreePayload,
  GameState,
  GodfatherDecree,
} from './types';
import {
  COUNCIL_V2_CONFIG,
  clampLegitimacy,
  evaluateCouncilCoup,
  getActiveCouncilDecrees,
  getCouncilLegitimacy,
} from './councilDecrees';
import { nextRand } from './prng';
import { applyTradeSaturation } from './market';
import { DIFFICULTY_MARKET_MAKER_MULT, adjustCityThirst } from './economy';
import { appendLog, calculateNetWorth, spendCash } from './turnProcessor';
import {
  awardReputation,
  getEffectiveLobbyCost,
  getReputationEffects,
} from './reputation';
import { recordLedger } from './ledger';
import { getPlayerHeatFloor } from './heatOps';
import { getPlayerUnderworldAlignment, shiftUnderworldRep } from './underworld';

export const ELECTION_CYCLE_DAYS = 30;
const MAX_RIVAL_NET_WORTH = 100_000_000_000;
export const ELECTION_WINDOW_SECONDS = 10;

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
  return {
    ...state,
    council: {
      ...state.council,
      autoVoteMode: mode,
    },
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
  logs: { type: 'rival' | 'info' | 'warn' | 'success' | 'danger'; ar: string; en: string }[];
} {
  let rng = state.prngState;
  let nextSaturation = state.saturation;
  let nextThirst = state.thirst || {};
  let dirtyCashDelta = 0;
  let heatDelta = 0;
  const logs: { type: 'rival' | 'info' | 'warn' | 'success' | 'danger'; ar: string; en: string }[] = [];
  const mm = DIFFICULTY_MARKET_MAKER_MULT[state.difficulty || 'medium'] ?? 1.0;

  const nextRivals = state.rivals.map((rival) => {
    const r1 = nextRand(rng);
    rng = r1.nextState;
    const r2 = nextRand(rng);
    rng = r2.nextState;
    const r3 = nextRand(rng);
    rng = r3.nextState;

    if ((rival.disruptedDaysLeft ?? 0) > 0) {
      const nextDis = (rival.disruptedDaysLeft ?? 1) - 1;
      for (const cid of rival.specialtyCommodities || []) {
        nextThirst = adjustCityThirst(nextThirst, rival.cityId, cid, 8);
      }
      return {
        ...rival,
        disruptedDaysLeft: nextDis,
        lastActionAr:
          nextDis > 0
            ? `قوافله معطّلة (${nextDis} يوم متبقي) — نقص إمداد في السوق.`
            : 'أعاد تشغيل خطوط إمداده للتو.',
        lastActionEn:
          nextDis > 0
            ? `Supply convoys disrupted (${nextDis}d left) — local drought rising.`
            : 'Just restored supply convoys.',
      };
    }

    if (r1.value > 0.44) {
      const passive = Math.round((rival.netWorth * 0.006 + 200) * Math.min(1.4, mm));
      return { ...rival, netWorth: Math.min(MAX_RIVAL_NET_WORTH, rival.netWorth + passive) };
    }

    const unlocked = CITIES.filter(
      (c) => c.unlockMinNetWorth <= Math.max(rival.netWorth, 30000)
    );
    const targetCity =
      unlocked[Math.floor(r2.value * unlocked.length)] || CITIES[0];

    const specs = rival.specialtyCommodities || [];
    const targetCommodity =
      specs.length > 0 && r1.value < 0.3
        ? COMMODITIES.find((c) => c.id === specs[Math.floor(r3.value * specs.length)]) ||
          COMMODITIES[Math.floor(r3.value * COMMODITIES.length)]
        : COMMODITIES[Math.floor(r3.value * COMMODITIES.length)];

    const isDumping = r3.value > 0.48;
    const baseQty = (rival.archetype === 'whale' ? 40 : 18) * mm;
    const qty = Math.round(baseQty + r2.value * 25 * mm);
    const delta = isDumping ? qty : -qty;

    nextSaturation = applyTradeSaturation(
      nextSaturation,
      targetCity.id,
      targetCommodity.id,
      delta
    );
    nextThirst = adjustCityThirst(
      nextThirst,
      targetCity.id,
      targetCommodity.id,
      isDumping ? -10 : 9
    );

    const growthRate =
      rival.archetype === 'whale' ? 0.02 : rival.archetype === 'shark' ? 0.018 : 0.014;
    const profit = Math.round(
      (rival.netWorth * growthRate + 450) * (0.7 + r1.value * 0.7)
    );

    const cityAr = CITY_MAP[targetCity.id]?.nameAr || targetCity.id;
    const cityEn = CITY_MAP[targetCity.id]?.nameEn || targetCity.id;

    const lastActionAr = isDumping
      ? `أغرق سوق ${cityAr} بـ ${targetCommodity.nameAr}`
      : `سحب كمية من ${targetCommodity.nameAr} في ${cityAr}`;
    const lastActionEn = isDumping
      ? `Dumped ${targetCommodity.nameEn} in ${cityEn}`
      : `Bought out ${targetCommodity.nameEn} in ${cityEn}`;

    if (targetCity.id === state.cityId && r1.value < 0.25) {
      logs.push({
        type: 'rival',
        ar: `${rival.nameAr} ${lastActionAr} في مدينتك!`,
        en: `${rival.nameEn} ${lastActionEn} in your city!`,
      });
    }

    if (
      rival.archetype === 'snitch' &&
      r2.value < 0.08 &&
      calculateNetWorth(state, actorId) > 100000
    ) {
      heatDelta += 6;
      logs.push({
        type: 'warn',
        ar: `إيميليو فاسكيز (القبر المفتوح) سرّب معلومات عنك للشرطة! (+6% Heat)`,
        en: `Emilio Vasquez ("El Soplón") tipped off the police on you! (+6% Heat)`,
      });
    }

    return {
      ...rival,
      cityId: targetCity.id,
      netWorth: Math.min(MAX_RIVAL_NET_WORTH, rival.netWorth + profit),
      lastActionAr,
      lastActionEn,
    };
  });

  const liveDecrees = getActiveCouncilDecrees(state.council, state.day);
  const curLegit = getCouncilLegitimacy(state.council);
  // Gentle daily legitimacy recovery (+1/d up to 75) when not actively taxing or ruling harshly
  const nextLegit =
    curLegit < COUNCIL_V2_CONFIG.initialLegitimacy && state.day > state.council.marketTaxActiveUntil
      ? Math.min(COUNCIL_V2_CONFIG.initialLegitimacy, curLegit + 1)
      : curLegit;

  const nextCouncil: CouncilState = {
    ...state.council,
    electionInterval: ELECTION_CYCLE_DAYS,
    legitimacy: nextLegit,
    activeDecrees: liveDecrees,
  };

  if (
    nextCouncil.godfatherId === actorId &&
    state.day <= nextCouncil.marketTaxActiveUntil
  ) {
    const totalRivalWealth = nextRivals.reduce((s, r) => s + r.netWorth, 0);
    const tribute = Math.min(25000, Math.round(totalRivalWealth * 0.008));
    dirtyCashDelta += tribute;
  }

  // Phase 5 Bidirectional Politics: A hostile AI Godfather (relation <= -40, Day >= 20) can issue a real Market Embargo!
  if (
    nextCouncil.godfatherId !== actorId &&
    state.day >= 20 &&
    state.day >= nextCouncil.decreeCooldownUntil &&
    liveDecrees.length < COUNCIL_V2_CONFIG.maxActiveDecrees &&
    !nextCouncil.electionPending
  ) {
    const gfRival = nextRivals.find((r) => r.id === nextCouncil.godfatherId);
    if (gfRival && gfRival.relation <= -40 && (gfRival.disruptedDaysLeft ?? 0) <= 0) {
      const rAiDec = nextRand(rng);
      rng = rAiDec.nextState;
      if (rAiDec.value < 0.08) {
        const targetCityId = CITY_MAP[state.cityId] ? state.cityId : 'bronx';
        const targetCommId = (gfRival.specialtyCommodities && gfRival.specialtyCommodities[0]) || 'cocaine';
        const cityObj = CITY_MAP[targetCityId];
        const commObj = COMMODITY_MAP[targetCommId];
        if (cityObj && commObj) {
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
          nextCouncil.activeDecrees = [...liveDecrees, aiDecree];
          nextCouncil.decreeCooldownUntil = state.day + 8;
          nextThirst = adjustCityThirst(nextThirst, targetCityId, targetCommId, 18);
          logs.push({
            type: 'rival',
            ar: `مرسوم معادٍ من العرّاب ${gfRival.nameAr}! فرض حظر سوق لمدة 6 أيام على ${commObj.nameAr} في ${cityObj.nameAr}!`,
            en: `HOSTILE GODFATHER DECREE! ${gfRival.nameEn} imposed a 6-day Market Embargo on ${commObj.nameEn} in ${cityObj.nameEn}!`,
          });
        }
      }
    }
  }

  // Phase 5 Council Coup Check: tyrannical player Godfather with collapsed legitimacy faces Emergency Snap Election!
  if (nextCouncil.godfatherId === actorId && !nextCouncil.electionPending) {
    const coup = evaluateCouncilCoup(nextCouncil, nextRivals);
    if (coup.triggered) {
      nextCouncil.electionPending = true;
      // C2-03 Determinism Fix: Keep pure engine deterministic (null deadline; ElectionModal & MP Server stamp wall-clock deadlines!)
      nextCouncil.electionDeadlineTs = null;
      nextCouncil.legitimacy = 45;
      logs.push({
        type: 'danger',
        ar: `انقلاب في مجلس المافيا! انهارت شرعيتك (${coup.legitimacy}%) وتوحّد ${coup.hostileCount} دونات لعزلك — انتخابات طارئة فورية!`,
        en: `COMMISSION COUP! Your legitimacy collapsed (${coup.legitimacy}%) and ${coup.hostileCount} hostile Dons forced an Emergency Snap Election!`,
      });
    }
  }

  if (state.day >= nextCouncil.nextElectionDay && !nextCouncil.electionPending) {
    if (nextRivals.length === 0) {
      nextCouncil.nextElectionDay = state.day + ELECTION_CYCLE_DAYS;
      nextCouncil.godfatherId = actorId;
      nextCouncil.godfatherNameAr = 'أنت (الزعيم)';
      nextCouncil.godfatherNameEn = 'You (Boss)';
    } else {
      nextCouncil.electionPending = true;
      nextCouncil.electionDeadlineTs = null;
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
  let rng = rngState;

  const weighted = candidates.map((c) => {
    let w = Math.max(2, c.score);
    if (c.id === voter.id) {
      w *= 1.35;
    } else if (c.isHuman) {
      if (voter.relation < -35) w *= 0.15;
      else if (voter.relation >= 15) w *= 1.65;
      else w *= 1.1;
    }
    return { id: c.id, weight: w };
  });

  const totalWeight = weighted.reduce((s, x) => s + x.weight, 0);
  const r = nextRand(rng);
  rng = r.nextState;
  let roll = r.value * totalWeight;

  for (const entry of weighted) {
    roll -= entry.weight;
    if (roll <= 0) {
      return { targetId: entry.id, nextPrng: rng };
    }
  }
  return { targetId: weighted[0].id, nextPrng: rng };
}

export function castElectionVote(state: GameState, candidateId: string): GameState {
  if (!state.council.electionPending || state.gameOver) return state;

  let rng = state.prngState;
  const playerNet = calculateNetWorth(state);
  const repFx = getReputationEffects(state);
  const gangClout = getParamilitaryCouncilInfluence(state.gang);

  const candidates = [
    {
      id: 'player',
      nameAr: 'أنت (الزعيم)',
      nameEn: 'You (Boss)',
      isHuman: true,
      score: Math.max(
        5,
        (Math.sqrt(Math.max(0, playerNet)) / 8 +
          state.frontLevel * 12 +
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
      score: Math.max(5, Math.sqrt(Math.max(0, r.netWorth)) / 8 + r.influence * 0.55),
      votes: 0,
    })),
  ];

  const playerChoice = candidates.find((c) => c.id === candidateId) || candidates[0];
  playerChoice.votes += 1;

  const nextRivals = state.rivals.map((voter) => {
    if (voter.bribedForElection || voter.relation >= 45) {
      candidates[0].votes += 1;
    } else {
      const pick = pickBotVoteTarget(voter, candidates, rng);
      rng = pick.nextPrng;
      const chosen = candidates.find((c) => c.id === pick.targetId);
      if (chosen) chosen.votes += 1;
    }

    return {
      ...voter,
      bribedForElection: false,
      relation:
        voter.id === candidateId ? Math.min(100, voter.relation + 25) : voter.relation,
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

  let next = appendLog(
    {
      ...state,
      prngState: rng,
      rivals: nextRivals,
      council: nextCouncil,
    },
    winner.id === 'player' ? 'success' : 'rival',
    `نتيجة الانتخابات: ${nextCouncil.lastElectionSummaryAr}`,
    `Election Result: ${nextCouncil.lastElectionSummaryEn}`
  );
  if (winner.id === 'player') {
    next = awardReputation(
      next,
      120,
      'الفوز بانتخابات مجلس العرّاب!',
      'Won the Godfather Council Election!'
    );
    next = awardReputation(
      next,
      100,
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
  let rng = prngState;

  const candidates: (ElectionCandidate & { score: number; votes: number })[] = [
    ...humanPlayers.map((p) => ({
      id: p.socketId,
      nameAr: p.name,
      nameEn: p.name,
      isHuman: true,
      netWorth: p.netWorth,
      influence: Math.max(
        5,
        15 + p.frontLevel * 10 + (p.reputationBonus || 0) + (p.paramilitaryBonus || 0)
      ),
      score: Math.max(
        6,
        (Math.sqrt(Math.max(0, p.netWorth)) / 8 +
          p.frontLevel * 12 +
          (p.reputationBonus || 0) +
          (p.paramilitaryBonus || 0)) *
          (p.underworldWeightMult ?? 1)
      ),
      votes: 0,
    })),
    ...rivals.map((r) => ({
      id: r.id,
      nameAr: r.nameAr,
      nameEn: r.nameEn,
      isHuman: false,
      netWorth: r.netWorth,
      influence: r.influence,
      score: Math.max(5, Math.sqrt(Math.max(0, r.netWorth)) / 8 + r.influence * 0.55),
      votes: 0,
    })),
  ];

  for (const p of humanPlayers) {
    const chosenId = humanVotes[p.socketId] || p.socketId;
    const target = candidates.find((c) => c.id === chosenId) || candidates[0];
    if (target) target.votes += 1;
  }

  const nextRivals = rivals.map((bot) => {
    const bribers = humanPlayers.filter((p) => p.bribedRivalIds.includes(bot.id));
    if (bribers.length > 0) {
      const topBriber = [...bribers].sort((a, b) => b.netWorth - a.netWorth)[0];
      const chosen = candidates.find((c) => c.id === topBriber.socketId);
      if (chosen) chosen.votes += 1;
    } else {
      const pick = pickBotVoteTarget(bot, candidates, rng);
      rng = pick.nextPrng;
      const chosen = candidates.find((c) => c.id === pick.targetId);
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
  if (
    !rival ||
    rival.bribedForElection ||
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending
  ) {
    return state;
  }

  const cost = getEffectiveLobbyCost(rival.netWorth, state, actorId);
  const paid = spendCash(state, cost);
  if (!paid) return state;

  const nextRivals = paid.rivals.map((r) =>
    r.id === rivalId
      ? {
          ...r,
          relation: Math.min(100, r.relation + 30),
          bribedForElection: true,
        }
      : r
  );

  const nextState = appendLog(
    { ...paid, rivals: nextRivals },
    'success',
    `دفعت رشوة سياسية ($${cost.toLocaleString()}) لـ ${rival.nameAr} — ضمنت صوته في الانتخابات القادمة!`,
    `Lobbied ${rival.nameEn} ($${cost.toLocaleString()}) — secured their vote for the next election!`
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
      detailAr: 'ضمان صوته في انتخابات العرّاب القادمة (+30 علاقة)',
      detailEn: 'Secured vote for next Godfather election (+30 relation)',
      severity: 'neutral',
    },
    { totalFinesAndBribes: cost }
  );
}

export function issueGodfatherDecree(
  state: GameState,
  decree: GodfatherDecree,
  targetRivalId?: string,
  myActorId: string = 'player'
): GameState {
  if (
    state.council.godfatherId !== myActorId ||
    state.day < state.council.decreeCooldownUntil ||
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending
  ) {
    return state;
  }

  const nextCooldown = state.day + 3;

  if (decree === 'market_tax') {
    const nextRivals = state.rivals.map((r) => ({
      ...r,
      relation: Math.max(-100, r.relation - 15),
    }));
    const taxedState = appendLog(
      {
        ...state,
        rivals: nextRivals,
        council: {
          ...state.council,
          decreeCooldownUntil: nextCooldown,
          marketTaxActiveUntil: state.day + 5,
          legitimacy: clampLegitimacy(getCouncilLegitimacy(state.council) - 10),
        },
      },
      'success',
      'قرار العرّاب: فرضت إتاوة على السوق لمدة 5 أيام (دخل يومي من المنافسين، لكن غضبهم زاد).',
      'Godfather Decree: Imposed Market Tax for 5 days (daily tribute from rivals, lowered relations).'
    );
    // ENG-20: Award Market Tax RP once per election term (blocks infinite free RP farming)
    return awardReputation(
      taxedState,
      20,
      'إصدار مرسوم إتاوة السوق كعرّاب',
      'Issued Market Tax Godfather Decree',
      { actorId: myActorId, milestoneKey: `market_tax_term_${state.council.nextElectionDay}` }
    );
  }

  if (decree === 'bribe_precinct') {
    const cost = 8000;
    const paid = spendCash(state, cost, true);
    if (!paid) return state;
    const heatFloor = getPlayerHeatFloor(paid, myActorId);
    const nextState = appendLog(
      {
        ...paid,
        heat: Math.max(heatFloor, Math.round((paid.heat - 25) * 10) / 10),
        council: { ...paid.council, decreeCooldownUntil: nextCooldown },
      },
      'success',
      'قرار العرّاب: رشوة قسم الشرطة خفّضت الـ Heat بنسبة 25% فورًا.',
      'Godfather Decree: Bribed the precinct — Heat dropped by 25%.'
    );
    return recordLedger(
      nextState,
      {
        category: 'empire',
        kind: 'decree_bribe',
        cityId: state.cityId,
        cashDelta: -cost,
        titleAr: 'مرسوم العرّاب: رشوة قسم الشرطة',
        titleEn: 'Godfather Decree: Bribe Precinct',
        detailAr: 'خفض الـ Heat فورًا بنسبة -25%',
        detailEn: 'Instantly cooled Heat by -25%',
        severity: 'positive',
      },
      { totalFinesAndBribes: cost }
    );
  }

  if (decree === 'martial_law') {
    const nextRivals = state.rivals.map((r) => ({
      ...r,
      relation: Math.max(-100, r.relation - 25),
    }));
    // ENG-18: 7-day decree cooldown strictly exceeds the +5d election delay (prevents infinite dictatorship)
    const martialCooldown = state.day + 7;
    const nextHeat = Math.min(100, state.heat + 20);
    const heatDelta = Math.round((nextHeat - state.heat) * 10) / 10;
    const martialLogged = appendLog(
      {
        ...state,
        heat: nextHeat,
        rivals: nextRivals,
        council: {
          ...state.council,
          decreeCooldownUntil: martialCooldown,
          nextElectionDay: state.council.nextElectionDay + 5,
          legitimacy: clampLegitimacy(getCouncilLegitimacy(state.council) - 22),
        },
      },
      'warn',
      'قرار العرّاب: أعلنت الأحكام العرفية وأجّلت الانتخابات 5 أيام (+20% Heat وغضب في المجلس).',
      'Godfather Decree: Declared Martial Law — delayed elections by 5 days (+20% Heat).'
    );
    const martialWithRep = shiftUnderworldRep(
      martialLogged,
      -75,
      'مرسوم الأحكام العرفية وتعطيل انتخابات المافيا',
      'Declared Martial Law to suspend Mafia elections'
    );
    return recordLedger(martialWithRep, {
      category: 'empire',
      kind: 'decree_martial_law',
      cityId: state.cityId,
      heatDelta,
      titleAr: 'مرسوم العرّاب: إعلان الأحكام العرفية',
      titleEn: 'Godfather Decree: Martial Law',
      detailAr: 'تأجيل الانتخابات +5 أيام • +20% Heat • -25 علاقة بالمجلس',
      detailEn: 'Delayed elections +5d • +20% Heat • -25 Council relations',
      severity: 'warn',
    });
  }

  if (decree === 'fbi_tipoff' && targetRivalId) {
    const target = state.rivals.find((r) => r.id === targetRivalId);
    if (!target) return state;
    const cost = 10000;
    const paid = spendCash(state, cost, true);
    if (!paid) return state;

    let nextThirst = paid.thirst || {};
    for (const cid of target.specialtyCommodities || []) {
      nextThirst = adjustCityThirst(nextThirst, target.cityId, cid, 30);
    }
    const nextListings = (paid.wholesaleListings || []).filter(
      (l) => l.sellerId !== targetRivalId
    );

    const nextRivals = paid.rivals.map((r) =>
      r.id === targetRivalId
        ? {
            ...r,
            netWorth: Math.max(5000, Math.round(r.netWorth * 0.82)),
            relation: -100,
            bribedForElection: false,
            disruptedDaysLeft: 5,
            lastActionAr: 'تعرّض لمداهمة FBI وتوقفت قوافله 5 أيام!',
            lastActionEn: 'Hit by an FBI raid — supply convoys halted for 5 days!',
          }
        : r
    );

    const nextSynWorld = paid.syndicateWorld
      ? {
          ...paid.syndicateWorld,
          dons: paid.syndicateWorld.dons[targetRivalId]
            ? {
                ...paid.syndicateWorld.dons,
                [targetRivalId]: {
                  ...paid.syndicateWorld.dons[targetRivalId],
                  netWorth: Math.max(5000, Math.round(paid.syndicateWorld.dons[targetRivalId].netWorth * 0.82)),
                  cash: Math.max(2000, Math.round(paid.syndicateWorld.dons[targetRivalId].cash * 0.82)),
                  relation: -100,
                  bribedForElection: false,
                  disruptedDaysLeft: 5,
                },
              }
            : paid.syndicateWorld.dons,
        }
      : paid.syndicateWorld;

    const struck = awardReputation(
      appendLog(
        {
          ...paid,
          rivals: nextRivals,
          syndicateWorld: nextSynWorld,
          thirst: nextThirst,
          wholesaleListings: nextListings,
          council: {
            ...paid.council,
            decreeCooldownUntil: nextCooldown,
            legitimacy: clampLegitimacy(getCouncilLegitimacy(paid.council) - 15),
          },
        },
        'warn',
        `قرار العرّاب: وجّهت مداهمة FBI ضد ${target.nameAr} (-18% ثروة + تعطيل إمداده 5 أيام وإشعال العطش في سوقه)!`,
        `Godfather Decree: Ordered FBI raid on ${target.nameEn} (-18% net worth, 5d supply halt & local drought)!`
      ),
      25,
      `مرسوم العرّاب: ضربة FBI ضد ${target.nameAr}`,
      `Godfather Decree: FBI Strike on ${target.nameEn}`,
      { actorId: myActorId }
    );
    const struckWithRep = shiftUnderworldRep(
      struck,
      -110,
      `تسليم بلاغ FBI ضد ${target.nameAr}`,
      `Fed FBI tip-off against ${target.nameEn}`
    );
    return recordLedger(
      struckWithRep,
      {
        category: 'empire',
        kind: 'decree_fbi',
        cityId: target.cityId,
        cashDelta: -cost,
        titleAr: `مرسوم العرّاب: ضربة FBI ضد ${target.nameAr}`,
        titleEn: `Godfather Decree: FBI Strike on ${target.nameEn}`,
        detailAr: '-18% من ثروته وتعطيل قوافله 5 أيام',
        detailEn: '-18% net worth & 5d supply halt',
        severity: 'warn',
      },
      { totalFinesAndBribes: cost }
    );
  }

  return state;
}

const CATEGORY_LABELS: Record<CommodityCategory, { ar: string; en: string }> = {
  cannabis: { ar: 'القنب', en: 'Cannabis' },
  pharma: { ar: 'الأدوية', en: 'Pharma' },
  hallucinogens: { ar: 'المهلوسات', en: 'Hallucinogens' },
  stimulants: { ar: 'المنشطات', en: 'Stimulants' },
  depressants: { ar: 'المهدئات والأفيونيات', en: 'Depressants & Opiates' },
};

/**
 * Phase 5: Godfather Council 2.0 — Issues Strategic Market & War Decrees
 * Enforces max 2 concurrent active decrees, mode gating for war decrees, and Legitimacy shifts!
 */
export function issueExpandedCouncilDecree(
  state: GameState,
  kind: ExpandedCouncilDecreeKind,
  payload: ExpandedDecreePayload = {},
  myActorId: string = 'player'
): GameState {
  if (
    state.council.godfatherId !== myActorId ||
    state.day < state.council.decreeCooldownUntil ||
    state.gameOver ||
    state.activeRaid ||
    state.activeTrial ||
    state.council?.electionPending
  ) {
    return state;
  }

  const cfg = COUNCIL_V2_CONFIG.decrees[kind];
  if (!cfg) return state;

  const modeCfg = getModeConfig(state.gameMode);
  if (cfg.warOnly && !modeCfg.councilWarDecrees) {
    return state;
  }

  const liveDecrees = getActiveCouncilDecrees(state.council, state.day);
  if (liveDecrees.length >= COUNCIL_V2_CONFIG.maxActiveDecrees) {
    return state;
  }

  const paid = spendCash(state, cfg.cost, true);
  if (!paid) return state;

  const curLegit = getCouncilLegitimacy(paid.council);
  const nextCooldown = state.day + cfg.cooldownDays;
  const expiresDay = state.day + cfg.durationDays;

  if (kind === 'market_embargo') {
    const cityId = payload.cityId && CITY_MAP[payload.cityId] ? payload.cityId : state.cityId;
    const commodityId =
      payload.commodityId && COMMODITY_MAP[payload.commodityId] ? payload.commodityId : 'cocaine';
    const city = CITY_MAP[cityId];
    const com = COMMODITY_MAP[commodityId];
    if (!city || !com) return state;

    const decree: ActiveCouncilDecree = {
      id: `dec-embargo-${state.day}-${cityId}-${commodityId}`,
      kind,
      issuedBy: myActorId,
      issuedDay: state.day,
      expiresDay,
      cityId,
      commodityId,
      titleAr: `حظر سوق: ${com.nameAr} في ${city.nameAr}`,
      titleEn: `Market Embargo: ${com.nameEn} in ${city.nameEn}`,
    };
    const nextThirst = adjustCityThirst(paid.thirst, cityId, commodityId, 20);
    const nextRivals = paid.rivals.map((r) =>
      r.homeCityId === cityId || (r.specialtyCommodities || []).includes(commodityId)
        ? { ...r, relation: Math.max(-100, r.relation - 15) }
        : r
    );
    const next = appendLog(
      {
        ...paid,
        thirst: nextThirst,
        rivals: nextRivals,
        council: {
          ...paid.council,
          decreeCooldownUntil: nextCooldown,
          legitimacy: clampLegitimacy(curLegit + cfg.legitimacyDelta),
          activeDecrees: [...liveDecrees, decree],
        },
      },
      'warn',
      `مرسوم العرّاب: فرضت حظر سوق على ${com.nameAr} في ${city.nameAr} لمدة ${cfg.durationDays} أيام (-55% معروض منافس و+22% سعر و+20 عطش)!`,
      `Godfather Decree: Imposed a ${cfg.durationDays}d Market Embargo on ${com.nameEn} in ${city.nameEn} (-55% stock, +22% price, +20 Thirst)!`
    );
    return recordLedger(next, {
      category: 'empire',
      kind: 'decree_embargo',
      cityId,
      itemId: commodityId,
      cashDelta: -cfg.cost,
      titleAr: decree.titleAr,
      titleEn: decree.titleEn,
      detailAr: `${cfg.durationDays} أيام • شرعية ${cfg.legitimacyDelta}`,
      detailEn: `${cfg.durationDays}d • Legitimacy ${cfg.legitimacyDelta}`,
      severity: 'warn',
    });
  }

  if (kind === 'price_floor') {
    const category: CommodityCategory =
      payload.category && CATEGORY_LABELS[payload.category] ? payload.category : 'stimulants';
    const catLbl = CATEGORY_LABELS[category];
    const decree: ActiveCouncilDecree = {
      id: `dec-floor-${state.day}-${category}`,
      kind,
      issuedBy: myActorId,
      issuedDay: state.day,
      expiresDay,
      category,
      titleAr: `تثبيت سعر الكارتيل: ${catLbl.ar} (+15%)`,
      titleEn: `Cartel Price Floor: ${catLbl.en} (+15%)`,
    };
    const nextRivals = paid.rivals.map((r) => ({
      ...r,
      relation: Math.min(100, r.relation + 6),
    }));
    const next = appendLog(
      {
        ...paid,
        rivals: nextRivals,
        council: {
          ...paid.council,
          decreeCooldownUntil: nextCooldown,
          legitimacy: clampLegitimacy(curLegit + cfg.legitimacyDelta),
          activeDecrees: [...liveDecrees, decree],
        },
      },
      'success',
      `مرسوم العرّاب: تثبيت سعر فئة ${catLbl.ar} (+15% في الأسواق الفاخرة والمواني لمدة ${cfg.durationDays} أيام • +${cfg.legitimacyDelta} شرعية).`,
      `Godfather Decree: Set a +15% Cartel Price Floor for ${catLbl.en} in Luxury & Hub markets for ${cfg.durationDays}d (+${cfg.legitimacyDelta} Legitimacy).`
    );
    return recordLedger(next, {
      category: 'empire',
      kind: 'decree_price_floor',
      cityId: state.cityId,
      cashDelta: -cfg.cost,
      titleAr: decree.titleAr,
      titleEn: decree.titleEn,
      detailAr: `${cfg.durationDays} أيام • +${cfg.legitimacyDelta} شرعية و+6 علاقات`,
      detailEn: `${cfg.durationDays}d • +${cfg.legitimacyDelta} Legitimacy & +6 relations`,
      severity: 'positive',
    });
  }

  if (kind === 'precursor_quota') {
    const decree: ActiveCouncilDecree = {
      id: `dec-precursor-${state.day}`,
      kind,
      issuedBy: myActorId,
      issuedDay: state.day,
      expiresDay,
      titleAr: 'توجيه حصص السلائف (-25% براميل / -15% معامل)',
      titleEn: 'Precursor Quota Redirect (-25% Drums / -15% Lab Inputs)',
    };
    const nextRivals = paid.rivals.map((r) => ({
      ...r,
      relation: Math.max(-100, r.relation - 8),
    }));
    const next = appendLog(
      {
        ...paid,
        rivals: nextRivals,
        council: {
          ...paid.council,
          decreeCooldownUntil: nextCooldown,
          legitimacy: clampLegitimacy(curLegit + cfg.legitimacyDelta),
          activeDecrees: [...liveDecrees, decree],
        },
      },
      'success',
      `مرسوم العرّاب: توجيه حصص السلائف الكيميائية لصالحك لمدة ${cfg.durationDays} أيام (-25% سعر البراميل و-15% تكلفة خامات المعامل)!`,
      `Godfather Decree: Redirected Precursor Quotas for ${cfg.durationDays}d (-25% drum prices & -15% chemical lab inputs)!`
    );
    return recordLedger(next, {
      category: 'empire',
      kind: 'decree_precursor_quota',
      cityId: state.cityId,
      cashDelta: -cfg.cost,
      titleAr: decree.titleAr,
      titleEn: decree.titleEn,
      detailAr: `${cfg.durationDays} أيام • شرعية ${cfg.legitimacyDelta}`,
      detailEn: `${cfg.durationDays}d • Legitimacy ${cfg.legitimacyDelta}`,
      severity: 'positive',
    });
  }

  if (kind === 'customs_corridor') {
    const cityId = payload.cityId && CITY_MAP[payload.cityId] ? payload.cityId : state.cityId;
    const city = CITY_MAP[cityId];
    if (!city) return state;
    const decree: ActiveCouncilDecree = {
      id: `dec-corridor-${state.day}-${cityId}`,
      kind,
      issuedBy: myActorId,
      issuedDay: state.day,
      expiresDay,
      cityId,
      titleAr: `ممر جمركي آمن: ${city.nameAr} (-30% خطر)`,
      titleEn: `Customs Corridor: ${city.nameEn} (-30% Risk)`,
    };
    const nextRivals = paid.rivals.map((r) => ({
      ...r,
      relation: Math.min(100, r.relation + 8),
    }));
    const next = appendLog(
      {
        ...paid,
        rivals: nextRivals,
        council: {
          ...paid.council,
          decreeCooldownUntil: nextCooldown,
          legitimacy: clampLegitimacy(curLegit + cfg.legitimacyDelta),
          activeDecrees: [...liveDecrees, decree],
        },
      },
      'success',
      `مرسوم العرّاب: فتح ممر جمركي منسّق في ${city.nameAr} لمدة ${cfg.durationDays} أيام (-30% خطر جمارك و-20% تكلفة رشوة • +${cfg.legitimacyDelta} شرعية)!`,
      `Godfather Decree: Opened a Syndicate Customs Corridor in ${city.nameEn} for ${cfg.durationDays}d (-30% risk, -20% bribe • +${cfg.legitimacyDelta} Legitimacy)!`
    );
    return recordLedger(next, {
      category: 'empire',
      kind: 'decree_corridor',
      cityId,
      cashDelta: -cfg.cost,
      titleAr: decree.titleAr,
      titleEn: decree.titleEn,
      detailAr: `${cfg.durationDays} أيام • +${cfg.legitimacyDelta} شرعية`,
      detailEn: `${cfg.durationDays}d • +${cfg.legitimacyDelta} Legitimacy`,
      severity: 'positive',
    });
  }

  if (kind === 'pax_mafiosa') {
    const decree: ActiveCouncilDecree = {
      id: `dec-pax-${state.day}`,
      kind,
      issuedBy: myActorId,
      issuedDay: state.day,
      expiresDay,
      titleAr: 'هدنة المجلس العليا (Pax Mafiosa — 10 أيام)',
      titleEn: 'Pax Mafiosa Commission Ceasefire (10d)',
    };
    const nextRivals = paid.rivals.map((r) => ({
      ...r,
      relation: Math.min(100, r.relation + 10),
    }));
    const nextWarfare = paid.warfare
      ? { ...paid.warfare, activeWars: [], pendingUltimatum: null }
      : paid.warfare;
    let next = appendLog(
      {
        ...paid,
        rivals: nextRivals,
        warfare: nextWarfare,
        council: {
          ...paid.council,
          decreeCooldownUntil: nextCooldown,
          legitimacy: clampLegitimacy(curLegit + cfg.legitimacyDelta),
          activeDecrees: [...liveDecrees, decree],
        },
      },
      'success',
      `مرسوم العرّاب: فرضت «هدنة المجلس العليا (Pax Mafiosa)» لمدة ${cfg.durationDays} أيام! أُوقفت جميع الحروب النشطة، وخرقها يفرض عقوبة −300 رهبة!`,
      `Godfather Decree: Declared Pax Mafiosa for ${cfg.durationDays}d! All active Blood Feuds halted; breaking the ceasefire costs −300 Infamy!`
    );
    next = shiftUnderworldRep(next, 55, 'فرض هدنة المجلس العليا (Pax Mafiosa)', 'Enforced Pax Mafiosa Commission Ceasefire');
    return recordLedger(next, {
      category: 'empire',
      kind: 'decree_pax_mafiosa',
      cityId: state.cityId,
      cashDelta: -cfg.cost,
      titleAr: decree.titleAr,
      titleEn: decree.titleEn,
      detailAr: `وقف شامل للحروب 10 أيام • +${cfg.legitimacyDelta} شرعية`,
      detailEn: `10d global ceasefire • +${cfg.legitimacyDelta} Legitimacy`,
      severity: 'positive',
    });
  }

  if (kind === 'council_sanction' && payload.targetRivalId) {
    const target = paid.rivals.find((r) => r.id === payload.targetRivalId);
    if (!target) return state;

    const decree: ActiveCouncilDecree = {
      id: `dec-sanction-${state.day}-${target.id}`,
      kind,
      issuedBy: myActorId,
      issuedDay: state.day,
      expiresDay,
      targetRivalId: target.id,
      titleAr: `عقوبة مجلس: ${target.nameAr} (10 أيام)`,
      titleEn: `Commission Sanction: ${target.nameEn} (10d)`,
    };

    const nextListings = (paid.wholesaleListings || []).filter((l) => l.sellerId !== target.id);
    const nextRivals = paid.rivals.map((r) =>
      r.id === target.id
        ? {
            ...r,
            relation: -100,
            bribedForElection: false,
            disruptedDaysLeft: Math.max(r.disruptedDaysLeft ?? 0, 5),
            lastActionAr: 'تحت عقوبة المجلس! رُفعت عنه الحماية وجُمّدت عروضه.',
            lastActionEn: 'Under Commission Sanction! Protection stripped & listings wiped.',
          }
        : r
    );

    // Strip target's Commission Grace Period if active & grant valid Casus Belli to the Godfather
    const nextWorld = paid.syndicateWorld
      ? {
          ...paid.syndicateWorld,
          dons: paid.syndicateWorld.dons[target.id]
            ? {
                ...paid.syndicateWorld.dons,
                [target.id]: {
                  ...paid.syndicateWorld.dons[target.id],
                  commissionGraceUntilDay: state.day,
                  disruptedDaysLeft: Math.max(paid.syndicateWorld.dons[target.id].disruptedDaysLeft, 5),
                },
              }
            : paid.syndicateWorld.dons,
        }
      : paid.syndicateWorld;

    const hasPriorCb = Boolean(
      paid.warfare?.grievances?.some(
        (g) => !g.consumed && g.expiresDay >= state.day && g.victimId === myActorId && g.againstId === target.id
      )
    );
    const legitDelta = hasPriorCb ? -5 : cfg.legitimacyDelta;
    const nextWarfare = paid.warfare
      ? {
          ...paid.warfare,
          grievances: [
            ...paid.warfare.grievances,
            {
              id: `cb-sanction-${myActorId}-${target.id}-${state.day}`,
              victimId: myActorId,
              againstId: target.id,
              reasonAr: `عقد عقوبة مجلس رسمي ضد ${target.nameAr}`,
              reasonEn: `Official Commission Sanction against ${target.nameEn}`,
              createdDay: state.day,
              expiresDay,
              consumed: false,
            },
          ].slice(-40),
        }
      : paid.warfare;

    const next = appendLog(
      {
        ...paid,
        rivals: nextRivals,
        wholesaleListings: nextListings,
        syndicateWorld: nextWorld,
        warfare: nextWarfare,
        council: {
          ...paid.council,
          decreeCooldownUntil: nextCooldown,
          legitimacy: clampLegitimacy(curLegit + legitDelta),
          activeDecrees: [...liveDecrees, decree],
        },
      },
      'warn',
      `مرسوم العرّاب: أصدرت «عقوبة المجلس» ضد ${target.nameAr}! رُفعت عنه الحماية، مُسحت عروضه، ومُنحت حق ضربه بشرف (Casus Belli) لمدة 10 أيام!`,
      `Godfather Decree: Issued Commission Sanction on ${target.nameEn}! Protection stripped, wholesale wiped, and valid Casus Belli granted for 10 days!`
    );
    return recordLedger(next, {
      category: 'empire',
      kind: 'decree_sanction',
      cityId: target.cityId,
      cashDelta: -cfg.cost,
      titleAr: decree.titleAr,
      titleEn: decree.titleEn,
      detailAr: `رفع الحماية + Casus Belli 10 أيام • شرعية ${legitDelta}`,
      detailEn: `Protection stripped + 10d Casus Belli • Legitimacy ${legitDelta}`,
      severity: 'warn',
    });
  }

  return state;
}