import {
  ASSET_BLUEPRINT_MAP,
  INPUT_CONTRACTS,
  PRODUCTION_METHODS,
  getMaxAssets,
} from '../data/assets';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP, getEffectiveItemMarketCap } from '../data/commodities';
import { REPUTATION_CONSTANTS } from '../data/reputation';
import {
  CARGO_UPGRADES,
  COMBAT_RANKS,
  FRONT_UPGRADES,
  LIQUIDATION_REFUND_RATE,
  RUNNER_RANKS,
  getDistributionStealthReduction,
  getMaxEnforcers,
  getMaxRunners,
  normalizeGangState,
} from '../data/upgrades';
import { adjustCityThirst } from './economy';
import { mergeWeightedLot } from './economyCore';
import { isLayingLow } from './heatOps';
import { recordLedger } from './ledger';
import { buildTradeBuyFactors, buildTradeSellFactors } from './ledgerAnalytics';
import {
  getLoanSharkStatus,
  normalizeLoanSharkState,
  onDebtRepaidLoanShark,
} from './loanShark';
import {
  applyTradeSaturation,
  getCargoCapacity,
  getCargoUsed,
  getEffectiveBrokerTax,
} from './market';
import {
  clamp,
  formatUsd,
  getDifficultyConfig,
  isActionCrisisLocked,
  roundTo,
  safeCappedFloor,
  safeNonNeg,
  safeNonNegInt,
} from './mathGuards';
import {
  MONOPOLY_CONFIG,
  applyMarketShareGain,
  getMonopolyPolicySellMultiplier,
} from './monopoly';
import { awardReputation, computeTradeProfitRp, penalizeReputation } from './reputation';
import {
  appendLog,
  checkBankruptcy,
  computeTradeHeatGain,
  spendCash,
} from './turnCore';
import { GameState } from './types';
import { shiftUnderworldRep } from './underworld';
import { getPlayerWantedStars } from './wanted';
import { getCityCustomsEventModifiers, getEffectiveDailyLaunderCap } from './worldEvents';

export const STREET_ACTION_CONSTANTS = {
  cargoFitEpsilon: 0.001,
  fallbackMarketDepth: 9_999,
  minItemCap: 8,
  buyThirstScale: 18,
  buyThirstMax: 22,
  sellThirstScale: 20,
  sellThirstMax: 28,
  sellShareScale: 12,
  sellShareMax: 14,
  pureSaleMinPurity: 1.2,
  pureSaleMilestoneRp: 40,
  cleanTradeMinProfit: 2_000,
  cleanTradeMinMargin: 0.15,
  cleanTradeHighPurity: 1.15,
  cleanTradeHighHonor: 18,
  cleanTradeStdHonor: 10,
  debtFreeMilestoneRp: 65,
  loanSharkPayoffHonor: 30,
  loanSharkHeatGain: 5,
  hustleMaxLiquidGate: 500,
  hustlePayout: 1_000,
  hustleHeatGain: 15,
  launderExcessBaseSusp: 8,
  launderExcessSlopeSusp: 28,
  downgradeFrontAuditSusp: 8,
} as const;

