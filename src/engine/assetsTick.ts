import {
  ASSET_BLUEPRINT_MAP,
  AssetBlueprint,
  INPUT_CONTRACTS,
  IndustrialSynergies,
  PRODUCTION_METHODS,
  getIndustrialSynergies,
} from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { normalizeGangState } from '../data/upgrades';
import { DifficultyConfig } from '../data/difficulty';
import {
  ASSET_ENGINE_CONSTANTS,
  LiquidWallet,
  computeGarrisonDefenseScore,
  deductWalletFunds,
  getAssetBatchInputCost,
  getAssetBatchOutput,
  getAssetDailyHeatRate,
  getAssetDailyOpEx,
  getAssetDuplicateDrag,
  getAssetMaxStorage,
  getAssetTierConfig,
} from './assetEconomics';
import { getCouncilPrecursorModifiers } from './councilDecrees';
import {
  AGRICULTURAL_COMMODITIES,
  getAssetPhysicsKind,
  getPrecursorCityPrice,
  getPrecursorsPerBatch,
} from './economy';
import { LedgerEntryInput } from './ledger';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  roundTo,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import {
  COMBAT_RANK_ORDER,
  createEmptyGarrisonUnits,
  deductGarrisonCasualties,
  resolveAssetGarrisonUnits,
  sumGarrisonUnits,
} from './localForce';
import { nextRand } from './prng';
import { City, CombatRankId, Commodity, DifficultyLevel, GameState, PagerMessage, ProductionAsset } from './types';

export const ASSET_TICK_CONSTANTS = {
  agriDecayMinPurity: 0.9,
  agriDecayPerDay: 0.005,
  sealedCoolPerDay: 3.0,
  mothballCoolPerDay: 3.0,
  retoolCoolPerDay: 1.5,
  unpaidOpExLoyaltyPenalty: 5,
  chemPrecursorDiscountMult: 0.75,
  chemMissingPrecursorCostMult: 1.35,
  chemMissingPrecursorHeat: 6,
  chemCourierCargoLevelDiscount: 3,
  chemCourierDiscountedFee: 60,
  chemCourierBaseFee: 120,
  agriBumperChance: 0.14,
  agriBumperMult: 1.35,
  agriDroughtRollMin: 0.91,
  agriDroughtMult: 0.75,
  diversionFrontMinLevel: 3,
  diversionOutputMult: 1.1,
  fullStorageLogIntervalDays: 3,
  mutinyLoyaltyCutoff: 35,
  mutinyBaseChance: 0.12,
  mutinyStealRatio: 0.3,
  mutinyAssetHeatGain: 18,
  siteRaidHeatThreshold: 65,
  repelCasualtyOddsRatio: 0.5,
  repelResetAssetHeat: 38,
  repelPlayerHeatDelta: 10,
  failedDefenseGuardLossRatio: 0.5,
  failedDefensePlayerHeatDelta: 12,
  sealedRaidDays: 7,
  sealedResetAssetHeat: 20,
  raidProbByDiff: {
    easy: 0.1,
    medium: 0.14,
    hard: 0.19,
    legendary: 0.25,
  } as Record<DifficultyLevel, number>,
  dismantleProbByDiff: {
    easy: 0.35,
    medium: 0.5,
    hard: 0.65,
    legendary: 0.85,
  } as Record<DifficultyLevel, number>,
} as const;

type AssetLog = { type: PagerMessage['type']; ar: string; en: string };

interface BatchProductionResult {
  asset: ProductionAsset;
  wallet: LiquidWallet;
  precursors: number;
  inputCostSpent: number;
  nextPrng: number;
  logs: AssetLog[];
}

