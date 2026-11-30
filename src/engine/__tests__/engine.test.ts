import { describe, expect, it } from 'vitest';
import {
  advanceDays,
  buyCommodity,
  checkBankruptcy,
  createInitialState,
  gangAction,
  isBankrupt,
  launderMoney,
  payDebt,
  sellCommodity,
  surrenderGame,
} from '../turnProcessor';
import {
  computeCombatDeployment,
  createRaidEncounter,
  evaluateFallGuy,
  resolveRaidChoice,
} from '../combat';
import {
  ELECTION_CYCLE_DAYS,
  castElectionVote,
  pickAutoVoteTarget,
  setAutoVoteMode,
} from '../council';
import { getCargoCapacity, getCargoUsed, getNetWorth } from '../market';

describe('Black Ledger Core Engine', () => {
  it('initializes deterministic game state and net worth cleanly', () => {
    const s1 = createInitialState('90d', 4242, 'medium');
    const s2 = createInitialState('90d', 4242, 'medium');

    expect(s1.day).toBe(1);
    expect(s1.cityId).toBe('bronx');
    expect(s1.council.nextElectionDay).toBe(ELECTION_CYCLE_DAYS);
    expect(s1.prices).toEqual(s2.prices);
    expect(getNetWorth(s1)).toBe(s1.dirtyCash + s1.cleanCash - s1.debt);
  });

  it('supports custom partial debt repayment (25% / 50% / 75% / custom) spending dirty cash first', () => {
    let state = createInitialState('90d', 1001, 'medium');
    state = { ...state, dirtyCash: 2000, cleanCash: 3000, debt: 10000 };

    // Pay 25% ($2,500): takes $2,000 dirty + $500 clean
    const after25 = payDebt(state, 2500);
    expect(after25.debt).toBe(7500);
    expect(after25.dirtyCash).toBe(0);
    expect(after25.cleanCash).toBe(2500);

    // Reject zero or negative payment
    const unchanged = payDebt(after25, -500);
    expect(unchanged.debt).toBe(7500);

    // Cap payment at available cash
    const afterOverpay = payDebt(after25, 50000);
    expect(afterOverpay.debt).toBe(5000);
    expect(afterOverpay.cleanCash).toBe(0);
  });

  it('buys and sells commodities while respecting stock, cargo capacity, and heat', () => {
    let state = createInitialState('90d', 2026, 'medium');
    state = { ...state, dirtyCash: 100000 };

    const targetId = Object.keys(state.prices).find(
      (id) => (state.prices[id]?.stock ?? 0) >= 5
    )!;
    const priceBefore = state.prices[targetId].price;
    const stockBefore = state.prices[targetId].stock;

    const afterBuy = buyCommodity(state, targetId, 5);
    expect(afterBuy.inventory[targetId]?.qty).toBe(5);
    expect(afterBuy.prices[targetId].stock).toBe(stockBefore - 5);
    expect(afterBuy.dirtyCash).toBeLessThan(state.dirtyCash);
    expect(getCargoUsed(afterBuy.inventory)).toBeGreaterThan(0);
    expect(getCargoUsed(afterBuy.inventory)).toBeLessThanOrEqual(
      getCargoCapacity(afterBuy)
    );
    expect(afterBuy.heat).toBeGreaterThan(state.heat);

    const afterSell = sellCommodity(afterBuy, targetId, 3);
    expect(afterSell.inventory[targetId]?.qty).toBe(2);
    expect(afterSell.dirtyCash).toBeGreaterThan(afterBuy.dirtyCash);
    expect(priceBefore).toBeGreaterThan(0);
  });

  it('triggers laundering fee and raises audit suspicion above daily front cap', () => {
    let state = createInitialState('90d', 3030, 'medium');
    state = { ...state, dirtyCash: 30000, cleanCash: 0, frontLevel: 0 };

    // Front Lv.0 cap is $10,000, fee 15%
    const safe = launderMoney(state, 10000);
    expect(safe.dirtyCash).toBe(20000);
    expect(safe.cleanCash).toBe(8500);
    expect(safe.suspicion).toBe(0);

    const overCap = launderMoney(safe, 10000);
    expect(overCap.suspicion).toBeGreaterThan(0);
  });

  it('assigns strongest weapons to highest combat ranks first (top-down priority)', () => {
    let state = createInitialState('90d', 7777, 'medium');
    state = {
      ...state,
      dirtyCash: 3_000_000,
      frontLevel: 5,
      gang: {
        ...state.gang,
        armoryLevel: 5,
        ammoDepotLevel: 5,
      },
    };

    state = gangAction(state, 'hire_combat:soldiers');
    state = gangAction(state, 'hire_combat:specops');
    state = gangAction(state, 'buy_weapon:pistol_9mm');
    state = gangAction(state, 'buy_weapon:rpg_7');

    const dep = computeCombatDeployment(state);
    expect(dep.totalFighters).toBe(2);
    expect(dep.armedFighters).toBe(2);

    const specOpsAssignment = dep.assignments.find((a) => a.rankId === 'specops');
    const soldierAssignment = dep.assignments.find((a) => a.rankId === 'soldiers');
    expect(specOpsAssignment?.weaponId).toBe('rpg_7');
    expect(soldierAssignment?.weaponId).toBe('pistol_9mm');
  });

  it('enforces proportional Fall Guy requirements on FBI raids and burns ammo in firefights', () => {
    let state = createInitialState('90d', 8888, 'medium');
    state = {
      ...state,
      dirtyCash: 500_000,
      heat: 85,
      frontLevel: 2,
    };
    // Only 1 cheap street mule — should NOT satisfy an FBI federal raid
    state = gangAction(state, 'hire_runner_rank:mules');
    const fbiRaid = createRaidEncounter(state, 'fbi', 'test', 'test');
    const evalFg = evaluateFallGuy(state, fbiRaid);
    expect(evalFg.eligible).toBe(false);

    // Firefight consumes ammo and degrades weapon condition
    let armed = gangAction(state, 'hire_combat:soldiers');
    armed = gangAction(armed, 'buy_weapon:pistol_9mm');
    const ammoBefore = armed.gang.arsenal!.pistol_9mm.ammo;
    armed = { ...armed, activeRaid: createRaidEncounter(armed, 'police', 'test', 'test') };

    const res = resolveRaidChoice(armed, 'firefight');
    const ammoAfter = res.nextState.gang.arsenal!.pistol_9mm.ammo;
    expect(ammoAfter).toBeLessThan(ammoBefore);
  });

  it('compounds debt on day advance and resolves monthly council elections', () => {
    let state = createInitialState('90d', 9999, 'medium');
    const startDebt = state.debt;
    const next = advanceDays(state, 1);

    expect(next.day).toBe(2);
    expect(next.debt).toBeGreaterThan(startDebt);

    const withAuto = setAutoVoteMode(next, 'self');
    expect(withAuto.council.autoVoteMode).toBe('self');
    expect(pickAutoVoteTarget(['player', 'marco'], 'player', 'self')).toBe('player');

    const electionReady = {
      ...withAuto,
      council: { ...withAuto.council, electionPending: true },
    };
    const voted = castElectionVote(electionReady, 'player');
    expect(voted.council.electionPending).toBe(false);
    expect(voted.council.nextElectionDay).toBe(voted.day + ELECTION_CYCLE_DAYS);
  });
  it('triggers automatic bankruptcy in Legendary when cash hits $0 with no recoverable assets', () => {
    let leg = createInitialState('90d', 5555, 'legendary');
    // Paying all starting cash toward debt leaves $0 and no assets -> instant bankruptcy
    const wiped = payDebt(leg, leg.dirtyCash);
    expect(wiped.dirtyCash).toBe(0);
    expect(wiped.gameOver).toBe(true);
    expect(wiped.victory).toBe(false);

    // Hopeless dust cash ($3 < $5 market floor & below $100 upkeep) also triggers bankruptcy
    const dust = checkBankruptcy({ ...leg, dirtyCash: 3, cleanCash: 0 });
    expect(dust.gameOver).toBe(true);

    // Having recoverable inventory or bank checking prevents bankruptcy
    const withChecking = {
      ...leg,
      dirtyCash: 0,
      cleanCash: 0,
      bank: { ...leg.bank, checking: 500 },
    };
    expect(isBankrupt(withChecking)).toBe(false);

    const withInv = {
      ...leg,
      dirtyCash: 0,
      cleanCash: 0,
      inventory: { weed: { qty: 1, avgCost: 40, purity: 1 } },
    };
    expect(isBankrupt(withInv)).toBe(false);

    // Medium/Hard have Loan Shark bailout so $0 cash does NOT force bankruptcy
    const medZero = { ...createInitialState('90d', 5556, 'medium'), dirtyCash: 0, cleanCash: 0 };
    expect(isBankrupt(medZero)).toBe(false);
  });

  it('allows voluntary surrender even during an active raid', () => {
    let state = createInitialState('90d', 6666, 'legendary');
    state = { ...state, activeRaid: createRaidEncounter(state, 'fbi', 'test', 'test') };

    const surrendered = surrenderGame(state);
    expect(surrendered.gameOver).toBe(true);
    expect(surrendered.victory).toBe(false);
    expect(surrendered.activeRaid).toBeNull();
  });
});

