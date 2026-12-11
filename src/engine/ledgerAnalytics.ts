import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { CARGO_UPGRADES, FRONT_UPGRADES, getGangDailyWages } from '../data/upgrades';
import { getAssetDailyOpEx } from './assets';
import { HEAT_OPS_CONFIG, isLayingLow } from './heatOps';
import { normalizeLedgerState } from './ledger';
import { getNetWorth } from './market';
import {
  DailyLedgerSnapshot,
  GameState,
  LedgerEntry,
  LedgerFactor,
} from './types';

export function getBankTotal(state: GameState): number {
  const cds = (state.bank?.cds || []).reduce((sum, c) => sum + c.principal, 0);
  const bonds = (state.bank?.bonds || []).reduce((sum, b) => sum + b.principal, 0);
  return Math.round(
    (state.bank?.checking || 0) + (state.bank?.offshore || 0) + cds + bonds
  );
}

/**
 * Exact total cash & financial holdings across Dirty Cash, Clean Cash, Checking,
 * Offshore, Term CDs, and Bonds — used as the Single Source of Truth for Daily Bridge math.
 */
export function getTotalLiquidAndBank(state: GameState): number {
  return Math.round((state.dirtyCash || 0) + (state.cleanCash || 0) + getBankTotal(state));
}

export function buildTradeBuyFactors(params: {
  marketPrice: number;
  brokerTaxRate: number;
  effectiveUnitPrice: number;
  qty: number;
  totalCost: number;
  heatGain: number;
  newAvgCost: number;
}): LedgerFactor[] {
  const factors: LedgerFactor[] = [
    { code: 'market_price', val: Math.round(params.marketPrice), unit: '$', tone: 'info' },
  ];
  if (params.brokerTaxRate > 0) {
    factors.push({
      code: 'broker_tax',
      val: Math.round(params.brokerTaxRate * 100),
      unit: '%',
      tone: 'warn',
    });
  }
  factors.push(
    { code: 'unit_price', val: Math.round(params.effectiveUnitPrice), unit: '$', tone: 'info' },
    { code: 'total_cost', val: -Math.round(params.totalCost), unit: '$', tone: 'neg' },
    { code: 'new_avg_cost', val: Math.round(params.newAvgCost), unit: '$', tone: 'info' }
  );
  const roundedHeat = Math.round(params.heatGain * 10) / 10;
  if (roundedHeat > 0) {
    factors.push({ code: 'heat_gain', val: roundedHeat, unit: '%', tone: 'warn' });
  }
  return factors;
}

export function buildTradeSellFactors(params: {
  marketPrice: number;
  purityMult: number;
  policyMult: number;
  brokerTaxRate: number;
  effectiveUnitPrice: number;
  avgCost: number;
  qty: number;
  revenue: number;
  realizedProfit: number;
  heatGain: number;
  tradeRp: number;
}): LedgerFactor[] {
  const factors: LedgerFactor[] = [
    { code: 'market_price', val: Math.round(params.marketPrice), unit: '$', tone: 'info' },
  ];
  if (Math.abs(params.purityMult - 1) >= 0.01) {
    factors.push({
      code: 'purity_mult',
      val: Number(params.purityMult.toFixed(2)),
      unit: 'x',
      tone: params.purityMult > 1 ? 'pos' : 'warn',
    });
  }
  if (Math.abs(params.policyMult - 1) >= 0.01) {
    factors.push({
      code: 'policy_mult',
      val: Number(params.policyMult.toFixed(2)),
      unit: 'x',
      tone: params.policyMult > 1 ? 'pos' : 'warn',
    });
  }
  if (params.brokerTaxRate > 0) {
    factors.push({
      code: 'broker_tax',
      val: -Math.round(params.brokerTaxRate * 100),
      unit: '%',
      tone: 'neg',
    });
  }
  const bookCost = Math.round(params.avgCost * params.qty);
  const marginPct = bookCost > 0 ? Math.round((params.realizedProfit / bookCost) * 100) : 0;

  factors.push(
    { code: 'unit_price', val: Math.round(params.effectiveUnitPrice), unit: '$', tone: 'info' },
    { code: 'avg_cost', val: Math.round(params.avgCost), unit: '$', tone: 'info' },
    {
      code: 'net_profit',
      val: Math.round(params.realizedProfit),
      unit: '$',
      tone: params.realizedProfit >= 0 ? 'pos' : 'neg',
    },
    {
      code: 'margin_pct',
      val: marginPct,
      unit: '%',
      tone: marginPct >= 0 ? 'pos' : 'neg',
    }
  );

  const roundedHeat = Math.round(params.heatGain * 10) / 10;
  if (roundedHeat > 0) {
    factors.push({ code: 'heat_gain', val: roundedHeat, unit: '%', tone: 'warn' });
  }
  if (params.tradeRp > 0) {
    factors.push({ code: 'trade_rp', val: Math.round(params.tradeRp), unit: 'rp', tone: 'pos' });
  }
  return factors;
}

