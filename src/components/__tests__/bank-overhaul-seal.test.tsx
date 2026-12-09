import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import { depositOffshore } from '../../engine/bank';
import {
  getBankCreditPreview,
  getPlayerLendingPreview,
  getTotalBankCreditOwed,
  issuePlayerLoan,
  processDailyBankCreditTick,
  repayBankCreditLoan,
  repayBankLien,
  resolveDefaultedLoan,
  setFrontOperatingMode,
  takeBankCreditLoan,
} from '../../engine/bankingOverhaul';
import { getNetWorth } from '../../engine/market';
import { advanceDays, createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { getEffectiveDailyLaunderCap } from '../../engine/worldEvents';
import { BankFrontTab } from '../BankFrontTab';

const noop = () => {};

describe('Bank Overhaul v2.1 — Legal Front 2.0 Modes, Custom Bank Credit & Your Loan Shark Desk', () => {
  it('1. Legal Front Operating Modes dynamically adjust safe launder cap, clean passive income & daily Audit Suspicion', () => {
    const base: GameState = {
      ...createInitialState('90d', 90101, 'medium'),
      frontLevel: 2,
      suspicion: 20,
    };

    const balancedCap = getEffectiveDailyLaunderCap(base);
    const legit = setFrontOperatingMode(base, 'legit');
    const skim = setFrontOperatingMode(base, 'skim');

    expect(getEffectiveDailyLaunderCap(legit)).toBe(Math.round(balancedCap * 0.75));
    expect(getEffectiveDailyLaunderCap(skim)).toBe(Math.round(balancedCap * 1.35));

    const legitNext = advanceDays(legit, 1);
    const skimNext = advanceDays(skim, 1);
    expect(legitNext.suspicion).toBeLessThan(skimNext.suspicion);
  });

  it('2. Custom Bank Credit Line: custom amount/term, Net Worth neutrality, Offshore anti-exploit lock, partial repay & default lien', () => {
    const base: GameState = {
      ...createInitialState('30d', 90102, 'medium'),
      frontLevel: 2,
      dirtyCash: 10_000,
      cleanCash: 10_000,
      bank: {
        ...createInitialState('30d', 90102, 'medium').bank,
        checking: 5_000,
        offshoreUnlocked: true,
        offshore: 0,
      },
    };

    const badTerm = getBankCreditPreview(base, 20_000, 60);
    expect(badTerm.eligible).toBe(false);
    expect(badTerm.maxAllowedTerm).toBe(29);

    const nwBefore = getNetWorth(base, 'player');
    const borrowed = takeBankCreditLoan(base, 20_000, 10);
    expect(borrowed.bank.checking).toBe(25_000);
    expect(borrowed.bank.creditLoans?.length).toBe(1);
    expect(getTotalBankCreditOwed(borrowed)).toBe(20_000);
    expect(getNetWorth(borrowed, 'player')).toBe(nwBefore);

    const wireAttempt = depositOffshore(borrowed, 20_000, 'player');
    expect(wireAttempt.bank.checking).toBe(20_000);

    const loanId = borrowed.bank.creditLoans![0].id;
    const partial = repayBankCreditLoan(borrowed, loanId, 8_000);
    expect(partial.bank.creditLoans![0].remainingBalance).toBe(12_000);

    const emptiedAtDue: GameState = {
      ...partial,
      day: partial.bank.creditLoans![0].dueDay,
      bank: { ...partial.bank, checking: 0 },
    };
    const defTick = processDailyBankCreditTick(emptiedAtDue, 'player');
    expect(defTick.bankDefaulted).toBe(true);
    expect(defTick.nextState.bank.bankLienAmount).toBeGreaterThan(12_000);
    expect(defTick.nextState.suspicion).toBeGreaterThanOrEqual(28);
    expect(defTick.nextState.wanted!.points).toBeGreaterThan(0);
    expect(getBankCreditPreview(defTick.nextState, 5_000, 10).eligible).toBe(false);

    const fundedToClear: GameState = {
      ...defTick.nextState,
      suspicion: 10,
      bank: { ...defTick.nextState.bank, checking: 50_000 },
    };
    const cleared = repayBankLien(fundedToClear, fundedToClear.bank.bankLienAmount!);
    expect(cleared.bank.bankLienAmount).toBe(0);
    expect(getBankCreditPreview(cleared, 5_000, 10).eligible).toBe(true);
  });

  it('3. Your Loan Shark Desk: blocks 3d/60% rate exploit, issues custom loan, and resolves defaults via Enforce / Roll Over / Seize', () => {
    const base: GameState = {
      ...createInitialState('90d', 90103, 'medium'),
      dirtyCash: 80_000,
      gang: normalizeGangState({
        ...createInitialState('90d', 90103, 'medium').gang,
        combatUnits: { soldiers: 4, sicarios: 0, militia: 0, specops: 0 },
      }),
    };

    const greedy3d = getPlayerLendingPreview(base, 'merchant', 10_000, 3, 60);
    expect(greedy3d.canIssue).toBe(false);

    const issued = issuePlayerLoan(base, 'crew', 20_000, 12, 22);
    expect(issued.dirtyCash).toBe(60_000);
    expect(issued.bank.lendingContracts?.length).toBe(1);
    const contract = issued.bank.lendingContracts![0];
    expect(contract.totalDue).toBe(24_400);

    const defaultedState: GameState = {
      ...issued,
      bank: {
        ...issued.bank,
        lendingContracts: [{ ...contract, status: 'defaulted' }],
      },
    };

    const extended = resolveDefaultedLoan(defaultedState, contract.id, 'extend', 'player');
    expect(extended.bank.lendingContracts![0].status).toBe('active');
    expect(extended.bank.lendingContracts![0].totalDue).toBe(Math.round(24_400 * 1.2));
    expect(extended.bank.lendingContracts![0].extensionsUsed).toBe(1);

    const enforced = resolveDefaultedLoan(defaultedState, contract.id, 'enforce', 'player');
    expect(enforced.bank.lendingContracts!.length).toBe(0);
    expect(enforced.dirtyCash).toBeGreaterThan(defaultedState.dirtyCash);
    expect(enforced.heat).toBeGreaterThan(defaultedState.heat);

    const seized = resolveDefaultedLoan(defaultedState, contract.id, 'seize', 'player');
    expect(seized.bank.lendingContracts!.length).toBe(0);
    expect(seized.dirtyCash).toBe(defaultedState.dirtyCash + 9_000);
    expect(seized.wanted!.leverageFiles.length).toBeGreaterThan(0);

    const html = renderToStaticMarkup(
      <BankFrontTab
        state={defaultedState}
        lang="en"
        onLaunder={noop}
        onUpgradeFront={noop}
        onDowngradeFront={noop}
        onUpgradeCargo={noop}
        onDowngradeCargo={noop}
        onDepositChecking={noop}
        onWithdrawChecking={noop}
        onSetFrontMode={noop}
        onTakeBankCredit={noop}
        onRepayBankCredit={noop}
        onRepayBankLien={noop}
        onIssuePlayerLoan={noop}
        onResolveDefaultedLoan={noop}
        onUnlockOffshore={noop}
        onDepositOffshore={noop}
        onWithdrawOffshore={noop}
        onEmergencyLoan={noop}
        onStreetHustle={noop}
      />
    );
    expect(html).toContain('DEFAULTED');
    expect(html).toContain('Enforce');
    expect(html).toContain('Roll +20%');
    expect(html).toContain('Seize');
  });
});