export function buyCommodity(
  state: GameState,
  commodityId: string,
  qty: number,
  actorId: string = 'player'
): GameState {
  const safeQty = Number.isFinite(qty) ? Math.floor(qty) : 0;
  if (safeQty <= 0 || isActionCrisisLocked(state) || isLayingLow(state)) return state;
  const item = COMMODITY_MAP[commodityId];
  const entry = state.prices?.[commodityId];
  const city = CITY_MAP[state.cityId];
  if (!item || !entry || !city) return state;

  const sc = STREET_ACTION_CONSTANTS;
  const availableStock = safeNonNegInt(entry.stock, sc.fallbackMarketDepth);
  const actualQty = Math.min(safeQty, availableStock);
  if (actualQty <= 0) return state;

  const brokerTax = getEffectiveBrokerTax(state);
  const thirstVal = safeNonNeg(entry.thirst ?? state.thirst?.[state.cityId]?.[commodityId]);
  const buySqueezeMult = Math.max(
    1.0,
    getMonopolyPolicySellMultiplier(state, state.cityId, commodityId, thirstVal, actorId).mult
  );
  const effectiveUnitPrice = Math.round(safeNonNeg(entry.price) * buySqueezeMult * (1 + brokerTax));
  const cost = effectiveUnitPrice * actualQty;

  const cap = getCargoCapacity(state);
  const used = getCargoUsed(state.inventory);
  if (used + actualQty * item.weight > cap + sc.cargoFitEpsilon) return state;

  const paid = spendCash(state, cost, false);
  if (!paid) return state;

  const merged = mergeWeightedLot(state.inventory[commodityId], actualQty, effectiveUnitPrice, 1);
  const diff = getDifficultyConfig(state.difficulty);
  const stealthMult = 1 - getDistributionStealthReduction(state.gang);
  const evPolMult = getCityCustomsEventModifiers(state.mapEvents, state.cityId).policeMult;
  const itemStockCap = Math.max(
    sc.minItemCap,
    entry.maxStock || getEffectiveItemMarketCap(city, commodityId, 'stock')
  );
  const heatGain = computeTradeHeatGain({
    qty: actualQty,
    weightPerUnit: item.weight,
    tradeValue: cost,
    itemHeatFactor: item.heatFactor,
    cityMarketCapacity: city.marketCapacity,
    effectiveItemCap: itemStockCap,
    cityPoliceMult: city.policeMult,
    eventPoliceMult: evPolMult,
    diffHeatGainMult: diff.heatGainMult,
    stealthMult,
    wantedStars: getPlayerWantedStars(state),
    isSell: false,
  });

  const nextSat = applyTradeSaturation(state.saturation, state.cityId, commodityId, -actualQty);
  const thirstDelta = Math.min(sc.buyThirstMax, (actualQty / itemStockCap) * sc.buyThirstScale);
  const nextThirst = adjustCityThirst(state.thirst, state.cityId, commodityId, thirstDelta);

  return recordLedger(
    {
      ...paid,
      heat: clamp(roundTo(safeNonNeg(state.heat) + heatGain, 1), 0, 100),
      inventory: {
        ...state.inventory,
        [commodityId]: { qty: merged.qty, avgCost: merged.avgCost, purity: merged.purity },
      },
      prices: {
        ...state.prices,
        [commodityId]: {
          ...entry,
          stock: Math.max(0, availableStock - actualQty),
          thirst: Math.round(nextThirst[state.cityId]?.[commodityId] ?? 0),
        },
      },
      streetBoughtToday: {
        ...(state.streetBoughtToday || {}),
        [commodityId]: safeNonNegInt(state.streetBoughtToday?.[commodityId]) + actualQty,
      },
      saturation: nextSat,
      thirst: nextThirst,
    },
    {
      category: 'trade',
      kind: 'buy',
      cityId: state.cityId,
      itemId: commodityId,
      qty: actualQty,
      unitPrice: effectiveUnitPrice,
      cashDelta: -cost,
      titleAr: `شراء ${actualQty} ${item.nameAr}`,
      titleEn: `Bought ${actualQty}x ${item.nameEn}`,
      detailAr: `${city.nameAr} • $${formatUsd(effectiveUnitPrice)}/وحدة • الإجمالي -$${formatUsd(cost)}`,
      detailEn: `${city.nameEn} • $${formatUsd(effectiveUnitPrice)}/u • Total -$${formatUsd(cost)}`,
      severity: 'neutral',
      heatDelta: roundTo(heatGain, 1),
      factors: buildTradeBuyFactors({
        marketPrice: entry.price,
        brokerTaxRate: brokerTax,
        effectiveUnitPrice,
        qty: actualQty,
        totalCost: cost,
        heatGain,
        newAvgCost: merged.avgCost,
      }),
    },
    { totalTradeCost: cost }
  );
}