export function buildDailyCashFactors(params: {
  frontPassive: number;
  councilTribute: number;
  vassalTribute?: number;
  monopolySkim?: number;
  dripRevenue: number;
  peakDumpRevenue?: number;
  wholesaleRevenue: number;
  wholesaleExpiryLiq: number;
  bulkAutoSales?: number;
  bulkAutoRefunds?: number;
  bankYield: number;
  playerLoanRepaid?: number;
  bankCreditAutoDebit?: number;
  bondDefaultLoss: number;
  frontCargoUpkeep: number;
  gangWages: number;
  hideoutUpkeep: number;
  actualCoreUpkeepPaid: number;
  assetOpExAndInputs: number;
  stashUpkeep: number;
  wholesaleCarryFees: number;
  actualEcoUpkeepPaid?: number;
  unpaidUpkeepShortfall: number;
  collectorCashSeized: number;
  taxAuditActualFine: number;
  powerVacuumExtorted?: number;
}): LedgerFactor[] {
  const out: LedgerFactor[] = [];
  if (params.frontPassive > 0) {
    out.push({ code: 'front_passive', val: params.frontPassive, unit: '$', tone: 'pos' });
  }
  if (params.councilTribute > 0) {
    out.push({ code: 'council_tribute', val: params.councilTribute, unit: '$', tone: 'pos' });
  }
  if (params.vassalTribute && params.vassalTribute > 0) {
    out.push({ code: 'vassal_tribute', val: params.vassalTribute, unit: '$', tone: 'pos' });
  }
  if (params.monopolySkim && params.monopolySkim > 0) {
    out.push({ code: 'monopoly_skim', val: params.monopolySkim, unit: '$', tone: 'pos' });
  }
  if (params.dripRevenue > 0) {
    out.push({ code: 'drip_sales', val: params.dripRevenue, unit: '$', tone: 'pos' });
  }
  if (params.peakDumpRevenue && params.peakDumpRevenue > 0) {
    out.push({ code: 'peak_dump_sales', val: params.peakDumpRevenue, unit: '$', tone: 'pos' });
  }
  if (params.bulkAutoSales && params.bulkAutoSales > 0) {
    out.push({ code: 'bulk_auto_sales', val: params.bulkAutoSales, unit: '$', tone: 'pos' });
  }
  if (params.bulkAutoRefunds && params.bulkAutoRefunds > 0) {
    out.push({ code: 'bulk_escrow_refund', val: params.bulkAutoRefunds, unit: '$', tone: 'pos' });
  }
  if (params.wholesaleRevenue > 0) {
    out.push({ code: 'wholesale_sales', val: params.wholesaleRevenue, unit: '$', tone: 'pos' });
  }
  if (params.wholesaleExpiryLiq > 0) {
    out.push({ code: 'wl_expiry_liq', val: params.wholesaleExpiryLiq, unit: '$', tone: 'pos' });
  }
  if (params.bankYield > 0) {
    out.push({ code: 'bank_yield', val: params.bankYield, unit: '$', tone: 'pos' });
  }
  if (params.playerLoanRepaid && params.playerLoanRepaid > 0) {
    out.push({ code: 'player_loan_repaid', val: params.playerLoanRepaid, unit: '$', tone: 'pos' });
  }
  if (params.bankCreditAutoDebit && params.bankCreditAutoDebit > 0) {
    out.push({ code: 'bank_credit_debit', val: -params.bankCreditAutoDebit, unit: '$', tone: 'neg' });
  }
  if (params.actualCoreUpkeepPaid > 0) {
    let remCore = params.actualCoreUpkeepPaid;
    const coreParts: [string, number][] = [
      ['front_cargo_upkeep', params.frontCargoUpkeep],
      ['gang_wages', params.gangWages],
      ['hideout_upkeep', params.hideoutUpkeep],
    ];
    for (const [code, planned] of coreParts) {
      if (planned <= 0 || remCore <= 0) continue;
      const paid = Math.min(planned, remCore);
      remCore -= paid;
      out.push({ code, val: -paid, unit: '$', tone: 'neg' });
    }
  }
  if (params.assetOpExAndInputs > 0) {
    out.push({ code: 'asset_costs', val: -params.assetOpExAndInputs, unit: '$', tone: 'neg' });
  }
  const plannedEco = params.stashUpkeep + params.wholesaleCarryFees;
  const ecoPaidCap =
    params.actualEcoUpkeepPaid !== undefined
      ? Math.max(0, Math.min(plannedEco, params.actualEcoUpkeepPaid))
      : plannedEco;
  if (ecoPaidCap > 0) {
    let remEco = ecoPaidCap;
    const ecoParts: [string, number][] = [
      ['stash_upkeep', params.stashUpkeep],
      ['wl_carry_fees', params.wholesaleCarryFees],
    ];
    for (const [code, planned] of ecoParts) {
      if (planned <= 0 || remEco <= 0) continue;
      const paid = Math.min(planned, remEco);
      remEco -= paid;
      out.push({ code, val: -paid, unit: '$', tone: 'neg' });
    }
  }
  if (params.bondDefaultLoss > 0) {
    out.push({ code: 'bond_default_loss', val: -params.bondDefaultLoss, unit: '$', tone: 'neg' });
  }
  if (params.collectorCashSeized > 0) {
    out.push({ code: 'collector_seized', val: -params.collectorCashSeized, unit: '$', tone: 'neg' });
  }
  if (params.taxAuditActualFine > 0) {
    out.push({ code: 'tax_audit_fine', val: -params.taxAuditActualFine, unit: '$', tone: 'neg' });
  }
  if (params.powerVacuumExtorted && params.powerVacuumExtorted > 0) {
    out.push({ code: 'power_vacuum_extort', val: -params.powerVacuumExtorted, unit: '$', tone: 'neg' });
  }
  if (params.unpaidUpkeepShortfall > 0) {
    out.push({ code: 'unpaid_shortfall', val: params.unpaidUpkeepShortfall, unit: '$', tone: 'warn' });
  }
  return out;
}

