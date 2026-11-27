import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITIES } from '../data/commodities';
import { GameState } from './types';
import { nextRand } from './prng';
import { applyTradeSaturation } from './market';

export function processRivalTurn(state: GameState): {
  nextRival: GameState['rival'];
  nextSaturation: GameState['saturation'];
  nextPrng: number;
  log: { type: 'rival'; ar: string; en: string } | null;
} {
  let rng = state.prngState;
  const r1 = nextRand(rng);
  rng = r1.nextState;

  const r2 = nextRand(rng);
  rng = r2.nextState;

  const r3 = nextRand(rng);
  rng = r3.nextState;

  const unlockedCities = CITIES.filter(
    (c) => c.unlockMinNetWorth <= Math.max(state.rival.netWorth, 30000)
  );
  const targetCity =
    unlockedCities[Math.floor(r1.value * unlockedCities.length)] || CITIES[2];
  const targetCommodity =
    COMMODITIES[Math.floor(r2.value * COMMODITIES.length)];

  // Marco either dumps stock (+saturation) or buys bulk (-saturation)
  const isDumping = r3.value > 0.45;
  const qty = Math.round(25 + r3.value * 55);
  const delta = isDumping ? qty : -qty;

  const nextSaturation = applyTradeSaturation(
    state.saturation,
    targetCity.id,
    targetCommodity.id,
    delta
  );

  const profitGain = Math.round(
    (state.rival.netWorth * 0.018 + 650) * (0.7 + r2.value * 0.8)
  );

  const cityNameAr = CITY_MAP[targetCity.id].nameAr;
  const cityNameEn = CITY_MAP[targetCity.id].nameEn;

  const lastActionAr = isDumping
    ? `أغرق سوق ${cityNameAr} بكمية من ${targetCommodity.nameAr}`
    : `سحب كمية ضخمة من ${targetCommodity.nameAr} من ${cityNameAr}`;

  const lastActionEn = isDumping
    ? `Dumped bulk ${targetCommodity.nameEn} in ${cityNameEn}`
    : `Bought out ${targetCommodity.nameEn} supply in ${cityNameEn}`;

  const sameCityClash = targetCity.id === state.cityId;
  const shouldLog = sameCityClash || r1.value < 0.28;

  return {
    nextRival: {
      ...state.rival,
      cityId: targetCity.id,
      netWorth: state.rival.netWorth + profitGain,
      truceDaysLeft: Math.max(0, state.rival.truceDaysLeft - 1),
      lastActionAr,
      lastActionEn,
    },
    nextSaturation,
    nextPrng: rng,
    log: shouldLog
      ? {
          type: 'rival',
          ar: sameCityClash
            ? `تصادم مباشر! ماركو ${lastActionAr} — الأسعار تأثرت فورًا.`
            : `رادار السوق: ماركو ${lastActionAr}.`,
          en: sameCityClash
            ? `Direct clash! Marco ${lastActionEn} — prices shifted immediately.`
            : `Market radar: Marco ${lastActionEn}.`,
        }
      : null,
  };
}