export function sellCommodity(
  state: GameState,
  commodityId: string,
  qty: number,
  actorId: string = 'player'
): GameState {
  const safeQty = Number.isFinite(qty) ? Math.floor(qty) : 0;
  if (safeQty <= 0 || isActionCrisisLocked(state) || isLayingLow(state)) return state;
  const item = COMMODITY_MAP[commodityId];
  const owned = state.inventory[commodityId];
  const entry = state.prices?.[commodityId];
  const city = CITY_MAP[state.cityId];
  const ownedQty = safeNonNegInt(owned?.qty);
  if (!item || !owned || ownedQty <= 0 || !entry || !city) return state;

  const sc = STREET_ACTION_CONSTANTS;
  const availableDemand = safeNonNegInt(entry.demand, sc.fallbackMarketDepth);
  const actualQty = Math.min(safeQty, ownedQty, availableDemand);
  if (actualQty <= 0) return state;

  const brokerTax = getEffectiveBrokerTax(state);
  const purityMult = safeNonNeg(owned.purity, 1) || 1;
  const thirstVal = safeNonNeg(entry.thirst ?? state.thirst?.[state.cityId]?.[commodityId]);
  const monEval = getMonopolyPolicySellMultiplier(state, state.cityId, commodityId, thirstVal, actorId);
  const policyMult = monEval.mult;

  const effectiveUnitPrice = Math.max(
    1,
    Math.round(safeNonNeg(entry.price) * purityMult * policyMult * (1 - brokerTax))
  );
  const revenue = effectiveUnitPrice * actualQty;

  const remaining = ownedQty - actualQty;
  const nextInv = { ...state.inventory };
  if (remaining <= 0) delete nextInv[commodityId];
  else nextInv[commodityId] = { ...owned, qty: remaining };

  const diff = getDifficultyConfig(state.difficulty);
  const stealthMult = 1 - getDistributionStealthReduction(state.gang);
  const evPolMult = getCityCustomsEventModifiers(state.mapEvents, state.cityId).policeMult;
  const itemDemandCap = Math.max(
    sc.minItemCap,
    entry.maxDemand || getEffectiveItemMarketCap(city, commodityId, 'demand')
  );
  const heatGain = computeTradeHeatGain({
    qty: actualQty,
    weightPerUnit: item.weight,
    tradeValue: revenue,
    itemHeatFactor: item.heatFactor,
    cityMarketCapacity: city.marketCapacity,
    effectiveItemCap: itemDemandCap,
    cityPoliceMult: city.policeMult,
    eventPoliceMult: evPolMult,
    diffHeatGainMult: diff.heatGainMult,
    stealthMult,
    wantedStars: getPlayerWantedStars(state),
    isSell: true,
  });

  const nextSat = applyTradeSaturation(state.saturation, state.cityId, commodityId, actualQty);
  const thirstRelief = -Math.min(sc.sellThirstMax, (actualQty / itemDemandCap) * sc.sellThirstScale);
  const nextThirst = adjustCityThirst(state.thirst, state.cityId, commodityId, thirstRelief);

  const rawShareGain =
    Math.min(sc.sellShareMax, (actualQty / Math.max(sc.minItemCap, itemDemandCap)) * sc.sellShareScale) *
    (monEval.policy === 'undercut' ? MONOPOLY_CONFIG.undercutShareMult : 1.0);
  const nextMarketControl = applyMarketShareGain(
    state.marketControl,
    state.cityId,
    commodityId,
    actorId,
    rawShareGain
  );

  let nextState: GameState = {
    ...state,
    dirtyCash: safeNonNeg(state.dirtyCash) + revenue,
    heat: clamp(roundTo(safeNonNeg(state.heat) + heatGain, 1), 0, 100),
    inventory: nextInv,
    prices: {
      ...state.prices,
      [commodityId]: {
        ...entry,
        demand: Math.max(0, availableDemand - actualQty),
        thirst: Math.round(nextThirst[state.cityId]?.[commodityId] ?? 0),
      },
    },
    saturation: nextSat,
    thirst: nextThirst,
    marketControl: nextMarketControl,
  };

  const avgCost = safeNonNeg(owned.avgCost);
  const realizedProfit = (effectiveUnitPrice - avgCost) * actualQty;
  const tradeRp = computeTradeProfitRp(realizedProfit, purityMult);
  if (tradeRp > 0) {
    nextState = awardReputation(
      nextState,
      tradeRp,
      `صفقة مربحة (${item.nameAr})`,
      `Profitable sale (${item.nameEn})`,
      { isTradeProfit: true, actorId }
    );
  }
  if (purityMult >= sc.pureSaleMinPurity && realizedProfit > 0) {
    nextState = awardReputation(
      nextState,
      sc.pureSaleMilestoneRp,
      'إنجاز: أول صفقة بضاعة فائقة النقاء (1.2x+)',
      'Milestone: First high-purity (1.2x+) sale',
      { milestoneKey: 'pure_sale', actorId }
    );
  }
  if (
    realizedProfit >= sc.cleanTradeMinProfit &&
    revenue > 0 &&
    realizedProfit / revenue >= sc.cleanTradeMinMargin
  ) {
    const uwGain =
      purityMult >= sc.cleanTradeHighPurity ? sc.cleanTradeHighHonor : sc.cleanTradeStdHonor;
    nextState = shiftUnderworldRep(
      nextState,
      uwGain,
      `صفقة تجارية نظيفة وموثوقة (${item.nameAr})`,
      `Clean reliable trade (${item.nameEn})`
    );
  }

  return recordLedger(
    nextState,
    {
      category: 'trade',
      kind: 'sell',
      cityId: state.cityId,
      itemId: commodityId,
      qty: actualQty,
      unitPrice: effectiveUnitPrice,
      cashDelta: revenue,
      profit: realizedProfit,
      titleAr: `بيع ${actualQty} ${item.nameAr}`,
      titleEn: `Sold ${actualQty}x ${item.nameEn}`,
      detailAr: `${city.nameAr} • $${formatUsd(effectiveUnitPrice)}/وحدة (متوسط $${formatUsd(avgCost)}) • صافي: ${realizedProfit === 0 ? '$0' : realizedProfit > 0 ? `+$${formatUsd(realizedProfit)}` : `-$${formatUsd(Math.abs(realizedProfit))}`}`,
      detailEn: `${city.nameEn} • $${formatUsd(effectiveUnitPrice)}/u (avg $${formatUsd(avgCost)}) • P&L: ${realizedProfit === 0 ? '$0' : realizedProfit > 0 ? `+$${formatUsd(realizedProfit)}` : `-$${formatUsd(Math.abs(realizedProfit))}`}`,
      severity: realizedProfit >= 0 ? 'positive' : 'warn',
      heatDelta: roundTo(heatGain, 1),
      ...(tradeRp > 0 ? { rpDelta: tradeRp } : {}),
      factors: buildTradeSellFactors({
        marketPrice: entry.price,
        purityMult,
        policyMult,
        brokerTaxRate: brokerTax,
        effectiveUnitPrice,
        avgCost,
        qty: actualQty,
        revenue,
        realizedProfit,
        heatGain,
        tradeRp,
      }),
    },
    { totalTradeRevenue: revenue, totalRealizedProfit: realizedProfit }
  );
}

