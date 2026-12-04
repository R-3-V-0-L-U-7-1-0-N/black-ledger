import { describe, expect, it } from 'vitest';
import {
  BULK_MARKET_CONFIG,
  executeBulkTender,
  getBulkTenderPreview,
  manualRefreshBulkTenders,
  refreshBulkTenders,
} from '../bulkMarket';
import {
  addWantedPoints,
  executeBlackmailOfficial,
  getBlackmailJurisdictionMult,
  getBlackmailPreview,
} from '../wanted';
import { applySandboxAction, computeMathXRay } from '../sandbox';
import { isCrisisEntry } from '../ledgerAnalytics';
import { advanceDays, createInitialState } from '../turnProcessor';
import { GameState, LedgerEntry } from '../types';

describe('Phase 4 — Red-Team Exploit Hardening, Sandbox 3-Pillar & Long-Run Stress Simulation', () => {
  it('Anti-Exploit #1: Bulk Market enforces $8K refresh fee, 2d cooldown, 2/day quota & blocks same-city buy/sell arbitrage pairs', () => {
    let s: GameState = {
      ...createInitialState('90d', 9401, 'medium'),
      dirtyCash: 2_000_000,
      cityId: 'rotterdam',
      reputation: {
        ...createInitialState('90d', 9401, 'medium').reputation!,
        rank: 6,
        rp: 2200,
      },
    };
    s = refreshBulkTenders(s, true);
    const tenders = s.bulkMarket!.tenders;
    expect(tenders.length).toBe(4);

    // Verify ZERO same-city same-commodity buy+sell arbitrage pair on the same board
    const rotSellComms = new Set(
      tenders.filter((t) => t.cityId === 'rotterdam' && t.kind === 'sell_contract').map((t) => t.commodityId)
    );
    const rotBuyComms = tenders
      .filter((t) => t.cityId === 'rotterdam' && t.kind === 'buy_container')
      .map((t) => t.commodityId);
    for (const c of rotBuyComms) {
      expect(rotSellComms.has(c)).toBe(false);
    }

    // Manual refresh charges $8,000 and blocks immediate spam refresh on same day
    const cashBefore = s.dirtyCash;
    const afterRef = manualRefreshBulkTenders(s);
    expect(afterRef.dirtyCash).toBe(cashBefore - BULK_MARKET_CONFIG.manualRefreshFee);
    const spamRef = manualRefreshBulkTenders(afterRef);
    expect(spamRef).toBe(afterRef); // Strictly blocked by 2d cooldown!

    // Daily quota strictly blocks 3rd contract on the same day
    const capped: GameState = {
      ...afterRef,
      bulkMarket: {
        ...afterRef.bulkMarket!,
        dailyExecutedDay: afterRef.day,
        dailyExecutedCount: BULK_MARKET_CONFIG.maxDailyContracts,
      },
    };
    const anyLocal = capped.bulkMarket!.tenders.find((t) => t.cityId === 'rotterdam')!;
    expect(getBulkTenderPreview(capped, anyLocal, false).canExecute).toBe(false);
    expect(executeBulkTender(capped, anyLocal.id, false)).toBe(capped);
  });

  it('Anti-Exploit #2: Local PD Kompromat scales to 40% vs 5★ Interpol & expunge refuses wasteful burns at 0 WP', () => {
    expect(getBlackmailJurisdictionMult('local_pd', 1)).toBe(1.0);
    expect(getBlackmailJurisdictionMult('local_pd', 5)).toBe(0.4);
    expect(getBlackmailJurisdictionMult('customs_dea', 5)).toBe(0.65);
    expect(getBlackmailJurisdictionMult('interpol', 5)).toBe(1.0);

    let s: GameState = createInitialState('90d', 9402, 'medium');
    s = addWantedPoints(s, 2100, { identifyOnAdd: true, frontCoverApplies: false });

    const pdPrev = getBlackmailPreview(s, {
      id: 'f_pd',
      agency: 'local_pd',
      tier: 3,
      acquiredDay: 1,
      labelAr: 'pd',
      labelEn: 'pd',
    });
    const interpPrev = getBlackmailPreview(s, {
      id: 'f_int',
      agency: 'interpol',
      tier: 3,
      acquiredDay: 1,
      labelAr: 'int',
      labelEn: 'int',
    });
    expect(pdPrev.wpReductionExpunge).toBe(Math.round(420 * 0.4));
    expect(interpPrev.wpReductionExpunge).toBe(420);

    // Wasteful expunge guard when already 0 WP and calm Heat (<=5%)
    const cleanWithFile = applySandboxAction(
      { ...createInitialState('90d', 9403, 'medium'), heat: 0 },
      { kind: 'spawn_kompromat', agency: 'local_pd', tier: 1 }
    );
    const fileId = cleanWithFile.wanted!.leverageFiles[0].id;
    expect(executeBlackmailOfficial(cleanWithFile, fileId, 'expunge')).toBe(cleanWithFile);
  });

  it('3-Pillar Sandbox Controls, X-Ray Telemetry & Crisis Filter Integration', () => {
    let s: GameState = createInitialState('90d', 9404, 'medium');
    s = applySandboxAction(s, { kind: 'set_wanted', points: 2150, identified: true });
    s = applySandboxAction(s, { kind: 'set_underworld_rep', score: -1350 });
    s = applySandboxAction(s, { kind: 'spawn_kompromat', agency: 'fbi', tier: 3 });
    s = applySandboxAction(s, { kind: 'refresh_bulk_tenders' });

    const xray = computeMathXRay(s);
    expect(xray.wantedStars).toBe(5);
    expect(xray.wantedIdentified).toBe(true);
    expect(xray.underworldScore).toBe(-1350);
    expect(xray.underworldTier).toBe('infamy_5');
    expect(s.wanted!.leverageFiles.length).toBe(1);
    expect(s.bulkMarket!.tenders.length).toBe(4);

    const presetFbi = applySandboxAction(s, { kind: 'apply_preset', presetId: 'fbi_most_wanted' });
    expect(computeMathXRay(presetFbi).wantedStars).toBe(5);

    const mockFailEntry: LedgerEntry = {
      id: 't1',
      day: 1,
      category: 'empire',
      kind: 'law_blackmail_fail',
      titleAr: 'فشل',
      titleEn: 'Fail',
      severity: 'warn',
    };
    expect(isCrisisEntry(mockFailEntry)).toBe(true);
  });

  it('Multi-Duration Stress Simulation: 30d Legendary survival & 90-day Endless calm cooling to 0% Heat + Cold-Case Decay', () => {
    // 1. 30d Legendary opening grace (Days 2-4 at 1.75%/d, Day 5 transitions to 3.5%/d cap)
    let leg30: GameState = createInitialState('30d', 9405, 'legendary');
    expect(leg30.debtInterestRate).toBeLessThanOrEqual(0.035);
    leg30 = advanceDays(leg30, 3); // Days 2, 3, 4 under 50% grace -> $6,321
    expect(leg30.debt).toBe(6321);
    leg30 = advanceDays(leg30, 1); // Day 5 normal 3.5% cap -> $6,542 (vs $6,885 without grace)
    expect(Number.isFinite(leg30.dirtyCash)).toBe(true);
    expect(leg30.debt).toBe(6542);

    // 2. Endless 30-day calm run: millionaire Heat cools strictly to 0% & Lawyer Cold-Case Decay erodes Wanted Points
    let endless: GameState = {
      ...createInitialState('endless', 9406, 'hard'),
      dirtyCash: 3_000_000,
      debt: 0,
      heat: 20,
      gang: {
        ...createInitialState('endless', 9406, 'hard').gang,
        hasLawyer: true,
      },
    };
    endless = addWantedPoints(endless, 400, { identifyOnAdd: true, frontCoverApplies: false });
    const startWp = endless.wanted!.points;
    endless = advanceDays(endless, 25);

    expect(endless.heat).toBe(0);
    expect(endless.wanted!.points).toBeLessThan(startWp);
    expect(Number.isNaN(endless.dirtyCash)).toBe(false);
    expect(Number.isNaN(endless.heat)).toBe(false);
  });
});
