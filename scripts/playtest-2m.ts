import { CITIES, CITY_MAP } from '../src/data/cities';
import { COMMODITIES, COMMODITY_MAP } from '../src/data/commodities';
import { CARGO_UPGRADES, FRONT_UPGRADES, normalizeGangState } from '../src/data/upgrades';
import {
  advanceDays,
  buyCommodity,
  calculateNetWorth,
  createInitialState,
  gangAction,
  launderMoney,
  payDebt,
  sellCommodity,
  upgradeCargo,
  upgradeFront,
} from '../src/engine/turnProcessor';
import {
  getCargoCapacity,
  getCargoUsed,
  getEffectiveBrokerTax,
  getHeatEffects,
} from '../src/engine/market';
import { isWantedNoFlyActive } from '../src/engine/wanted';
import {
  getEffectiveWeaponBuyCost,
  doesUnderworldArmsDealApply,
} from '../src/engine/worldEvents';
import {
  activateGoDark,
  burnFederalDossier,
  executePreemptiveScapegoat,
  getHeatOpsStatus,
} from '../src/engine/heatOps';
import {
  resolveRaidChoice,
  resolveTrialChoice,
} from '../src/engine/combat';
import { castElectionVote } from '../src/engine/council';
import { normalizeLedgerState } from '../src/engine/ledger';
import { computeEmpireAnalytics } from '../src/engine/ledgerAnalytics';
import { GameState } from '../src/engine/types';

export interface BotRunSummary {
  seed: number;
  reachedTarget: boolean;
  targetNetWorth: number;
  finalNetWorth: number;
  daysElapsed: number;
  endReason: string;
  peakHeat: number;
  crisesCount: number;
  netWorthMilestones: { netWorth: number; day: number; cityId: string }[];
}