export function buildDailyHeatFactors(params: {
  assetHeat: number;
  ecoHeat: number;
  collectorHeat: number;
  councilHeat: number;
  auditHeat: number;
  baseCool: number;
  frontCool: number;
  lawyerCool: number;
  godfatherCool: number;
  goDarkCool: number;
  cityCool: number;
  heatFloor: number;
  clampedByFloor: boolean;
}): LedgerFactor[] {
  const out: LedgerFactor[] = [];
  const r1 = (n: number) => Math.round(n * 10) / 10;

  if (params.assetHeat > 0) {
    out.push({ code: 'heat_assets', val: r1(params.assetHeat), unit: '%', tone: 'warn' });
  }
  if (params.ecoHeat > 0) {
    out.push({ code: 'heat_eco', val: r1(params.ecoHeat), unit: '%', tone: 'warn' });
  }
  if (params.collectorHeat > 0) {
    out.push({ code: 'heat_collector', val: r1(params.collectorHeat), unit: '%', tone: 'neg' });
  }
  if (params.councilHeat > 0) {
    out.push({ code: 'heat_council', val: r1(params.councilHeat), unit: '%', tone: 'warn' });
  }
  if (params.auditHeat > 0) {
    out.push({ code: 'heat_audit', val: r1(params.auditHeat), unit: '%', tone: 'neg' });
  }
  if (params.baseCool > 0) {
    out.push({ code: 'cool_base', val: -r1(params.baseCool), unit: '%', tone: 'pos' });
  }
  if (params.frontCool > 0) {
    out.push({ code: 'cool_front', val: -r1(params.frontCool), unit: '%', tone: 'pos' });
  }
  if (params.lawyerCool > 0) {
    out.push({ code: 'cool_lawyer', val: -r1(params.lawyerCool), unit: '%', tone: 'pos' });
  }
  if (params.godfatherCool > 0) {
    out.push({ code: 'cool_godfather', val: -r1(params.godfatherCool), unit: '%', tone: 'pos' });
  }
  if (params.goDarkCool > 0) {
    out.push({ code: 'cool_godark', val: -r1(params.goDarkCool), unit: '%', tone: 'pos' });
  }
  if (params.cityCool > 0) {
    out.push({ code: 'cool_city', val: -r1(params.cityCool), unit: '%', tone: 'pos' });
  }
  if (params.clampedByFloor && params.heatFloor > 0) {
    out.push({ code: 'heat_floor_clamp', val: r1(params.heatFloor), unit: '%', tone: 'info' });
  }
  return out;
}