export function dumpCargo(
  state: GameState,
  commodityId: string,
  qty: number,
  actorId: string = 'player'
): GameState {
  if (!Number.isFinite(qty) || qty <= 0 || isActionCrisisLocked(state)) return state;
  const item = COMMODITY_MAP[commodityId];
  const owned = state.inventory[commodityId];
  const ownedQty = safeNonNegInt(owned?.qty);
  if (!item || !owned || ownedQty <= 0) return state;

  const dumpQty = Math.floor(Math.min(qty, ownedQty));
  if (dumpQty <= 0) return state;

  const remaining = ownedQty - dumpQty;
  const nextInv = { ...state.inventory };
  if (remaining <= 0) delete nextInv[commodityId];
  else nextInv[commodityId] = { ...owned, qty: remaining };

  const bookLoss = Math.round(dumpQty * safeNonNeg(owned.avgCost));
  const weightFreed = roundTo(dumpQty * item.weight, 2);

  let next = appendLog(
    { ...state, inventory: nextInv },
    'warn',
    `تخلصت من ${dumpQty} ${item.nameAr} (-${weightFreed}w) لتخفيف خطر الجمارك والمضبوطات.`,
    `Dumped ${dumpQty}x ${item.nameEn} (-${weightFreed}w) to reduce customs & seizure exposure.`
  );
  next = recordLedger(
    next,
    {
      category: 'trade',
      kind: 'dump_cargo',
      cityId: state.cityId,
      itemId: commodityId,
      qty: dumpQty,
      unitPrice: owned.avgCost,
      profit: bookLoss > 0 ? -bookLoss : undefined,
      titleAr: `التخلص من بضاعة: ${dumpQty} ${item.nameAr}`,
      titleEn: `Dumped Cargo: ${dumpQty}x ${item.nameEn}`,
      detailAr: `تحرير ${weightFreed}w • خسارة دفترية ${bookLoss > 0 ? `-$${formatUsd(bookLoss)}` : '$0'} (بدون خفض Heat)`,
      detailEn: `Freed ${weightFreed}w • Book loss ${bookLoss > 0 ? `-$${formatUsd(bookLoss)}` : '$0'} (Heat unchanged)`,
      severity: 'warn',
    },
    { totalCargoDumpedUnits: dumpQty }
  );

  return checkBankruptcy(next, actorId);
}

export function payDebt(
  state: GameState,
  amount: number,
  actorId: string = 'player'
): GameState {
  if (isActionCrisisLocked(state) || !Number.isFinite(amount) || amount <= 0) return state;
  const safeDebt = safeNonNeg(state.debt);
  const totalCash = safeNonNeg(state.dirtyCash) + safeNonNeg(state.cleanCash);
  const amt = Math.floor(Math.min(amount, safeDebt, totalCash));
  if (amt <= 0) return state;

  const paid = spendCash(state, amt, false);
  if (!paid) return state;

  const sc = STREET_ACTION_CONSTANTS;
  const prevLoanShark = normalizeLoanSharkState(state.loanShark);
  const nextDebt = Math.max(0, safeDebt - amt);
  const nextLoanShark = onDebtRepaidLoanShark(state, amt, nextDebt);
  let next = appendLog(
    { ...paid, debt: nextDebt, loanShark: nextLoanShark },
    'success',
    `سددت $${formatUsd(amt)} من الدين.`,
    `Paid $${formatUsd(amt)} toward your debt.`
  );
  next = recordLedger(
    next,
    {
      category: 'finance',
      kind: 'pay_debt',
      cityId: state.cityId,
      cashDelta: -amt,
      debtDelta: -amt,
      titleAr: `سداد دين (-$${formatUsd(amt)})`,
      titleEn: `Debt Repayment (-$${formatUsd(amt)})`,
      detailAr: `الدين المتبقي: $${formatUsd(nextDebt)}`,
      detailEn: `Remaining Debt: $${formatUsd(nextDebt)}`,
      severity: nextDebt === 0 ? 'positive' : 'neutral',
    },
    { totalDebtPaid: amt }
  );
  if (safeDebt > 0 && nextDebt === 0) {
    next = awardReputation(
      next,
      sc.debtFreeMilestoneRp,
      'إنجاز: سداد كامل الديون والتحرر المالي',
      'Milestone: Cleared all Debt completely',
      { milestoneKey: 'debt_free', actorId }
    );
    if (prevLoanShark.loansTaken > 0) {
      next = shiftUnderworldRep(
        next,
        sc.loanSharkPayoffHonor,
        'سداد كامل قرض المرابي بكلمة شرف',
        'Honored full Loan Shark debt payoff'
      );
    }
  }
  return checkBankruptcy(next, actorId);
}

