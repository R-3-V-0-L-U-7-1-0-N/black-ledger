import {
  GameState,
  LedgerEntry,
  LedgerLifetimeStats,
  LedgerState,
} from './types';

export const LEDGER_MAX_ENTRIES = 400;

export function createInitialLifetimeStats(): LedgerLifetimeStats {
  return {
    totalTradeRevenue: 0,
    totalTradeCost: 0,
    totalRealizedProfit: 0,
    totalUpkeepPaid: 0,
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
  };
}

export function normalizeLedgerState(ledger?: LedgerState | null): LedgerState {
  const baseStats = createInitialLifetimeStats();
  if (!ledger || typeof ledger !== 'object') {
    return createInitialLedger();
  }
  const rawStats = (ledger.stats || {}) as Partial<LedgerLifetimeStats>;
  const mergedStats: LedgerLifetimeStats = {
    totalTradeRevenue: Number(rawStats.totalTradeRevenue) || 0,
    totalTradeCost: Number(rawStats.totalTradeCost) || 0,
    totalRealizedProfit: Number(rawStats.totalRealizedProfit) || 0,
    totalUpkeepPaid: Number(rawStats.totalUpkeepPaid) || 0,
    totalPassiveIncome: Number(rawStats.totalPassiveIncome) || 0,
    totalInterestAccrued: Number(rawStats.totalInterestAccrued) || 0,
    totalBankYield: Number(rawStats.totalBankYield) || 0,
    totalLaunderFees: Number(rawStats.totalLaunderFees) || 0,
    totalFinesAndBribes: Number(rawStats.totalFinesAndBribes) || 0,
    totalLoansBorrowed: Number(rawStats.totalLoansBorrowed) || 0,
    totalDebtPaid: Number(rawStats.totalDebtPaid) || 0,
    totalCargoDumpedUnits: Number(rawStats.totalCargoDumpedUnits) || 0,
    totalGangSpend: Number(rawStats.totalGangSpend) || 0,
    totalFightersLost: Number(rawStats.totalFightersLost) || 0,
    totalWeaponsLost: Number(rawStats.totalWeaponsLost) || 0,
    totalAmmoSpent: Number(rawStats.totalAmmoSpent) || 0,
    firefightsWon: Number(rawStats.firefightsWon) || 0,
    firefightsLost: Number(rawStats.firefightsLost) || 0,
  };

  return {
    seq: Math.max(0, Math.floor(Number(ledger.seq) || 0)),
    entries: Array.isArray(ledger.entries)
      ? ledger.entries.slice(0, LEDGER_MAX_ENTRIES)
      : [],
    stats: { ...baseStats, ...mergedStats },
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
        nextStats[k] = Math.round(nextStats[k] + delta);
      }
    });
  }

  return {
    ...state,
    ledger: {
      seq: nextSeq,
      entries: [fullEntry, ...cur.entries].slice(0, LEDGER_MAX_ENTRIES),
      stats: nextStats,
    },
  };
}
