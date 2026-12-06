import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import {
  ActiveCouncilDecree,
  CommodityCategory,
  CouncilRival,
  CouncilState,
  ExpandedCouncilDecreeKind,
} from './types';

export const COUNCIL_V2_CONFIG = {
  maxActiveDecrees: 2,
  initialLegitimacy: 75,
  coupLegitimacyThreshold: 20,
  coupHostileRelationThreshold: -35,
  coupMinHostileDons: 4,
  paxMafiosaBreakInfamy: -300,
  embargoStockMult: 0.45,
  embargoPriceMult: 1.22,
  priceFloorMult: 1.15,
  corridorCustomsRiskMult: 0.7,
  corridorBribeCostMult: 0.8,
  precursorBuyMult: 0.75,
  precursorChemInputMult: 0.85,
  decrees: {
    market_embargo: {
      cost: 12_000,
      durationDays: 6,
      cooldownDays: 5,
      legitimacyDelta: -12,
      warOnly: false,
    },
    price_floor: {
      cost: 10_000,
      durationDays: 6,
      cooldownDays: 5,
      legitimacyDelta: 6,
      warOnly: false,
    },
    precursor_quota: {
      cost: 9_000,
      durationDays: 7,
      cooldownDays: 5,
      legitimacyDelta: -10,
      warOnly: false,
    },
    customs_corridor: {
      cost: 14_000,
      durationDays: 5,
      cooldownDays: 5,
      legitimacyDelta: 8,
      warOnly: false,
    },
    pax_mafiosa: {
      cost: 8_000,
      durationDays: 10,
      cooldownDays: 7,
      legitimacyDelta: 12,
      warOnly: true,
    },
    council_sanction: {
      cost: 12_000,
      durationDays: 10,
      cooldownDays: 6,
      legitimacyDelta: -18,
      warOnly: true,
    },
  },
} as const;

const VALID_EXPANDED_KINDS = new Set<string>([
  'market_embargo',
  'price_floor',
  'precursor_quota',
  'customs_corridor',
  'pax_mafiosa',
  'council_sanction',
]);

const VALID_CATEGORIES = new Set<string>([
  'cannabis',
  'pharma',
  'hallucinogens',
  'stimulants',
  'depressants',
]);

