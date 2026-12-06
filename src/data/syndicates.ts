import { AssetTypeId, RivalArchetype } from '../engine/types';

export const DON_MEMBERSHIP_REQUIREMENTS = {
  minNetWorth: 250_000,
  minFirepower: 150,
  minAssets: 1,
  minSurvivalDays: 15,
  gracePeriodDays: 14,
  rejectionCooldownDays: 15,
  petitionLifetimeDays: 5,
  /** Allows up to 8 active AI Dons (7 originals + 1 promoted Rising Crew) while preventing roster bloat */
  maxActiveDons: 8,
  maxRisingCrews: 4,
} as const;

export const SPONSORSHIP_CONFIG = {
  sponsorCost: 35_000,
  minPatronNetWorth: 80_000,
  crewCashGrant: 25_000,
  crewFirepowerBoost: 30,
  crewEnforcersBoost: 2,
  initialLoyalty: 75,
  initialAmbition: 20,
  tributeRates: [0.05, 0.12, 0.22] as const,
  betrayalWarningAmbition: 65,
  betrayalWarningLoyalty: 42,
  betrayalTriggerAmbition: 80,
  betrayalTriggerLoyalty: 25,
} as const;

export interface ReserveSyndicateSpec {
  id: string;
  nameAr: string;
  nameEn: string;
  roleAr: string;
  roleEn: string;
  archetype: RivalArchetype;
  homeCityId: string;
  specialtyCommodities: string[];
  preferredBlueprint: AssetTypeId;
  startCash: number;
  startFirepower: number;
  startEnforcers: number;
  startUnderworldScore: number;
  introAr: string;
  introEn: string;
}

