import { City, CityType, Commodity } from '../engine/types';

export const COMMODITIES: Commodity[] = [
  // Cannabis
  {
    id: 'weed',
    nameEn: 'Weed',
    nameAr: 'ماريجوانا',
    category: 'cannabis',
    basePrice: 45,
    weight: 1.5,
    heatFactor: 0.4,
    customsFactor: 0.7,
    volatility: 0.08,
    descAr: 'بداية آمنة برأس مال صغير، لكنها تقيلة في الشحن.',
    descEn: 'Safe starter product with low heat, but bulky to transport.',
  },
  {
    id: 'hashish',
    nameEn: 'Hashish',
    nameAr: 'حشيش',
    category: 'cannabis',
    basePrice: 75,
    weight: 1.0,
    heatFactor: 0.45,
    customsFactor: 0.75,
    volatility: 0.09,
    descAr: 'طلب مستقر في أوروبا والمدن الشعبية، وأرخص في المغرب.',
    descEn: 'Steady demand across Europe and local streets; cheapest in Morocco.',
  },
  {
    id: 'spice',
    nameEn: 'Spice',
    nameAr: 'سبايس',
    category: 'cannabis',
    basePrice: 24,
    weight: 0.6,
    heatFactor: 0.68,
    customsFactor: 0.55,
    volatility: 0.14,
    descAr: 'رخيص وخفيف وسريع التصريف بكميات ضخمة في الأحياء الشعبية ومعاقل الشارع.',
    descEn: 'Cheap, compact, and high-turnover in street districts and underworld ports.',
  },

  // Pharma
  {
    id: 'xanax',
    nameEn: 'Xanax',
    nameAr: 'زاناكس',
    category: 'pharma',
    basePrice: 110,
    weight: 0.4,
    heatFactor: 0.55,
    customsFactor: 0.5,
    volatility: 0.08,
    descAr: 'وزن خفيف جدًا وممتاز للتهريب عبر المطارات.',
    descEn: 'Ultra-lightweight pills, ideal for airport transit.',
  },
  {
    id: 'codeine',
    nameEn: 'Codeine',
    nameAr: 'كودايين',
    category: 'pharma',
    basePrice: 160,
    weight: 1.2,
    heatFactor: 0.6,
    customsFactor: 0.7,
    volatility: 0.09,
    descAr: 'طلب مرتفع في المدن الراقية وميامي وفيغاس.',
    descEn: 'High demand in luxury nightlife hubs like Miami and Vegas.',
  },
  {
    id: 'ketamine',
    nameEn: 'Ketamine',
    nameAr: 'كيتامين',
    category: 'pharma',
    basePrice: 320,
    weight: 0.6,
    heatFactor: 0.8,
    customsFactor: 0.85,
    volatility: 0.11,
    descAr: 'مطلوب بقوة في لندن وأوروبا مع هامش ربح ممتاز.',
    descEn: 'Strong European and London demand with solid profit margins.',
  },
  {
    id: 'oxycodone',
    nameEn: 'Oxycodone',
    nameAr: 'أوكسيكودون',
    category: 'pharma',
    basePrice: 480,
    weight: 0.4,
    heatFactor: 1.0,
    customsFactor: 0.75,
    volatility: 0.1,
    descAr: 'خفيف الوزن وسعره ناري في مانهاتن والمدن الغنية.',
    descEn: 'Compact and fetches top dollar in Manhattan and wealthy markets.',
  },

  // Hallucinogens
  {
    id: 'shrooms',
    nameEn: 'Shrooms',
    nameAr: 'ماشروم',
    category: 'hallucinogens',
    basePrice: 95,
    weight: 1.2,
    heatFactor: 0.5,
    customsFactor: 0.65,
    volatility: 0.11,
    descAr: 'آمن نسبيًا ويزدهر بيعه في مدن الترفيه.',
    descEn: 'Relatively low heat; sells well in entertainment cities.',
  },
  {
    id: 'pcp',
    nameEn: 'PCP',
    nameAr: 'بي سي بي',
    category: 'hallucinogens',
    basePrice: 290,
    weight: 0.8,
    heatFactor: 1.1,
    customsFactor: 0.85,
    volatility: 0.15,
    descAr: 'منبعه حدود تيجوانا ويحقق قفزات حادة في لاس فيغاس وخواريز.',
    descEn: 'Sourced cheap on the Tijuana border with wild spikes in Vegas & Juarez.',
  },
  {
    id: 'lsd',
    nameEn: 'LSD',
    nameAr: 'إل إس دي',
    category: 'hallucinogens',
    basePrice: 380,
    weight: 0.25,
    heatFactor: 0.75,
    customsFactor: 0.45,
    volatility: 0.12,
    descAr: 'ملك المطارات: وزن شبه معدوم وخطر جمارك أقل بكثير.',
    descEn: 'King of airports: negligible weight and drastically lower customs risk.',
  },
  {
    id: 'dmt',
    nameEn: 'DMT',
    nameAr: 'دي إم تي',
    category: 'hallucinogens',
    basePrice: 720,
    weight: 0.3,
    heatFactor: 0.95,
    customsFactor: 0.65,
    volatility: 0.14,
    descAr: 'نادر جدًا ووزنه خفيف وهامش ربحه ضخم في الأسواق الفاخرة.',
    descEn: 'Rare, lightweight, and commands massive margins in luxury cities.',
  },

  // Stimulants
  {
    id: 'speed',
    nameEn: 'Speed',
    nameAr: 'سبيد',
    category: 'stimulants',
    basePrice: 140,
    weight: 0.8,
    heatFactor: 0.85,
    customsFactor: 0.8,
    volatility: 0.1,
    descAr: 'منشط رخيص في شرق أوروبا وربحه ثابت.',
    descEn: 'Cheap to source in Eastern Europe with reliable margins.',
  },
  {
    id: 'captagon',
    nameEn: 'Captagon',
    nameAr: 'كبتاجون',
    category: 'stimulants',
    basePrice: 190,
    weight: 0.7,
    heatFactor: 0.9,
    customsFactor: 0.85,
    volatility: 0.11,
    descAr: 'مناسب لتجارة الجملة بكميات كبيرة عبر المواني.',
    descEn: 'Built for bulk port-to-port wholesale runs.',
  },
  {
    id: 'ecstasy',
    nameEn: 'Ecstasy',
    nameAr: 'إكستاسي',
    category: 'stimulants',
    basePrice: 240,
    weight: 0.5,
    heatFactor: 0.85,
    customsFactor: 0.75,
    volatility: 0.11,
    descAr: 'منبعه روتردام، ويتضاعف سعره في فيغاس ولندن.',
    descEn: 'Sourced cheap in Rotterdam; doubles in Vegas and London.',
  },
  {
    id: 'crack',
    nameEn: 'Crack',
    nameAr: 'كراك',
    category: 'stimulants',
    basePrice: 520,
    weight: 0.9,
    heatFactor: 1.45,
    customsFactor: 1.0,
    volatility: 0.12,
    descAr: 'سريع التصريف في الأحياء الشعبية لكنه يشعل الـ Heat.',
    descEn: 'Fast turnover in poor districts, but spikes police Heat aggressively.',
  },
  {
    id: 'meth',
    nameEn: 'Meth',
    nameAr: 'ميث',
    category: 'stimulants',
    basePrice: 950,
    weight: 1.0,
    heatFactor: 1.35,
    customsFactor: 1.15,
    volatility: 0.12,
    descAr: 'منبعه المكسيك وبراغ، ويحقق ثروات في طوكيو وأمريكا.',
    descEn: 'Sourced in Mexico and Prague; massive payouts in Tokyo and the US.',
  },
  {
    id: 'cocaine',
    nameEn: 'Cocaine',
    nameAr: 'كوكايين',
    category: 'stimulants',
    basePrice: 1650,
    weight: 1.0,
    heatFactor: 1.4,
    customsFactor: 1.25,
    volatility: 0.11,
    descAr: 'السلعة الذهبية: أرخص في ميديلين وأغلى في مانهاتن وطوكيو.',
    descEn: 'The gold standard: dirt cheap in Medellin, fortune in Manhattan & Tokyo.',
  },

  // Depressants
  {
    id: 'morphine',
    nameEn: 'Morphine',
    nameAr: 'مورفين',
    category: 'depressants',
    basePrice: 620,
    weight: 0.8,
    heatFactor: 1.05,
    customsFactor: 0.95,
    volatility: 0.09,
    descAr: 'سوق ثابت ومتوازن في أغلب المدن.',
    descEn: 'Stable pricing and predictable margins across most regions.',
  },
  {
    id: 'heroin',
    nameEn: 'Heroin',
    nameAr: 'هيروين',
    category: 'depressants',
    basePrice: 1350,
    weight: 1.0,
    heatFactor: 1.55,
    customsFactor: 1.35,
    volatility: 0.12,
    descAr: 'منبعه كابول والمكسيك، هامش ربح ضخم وخطر جمارك شرس.',
    descEn: 'Sourced in Kabul & Mexico; huge margins with brutal customs scrutiny.',
  },
  {
    id: 'fentanyl',
    nameEn: 'Fentanyl',
    nameAr: 'فينتانيل',
    category: 'depressants',
    basePrice: 3400,
    weight: 0.25,
    heatFactor: 2.2,
    customsFactor: 1.5,
    volatility: 0.15,
    descAr: 'سلعة الملايين والموت: وزن ريشة ومكسب خيالي، لكنه يستدعي الـ FBI فورًا!',
    descEn: 'Featherweight millions, but every deal rapidly triggers FBI attention.',
  },
];

