export type CosmeticTier = 'free' | 'earned' | 'premium';
export type AchievementCategory = 'economy' | 'law' | 'mafia' | 'ironman';

export interface ProfileAvatarItem {
  id: string;
  tier: CosmeticTier;
  nameAr: string;
  nameEn: string;
  subtitleAr: string;
  subtitleEn: string;
  accentHex: string;
  secondaryHex: string;
  requiredAchievementId?: string;
  skuId?: string;
  priceLabel?: string;
}

export interface ProfileTitleItem {
  id: string;
  tier: CosmeticTier;
  labelAr: string;
  labelEn: string;
  colorClass: string;
  requiredAchievementId?: string;
  skuId?: string;
  priceLabel?: string;
}

export interface ProfileFrameItem {
  id: string;
  tier: CosmeticTier;
  nameAr: string;
  nameEn: string;
  ringClass: string;
  requiredAchievementId?: string;
  skuId?: string;
  priceLabel?: string;
}

export interface ProfileAchievementDef {
  id: string;
  category: AchievementCategory;
  xpReward: number;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  platformKey: string;
}

export const PROFILE_AVATARS: readonly ProfileAvatarItem[] = [
  {
    id: 'noir_fedora',
    tier: 'free',
    nameAr: 'سمسار الظل',
    nameEn: 'Noir Broker',
    subtitleAr: 'مبتدئ كلاسيكي',
    subtitleEn: 'Classic Starter',
    accentHex: '#f5b942',
    secondaryHex: '#3f3f46',
  },
  {
    id: 'shadow_syndicate',
    tier: 'free',
    nameAr: 'شبح الشارع',
    nameEn: 'Street Ghost',
    subtitleAr: 'مبتدئ كلاسيكي',
    subtitleEn: 'Classic Starter',
    accentHex: '#38bdf8',
    secondaryHex: '#1e293b',
  },
  {
    id: 'crimson_ledger',
    tier: 'free',
    nameAr: 'محاسب السجل',
    nameEn: 'Night Accountant',
    subtitleAr: 'مبتدئ كلاسيكي',
    subtitleEn: 'Classic Starter',
    accentHex: '#e63946',
    secondaryHex: '#3b1118',
  },
  {
    id: 'cyber_skull',
    tier: 'free',
    nameAr: 'عميل النيون',
    nameEn: 'Neon Operator',
    subtitleAr: 'مبتدئ نيون',
    subtitleEn: 'Neon Starter',
    accentHex: '#2dd4bf',
    secondaryHex: '#0f2d2e',
  },
  {
    id: 'ironman_crest',
    tier: 'earned',
    nameAr: 'درع الأيرون مان',
    nameEn: 'Ironman Shield',
    subtitleAr: 'يُفتح بإنجاز أيرون مان صافي',
    subtitleEn: 'Unlock via Pure Ironman Seal',
    accentHex: '#10b981',
    secondaryHex: '#064e3b',
    requiredAchievementId: 'pure_ironman_seal',
  },
  {
    id: 'godfather_crown',
    tier: 'earned',
    nameAr: 'تاج العرّاب',
    nameEn: 'Commission Crown',
    subtitleAr: 'يُفتح بالفوز بانتخابات العرّاب',
    subtitleEn: 'Unlock by Winning Godfather Election',
    accentHex: '#fbbf24',
    secondaryHex: '#78350f',
    requiredAchievementId: 'godfather_chair',
  },
  {
    id: 'obsidian_kingpin',
    tier: 'premium',
    nameAr: 'زعيم الأوبسيديان',
    nameEn: 'Obsidian Kingpin',
    subtitleAr: 'بورتريه فاخر — حزمة المتجر',
    subtitleEn: 'Premium Portrait — Store Pack',
    accentHex: '#e63946',
    secondaryHex: '#29b6f6',
    skuId: 'bl_avatar_obsidian_kingpin',
    priceLabel: '$1.99',
  },
  {
    id: 'velvet_don',
    tier: 'premium',
    nameAr: 'العرّاب المخملي',
    nameEn: 'Velvet Don',
    subtitleAr: 'بورتريه فاخر — حزمة المتجر',
    subtitleEn: 'Premium Portrait — Store Pack',
    accentHex: '#f59e0b',
    secondaryHex: '#991b1b',
    skuId: 'bl_avatar_velvet_don',
    priceLabel: '$1.99',
  },
  {
    id: 'hologram_architect',
    tier: 'premium',
    nameAr: 'مهندس الهولوجرام',
    nameEn: 'Hologram Architect',
    subtitleAr: 'بورتريه نيون فاخر — حزمة المتجر',
    subtitleEn: 'Premium Neon Portrait — Store Pack',
    accentHex: '#29b6f6',
    secondaryHex: '#a855f7',
    skuId: 'bl_avatar_hologram_architect',
    priceLabel: '$2.49',
  },
  {
    id: 'blood_emperor',
    tier: 'premium',
    nameAr: 'الإمبراطور القرمزي',
    nameEn: 'Crimson Emperor',
    subtitleAr: 'إصدار أسطوري — حزمة المتجر',
    subtitleEn: 'Mythic Edition — Store Pack',
    accentHex: '#d9432b',
    secondaryHex: '#f5b942',
    skuId: 'bl_avatar_blood_emperor',
    priceLabel: '$2.99',
  },
];