/** Pure tick phase: executes 3-physics production cycle with proportional partial-batch scaling. */
function resolveAssetBatchProduction(params: {
  state: GameState;
  asset: ProductionAsset;
  bp: AssetBlueprint;
  city: City;
  item: Commodity;
  allAssets: ProductionAsset[];
  synergies: IndustrialSynergies;
  maxStorage: number;
  wallet: LiquidWallet;
  precursors: number;
  rngStart: number;
}): BatchProductionResult {
  const tc = ASSET_TICK_CONSTANTS;
  const { state, bp, city, item, allAssets, synergies, maxStorage } = params;
  const asset: ProductionAsset = { ...params.asset, cycleProgress: params.asset.cycleProgress + 1 };
  let wallet = params.wallet;
  let precursors = params.precursors;
  let rng = params.rngStart;
  const logs: AssetLog[] = [];

  if (asset.cycleProgress < bp.cycleDays) {
    return { asset, wallet, precursors, inputCostSpent: 0, nextPrng: rng, logs };
  }

  const contractCfg = INPUT_CONTRACTS[asset.inputContract] || INPUT_CONTRACTS.standard;
  if (contractCfg.disruptionChance > 0) {
    const rDis = nextRand(rng);
    rng = rDis.nextState;
    if (rDis.value < contractCfg.disruptionChance) {
      asset.cycleProgress = Math.max(0, bp.cycleDays - 1);
      logs.push({
        type: 'warn',
        ar: `تأخرت شحنة مدخلات السوق السوداء لـ ${bp.nameAr} (${city.nameAr}) يومًا واحدًا.`,
        en: `Black market input shipment for ${bp.nameEn} (${city.nameEn}) delayed by 1 day.`,
      });
      return { asset, wallet, precursors, inputCostSpent: 0, nextPrng: rng, logs };
    }
  }

  const physics = getAssetPhysicsKind(asset.typeId);
  let inputCost: number = getAssetBatchInputCost(asset);
  let batchOut: number = getAssetBatchOutput(asset);
  let physicsTagAr = '';
  let physicsTagEn = '';
  let drumsToConsume = 0;
  let missingPrecursorsHeat = 0;

  if (physics === 'chemical') {
    if (synergies.chemInputDiscountPct > 0) {
      inputCost = Math.max(1, Math.round(inputCost * (1 - synergies.chemInputDiscountPct)));
    }
    const quotaMod = getCouncilPrecursorModifiers(
      state.council,
      asset.ownerId || 'player',
      state.day
    );
    if (quotaMod.active) {
      inputCost = Math.max(1, Math.round(inputCost * quotaMod.chemInputMult));
    }
    const reqDrums = getPrecursorsPerBatch(asset.typeId, asset.tier);
    if (precursors >= reqDrums) {
      drumsToConsume = reqDrums;
      const isPortHub = getPrecursorCityPrice(asset.cityId) !== null;
      const courierPerDrum = isPortHub
        ? 0
        : safeNonNegInt(state.cargoLevel) >= tc.chemCourierCargoLevelDiscount
        ? tc.chemCourierDiscountedFee
        : tc.chemCourierBaseFee;
      const courierCost = courierPerDrum * reqDrums;
      inputCost = Math.round(inputCost * tc.chemPrecursorDiscountMult) + courierCost;
      physicsTagAr =
        courierCost > 0
          ? ` • استخدم ${reqDrums} سلائف (-25% + $${formatUsd(courierCost)} نقل)`
          : ` • استخدم ${reqDrums} سلائف (-25% تكلفة)`;
      physicsTagEn =
        courierCost > 0
          ? ` • Used ${reqDrums} Precursors (-25% + $${formatUsd(courierCost)} haul)`
          : ` • Used ${reqDrums} Precursors (-25% cost)`;
    } else {
      inputCost = Math.round(inputCost * tc.chemMissingPrecursorCostMult);
      missingPrecursorsHeat = tc.chemMissingPrecursorHeat;
      physicsTagAr = ' • نقص سلائف (+35% تكلفة و+6 حرارة)';
      physicsTagEn = ' • No Precursors (+35% cost, +6 Heat)';
    }
  }

  if (physics === 'agricultural') {
    const rSeason = nextRand(rng);
    rng = rSeason.nextState;
    if (rSeason.value < tc.agriBumperChance) {
      batchOut = Math.round(batchOut * tc.agriBumperMult);
      physicsTagAr = ' • موسم حصاد وفير (+35%)!';
      physicsTagEn = ' • Bumper Harvest (+35%)!';
    } else if (rSeason.value > tc.agriDroughtRollMin) {
      batchOut = Math.max(1, Math.round(batchOut * tc.agriDroughtMult));
      physicsTagAr = ' • موجة جفاف (-25% محصول)';
      physicsTagEn = ' • Seasonal Drought (-25% yield)';
    }
  }

  if (physics === 'diversion' && safeNonNegInt(state.frontLevel) >= tc.diversionFrontMinLevel) {
    batchOut = Math.round(batchOut * tc.diversionOutputMult);
  }

  const spaceLeft = Math.max(0, maxStorage - safeNonNegInt(asset.storedQty));
  const produced = Math.min(batchOut, spaceLeft);
  const batchFillRatio = produced / Math.max(1, batchOut);
  if (produced < batchOut) {
    inputCost = Math.max(1, Math.round(inputCost * batchFillRatio));
    if (drumsToConsume > 0) {
      drumsToConsume = Math.max(1, Math.ceil(drumsToConsume * batchFillRatio));
    }
  }

  const paid = produced > 0 ? deductWalletFunds(wallet, inputCost, true) : null;
  if (produced > 0 && paid) {
    wallet = paid;
    if (drumsToConsume > 0) precursors = Math.max(0, precursors - drumsToConsume);
    if (missingPrecursorsHeat > 0) {
      asset.assetHeat = clamp(asset.assetHeat + missingPrecursorsHeat, 0, 100);
    }

    const tierCfg = getAssetTierConfig(asset.tier);
    const cycleOpEx =
      getAssetDailyOpEx({ ...asset, mothballed: false, storedQty: 0 }, allAssets) * bp.cycleDays;
    const realizedUnitCost = Math.max(
      1,
      Math.round((cycleOpEx * batchFillRatio + inputCost) / Math.max(1, produced))
    );
    const prevQty = safeNonNegInt(asset.storedQty);
    const nextStored = prevQty + produced;
    asset.storedAvgCost = Math.round(
      (prevQty * safeNonNeg(asset.storedAvgCost) + produced * realizedUnitCost) / Math.max(1, nextStored)
    );
    asset.storedPurity = Number(
      (
        (prevQty * (safeNonNeg(asset.storedPurity, 1) || 1) + produced * tierCfg.purity) /
        Math.max(1, nextStored)
      ).toFixed(3)
    );
    asset.storedQty = nextStored;
    asset.cycleProgress = 0;

    logs.push({
      type: 'success',
      ar: `أنتج ${bp.nameAr} (${city.nameAr}) دفعة جديدة: +${produced} ${item.nameAr} (نقاء ${tierCfg.purity}x)${physicsTagAr}`,
      en: `${bp.nameEn} (${city.nameEn}) completed batch: +${produced} ${item.nameEn} (${tierCfg.purity}x Purity)${physicsTagEn}`,
    });
    return { asset, wallet, precursors, inputCostSpent: inputCost, nextPrng: rng, logs };
  }

  asset.cycleProgress = Math.max(0, bp.cycleDays - 1);
  logs.push({
    type: 'warn',
    ar: `لا يوجد رصيد كافٍ ($${formatUsd(inputCost)}) لعقد إمداد ${bp.nameAr}.`,
    en: `Insufficient funds ($${formatUsd(inputCost)}) for ${bp.nameEn} input batch.`,
  });
  return { asset, wallet, precursors, inputCostSpent: 0, nextPrng: rng, logs };
}