export const COMMODITY_MAP: Record<string, Commodity> = Object.fromEntries(
  COMMODITIES.map((c) => [c.id, c])
);

export type CommodityVolumeTier =
  | 'mass_street'
  | 'street_bulk'
  | 'standard'
  | 'niche'
  | 'elite'
  | 'ultra_rare';

export interface CommodityVolumeProfile {
  tier: CommodityVolumeTier;
  liquidityMult: number;
}

/**
 * Realistic Street vs. Luxury/Boutique Volume Profiles across all 20 commodities:
 * - mass_street (Spice, Weed, Hashish): massive everyday street turnover
 * - street_bulk (Xanax, Captagon, Speed, Ecstasy, Crack): high-turnover bulk pills & street stimulants
 * - standard (Codeine, Shrooms, Ketamine, PCP, Morphine): mid-tier circulation
 * - niche (LSD): lightweight specialized market
 * - elite (Oxycodone, Meth, Heroin, Cocaine): concentrated high-value cartel trade
 * - ultra_rare (DMT, Fentanyl): boutique rare / micro-dosed ultra-lethal supply
 */
export const COMMODITY_VOLUME_PROFILES: Record<string, CommodityVolumeProfile> = {
  spice:     { tier: 'mass_street', liquidityMult: 1.65 },
  weed:      { tier: 'mass_street', liquidityMult: 1.55 },
  hashish:   { tier: 'mass_street', liquidityMult: 1.35 },
  xanax:     { tier: 'street_bulk', liquidityMult: 1.3 },
  captagon:  { tier: 'street_bulk', liquidityMult: 1.35 },
  speed:     { tier: 'street_bulk', liquidityMult: 1.2 },
  ecstasy:   { tier: 'street_bulk', liquidityMult: 1.15 },
  crack:     { tier: 'street_bulk', liquidityMult: 1.25 },
  codeine:   { tier: 'standard',    liquidityMult: 1.05 },
  shrooms:   { tier: 'standard',    liquidityMult: 0.95 },
  ketamine:  { tier: 'standard',    liquidityMult: 0.95 },
  pcp:       { tier: 'standard',    liquidityMult: 0.85 },
  morphine:  { tier: 'standard',    liquidityMult: 0.85 },
  oxycodone: { tier: 'elite',       liquidityMult: 0.8 },
  lsd:       { tier: 'niche',       liquidityMult: 0.68 },
  meth:      { tier: 'elite',       liquidityMult: 0.82 },
  heroin:    { tier: 'elite',       liquidityMult: 0.78 },
  cocaine:   { tier: 'elite',       liquidityMult: 0.85 },
  dmt:       { tier: 'ultra_rare',  liquidityMult: 0.48 },
  fentanyl:  { tier: 'ultra_rare',  liquidityMult: 0.42 },
};

