import { normalizeGangState } from '../data/upgrades';
import { createInitialState } from '../engine/turnProcessor';
import { generateCityPrices } from '../engine/market';
import { GameState } from '../engine/types';
import { applyMarketShareGain } from '../engine/monopoly';

export function createBeginnerPreset(): GameState {
  const base = createInitialState('90d', 90101, 'easy');
  const weedPrice = Math.min(48, base.prices.weed?.price ?? 42);
  return {
    ...base,
    day: 1,
    cityId: 'bronx',
    dirtyCash: 6_500,
    cleanCash: 1_000,
    debt: 0,
    heat: 5,
    suspicion: 0,
    frontLevel: 0,
    cargoLevel: 0,
    prices: {
      ...base.prices,
      weed: {
        ...base.prices.weed,
        price: weedPrice,
        stock: Math.max(40, base.prices.weed?.stock ?? 40),
        maxStock: Math.max(40, base.prices.weed?.maxStock ?? 40),
        demand: Math.max(50, base.prices.weed?.demand ?? 50),
        maxDemand: Math.max(50, base.prices.weed?.maxDemand ?? 50),
      },
    },
  };
}

export function createOperatorPreset(): GameState {
  const base = createInitialState('90d', 90202, 'medium');
  const gang = normalizeGangState({
    ...base.gang,
    hasSafeHouse: true,
    hasLawyer: true,
    loyalty: 85,
  });
  return {
    ...base,
    day: 12,
    cityId: 'bronx',
    dirtyCash: 48_000,
    cleanCash: 18_000,
    debt: 0,
    heat: 62,
    suspicion: 12,
    frontLevel: 0,
    cargoLevel: 0,
    gang,
    bank: {
      ...base.bank,
      checking: 12_000,
      offshore: 0,
      offshoreUnlocked: false,
      cds: [],
      bonds: [],
    },
  };
}

export function createSyndicatePreset(): GameState {
  const base = createInitialState('90d', 90303, 'medium');
  const gang = normalizeGangState({
    ...base.gang,
    hasSafeHouse: true,
    hasFakePassport: true,
    loyalty: 88,
    armoryLevel: 1,
    ammoDepotLevel: 1,
  });
  return {
    ...base,
    day: 25,
    cityId: 'bronx',
    dirtyCash: 260_000,
    cleanCash: 45_000,
    debt: 0,
    heat: 24,
    suspicion: 8,
    frontLevel: 2,
    cargoLevel: 2,
    gang,
    inventory: {
      cocaine: { qty: 12, avgCost: 1150, purity: 1.0 },
    },
    bank: {
      ...base.bank,
      checking: 30_000,
      offshore: 0,
      offshoreUnlocked: false,
      cds: [],
      bonds: [],
    },
  };
}

export function createMasterPreset(): GameState {
  const base = createInitialState('endless', 90404, 'hard');
  const pRes = generateCityPrices(
    'zurich',
    {},
    null,
    base.prngState,
    'hard',
    false,
    {},
    base.mapEvents
  );
  const gang = normalizeGangState({
    ...base.gang,
    hasSafeHouse: true,
    hasLawyer: true,
    hasFakePassport: true,
    hasEscapeVehicle: true,
    loyalty: 92,
    armoryLevel: 2,
    ammoDepotLevel: 2,
    combatUnits: { soldiers: 3, sicarios: 2, militia: 0, specops: 0 },
    runnerUnits: { mules: 2, couriers: 1, lieutenants: 0, capos: 0 },
  });
  return {
    ...base,
    prngState: pRes.nextPrng,
    prices: pRes.prices,
    day: 28,
    cityId: 'zurich',
    dirtyCash: 620_000,
    cleanCash: 280_000,
    debt: 0,
    heat: 35,
    suspicion: 15,
    frontLevel: 3,
    cargoLevel: 3,
    gang,
    reputation: {
      ...base.reputation!,
      rank: 5,
      rp: 1_500,
    },
    stashHouses: {
      zurich: {
        cityId: 'zurich',
        level: 1,
        capacity: 350,
        dailyUpkeep: 160,
        items: {},
        ownerId: 'player',
      },
    },
    inventory: {
      cocaine: { qty: 30, avgCost: 1200, purity: 1.2 },
    },
    bank: {
      ...base.bank,
      checking: 240_000,
      offshore: 120_000,
      offshoreUnlocked: true,
      lastOffshoreInterestDay: 0,
      cds: [],
      bonds: [],
    },
    council: {
      ...base.council,
      nextElectionDay: 30,
      electionPending: false,
    },
    mapEvents: [
      {
        id: 'me-tut-zurich',
        cityId: 'zurich',
        kind: 'shadow_amnesty',
        titleAr: 'نافذة تمويل ظل في زيورخ',
        titleEn: 'Zurich Shadow Finance Window',
        effectAr: '-2% رسوم أوفشور إضافية و+30% سقف غسيل يومي',
        effectEn: '-2% extra Offshore wire fee & +30% safe launder cap',
        expiresDay: 33,
      },
    ],
  };
}