export function takeEmergencyLoan(state: GameState): GameState {
  const status = getLoanSharkStatus(state);
  if (!status.eligible) return state;

  const prevLs = normalizeLoanSharkState(state.loanShark);
  const loanAmount = status.loanAmount;
  const debtAdded = status.debtAdded;
  const feePct = Math.round(status.feeRate * 100);
  const nextCollectorDue =
    prevLs.collectorDueDay > state.day ? prevLs.collectorDueDay : state.day + status.graceDays;

  let loaned = appendLog(
    {
      ...state,
      dirtyCash: safeNonNeg(state.dirtyCash) + loanAmount,
      debt: safeNonNeg(state.debt) + debtAdded,
      heat: clamp(roundTo(safeNonNeg(state.heat) + STREET_ACTION_CONSTANTS.loanSharkHeatGain, 1), 0, 100),
      loanShark: {
        ...prevLs,
        loansTaken: prevLs.loansTaken + 1,
        lastLoanDay: state.day,
        collectorDueDay: nextCollectorDue,
      },
    },
    'warn',
    `اقترضت $${formatUsd(loanAmount)} من المرابي (عمولة +${feePct}% = +$${formatUsd(debtAdded)} دين • مهلة المحصّلين: ${status.graceDays} يوم).`,
    `Borrowed $${formatUsd(loanAmount)} from Loan Shark (+${feePct}% fee = +$${formatUsd(debtAdded)} debt • Collector grace: ${status.graceDays}d).`
  );

  loaned = recordLedger(
    loaned,
    {
      category: 'finance',
      kind: 'loan_shark',
      cityId: state.cityId,
      cashDelta: loanAmount,
      debtDelta: debtAdded,
      titleAr: `قرض مرابي (+$${formatUsd(loanAmount)})`,
      titleEn: `Loan Shark Borrow (+$${formatUsd(loanAmount)})`,
      detailAr: `عمولة +${feePct}% (+$${formatUsd(debtAdded)} للدين) • مهلة المحصّلين حتى يوم ${nextCollectorDue}`,
      detailEn: `+${feePct}% fee (+$${formatUsd(debtAdded)} debt) • Collectors due Day ${nextCollectorDue}`,
      severity: 'warn',
    },
    { totalLoansBorrowed: loanAmount }
  );

  return penalizeReputation(loaned, {
    flatPenalty: REPUTATION_CONSTANTS.loanSharkRpPenalty,
    reasonAr: 'الاقتراض من المرابي يضعف هيبتك',
    reasonEn: 'Borrowed from Loan Shark',
  });
}

export function doStreetHustle(state: GameState): GameState {
  const diff = getDifficultyConfig(state.difficulty);
  if (
    !diff.allowStreetHustle ||
    state.hustledToday ||
    isActionCrisisLocked(state) ||
    isLayingLow(state)
  ) {
    return state;
  }

  const sc = STREET_ACTION_CONSTANTS;
  const totalLiquidFunds =
    safeNonNeg(state.dirtyCash) +
    safeNonNeg(state.cleanCash) +
    safeNonNeg(state.bank?.checking) +
    safeNonNeg(state.bank?.offshore);
  const invCount = Object.values(state.inventory || {}).filter((x) => x && safeNonNeg(x.qty) > 0).length;
  const hasAssetsOrStash =
    (state.assets?.length ?? 0) > 0 ||
    Object.values(state.stashHouses || {}).some((h) =>
      Object.values(h?.items || {}).some((it) => it && safeNonNeg(it.qty) > 0)
    );
  if (totalLiquidFunds >= sc.hustleMaxLiquidGate || invCount > 0 || hasAssetsOrStash) return state;

  const payout = sc.hustlePayout;
  const hustled = appendLog(
    {
      ...state,
      dirtyCash: safeNonNeg(state.dirtyCash) + payout,
      heat: clamp(roundTo(safeNonNeg(state.heat) + sc.hustleHeatGain, 1), 0, 100),
      hustledToday: true,
    },
    'warn',
    `نفذت شغلانة شارع سريعة وكسبت $${formatUsd(payout)} (+${sc.hustleHeatGain}% Heat).`,
    `Pulled a quick Street Hustle for $${formatUsd(payout)} (+${sc.hustleHeatGain}% Heat).`
  );
  return recordLedger(hustled, {
    category: 'finance',
    kind: 'street_hustle',
    cityId: state.cityId,
    cashDelta: payout,
    titleAr: `شغلانة شارع طارئة (+$${formatUsd(payout)})`,
    titleEn: `Emergency Street Hustle (+$${formatUsd(payout)})`,
    detailAr: `دخل كاش قذر طارئ (+${sc.hustleHeatGain}% Heat)`,
    detailEn: `Emergency dirty cash (+${sc.hustleHeatGain}% Heat)`,
    severity: 'warn',
  });
}