/**
 * Computes realistic base unit volume per city capacity unit, combining:
 * 1. Unclamped price elasticity `(basePrice / 45)^0.72` (floored at 0.60 so $24 Spice out-volumes $45 Weed)
 * 2. Commodity market-segment liquidity (mass_street vs. elite/ultra_rare)
 * 3. City socioeconomic demographics (poor districts favor mass_street; luxury hubs & Manhattan favor elite/rare)
 */
export function getCommodityCityVolumeScale(
  commodityId: string,
  cityId: string,
  cityType: CityType,
  side: 'stock' | 'demand'
): number {
  const item = COMMODITY_MAP[commodityId];
  const basePrice = item?.basePrice ?? 100;
  const profile = COMMODITY_VOLUME_PROFILES[commodityId] ?? {
    tier: 'standard' as CommodityVolumeTier,
    liquidityMult: 1.0,
  };

  const priceDivisor = Math.pow(Math.max(0.6, basePrice / 45), 0.72);
  let demoMult = 1.0;

  // Manhattan is a high-income local district; Bronx & Local Docks are working-class street markets
  const isWealthyHub =
    cityType === 'luxury' || cityType === 'haven' || cityId === 'manhattan';
  const isWorkingClassLocal = cityType === 'local' && cityId !== 'manhattan';

  if (isWorkingClassLocal) {
    if (profile.tier === 'mass_street' || profile.tier === 'street_bulk') {
      demoMult = 1.2;
    } else if (profile.tier === 'elite' || profile.tier === 'ultra_rare') {
      demoMult = 0.75;
    }
  } else if (isWealthyHub) {
    if (profile.tier === 'elite' || profile.tier === 'ultra_rare') {
      demoMult = side === 'demand' ? 1.25 : 0.9;
    } else if (profile.tier === 'mass_street') {
      demoMult = 0.85;
    }
  }

  return (profile.liquidityMult * demoMult) / priceDivisor;
}

