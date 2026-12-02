import { describe, expect, it } from 'vitest';
import { createInitialState } from '../turnProcessor';
import { createRaidEncounter, resolveRaidChoice, resolveTrialChoice } from '../combat';
import { normalizeLedgerState } from '../ledger';

describe('Federal Trial Finances, Debt Rollover & Complete Ledger Audit (v9.3.2)', () => {
  it('blocks Federal Plea Deal when Cash + Checking < pleaFine (no free $0 plea exploit!)', () => {
    const base = createInitialState('90d', 9321, 'medium');
    const brokeOnTrial = {
      ...base,
      dirtyCash: 0,
      cleanCash: 0,
      bank: { ...base.bank, checking: 0 },
      activeTrial: {
        agency: 'fbi' as const,
        caseStrength: 80,
        bailCost: 0,
        pleaFine: 15_000,
        defenseLegalFee: 18_000,
        acquittalChance: 20,
        defenseWinChance: 20,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 'test',
        reasonEn: 'test',
      },
    };

    // Must reject plea deal cleanly without clearing activeTrial!
    const rejected = resolveTrialChoice(brokeOnTrial, 'plea');
    expect(rejected.nextState).toBe(brokeOnTrial);
    expect(rejected.nextState.activeTrial).not.toBeNull();

    // With $15,000 in Checking, Plea Deal succeeds, deducts $15,000, and logs exact fine without -$0
    const funded = {
      ...brokeOnTrial,
      bank: { ...brokeOnTrial.bank, checking: 20_000 },
    };
    const accepted = resolveTrialChoice(funded, 'plea');
    expect(accepted.nextState.activeTrial).toBeNull();
    expect(accepted.nextState.bank.checking).toBe(5_000);
    const led = normalizeLedgerState(accepted.nextState.ledger);
    const pleaEntry = led.entries.find((e) => e.kind === 'trial_plea');
    expect(pleaEntry).toBeDefined();
    expect(pleaEntry?.cashDelta).toBe(-15_000);
    expect(pleaEntry?.detailEn).not.toContain('-$0');
  });

  it('rolls unpaid Flip fine & Defense legal fee shortfalls into Debt and never writes -$0', () => {
    const base = createInitialState('90d', 9322, 'medium');
    const broke = {
      ...base,
      dirtyCash: 0,
      cleanCash: 0,
      debt: 1_000,
      bank: { ...base.bank, checking: 0 },
      activeTrial: {
        agency: 'fbi' as const,
        caseStrength: 80,
        bailCost: 0,
        pleaFine: 15_000, // 25% flip fine = $3,750
        defenseLegalFee: 18_000,
        acquittalChance: 100,
        defenseWinChance: 100,
        seizedCargoValue: 0,
        seizedDirtyCash: 0,
        reasonAr: 'test',
        reasonEn: 'test',
      },
    };

    // 1. Flip with $0 cash -> $3,750 added to Debt, zero -$0 in Ledger
    const flipped = resolveTrialChoice(broke, 'flip', broke.rivals[0].id);
    expect(flipped.nextState.activeTrial).toBeNull();
    expect(flipped.nextState.debt).toBe(1_000 + 3_750);
    const flipEntry = normalizeLedgerState(flipped.nextState.ledger).entries.find(
      (e) => e.kind === 'trial_flip'
    );
    expect(flipEntry).toBeDefined();
    expect(flipEntry?.debtDelta).toBe(3_750);
    expect(flipEntry?.cashDelta).toBeUndefined();
    expect(flipEntry?.detailEn).not.toContain('-$0');
    expect(flipEntry?.detailAr).not.toContain('-$0');

    // 2. Legal Defense win with $2,000 cash -> pays $2,000 + $16,000 added to Debt
    const partial = { ...broke, cleanCash: 2_000 };
    const acquitted = resolveTrialChoice(partial, 'defense');
    expect(acquitted.nextState.activeTrial).toBeNull();
    expect(acquitted.nextState.cleanCash).toBe(0);
    expect(acquitted.nextState.debt).toBe(1_000 + 16_000);
    const acqEntry = normalizeLedgerState(acquitted.nextState.ledger).entries.find(
      (e) => e.kind === 'trial_acquittal'
    );
    expect(acqEntry?.cashDelta).toBe(-2_000);
    expect(acqEntry?.debtDelta).toBe(16_000);
  });

  it('logs arrest_seizure on arrest and trial_conviction_prison on Federal conviction with Offshore', () => {
    let s = createInitialState('90d', 9323, 'medium');
    s = {
      ...s,
      dirtyCash: 4_000,
      heat: 90,
      bank: { ...s.bank, offshoreUnlocked: true, offshore: 20_000 },
    };
    const raid = { ...createRaidEncounter(s, 'fbi', 't', 't'), escapeChance: 0 };
    const arrested = resolveRaidChoice({ ...s, activeRaid: raid }, 'escape');
    expect(arrested.nextState.activeTrial).not.toBeNull();
    expect(
      normalizeLedgerState(arrested.nextState.ledger).entries.some(
        (e) => e.kind === 'arrest_seizure'
      )
    ).toBe(true);

    const convicted = resolveTrialChoice(
      {
        ...arrested.nextState,
        activeTrial: { ...arrested.nextState.activeTrial!, defenseWinChance: 0 },
      },
      'defense'
    );
    expect(convicted.nextState.gameOver).toBe(false);
    expect(
      normalizeLedgerState(convicted.nextState.ledger).entries.some(
        (e) => e.kind === 'trial_conviction_prison'
      )
    ).toBe(true);
  });
});
