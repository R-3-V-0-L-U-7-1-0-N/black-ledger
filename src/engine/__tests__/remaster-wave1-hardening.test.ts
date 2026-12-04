import { describe, expect, it } from 'vitest';
import { buildAsset, processDailyAssetsTick } from '../assets';
import { normalizeBulkMarketState } from '../bulkMarket';
import { issueGodfatherDecree } from '../council';
import { sabotageRivalSupply } from '../economy';
import { activateGoDark } from '../heatOps';
import { processDebtCollectorTick } from '../loanShark';
import {
  advanceDays,
  createInitialState,
  gangAction,
  payDebt,
  takeEmergencyLoan,
} from '../turnProcessor';
import { GameState } from '../types';
import {
  executeFamilyExtort,
  executeFamilyGift,
  normalizeUnderworldRepState,
  washUnderworldReputation,
} from '../underworld';
import {
  executeDirectThreat,
  getDirectThreatPreview,
  normalizeWantedState,
} from '../wanted';

describe('Remaster Wave 1 — Red-Team Sanitization, Go Dark Locks & Deep 3-Pillar Wiring', () => {
  it('R2: Deep save sanitization rejects tampered agencies, out-of-bounds strengths, bogus bulk tenders & NaN history', () => {
    const cleanWanted = normalizeWantedState({
      points: 999999,
      identified: true,
      leverageFiles: [
        { id: 'bad1', agency: 'cia_fake' as any, tier: 9 as any, acquiredDay: -5, labelAr: '', labelEn: '' },
        { id: 'ok1', agency: 'fbi', tier: 3, acquiredDay: 4, labelAr: 'ملف', labelEn: 'File' },
      ],
      compromisedOfficials: [
        { agency: 'alien_pd' as any, untilDay: 99, strength: 999 },
        { agency: 'fbi', untilDay: 20, strength: 99 },
      ],
    });
    expect(cleanWanted.points).toBe(2500);
    expect(cleanWanted.leverageFiles.length).toBe(1);
    expect(cleanWanted.leverageFiles[0].id).toBe('ok1');
    expect(cleanWanted.compromisedOfficials.length).toBe(1);
    expect(cleanWanted.compromisedOfficials[0].strength).toBe(0.55);

    const cleanBulk = normalizeBulkMarketState({
      tenders: [
        {
          id: 'bogus_comm',
          kind: 'buy_container',
          commodityId: 'unobtanium',
          cityId: 'bronx',
          qty: 50,
          unitPrice: 100,
          vipOnly: false,
          minRank: 1,
          recommendedEscortFp: 100,
          baseRiskPct: 10,
          expiresDay: 5,
          sponsorNameAr: 'x',
          sponsorNameEn: 'x',
        },
        {
          id: 'nan_price',
          kind: 'sell_contract',
          commodityId: 'weed',
          cityId: 'bronx',
          qty: 50,
          unitPrice: Number.NaN,
          vipOnly: false,
          minRank: 1,
          recommendedEscortFp: 100,
          baseRiskPct: 10,
          expiresDay: 5,
          sponsorNameAr: 'x',
          sponsorNameEn: 'x',
        },
        {
          id: 'valid_one',
          kind: 'buy_container',
          commodityId: 'cocaine',
          cityId: 'rotterdam',
          qty: 60,
          unitPrice: 900,
          vipOnly: false,
          minRank: 3,
          recommendedEscortFp: 120,
          baseRiskPct: 20,
          expiresDay: 10,
          sponsorNameAr: 'شركة',
          sponsorNameEn: 'Corp',
        },
      ],
    });
    expect(cleanBulk.tenders.length).toBe(1);
    expect(cleanBulk.tenders[0].id).toBe('valid_one');

    const cleanUw = normalizeUnderworldRepState({
      score: 50000,
      history: [
        { id: 'bad', day: 1, delta: Number.NaN, reasonAr: 'x', reasonEn: 'x' },
        { id: 'good', day: 2, delta: 45, reasonAr: 'أ', reasonEn: 'A' },
      ],
    });
    expect(cleanUw.score).toBe(1500);
    expect(cleanUw.history.length).toBe(1);
  });

  it('R3: Go Dark strictly locks violent street operations (Blood Statement, Extort, Sabotage, Direct Threat) while allowing diplomatic favors', () => {
    let s: GameState = {
      ...createInitialState('90d', 9801, 'medium'),
      dirtyCash: 300_000,
      frontLevel: 2,
      heat: 45,
      gang: {
        ...createInitialState('90d', 9801, 'medium').gang,
        hasSafeHouse: true,
      },
    };
    s = gangAction(s, 'hire_combat:soldiers');
    s = gangAction(s, 'hire_combat:soldiers');
    const dark = activateGoDark(s, 'player');
    expect(dark.heatOps!.layingLowDaysLeft).toBeGreaterThan(0);

    // Violent street actions blocked while Laying Low
    expect(washUnderworldReputation(dark, 'infamous')).toBe(dark);
    expect(executeFamilyExtort(dark, 'marco')).toBe(dark);
    expect(sabotageRivalSupply(dark, 'marco')).toBe(dark);
    expect(getDirectThreatPreview(dark, 'local_pd').eligible).toBe(false);
    expect(executeDirectThreat(dark, 'local_pd')).toBe(dark);

    // Diplomatic favors remain available via fixer channels
    const gifted = executeFamilyGift(dark, 'marco');
    expect(gifted.underworldRep!.score).toBe(45);
    const tribute = washUnderworldReputation(dark, 'honor');
    expect(tribute.underworldRep!.score).toBe(140);
  });

  it('S1–S4: Systemic 3-Pillar wiring links Sabotage, Godfather Decrees, Loan Shark, Tax Audit & Site Raids', () => {
    // S3: Sabotage (-35 UP), Martial Law (-75 UP), FBI Tip-Off (-110 UP)
    let s: GameState = {
      ...createInitialState('90d', 9802, 'medium'),
      dirtyCash: 300_000,
      frontLevel: 3,
      council: {
        ...createInitialState('90d', 9802, 'medium').council,
        godfatherId: 'player',
        decreeCooldownUntil: 1,
      },
    };
    s = sabotageRivalSupply(s, 'marco');
    expect(s.underworldRep!.score).toBe(-35);

    const martial = issueGodfatherDecree(s, 'martial_law', undefined, 'player');
    expect(martial.underworldRep!.score).toBe(-110);

    const fbiHit = issueGodfatherDecree(
      { ...s, council: { ...s.council, decreeCooldownUntil: 1 } },
      'fbi_tipoff',
      'viktor',
      'player'
    );
    expect(fbiHit.underworldRep!.score).toBe(-145);

    // S4: Loan Shark full payoff grants +30 Honor UP; Debt Collector default hits -35 Infamy UP
    let lsState: GameState = {
      ...createInitialState('90d', 9803, 'medium'),
      dirtyCash: 1_000,
      cleanCash: 0,
      debt: 500,
    };
    lsState = takeEmergencyLoan(lsState);
    expect(lsState.loanShark!.loansTaken).toBe(1);

    const repaid = payDebt({ ...lsState, dirtyCash: 50_000 }, lsState.debt);
    expect(repaid.debt).toBe(0);
    expect(repaid.underworldRep!.score).toBe(30);

    const overdue: GameState = {
      ...lsState,
      day: lsState.loanShark!.collectorDueDay + 1,
    };
    const collected = processDebtCollectorTick(overdue);
    expect(collected.triggered).toBe(true);
    expect(collected.nextState.underworldRep!.score).toBe(-35);

    // S2: processDailyAssetsTick exposes sealedSites cleanly without breaking existing contract
    let astState: GameState = {
      ...createInitialState('90d', 9804, 'medium'),
      dirtyCash: 500_000,
      frontLevel: 3,
      cityId: 'chefchaouen',
    };
    astState = buildAsset(astState, 'cannabis_estate', 'chefchaouen');
    const tick = processDailyAssetsTick(astState);
    expect(typeof tick.sealedSites).toBe('number');

    // S1: Tax audit run sanity (high suspicion triggers audit and adds Wanted Points)
    let audState: GameState = {
      ...createInitialState('90d', 9805, 'medium'),
      cleanCash: 100_000,
      dirtyCash: 100_000,
      debt: 0,
      heat: 0,
      suspicion: 95,
      wanted: {
        ...createInitialState('90d', 9805, 'medium').wanted!,
        identified: true,
        points: 100,
      },
    };
    let audited = false;
    for (let step = 0; step < 25; step++) {
      const next = advanceDays({ ...audState, suspicion: 95, heat: 0 }, 1);
      if (next.wanted!.points > audState.wanted!.points) {
        audited = true;
        break;
      }
      audState = next;
    }
    expect(audited).toBe(true);
  });
});