/**
 * Single Source of Truth for socioeconomic & geographic city price multiplier:
 * - Explicit city specialties always apply verbatim (giving each hub an authentic world #1 niche).
 * - Non-specialty cheap street items (Spice, Crack, Mass-Street Cannabis) trade at a realistic
 *   socioeconomic discount in ultra-wealthy hubs (Tokyo, Dubai, Zurich, Manhattan, etc.).
 */
export function getCommodityCityPriceMult(
  city: Pick<City, 'id' | 'type' | 'basePriceMult' | 'specialties'>,
  commodityId: string
): number {
  if (commodityId in city.specialties) {
    return city.specialties[commodityId];
  }
  let mult = city.basePriceMult;
  const isWealthyHub =
    city.type === 'luxury' || city.type === 'haven' || city.id === 'manhattan';
  if (isWealthyHub) {
    const tier = COMMODITY_VOLUME_PROFILES[commodityId]?.tier;
    if (commodityId === 'spice' || commodityId === 'crack') {
      mult *= 0.78;
    } else if (tier === 'mass_street') {
      mult *= 0.86;
    }
  }
  return Number(mult.toFixed(3));
}

/**
 * Effective daily market size (in units) for a specific commodity inside a specific city.
 * Anchors Saturation, Thirst, and Heat 3.0 volume-shock to each item's REAL market scale
 * (e.g., ~11u for Tokyo Fentanyl vs ~450u for Tokyo Weed) so rare drugs cannot silently flood cities.
 */
export function getEffectiveItemMarketCap(
  city: Pick<City, 'id' | 'type' | 'marketCapacity' | 'basePriceMult' | 'specialties'>,
  commodityId: string,
  side: 'stock' | 'demand' = 'demand'
): number {
  const scale = getCommodityCityVolumeScale(commodityId, city.id, city.type, side);
  const cm = getCommodityCityPriceMult(city, commodityId);
  const affinity =
    side === 'demand'
      ? cm >= 1.35
        ? 1.45
        : cm <= 0.72
        ? 0.5
        : 1.0
      : cm <= 0.72
      ? 1.55
      : cm >= 1.4
      ? 0.55
      : 1.0;
  return Math.max(8, Math.round(city.marketCapacity * scale * affinity));
}