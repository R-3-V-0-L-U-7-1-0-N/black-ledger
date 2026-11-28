import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITIES } from '../data/commodities';
import {
  CouncilRival,
  CouncilState,
  ElectionCandidate,
  GameState,
  GodfatherDecree,
} from './types';
import { nextRand } from './prng';
import { applyTradeSaturation } from './market';
import { appendLog, calculateNetWorth, spendCash } from './turnProcessor';

export function createInitialRivals(): CouncilRival[] {
  return [
    {
      id: 'marco',
      nameAr: 'ماركو (الحوت)',
      nameEn: 'Marco the Whale',
      roleAr: 'مضارب ضخم يقلب السوق',
      roleEn: 'Bulk market manipulator',
      archetype: 'whale',
      cityId: 'local_docks',
      netWorth: 18000,
      influence: 25,
      relation: 0,
      bribedForElection: false,
      lastActionAr: 'يتحرك في الميناء المحلي.',
      lastActionEn: 'Operating at the Local Docks.',
    },
    {
      id: 'viktor',
      nameAr: 'فيكتور (الشبح)',
      nameEn: 'Viktor the Ghost',
      roleAr: 'حذر وخبير غسيل أموال',
      roleEn: 'Stealthy laundering expert',
      archetype: 'ghost',
      cityId: 'bronx',
      netWorth: 15000,
      influence: 20,
      relation: 5,
      bribedForElection: false,
      lastActionAr: 'يراقب السوق بصمت.',
      lastActionEn: 'Watching the market quietly.',
    },
    {
      id: 'elena',
      nameAr: 'إيلينا (الكيميائية)',
      nameEn: 'Elena the Chemist',
      roleAr: 'محتكِرة السلع الفاخرة',
      roleEn: 'Luxury commodity specialist',
      archetype: 'chemist',
      cityId: 'manhattan',
      netWorth: 22000,
      influence: 22,
      relation: -5,
      bribedForElection: false,
      lastActionAr: 'تجهّز شحنة فاخرة في مانهاتن.',
      lastActionEn: 'Preparing luxury stock in Manhattan.',
    },
    {
      id: 'salem',
      nameAr: 'سالم (المهرّب)',
      nameEn: 'Salem the Smuggler',
      roleAr: 'سريع التنقل بين المدن',
      roleEn: 'Fast cross-city smuggler',
      archetype: 'smuggler',
      cityId: 'miami',
      netWorth: 14000,
      influence: 15,
      relation: 10,
      bribedForElection: false,
      lastActionAr: 'يجهز مسار تهريب جديد.',
      lastActionEn: 'Setting up a new smuggling route.',
    },
    {
      id: 'carlo',
      nameAr: 'دون كارلو (السياسي)',
      nameEn: 'Don Carlo',
      roleAr: 'نفوذ سياسي عالٍ في المجلس',
      roleEn: 'High political influence in Council',
      archetype: 'enforcer',
      cityId: 'brooklyn',
      netWorth: 25000,
      influence: 35,
      relation: -10,
      bribedForElection: false,
      lastActionAr: 'يحشد الأصوات في السوق.',
      lastActionEn: 'Rallying council votes.',
    },
    {
      id: 'raven',
      nameAr: 'رايفن (الوشّاي)',
      nameEn: 'Raven the Snitch',
      roleAr: 'يستهدف المتصدرين ببلاغات للشرطة',
      roleEn: 'Tips off cops on market leaders',
      archetype: 'snitch',
      cityId: 'queens',
      netWorth: 11000,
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
      roleAr: 'بنكية تستغل أزمات السوق',
      roleEn: 'Financier profiting from crises',
      archetype: 'shark',
      cityId: 'manhattan',
      netWorth: 20000,
      influence: 28,
      relation: 0,
      bribedForElection: false,
      lastActionAr: 'تستثمر في أزمات السيولة.',
      lastActionEn: 'Financing underground deals.',
    },
  ];
}

export function createInitialCouncil(): CouncilState {
  return {
    godfatherId: 'carlo',
    godfatherNameAr: 'دون كارلو (السياسي)',
    godfatherNameEn: 'Don Carlo',
    nextElectionDay: 15,
    electionInterval: 15,
    electionPending: false,
    decreeCooldownUntil: 1,
    marketTaxActiveUntil: 0,
    lastElectionSummaryAr: 'دون كارلو يترأس المجلس حاليًا. أول انتخابات في اليوم 15.',
    lastElectionSummaryEn: 'Don Carlo currently leads the Council. First election on Day 15.',
  };
}

