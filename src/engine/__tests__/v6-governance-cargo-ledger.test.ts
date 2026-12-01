import { describe, expect, it } from 'vitest';
import {
  advanceDays,
  buyCommodity,
  createInitialState,
  dumpCargo,
  gangAction,
  payDebt,
  sellCommodity,
  takeEmergencyLoan,
} from '../turnProcessor';
import { calculateCustomsRisk, getCargoUsed } from '../market';
import {
  LOAN_SHARK_RULES,
  getLoanSharkStatus,
  normalizeLoanSharkState,
} from '../loanShark';
import { LEDGER_MAX_ENTRIES, normalizeLedgerState, recordLedger } from '../ledger';
import { createRaidEncounter, resolveRaidChoice } from '../combat';

describe('Loan Shark Governance & Difficulty-Scaled Debt Collectors', () => {
  it('blocks infinite clicking via Liquidity Gate, Cooldown, Escalating Fees & Credit Cap', () => {
    let s = createInitialState('90d', 7001, 'medium');

    // Liquidity gate blocks rich players (>= $4,500 on Medium)
    const rich = { ...s, dirtyCash: 20_000, debt: 0 };
    expect(getLoanSharkStatus(rich).eligible).toBe(false);
    expect(takeEmergencyLoan(rich)).toBe(rich);

    // Eligible when debt < $14,000 and liquid < $4,500
    s = { ...s, dirtyCash: 1000, cleanCash: 0, debt: 0 };
    expect(getLoanSharkStatus(s).eligible).toBe(true);
    expect(getLoanSharkStatus(s).feeRate).toBe(0.15);

    // 1st loan: +$3,000 cash, +$3,450 debt (15% fee), sets cooldown & collector due day
    s = takeEmergencyLoan(s);
    expect(s.dirtyCash).toBe(4000);
    expect(s.debt).toBe(3450);
    expect(normalizeLoanSharkState(s.loanShark).loansTaken).toBe(1);
    expect(normalizeLoanSharkState(s.loanShark).collectorDueDay).toBe(
      s.day + LOAN_SHARK_RULES.medium.graceDays
    );

    // Immediate 2nd click blocked by cooldown (5d on Medium) even if cash drops
    const brokeSameDay = { ...s, dirtyCash: 100 };
    expect(getLoanSharkStatus(brokeSameDay).cooldownLeft).toBe(5);
    expect(takeEmergencyLoan(brokeSameDay)).toBe(brokeSameDay);

    // After cooldown expires (day + 5), 2nd loan escalates fee to 22% (+$3,660 debt)
    const afterCooldown = { ...brokeSameDay, day: s.day + 5 };
    expect(getLoanSharkStatus(afterCooldown).feeRate).toBe(0.22);
    const secondLoan = takeEmergencyLoan(afterCooldown);
    expect(secondLoan.debt).toBe(3450 + 3660);

    // Hard credit cap ($14,000 on Medium) blocks borrowing at or above cap
    const capped = { ...secondLoan, day: secondLoan.day + 10, dirtyCash: 0, debt: 14_000 };
    expect(getLoanSharkStatus(capped).eligible).toBe(false);
    expect(takeEmergencyLoan(capped)).toBe(capped);

    // Paying off debt completely resets escalation tier back to 15% and disables collectors
    const paidOff = payDebt({ ...secondLoan, dirtyCash: 20_000 }, secondLoan.debt);
    expect(paidOff.debt).toBe(0);
    expect(normalizeLoanSharkState(paidOff.loanShark).loansTaken).toBe(0);
    expect(normalizeLoanSharkState(paidOff.loanShark).collectorDueDay).toBe(0);
  });

  it('enforces difficulty-scaled Debt Collector grace periods (Easy 18d > Medium 12d > Hard 8d)', () => {
    expect(LOAN_SHARK_RULES.easy.graceDays).toBe(18);
    expect(LOAN_SHARK_RULES.medium.graceDays).toBe(12);
    expect(LOAN_SHARK_RULES.hard.graceDays).toBe(8);
    expect(LOAN_SHARK_RULES.legendary.enabled).toBe(false);

    // Hard difficulty: collectors hit on Day 9 after Day 1 loan if unpaid
    let hard = createInitialState('90d', 7002, 'hard');
    hard = { ...hard, dirtyCash: 500, cleanCash: 0, debt: 2000, heat: 5 };
    hard = takeEmergencyLoan(hard);
    const dueDay = normalizeLoanSharkState(hard.loanShark).collectorDueDay;
    expect(dueDay).toBe(9);

    // Advance 8 days to reach Day 9 with cash on hand -> collectors strike
    hard = { ...hard, heat: 0, dirtyCash: 3000 };
    const afterOverdue = advanceDays(hard, 8);
    expect(normalizeLoanSharkState(afterOverdue.loanShark).timesCollected).toBeGreaterThanOrEqual(1);
    const collEntry = normalizeLedgerState(afterOverdue.ledger).entries.find(
      (e) => e.kind === 'debt_collector'
    );
    expect(collEntry).toBeDefined();
  });
});