export const RESERVE_SYNDICATES: ReserveSyndicateSpec[] = [
  {
    id: 'tariq_rif',
    nameAr: 'طارق الجبلي (بارون الريف)',
    nameEn: 'Tariq of the Rif',
    roleAr: 'عصابة صاعدة تحكم مزارع القنب وخطوط المتوسط',
    roleEn: 'Rising mountain crew scaling cannabis & Mediterranean routes',
    archetype: 'smuggler',
    homeCityId: 'chefchaouen',
    specialtyCommodities: ['hashish', 'weed', 'shrooms'],
    preferredBlueprint: 'cannabis_estate',
    startCash: 48_000,
    startFirepower: 55,
    startEnforcers: 3,
    startUnderworldScore: 140,
    introAr: 'توحّدت عصابة الريف بقيادة طارق الجبلي لانتزاع طرق الحشيش في المتوسط.',
    introEn: 'Tariq of the Rif united local mountain growers to contest Mediterranean hashish routes.',
  },
  {
    id: 'hendrik_antwerp',
    nameAr: 'هندريك فان ديك (قبطان أنتويرب)',
    nameEn: 'Captain Hendrik',
    roleAr: 'ضابط ميناء سابق يدير شبكة حاويات وتهريب كوكايين',
    roleEn: 'Corrupt ex-port captain running Antwerp container rings',
    archetype: 'whale',
    homeCityId: 'antwerp',
    specialtyCommodities: ['cocaine', 'ketamine', 'captagon'],
    preferredBlueprint: 'cocaine_refinery',
    startCash: 62_000,
    startFirepower: 68,
    startEnforcers: 4,
    startUnderworldScore: 80,
    introAr: 'قبطان أنتويرب السابق هندريك يفتح خطوط حاويات سوداء عبر شمال أوروبا.',
    introEn: 'Ex-port captain Hendrik is building a shadow container crew inside Antwerp.',
  },
  {
    id: 'cuervo_juarez',
    nameAr: 'إل كويرفو (ذئب خواريز)',
    nameEn: 'El Cuervo',
    roleAr: 'عصابة حدودية شرسة للمنشطات والتهريب المسلّح',
    roleEn: 'Aggressive border crew trafficking stimulants & heavy arms',
    archetype: 'enforcer',
    homeCityId: 'juarez',
    specialtyCommodities: ['meth', 'pcp', 'spice'],
    preferredBlueprint: 'synthetic_lab',
    startCash: 54_000,
    startFirepower: 82,
    startEnforcers: 5,
    startUnderworldScore: -240,
    introAr: 'برزت عصابة «إل كويرفو» على حدود خواريز بقوة نارية متنامية.',
    introEn: 'El Cuervo’s heavily armed border crew is carving out territory in Ciudad Juarez.',
  },
  {
    id: 'luca_zurich',
    nameAr: 'لوكا موريتي (مصرفي الظل)',
    nameEn: 'Luca Moretti',
    roleAr: 'مموّل صاعد يدير تسريب أدوية فاخرة وغسيل أموال',
    roleEn: 'Rising shadow banker specializing in luxury pharma & laundering',
    archetype: 'ghost',
    homeCityId: 'zurich',
    specialtyCommodities: ['oxycodone', 'xanax', 'dmt'],
    preferredBlueprint: 'pharma_diversion',
    startCash: 70_000,
    startFirepower: 45,
    startEnforcers: 2,
    startUnderworldScore: 220,
    introAr: 'مصرفي الظل لوكا موريتي يؤسس شبكة دوائية ومالية في زيورخ.',
    introEn: 'Shadow financier Luca Moretti is assembling a discreet pharma syndicate in Zurich.',
  },
  {
    id: 'nadia_bosphorus',
    nameAr: 'نادية الشامي (سيدة البوسفور)',
    nameEn: 'Nadia of the Bosphorus',
    roleAr: 'شبكة عبور آسيوية أوروبية للأفيونيات والكبتاجون',
    roleEn: 'Eurasia transit queen running opiates & Captagon through Istanbul',
    archetype: 'shark',
    homeCityId: 'istanbul',
    specialtyCommodities: ['heroin', 'morphine', 'captagon'],
    preferredBlueprint: 'poppy_complex',
    startCash: 58_000,
    startFirepower: 64,
    startEnforcers: 4,
    startUnderworldScore: 110,
    introAr: 'شبكة «سيدة البوسفور» تبدأ بسط سيطرتها على مضيق إسطنبول.',
    introEn: 'Nadia of the Bosphorus has launched an ambitious transit crew across Istanbul Strait.',
  },
  {
    id: 'kenji_yakuza',
    nameAr: 'كينجي تاكاهاشي (المنشق)',
    nameEn: 'Kenji Takahashi',
    roleAr: 'فصيل ياكوزا منشق متخصص في السلع التخليقية الفائقة',
    roleEn: 'Splinter Yakuza faction targeting apex synthetics in Tokyo',
    archetype: 'chemist',
    homeCityId: 'tokyo',
    specialtyCommodities: ['fentanyl', 'meth', 'lsd'],
    preferredBlueprint: 'synthetic_lab',
    startCash: 75_000,
    startFirepower: 78,
    startEnforcers: 4,
    startUnderworldScore: -160,
    introAr: 'انشق كينجي تاكاهاشي ليؤسس فصيلاً تخليقيًا جديدًا في أزقة طوكيو.',
    introEn: 'Kenji Takahashi broke away to launch a high-tech synthetic crew in Tokyo.',
  },
];

export const RESERVE_SYNDICATE_MAP: Record<string, ReserveSyndicateSpec> = Object.fromEntries(
  RESERVE_SYNDICATES.map((s) => [s.id, s])
);

export const ARCHETYPE_DEFAULT_BLUEPRINT: Record<RivalArchetype, AssetTypeId> = {
  whale: 'cocaine_refinery',
  ghost: 'cannabis_estate',
  chemist: 'synthetic_lab',
  smuggler: 'cocaine_refinery',
  enforcer: 'pharma_diversion',
  snitch: 'cannabis_estate',
  shark: 'poppy_complex',
};
