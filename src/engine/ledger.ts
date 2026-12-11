import {
  DailyLedgerSnapshot,
  GameState,
  LedgerEntry,
  LedgerFactor,
  LedgerLifetimeStats,
  LedgerState,
} from './types';

export const LEDGER_MAX_ENTRIES = 400;
export const LEDGER_MAX_SNAPSHOTS = 90;

export function createInitialLifetimeStats(): LedgerLifetimeStats {
  return {
    totalTradeRevenue: 0,
    totalTradeCost: 0,
    totalRealizedProfit: 0,
    totalUpkeepPaid: 0,
    totalTravelFares: 0,
    totalPassiveIncome: 0,
    totalInterestAccrued: 0,
    totalBankYield: 0,
    totalLaunderFees: 0,
    totalFinesAndBribes: 0,
    totalLoansBorrowed: 0,
    totalDebtPaid: 0,
    totalCargoDumpedUnits: 0,
    totalGangSpend: 0,
    totalFightersLost: 0,
    totalWeaponsLost: 0,
    totalAmmoSpent: 0,
    firefightsWon: 0,
    firefightsLost: 0,
  };
}

export function createInitialLedger(): LedgerState {
  return {
    seq: 0,
    entries: [],
    stats: createInitialLifetimeStats(),
    dailySnapshots: [],
  };
}

function finiteNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

const ODDS_FACTOR_CODES = new Set(['escape_odds', 'firefight_odds', 'bribe_odds']);

function normalizeFactors(raw: unknown): LedgerFactor[] {
  if (!Array.isArray(raw)) return [];
  const out: LedgerFactor[] = [];
  for (const f of raw) {
    if (!f || typeof f !== 'object') continue;
    const obj = f as Partial<LedgerFactor>;
    if (typeof obj.code !== 'string' || !obj.code) continue;
    let val = Number(obj.val);
    if (!Number.isFinite(val)) continue;
    // Self-heal legacy Ledger v2 saves where 0..100 raid odds were accidentally multiplied by 100 (e.g. 4500% -> 45%)
    if (ODDS_FACTOR_CODES.has(obj.code) && obj.unit === '%' && val > 100) {
      val = Math.round(val / 100);
    }
    out.push({
      code: obj.code,
      val,
      ...(obj.unit ? { unit: obj.unit } : {}),
      ...(obj.tone ? { tone: obj.tone } : {}),
    });
  }
  return out.slice(0, 18);
}

function normalizeSnapshots(raw: unknown): DailyLedgerSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const out: DailyLedgerSnapshot[] = [];
  for (const s of raw) {
    if (!s || typeof s !== 'object') continue;
    const obj = s as Partial<DailyLedgerSnapshot>;
    const day = Math.max(1, Math.floor(finiteNum(obj.day)));
    const cityId = typeof obj.cityId === 'string' && obj.cityId ? obj.cityId : 'bronx';
    out.push({
      day,
      cityId,
      ...(obj.layingLow ? { layingLow: true } : {}),
      ...(obj.inTransit ? { inTransit: true } : {}),
      dirtyCash: Math.round(finiteNum(obj.dirtyCash)),
      cleanCash: Math.round(finiteNum(obj.cleanCash)),
      bankTotal: Math.round(finiteNum(obj.bankTotal)),
      debt: Math.round(finiteNum(obj.debt)),
      netWorth: Math.round(finiteNum(obj.netWorth)),
      heat: Math.round(finiteNum(obj.heat) * 10) / 10,
      suspicion: Math.round(finiteNum(obj.suspicion) * 10) / 10,
      loyalty: Math.round(finiteNum(obj.loyalty)),
      rp: Math.round(finiteNum(obj.rp)),
      cashStart: Math.round(finiteNum(obj.cashStart)),
      cashEnd: Math.round(finiteNum(obj.cashEnd)),
      cashDelta: Math.round(finiteNum(obj.cashDelta)),
      netWorthStart: Math.round(finiteNum(obj.netWorthStart)),
      netWorthDelta: Math.round(finiteNum(obj.netWorthDelta)),
      debtDelta: Math.round(finiteNum(obj.debtDelta)),
      heatStart: Math.round(finiteNum(obj.heatStart) * 10) / 10,
      heatDelta: Math.round(finiteNum(obj.heatDelta) * 10) / 10,
      suspicionDelta: Math.round(finiteNum(obj.suspicionDelta) * 10) / 10,
      loyaltyDelta: Math.round(finiteNum(obj.loyaltyDelta)),
      rpDelta: Math.round(finiteNum(obj.rpDelta)),
      cashFactors: normalizeFactors(obj.cashFactors),
      heatFactors: normalizeFactors(obj.heatFactors),
      ...(Array.isArray(obj.riskFlags) && obj.riskFlags.length > 0
        ? {
            riskFlags: obj.riskFlags
              .filter((x): x is string => typeof x === 'string' && x.length > 0)
              .slice(0, 8),
          }
        : {}),
    });
  }
  return out.slice(0, LEDGER_MAX_SNAPSHOTS);
}