describe('Custom Cargo Dumping (dumpCargo)', () => {
  it('dumps custom partial quantity, reduces weight & customs risk, NEVER reduces Heat, and logs to Ledger', () => {
    let s = createInitialState('90d', 7010, 'medium');
    s = {
      ...s,
      heat: 42,
      inventory: {
        fentanyl: { qty: 10, avgCost: 3000, purity: 1 },
        weed: { qty: 20, avgCost: 40, purity: 1 },
      },
    };

    const weightBefore = getCargoUsed(s.inventory);
    const riskBefore = calculateCustomsRisk(s, 'medellin', false);

    // Dump 6 of 10 fentanyl
    const partial = dumpCargo(s, 'fentanyl', 6);
    expect(partial.inventory.fentanyl.qty).toBe(4);
    expect(partial.inventory.weed.qty).toBe(20);
    expect(getCargoUsed(partial.inventory)).toBeLessThan(weightBefore);
    expect(partial.heat).toBe(42); // Heat MUST NOT drop!

    // Dump all remaining fentanyl -> lowers customs risk vs carrying high-risk fentanyl
    const noFent = dumpCargo(partial, 'fentanyl', 99);
    expect(noFent.inventory.fentanyl).toBeUndefined();
    expect(calculateCustomsRisk(noFent, 'medellin', false)).toBeLessThan(riskBefore);
    expect(noFent.heat).toBe(42);

    const led = normalizeLedgerState(noFent.ledger);
    expect(led.stats.totalCargoDumpedUnits).toBe(10);
    expect(led.entries[0].kind).toBe('dump_cargo');
  });

  it('triggers Legendary bankruptcy if dumping last cargo item leaves $0 liquid cash', () => {
    let leg = createInitialState('90d', 7011, 'legendary');
    leg = {
      ...leg,
      dirtyCash: 0,
      cleanCash: 0,
      inventory: { weed: { qty: 5, avgCost: 40, purity: 1 } },
    };
    const after = dumpCargo(leg, 'weed', 5);
    expect(after.gameOver).toBe(true);
    expect(after.victory).toBe(false);
  });
});

describe('Black Ledger Structured Audit & History System', () => {
  it('records Trades, Gang purchases, Firefight Battle Reports, and Daily P&L accurately', () => {
    let s = createInitialState('90d', 7020, 'medium');
    s = { ...s, dirtyCash: 40_000, debt: 5000 };

    const cid = Object.keys(s.prices).find(
      (id) => (s.prices[id]?.stock ?? 0) >= 5 && (s.prices[id]?.demand ?? 0) >= 5
    )!;
    s = buyCommodity(s, cid, 5);
    s = sellCommodity(s, cid, 5);
    s = gangAction(s, 'hire_combat:soldiers');
    s = advanceDays(s, 1);

    const led = normalizeLedgerState(s.ledger);
    expect(led.entries.some((e) => e.category === 'trade' && e.kind === 'buy')).toBe(true);
    expect(led.entries.some((e) => e.category === 'trade' && e.kind === 'sell')).toBe(true);
    expect(led.entries.some((e) => e.category === 'gang')).toBe(true);
    expect(led.entries.some((e) => e.category === 'finance' && e.kind === 'daily_pnl')).toBe(true);
    expect(led.stats.totalGangSpend).toBeGreaterThan(0);
    expect(led.stats.totalInterestAccrued).toBeGreaterThan(0);

    // Firefight Battle Report records wins & combat stats
    const raided = {
      ...s,
      activeRaid: {
        ...createRaidEncounter(s, 'police', 't', 't'),
        firefightChance: 100,
      },
    };
    const fought = resolveRaidChoice(raided, 'firefight');
    const fightLed = normalizeLedgerState(fought.nextState.ledger);
    expect(fightLed.stats.firefightsWon).toBe(1);
    expect(fightLed.entries.some((e) => e.kind === 'firefight_win')).toBe(true);
  });

  it('caps detailed entries at LEDGER_MAX_ENTRIES (400) while preserving lifetime totals', () => {
    let s = createInitialState('90d', 7021, 'medium');
    for (let i = 0; i < 450; i++) {
      s = recordLedger(
        s,
        {
          category: 'finance',
          kind: 'test_entry',
          titleAr: `قيد ${i}`,
          titleEn: `Entry ${i}`,
          cashDelta: 100,
        },
        { totalPassiveIncome: 100 }
      );
    }
    const led = normalizeLedgerState(s.ledger);
    expect(led.entries.length).toBe(LEDGER_MAX_ENTRIES);
    expect(led.stats.totalPassiveIncome).toBe(45_000);
  });
});