export function getCouncilLegitimacy(
  council?: Partial<CouncilState> | Record<string, unknown> | null
): number {
  const raw = council && typeof council === 'object' ? (council as Partial<CouncilState>).legitimacy : undefined;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return COUNCIL_V2_CONFIG.initialLegitimacy;
  }
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function clampLegitimacy(val: number): number {
  if (!Number.isFinite(val)) return COUNCIL_V2_CONFIG.initialLegitimacy;
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function sanitizeActiveDecrees(
  raw: unknown,
  currentDay: number = 1
): ActiveCouncilDecree[] {
  if (!Array.isArray(raw)) return [];
  const out: ActiveCouncilDecree[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const d = item as Partial<ActiveCouncilDecree>;
    if (typeof d.id !== 'string' || !d.id.trim()) continue;
    if (typeof d.kind !== 'string' || !VALID_EXPANDED_KINDS.has(d.kind)) continue;
    const expiresDay =
      typeof d.expiresDay === 'number' && Number.isFinite(d.expiresDay)
        ? Math.floor(d.expiresDay)
        : 0;
    if (expiresDay < currentDay) continue;
    const issuedDay =
      typeof d.issuedDay === 'number' && Number.isFinite(d.issuedDay)
        ? Math.max(1, Math.floor(d.issuedDay))
        : 1;
    out.push({
      id: d.id.slice(0, 80),
      kind: d.kind as ExpandedCouncilDecreeKind,
      issuedBy: typeof d.issuedBy === 'string' && d.issuedBy.trim() ? d.issuedBy.slice(0, 80) : 'carlo',
      issuedDay,
      expiresDay,
      ...(typeof d.cityId === 'string' && CITY_MAP[d.cityId] ? { cityId: d.cityId } : {}),
      ...(typeof d.commodityId === 'string' && COMMODITY_MAP[d.commodityId]
        ? { commodityId: d.commodityId }
        : {}),
      ...(typeof d.category === 'string' && VALID_CATEGORIES.has(d.category)
        ? { category: d.category as CommodityCategory }
        : {}),
      ...(typeof d.targetRivalId === 'string' && d.targetRivalId.trim()
        ? { targetRivalId: d.targetRivalId.slice(0, 80) }
        : {}),
      titleAr: typeof d.titleAr === 'string' ? d.titleAr : d.kind,
      titleEn: typeof d.titleEn === 'string' ? d.titleEn : d.kind,
    });
  }
  return out.slice(0, 4);
}

export function getActiveCouncilDecrees(
  council: CouncilState | undefined | null,
  currentDay: number
): ActiveCouncilDecree[] {
  if (!council || !Array.isArray(council.activeDecrees)) return [];
  return council.activeDecrees.filter((d) => d && d.expiresDay >= currentDay);
}

export function getCouncilMarketModifiers(
  council: CouncilState | undefined | null,
  cityId: string,
  commodityId: string,
  category: CommodityCategory,
  currentDay: number
): {
  stockMult: number;
  priceMult: number;
  embargoed: boolean;
  priceFloorActive: boolean;
} {
  const active = getActiveCouncilDecrees(council, currentDay);
  if (active.length === 0) {
    return { stockMult: 1, priceMult: 1, embargoed: false, priceFloorActive: false };
  }
  const city = CITY_MAP[cityId];
  let stockMult = 1;
  let priceMult = 1;
  let embargoed = false;
  let priceFloorActive = false;

  for (const d of active) {
    if (d.kind === 'market_embargo' && d.cityId === cityId && d.commodityId === commodityId) {
      stockMult *= COUNCIL_V2_CONFIG.embargoStockMult;
      priceMult *= COUNCIL_V2_CONFIG.embargoPriceMult;
      embargoed = true;
    } else if (
      d.kind === 'price_floor' &&
      d.category === category &&
      city &&
      (city.type === 'luxury' || city.type === 'hub')
    ) {
      priceMult *= COUNCIL_V2_CONFIG.priceFloorMult;
      priceFloorActive = true;
    }
  }

  return {
    stockMult: Number(stockMult.toFixed(3)),
    priceMult: Number(priceMult.toFixed(3)),
    embargoed,
    priceFloorActive,
  };
}

export function getCouncilCustomsModifiers(
  council: CouncilState | undefined | null,
  fromCityId: string,
  targetCityId: string,
  currentDay: number
): {
  riskMult: number;
  bribeMult: number;
  corridorActive: boolean;
} {
  const active = getActiveCouncilDecrees(council, currentDay);
  const matched = active.some(
    (d) =>
      d.kind === 'customs_corridor' &&
      (d.cityId === targetCityId || d.cityId === fromCityId)
  );
  if (!matched) {
    return { riskMult: 1, bribeMult: 1, corridorActive: false };
  }
  return {
    riskMult: COUNCIL_V2_CONFIG.corridorCustomsRiskMult,
    bribeMult: COUNCIL_V2_CONFIG.corridorBribeCostMult,
    corridorActive: true,
  };
}

export function getCouncilPrecursorModifiers(
  council: CouncilState | undefined | null,
  actorId: string,
  currentDay: number
): {
  buyMult: number;
  chemInputMult: number;
  active: boolean;
} {
  const active = getActiveCouncilDecrees(council, currentDay);
  const quota = active.find((d) => d.kind === 'precursor_quota');
  if (!quota) {
    return { buyMult: 1, chemInputMult: 1, active: false };
  }
  if (quota.issuedBy === actorId) {
    return {
      buyMult: COUNCIL_V2_CONFIG.precursorBuyMult,
      chemInputMult: COUNCIL_V2_CONFIG.precursorChemInputMult,
      active: true,
    };
  }
  // Hostile AI Godfather's Precursor Quota squeezes non-allied actors (+25% barrel cost)
  return {
    buyMult: 1.25,
    chemInputMult: 1.15,
    active: true,
  };
}

export function isPaxMafiosaActive(
  council: CouncilState | undefined | null,
  currentDay: number
): boolean {
  return getActiveCouncilDecrees(council, currentDay).some((d) => d.kind === 'pax_mafiosa');
}

export function isActorCouncilSanctioned(
  council: CouncilState | undefined | null,
  targetId: string,
  currentDay: number
): boolean {
  return getActiveCouncilDecrees(council, currentDay).some(
    (d) => d.kind === 'council_sanction' && d.targetRivalId === targetId
  );
}

/**
 * Checks whether the Commission triggers an Emergency No-Confidence Coup:
 * - Legitimacy hits 0%, OR
 * - Legitimacy <= 20% AND at least min(4, aliveDons) Commission Dons have relation <= -35.
 */
export function evaluateCouncilCoup(
  council: CouncilState | undefined | null,
  rivals: CouncilRival[]
): {
  triggered: boolean;
  legitimacy: number;
  hostileCount: number;
  neededHostile: number;
} {
  const legitimacy = getCouncilLegitimacy(council);
  const alive = rivals || [];
  const hostileCount = alive.filter(
    (r) => r.relation <= COUNCIL_V2_CONFIG.coupHostileRelationThreshold
  ).length;
  const neededHostile = Math.min(COUNCIL_V2_CONFIG.coupMinHostileDons, Math.max(1, alive.length));
  const triggered =
    alive.length > 0 &&
    (legitimacy <= 0 ||
      (legitimacy <= COUNCIL_V2_CONFIG.coupLegitimacyThreshold &&
        hostileCount >= neededHostile));
  return { triggered, legitimacy, hostileCount, neededHostile };
}