/** Pure tick phase: evaluates low-loyalty facility crew mutiny / stock theft. */
function resolveAssetMutiny(
  assetIn: ProductionAsset,
  bp: AssetBlueprint,
  item: Commodity,
  gangLoyalty: number,
  mutinyRiskMult: number,
  rngStart: number
): {
  asset: ProductionAsset;
  nextPrng: number;
  log: AssetLog | null;
  ledgerEntry: LedgerEntryInput | null;
} {
  const tc = ASSET_TICK_CONSTANTS;
  if (safeNonNeg(gangLoyalty) >= tc.mutinyLoyaltyCutoff || safeNonNegInt(assetIn.storedQty) <= 0) {
    return { asset: assetIn, nextPrng: rngStart, log: null, ledgerEntry: null };
  }

  const rMut = nextRand(rngStart);
  if (rMut.value >= tc.mutinyBaseChance * mutinyRiskMult) {
    return { asset: assetIn, nextPrng: rMut.nextState, log: null, ledgerEntry: null };
  }

  const stored = safeNonNegInt(assetIn.storedQty);
  const stolen = Math.max(1, Math.round(stored * tc.mutinyStealRatio));
  const estLoss = Math.round(stolen * (safeNonNeg(assetIn.storedAvgCost) || item.basePrice));
  const asset: ProductionAsset = {
    ...assetIn,
    storedQty: Math.max(0, stored - stolen),
    assetHeat: clamp(safeNonNeg(assetIn.assetHeat) + tc.mutinyAssetHeatGain, 0, 100),
  };

  return {
    asset,
    nextPrng: rMut.nextState,
    log: {
      type: 'danger',
      ar: `خيانة عمال في ${bp.nameAr}! سرقوا ${stolen} ${item.nameAr} وسرّبوا معلومات للشرطة (+${tc.mutinyAssetHeatGain} حرارة موقع).`,
      en: `Crew mutiny at ${bp.nameEn}! Stole ${stolen} ${item.nameEn} and leaked site info (+${tc.mutinyAssetHeatGain} Asset Heat).`,
    },
    ledgerEntry: {
      category: 'empire',
      kind: 'asset_mutiny',
      cityId: asset.cityId,
      itemId: asset.commodityId,
      qty: stolen,
      profit: estLoss > 0 ? -estLoss : undefined,
      titleAr: `خيانة عمال في ${bp.nameAr}`,
      titleEn: `Crew Mutiny at ${bp.nameEn}`,
      detailAr: `سُرقت ${stolen} ${item.nameAr} (+${tc.mutinyAssetHeatGain} حرارة موقع)`,
      detailEn: `Stolen ${stolen}x ${item.nameEn} (+${tc.mutinyAssetHeatGain} Asset Heat)`,
      severity: 'danger',
    },
  };
}

