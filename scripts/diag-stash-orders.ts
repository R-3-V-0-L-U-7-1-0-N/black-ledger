import {
  depositCargoToStash,
  estimateStashUnitPrice,
  openOrUpgradeStashHouse,
  setStashHeatBreaker,
  setStashItemRules,
  toggleStashDrip,
} from '../src/engine/economy';
import { advanceDays, createInitialState } from '../src/engine/turnProcessor';

function runDiag() {
  const cityId = 'london';
  const commId = 'ketamine';

  let state = createInitialState('90d', 20261209, 'medium');
  state = {
    ...state,
    cityId,
    dirtyCash: 300_000,
    inventory: {
      [commId]: { qty: 50, avgCost: 650, purity: 1.0 },
    },
  };

  state = openOrUpgradeStashHouse(state);
  state = depositCargoToStash(state, commId, 50);
  state = toggleStashDrip(state, commId);
  state = setStashItemRules(state, commId, {
    dripMinPrice: 550,
    autoPeakDumpPrice: 1_400,
    reserveQty: 5,
  });
  state = setStashHeatBreaker(state, 85);

  console.log('=== Stash 2.0 Diagnostic Trace (London — Ketamine) ===');
  for (let dayOffset = 0; dayOffset < 6; dayOffset++) {
    const stItem = state.stashHouses?.[cityId]?.items?.[commId];
    const marketEntry = state.prices?.[commId];
    const marketPrice = marketEntry?.price ?? 0;
    const marketStatus = marketEntry?.status ?? 'unknown';
    const thirst = state.thirst?.[cityId]?.[commId] ?? 0;
    const sat = state.saturation?.[cityId]?.[commId] ?? 0;
    const liveNet = estimateStashUnitPrice(
      state,
      cityId,
      commId,
      stItem?.purity ?? 1,
      'player'
    );

    console.log(
      `Day ${state.day} | Qty: ${stItem?.qty ?? 0} | Purity: ${stItem?.purity ?? 0} | Thirst: ${thirst.toFixed(1)} | Sat: ${sat.toFixed(3)} | Status: ${marketStatus} | Market: $${marketPrice} | LiveNet: $${liveNet} | Cash: $${state.dirtyCash}`
    );

    state = advanceDays(state, 1);
  }
}

runDiag();
