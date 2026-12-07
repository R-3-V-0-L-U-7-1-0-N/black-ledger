import {
  Crown,
  Factory,
  Landmark,
  Plane,
  Scale,
  ShoppingBag,
  Users,
} from 'lucide-react';

export type TabId = 'market' | 'travel' | 'assets' | 'bank' | 'gang' | 'council' | 'law';

export const NAV_TABS = [
  { id: 'market', icon: ShoppingBag, ar: 'السوق (20)', en: 'Market (20)', shortAr: 'السوق', shortEn: 'Market' },
  { id: 'travel', icon: Plane, ar: 'السفر (24)', en: 'Map (24)', shortAr: 'السفر', shortEn: 'Map' },
  { id: 'assets', icon: Factory, ar: 'الأصول', en: 'Assets', shortAr: 'الأصول', shortEn: 'Assets' },
  { id: 'bank', icon: Landmark, ar: 'البنك', en: 'Bank', shortAr: 'البنك', shortEn: 'Bank' },
  { id: 'gang', icon: Users, ar: 'العصابة', en: 'Gang', shortAr: 'العصابة', shortEn: 'Gang' },
  { id: 'council', icon: Crown, ar: 'المافيا', en: 'Mafia', shortAr: 'المافيا', shortEn: 'Mafia' },
  { id: 'law', icon: Scale, ar: 'القانون', en: 'Law', shortAr: 'القانون', shortEn: 'Law' },
] as const;
