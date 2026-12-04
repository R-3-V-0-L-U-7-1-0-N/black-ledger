import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITIES } from '../data/commodities';
import { getParamilitaryCouncilInfluence } from '../data/upgrades';
import {
  AutoVoteMode,
  CouncilRival,
  CouncilState,
  DifficultyLevel,
  ElectionCandidate,
  GameState,
  GodfatherDecree,
} from './types';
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
      nameAr: 'ماركو (الحوت)',
      nameEn: 'Marco the Whale',
      roleAr: 'صانع سوق ضخم يسيطر على الميناء المحلي',
      roleEn: 'Bulk market maker controlling Local Docks',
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
      nameAr: 'فيكتور (الشبح)',
      nameEn: 'Viktor the Ghost',
      roleAr: 'خبير غسيل وإمداد قنب من الشفشاون',
      roleEn: 'Stealthy laundering & cannabis supplier',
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
      nameAr: 'إيلينا (الكيميائية)',
      nameEn: 'Elena the Chemist',
      roleAr: 'مُصنّعة المنشطات والمهلوسات عالية النقاء',
      roleEn: 'High-purity synth & luxury chemist',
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
      nameAr: 'سالم (المهرّب)',
      nameEn: 'Salem the Smuggler',
      roleAr: 'مهرب خطوط ميديلين وميامي السريع',
      roleEn: 'Fast Medellin-to-Miami corridor runner',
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
      nameAr: 'دون كارلو (السياسي)',
      nameEn: 'Don Carlo',
      roleAr: 'نفوذ سياسي عالٍ وشبكة أدوية فاخرة',
      roleEn: 'High political influence & pharma syndicate',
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
      nameAr: 'رايفن (الوشّاي)',
      nameEn: 'Raven the Snitch',
      roleAr: 'يستهدف المتصدرين ببلاغات للشرطة',
      roleEn: 'Tips off cops on market leaders',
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
      nameAr: 'يوكي (المقرضة)',
      nameEn: 'Yuki the Shark',
      roleAr: 'ممولة خطوط آسيا والأفيونيات الثقيلة',
      roleEn: 'Asian corridor & heavy opiates financier',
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
    godfatherNameAr: 'دون كارلو (السياسي)',
    godfatherNameEn: 'Don Carlo',
    nextElectionDay: ELECTION_CYCLE_DAYS,
    electionInterval: ELECTION_CYCLE_DAYS,
    electionPending: false,
    decreeCooldownUntil: 1,
    marketTaxActiveUntil: 0,
    autoVoteMode: 'manual',
    electionDeadlineTs: null,
    lastElectionSummaryAr: `دون كارلو يترأس المجلس حاليًا. الانتخابات شهرية (كل ${ELECTION_CYCLE_DAYS} يوم).`,
    lastElectionSummaryEn: `Don Carlo currently leads the Council. Elections are monthly (every ${ELECTION_CYCLE_DAYS} days).`,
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
  logs: { type: 'rival' | 'info' | 'warn' | 'success'; ar: string; en: string }[];
} {
  let rng = state.prngState;
  let nextSaturation = state.saturation;
  let nextThirst = state.thirst || {};
  let dirtyCashDelta = 0;
  let heatDelta = 0;
  const logs: { type: 'rival' | 'info' | 'warn' | 'success'; ar: string; en: string }[] = [];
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
        ar: `رايفن (الوشّاي) سرّب معلومات عنك للشرطة! (+6% Heat)`,
        en: `Raven the Snitch tipped off the police on you! (+6% Heat)`,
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

  const nextCouncil: CouncilState = {
    ...state.council,
    electionInterval: ELECTION_CYCLE_DAYS,
  };

  if (
    nextCouncil.godfatherId === actorId &&
    state.day <= nextCouncil.marketTaxActiveUntil
  ) {
    const totalRivalWealth = nextRivals.reduce((s, r) => s + r.netWorth, 0);
    const tribute = Math.min(25000, Math.round(totalRivalWealth * 0.008));
    dirtyCashDelta += tribute;
  }

  if (state.day >= nextCouncil.nextElectionDay && !nextCouncil.electionPending) {
    nextCouncil.electionPending = true;
    nextCouncil.electionDeadlineTs = Date.now() + ELECTION_WINDOW_SECONDS * 1000;
    logs.push({
      type: 'info',
      ar: `حان موعد انتخابات مجلس العرّاب الشهرية (${ELECTION_WINDOW_SECONDS} ثوانٍ للتصويت)!`,
      en: `Monthly Godfather Election Day (${ELECTION_WINDOW_SECONDS}s voting window)!`,
    });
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
    const paid = spendCash(state, cost);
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
    const paid = spendCash(state, cost);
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

    const struck = awardReputation(
      appendLog(
        {
          ...paid,
          rivals: nextRivals,
          thirst: nextThirst,
          wholesaleListings: nextListings,
          council: { ...paid.council, decreeCooldownUntil: nextCooldown },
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