export function launderMoney(state: GameState, amount: number): GameState {
  if (isActionCrisisLocked(state)) return state;
  const amt = safeCappedFloor(amount, state.dirtyCash);
  if (amt <= 0) return state;

  const sc = STREET_ACTION_CONSTANTS;
  const frontIdx = clamp(safeNonNegInt(state.frontLevel), 0, FRONT_UPGRADES.length - 1);
  const front = FRONT_UPGRADES[frontIdx];
  const effectiveCap = getEffectiveDailyLaunderCap(state);
  const citySuspMult = CITY_MAP[state.cityId]?.traits?.launderSuspMult ?? 1.0;
  const netClean = Math.round(amt * (1 - front.feeRate));
  const nextLaunderedToday = safeNonNeg(state.launderedToday) + amt;

  const diffSuspMult = getDifficultyConfig(state.difficulty).suspicionMult;
  let suspicionGain = 0;
  if (nextLaunderedToday > effectiveCap) {
    const excessRatio = (nextLaunderedToday - effectiveCap) / Math.max(1, effectiveCap);
    suspicionGain = Math.round(
      (sc.launderExcessBaseSusp + excessRatio * sc.launderExcessSlopeSusp) *
        citySuspMult *
        diffSuspMult
    );
  }

  let next: GameState = {
    ...state,
    dirtyCash: safeNonNeg(state.dirtyCash) - amt,
    cleanCash: safeNonNeg(state.cleanCash) + netClean,
    launderedToday: nextLaunderedToday,
    suspicion: clamp(safeNonNeg(state.suspicion) + suspicionGain, 0, 100),
  };

  if (suspicionGain > 0) {
    next = appendLog(
      next,
      'warn',
      `تجاوزت السعة الآمنة للغسيل اليوم! ارتفع الشك المالي (+${suspicionGain}%).`,
      `Exceeded safe daily laundering cap! Audit suspicion rose (+${suspicionGain}%).`
    );
  }
  const launderFee = amt - netClean;
  return recordLedger(
    next,
    {
      category: 'finance',
      kind: 'launder',
      cityId: state.cityId,
      cashDelta: launderFee > 0 ? -launderFee : undefined,
      titleAr: `غسيل أموال ($${formatUsd(amt)} ← $${formatUsd(netClean)} نضيف)`,
      titleEn: `Laundered $${formatUsd(amt)} → $${formatUsd(netClean)} Clean`,
      detailAr: `عمولة الواجهة (${Math.round(front.feeRate * 100)}%): ${launderFee > 0 ? `-$${formatUsd(launderFee)}` : '$0'}${suspicionGain > 0 ? ` • +${suspicionGain}% شك` : ''}`,
      detailEn: `Front fee (${Math.round(front.feeRate * 100)}%): ${launderFee > 0 ? `-$${formatUsd(launderFee)}` : '$0'}${suspicionGain > 0 ? ` • +${suspicionGain}% Suspicion` : ''}`,
      severity: suspicionGain > 0 ? 'warn' : 'neutral',
    },
    { totalLaunderFees: launderFee }
  );
}

export function upgradeFront(state: GameState): GameState {
  if (isActionCrisisLocked(state)) return state;
  const nextLvl = safeNonNegInt(state.frontLevel) + 1;
  const target = FRONT_UPGRADES[nextLvl];
  if (!target) return state;

  const paid = spendCash(state, target.cost, true);
  if (!paid) return state;

  const next = appendLog(
    { ...paid, frontLevel: nextLvl },
    'success',
    `تم تطوير الواجهة الشرعية إلى: ${target.nameAr}!`,
    `Upgraded Legal Front to: ${target.nameEn}!`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'upgrade_front',
    cityId: state.cityId,
    cashDelta: -target.cost,
    titleAr: `ترقية الواجهة الشرعية: ${target.nameAr}`,
    titleEn: `Upgraded Legal Front: ${target.nameEn}`,
    detailAr: `سقف الغسيل $${formatUsd(target.dailyCap)}/يوم • دخل نضيف +$${formatUsd(target.passiveIncome)}/يوم`,
    detailEn: `Safe cap $${formatUsd(target.dailyCap)}/d • Clean income +$${formatUsd(target.passiveIncome)}/d`,
    severity: 'positive',
  });
}

export function upgradeCargo(state: GameState): GameState {
  if (isActionCrisisLocked(state)) return state;
  const nextLvl = safeNonNegInt(state.cargoLevel) + 1;
  const target = CARGO_UPGRADES[nextLvl];
  if (!target) return state;

  const paid = spendCash(state, target.cost, true);
  if (!paid) return state;

  const next = appendLog(
    { ...paid, cargoLevel: nextLvl },
    'success',
    `تم تطوير اللوجستيات إلى: ${target.nameAr} (سعة ${target.capacity}).`,
    `Upgraded Logistics to: ${target.nameEn} (${target.capacity} capacity).`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'upgrade_cargo',
    cityId: state.cityId,
    cashDelta: -target.cost,
    titleAr: `ترقية اللوجستيات: ${target.nameAr}`,
    titleEn: `Upgraded Cargo Fleet: ${target.nameEn}`,
    detailAr: `السعة الجديدة: ${target.capacity}w`,
    detailEn: `New capacity: ${target.capacity}w`,
    severity: 'positive',
  });
}