export function normalizeLedgerState(ledger?: LedgerState | null): LedgerState {
  const baseStats = createInitialLifetimeStats();
  if (!ledger || typeof ledger !== 'object') {
    return createInitialLedger();
  }
  const rawStats = (ledger.stats || {}) as Partial<LedgerLifetimeStats>;
  const mergedStats: LedgerLifetimeStats = {
    totalTradeRevenue: finiteNum(rawStats.totalTradeRevenue),
    totalTradeCost: finiteNum(rawStats.totalTradeCost),
    totalRealizedProfit: finiteNum(rawStats.totalRealizedProfit),
    totalUpkeepPaid: finiteNum(rawStats.totalUpkeepPaid),
    totalTravelFares: finiteNum(rawStats.totalTravelFares),
    totalPassiveIncome: finiteNum(rawStats.totalPassiveIncome),
    totalInterestAccrued: finiteNum(rawStats.totalInterestAccrued),
    totalBankYield: finiteNum(rawStats.totalBankYield),
    totalLaunderFees: finiteNum(rawStats.totalLaunderFees),
    totalFinesAndBribes: finiteNum(rawStats.totalFinesAndBribes),
    totalLoansBorrowed: finiteNum(rawStats.totalLoansBorrowed),
    totalDebtPaid: finiteNum(rawStats.totalDebtPaid),
    totalCargoDumpedUnits: finiteNum(rawStats.totalCargoDumpedUnits),
    totalGangSpend: finiteNum(rawStats.totalGangSpend),
    totalFightersLost: finiteNum(rawStats.totalFightersLost),
    totalWeaponsLost: finiteNum(rawStats.totalWeaponsLost),
    totalAmmoSpent: finiteNum(rawStats.totalAmmoSpent),
    firefightsWon: finiteNum(rawStats.firefightsWon),
    firefightsLost: finiteNum(rawStats.firefightsLost),
  };

  return {
    seq: Math.max(0, Math.floor(finiteNum(ledger.seq))),
    entries: Array.isArray(ledger.entries)
      ? ledger.entries.slice(0, LEDGER_MAX_ENTRIES).map((e) =>
          e && Array.isArray(e.factors)
            ? { ...e, factors: normalizeFactors(e.factors) }
            : e
        )
      : [],
    stats: { ...baseStats, ...mergedStats },
    dailySnapshots: normalizeSnapshots(ledger.dailySnapshots),
  };
}

export type LedgerEntryInput = Omit<LedgerEntry, 'id' | 'day'> & {
  day?: number;
};

/**
 * Appends a structured audit entry to the 400-entry ring buffer and accumulates
 * permanent lifetime stats without bloating network payloads or localStorage.
 */
export function recordLedger(
  state: GameState,
  entry: LedgerEntryInput,
  statDeltas?: Partial<LedgerLifetimeStats>
): GameState {
  const cur = normalizeLedgerState(state.ledger);
  const nextSeq = cur.seq + 1;
  const day = entry.day ?? state.day;

  const fullEntry: LedgerEntry = {
    ...entry,
    id: `led-${day}-${nextSeq}`,
    day,
  };

  const nextStats: LedgerLifetimeStats = { ...cur.stats };
  if (statDeltas) {
    (Object.keys(statDeltas) as (keyof LedgerLifetimeStats)[]).forEach((k) => {
      const delta = statDeltas[k];
      if (typeof delta === 'number' && Number.isFinite(delta) && delta !== 0) {
        nextStats[k] = Math.round((nextStats[k] ?? 0) + delta);
      }
    });
  }

  return {
    ...state,
    ledger: {
      seq: nextSeq,
      entries: [fullEntry, ...cur.entries].slice(0, LEDGER_MAX_ENTRIES),
      stats: nextStats,
      dailySnapshots: cur.dailySnapshots || [],
    },
  };
}

/**
 * Upserts a compact Daily Opening->Closing Snapshot into the 90-day ring buffer.
 * Keeps newest day first and guarantees zero duplicate day snapshots.
 */
export function recordDailySnapshot(
  state: GameState,
  snapshot: DailyLedgerSnapshot
): GameState {
  const cur = normalizeLedgerState(state.ledger);
  const filtered = (cur.dailySnapshots || []).filter((s) => s.day !== snapshot.day);
  const nextSnapshots = [snapshot, ...filtered]
    .sort((a, b) => b.day - a.day)
    .slice(0, LEDGER_MAX_SNAPSHOTS);

  return {
    ...state,
    ledger: {
      ...cur,
      dailySnapshots: nextSnapshots,
    },
  };
}