export function processRivalsAndCouncilTurn(state: GameState): {
  nextRivals: CouncilRival[];
  nextCouncil: CouncilState;
  nextSaturation: GameState['saturation'];
  nextPrng: number;
  dirtyCashDelta: number;
  heatDelta: number;
  logs: { type: 'rival' | 'info' | 'warn' | 'success'; ar: string; en: string }[];
} {
  let rng = state.prngState;
  let nextSaturation = state.saturation;
  let dirtyCashDelta = 0;
  let heatDelta = 0;
  const logs: { type: 'rival' | 'info' | 'warn' | 'success'; ar: string; en: string }[] = [];

  const nextRivals = state.rivals.map((rival) => {
    const r1 = nextRand(rng);
    rng = r1.nextState;
    const r2 = nextRand(rng);
    rng = r2.nextState;
    const r3 = nextRand(rng);
    rng = r3.nextState;

    if (r1.value > 0.42) {
      const passive = Math.round(rival.netWorth * 0.006 + 200);
      return { ...rival, netWorth: rival.netWorth + passive };
    }

    const unlocked = CITIES.filter(
      (c) => c.unlockMinNetWorth <= Math.max(rival.netWorth, 30000)
    );
    const targetCity =
      unlocked[Math.floor(r2.value * unlocked.length)] || CITIES[0];
    const targetCommodity =
      COMMODITIES[Math.floor(r3.value * COMMODITIES.length)];

    const isDumping = r3.value > 0.48;
    const baseQty = rival.archetype === 'whale' ? 40 : 18;
    const qty = Math.round(baseQty + r2.value * 25);
    const delta = isDumping ? qty : -qty;

    nextSaturation = applyTradeSaturation(
      nextSaturation,
      targetCity.id,
      targetCommodity.id,
      delta
    );

    const growthRate =
      rival.archetype === 'whale' ? 0.02 : rival.archetype === 'shark' ? 0.018 : 0.014;
    const profit = Math.round((rival.netWorth * growthRate + 450) * (0.7 + r1.value * 0.7));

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

    if (rival.archetype === 'snitch' && r2.value < 0.08 && calculateNetWorth(state) > 100000) {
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
      netWorth: rival.netWorth + profit,
      lastActionAr,
      lastActionEn,
    };
  });

  let nextCouncil = { ...state.council };
  if (
    nextCouncil.godfatherId === 'player' &&
    state.day <= nextCouncil.marketTaxActiveUntil
  ) {
    const totalRivalWealth = nextRivals.reduce((s, r) => s + r.netWorth, 0);
    const tribute = Math.min(25000, Math.round(totalRivalWealth * 0.008));
    dirtyCashDelta += tribute;
  }

  if (state.day >= nextCouncil.nextElectionDay && !nextCouncil.electionPending) {
    nextCouncil.electionPending = true;
    logs.push({
      type: 'info',
      ar: 'حان موعد انتخابات مجلس العرّاب! أدلِ بصوتك الآن.',
      en: 'Godfather Council Election Day! Cast your vote now.',
    });
  }

  return {
    nextRivals,
    nextCouncil,
    nextSaturation,
    nextPrng: rng,
    dirtyCashDelta,
    heatDelta,
    logs,
  };
}

/**
 * Helper: Weighted random pick for a bot voter so bots organically vote for
 * wealthy/influential human players OR rivals instead of ignoring players.
 */