export function getFrontDowngradeStatus(state: GameState): {
  eligible: boolean;
  refund: number;
  targetLevel: number;
  reasonAr: string;
  reasonEn: string;
} {
  const curLvl = clamp(safeNonNegInt(state.frontLevel), 0, FRONT_UPGRADES.length - 1);
  if (curLvl <= 0) {
    return { eligible: false, refund: 0, targetLevel: 0, reasonAr: '', reasonEn: '' };
  }
  const prevLvl = curLvl - 1;
  const curFront = FRONT_UPGRADES[curLvl];
  const refund = Math.round(curFront.cost * LIQUIDATION_REFUND_RATE);

  if (isActionCrisisLocked(state)) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: 'مغلق أثناء الأزمات أو الانتخابات.',
      reasonEn: 'Blocked during active crisis or election.',
    };
  }

  const assets = state.assets || [];
  const nextAssetCap = getMaxAssets(prevLvl);
  if (assets.length > nextAssetCap) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `لديك ${assets.length} منشآت، والحد الأقصى لـ Lv.${prevLvl + 1} هو ${nextAssetCap}. صفِّ منشأة أولاً.`,
      reasonEn: `You own ${assets.length} facilities; Front Lv.${prevLvl + 1} cap is ${nextAssetCap}. Liquidate first.`,
    };
  }

  for (const a of assets) {
    const bp = ASSET_BLUEPRINT_MAP[a.typeId];
    const mCfg = PRODUCTION_METHODS[a.method];
    const cCfg = INPUT_CONTRACTS[a.inputContract];
    if (
      (bp && bp.unlockFrontLevel > prevLvl) ||
      (mCfg && mCfg.minFrontLevel > prevLvl) ||
      (cCfg && cCfg.minFrontLevel > prevLvl)
    ) {
      return {
        eligible: false,
        refund,
        targetLevel: prevLvl,
        reasonAr: `أحد مصانعك (أو أسلوبه/عقده) يتطلب واجهة Lv.${curLvl + 1}. عدّله أو صفّه أولاً.`,
        reasonEn: `An active facility (or its method/contract) requires Front Lv.${curLvl + 1}. Adjust or liquidate first.`,
      };
    }
  }

  const norm = normalizeGangState(state.gang);
  const nextEnfCap = getMaxEnforcers(prevLvl);
  if (norm.enforcers > nextEnfCap) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `لديك ${norm.enforcers} مقاتل، وحد Lv.${prevLvl + 1} هو ${nextEnfCap}. سرّح الزيادة أولاً.`,
      reasonEn: `You have ${norm.enforcers} fighters; Front Lv.${prevLvl + 1} cap is ${nextEnfCap}. Dismiss excess first.`,
    };
  }

  for (const r of COMBAT_RANKS) {
    if (norm.combatUnits[r.id] > 0 && r.minFrontLevel > prevLvl) {
      return {
        eligible: false,
        refund,
        targetLevel: prevLvl,
        reasonAr: `رتبة ${r.nameAr} تتطلب واجهة Lv.${r.minFrontLevel + 1}. سرّحهم أولاً.`,
        reasonEn: `${r.nameEn} require Front Lv.${r.minFrontLevel + 1}. Dismiss them first.`,
      };
    }
  }

  return { eligible: true, refund, targetLevel: prevLvl, reasonAr: '', reasonEn: '' };
}

export function downgradeFront(state: GameState): GameState {
  const st = getFrontDowngradeStatus(state);
  if (!st.eligible) return state;

  const prev = FRONT_UPGRADES[st.targetLevel];
  const curLvl = clamp(safeNonNegInt(state.frontLevel), 0, FRONT_UPGRADES.length - 1);
  const sold = FRONT_UPGRADES[curLvl];
  const suspGain = STREET_ACTION_CONSTANTS.downgradeFrontAuditSusp;
  const prevSusp = safeNonNeg(state.suspicion);
  const nextSusp = clamp(roundTo(prevSusp + suspGain, 1), 0, 100);
  const actualSuspDelta = roundTo(nextSusp - prevSusp, 1);

  const next = appendLog(
    {
      ...state,
      cleanCash: safeNonNeg(state.cleanCash) + st.refund,
      suspicion: nextSusp,
      frontLevel: st.targetLevel,
    },
    'info',
    `بعت/خفّضت الواجهة الشرعية (${sold.nameAr} ← ${prev.nameAr}) واسترددت +$${formatUsd(st.refund)} كاش نضيف (+${suspGain}% شك ضريبي).`,
    `Downgraded Legal Front (${sold.nameEn} → ${prev.nameEn}) for +$${formatUsd(st.refund)} Clean Cash (+${suspGain}% Audit Suspicion).`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'downgrade_front',
    cityId: state.cityId,
    cashDelta: st.refund,
    suspicionDelta: actualSuspDelta > 0 ? actualSuspDelta : undefined,
    titleAr: `تخفيض الواجهة الشرعية: ${prev.nameAr}`,
    titleEn: `Downgraded Legal Front: ${prev.nameEn}`,
    detailAr: `تصفية 55% إلى الكاش النظيف: +$${formatUsd(st.refund)} • أثر ضريبي +${suspGain}% شك`,
    detailEn: `55% sale to Clean Cash: +$${formatUsd(st.refund)} • +${suspGain}% audit trail`,
    severity: 'neutral',
  });
}