const CRISIS_KINDS = new Set<string>([
  'tax_audit',
  'bond_default',
  'debt_collector',
  'raid_escape',
  'firefight_loss',
  'raid_bribe_rejected',
  'arrest_seizure',
  'trial_plea',
  'trial_flip',
  'trial_conviction_prison',
  'trial_conviction_gameover',
  'asset_mutiny',
  'asset_raid_sealed',
  'asset_raid_dismantled',
  'heat_scapegoat',
  'law_blackmail_fail',
  'law_threat_fail',
  'law_mole_burned',
  'war_stronghold_fail',
  'mafia_family_extort',
  'power_vacuum_extort',
]);

export function isCrisisEntry(entry: LedgerEntry): boolean {
  if (entry.severity === 'danger') return true;
  if (CRISIS_KINDS.has(entry.kind)) return true;
  if (entry.kind === 'daily_pnl' && entry.severity === 'warn') return true;
  return false;
}

export interface BurnRateAnalysis {
  frontUpkeep: number;
  cargoUpkeep: number;
  gangWages: number;
  stashUpkeep: number;
  assetOpEx: number;
  hideoutUpkeep: number;
  dailyFixedUpkeep: number;
  dailyPassiveIncome: number;
  netDailyBurn: number;
  netDailySurplus: number;
  pocketLiquidity: number;
  totalLiquidity: number;
  pocketRunwayDays: number | null;
  totalRunwayDays: number | null;
}

export interface CommodityPerformance {
  commodityId: string;
  boughtQty: number;
  soldQty: number;
  totalSpent: number;
  totalRevenue: number;
  realizedProfit: number;
  avgBuyPrice: number;
  avgSellPrice: number;
  roiPct: number;
  tradesCount: number;
}

export interface CityPerformance {
  cityId: string;
  inflow: number;
  outflow: number;
  netCashFlow: number;
  realizedProfit: number;
  finesAndBribes: number;
  eventsCount: number;
  crisesCount: number;
}

export interface DayDossier {
  day: number;
  cityId: string;
  isLiveToday: boolean;
  snapshot: DailyLedgerSnapshot | null;
  entries: LedgerEntry[];
  manualCashDelta: number;
  dayRealizedProfit: number;
  crisesCount: number;
  riskFlags: string[];
  factorsCashSum: number;
  isReconciled: boolean;
}

export interface TrajectoryPoint {
  day: number;
  netWorth: number;
  cashAndBank: number;
  heat: number;
  debt: number;
}

export interface EmpireAnalytics {
  burn: BurnRateAnalysis;
  commodities: CommodityPerformance[];
  cities: CityPerformance[];
  dayDossiers: DayDossier[];
  trajectory: TrajectoryPoint[];
  totalCrises: number;
  winningSalesCount: number;
  losingSalesCount: number;
  tradeWinRatePct: number;
  avgProfitPerSale: number;
  totalCashInflow: number;
  totalCashOutflow: number;
}

