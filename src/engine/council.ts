import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITIES } from '../data/commodities';
import { CouncilRival, CouncilState, GameState, GodfatherDecree } from './types';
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
      influence: 40,
      relation: -10,
      bribedForElection: false,
      lastActionAr: 'يحشد الأصوات في بروكلين.',
      lastActionEn: 'Rallying council votes in Brooklyn.',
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
    const baseQty = rival.archetype === 'whale' ? 45 : 20;
    const qty = Math.round(baseQty + r2.value * 30);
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

  // Trigger Manual Election Modal on Election Day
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

export function castElectionVote(state: GameState, candidateId: string): GameState {
  if (!state.council.electionPending || state.gameOver) return state;

  let rng = state.prngState;
  const playerNet = calculateNetWorth(state);

  const candidates = [
    {
      id: 'player',
      nameAr: 'أنت (الزعيم)',
      nameEn: 'You (Boss)',
      score: playerNet / 25000 + state.frontLevel * 8,
      votes: 0,
    },
    ...state.rivals.map((r) => ({
      id: r.id,
      nameAr: r.nameAr,
      nameEn: r.nameEn,
      score: r.netWorth / 25000 + r.influence * 0.5,
      votes: 0,
    })),
  ];

  // 1. Player casts manual vote
  const playerChoice = candidates.find((c) => c.id === candidateId) || candidates[0];
  playerChoice.votes += 1;

  // 2. Each of the 7 rivals votes realistically (no more Carlo sweep!)
  const nextRivals = state.rivals.map((voter) => {
    const r = nextRand(rng);
    rng = r.nextState;

    if (voter.bribedForElection || voter.relation >= 45) {
      candidates[0].votes += 1;
    } else if (r.value < 0.45) {
      // 45% chance rival votes for themselves
      const selfCand = candidates.find((c) => c.id === voter.id);
      if (selfCand) selfCand.votes += 1;
    } else if (r.value < 0.8) {
      // 35% chance rival forms a random coalition
      const rIdx = nextRand(rng);
      rng = rIdx.nextState;
      const randomRival =
        candidates[1 + Math.floor(rIdx.value * (candidates.length - 1))];
      if (randomRival) randomRival.votes += 1;
    } else {
      // 20% chance rival votes for highest-scoring rival
      const topRival = candidates.slice(1).sort((a, b) => b.score - a.score)[0];
      if (topRival) topRival.votes += 1;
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

  const nextCouncil: CouncilState = {
    ...state.council,
    godfatherId: winner.id,
    godfatherNameAr: winner.nameAr,
    godfatherNameEn: winner.nameEn,
    electionPending: false,
    nextElectionDay: state.day + state.council.electionInterval,
    lastElectionSummaryAr: `فاز ${winner.nameAr} بانتخابات العرّاب (${winner.votes} أصوات من 8)!`,
    lastElectionSummaryEn: `${winner.nameEn} won the Godfather Election (${winner.votes}/8 votes)!`,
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

export function lobbyRival(state: GameState, rivalId: string): GameState {
  const rival = state.rivals.find((r) => r.id === rivalId);
  if (!rival || state.gameOver || state.activeRaid) return state;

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
  targetRivalId?: string
): GameState {
  if (
    state.council.godfatherId !== 'player' ||
    state.day < state.council.decreeCooldownUntil ||
    state.gameOver ||
    state.activeRaid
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