export function getCargoDowngradeStatus(state: GameState): {
  eligible: boolean;
  refund: number;
  targetLevel: number;
  reasonAr: string;
  reasonEn: string;
} {
  const curLvl = clamp(safeNonNegInt(state.cargoLevel), 0, CARGO_UPGRADES.length - 1);
  if (curLvl <= 0) {
    return { eligible: false, refund: 0, targetLevel: 0, reasonAr: '', reasonEn: '' };
  }
  const prevLvl = curLvl - 1;
  const curCargo = CARGO_UPGRADES[curLvl];
  const refund = Math.round(curCargo.cost * LIQUIDATION_REFUND_RATE);

  if (isActionCrisisLocked(state)) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: 'مغلق أثناء الأزمات أو الانتخابات.',
      reasonEn: 'Blocked during active crisis or election.',
    };
  }

  const usedCargo = getCargoUsed(state.inventory);
  const nextCap = getCargoCapacity({ ...state, cargoLevel: prevLvl });
  if (usedCargo > nextCap) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `حمولة جيبك (${usedCargo}w) تتجاوز السعة الجديدة (${nextCap}w). خفّف الشحنة أولاً.`,
      reasonEn: `Pocket cargo (${usedCargo}w) exceeds downgraded cap (${nextCap}w). Unload cargo first.`,
    };
  }

  const norm = normalizeGangState(state.gang);
  const nextRunCap = getMaxRunners(prevLvl);
  if (norm.runners > nextRunCap) {
    return {
      eligible: false,
      refund,
      targetLevel: prevLvl,
      reasonAr: `لديك ${norm.runners} موزّع، وحد Lv.${prevLvl + 1} هو ${nextRunCap}. سرّح الزيادة أولاً.`,
      reasonEn: `You have ${norm.runners} distributors; Cargo Lv.${prevLvl + 1} cap is ${nextRunCap}. Dismiss excess first.`,
    };
  }

  for (const r of RUNNER_RANKS) {
    if (norm.runnerUnits[r.id] > 0 && r.minCargoLevel > prevLvl) {
      return {
        eligible: false,
        refund,
        targetLevel: prevLvl,
        reasonAr: `رتبة ${r.nameAr} تتطلب أسطول شحن Lv.${r.minCargoLevel + 1}. سرّحهم أولاً.`,
        reasonEn: `${r.nameEn} require Cargo Lv.${r.minCargoLevel + 1}. Dismiss them first.`,
      };
    }
  }

  return { eligible: true, refund, targetLevel: prevLvl, reasonAr: '', reasonEn: '' };
}

export function downgradeCargo(state: GameState): GameState {
  const st = getCargoDowngradeStatus(state);
  if (!st.eligible) return state;

  const prev = CARGO_UPGRADES[st.targetLevel];
  const curLvl = clamp(safeNonNegInt(state.cargoLevel), 0, CARGO_UPGRADES.length - 1);
  const sold = CARGO_UPGRADES[curLvl];
  const next = appendLog(
    { ...state, dirtyCash: safeNonNeg(state.dirtyCash) + st.refund, cargoLevel: st.targetLevel },
    'info',
    `بعت/خفّضت أسطول الشحن (${sold.nameAr} ← ${prev.nameAr}) واسترددت +$${formatUsd(st.refund)}.`,
    `Downgraded Cargo Fleet (${sold.nameEn} → ${prev.nameEn}) for +$${formatUsd(st.refund)}.`
  );
  return recordLedger(next, {
    category: 'empire',
    kind: 'downgrade_cargo',
    cityId: state.cityId,
    cashDelta: st.refund,
    titleAr: `تخفيض أسطول الشحن: ${prev.nameAr}`,
    titleEn: `Downgraded Cargo Fleet: ${prev.nameEn}`,
    detailAr: `تصفية 55%: +$${formatUsd(st.refund)} • السعة ${prev.capacity}w • التشغيل $${formatUsd(prev.dailyUpkeep)}/يوم`,
    detailEn: `55% sale: +$${formatUsd(st.refund)} • ${prev.capacity}w cap • upkeep $${formatUsd(prev.dailyUpkeep)}/d`,
    severity: 'neutral',
  });
}