export function computeEmpireAnalytics(
  state: GameState,
  actorId: string = 'player'
): EmpireAnalytics {
  const ledger = normalizeLedgerState(state.ledger);
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const front = FRONT_UPGRADES[state.frontLevel] || FRONT_UPGRADES[0];
  const cargo = CARGO_UPGRADES[state.cargoLevel] || CARGO_UPGRADES[0];
  const gangWages = getGangDailyWages(state.gang);
  const scaledFrontUpkeep = Math.round(front.dailyUpkeep * diff.upkeepMult);
  const scaledCargoUpkeep = Math.round(cargo.dailyUpkeep * diff.upkeepMult);
  const scaledGangWages = Math.round(gangWages * diff.upkeepMult);
  const stashUpkeep = Object.values(state.stashHouses || {}).reduce(
    (sum, sh) => sum + Math.round((sh?.dailyUpkeep || 0) * diff.upkeepMult),
    0
  );
  const layingLow = isLayingLow(state);
  const assetOpEx = layingLow
    ? 0
    : (state.assets || []).reduce(
        (sum, a) => sum + (a.sealedDaysLeft > 0 ? 0 : getAssetDailyOpEx(a, state.assets)),
        0
      );
  const hideoutUpkeep = layingLow ? HEAT_OPS_CONFIG.goDarkDailyUpkeep : 0;

  const dailyFixedUpkeep =
    scaledFrontUpkeep +
    scaledCargoUpkeep +
    scaledGangWages +
    stashUpkeep +
    assetOpEx +
    hideoutUpkeep;
  const dailyPassiveIncome = front.passiveIncome;
  const netDailyBurn = Math.max(0, dailyFixedUpkeep - dailyPassiveIncome);
  const netDailySurplus = Math.max(0, dailyPassiveIncome - dailyFixedUpkeep);
  const pocketLiquidity = Math.round((state.dirtyCash || 0) + (state.cleanCash || 0));
  const totalLiquidity = Math.round(
    pocketLiquidity + (state.bank?.checking || 0) + (state.bank?.offshore || 0)
  );

  const burn: BurnRateAnalysis = {
    frontUpkeep: scaledFrontUpkeep,
    cargoUpkeep: scaledCargoUpkeep,
    gangWages: scaledGangWages,
    stashUpkeep,
    assetOpEx,
    hideoutUpkeep,
    dailyFixedUpkeep,
    dailyPassiveIncome,
    netDailyBurn,
    netDailySurplus,
    pocketLiquidity,
    totalLiquidity,
    pocketRunwayDays: netDailyBurn > 0 ? Math.floor(pocketLiquidity / netDailyBurn) : null,
    totalRunwayDays: netDailyBurn > 0 ? Math.floor(totalLiquidity / netDailyBurn) : null,
  };

  const commMap = new Map<string, CommodityPerformance>();
  const cityMap = new Map<string, CityPerformance>();
  const entriesByDay = new Map<number, LedgerEntry[]>();
  let totalCrises = 0;
  let winningSalesCount = 0;
  let losingSalesCount = 0;
  let salesProfitSum = 0;
  let totalCashInflow = 0;
  let totalCashOutflow = 0;

  for (const e of ledger.entries) {
    const crisis = isCrisisEntry(e);
    if (crisis) totalCrises += 1;
    if (e.kind !== 'daily_pnl' && typeof e.cashDelta === 'number' && Number.isFinite(e.cashDelta)) {
      if (e.cashDelta > 0) totalCashInflow += e.cashDelta;
      else if (e.cashDelta < 0) totalCashOutflow += Math.abs(e.cashDelta);
    }

    const list = entriesByDay.get(e.day);
    if (list) list.push(e);
    else entriesByDay.set(e.day, [e]);

    if (
      e.itemId &&
      (e.kind === 'buy' ||
        e.kind === 'sell' ||
        e.kind === 'hoard' ||
        e.kind === 'peak_dump' ||
        e.kind === 'wholesale_buy' ||
        e.kind === 'wholesale_sell' ||
        e.kind === 'p2p_wholesale_sale' ||
        e.kind === 'bulk_container_buy' ||
        e.kind === 'bulk_contract_sell')
    ) {
      const rec = commMap.get(e.itemId) || {
        commodityId: e.itemId,
        boughtQty: 0,
        soldQty: 0,
        totalSpent: 0,
        totalRevenue: 0,
        realizedProfit: 0,
        avgBuyPrice: 0,
        avgSellPrice: 0,
        roiPct: 0,
        tradesCount: 0,
      };
      const qty = Math.max(0, e.qty || 0);
      rec.tradesCount += 1;
      if (
        e.kind === 'buy' ||
        e.kind === 'hoard' ||
        e.kind === 'wholesale_buy' ||
        e.kind === 'bulk_container_buy'
      ) {
        rec.boughtQty += qty;
        rec.totalSpent += Math.abs(e.cashDelta || 0);
      } else {
        rec.soldQty += qty;
        rec.totalRevenue += Math.max(0, e.cashDelta || 0);
        const salePnl = e.profit || 0;
        rec.realizedProfit += salePnl;
        salesProfitSum += salePnl;
        if (salePnl > 0) winningSalesCount += 1;
        else if (salePnl < 0) losingSalesCount += 1;
      }
      commMap.set(e.itemId, rec);
    }

    if (e.cityId) {
      const cRec = cityMap.get(e.cityId) || {
        cityId: e.cityId,
        inflow: 0,
        outflow: 0,
        netCashFlow: 0,
        realizedProfit: 0,
        finesAndBribes: 0,
        eventsCount: 0,
        crisesCount: 0,
      };
      cRec.eventsCount += 1;
      if (crisis) cRec.crisesCount += 1;
      if (typeof e.cashDelta === 'number') {
        if (e.cashDelta > 0) cRec.inflow += e.cashDelta;
        else if (e.cashDelta < 0) cRec.outflow += Math.abs(e.cashDelta);
        cRec.netCashFlow += e.cashDelta;
      }
      if (typeof e.profit === 'number') {
        cRec.realizedProfit += e.profit;
      }
      if (
        (e.cashDelta ?? 0) < 0 &&
        (e.kind === 'tax_audit' ||
          e.kind === 'raid_bribe' ||
          e.kind === 'raid_bribe_rejected' ||
          e.kind === 'trial_bail' ||
          e.kind === 'trial_plea' ||
          e.kind === 'fallguy' ||
          e.kind === 'heat_burn_dossier' ||
          e.kind === 'council_lobby' ||
          e.kind === 'decree_bribe' ||
          e.kind === 'decree_fbi' ||
          e.kind === 'debt_collector' ||
          e.kind === 'power_vacuum_extort' ||
          e.kind === 'law_gather_intel' ||
          e.kind === 'law_mole_cover' ||
          e.kind === 'underworld_tribute' ||
          e.kind === 'mafia_family_gift')
      ) {
        cRec.finesAndBribes += Math.abs(e.cashDelta || 0);
      }
      cityMap.set(e.cityId, cRec);
    }
  }

  const commodities: CommodityPerformance[] = Array.from(commMap.values())
    .map((c) => {
      const avgBuyPrice = c.boughtQty > 0 ? Math.round(c.totalSpent / c.boughtQty) : 0;
      const avgSellPrice = c.soldQty > 0 ? Math.round(c.totalRevenue / c.soldQty) : 0;
      const soldCostBasis = c.totalRevenue - c.realizedProfit;
      const roiPct =
        soldCostBasis > 0
          ? Math.round((c.realizedProfit / soldCostBasis) * 100)
          : c.totalSpent > 0 && c.realizedProfit !== 0
          ? Math.round((c.realizedProfit / c.totalSpent) * 100)
          : 0;
      return { ...c, avgBuyPrice, avgSellPrice, roiPct };
    })
    .sort((a, b) => b.realizedProfit - a.realizedProfit || b.totalRevenue - a.totalRevenue);

  const cities: CityPerformance[] = Array.from(cityMap.values()).sort(
    (a, b) => b.netCashFlow - a.netCashFlow || b.eventsCount - a.eventsCount
  );

  const snapByDay = new Map<number, DailyLedgerSnapshot>();
  for (const s of ledger.dailySnapshots || []) {
    snapByDay.set(s.day, s);
  }

  const allDaysSet = new Set<number>([state.day]);
  for (const d of entriesByDay.keys()) allDaysSet.add(d);
  for (const d of snapByDay.keys()) allDaysSet.add(d);

  const sortedDays = Array.from(allDaysSet).sort((a, b) => b - a);
  const dayDossiers: DayDossier[] = sortedDays.map((day) => {
    const snap = snapByDay.get(day) ?? null;
    const entries = entriesByDay.get(day) || [];
    let manualCashDelta = 0;
    let dayRealizedProfit = 0;
    let crisesCount = 0;
    const flagSet = new Set<string>(snap?.riskFlags || []);

    for (const e of entries) {
      if (e.kind !== 'daily_pnl' && typeof e.cashDelta === 'number') {
        manualCashDelta += e.cashDelta;
      }
      if (typeof e.profit === 'number') {
        dayRealizedProfit += e.profit;
      }
      if (isCrisisEntry(e)) {
        crisesCount += 1;
      }
      if (e.kind === 'tax_audit') flagSet.add('tax_audit');
      if (e.kind === 'power_vacuum_extort') flagSet.add('power_vacuum');
      if (e.kind === 'bond_default') flagSet.add('bond_default');
      if (e.kind === 'asset_mutiny') flagSet.add('mutiny');
      if (e.kind === 'asset_raid_sealed' || e.kind === 'asset_raid_dismantled') {
        flagSet.add('site_raid');
      }
      if (e.kind === 'arrest_seizure' || e.kind === 'firefight_loss' || e.kind === 'raid_escape') {
        flagSet.add('raid');
      }
    }

    const cityId = snap?.cityId || entries[0]?.cityId || state.cityId;
    const factorsCashSum = snap
      ? (snap.cashFactors || [])
          .filter((f) => f.code !== 'unpaid_shortfall')
          .reduce((acc, f) => acc + f.val, 0)
      : 0;
    const isReconciled = snap ? Math.abs(factorsCashSum - snap.cashDelta) <= 2 : true;
    return {
      day,
      cityId,
      isLiveToday: day === state.day,
      snapshot: snap,
      entries,
      manualCashDelta,
      dayRealizedProfit,
      crisesCount,
      riskFlags: Array.from(flagSet),
      factorsCashSum,
      isReconciled,
    };
  });

  const chronologicalSnaps = [...(ledger.dailySnapshots || [])]
    .sort((a, b) => a.day - b.day)
    .slice(-30);
  const trajectory: TrajectoryPoint[] = chronologicalSnaps.map((s) => ({
    day: s.day,
    netWorth: s.netWorth,
    cashAndBank: s.cashEnd,
    heat: s.heat,
    debt: s.debt,
  }));

  const liveNw = getNetWorth(state, actorId);
  const liveCashBank = getTotalLiquidAndBank(state);
  const lastPt = trajectory[trajectory.length - 1];
  if (!lastPt || lastPt.day < state.day) {
    trajectory.push({
      day: state.day,
      netWorth: liveNw,
      cashAndBank: liveCashBank,
      heat: state.heat,
      debt: state.debt,
    });
  } else if (lastPt.day === state.day) {
    trajectory[trajectory.length - 1] = {
      day: state.day,
      netWorth: liveNw,
      cashAndBank: liveCashBank,
      heat: state.heat,
      debt: state.debt,
    };
  }

  const totalScoredSales = winningSalesCount + losingSalesCount;
  const tradeWinRatePct =
    totalScoredSales > 0 ? Math.round((winningSalesCount / totalScoredSales) * 100) : 0;
  const avgProfitPerSale =
    totalScoredSales > 0 ? Math.round(salesProfitSum / totalScoredSales) : 0;

  return {
    burn,
    commodities,
    cities,
    dayDossiers,
    trajectory,
    totalCrises,
    winningSalesCount,
    losingSalesCount,
    tradeWinRatePct,
    avgProfitPerSale,
    totalCashInflow,
    totalCashOutflow,
  };
}