export const PROFILE_TITLES: readonly ProfileTitleItem[] = [
  {
    id: 'street_dealer',
    tier: 'free',
    labelAr: 'تاجر الشارع',
    labelEn: 'Street Dealer',
    colorClass: 'text-zinc-300 border-zinc-700 bg-zinc-900/90',
  },
  {
    id: 'shadow_broker',
    tier: 'free',
    labelAr: 'سمسار الظل',
    labelEn: 'Shadow Broker',
    colorClass: 'text-sky-300 border-sky-500/40 bg-sky-950/40',
  },
  {
    id: 'night_runner',
    tier: 'free',
    labelAr: 'عدّاء الليل',
    labelEn: 'Night Runner',
    colorClass: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/40',
  },
  {
    id: 'the_ghost',
    tier: 'earned',
    labelAr: 'الشبح غير المرئي',
    labelEn: 'The Ghost',
    colorClass: 'text-teal-200 border-teal-400/50 bg-teal-950/50',
    requiredAchievementId: 'ghost_operator',
  },
  {
    id: 'cartel_kingpin',
    tier: 'earned',
    labelAr: 'زعيم الكارتيل',
    labelEn: 'Cartel Boss',
    colorClass: 'text-amber-200 border-amber-400/55 bg-amber-950/50',
    requiredAchievementId: 'cartel_boss_rank',
  },
  {
    id: 'godfather_elect',
    tier: 'earned',
    labelAr: 'عرّاب المجلس',
    labelEn: 'Commission Godfather',
    colorClass: 'text-amber-300 border-amber-400/65 bg-amber-900/40',
    requiredAchievementId: 'godfather_chair',
  },
  {
    id: 'pure_ironman',
    tier: 'earned',
    labelAr: 'أيرون مان صافي',
    labelEn: 'Pure Ironman',
    colorClass: 'text-emerald-200 border-emerald-400/60 bg-emerald-950/60',
    requiredAchievementId: 'pure_ironman_seal',
  },
  {
    id: 'untouchable_don',
    tier: 'premium',
    labelAr: 'العرّاب الذي لا يُمس',
    labelEn: 'Untouchable Don',
    colorClass: 'text-amber-200 border-amber-300/75 bg-gradient-to-r from-amber-950/80 to-rose-950/70',
    skuId: 'bl_title_untouchable_don',
    priceLabel: '$0.99',
  },
  {
    id: 'architect_of_chaos',
    tier: 'premium',
    labelAr: 'مهندس السجل الأسود',
    labelEn: 'The Architect',
    colorClass: 'text-sky-200 border-sky-400/75 bg-gradient-to-r from-sky-950/80 to-indigo-950/70',
    skuId: 'bl_title_architect',
    priceLabel: '$0.99',
  },
  {
    id: 'crimson_sovereign',
    tier: 'premium',
    labelAr: 'السيّد القرمزي',
    labelEn: 'Crimson Sovereign',
    colorClass: 'text-rose-200 border-rose-400/75 bg-gradient-to-r from-rose-950/85 to-amber-950/60',
    skuId: 'bl_title_crimson_sovereign',
    priceLabel: '$1.49',
  },
];