export function createSovereignV2Preset(): GameState {
  const base = createInitialState('endless', 90505, 'medium', 'domination', 'open');
  const normGang = normalizeGangState(base.gang);
  const gang = normalizeGangState({
    ...normGang,
    hasSafeHouse: true,
    hasLawyer: true,
    hasFakePassport: true,
    hasEscapeVehicle: true,
    loyalty: 90,
    armoryLevel: 3,
    ammoDepotLevel: 3,
    combatUnits: { soldiers: 6, sicarios: 4, militia: 2, specops: 2 },
    runnerUnits: { mules: 2, couriers: 2, lieutenants: 1, capos: 0 },
    arsenal: {
      ...normGang.arsenal,
      rifle_ak: { qty: 10, ammo: 80, condition: 100 },
      rpg_7: { qty: 2, ammo: 8, condition: 100 },
    },
  });

  const marcoSite = base.syndicateWorld!.dons.marco.assets[0];
  const targetCityId = marcoSite?.cityId || 'local_docks';
  const pRes = generateCityPrices(
    targetCityId,
    {},
    null,
    base.prngState,
    'medium',
    false,
    {},
    base.mapEvents
  );

  const firstCrew = Object.values(base.syndicateWorld!.risingCrews)[0];
  const qualifiedRisingCrews = firstCrew
    ? {
        ...base.syndicateWorld!.risingCrews,
        [firstCrew.id]: {
          ...firstCrew,
          foundedDay: 1,
          cash: Math.max(firstCrew.cash, 115_000),
          netWorth: Math.max(firstCrew.netWorth, 285_000),
          firepower: Math.max(firstCrew.firepower, 168),
          enforcers: Math.max(firstCrew.enforcers, 6),
          assets:
            firstCrew.assets.length > 0
              ? firstCrew.assets
              : [
                  {
                    id: `tut-crew-site-${firstCrew.id}`,
                    typeId: 'synthetic_lab' as const,
                    cityId: firstCrew.homeCityId,
                    commodityId: firstCrew.specialtyCommodities[0] || 'captagon',
                    tier: 1,
                    method: 'standard' as const,
                    methodCooldownUntil: 1,
                    inputContract: 'standard' as const,
                    cycleProgress: 0,
                    retoolDaysLeft: 0,
                    storedQty: 12,
                    storedAvgCost: 260,
                    storedPurity: 1.0,
                    assetHeat: 10,
                    garrison: 2,
                    mothballed: false,
                    sealedDaysLeft: 0,
                    investedCapEx: 175_000,
                    ownerId: firstCrew.id,
                  },
                ],
        },
      }
    : base.syndicateWorld!.risingCrews;
  const mc = applyMarketShareGain(base.marketControl, targetCityId, 'cocaine', 'player', 78);

  return {
    ...base,
    prngState: pRes.nextPrng,
    prices: pRes.prices,
    day: 32,
    cityId: targetCityId,
    dirtyCash: 480_000,
    cleanCash: 160_000,
    debt: 0,
    heat: 22,
    suspicion: 10,
    frontLevel: 4,
    cargoLevel: 4,
    gang,
    marketControl: mc,
    stashHouses: {
      [targetCityId]: {
        cityId: targetCityId,
        level: 1,
        capacity: 350,
        dailyUpkeep: 160,
        items: {
          cocaine: { qty: 15, avgCost: 1100, purity: 1.15, dripEnabled: false },
        },
        ownerId: 'player',
      },
    },
    inventory: {
      cocaine: { qty: 10, avgCost: 1100, purity: 1.15 },
      hashish: { qty: 50, avgCost: 50, purity: 1.0 },
    },
    council: {
      ...base.council,
      godfatherId: 'player',
      godfatherNameAr: 'أنت (الزعيم)',
      godfatherNameEn: 'You (Boss)',
      decreeCooldownUntil: 1,
      nextElectionDay: 60,
      electionPending: false,
      legitimacy: 75,
      activeDecrees: [],
      lastElectionSummaryAr: 'أنت (الزعيم) تترأس مجلس العرّاب حاليًا في تدريب السيادة المطلقة.',
      lastElectionSummaryEn: 'You (Boss) currently chair the Commission in this Sovereign 2.0 training session.',
    },
    syndicateWorld: {
      ...base.syndicateWorld!,
      risingCrews: qualifiedRisingCrews,
      pendingPetition: firstCrew
        ? {
            id: 'pet-tut-sov',
            crewId: firstCrew.id,
            crewNameAr: firstCrew.nameAr,
            crewNameEn: firstCrew.nameEn,
            proposedDay: 32,
            expiresDay: 37,
            requiredVotes: 5,
            totalVoters: 8,
            playerVote: null,
          }
        : null,
    },
  };
}