/** Pure tick phase: evaluates high-heat site raid defense, guard casualties, sealing & dismantlement. */
function resolveAssetSiteRaid(
  state: GameState,
  assetIn: ProductionAsset,
  bp: AssetBlueprint,
  city: City,
  diff: DifficultyConfig,
  rngStart: number
): {
  asset: ProductionAsset;
  dismantled: boolean;
  enforcersLost: number;
  lostByRank: Record<CombatRankId, number>;
  heatDelta: number;
  repelled: number;
  sealed: number;
  nextPrng: number;
  log: AssetLog | null;
  ledgerEntry: LedgerEntryInput | null;
} {
  const tc = ASSET_TICK_CONSTANTS;
  if (safeNonNeg(assetIn.assetHeat) < tc.siteRaidHeatThreshold) {
    return {
      asset: assetIn,
      dismantled: false,
      enforcersLost: 0,
      lostByRank: createEmptyGarrisonUnits(),
      heatDelta: 0,
      repelled: 0,
      sealed: 0,
      nextPrng: rngStart,
      log: null,
      ledgerEntry: null,
    };
  }

  let rng = rngStart;
  const rRaid = nextRand(rng);
  rng = rRaid.nextState;
  const prob = tc.raidProbByDiff[diff.id] ?? tc.raidProbByDiff.medium;
  if (rRaid.value >= prob) {
    return {
      asset: assetIn,
      dismantled: false,
      enforcersLost: 0,
      lostByRank: createEmptyGarrisonUnits(),
      heatDelta: 0,
      repelled: 0,
      sealed: 0,
      nextPrng: rng,
      log: null,
      ledgerEntry: null,
    };
  }

  const asset: ProductionAsset = { ...assetIn };
  const garrisonEval = computeGarrisonDefenseScore(asset, state);
  const rFight = nextRand(rng);
  rng = rFight.nextState;
  const defendOdds = garrisonEval.defendOddsPct / 100;
  const surv = Math.max(1.0, garrisonEval.avgSurvivability);

  if (asset.garrison > 0 && rFight.value < defendOdds) {
    const effectiveRepelRatio = Math.min(0.92, 1 - (1 - tc.repelCasualtyOddsRatio) / surv);
    const rawLoss = asset.garrison > 1 && rFight.value > defendOdds * effectiveRepelRatio ? 1 : 0;
    const cas = deductGarrisonCasualties(garrisonEval.units, rawLoss);
    asset.garrisonUnits = cas.nextUnits;
    asset.garrison = sumGarrisonUnits(cas.nextUnits);
    asset.assetHeat = tc.repelResetAssetHeat;
    return {
      asset,
      dismantled: false,
      enforcersLost: cas.actualLost,
      lostByRank: cas.lostByRank,
      heatDelta: tc.repelPlayerHeatDelta,
      repelled: 1,
      sealed: 0,
      nextPrng: rng,
      log: {
        type: 'warn',
        ar: `صدّت حامية ${bp.nameAr} (${city.nameAr}) مداهمة أمنية! ${
          cas.actualLost > 0 ? 'فقدت حارسًا واحدًا' : 'بدون خسائر'
        } والمخزون سليم.`,
        en: `${bp.nameEn} (${city.nameEn}) garrison repelled a Site Raid! ${
          cas.actualLost > 0 ? 'Lost 1 Enforcer' : 'Zero casualties'
        }; facility & stock saved.`,
      },
      ledgerEntry: {
        category: 'gang',
        kind: 'asset_raid_repelled',
        cityId: asset.cityId,
        titleAr: `صدّ مداهمة موقع: ${bp.nameAr}`,
        titleEn: `Site Raid Repelled: ${bp.nameEn}`,
        detailAr: `${city.nameAr} • ${cas.actualLost > 0 ? 'خسارة حارس واحد' : 'بدون خسائر'} • +${tc.repelPlayerHeatDelta}% Heat`,
        detailEn: `${city.nameEn} • ${cas.actualLost > 0 ? '1 Enforcer KIA' : 'Zero casualties'} • +${tc.repelPlayerHeatDelta}% Heat`,
        severity: 'warn',
      },
    };
  }

  let enforcersLost = 0;
  let lostByRank = createEmptyGarrisonUnits();
  if (asset.garrison > 0) {
    const effectiveFailLossRatio = Math.max(0.22, tc.failedDefenseGuardLossRatio / Math.sqrt(surv));
    const rawLostGuards = Math.max(1, Math.ceil(asset.garrison * effectiveFailLossRatio));
    const cas = deductGarrisonCasualties(garrisonEval.units, rawLostGuards);
    asset.garrisonUnits = cas.nextUnits;
    asset.garrison = sumGarrisonUnits(cas.nextUnits);
    enforcersLost = cas.actualLost;
    lostByRank = cas.lostByRank;
  }
  const seized = safeNonNegInt(asset.storedQty);
  asset.storedQty = 0;

  const rDis = nextRand(rng);
  rng = rDis.nextState;
  const dismantleProb = tc.dismantleProbByDiff[diff.id] ?? tc.dismantleProbByDiff.medium;

  if (rDis.value < dismantleProb) {
    return {
      asset,
      dismantled: true,
      enforcersLost,
      lostByRank,
      heatDelta: tc.failedDefensePlayerHeatDelta,
      repelled: 0,
      sealed: 0,
      nextPrng: rng,
      log: {
        type: 'danger',
        ar: `كارثة! داهمت السلطات ${bp.nameAr} (${city.nameAr}) وصادرت ${seized} وحدة وفككت المنشأة نهائيًا!`,
        en: `DISASTER! Authorities raided ${bp.nameEn} (${city.nameEn}), seized ${seized} units, and permanently dismantled the facility!`,
      },
      ledgerEntry: {
        category: 'empire',
        kind: 'asset_raid_dismantled',
        cityId: asset.cityId,
        itemId: asset.commodityId,
        qty: seized > 0 ? seized : undefined,
        profit: -Math.round(safeNonNeg(asset.investedCapEx) * ASSET_ENGINE_CONSTANTS.capExLiquidationRatio),
        titleAr: `تفكيك منشأة في مداهمة: ${bp.nameAr}`,
        titleEn: `Facility Dismantled in Raid: ${bp.nameEn}`,
        detailAr: `${city.nameAr} • مصادرة ${seized} وحدة وتفكيك نهائي`,
        detailEn: `${city.nameEn} • Seized ${seized} units & permanently dismantled`,
        severity: 'danger',
      },
    };
  }

  asset.sealedDaysLeft = tc.sealedRaidDays;
  asset.assetHeat = tc.sealedResetAssetHeat;
  return {
    asset,
    dismantled: false,
    enforcersLost,
    lostByRank,
    heatDelta: tc.failedDefensePlayerHeatDelta,
    repelled: 0,
    sealed: 1,
    nextPrng: rng,
    log: {
      type: 'danger',
      ar: `مداهمة موقع ${bp.nameAr} (${city.nameAr})! صودرت ${seized} وحدة وتم تشميع المنشأة لمدة ${tc.sealedRaidDays} أيام.`,
      en: `Site Raid on ${bp.nameEn} (${city.nameEn})! Seized ${seized} units and sealed facility for ${tc.sealedRaidDays} days.`,
    },
    ledgerEntry: {
      category: 'empire',
      kind: 'asset_raid_sealed',
      cityId: asset.cityId,
      itemId: asset.commodityId,
      qty: seized > 0 ? seized : undefined,
      titleAr: `تشميع منشأة (${tc.sealedRaidDays} أيام): ${bp.nameAr}`,
      titleEn: `Facility Sealed (${tc.sealedRaidDays}d): ${bp.nameEn}`,
      detailAr: `${city.nameAr} • مصادرة ${seized} وحدة وتشميع ${tc.sealedRaidDays} أيام`,
      detailEn: `${city.nameEn} • Seized ${seized} units & sealed for ${tc.sealedRaidDays} days`,
      severity: 'danger',
    },
  };
}

