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

function finiteNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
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
