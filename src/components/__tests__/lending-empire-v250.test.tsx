import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GAME_UPDATES } from '../../data/updates';
import {
  BORROWER_TIERS,
  PLAYER_LENDING_CONFIG,
  getPlayerLendingPreview,
  issuePlayerLoan,
  processDailyPlayerLendingTick,
  resolveDefaultedLoan,
} from '../../engine/bankingOverhaul';
import { createInitialState, isBankrupt } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { hydrateSavedState } from '../../utils/saveManager';
import { BankFrontTab } from '../BankFrontTab';

const noop = () => {};

describe('v2.5.0 — Empire Loan Shark Desk 2.0 (Multi-Source Funding, Custom Repayment Routing & $5B Scale)', () => {
  it('1. Funds loans smoothly from Dirty -> Clean -> Checking waterfall (no Dirty-only lock) & supports Offshore funding', () => {
    const base = createInitialState('endless', 25001, 'medium');
    const richInBank: GameState = {
      ...base,
      dirtyCash: 0,
      cleanCash: 100_000,
      frontLevel: 4,
      bank: {
        ...base.bank,
        checking: 500_000,
        offshore: 10_000_000,
        offshoreUnlocked: true,
      },
    };

    // Zero Dirty Cash, yet $250K loan succeeds cleanly via Clean ($100K) + Checking ($150K)!
    const issuedLocal = issuePlayerLoan(richInBank, 'broker', 250_000, 30, 60, {
      fundingSource: 'local',
      repaymentDest: 'checking',
    });
    expect(issuedLocal.dirtyCash).toBe(0);
    expect(issuedLocal.cleanCash).toBe(0);
    expect(issuedLocal.bank.checking).toBe(350_000);
    expect(issuedLocal.bank.lendingContracts!.length).toBe(1);
    expect(issuedLocal.bank.lendingContracts![0].repaymentDest).toBe('checking');

    // Offshore-funded $2M loan draws strictly from Offshore Vault
    const issuedOffshore = issuePlayerLoan(issuedLocal, 'cartel', 2_000_000, 60, 120, {
      fundingSource: 'offshore',
      repaymentDest: 'offshore',
    });
    expect(issuedOffshore.bank.offshore).toBe(8_000_000);
    expect(issuedOffshore.bank.lendingContracts!.length).toBe(2);
    expect(issuedOffshore.bank.lendingContracts![1].borrowerTier).toBe('cartel');
  });

  it('2. Routes loan repayments cleanly into chosen destination: Dirty, Clean, Checking, or Offshore', () => {
    const base = createInitialState('endless', 25002, 'medium');
    const funded: GameState = {
      ...base,
      day: 10,
      dirtyCash: 1_000_000,
      cleanCash: 0,
      frontLevel: 4,
      bank: { ...base.bank, checking: 0, offshore: 50_000, offshoreUnlocked: true },
    };

    for (const dest of ['dirty', 'clean', 'checking', 'offshore'] as const) {
      const issued = issuePlayerLoan(funded, 'merchant', 100_000, 10, 20, {
        fundingSource: 'local',
        repaymentDest: dest,
      });
      const dueState: GameState = {
        ...issued,
        day: issued.bank.lendingContracts![0].dueDay,
        bank: {
          ...issued.bank,
          lendingContracts: [{ ...issued.bank.lendingContracts![0], defaultRiskPct: 0 }],
        },
      };
      const ticked = processDailyPlayerLendingTick(dueState, 'player');
      expect(ticked.repaidCashTotal).toBeGreaterThan(100_000);
      if (dest === 'dirty') expect(ticked.nextState.dirtyCash).toBe(1_020_000);
      if (dest === 'clean') expect(ticked.nextState.cleanCash).toBe(ticked.repaidCashTotal);
      if (dest === 'checking') expect(ticked.nextState.bank.checking).toBe(ticked.repaidCashTotal);
      if (dest === 'offshore') expect(ticked.nextState.bank.offshore).toBe(50_000 + ticked.repaidCashTotal);
    }
  });

  it('3. Supports Empire-Scale limits ($5B Mega-Cartel, 1-365d terms, up to 250% rate), T3 FBI Seize & save hydration', () => {
    expect(BORROWER_TIERS.cartel.maxAmount).toBe(5_000_000_000);
    expect(PLAYER_LENDING_CONFIG.minTermDays).toBe(1);
    expect(PLAYER_LENDING_CONFIG.maxTermDays).toBe(365);
    expect(PLAYER_LENDING_CONFIG.maxInterestPct).toBe(250);

    const baseLeg = createInitialState('endless', 25003, 'legendary');
    const billionaire: GameState = {
      ...baseLeg,
      dirtyCash: 1_000_000_000,
      frontLevel: 6,
      bank: { ...baseLeg.bank, offshoreUnlocked: true, offshore: 0, checking: 0 },
    };

    // Issue a $1B 180-day 200% loan routing to Offshore
    const prev = getPlayerLendingPreview(billionaire, 'cartel', 1_000_000_000, 180, 200, {
      fundingSource: 'local',
      repaymentDest: 'offshore',
    });
    expect(prev.canIssue).toBe(true);
    expect(prev.totalDue).toBe(3_000_000_000);

    const issued = issuePlayerLoan(billionaire, 'cartel', 1_000_000_000, 180, 200, {
      fundingSource: 'local',
      repaymentDest: 'offshore',
    });
    // Even with $0 remaining cash on Legendary, active lending contract shields from false bankruptcy!
    expect(issued.dirtyCash).toBe(0);
    expect(isBankrupt(issued, 'player')).toBe(false);

    // Save/hydrate preserves cartel tier, 180d term, 200% rate, and offshore repaymentDest!
    const hydrated = hydrateSavedState(JSON.parse(JSON.stringify(issued)));
    const hc = hydrated.bank.lendingContracts![0];
    expect(hc.borrowerTier).toBe('cartel');
    expect(hc.termDays).toBe(180);
    expect(hc.interestRate).toBe(2);
    expect(hc.repaymentDest).toBe('offshore');

    // Seize on defaulted Mega-Cartel yields T3 FBI Kompromat & routes salvage cash to Offshore!
    const defaulted: GameState = {
      ...hydrated,
      bank: { ...hydrated.bank, lendingContracts: [{ ...hc, status: 'defaulted' }] },
    };
    const seized = resolveDefaultedLoan(defaulted, hc.id, 'seize', 'player');
    expect(seized.bank.offshore).toBeGreaterThan(400_000_000);
    expect(seized.wanted!.leverageFiles[0].agency).toBe('fbi');
    expect(seized.wanted!.leverageFiles[0].tier).toBe(3);
  });

  it('4. BankFrontTab renders all 4 tiers, Funding Source & Repayment Destination pills, and Updates shows v2.5.0', () => {
    const base = createInitialState('endless', 25004, 'medium');
    const html = renderToStaticMarkup(
      <BankFrontTab
        state={base}
        lang="en"
        onLaunder={noop}
        onUpgradeFront={noop}
        onDowngradeFront={noop}
        onUpgradeCargo={noop}
        onDowngradeCargo={noop}
        onDepositChecking={noop}
        onWithdrawChecking={noop}
        onIssuePlayerLoan={noop}
        onResolveDefaultedLoan={noop}
        onUnlockOffshore={noop}
        onDepositOffshore={noop}
        onWithdrawOffshore={noop}
        onEmergencyLoan={noop}
        onStreetHustle={noop}
      />
    );
    expect(html).toContain('data-lending-tier="cartel"');
    expect(html).toContain('data-lending-source="local"');
    expect(html).toContain('data-lending-source="offshore"');
    expect(html).toContain('data-lending-dest="dirty"');
    expect(html).toContain('data-lending-dest="clean"');
    expect(html).toContain('data-lending-dest="checking"');
    expect(html).toContain('data-lending-dest="offshore"');
    expect(GAME_UPDATES.some((u) => u.version === 'v2.5.0')).toBe(true);
  });
});
