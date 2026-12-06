import { GameMode } from '../engine/types';

export interface GameModeConfig {
  id: GameMode;
  nameAr: string;
  nameEn: string;
  taglineAr: string;
  taglineEn: string;
  victoryRule: 'duration_score' | 'last_don_standing';
  allowKineticWarfare: boolean;
  allowSyndicateElimination: boolean;
  assetBackedSupply: boolean;
  councilWarDecrees: boolean;
  allowVacuumEmergence: boolean;
  /** True once all mode mechanics are live; Domination unlocks progressively across Phases 2-5 */
  playableNow: boolean;
}

export const MODE_CONFIGS: Record<GameMode, GameModeConfig> = {
  tycoon: {
    id: 'tycoon',
    nameAr: 'إمبراطورية الاقتصاد (Syndicate Tycoon)',
    nameEn: 'Syndicate Tycoon',
    taglineAr:
      'ابنِ إمبراطورية تجارية وصناعية، سيطر على السوق والغسيل، وتفوّق بالثروة والنفوذ السياسي دون حروب تدمير مصانع.',
    taglineEn:
      'Build a global trade & industrial empire, dominate markets and laundering, and win on Net Worth & Council influence without kinetic facility warfare.',
    victoryRule: 'duration_score',
    allowKineticWarfare: false,
    allowSyndicateElimination: false,
    assetBackedSupply: true,
    councilWarDecrees: false,
    allowVacuumEmergence: true,
    playableNow: true,
  },
  domination: {
    id: 'domination',
    nameAr: 'حروب الكارتيلات — الناجي الأخير (Cartel War)',
    nameEn: 'Cartel War — Last Don Standing',
    taglineAr:
      'صراع وجودي دموي: انهب ودمّر مصانع العائلات المنافسة، خُض حروب ثأر عقلانية، وكن الدون الأخير الصامد على الخريطة.',
    taglineEn:
      'Total underworld warfare: raid and burn rival facilities, wage calculated blood feuds, and eliminate every rival syndicate to stand as Supreme Don.',
    victoryRule: 'last_don_standing',
    allowKineticWarfare: true,
    allowSyndicateElimination: true,
    assetBackedSupply: true,
    councilWarDecrees: true,
    allowVacuumEmergence: false,
    playableNow: true,
  },
};

export function getModeConfig(mode?: GameMode): GameModeConfig {
  return MODE_CONFIGS[mode === 'domination' ? 'domination' : 'tycoon'];
}