function pickBotVoteTarget(
  voter: CouncilRival,
  candidates: { id: string; isHuman: boolean; score: number }[],
  rngState: number
): { targetId: string; nextPrng: number } {
  let rng = rngState;

  // Build positive weights for each candidate
  const weighted = candidates.map((c) => {
    let w = Math.max(2, c.score);
    if (c.id === voter.id) {
      // Bots have ambition to vote for themselves, moderated so coalitions form
      w *= 1.35;
    } else if (c.isHuman) {
      // Factor in voter's relation with humans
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

  const candidates = [
    {
      id: 'player',
      nameAr: 'أنت (الزعيم)',
      nameEn: 'You (Boss)',
      isHuman: true,
      score: Math.max(5, Math.sqrt(Math.max(0, playerNet)) / 8 + state.frontLevel * 12),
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

  // 1. Player casts manual vote
  const playerChoice = candidates.find((c) => c.id === candidateId) || candidates[0];
  playerChoice.votes += 1;

  // 2. Each of the 7 rivals votes organically (can vote for player even without bribe!)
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
    nextElectionDay: state.day + state.council.electionInterval,
    lastElectionSummaryAr: `فاز ${winner.nameAr} بانتخابات العرّاب (${winner.votes} أصوات من ${totalVoters})!`,
    lastElectionSummaryEn: `${winner.nameEn} won the Godfather Election (${winner.votes}/${totalVoters} votes)!`,
  };

  return appendLog(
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
}

/**
 * Shared Multiplayer Election Resolver (for server/index.ts):
 * Combines all human votes (can vote for themselves, each other, or bots)
 * with organic + bribed votes from the 7 Council bots.
 */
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
  }[],
  humanVotes: Record<string, string>, // voterSocketId -> candidateId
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
      influence: 15 + p.frontLevel * 10,
      score: Math.max(6, Math.sqrt(Math.max(0, p.netWorth)) / 8 + p.frontLevel * 12),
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

  // 1. Tally human votes
  for (const p of humanPlayers) {
    const chosenId = humanVotes[p.socketId] || p.socketId;
    const target = candidates.find((c) => c.id === chosenId) || candidates[0];
    if (target) target.votes += 1;
  }

  // 2. Tally bot votes (check if any human bribed this bot, else organic weighted vote)
  const nextRivals = rivals.map((bot) => {
    const bribers = humanPlayers.filter((p) => p.bribedRivalIds.includes(bot.id));
    if (bribers.length > 0) {
      // If multiple humans bribed same bot, bot sides with wealthiest briber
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
    nextElectionDay: day + council.electionInterval,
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

export function lobbyRival(state: GameState, rivalId: string): GameState {
  const rival = state.rivals.find((r) => r.id === rivalId);
  if (!rival || state.gameOver || state.activeRaid || state.activeTrial) return state;

  const cost = Math.max(3000, Math.round(rival.netWorth * 0.12));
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

  return appendLog(
    { ...paid, rivals: nextRivals },
    'success',
    `دفعت رشوة سياسية ($${cost.toLocaleString()}) لـ ${rival.nameAr} — ضمنت صوته في الانتخابات القادمة!`,
    `Lobbied ${rival.nameEn} ($${cost.toLocaleString()}) — secured their vote for the next election!`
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
    state.activeTrial
  ) {
    return state;
  }

  const nextCooldown = state.day + 3;

  if (decree === 'market_tax') {
    const nextRivals = state.rivals.map((r) => ({
      ...r,
      relation: Math.max(-100, r.relation - 15),
    }));
    return appendLog(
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
  }

  if (decree === 'bribe_precinct') {
    const cost = 8000;
    const paid = spendCash(state, cost);
    if (!paid) return state;
    return appendLog(
      {
        ...paid,
        heat: Math.max(0, Math.round((paid.heat - 25) * 10) / 10),
        council: { ...paid.council, decreeCooldownUntil: nextCooldown },
      },
      'success',
      'قرار العرّاب: رشوة قسم الشرطة خفّضت الـ Heat بنسبة 25% فورًا.',
      'Godfather Decree: Bribed the precinct — Heat dropped by 25%.'
    );
  }

  if (decree === 'martial_law') {
    const nextRivals = state.rivals.map((r) => ({
      ...r,
      relation: Math.max(-100, r.relation - 25),
    }));
    return appendLog(
      {
        ...state,
        heat: Math.min(100, state.heat + 20),
        rivals: nextRivals,
        council: {
          ...state.council,
          decreeCooldownUntil: nextCooldown,
          nextElectionDay: state.council.nextElectionDay + 5,
        },
      },
      'warn',
      'قرار العرّاب: أعلنت الأحكام العرفية وأجّلت الانتخابات 5 أيام (+20% Heat وغضب في المجلس).',
      'Godfather Decree: Declared Martial Law — delayed elections by 5 days (+20% Heat).'
    );
  }

  if (decree === 'fbi_tipoff' && targetRivalId) {
    const target = state.rivals.find((r) => r.id === targetRivalId);
    if (!target) return state;
    const cost = 10000;
    const paid = spendCash(state, cost);
    if (!paid) return state;

    const nextRivals = paid.rivals.map((r) =>
      r.id === targetRivalId
        ? {
            ...r,
            netWorth: Math.max(5000, Math.round(r.netWorth * 0.82)),
            relation: -100,
            bribedForElection: false,
            lastActionAr: 'تعرّض لمداهمة FBI بتوجيه من العرّاب!',
            lastActionEn: 'Hit by an FBI raid ordered by the Godfather!',
          }
        : r
    );

    return appendLog(
      {
        ...paid,
        rivals: nextRivals,
        council: { ...paid.council, decreeCooldownUntil: nextCooldown },
      },
      'warn',
      `قرار العرّاب: وجّهت مداهمة FBI ضد ${target.nameAr} وخسّرته 18% من ثروته!`,
      `Godfather Decree: Ordered FBI raid on ${target.nameEn} (-18% net worth)!`
    );
  }

  return state;
}