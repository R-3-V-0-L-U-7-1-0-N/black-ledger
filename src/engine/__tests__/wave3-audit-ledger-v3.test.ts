import { describe, expect, it } from 'vitest';
import {
  analyzeEmpireStrategy,
  buildLedgerCsv,
  buildLedgerJsonReport,
  describeFactorNarrative,
  narrateDayDossier,
  narrateLedgerEntry,
} from '../ledgerAdvisor';
import { buildDailyCashFactors, computeEmpireAnalytics } from '../ledgerAnalytics';
import { applyMarketShareGain } from '../monopoly';
import { advanceDays, buyCommodity, createInitialState, sellCommodity } from '../turnProcessor';
import { GameState, LedgerEntry } from '../types';

describe('Wave 3 — Audit Ledger v3 (Forensic Narratives, CFO Strategy Advisor & Data Analytics)', () => {
  it('1. Separates Godfather Tribute, Vassal Tribute & Monopoly Skim while preserving 100% Cash Reconciliation', () => {
    const factors = buildDailyCashFactors({
      frontPassive: 500,
      councilTribute: 4_000,
      vassalTribute: 1_200,
      monopolySkim: 800,
      dripRevenue: 0,
      wholesaleRevenue: 0,
      wholesaleExpiryLiq: 0,
      bankYield: 0,
      bondDefaultLoss: 0,
      frontCargoUpkeep: 100,
      gangWages: 0,
      hideoutUpkeep: 0,
      actualCoreUpkeepPaid: 100,
      assetOpExAndInputs: 0,
      stashUpkeep: 0,
      wholesaleCarryFees: 0,
      unpaidUpkeepShortfall: 0,
      collectorCashSeized: 0,
      taxAuditActualFine: 0,
    });
    expect(factors.some((f) => f.code === 'council_tribute' && f.val === 4_000)).toBe(true);
    expect(factors.some((f) => f.code === 'vassal_tribute' && f.val === 1_200)).toBe(true);
    expect(factors.some((f) => f.code === 'monopoly_skim' && f.val === 800)).toBe(true);
    expect(describeFactorNarrative(factors.find((f) => f.code === 'monopoly_skim')!, 'ar')).toContain('احتكار');
    expect(describeFactorNarrative(factors.find((f) => f.code === 'vassal_tribute')!, 'en')).toContain('vassal');

    // End-to-end live day advance with a player monopoly reconciles 100%
    const base = createInitialState('90d', 93001, 'medium');
    const withMon: GameState = {
      ...base,
      dirtyCash: 80_000,
      marketControl: applyMarketShareGain(base.marketControl, 'bronx', 'weed', 'player', 85),
    };
    const after1 = advanceDays(withMon, 1);
    const analytics = computeEmpireAnalytics(after1, 'player');
    const closedDay = analytics.dayDossiers.find((d) => d.snapshot !== null);
    expect(closedDay).toBeDefined();
    expect(closedDay!.isReconciled).toBe(true);
    const dayStoryAr = narrateDayDossier(closedDay!, 'ar');
    expect(dayStoryAr.reconciled).toBe(true);
    expect(dayStoryAr.story.length).toBeGreaterThan(30);
  });

  it('2. Generates readable Arabic & English narratives for trades & computes Trade Win Rate + CFO Strategy Grade', () => {
    let s: GameState = {
      ...createInitialState('90d', 93002, 'medium'),
      cityId: 'bronx',
      dirtyCash: 100_000,
      heat: 10,
      prices: {
        ...createInitialState('90d', 93002, 'medium').prices,
        weed: { price: 50, prevPrice: 50, stock: 100, maxStock: 100, demand: 100, maxDemand: 100, trend: 'flat', status: 'normal', saturation: 0, thirst: 0 },
      },
    };
    s = buyCommodity(s, 'weed', 20, 'player');
    s = {
      ...s,
      prices: {
        ...s.prices,
        weed: { ...s.prices.weed, price: 95, demand: 100 },
      },
    };
    s = sellCommodity(s, 'weed', 20, 'player');
    s = advanceDays(s, 2);

    const analytics = computeEmpireAnalytics(s, 'player');
    expect(analytics.winningSalesCount).toBe(1);
    expect(analytics.tradeWinRatePct).toBe(100);

    const sellEntry = s.ledger!.entries.find((e) => e.kind === 'sell')!;
    const narAr = narrateLedgerEntry(sellEntry, 'ar');
    const narEn = narrateLedgerEntry(sellEntry, 'en');
    expect(narAr.story).toContain('بعت');
    expect(narEn.story).toContain('sold');

    const report = analyzeEmpireStrategy(s, analytics, 'player');
    expect(report.overallScore).toBeGreaterThanOrEqual(5);
    expect(report.overallScore).toBeLessThanOrEqual(100);
    expect(report.pillars.length).toBe(5);
    expect(report.executiveSummaryAr.length).toBeGreaterThan(40);
    expect(report.executiveSummaryEn.length).toBeGreaterThan(40);
    expect(report.findings.some((f) => f.id === 'missing_offshore_shield')).toBe(true);
  });

  it('3. Neutralizes CSV Formula Injection & exports structured JSON strategy dossier', () => {
    const evilEntry: LedgerEntry = {
      id: 'led-1-99',
      day: 1,
      category: 'finance',
      kind: 'custom',
      titleAr: '=CMD|" /C calc"!A0',
      titleEn: '+SUM(A1:A2)',
      detailAr: '@EVIL',
      detailEn: '-HYPERLINK()',
      cashDelta: -500,
    };
    const csv = buildLedgerCsv([evilEntry], 'en');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'+SUM(A1:A2)");
    expect(csv).not.toContain(',+SUM(A1:A2)');

    const s = createInitialState('90d', 93003, 'medium');
    const analytics = computeEmpireAnalytics(s, 'player');
    const report = analyzeEmpireStrategy(s, analytics, 'player');
    const jsonRaw = buildLedgerJsonReport(s, analytics, report);
    const parsed = JSON.parse(jsonRaw);
    expect(parsed.strategyGrade).toBe(report.grade);
    expect(parsed.pillars.length).toBe(5);
  });
});
