import { describe, expect, it } from 'vitest';
import { createInitialState, sellCommodity, dumpCargo, launderMoney } from '../turnProcessor';
import { normalizeLedgerState } from '../ledger';
import { awardReputation, normalizeReputationState } from '../reputation';
import { withdrawOffshore } from '../bank';
import { activateGoDark } from '../heatOps';
import { computeMathXRay } from '../sandbox';
import { GameState } from '../types';
import { INPUT_CONTRACTS, PRODUCTION_METHODS } from '../../data/assets';
import { CODEX_PAGES } from '../../data/codex';
import { formatMoney, formatSignedMoney, formatSignedNumber } from '../../utils/format';

describe('Recovery Batch 3 & 4 Regression Suite', () => {
  it('formats negative, zero, positive, and non-finite currency values cleanly via utils/format', () => {
    expect(formatMoney(-5000)).toBe('-$5,000');
    expect(formatMoney(0)).toBe('$0');
    expect(formatMoney(12500)).toBe('$12,500');
    expect(formatMoney(Number.NaN)).toBe('$0');

    expect(formatSignedMoney(-250)).toBe('-$250');
    expect(formatSignedMoney(0)).toBe('$0');
    expect(formatSignedMoney(250)).toBe('+$250');
    expect(formatSignedMoney(Number.POSITIVE_INFINITY)).toBe('$0');

    expect(formatSignedNumber(-3)).toBe('-3');
    expect(formatSignedNumber(0)).toBe('0');
    expect(formatSignedNumber(4)).toBe('+4');
  });

  it('ENG-01/12/13: sanitizes Infinity/NaN in Ledger & Reputation and keeps 20 RP history keys unique', () => {
    const dirtyLedger = normalizeLedgerState({
      seq: Number.POSITIVE_INFINITY,
      entries: [],
      stats: {
        totalTradeRevenue: Number.POSITIVE_INFINITY,
        totalTradeCost: Number.NaN,
        totalRealizedProfit: Number.NEGATIVE_INFINITY,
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
      },
    });
    expect(dirtyLedger.seq).toBe(0);
    expect(dirtyLedger.stats.totalTradeRevenue).toBe(0);
    expect(dirtyLedger.stats.totalTradeCost).toBe(0);
    expect(dirtyLedger.stats.totalRealizedProfit).toBe(0);

    const nanRep = normalizeReputationState({
      rp: Number.NaN,
      rank: Number.NaN,
      peakRank: Number.NaN,
      tradeRpDay: Number.NaN,
      tradeRpToday: Number.NaN,
      milestones: [],
      snitchUntilDay: Number.NaN,
      history: [],
    });
    expect(nanRep.rp).toBe(0);
    expect(nanRep.rank).toBe(1);
    expect(nanRep.peakRank).toBe(1);
    expect(nanRep.tradeRpDay).toBe(1);

    let s: GameState = createInitialState('90d', 14001, 'medium');
    for (let i = 0; i < 25; i++) {
      s = awardReputation(s, 5, `حدث ${i}`, `Event ${i}`);
    }
    const ids = normalizeReputationState(s.reputation).history.map((h) => h.id);
    expect(ids.length).toBe(20);
    expect(new Set(ids).size).toBe(20);
  });

  it('ENG-09/25/54: Cayman 0% withdrawal avoids -$0, Go Dark reflects in Math X-Ray, and sell/dump/launder avoid $-X / -$0', () => {
    const base = createInitialState('90d', 14002, 'medium');
    const cayman: GameState = {
      ...base,
      cityId: 'cayman',
      bank: { ...base.bank, offshoreUnlocked: true, offshore: 10_000, checking: 0 },
    };
    const afterCayman = withdrawOffshore(cayman, 4_000);
    const wdEntry = normalizeLedgerState(afterCayman.ledger).entries[0];
    expect(wdEntry.kind).toBe('offshore_withdraw');
    expect(wdEntry.cashDelta).toBeUndefined();
    expect(wdEntry.detailEn).not.toContain('-$0');
    expect(wdEntry.detailAr).not.toContain('-$0');

    const hot: GameState = {
      ...base,
      heat: 85,
      dirtyCash: 20_000,
      gang: { ...base.gang, hasSafeHouse: true },
    };
    const xrayBefore = computeMathXRay(hot);
    const dark = activateGoDark(hot);
    const xrayDark = computeMathXRay({ ...dark, heat: 85 });
    expect(xrayDark.dailyUpkeepTotal).toBe(xrayBefore.dailyUpkeepTotal + 600);
    expect(xrayDark.dailyHeatDecay).toBeCloseTo(xrayBefore.dailyHeatDecay + 10, 1);
    expect(xrayDark.tonightRaidProbPct).toBeLessThan(xrayBefore.tonightRaidProbPct);

    const cid = Object.keys(base.prices).find((id) => (base.prices[id]?.demand ?? 0) >= 2)!;
    const mktPrice = base.prices[cid].price;
    const soldLoss = sellCommodity(
      { ...base, inventory: { [cid]: { qty: 2, avgCost: mktPrice + 100, purity: 1 } } },
      cid,
      2
    );
    const sellEntry = normalizeLedgerState(soldLoss.ledger).entries[0];
    expect(sellEntry.detailEn).not.toContain('$-');
    expect(sellEntry.detailAr).not.toContain('$-');

    const dumped = dumpCargo(
      { ...base, inventory: { weed: { qty: 2, avgCost: 40, purity: 1 } } },
      'weed',
      2
    );
    expect(normalizeLedgerState(dumped.ledger).entries[0].detailEn).toContain('-$80');

    const laundered = launderMoney({ ...base, dirtyCash: 1_000 }, 1_000);
    expect(normalizeLedgerState(laundered.ledger).entries[0].detailEn).not.toContain('-$0');
  });

  it('DATA-04 & DATA-05: Assets Lv.4+ descriptions and 16-Chapter Codex match actual engine rules', () => {
    expect(PRODUCTION_METHODS.shell_cover.minFrontLevel).toBe(3);
    expect(PRODUCTION_METHODS.shell_cover.descEn).toContain('Front Lv.4+');
    expect(PRODUCTION_METHODS.shell_cover.descAr).toContain('Lv.4+');

    expect(INPUT_CONTRACTS.shell_import.minFrontLevel).toBe(3);
    expect(INPUT_CONTRACTS.shell_import.descEn).toContain('Front Lv.4+');
    expect(INPUT_CONTRACTS.shell_import.descAr).toContain('Lv.4+');

    expect(CODEX_PAGES.length).toBe(16);
    expect(CODEX_PAGES.some((p) => p.id === 'law_enforcement')).toBe(true);
    const overviewCallout = CODEX_PAGES[0].sections[1].callout;
    expect(overviewCallout?.textEn).toContain('Stash Stock');
    expect(overviewCallout?.textEn).toContain('Precursors');
  });
});