export const PROFILE_FRAMES: readonly ProfileFrameItem[] = [
  {
    id: 'obsidian_matte',
    tier: 'free',
    nameAr: 'أوبسيديان مطفي',
    nameEn: 'Matte Obsidian',
    ringClass: 'border-zinc-700 ring-1 ring-white/10',
  },
  {
    id: 'noir_brass',
    tier: 'free',
    nameAr: 'نحاس نوير',
    nameEn: 'Noir Brass',
    ringClass: 'border-amber-500/55 ring-1 ring-amber-400/25',
  },
  {
    id: 'ironman_emerald',
    tier: 'earned',
    nameAr: 'درع زمردي',
    nameEn: 'Ironman Shield',
    ringClass: 'border-emerald-400/75 ring-2 ring-emerald-500/30 shadow-[0_0_16px_rgba(16,185,129,0.28)]',
    requiredAchievementId: 'pure_ironman_seal',
  },
  {
    id: 'godfather_gold',
    tier: 'earned',
    nameAr: 'ذهب المجلس',
    nameEn: 'Commission Gold',
    ringClass: 'border-amber-300/85 ring-2 ring-amber-400/35 shadow-[0_0_18px_rgba(245,185,66,0.32)]',
    requiredAchievementId: 'godfather_chair',
  },
  {
    id: 'crimson_ember',
    tier: 'premium',
    nameAr: 'هالة الجمر القرمزي',
    nameEn: 'Crimson Ember Halo',
    ringClass: 'border-rose-500/85 ring-2 ring-rose-500/35 shadow-[0_0_20px_rgba(230,57,70,0.42)]',
    skuId: 'bl_frame_crimson_ember',
    priceLabel: '$1.49',
  },
  {
    id: 'holo_prism',
    tier: 'premium',
    nameAr: 'منشور هولوجرامي',
    nameEn: 'Holographic Prism',
    ringClass: 'border-sky-400/85 ring-2 ring-sky-400/35 shadow-[0_0_20px_rgba(41,182,246,0.4)]',
    skuId: 'bl_frame_holo_prism',
    priceLabel: '$1.49',
  },
];