function parseArg(name: string, fallback: number): number {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  if (!hit) return fallback;
  const n = Number(hit.slice(prefix.length));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function hasAnyNan(obj: unknown): boolean {
  if (typeof obj === 'number') return !Number.isFinite(obj);
  if (Array.isArray(obj)) return obj.some(hasAnyNan);
  if (obj && typeof obj === 'object') {
    return Object.values(obj).some(hasAnyNan);
  }
  return false;
}

function handleCrisisIfNeeded(state: GameState): GameState {
  let cur = state;
  let guard = 0;

  while (
    !cur.gameOver &&
    (cur.activeRaid || cur.activeTrial || cur.council?.electionPending) &&
    guard < 16
  ) {
    guard += 1;
    if (cur.activeRaid) {
      const r = cur.activeRaid;
      const liquid = cur.dirtyCash + cur.cleanCash + (cur.bank?.checking || 0);
      if (r.bribeCost > 0 && liquid >= r.bribeCost && r.bribeChance >= 45) {
        const res = resolveRaidChoice(cur, 'bribe', 'player', false);
        cur = res.nextState;
      } else if (r.firefightChance >= 52) {
        const res = resolveRaidChoice(cur, 'firefight', 'player', false);
        cur = res.nextState;
      } else if (r.escapeChance >= 35) {
        const res = resolveRaidChoice(cur, 'escape', 'player', false);
        cur = res.nextState;
      } else {
        const res = resolveRaidChoice(cur, 'firefight', 'player', false);
        cur = res.nextState;
      }
    } else if (cur.activeTrial) {
      const t = cur.activeTrial;
      const liquid = cur.dirtyCash + cur.cleanCash + (cur.bank?.checking || 0);
      if (t.agency === 'police') {
        if (t.acquittalChance >= 50) {
          cur = resolveTrialChoice(cur, 'acquittal', undefined, 'player', false).nextState;
        } else if (t.bailCost > 0 && liquid >= t.bailCost) {
          cur = resolveTrialChoice(cur, 'bail', undefined, 'player', false).nextState;
        } else {
          cur = resolveTrialChoice(cur, 'detention', undefined, 'player', false).nextState;
        }
      } else {
        if (t.defenseWinChance >= 55 && liquid >= t.defenseLegalFee) {
          cur = resolveTrialChoice(cur, 'defense', undefined, 'player', false).nextState;
        } else if (liquid >= t.pleaFine) {
          cur = resolveTrialChoice(cur, 'plea', undefined, 'player', false).nextState;
        } else {
          cur = resolveTrialChoice(cur, 'defense', undefined, 'player', false).nextState;
        }
      }
    } else if (cur.council?.electionPending) {
      cur = castElectionVote(cur, 'player');
    }
  }

  return cur;
}

function manageHeatAndRisk(state: GameState): GameState {
  let cur = state;
  const ops = getHeatOpsStatus(cur, 'player');
  const nw = calculateNetWorth(cur, 'player');
  const cleanLiquid = cur.cleanCash + (cur.bank?.checking || 0);

  if (cur.heat >= 75) {
    if (ops.dossierEligible && cleanLiquid >= ops.dossierCost * 1.35) {
      cur = burnFederalDossier(cur, 'player');
    } else if (cur.heat >= 84 && ops.scapegoatEligible && nw >= 150_000) {
      cur = executePreemptiveScapegoat(cur, 'player');
    } else if (ops.goDarkEligible && cur.heat >= 68) {
      cur = activateGoDark(cur, 'player');
    }
  }

  // Launder dirty cash safely when suspicion is low
  if (cur.suspicion < 45 && cur.dirtyCash > 2500 && cur.frontLevel >= 0) {
    const step = Math.min(cur.dirtyCash, 15_000);
    cur = launderMoney(cur, step);
  }

  return cur;
}

function investInEmpire(state: GameState): GameState {
  let cur = state;
  const nw = calculateNetWorth(cur, 'player');
  const liquid = cur.dirtyCash + cur.cleanCash + (cur.bank?.checking || 0);

  // Pay down expensive debt when cash is comfortable and Heat is safe
  if (cur.debt > 0 && cur.heat < 55 && liquid > 25_000) {
    const payAmt = Math.min(cur.debt, Math.floor((liquid - 15_000) * 0.5));
    if (payAmt >= 500) {
      cur = payDebt(cur, payAmt);
    }
  }

  // Upgrade Front & Cargo at sensible cash cushions
  const nextFront = FRONT_UPGRADES[cur.frontLevel + 1];
  if (nextFront && nw >= nextFront.cost * 2.5 && cur.dirtyCash + cur.cleanCash >= nextFront.cost + 12_000) {
    cur = upgradeFront(cur);
  }

  const nextCargo = CARGO_UPGRADES[cur.cargoLevel + 1];
  if (nextCargo && nw >= nextCargo.cost * 2.5 && cur.dirtyCash + cur.cleanCash >= nextCargo.cost + 12_000) {
    cur = upgradeCargo(cur);
  }

  // Defensive & utility specialists when wealth supports them
  const gang = normalizeGangState(cur.gang);
  if (!gang.hasSafeHouse && nw >= 95_000 && cur.dirtyCash + cur.cleanCash >= 55_000) {
    cur = gangAction(cur, 'buy_safehouse', 'player');
  }
  if (!gang.hasLawyer && nw >= 140_000 && cur.dirtyCash + cur.cleanCash >= 65_000) {
    cur = gangAction(cur, 'hire_lawyer', 'player');
  }
  if (!gang.hasFakePassport && nw >= 180_000 && cur.dirtyCash + cur.cleanCash >= 40_000) {
    cur = gangAction(cur, 'buy_passport', 'player');
  }

  // Buy a couple of portable weapons if totally unarmed and wealthy enough
  const rifleCost = getEffectiveWeaponBuyCost('rifle_ak', cur.cityId, cur.cargoLevel);
  if (gang.enforcers === 0 && nw >= 120_000 && cur.dirtyCash + cur.cleanCash >= 25_000) {
    cur = gangAction(cur, 'hire_combat:soldiers', 'player');
  }
  if (
    gang.enforcers > 0 &&
    (gang.arsenal?.rifle_ak?.qty ?? 0) < 2 &&
    doesUnderworldArmsDealApply('rifle_ak', cur.cityId, cur.cargoLevel) &&
    cur.dirtyCash + cur.cleanCash >= rifleCost + 25_000
  ) {
    cur = gangAction(cur, 'buy_weapon:rifle_ak', 'player');
  }

  return cur;
}

function sellBestInventoryInCurrentCity(state: GameState): GameState {
  let cur = state;
  const brokerTax = getEffectiveBrokerTax(cur);

  for (const [cid, inv] of Object.entries(cur.inventory || {})) {
    if (!inv || inv.qty <= 0) continue;
    const entry = cur.prices?.[cid];
    const item = COMMODITY_MAP[cid];
    if (!entry || !item) continue;

    const effSell = Math.max(
      1,
      Math.round(entry.price * (inv.purity ?? 1) * (1 - brokerTax))
    );
    const demandLeft = entry.demand ?? 0;
    const sellQty = Math.min(inv.qty, demandLeft);

    // Sell when profitable (or when Heat is getting dangerously high and we need to cool down)
    if (sellQty > 0 && (effSell >= inv.avgCost * 1.15 || (cur.heat >= 72 && effSell >= inv.avgCost * 0.95))) {
      cur = sellCommodity(cur, cid, sellQty, 'player');
    }
  }

  return cur;
}

function buyArbitrageCargoInCurrentCity(state: GameState): GameState {
  let cur = state;
  if (cur.heat >= 68) return cur; // Hold off buying when Heat is already elevated

  const cap = getCargoCapacity(cur);
  const used = getCargoUsed(cur.inventory);
  const freeWeight = Math.max(0, cap - used);
  if (freeWeight <= 0.25) return cur;

  const cash = cur.dirtyCash + cur.cleanCash;
  if (cash < 100) return cur;
  const budget = Math.floor(cash * 0.78);
  const brokerTax = getEffectiveBrokerTax(cur);

  // Rank commodities by low price relative to global basePrice
  const candidates = COMMODITIES
    .map((c) => {
      const entry = cur.prices?.[c.id];
      const stock = entry?.stock ?? 0;
      if (!entry || stock <= 0 || c.weight <= 0) return null;
      const effUnit = Math.max(1, Math.round(entry.price * (1 + brokerTax)));
      const discountRatio = effUnit / Math.max(1, c.basePrice);
      return { commodity: c, effUnit, stock, discountRatio };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => a.discountRatio - b.discountRatio);

  for (const cand of candidates) {
    if (cand.discountRatio > 0.92) continue;
    const remCap = Math.max(0, getCargoCapacity(cur) - getCargoUsed(cur.inventory));
    const remCash = cur.dirtyCash + cur.cleanCash;
    const maxByWeight = Math.floor((remCap + 0.0001) / cand.commodity.weight);
    const maxByCash = Math.floor(Math.min(remCash, budget) / cand.effUnit);
    const qty = Math.min(cand.stock, maxByWeight, maxByCash);
    if (qty > 0) {
      cur = buyCommodity(cur, cand.commodity.id, qty);
    }
  }

  return cur;
}

function chooseNextCity(state: GameState): string | undefined {
  if (getHeatOpsStatus(state, 'player').layingLowDaysLeft > 0) {
    return undefined;
  }

  const nw = calculateNetWorth(state, 'player');
  const cash = state.dirtyCash + state.cleanCash;
  const heatFx = getHeatEffects(state.heat);
  const hasCargo = getCargoUsed(state.inventory) > 0;

  // If Heat is very high (>= 80) and no fake passport, avoid international no-fly block
  const noFlyBlocked =
    (heatFx.internationalBlocked || isWantedNoFlyActive(state)) &&
    !normalizeGangState(state.gang).hasFakePassport;

  const reachable = CITIES.filter((c) => {
    if (c.id === state.cityId) return false;
    if (c.unlockMinNetWorth > nw) return false;
    if (noFlyBlocked && c.isInternational) return false;
    if (c.travelCost > cash * 0.4) return false;
    return true;
  });

  if (reachable.length === 0) return undefined;

  // Score candidate cities: if holding cargo, favor high price multiplier; otherwise favor cheap buy multiplier
  let bestId: string | undefined;
  let bestScore = -Infinity;

  for (const c of reachable) {
    let score = 0;
    if (hasCargo) {
      score += c.basePriceMult * 100;
      for (const [cid, inv] of Object.entries(state.inventory || {})) {
        if (!inv || inv.qty <= 0) continue;
        const spec = c.specialties?.[cid] ?? c.basePriceMult;
        score += spec * 45;
      }
    } else {
      score += (1.5 - c.basePriceMult) * 90;
    }
    score -= c.customsBaseRisk * 40;
    score -= c.travelCost / 200;

    if (score > bestScore) {
      bestScore = score;
      bestId = c.id;
    }
  }

  return bestScore > 15 ? bestId : undefined;
}

export function runBotToTarget(
  seed: number,
  targetNetWorth: number = 2_000_000,
  maxDays: number = 400
): BotRunSummary {
  let state: GameState = createInitialState('endless', seed, 'legendary');
  const milestones: { netWorth: number; day: number; cityId: string }[] = [];
  const milestoneThresholds = [100_000, 250_000, 500_000, 1_000_000, 2_000_000];
  let nextMilestoneIdx = 0;
  let peakHeat = state.heat;

  let stalledTicks = 0;

  while (!state.gameOver && state.day <= maxDays) {
    const dayBeforeTurn = state.day;
    state = handleCrisisIfNeeded(state);
    if (state.gameOver) break;

    state = sellBestInventoryInCurrentCity(state);
    state = manageHeatAndRisk(state);
    state = investInEmpire(state);
    state = buyArbitrageCargoInCurrentCity(state);

    const targetCityId = chooseNextCity(state);
    const travelDays = targetCityId ? Math.max(1, CITY_MAP[targetCityId]?.travelDays ?? 1) : 1;

    state = advanceDays(state, travelDays, targetCityId, false, 'player', true, false);
    state = handleCrisisIfNeeded(state);

    if (!state.gameOver && state.day === dayBeforeTurn) {
      stalledTicks += 1;
      if (stalledTicks >= 5) {
        throw new Error(`Softlock detected: day stalled at D${state.day} on seed=${seed}`);
      }
    } else {
      stalledTicks = 0;
    }

    if (hasAnyNan(state)) {
      throw new Error(`NaN detected in GameState on seed=${seed}, day=${state.day}`);
    }

    if (state.heat > peakHeat) peakHeat = state.heat;

    const nw = calculateNetWorth(state, 'player');
    while (
      nextMilestoneIdx < milestoneThresholds.length &&
      nw >= milestoneThresholds[nextMilestoneIdx]
    ) {
      milestones.push({
        netWorth: milestoneThresholds[nextMilestoneIdx],
        day: state.day,
        cityId: state.cityId,
      });
      nextMilestoneIdx += 1;
    }

    if (nw >= targetNetWorth) {
      return {
        seed,
        reachedTarget: true,
        targetNetWorth,
        finalNetWorth: nw,
        daysElapsed: state.day,
        endReason: `Reached $${targetNetWorth.toLocaleString()} Net Worth on Day ${state.day}`,
        peakHeat,
        crisesCount: computeEmpireAnalytics(state).totalCrises,
        netWorthMilestones: milestones,
      };
    }
  }

  const finalNw = calculateNetWorth(state, 'player');
  const led = normalizeLedgerState(state.ledger);
  return {
    seed,
    reachedTarget: finalNw >= targetNetWorth,
    targetNetWorth,
    finalNetWorth: finalNw,
    daysElapsed: state.day,
    endReason: state.gameOver
      ? state.endReasonEn || 'Game Over'
      : `Stopped at maxDays=${maxDays} (entries=${led.entries.length})`,
    peakHeat,
    crisesCount: computeEmpireAnalytics(state).totalCrises,
    netWorthMilestones: milestones,
  };
}

function main() {
  const target = parseArg('target', 2_000_000);
  const maxDays = parseArg('max-days', 400);
  const runs = parseArg('runs', 5);
  const baseSeed = parseArg('seed', 777001);

  console.log(
    `Starting Legendary Endless Playtest Bot -> Target: $${target.toLocaleString()} | Runs: ${runs} | Max Days/Run: ${maxDays}`
  );

  for (let i = 0; i < runs; i++) {
    const seed = baseSeed + i;
    const summary = runBotToTarget(seed, target, maxDays);
    console.log(
      `[Seed ${summary.seed}] reached=${summary.reachedTarget} | finalNW=$${summary.finalNetWorth.toLocaleString()} | day=${summary.daysElapsed} | peakHeat=${summary.peakHeat}% | crises=${summary.crisesCount} | reason="${summary.endReason}"`
    );
    if (summary.netWorthMilestones.length > 0) {
      console.log(
        `   Milestones: ${summary.netWorthMilestones
          .map((m) => `$${(m.netWorth / 1000).toFixed(0)}k@D${m.day}(${m.cityId})`)
          .join(' -> ')}`
      );
    }
  }
}

main();