export function processDailyAssetsTick(state: GameState): {
  nextAssets: ProductionAsset[];
  dirtyCash: number;
  cleanCash: number;
  checking: number;
  precursors: number;
  enforcersLost: number;
  enforcersLostByRank: Record<CombatRankId, number>;
  heatDelta: number;
  suspicionDelta: number;
  loyaltyDelta: number;
  repelledSiteRaids: number;
  sealedSites: number;
  dismantledSites: number;
  opExSpent: number;
  inputCostSpent: number;
  nextPrng: number;
  logs: AssetLog[];
  ledgerEntries: LedgerEntryInput[];
} {
  const tc = ASSET_TICK_CONSTANTS;
  let wallet: LiquidWallet = {
    dirtyCash: safeNonNeg(state.dirtyCash),
    cleanCash: safeNonNeg(state.cleanCash),
    checking: safeNonNeg(state.bank?.checking),
  };
  let precursors = safeNonNegInt(state.precursors);
  let enforcersLost = 0;
  const enforcersLostByRank = createEmptyGarrisonUnits();
  let heatDelta = 0;
  let suspicionDelta = 0;
  let loyaltyDelta = 0;
  let repelledSiteRaids = 0;
  let sealedSites = 0;
  let dismantledSites = 0;
  let opExSpent = 0;
  let inputCostSpent = 0;
  let rng = state.prngState;
  const logs: AssetLog[] = [];
  const ledgerEntries: LedgerEntryInput[] = [];

  const diff = getDifficultyConfig(state.difficulty);
  const allAssetsSnapshot = state.assets || [];
  const synergies = getIndustrialSynergies(allAssetsSnapshot);
  if (synergies.dailyLoyaltyBonus > 0) {
    loyaltyDelta += synergies.dailyLoyaltyBonus;
  }

  const normGangUnits = normalizeGangState(state.gang).combatUnits;
  const remainingByRank: Record<CombatRankId, number> = { ...normGangUnits };
  const survivingAssets: ProductionAsset[] = [];

  for (const rawAsset of allAssetsSnapshot) {
    const bp = ASSET_BLUEPRINT_MAP[rawAsset.typeId];
    const city = CITY_MAP[rawAsset.cityId];
    const item = COMMODITY_MAP[rawAsset.commodityId];
    if (!bp || !city || !item) continue;

    const resolvedUnits = resolveAssetGarrisonUnits(rawAsset, remainingByRank);
    const clampedUnits = createEmptyGarrisonUnits();
    for (const rId of COMBAT_RANK_ORDER) {
      const keep = Math.min(resolvedUnits[rId], remainingByRank[rId]);
      clampedUnits[rId] = keep;
      remainingByRank[rId] -= keep;
    }
    let asset: ProductionAsset = {
      ...rawAsset,
      garrison: sumGarrisonUnits(clampedUnits),
      garrisonUnits: clampedUnits,
    };

    // Organic agricultural produce freshness decay
    if (
      AGRICULTURAL_COMMODITIES.has(asset.commodityId) &&
      asset.storedQty > 0 &&
      asset.storedPurity > tc.agriDecayMinPurity
    ) {
      asset.storedPurity = Math.max(
        tc.agriDecayMinPurity,
        Number((asset.storedPurity - tc.agriDecayPerDay).toFixed(3))
      );
    }

    // 1. Sealed countdown
    if (asset.sealedDaysLeft > 0) {
      asset.sealedDaysLeft -= 1;
      asset.assetHeat = Math.max(0, roundTo(safeNonNeg(asset.assetHeat) - tc.sealedCoolPerDay, 1));
      if (asset.sealedDaysLeft === 0) {
        logs.push({
          type: 'info',
          ar: `انتهى تشميع ${bp.nameAr} في ${city.nameAr} ويمكنك استئناف التشغيل الآن.`,
          en: `${bp.nameEn} in ${city.nameEn} is unsealed and ready to operate.`,
        });
      }
      survivingAssets.push(asset);
      continue;
    }

    // 2. Daily Fixed OpEx
    const dailyOpEx = getAssetDailyOpEx(asset, allAssetsSnapshot);
    let opExPaid = true;
    if (dailyOpEx > 0) {
      const paidOpEx = deductWalletFunds(wallet, dailyOpEx, true);
      if (paidOpEx) {
        wallet = paidOpEx;
        opExSpent += dailyOpEx;
      } else {
        opExPaid = false;
        loyaltyDelta -= tc.unpaidOpExLoyaltyPenalty;
        logs.push({
          type: 'warn',
          ar: `تعذّر سداد مصاريف تشغيل ${bp.nameAr} ($${formatUsd(dailyOpEx)}) — توقف الإنتاج مؤقتًا.`,
          en: `Failed to cover ${bp.nameEn} daily upkeep ($${formatUsd(dailyOpEx)}) — production paused.`,
        });
      }
    }

    // 3. Mothballed state
    if (asset.mothballed) {
      asset.assetHeat = Math.max(0, roundTo(safeNonNeg(asset.assetHeat) - tc.mothballCoolPerDay, 1));
      survivingAssets.push(asset);
      continue;
    }

    // 4. Retooling countdown
    if (asset.retoolDaysLeft > 0) {
      asset.retoolDaysLeft -= 1;
      asset.assetHeat = Math.max(0, roundTo(safeNonNeg(asset.assetHeat) - tc.retoolCoolPerDay, 1));
      survivingAssets.push(asset);
      continue;
    }

    // 5. Production Cycle
    const maxStorage = getAssetMaxStorage(asset);
    const startedAtMaxStorage = asset.storedQty >= maxStorage;
    if (opExPaid && !startedAtMaxStorage) {
      const batchRes = resolveAssetBatchProduction({
        state,
        asset,
        bp,
        city,
        item,
        allAssets: allAssetsSnapshot,
        synergies,
        maxStorage,
        wallet,
        precursors,
        rngStart: rng,
      });
      asset = batchRes.asset;
      wallet = batchRes.wallet;
      precursors = batchRes.precursors;
      inputCostSpent += batchRes.inputCostSpent;
      rng = batchRes.nextPrng;
      logs.push(...batchRes.logs);
    } else if (asset.storedQty >= maxStorage && state.day % tc.fullStorageLogIntervalDays === 0) {
      logs.push({
        type: 'warn',
        ar: `مخزن ${bp.nameAr} (${city.nameAr}) ممتلئ (${asset.storedQty}/${maxStorage})! الإنتاج متوقف والمصاريف مستمرة.`,
        en: `${bp.nameEn} (${city.nameEn}) storage full (${asset.storedQty}/${maxStorage})! Production halted while upkeep bleeds.`,
      });
    }

    // 6. Daily Asset Heat & Audit Suspicion
    const netHeatDelta = getAssetDailyHeatRate(asset, state);
    asset.assetHeat = clamp(roundTo(safeNonNeg(asset.assetHeat) + netHeatDelta, 1), 0, 100);

    if (opExPaid && !startedAtMaxStorage) {
      const methodCfg = PRODUCTION_METHODS[asset.method] || PRODUCTION_METHODS.standard;
      const contractCfg = INPUT_CONTRACTS[asset.inputContract] || INPUT_CONTRACTS.standard;
      const dupDrag = getAssetDuplicateDrag(asset, allAssetsSnapshot);
      suspicionDelta +=
        (bp.baseSuspPerDay * methodCfg.suspMult + contractCfg.extraSuspPerDay) *
        dupDrag.heatSuspMult *
        diff.suspicionMult;
    }

    // 7. Crew Mutiny
    const mutRes = resolveAssetMutiny(
      asset,
      bp,
      item,
      state.gang.loyalty,
      synergies.mutinyRiskMult,
      rng
    );
    asset = mutRes.asset;
    rng = mutRes.nextPrng;
    if (mutRes.log) logs.push(mutRes.log);
    if (mutRes.ledgerEntry) ledgerEntries.push(mutRes.ledgerEntry);

    // 8. Site Raid & Dismantlement
    const raidRes = resolveAssetSiteRaid(state, asset, bp, city, diff, rng);
    asset = raidRes.asset;
    rng = raidRes.nextPrng;
    enforcersLost += raidRes.enforcersLost;
    for (const rId of COMBAT_RANK_ORDER) {
      enforcersLostByRank[rId] += raidRes.lostByRank[rId];
    }
    heatDelta += raidRes.heatDelta;
    repelledSiteRaids += raidRes.repelled;
    sealedSites += raidRes.sealed;
    if (raidRes.dismantled) dismantledSites += 1;
    if (raidRes.log) logs.push(raidRes.log);
    if (raidRes.ledgerEntry) ledgerEntries.push(raidRes.ledgerEntry);

    if (!raidRes.dismantled) {
      survivingAssets.push(asset);
    }
  }

  return {
    nextAssets: survivingAssets,
    dirtyCash: wallet.dirtyCash,
    cleanCash: wallet.cleanCash,
    checking: wallet.checking,
    precursors,
    enforcersLost,
    enforcersLostByRank,
    heatDelta,
    suspicionDelta: roundTo(suspicionDelta, 1),
    loyaltyDelta,
    repelledSiteRaids,
    sealedSites,
    dismantledSites,
    opExSpent,
    inputCostSpent,
    nextPrng: rng,
    logs,
    ledgerEntries,
  };
}