export const PROFILE_ACHIEVEMENTS: readonly ProfileAchievementDef[] = [
  {
    id: 'debt_free',
    category: 'economy',
    xpReward: 150,
    titleAr: 'حرّ بلا ديون',
    titleEn: 'Debt-Free Operator',
    descAr: 'سدّد دين البداية بالكامل ($0 دين) في جولة حقيقية.',
    descEn: 'Clear your starting debt completely ($0 debt) in a live run.',
    platformKey: 'ACH_DEBT_FREE',
  },
  {
    id: 'first_million',
    category: 'economy',
    xpReward: 300,
    titleAr: 'المليون الأول',
    titleEn: 'First Millionaire',
    descAr: 'بلوغ صافي ثروة $1,000,000 أو أكثر في جولة نظيفة.',
    descEn: 'Reach $1,000,000+ Net Worth in a non-sandbox campaign.',
    platformKey: 'ACH_FIRST_MILLION',
  },
  {
    id: 'billionaire_don',
    category: 'economy',
    xpReward: 750,
    titleAr: 'إمبراطورية المائة مليون',
    titleEn: 'Centimillion Empire',
    descAr: 'بلوغ صافي ثروة $100,000,000 في جولة واحدة.',
    descEn: 'Reach $100,000,000+ Net Worth in a single campaign.',
    platformKey: 'ACH_HUNDRED_MILLION',
  },
  {
    id: 'industrial_baron',
    category: 'economy',
    xpReward: 250,
    titleAr: 'بارون الصناعة',
    titleEn: 'Industrial Baron',
    descAr: 'امتلاك وتشغيل منشأتين إنتاجيتين أو أكثر معًا.',
    descEn: 'Own and operate 2 or more production facilities simultaneously.',
    platformKey: 'ACH_INDUSTRIAL_BARON',
  },
  {
    id: 'clean_launderer',
    category: 'economy',
    xpReward: 300,
    titleAr: 'ملك الواجهات النظيفة',
    titleEn: 'Laundromat King',
    descAr: 'جمع $500,000+ بين الكاش النظيف والبنك والأوفشور.',
    descEn: 'Hold $500,000+ combined across Clean Cash, Checking & Offshore.',
    platformKey: 'ACH_CLEAN_LAUNDERER',
  },
  {
    id: 'ghost_operator',
    category: 'law',
    xpReward: 350,
    titleAr: 'الشبح غير المرئي',
    titleEn: 'The Unidentified Ghost',
    descAr: 'الوصول لرتبة R4 (مهرب) فأعلى بدون أي سجل اعتقال.',
    descEn: 'Reach Syndicate Rank 4+ with zero arrests on record.',
    platformKey: 'ACH_GHOST_OPERATOR',
  },
  {
    id: 'offshore_shield',
    category: 'law',
    xpReward: 250,
    titleAr: 'درع زيورخ المحصّن',
    titleEn: 'Zurich Vault Shield',
    descAr: 'تأمين $50,000+ داخل خزنة الأوفشور المحمية 100% من الـ FBI.',
    descEn: 'Secure $50,000+ inside your FBI-proof Zurich Offshore Vault.',
    platformKey: 'ACH_OFFSHORE_SHIELD',
  },
  {
    id: 'godfather_chair',
    category: 'mafia',
    xpReward: 500,
    titleAr: 'عرّاب المجلس',
    titleEn: 'Elected Godfather',
    descAr: 'الفوز بانتخابات مجلس العرّاب وتولّي رئاسة المفوضية.',
    descEn: 'Win a Godfather Council Election and take the Commission chair.',
    platformKey: 'ACH_GODFATHER_CHAIR',
  },
  {
    id: 'cartel_boss_rank',
    category: 'mafia',
    xpReward: 550,
    titleAr: 'زعيم الكارتيل (R7)',
    titleEn: 'Cartel Boss (Rank 7)',
    descAr: 'بلوغ رتبة R7 Cartel Boss في جولة نظيفة.',
    descEn: 'Achieve Syndicate Rank 7: Cartel Boss in a clean run.',
    platformKey: 'ACH_CARTEL_BOSS',
  },
  {
    id: 'academy_graduate',
    category: 'mafia',
    xpReward: 200,
    titleAr: 'خريج الأكاديمية (5/5)',
    titleEn: 'Command Academy Graduate',
    descAr: 'إتمام جميع الفصول الخمسة في أكاديمية التدريب التفاعلي.',
    descEn: 'Complete all 5 chapters of the Interactive Command Academy.',
    platformKey: 'ACH_ACADEMY_GRADUATE',
  },
  {
    id: 'campaign_victor',
    category: 'ironman',
    xpReward: 450,
    titleAr: 'إمبراطورية مكتملة',
    titleEn: 'Campaign Victor',
    descAr: 'إنهاء جولة كاملة بنجاح (Victory) دون الإفلاس أو السجن.',
    descEn: 'Complete a full campaign victory without bankruptcy or conviction.',
    platformKey: 'ACH_CAMPAIGN_VICTOR',
  },
  {
    id: 'pure_ironman_seal',
    category: 'ironman',
    xpReward: 800,
    titleAr: 'ختم الأيرون مان الصافي',
    titleEn: 'Pure Ironman Certified',
    descAr: 'تحقيق النصر أو تجاوز 90 يومًا بدون Sandbox وبدون أي Rewind.',
    descEn: 'Achieve Victory or surpass Day 90 with zero Sandbox and zero Rewind.',
    platformKey: 'ACH_PURE_IRONMAN',
  },
];

export const AVATAR_MAP: Record<string, ProfileAvatarItem> = Object.fromEntries(
  PROFILE_AVATARS.map((a) => [a.id, a])
);

export const TITLE_MAP: Record<string, ProfileTitleItem> = Object.fromEntries(
  PROFILE_TITLES.map((t) => [t.id, t])
);

export const FRAME_MAP: Record<string, ProfileFrameItem> = Object.fromEntries(
  PROFILE_FRAMES.map((f) => [f.id, f])
);

export function isCosmeticUnlocked(
  item: { tier: CosmeticTier; requiredAchievementId?: string; skuId?: string },
  unlockedAchievementIds: Record<string, unknown>,
  entitlements: readonly string[]
): boolean {
  if (item.tier === 'free') return true;
  if (item.tier === 'earned') {
    return Boolean(item.requiredAchievementId && unlockedAchievementIds[item.requiredAchievementId]);
  }
  return Boolean(item.skuId && entitlements.includes(item.skuId));
}
