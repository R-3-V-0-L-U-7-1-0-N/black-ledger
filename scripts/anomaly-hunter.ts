/**
 * Black Ledger — Automated Playtest Anomaly, Bug & Exploit Hunter (v5 — Black Ledger 2.0)
 *
 * Runs deterministic 6-profile simulation bots across all 4 difficulties covering:
 *   - Core Trading, Banking, Stash Houses & Wholesale Board
 *   - Safe House + +7d + Cheap Bribe Exploit Telemetry
 *   - Aggressive FBI/Loan/Combat Stress
 *   - 3-Pillar Shadow Ops (Wanted, Law Perks, Kompromat Blackmail, Direct Threats, Mafia Diplomacy & Cartel Bulk Convoys)
 *   - Industrial Production Assets Stress (Build, Upgrade, Methods, Contracts, Switch, Mothball, Garrison, Collect, Liquidate)
 *
 * Usage:
 *   npx tsx scripts/anomaly-hunter.ts --runs=2 --days=180 --strict
 *   npx tsx scripts/anomaly-hunter.ts --profile=three_pillar_shadow --days=365 --runs=3
 *   npx tsx scripts/anomaly-hunter.ts --profile=industrial_assets_stress --difficulty=legendary --runs=3
 */

import { CITIES, CITY_MAP } from '../src/data/cities';
import { COMMODITIES, COMMODITY_MAP } from '../src/data/commodities';
import { DIFFICULTY_CONFIGS } from '../src/data/difficulty';
import { ASSET_BLUEPRINTS, getMaxAssets } from '../src/data/assets';
import {
  ARMORY_UPGRADES,
  AMMO_DEPOT_UPGRADES,
  CARGO_UPGRADES,
  FRONT_UPGRADES,
  WEAPON_CATALOG,
  getTotalArsenalAmmo,
  getTotalArsenalWeapons,
  getTotalCombatUnits,
  getTotalRunnerUnits,
  normalizeGangState,
} from '../src/data/upgrades';
import {
  advanceDays,
  buyCommodity,
  calculateNetWorth,
  createInitialState,
  doStreetHustle,
  downgradeCargo,
  downgradeFront,
  dumpCargo,
  gangAction,
  launderMoney,
  payDebt,
  sellCommodity,
  takeEmergencyLoan,
  upgradeCargo,
  upgradeFront,
} from '../src/engine/turnProcessor';
import {
  calculateCustomsRisk,
  doesCustomsBribeApply,
  getCargoCapacity,
  getCargoUsed,
  getCustomsBribeCost,
  getEffectiveBrokerTax,
  getHeatEffects,
} from '../src/engine/market';
import {
  LAW_AGENCIES,
  UNIDENTIFIED_WP_CAP,
  WANTED_MAX_POINTS,
  buyLawPerk,
  executeBlackmailOfficial,
  executeDirectThreat,
  gatherAgencyIntel,
  getDirectThreatPreview,
  getGatherIntelCost,
  isWantedNoFlyActive,
  normalizeWantedState,
} from '../src/engine/wanted';
import {
  UNDERWORLD_REP_MAX,
  UNDERWORLD_REP_MIN,
  executeFamilyExtort,
  executeFamilyGift,
  getFamilyGiftCost,
  getPlayerUnderworldAlignment,
  getUnderworldTributeCost,
  normalizeUnderworldRepState,
  washUnderworldReputation,
} from '../src/engine/underworld';
import {
  BULK_MARKET_CONFIG,
  estimateConvoyEscortFp,
  executeBulkTender,
  getBulkTenderPreview,
  manualRefreshBulkTenders,
  normalizeBulkMarketState,
} from '../src/engine/bulkMarket';
import {
  activateGoDark,
  burnFederalDossier,
  executePreemptiveScapegoat,
  getHeatOpsStatus,
  getPlayerHeatFloor,
} from '../src/engine/heatOps';
import { getActiveFirepower, resolveRaidChoice, resolveTrialChoice } from '../src/engine/combat';
import {
  normalizeSyndicateWorldState,
  sponsorRisingCrew,
  voteOnMembershipPetition,
} from '../src/engine/syndicates';
import { setCityCartelPolicy } from '../src/engine/monopoly';
import {
  canRaidFacilityLocally,
  demandSyndicateCapitulation,
  isAtWar,
  negotiateWarTruce,
  normalizeWarfareState,
  raidRivalFacility,
  respondToUltimatum,
} from '../src/engine/warfare';
import {
  castElectionVote,
  issueExpandedCouncilDecree,
  issueGodfatherDecree,
  lobbyRival,
} from '../src/engine/council';
import { COUNCIL_V2_CONFIG, getActiveCouncilDecrees } from '../src/engine/councilDecrees';
import {
  assignAssetGarrison,
  buildAsset,
  collectAssetOutput,
  getAssetBuildCapEx,
  getAssetMaxStorage,
  getAssetUpgradeCost,
  getAvailableEnforcers,
  getTotalGarrisonedEnforcers,
  liquidateAsset,
  setAssetContract,
  setAssetMethod,
  switchAssetCommodity,
  toggleMothballAsset,
  upgradeAsset,
} from '../src/engine/assets';
import {
  buyBond,
  depositChecking,
  depositOffshore,
  openCD,
  unlockOffshore,
  withdrawChecking,
} from '../src/engine/bank';
import {
  buyPrecursors,
  depositCargoToStash,
  getPrecursorCityPrice,
  getStashOpenOrUpgradeCost,
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
  sabotageRivalSupply,
  sellPrecursors,
  setCartelPolicy,
  toggleStashDrip,
} from '../src/engine/economy';
import { getLoanSharkStatus } from '../src/engine/loanShark';
import { normalizeLedgerState } from '../src/engine/ledger';
import { computeEmpireAnalytics, getTotalLiquidAndBank } from '../src/engine/ledgerAnalytics';
import {
  buildSaveEnvelope,
  parseAndValidateSaveFile,
  serializeSaveFile,
} from '../src/utils/saveManager';
import { DifficultyLevel, GameState } from '../src/engine/types';

type BotProfile =
  | 'balanced_empire'
  | 'safehouse_exploit'
  | 'aggressive_fbi_stress'
  | 'bank_stash_tycoon'
  | 'three_pillar_shadow'
  | 'industrial_assets_stress'
  | 'cartel_war_domination';

type AnomalySeverity = 'P0_BUG' | 'P1_BUG' | 'P2_DRIFT' | 'EXPLOIT_METRIC';

interface AnomalyRecord {
  code: string;
  severity: AnomalySeverity;
  profile: BotProfile;
  difficulty: DifficultyLevel;
  seed: number;
  day: number;
  detail: string;
}

interface ExploitTelemetry {
  bribeTrips: number;
  trivialBribeTrips: number;
  bribePctSum: number;
  lowestBribePct: number;
  peakCargoProfitSmuggled: number;
  goDarkTotalUses: number;
  goDarkAt90Plus: number;
  goDarkFbiDodges: number;
  goDarkFbiHits: number;
  goDarkPoliceHits: number;
  customsIntercepts: number;
  customsSafeTrips: number;
  nightlyFbiRaids: number;
  nightlyPoliceRaids: number;
  kompromatGathered: number;
  blackmailsExecuted: number;
  directThreatsExecuted: number;
  mafiaDiplomacyOps: number;
  bulkTendersCompleted: number;
  assetsBuilt: number;
  assetsCollected: number;
  assetsLiquidated: number;
  warRaidsExecuted: number;
  petitionsVoted: number;
  crewsSponsored: number;
  councilV2Decrees: number;
  cityPoliciesSet: number;
}

interface RunContext {
  sourceCampDays: number;
}

interface RunReport {
  profile: BotProfile;
  difficulty: DifficultyLevel;
  seed: number;
  daysPlayed: number;
  finalNetWorth: number;
  peakNetWorth: number;
  peakHeat: number;
  finalRank: number;
  gameOver: boolean;
  endReason: string;
  crisesCount: number;
  anomaliesCount: number;
  telemetry: ExploitTelemetry;
}

const ALL_PROFILES: BotProfile[] = [
  'balanced_empire',
  'safehouse_exploit',
  'aggressive_fbi_stress',
  'bank_stash_tycoon',
  'three_pillar_shadow',
  'industrial_assets_stress',
  'cartel_war_domination',
];

const ALL_DIFFICULTIES: DifficultyLevel[] = ['easy', 'medium', 'hard', 'legendary'];

function parseNumArg(name: string, fallback: number): number {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  if (!hit) return fallback;
  const n = Number(hit.slice(prefix.length));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function parseStrArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : undefined;
}

function findNonFinitePath(obj: unknown, path = 'state'): string | null {
  if (typeof obj === 'number') {
    return Number.isFinite(obj) ? null : `${path}=${String(obj)}`;
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const hit = findNonFinitePath(obj[i], `${path}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      const hit = findNonFinitePath(v, `${path}.${k}`);
      if (hit) return hit;
    }
  }
  return null;
}

class AnomalyCollector {
  private records: AnomalyRecord[] = [];
  private codeCounts = new Map<string, number>();

  add(rec: AnomalyRecord) {
    const prev = this.codeCounts.get(rec.code) ?? 0;
    this.codeCounts.set(rec.code, prev + 1);
    const samplesForCode = this.records.filter((r) => r.code === rec.code).length;
    if (samplesForCode < 6) {
      this.records.push(rec);
    }
  }

  get totalHits(): number {
    let sum = 0;
    for (const v of this.codeCounts.values()) sum += v;
    return sum;
  }

  getCodeCounts(): Map<string, number> {
    return this.codeCounts;
  }

  getSamples(): AnomalyRecord[] {
    return this.records;
  }
}

function getSpendableWithChecking(state: GameState): number {
  return state.dirtyCash + state.cleanCash + (state.bank?.checking || 0);
}

function getPocketCash(state: GameState): number {
  return state.dirtyCash + state.cleanCash;
}

function checkStateInvariants(
  state: GameState,
  prevDay: number,
  prevPrng: number,
  profile: BotProfile,
  difficulty: DifficultyLevel,
  seed: number,
  collector: AnomalyCollector
): number {
  let localHits = 0;
  const emit = (code: string, severity: AnomalySeverity, detail: string) => {
    localHits += 1;
    collector.add({
      code,
      severity,
      profile,
      difficulty,
      seed,
      day: state.day,
      detail,
    });
  };

  // 1. NaN / Infinity anywhere in GameState
  const nanPath = findNonFinitePath(state);
  if (nanPath) {
    emit('NAN_OR_INF', 'P0_BUG', `Non-finite value at ${nanPath}`);
  }

  // 2. Negative balances or counts
  if (state.dirtyCash < 0) emit('NEGATIVE_BALANCE', 'P0_BUG', `dirtyCash=${state.dirtyCash}`);
  if (state.cleanCash < 0) emit('NEGATIVE_BALANCE', 'P0_BUG', `cleanCash=${state.cleanCash}`);
  if (state.bank.checking < 0) emit('NEGATIVE_BALANCE', 'P0_BUG', `checking=${state.bank.checking}`);
  if (state.bank.offshore < 0) emit('NEGATIVE_BALANCE', 'P0_BUG', `offshore=${state.bank.offshore}`);
  if (state.debt < 0) emit('NEGATIVE_BALANCE', 'P0_BUG', `debt=${state.debt}`);
  if ((state.precursors ?? 0) < 0) emit('NEGATIVE_BALANCE', 'P0_BUG', `precursors=${state.precursors}`);

  for (const [cid, inv] of Object.entries(state.inventory || {})) {
    if (inv.qty < 0 || inv.avgCost < 0) {
      emit('NEGATIVE_BALANCE', 'P0_BUG', `inventory.${cid} qty=${inv.qty} avgCost=${inv.avgCost}`);
    }
  }

  // 3. Out-of-range meters
  if (state.heat < -0.05 || state.heat > 100.05) {
    emit('OUT_OF_RANGE_METERS', 'P0_BUG', `heat=${state.heat}`);
  }
  if (state.suspicion < -0.05 || state.suspicion > 100.05) {
    emit('OUT_OF_RANGE_METERS', 'P0_BUG', `suspicion=${state.suspicion}`);
  }
  if (state.gang.loyalty < 0 || state.gang.loyalty > 100) {
    emit('OUT_OF_RANGE_METERS', 'P1_BUG', `loyalty=${state.gang.loyalty}`);
  }

  // 4. Gang hierarchy desync
  const g = state.gang;
  if (g.combatUnits) {
    const sumC = getTotalCombatUnits(g.combatUnits);
    if (sumC !== g.enforcers) {
      emit('GANG_DESYNC', 'P1_BUG', `enforcers=${g.enforcers} != sum(combatUnits)=${sumC}`);
    }
  }
  if (g.runnerUnits) {
    const sumR = getTotalRunnerUnits(g.runnerUnits);
    if (sumR !== g.runners) {
      emit('GANG_DESYNC', 'P1_BUG', `runners=${g.runners} != sum(runnerUnits)=${sumR}`);
    }
  }
  if (g.arsenal) {
    for (const w of WEAPON_CATALOG) {
      const st = g.arsenal[w.id];
      if (!st) continue;
      if (st.qty < 0 || st.ammo < 0) {
        emit('NEGATIVE_BALANCE', 'P0_BUG', `arsenal.${w.id} qty=${st.qty} ammo=${st.ammo}`);
      }
      if (st.condition < 0 || st.condition > 100) {
        emit('OUT_OF_RANGE_METERS', 'P1_BUG', `arsenal.${w.id}.condition=${st.condition}`);
      }
    }
  }

  // 5. Garrison overflow
  const garrisoned = getTotalGarrisonedEnforcers(state.assets);
  if (garrisoned > g.enforcers) {
    emit('GARRISON_OVERFLOW', 'P1_BUG', `garrisoned=${garrisoned} > enforcers=${g.enforcers}`);
  }

  // 6. Cargo capacity overflow check
  const cap = getCargoCapacity(state);
  const used = getCargoUsed(state.inventory);
  if (used > cap + 0.15) {
    emit('CARGO_OVERFLOW', 'P1_BUG', `cargoUsed=${used} > cargoCapacity=${cap}`);
  }

  // 7. Active Raid / Trial odds bounds
  if (state.activeRaid) {
    const r = state.activeRaid;
    for (const [k, v] of [
      ['bribeChance', r.bribeChance],
      ['escapeChance', r.escapeChance],
      ['firefightChance', r.firefightChance],
    ] as const) {
      if (!Number.isFinite(v) || v < 0 || v > 100) {
        emit('ODDS_OUT_OF_BOUNDS', 'P0_BUG', `activeRaid.${k}=${v}`);
      }
    }
  }
  if (state.activeTrial) {
    const t = state.activeTrial;
    for (const [k, v] of [
      ['acquittalChance', t.acquittalChance],
      ['defenseWinChance', t.defenseWinChance],
    ] as const) {
      if (!Number.isFinite(v) || v < 0 || v > 100) {
        emit('ODDS_OUT_OF_BOUNDS', 'P0_BUG', `activeTrial.${k}=${v}`);
      }
    }
  }

  // 8. Market price & stock sanity
  for (const c of COMMODITIES) {
    const entry = state.prices?.[c.id];
    if (!entry) {
      emit('PRICE_ANOMALY', 'P1_BUG', `Missing price entry for ${c.id} in ${state.cityId}`);
      continue;
    }
    if (entry.price <= 0 || entry.stock < 0 || entry.demand < 0) {
      emit(
        'PRICE_ANOMALY',
        'P0_BUG',
        `${state.cityId}.${c.id} price=${entry.price} stock=${entry.stock} demand=${entry.demand}`
      );
    }
    if (entry.price > c.basePrice * 25) {
      emit(
        'PRICE_ANOMALY',
        'P2_DRIFT',
        `Extreme price spike ${state.cityId}.${c.id}=$${entry.price} (base=$${c.basePrice})`
      );
    }
  }

  // 9. PRNG stuck check across days
  if (state.day > prevDay && state.prngState === prevPrng) {
    emit('PRNG_STUCK', 'P1_BUG', `prngState did not advance from D${prevDay} to D${state.day}`);
  }

  // 10. Heat floor violation check
  if (state.day > prevDay && !state.gameOver) {
    const floor = getPlayerHeatFloor(state, 'player');
    if (floor > 0 && state.heat + 0.15 < floor) {
      emit(
        'HEAT_FLOOR_VIOLATION',
        'P1_BUG',
        `heat=${state.heat}% fell below active Heat floor ${floor}% (NW=$${calculateNetWorth(state, 'player').toLocaleString()})`
      );
    }
  }

  // 11. Daily Ledger Snapshot mathematical reconciliation
  const led = normalizeLedgerState(state.ledger);
  const latestSnap = led.dailySnapshots?.[0];
  if (latestSnap && latestSnap.day === state.day) {
    if (Math.abs((latestSnap.cashEnd - latestSnap.cashStart) - latestSnap.cashDelta) > 2) {
      emit(
        'LEDGER_SNAPSHOT_MISMATCH',
        'P1_BUG',
        `D${latestSnap.day} cashEnd(${latestSnap.cashEnd})-cashStart(${latestSnap.cashStart}) != cashDelta(${latestSnap.cashDelta})`
      );
    }
    const factorSum = latestSnap.cashFactors
      .filter((f) => f.code !== 'unpaid_shortfall')
      .reduce((acc, f) => acc + f.val, 0);
    if (Math.abs(factorSum - latestSnap.cashDelta) > 10) {
      emit(
        'LEDGER_SNAPSHOT_MISMATCH',
        'P2_DRIFT',
        `D${latestSnap.day} sum(cashFactors)=${factorSum} vs cashDelta=${latestSnap.cashDelta} (diff=${latestSnap.cashDelta - factorSum})`
      );
    }
    for (const ent of led.entries.slice(0, 5)) {
      for (const f of ent.factors || []) {
        if (
          (f.code === 'escape_odds' || f.code === 'firefight_odds' || f.code === 'bribe_odds') &&
          f.unit === '%' &&
          (f.val < 0 || f.val > 100)
        ) {
          emit('ODDS_OUT_OF_BOUNDS', 'P0_BUG', `Ledger factor ${f.code}=${f.val}% on ${ent.kind}`);
        }
      }
    }
  }

  // 12. Wholesale ghost listings check
  for (const w of state.wholesaleListings || []) {
    if (w.qty <= 0 || w.unitPrice <= 0) {
      emit('WHOLESALE_GHOST_LISTING', 'P1_BUG', `Listing ${w.id} qty=${w.qty} price=${w.unitPrice}`);
    }
    if (w.expiresDay < state.day - 2) {
      emit(
        'WHOLESALE_GHOST_LISTING',
        'P2_DRIFT',
        `Expired listing ${w.id} (exp D${w.expiresDay}) still present at D${state.day}`
      );
    }
  }

  // 13. Reputation rank bounds
  if (state.reputation) {
    if (
      state.reputation.rank < 1 ||
      state.reputation.rank > 10 ||
      state.reputation.peakRank < state.reputation.rank ||
      state.reputation.rp < 0
    ) {
      emit(
        'REPUTATION_RANK_DESYNC',
        'P1_BUG',
        `rank=${state.reputation.rank} peak=${state.reputation.peakRank} rp=${state.reputation.rp}`
      );
    }
  }

  // 14. Production Asset invariants (bounds, storage cap, purity, tier)
  for (const a of state.assets || []) {
    const maxSt = getAssetMaxStorage(a);
    if (
      a.storedQty < 0 ||
      a.storedQty > maxSt ||
      a.garrison < 0 ||
      a.assetHeat < -0.1 ||
      a.assetHeat > 100.1 ||
      a.tier < 1 ||
      a.tier > 4 ||
      a.storedPurity < 0.5 ||
      a.storedPurity > 2.0 ||
      a.cycleProgress < 0
    ) {
      emit(
        'ASSET_INVARIANT_BREACH',
        'P1_BUG',
        `asset.${a.typeId} stored=${a.storedQty}/${maxSt} tier=${a.tier} purity=${a.storedPurity} garrison=${a.garrison} heat=${a.assetHeat}`
      );
    }
  }

  // 15. 3-Pillar Wanted invariants (points bounds, Ghost 1★ cap, Kompromat & Mole bounds)
  const w = normalizeWantedState(state.wanted);
  if (w.points < 0 || w.points > WANTED_MAX_POINTS) {
    emit('WANTED_INVARIANT', 'P0_BUG', `wanted.points=${w.points} out of [0..${WANTED_MAX_POINTS}]`);
  }
  if (!w.identified && w.points > UNIDENTIFIED_WP_CAP) {
    emit(
      'WANTED_INVARIANT',
      'P1_BUG',
      `Unidentified Ghost exceeded cap: points=${w.points} > ${UNIDENTIFIED_WP_CAP}`
    );
  }
  if (w.leverageFiles.length > 12) {
    emit('WANTED_INVARIANT', 'P1_BUG', `leverageFiles overflow: ${w.leverageFiles.length}`);
  }
  for (const c of w.compromisedOfficials) {
    if (c.strength < 0.05 || c.strength > 0.55) {
      emit('WANTED_INVARIANT', 'P1_BUG', `compromisedOfficial.${c.agency} strength=${c.strength}`);
    }
  }

  // 16. 3-Pillar Underworld Reputation invariants (bounds & unique history IDs)
  const uw = normalizeUnderworldRepState(state.underworldRep);
  if (uw.score < UNDERWORLD_REP_MIN || uw.score > UNDERWORLD_REP_MAX) {
    emit('UNDERWORLD_INVARIANT', 'P0_BUG', `underworldRep.score=${uw.score}`);
  }
  const uwIds = uw.history.map((h) => h.id);
  if (new Set(uwIds).size !== uwIds.length) {
    emit('UNDERWORLD_INVARIANT', 'P1_BUG', `Duplicate underworldRep history IDs detected`);
  }

  // 17. Cartel Bulk Market invariants (valid tenders, quota, ZERO same-city buy/sell arbitrage pair)
  const bm = normalizeBulkMarketState(state.bulkMarket);
  if ((bm.dailyExecutedCount ?? 0) > BULK_MARKET_CONFIG.maxDailyContracts) {
    emit(
      'BULK_MARKET_INVARIANT',
      'P1_BUG',
      `dailyExecutedCount=${bm.dailyExecutedCount} > max ${BULK_MARKET_CONFIG.maxDailyContracts}`
    );
  }
  for (const t of bm.tenders) {
    if (t.qty < 1 || t.unitPrice < 1 || !CITY_MAP[t.cityId] || !COMMODITY_MAP[t.commodityId]) {
      emit('BULK_MARKET_INVARIANT', 'P0_BUG', `Invalid bulk tender ${t.id}`);
    }
    if (t.kind === 'buy_container') {
      const opp = bm.tenders.find(
        (o) => o.kind === 'sell_contract' && o.cityId === t.cityId && o.commodityId === t.commodityId
      );
      if (opp) {
        emit(
          'BULK_MARKET_INVARIANT',
          'P1_BUG',
          `Same-city arbitrage pair on board: ${t.cityId}.${t.commodityId}`
        );
      }
    }
  }

  // 18. Strict 1:1 Firepower & Escort Parity invariant
  const activeFp = getActiveFirepower(state);
  const escortFp = estimateConvoyEscortFp(state);
  if (!Number.isFinite(activeFp) || activeFp < 0 || !Number.isFinite(escortFp) || escortFp < 0) {
    emit('FIREPOWER_PARITY', 'P0_BUG', `activeFp=${activeFp} escortFp=${escortFp}`);
  }
  if (g.enforcers === 0 && (activeFp > 0 || escortFp > 0)) {
    emit('FIREPOWER_PARITY', 'P1_BUG', `0 enforcers yet activeFp=${activeFp} escortFp=${escortFp}`);
  }

  // 19. Phase 2 SyndicateWorld Actor-Agnostic Integrity (dons <-> rivals parity, bounds, ownerId)
  if (state.syndicateWorld) {
    const sw = normalizeSyndicateWorldState(state.syndicateWorld, state.rivals, state.difficulty);
    for (const r of state.rivals) {
      if (!sw.dons[r.id]) {
        emit('SYNDICATE_WORLD_DESYNC', 'P1_BUG', `Rival ${r.id} missing from syndicateWorld.dons`);
      }
    }
    for (const actor of [...Object.values(sw.dons), ...Object.values(sw.risingCrews)]) {
      if (
        !Number.isFinite(actor.netWorth) ||
        actor.netWorth < 0 ||
        actor.firepower < 0 ||
        actor.loyalty < 0 ||
        actor.loyalty > 100 ||
        (actor.ambition !== undefined && (actor.ambition < 0 || actor.ambition > 100))
      ) {
        emit(
          'SYNDICATE_WORLD_DESYNC',
          'P1_BUG',
          `Actor ${actor.id} out-of-range: nw=${actor.netWorth} fp=${actor.firepower} loy=${actor.loyalty} amb=${actor.ambition}`
        );
      }
      for (const a of actor.assets) {
        if (a.ownerId !== actor.id) {
          emit('SYNDICATE_WORLD_DESYNC', 'P1_BUG', `Asset ${a.id} ownerId=${a.ownerId} != ${actor.id}`);
        }
      }
    }
  }

  // 20. Phase 3 MarketControl & Monopoly Share Invariants (valid IDs, 0..100 bounds, sum <= 100.5)
  if (state.marketControl) {
    for (const [cid, items] of Object.entries(state.marketControl)) {
      if (!CITY_MAP[cid]) {
        emit('MARKET_CONTROL_INVARIANT', 'P1_BUG', `Invalid cityId in marketControl: ${cid}`);
        continue;
      }
      for (const [comId, entry] of Object.entries(items || {})) {
        if (!COMMODITY_MAP[comId]) {
          emit('MARKET_CONTROL_INVARIANT', 'P1_BUG', `Invalid commodityId in marketControl: ${comId}`);
          continue;
        }
        let sum = 0;
        for (const [aid, sh] of Object.entries(entry.shares || {})) {
          if (!Number.isFinite(sh) || sh < 0 || sh > 100) {
            emit('MARKET_CONTROL_INVARIANT', 'P0_BUG', `Invalid share ${cid}.${comId}.${aid}=${sh}`);
          }
          sum += sh;
        }
        if (sum > 100.5) {
          emit('MARKET_CONTROL_INVARIANT', 'P1_BUG', `Market share sum overflow ${cid}.${comId}=${sum.toFixed(1)}%`);
        }
      }
    }
  }

  // 21. Phase 4 CartelWarfare Invariants (valid bounds, no self-war, valid ultimatum cash)
  if (state.warfare) {
    for (const w of state.warfare.activeWars || []) {
      if (w.actorA === w.actorB || w.casualtiesA < 0 || w.casualtiesB < 0) {
        emit('WARFARE_INVARIANT', 'P1_BUG', `Corrupt war record ${w.id}: ${w.actorA} vs ${w.actorB}`);
      }
    }
    if (
      state.warfare.pendingUltimatum &&
      (!Number.isFinite(state.warfare.pendingUltimatum.demandCash) ||
        state.warfare.pendingUltimatum.demandCash <= 0)
    ) {
      emit('WARFARE_INVARIANT', 'P1_BUG', `Invalid ultimatum cash ${state.warfare.pendingUltimatum.demandCash}`);
    }
  }

  // 22. Phase 5 Council 2.0 Invariants (Legitimacy 0..100, activeDecrees cap <= 4)
  if (state.council) {
    if (
      state.council.legitimacy !== undefined &&
      (!Number.isFinite(state.council.legitimacy) ||
        state.council.legitimacy < 0 ||
        state.council.legitimacy > 100)
    ) {
      emit('COUNCIL_V2_INVARIANT', 'P1_BUG', `Out-of-range council legitimacy=${state.council.legitimacy}`);
    }
    if (Array.isArray(state.council.activeDecrees) && state.council.activeDecrees.length > 4) {
      emit(
        'COUNCIL_V2_INVARIANT',
        'P1_BUG',
        `activeDecrees overflow: ${state.council.activeDecrees.length}`
      );
    }
  }

  return localHits;
}

function resolveAllPendingCrises(
  state: GameState,
  profile: BotProfile,
  telemetry: ExploitTelemetry
): GameState {
  let cur = state;
  let guard = 0;

  while (
    !cur.gameOver &&
    (cur.activeRaid || cur.activeTrial || cur.council?.electionPending) &&
    guard < 20
  ) {
    guard += 1;
    if (cur.activeRaid) {
      const r = cur.activeRaid;
      const liquid = getSpendableWithChecking(cur);
      if (profile === 'aggressive_fbi_stress' && guard % 2 === 1) {
        cur = resolveRaidChoice(cur, 'firefight', 'player', false).nextState;
      } else if (r.bribeCost > 0 && liquid >= r.bribeCost && r.bribeChance >= 42) {
        cur = resolveRaidChoice(cur, 'bribe', 'player', false).nextState;
      } else if (r.firefightChance >= 52) {
        cur = resolveRaidChoice(cur, 'firefight', 'player', false).nextState;
      } else if (r.escapeChance >= 35) {
        cur = resolveRaidChoice(cur, 'escape', 'player', false).nextState;
      } else if (r.bribeCost > 0 && liquid >= r.bribeCost) {
        cur = resolveRaidChoice(cur, 'bribe', 'player', false).nextState;
      } else {
        cur = resolveRaidChoice(cur, 'escape', 'player', false).nextState;
      }
    } else if (cur.activeTrial) {
      const t = cur.activeTrial;
      const liquid = getSpendableWithChecking(cur);
      if (t.agency === 'police') {
        if (t.acquittalChance >= 50) {
          cur = resolveTrialChoice(cur, 'acquittal', undefined, 'player', false).nextState;
        } else if (t.bailCost > 0 && liquid >= t.bailCost) {
          cur = resolveTrialChoice(cur, 'bail', undefined, 'player', false).nextState;
        } else {
          cur = resolveTrialChoice(cur, 'detention', undefined, 'player', false).nextState;
        }
      } else {
        if (profile === 'aggressive_fbi_stress' && cur.rivals.length > 0 && cur.day % 3 === 0) {
          cur = resolveTrialChoice(cur, 'flip', cur.rivals[0].id, 'player', false).nextState;
        } else if (t.defenseWinChance >= 55 && liquid >= t.defenseLegalFee) {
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

  void telemetry;
  return cur;
}

/**
 * Computes best expected sell multiplier across currently unlocked cities for each commodity,
 * so bots buy the highest expected profit-per-weight arbitrage goods rather than cheap trash.
 */
function getBestBuyCandidates(state: GameState, preferHighValuePerWeight: boolean) {
  const nw = calculateNetWorth(state, 'player');
  const unlockedCities = CITIES.filter((c) => c.unlockMinNetWorth <= nw);
  const brokerTax = getEffectiveBrokerTax(state);

  return COMMODITIES.map((c) => {
    const entry = state.prices?.[c.id];
    if (!entry || entry.stock <= 0 || c.weight <= 0) return null;
    const effUnit = Math.max(1, Math.round(entry.price * (1 + brokerTax)));
    const ratio = effUnit / Math.max(1, c.basePrice);

    let bestDestMult = 1.38; // At minimum Manhattan local luxury
    for (const dest of unlockedCities) {
      if (dest.id === state.cityId) continue;
      const m = dest.specialties?.[c.id] ?? dest.basePriceMult;
      if (m > bestDestMult) bestDestMult = m;
    }
    const estDestSell = c.basePrice * bestDestMult;
    const estProfitPerUnit = estDestSell - effUnit;
    const profitPerWeight = estProfitPerUnit / c.weight;
    const roi = estProfitPerUnit / Math.max(1, effUnit);

    return { c, entry, effUnit, ratio, estDestSell, estProfitPerUnit, profitPerWeight, roi };
  })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) =>
      preferHighValuePerWeight
        ? b.profitPerWeight - a.profitPerWeight
        : b.roi - a.roi
    );
}

function sellInventorySmart(state: GameState, minProfitRatio: number): GameState {
  let cur = state;
  for (const [cid, inv] of Object.entries(cur.inventory || {})) {
    if (!inv || inv.qty <= 0) continue;
    const entry = cur.prices?.[cid];
    if (!entry || entry.demand <= 0) continue;
    const brokerTax = getEffectiveBrokerTax(cur);
    const effSell = Math.max(
      1,
      Math.round(entry.price * (inv.purity ?? 1) * (1 - brokerTax))
    );
    const qty = Math.min(inv.qty, entry.demand);
    if (qty > 0 && effSell >= inv.avgCost * minProfitRatio) {
      cur = sellCommodity(cur, cid, qty, 'player');
    }
  }
  return cur;
}

function buyInventorySmart(
  state: GameState,
  maxRatio: number,
  budgetReserve: number,
  preferHighValuePerWeight: boolean
): GameState {
  let cur = state;
  const cands = getBestBuyCandidates(cur, preferHighValuePerWeight);
  for (const cand of cands) {
    if (cand.ratio > maxRatio || cand.estProfitPerUnit <= 15) continue;
    const remCap = Math.max(0, getCargoCapacity(cur) - getCargoUsed(cur.inventory));
    if (remCap < cand.c.weight) continue;
    const availCash = Math.max(0, getPocketCash(cur) - budgetReserve);
    if (availCash < cand.effUnit) continue;
    const maxW = Math.floor((remCap + 0.0001) / cand.c.weight);
    const maxC = Math.floor(availCash / cand.effUnit);
    const qty = Math.min(cand.entry.stock, maxW, maxC);
    if (qty > 0) {
      cur = buyCommodity(cur, cand.c.id, qty);
    }
  }
  return cur;
}

/**
 * Guarantees every travel call verifies exact total cost (travelCost + bribeCost)
 * and No-Fly rules so a bot can NEVER stall on an unaffordable trip.
 */
function safeTravelOrStay(
  state: GameState,
  targetCityId: string | undefined,
  wantBribe: boolean
): { nextState: GameState; didTravel: boolean; usedBribe: boolean; bribeCost: number } {
  if (!targetCityId || targetCityId === state.cityId || getHeatOpsStatus(state, 'player').layingLowDaysLeft > 0) {
    return {
      nextState: advanceDays(state, 1, undefined, false, 'player', true, false),
      didTravel: false,
      usedBribe: false,
      bribeCost: 0,
    };
  }

  const target = CITY_MAP[targetCityId];
  const nw = calculateNetWorth(state, 'player');
  if (!target || (target.unlockMinNetWorth > 0 && nw < target.unlockMinNetWorth)) {
    return {
      nextState: advanceDays(state, 1, undefined, false, 'player', true, false),
      didTravel: false,
      usedBribe: false,
      bribeCost: 0,
    };
  }

  const spendable = getSpendableWithChecking(state);
  const heatFx = getHeatEffects(state.heat);
  const crossBorder = Boolean(CITY_MAP[state.cityId]?.isInternational || target.isInternational);
  const noFlyNeedsBribe =
    crossBorder &&
    (heatFx.internationalBlocked || isWantedNoFlyActive(state)) &&
    !normalizeGangState(state.gang).hasFakePassport;

  const bribeEligible = doesCustomsBribeApply(state, targetCityId);
  let useBribe = (wantBribe || noFlyNeedsBribe) && bribeEligible;
  let bribeCost = useBribe ? getCustomsBribeCost(state, targetCityId) : 0;

  if (target.travelCost + bribeCost > spendable) {
    // If bribe pushed us over budget and it's not No-Fly mandatory, drop bribe
    if (!noFlyNeedsBribe && target.travelCost <= spendable) {
      useBribe = false;
      bribeCost = 0;
    } else {
      // Fall back to free local district if possible, else stay 1 day
      const freeLocal = !CITY_MAP[state.cityId]?.isInternational
        ? (state.cityId === 'manhattan' ? 'bronx' : 'manhattan')
        : undefined;
      if (freeLocal) {
        return {
          nextState: advanceDays(state, 1, freeLocal, false, 'player', true, false),
          didTravel: true,
          usedBribe: false,
          bribeCost: 0,
        };
      }
      return {
        nextState: advanceDays(state, 1, undefined, false, 'player', true, false),
        didTravel: false,
        usedBribe: false,
        bribeCost: 0,
      };
    }
  }

  const days = Math.max(1, target.travelDays);
  const nextState = advanceDays(state, days, targetCityId, useBribe, 'player', true, false);
  return { nextState, didTravel: true, usedBribe: useBribe, bribeCost };
}

function estimateCargoGrossProfitInCity(state: GameState, targetCityId: string): number {
  const targetCity = CITY_MAP[targetCityId];
  if (!targetCity) return 0;
  let estGrossProfit = 0;
  for (const [cid, inv] of Object.entries(state.inventory || {})) {
    if (!inv || inv.qty <= 0) continue;
    const item = COMMODITY_MAP[cid];
    if (!item) continue;
    const dstMult = targetCity.specialties?.[cid] ?? targetCity.basePriceMult;
    const estSell = item.basePrice * dstMult;
    estGrossProfit += Math.max(0, (estSell - inv.avgCost) * inv.qty);
  }
  return estGrossProfit;
}

function pickBestSellCity(state: GameState, allowInternational: boolean, withBribeBudgetCheck: boolean): string | undefined {
  const nw = calculateNetWorth(state, 'player');
  const spendable = getSpendableWithChecking(state);
  const heatFx = getHeatEffects(state.heat);
  const hasPassport = normalizeGangState(state.gang).hasFakePassport;

  let bestId: string | undefined;
  let bestNetProfit = 0;

  for (const c of CITIES) {
    if (c.id === state.cityId) continue;
    if (c.unlockMinNetWorth > nw) continue;
    if (!allowInternational && c.isInternational) continue;

    const crossBorder = Boolean(CITY_MAP[state.cityId]?.isInternational || c.isInternational);
    const intlBlocked = heatFx.internationalBlocked || isWantedNoFlyActive(state);
    const bribeNeeded =
      (withBribeBudgetCheck || (crossBorder && intlBlocked && !hasPassport)) &&
      doesCustomsBribeApply(state, c.id);
    const bribeCost = bribeNeeded ? getCustomsBribeCost(state, c.id) : 0;
    const totalCost = c.travelCost + bribeCost;
    if (totalCost > spendable) continue;
    if (crossBorder && intlBlocked && !hasPassport && !bribeNeeded) continue;

    const grossProfit = estimateCargoGrossProfitInCity(state, c.id);
    const netScore = grossProfit - totalCost * 1.2 - c.travelDays * 400;
    if (netScore > bestNetProfit) {
      bestNetProfit = netScore;
      bestId = c.id;
    }
  }

  return bestId;
}

function pickBestSourceCity(state: GameState, allowInternational: boolean): string | undefined {
  const nw = calculateNetWorth(state, 'player');
  const spendable = getSpendableWithChecking(state);
  const heatFx = getHeatEffects(state.heat);
  const hasPassport = normalizeGangState(state.gang).hasFakePassport;

  if (!allowInternational) {
    return state.cityId === 'bronx' ? 'local_docks' : 'bronx';
  }

  // Prefer high-margin source cities in order of wealth tier
  const preferredOrder = ['tijuana', 'medellin', 'mumbai', 'kabul', 'prague', 'rotterdam', 'chefchaouen', 'bronx'];
  for (const cid of preferredOrder) {
    if (cid === state.cityId) return undefined; // Already at best source!
    const c = CITY_MAP[cid];
    if (!c) continue;
    if (c.unlockMinNetWorth > nw) continue;
    const crossBorder = Boolean(CITY_MAP[state.cityId]?.isInternational || c.isInternational);
    const needsBribe =
      crossBorder && (heatFx.internationalBlocked || isWantedNoFlyActive(state)) && !hasPassport;
    const bribe = needsBribe && doesCustomsBribeApply(state, cid) ? getCustomsBribeCost(state, cid) : 0;
    if (needsBribe && bribe === 0) continue;
    if (c.travelCost + bribe > spendable * 0.35) continue;
    return cid;
  }

  return state.cityId === 'bronx' ? undefined : 'bronx';
}

function triggerGoDarkPlus7Days(
  state: GameState,
  profile: BotProfile,
  difficulty: DifficultyLevel,
  seed: number,
  telemetry: ExploitTelemetry,
  collector: AnomalyCollector
): GameState {
  const heatBeforeGoDark = state.heat;
  let cur = activateGoDark(state, 'player');
  telemetry.goDarkTotalUses += 1;

  let fbiDuringWindow = 0;
  let policeDuringWindow = 0;
  const beforeCrises = computeEmpireAnalytics(cur).totalCrises;

  // Press +7 days verbatim as in the user's exploit loop!
  cur = advanceDays(cur, 7, undefined, false, 'player', true, false);
  if (cur.activeRaid?.agency === 'fbi') {
    fbiDuringWindow += 1;
    telemetry.nightlyFbiRaids += 1;
  } else if (cur.activeRaid?.agency === 'police') {
    policeDuringWindow += 1;
    telemetry.nightlyPoliceRaids += 1;
  }
  cur = resolveAllPendingCrises(cur, profile, telemetry);

  if (heatBeforeGoDark >= 90) {
    telemetry.goDarkAt90Plus += 1;
    if (fbiDuringWindow === 0) {
      telemetry.goDarkFbiDodges += 1;
      collector.add({
        code: 'EXPLOIT_GODARK_FBI_DODGE',
        severity: 'EXPLOIT_METRIC',
        profile,
        difficulty,
        seed,
        day: cur.day,
        detail: `Go Dark @ ${heatBeforeGoDark.toFixed(0)}% Heat + pressed +7d -> 0 FBI raids (police=${policeDuringWindow}, ended at ${cur.heat.toFixed(1)}% Heat, crisesDelta=${computeEmpireAnalytics(cur).totalCrises - beforeCrises})`,
      });
    } else {
      telemetry.goDarkFbiHits += 1;
    }
  }
  telemetry.goDarkPoliceHits += policeDuringWindow;

  return cur;
}

function stepSafehouseExploitProfile(
  state: GameState,
  difficulty: DifficultyLevel,
  seed: number,
  ctx: RunContext,
  telemetry: ExploitTelemetry,
  collector: AnomalyCollector
): GameState {
  let cur = state;
  const diff = DIFFICULTY_CONFIGS[difficulty];
  const nw = calculateNetWorth(cur, 'player');
  let gang = normalizeGangState(cur.gang);

  // Emergency bootstrap recovery if broke on Easy/Medium
  if (getPocketCash(cur) < 600 && getCargoUsed(cur.inventory) === 0) {
    if (diff.allowStreetHustle && !cur.hustledToday) {
      cur = doStreetHustle(cur);
    } else if (getLoanSharkStatus(cur).eligible) {
      cur = takeEmergencyLoan(cur);
    }
  }

  // Pay off starting debt once we have healthy trading capital so interest doesn't drag us
  if (cur.debt > 0 && getPocketCash(cur) >= cur.debt + 4_500 && cur.heat < 65) {
    cur = payDebt(cur, cur.debt);
  }

  // Strategic upgrades for the exploit loop: Cargo Lv.1 -> Safe House -> Cargo Lv.2..5 -> Front -> Passport/Lawyer
  if (cur.cargoLevel === 0 && getPocketCash(cur) >= 16_000) {
    cur = upgradeCargo(cur);
  }
  gang = normalizeGangState(cur.gang);
  if (!gang.hasSafeHouse && getPocketCash(cur) >= 46_000) {
    cur = gangAction(cur, 'buy_safehouse', 'player');
    gang = normalizeGangState(cur.gang);
  }
  if (gang.hasSafeHouse) {
    const nextCargo = CARGO_UPGRADES[cur.cargoLevel + 1];
    if (nextCargo && getPocketCash(cur) >= nextCargo.cost * 1.45 + 15_000) {
      cur = upgradeCargo(cur);
    }
    const nextFront = FRONT_UPGRADES[cur.frontLevel + 1];
    if (nextFront && getPocketCash(cur) >= nextFront.cost * 2.4 + 20_000) {
      cur = upgradeFront(cur);
    }
    if (!gang.hasFakePassport && getPocketCash(cur) >= 80_000) {
      cur = gangAction(cur, 'buy_passport', 'player');
    }
    if (!gang.hasLawyer && getPocketCash(cur) >= 140_000) {
      cur = gangAction(cur, 'hire_lawyer', 'player');
    }
  }

  const city = CITY_MAP[cur.cityId];
  const isSourceCity = Boolean(city && (city.type === 'source' || city.id === 'bronx' || city.id === 'local_docks'));
  const isLuxurySellCity = Boolean(city && (city.type === 'luxury' || city.id === 'manhattan'));

  // 1. In any sell city, dump ALL profitable cargo even straight up to 100% Heat!
  if (isLuxurySellCity && getCargoUsed(cur.inventory) > 0) {
    cur = sellInventorySmart(cur, 1.12);
    ctx.sourceCampDays = 0;
  }

  // 2. If Heat spiked high (>= 82%, or >= 74% with Safe House ready) -> Go Dark + +7 days!
  const ops = getHeatOpsStatus(cur, 'player');
  if (ops.goDarkEligible && (cur.heat >= 82 || (cur.heat >= 70 && getCargoUsed(cur.inventory) === 0))) {
    return triggerGoDarkPlus7Days(cur, 'safehouse_exploit', difficulty, seed, telemetry, collector);
  }

  // 3. Decide whether we are ready for international high-value smuggling
  const readyForIntl = gang.hasSafeHouse && (nw >= 45_000 || getPocketCash(cur) >= 28_000);
  const cap = getCargoCapacity(cur);
  const usedBeforeBuy = getCargoUsed(cur.inventory);
  const fillRatio = usedBeforeBuy / Math.max(1, cap);

  // 4. If in a cheap source city and not full yet -> keep buying up to Max Cargo!
  if (isSourceCity && fillRatio < 0.85) {
    // Keep a travel + bribe reserve so we can ALWAYS afford to fly out with bribe!
    const reserve = readyForIntl ? Math.min(25_000, Math.max(8_000, Math.round(cap * 20))) : 0;
    cur = buyInventorySmart(cur, 0.94, reserve, readyForIntl);

    // If buying pushed Heat >= 76% -> Go Dark + +7 days right in the source city!
    if (cur.heat >= 76 && getHeatOpsStatus(cur, 'player').goDarkEligible) {
      return triggerGoDarkPlus7Days(cur, 'safehouse_exploit', difficulty, seed, telemetry, collector);
    }

    const usedAfterBuy = getCargoUsed(cur.inventory);
    const fillAfterBuy = usedAfterBuy / Math.max(1, cap);

    // Camp in source city to accumulate closer to Max Cargo (up to 6 days) when cash is still plentiful
    if (
      readyForIntl &&
      city?.type === 'source' &&
      fillAfterBuy < 0.72 &&
      getPocketCash(cur) > reserve + 6_000 &&
      ctx.sourceCampDays < 6
    ) {
      ctx.sourceCampDays += 1;
      cur = advanceDays(cur, 1, undefined, false, 'player', true, false);
      return cur;
    }
  }

  // 5. If still holding cargo in a luxury city (hit daily demand cap), stay 1 more day to finish selling
  if (isLuxurySellCity && getCargoUsed(cur.inventory) > 0) {
    // Check if there's an even better sell city or just wait 1 day for demand refresh
    const remainingVal = estimateCargoGrossProfitInCity(cur, cur.cityId);
    if (remainingVal > 2_500) {
      cur = advanceDays(cur, 1, undefined, false, 'player', true, false);
      return cur;
    }
  }

  // 6. Pick next destination: loaded -> best luxury city WITH bribe; empty -> best cheap source city!
  const hasCargo = getCargoUsed(cur.inventory) > 0;
  let targetId: string | undefined;
  let wantBribe = false;

  if (hasCargo) {
    targetId = pickBestSellCity(cur, readyForIntl, readyForIntl);
    wantBribe = Boolean(readyForIntl && targetId && doesCustomsBribeApply(cur, targetId));
    ctx.sourceCampDays = 0;
  } else {
    targetId = pickBestSourceCity(cur, readyForIntl);
    wantBribe = false;
  }

  const estGrossProfit =
    hasCargo && targetId ? estimateCargoGrossProfitInCity(cur, targetId) : 0;

  const beforeRaid = cur.activeRaid;
  const travelRes = safeTravelOrStay(cur, targetId, wantBribe);
  cur = travelRes.nextState;

  // Record exact Bribe vs Profit & Customs Intercept telemetry
  if (travelRes.didTravel && travelRes.usedBribe && hasCargo && targetId && estGrossProfit >= 20_000) {
    telemetry.bribeTrips += 1;
    const pct = (travelRes.bribeCost / estGrossProfit) * 100;
    telemetry.bribePctSum += pct;
    if (pct < telemetry.lowestBribePct) telemetry.lowestBribePct = pct;
    if (estGrossProfit > telemetry.peakCargoProfitSmuggled) {
      telemetry.peakCargoProfitSmuggled = estGrossProfit;
    }
    if (pct < 1.5) {
      telemetry.trivialBribeTrips += 1;
      collector.add({
        code: 'EXPLOIT_BRIBE_TRIVIAL',
        severity: 'EXPLOIT_METRIC',
        profile: 'safehouse_exploit',
        difficulty,
        seed,
        day: cur.day,
        detail: `${state.cityId}->${targetId}: bribe=$${travelRes.bribeCost.toLocaleString()} is only ${pct.toFixed(2)}% of ~$${Math.round(estGrossProfit).toLocaleString()} est profit (risk=${Math.round(calculateCustomsRisk(state, targetId, true) * 100)}%)`,
      });
    }
  }

  if (travelRes.didTravel && hasCargo && targetId) {
    if (!beforeRaid && cur.activeRaid && cur.activeRaid.reasonEn.toLowerCase().includes('customs')) {
      telemetry.customsIntercepts += 1;
    } else if (doesCustomsBribeApply(state, targetId)) {
      telemetry.customsSafeTrips += 1;
    }
  }

  if (!beforeRaid && cur.activeRaid && !cur.activeRaid.reasonEn.toLowerCase().includes('customs')) {
    if (cur.activeRaid.agency === 'fbi') telemetry.nightlyFbiRaids += 1;
    else telemetry.nightlyPoliceRaids += 1;
  }

  return cur;
}

/**
 * Shared survival & risk-management instincts for specialized stress bots:
 * builds Offshore $10K+ federal safety net, buys Safe House / Lawyer, and cools Heat proactively
 * so bots survive 180d and deeply exercise 3-Pillar, Bulk Convoys & Production Assets.
 */
function applySmartSurvivalInstincts(state: GameState): GameState {
  let cur = state;

  // 1. Safe daily laundering + Checking + Offshore $15K+ federal conviction insurance
  const front = FRONT_UPGRADES[cur.frontLevel];
  const safeRoom = Math.max(0, front.dailyCap - cur.launderedToday);
  if (safeRoom >= 1_500 && cur.dirtyCash >= 12_000 && cur.suspicion < 45) {
    cur = launderMoney(cur, Math.min(safeRoom, cur.dirtyCash - 8_000));
  }
  if (cur.cleanCash >= 5_000 && cur.suspicion < 50) {
    const dep = Math.min(cur.cleanCash, 18_000);
    if (dep >= 2_000) cur = depositChecking(cur, dep);
  }
  if (!cur.bank.offshoreUnlocked && cur.bank.checking >= 28_000) {
    cur = unlockOffshore(cur);
  }
  if (cur.bank.offshoreUnlocked && cur.bank.offshore < 16_000 && cur.bank.checking >= 20_000) {
    cur = depositOffshore(cur, 18_000);
  }

  // 2. Escape & Legal Protection (Safe House, Lawyer, Fake Passport)
  let g = normalizeGangState(cur.gang);
  if (!g.hasSafeHouse && getSpendableWithChecking(cur) >= 48_000) {
    cur = gangAction(cur, 'buy_safehouse', 'player');
    g = normalizeGangState(cur.gang);
  }
  if (!g.hasLawyer && getSpendableWithChecking(cur) >= 85_000) {
    cur = gangAction(cur, 'hire_lawyer', 'player');
    g = normalizeGangState(cur.gang);
  }
  if (!g.hasFakePassport && getSpendableWithChecking(cur) >= 75_000) {
    cur = gangAction(cur, 'buy_passport', 'player');
  }

  // 3. Proactive Heat Ops before entering 76% FBI Manhunt band
  if (cur.heat >= 60) {
    const ops = getHeatOpsStatus(cur, 'player');
    if (ops.dossierEligible && cur.cleanCash >= ops.dossierCost + 3_000) {
      cur = burnFederalDossier(cur, 'player');
    } else if (cur.heat >= 66 && ops.goDarkEligible) {
      cur = activateGoDark(cur, 'player');
    }
  }
  return cur;
}

function stepThreePillarShadowProfile(
  state: GameState,
  difficulty: DifficultyLevel,
  telemetry: ExploitTelemetry
): GameState {
  let cur = state;
  const diff = DIFFICULTY_CONFIGS[difficulty];
  const nw = calculateNetWorth(cur, 'player');

  if (getPocketCash(cur) < 600 && getCargoUsed(cur.inventory) === 0) {
    if (diff.allowStreetHustle && !cur.hustledToday) cur = doStreetHustle(cur);
    else if (getLoanSharkStatus(cur).eligible) cur = takeEmergencyLoan(cur);
  }

  // Sell profitable cargo first, then run survival & Heat cooling instincts
  cur = sellInventorySmart(cur, cur.heat >= 62 ? 0.96 : 1.12);
  cur = applySmartSurvivalInstincts(cur);

  // If currently Laying Low or running hot, rest 1 calm day to cool cleanly
  if ((cur.heatOps?.layingLowDaysLeft ?? 0) > 0 || cur.heat >= 66) {
    return advanceDays(cur, 1, undefined, false, 'player', true, false);
  }

  // Pay debt & build modest Front + Combat crew for Law Threats, Extortion & Convoy Escorts
  if (cur.debt > 0 && getPocketCash(cur) >= cur.debt + 5_000 && cur.heat < 60) {
    cur = payDebt(cur, cur.debt);
  }
  const nextFront = FRONT_UPGRADES[cur.frontLevel + 1];
  if (nextFront && cur.frontLevel < 3 && getPocketCash(cur) >= nextFront.cost + 25_000) {
    cur = upgradeFront(cur);
  }
  const nextCargo = CARGO_UPGRADES[cur.cargoLevel + 1];
  if (nextCargo && cur.cargoLevel < 3 && getPocketCash(cur) >= nextCargo.cost + 20_000) {
    cur = upgradeCargo(cur);
  }

  const g = normalizeGangState(cur.gang);
  if (g.enforcers < 4 && getSpendableWithChecking(cur) >= 18_000) {
    cur = gangAction(cur, 'hire_combat:soldiers', 'player');
  }
  if (g.enforcers >= 1 && (g.arsenal.shotgun_tac.qty < 2) && getSpendableWithChecking(cur) >= 22_000) {
    cur = gangAction(cur, 'buy_weapon:shotgun_tac', 'player');
    cur = gangAction(cur, 'restock_ammo:shotgun_tac', 'player');
  }

  // 1. Law Enforcement Perks + Kompromat Gathering + Blackmail (Expunge & Compromise) + Direct Threats
  const w = normalizeWantedState(cur.wanted);
  if (!w.hasWiretapNetwork && getSpendableWithChecking(cur) >= 75_000) {
    cur = buyLawPerk(cur, 'wiretap');
  } else if (!w.hasIronNerve && getSpendableWithChecking(cur) >= 85_000) {
    cur = buyLawPerk(cur, 'iron_nerve');
  } else if (!w.hasMediaFixer && getSpendableWithChecking(cur) >= 105_000) {
    cur = buyLawPerk(cur, 'fixer');
  }

  const wNow = normalizeWantedState(cur.wanted);
  if (cur.day >= (wNow.intelCooldownUntil ?? 1) && wNow.leverageFiles.length < 4) {
    const agency = LAW_AGENCIES[cur.day % LAW_AGENCIES.length].id;
    const intelCost = getGatherIntelCost(cur, agency);
    if (getSpendableWithChecking(cur) >= intelCost + 18_000) {
      const beforeFiles = wNow.leverageFiles.length;
      cur = gatherAgencyIntel(cur, agency);
      if (normalizeWantedState(cur.wanted).leverageFiles.length > beforeFiles) {
        telemetry.kompromatGathered += 1;
      }
    }
  }

  const wAfterIntel = normalizeWantedState(cur.wanted);
  if (cur.day >= (wAfterIntel.blackmailCooldownUntil ?? 1) && wAfterIntel.leverageFiles.length > 0) {
    const file = wAfterIntel.leverageFiles[0];
    const mode = cur.day % 2 === 0 && (wAfterIntel.points > 0 || cur.heat > 15) ? 'expunge' : 'compromise';
    const beforeFiles = wAfterIntel.leverageFiles.length;
    cur = executeBlackmailOfficial(cur, file.id, mode, 'player');
    if (normalizeWantedState(cur.wanted).leverageFiles.length < beforeFiles) {
      telemetry.blackmailsExecuted += 1;
    }
  }

  const threatPrev = getDirectThreatPreview(cur, 'local_pd');
  if (threatPrev.eligible && threatPrev.successChancePct >= 62 && cur.day % 5 === 0) {
    const beforeCd = normalizeWantedState(cur.wanted).threatCooldownUntil ?? 1;
    cur = executeDirectThreat(cur, 'local_pd', 'player');
    if ((normalizeWantedState(cur.wanted).threatCooldownUntil ?? 1) > beforeCd) {
      telemetry.directThreatsExecuted += 1;
    }
  }

  // 2. Mafia Hub Diplomacy: Reputation Washing (Honor <-> Infamy), Family Gift, Family Extort & Sabotage
  const uw = normalizeUnderworldRepState(cur.underworldRep);
  const align = getPlayerUnderworldAlignment(cur);
  if (cur.day >= (uw.washCooldownUntil ?? 1) && getSpendableWithChecking(cur) >= getUnderworldTributeCost(cur) + 25_000) {
    const dir = align.side === 'infamy' && cur.day % 2 === 0 ? 'honor' : 'infamous';
    const prevScore = uw.score;
    cur = washUnderworldReputation(cur, dir);
    if (normalizeUnderworldRepState(cur.underworldRep).score !== prevScore) {
      telemetry.mafiaDiplomacyOps += 1;
    }
  }

  const uw2 = normalizeUnderworldRepState(cur.underworldRep);
  if (cur.day >= (uw2.familyActionCooldownUntil ?? 1) && cur.rivals.length > 0) {
    const target = cur.rivals[cur.day % cur.rivals.length];
    const prevCd = uw2.familyActionCooldownUntil ?? 1;
    if (cur.day % 2 === 0 && getSpendableWithChecking(cur) >= getFamilyGiftCost(target.netWorth) + 15_000) {
      cur = executeFamilyGift(cur, target.id);
    } else if (normalizeGangState(cur.gang).enforcers >= 2) {
      cur = executeFamilyExtort(cur, target.id);
    }
    if ((normalizeUnderworldRepState(cur.underworldRep).familyActionCooldownUntil ?? 1) > prevCd) {
      telemetry.mafiaDiplomacyOps += 1;
    }
  }

  if (cur.day % 19 === 0 && cur.rivals.length > 0 && getSpendableWithChecking(cur) >= 35_000) {
    cur = sabotageRivalSupply(cur, cur.rivals[0].id, 'player');
  }

  // 3. Cartel Bulk Market (Container Buys & Export Contracts with Armed Escort)
  if (cur.day % 13 === 0 && getSpendableWithChecking(cur) >= BULK_MARKET_CONFIG.manualRefreshFee + 30_000) {
    cur = manualRefreshBulkTenders(cur);
  }
  const bm = normalizeBulkMarketState(cur.bulkMarket);
  for (const t of bm.tenders) {
    const useEscort = estimateConvoyEscortFp(cur) > 0;
    const prev = getBulkTenderPreview(cur, t, useEscort);
    if (prev.canExecute) {
      const doneBefore = normalizeBulkMarketState(cur.bulkMarket).completedCount;
      cur = executeBulkTender(cur, t.id, useEscort, 'player');
      if (normalizeBulkMarketState(cur.bulkMarket).completedCount > doneBefore) {
        telemetry.bulkTendersCompleted += 1;
      }
      break;
    }
  }

  // 4. Standard Arbitrage & Travel (keep Heat under 52% to avoid FBI death spirals)
  const allowIntl = nw >= 25_000 && getSpendableWithChecking(cur) >= 12_000;
  if (cur.heat < 48) {
    cur = buyInventorySmart(cur, 0.94, allowIntl ? 8_000 : 0, allowIntl);
  }
  const hasCargo = getCargoUsed(cur.inventory) > 0;
  const targetId = hasCargo ? pickBestSellCity(cur, allowIntl, false) : pickBestSourceCity(cur, allowIntl);
  const wantBribe = Boolean(
    targetId && doesCustomsBribeApply(cur, targetId) && calculateCustomsRisk(cur, targetId, false) >= 0.35
  );
  return safeTravelOrStay(cur, targetId, wantBribe).nextState;
}

function stepIndustrialAssetsStressProfile(
  state: GameState,
  difficulty: DifficultyLevel,
  telemetry: ExploitTelemetry
): GameState {
  let cur = state;
  const diff = DIFFICULTY_CONFIGS[difficulty];
  const nw = calculateNetWorth(cur, 'player');

  if (getPocketCash(cur) < 600 && getCargoUsed(cur.inventory) === 0) {
    if (diff.allowStreetHustle && !cur.hustledToday) cur = doStreetHustle(cur);
    else if (getLoanSharkStatus(cur).eligible) cur = takeEmergencyLoan(cur);
  }

  // Collect output from any local facility
  for (const a of cur.assets) {
    if (a.cityId === cur.cityId && a.storedQty > 0 && a.sealedDaysLeft <= 0) {
      const before = a.storedQty;
      cur = collectAssetOutput(cur, a.id);
      const after = cur.assets.find((x) => x.id === a.id)?.storedQty ?? 0;
      if (after < before) telemetry.assetsCollected += 1;
    }
  }

  cur = sellInventorySmart(cur, cur.heat >= 62 ? 0.96 : 1.08);
  // Defer SafeHouse/Lawyer cash drain until at least 1 Production Asset is built so industrial bot hits CapEx rapidly!
  if (cur.assets.length > 0 || cur.heat >= 60) {
    cur = applySmartSurvivalInstincts(cur);
  }

  if ((cur.heatOps?.layingLowDaysLeft ?? 0) > 0 || cur.heat >= 68) {
    return advanceDays(cur, 1, undefined, false, 'player', true, false);
  }

  if (cur.debt > 0 && getPocketCash(cur) >= cur.debt + 4_000) {
    cur = payDebt(cur, cur.debt);
  }

  // Scale Front Lv.1 first ($8K -> unlocks Cannabis Estate!), then Cargo Lv.2 & Front Lv.4
  const nextFront = FRONT_UPGRADES[cur.frontLevel + 1];
  const frontReserve = cur.frontLevel === 0 ? 4_000 : cur.assets.length > 0 ? 18_000 : 40_000;
  if (nextFront && cur.frontLevel < 4 && getSpendableWithChecking(cur) >= nextFront.cost + frontReserve) {
    cur = upgradeFront(cur);
  }
  const nextCargo = CARGO_UPGRADES[cur.cargoLevel + 1];
  const cargoReserve = cur.cargoLevel === 0 ? 4_000 : cur.assets.length > 0 ? 12_000 : 38_000;
  if (nextCargo && cur.cargoLevel < 3 && getSpendableWithChecking(cur) >= nextCargo.cost + cargoReserve) {
    cur = upgradeCargo(cur);
  }

  // Recruit combat crew once 1st facility exists (or cash is plentiful) to test Garrison assignment
  const g = normalizeGangState(cur.gang);
  if (g.enforcers < 4 && (cur.assets.length > 0 || getSpendableWithChecking(cur) >= 55_000) && getSpendableWithChecking(cur) >= 12_000) {
    cur = gangAction(cur, 'hire_combat:soldiers', 'player');
  }

  // Buy & sell Precursors in port hubs
  const precPrice = getPrecursorCityPrice(cur.cityId);
  if (precPrice !== null && cur.assets.length > 0) {
    if ((cur.precursors ?? 0) < 15 && getSpendableWithChecking(cur) >= precPrice * 10 + 18_000) {
      cur = buyPrecursors(cur, 10);
    } else if ((cur.precursors ?? 0) >= 25 && cur.day % 29 === 0) {
      cur = sellPrecursors(cur, 5);
    }
  }

  // Exercise Phase 2 Patronage & Commission Petition Voting
  if (cur.syndicateWorld?.pendingPetition) {
    cur = voteOnMembershipPetition(cur, cur.day % 2 === 0 ? 'approve' : 'reject', 'player');
    telemetry.petitionsVoted += 1;
  }
  if (cur.assets.length >= 1 && getSpendableWithChecking(cur) >= 95_000 && cur.day % 25 === 0) {
    const sw = normalizeSyndicateWorldState(cur.syndicateWorld, cur.rivals, cur.difficulty);
    const unsponsored = Object.values(sw.risingCrews).find((c) => !c.sponsorId);
    if (unsponsored) {
      const beforeSp = unsponsored.sponsorId;
      cur = sponsorRisingCrew(cur, unsponsored.id, 'player');
      if (cur.syndicateWorld?.risingCrews[unsponsored.id]?.sponsorId !== beforeSp) {
        telemetry.crewsSponsored += 1;
      }
    }
  }

  // Exercise Phase 3 Per-City Cartel Policy (Undercut Price War to build Market Share)
  if (cur.day % 17 === 0) {
    const pol = cur.day % 34 === 0 ? 'undercut' : 'balanced';
    cur = setCityCartelPolicy(cur, cur.cityId, pol);
    telemetry.cityPoliciesSet += 1;
  }

  // Build Assets aggressively up to 3 facilities (using Duplicate-aware build CapEx!)
  const liveNw = calculateNetWorth(cur, 'player');
  if (cur.assets.length < getMaxAssets(cur.frontLevel) && cur.assets.length < 3) {
    const bp = ASSET_BLUEPRINTS.find((b) => {
      const buildCost = getAssetBuildCapEx(b.id, cur.assets).cost;
      return (
        cur.frontLevel >= b.unlockFrontLevel &&
        liveNw >= b.unlockNetWorth &&
        (!b.agricultural || b.idealCities.includes(cur.cityId)) &&
        getSpendableWithChecking(cur) >= buildCost + 4_500
      );
    });
    if (bp) {
      const beforeLen = cur.assets.length;
      cur = buildAsset(cur, bp.id, cur.cityId, 'player');
      if (cur.assets.length > beforeLen) telemetry.assetsBuilt += 1;
    }
  }

  // Stress-cycle EVERY Production Asset mutation cleanly
  if (cur.assets.length > 0) {
    const a0 = cur.assets[0];
    const upCost = getAssetUpgradeCost(a0);
    if (upCost !== null && a0.tier < 3 && getSpendableWithChecking(cur) >= upCost + 30_000) {
      cur = upgradeAsset(cur, a0.id, 'player');
    }
    if (cur.day % 9 === 0) {
      const methods = ['standard', 'overdrive', 'dirty_dumping', 'shell_cover'] as const;
      cur = setAssetMethod(cur, a0.id, methods[(cur.day / 9) % methods.length]);
    }
    if (cur.day % 11 === 0) {
      const contracts = ['standard', 'black_market', 'shell_import'] as const;
      cur = setAssetContract(cur, a0.id, contracts[(cur.day / 11) % contracts.length]);
    }
    if (a0.storedQty === 0 && cur.day % 23 === 0) {
      const bp = ASSET_BLUEPRINTS.find((b) => b.id === a0.typeId);
      const alt = bp?.allowedCommodities.find((c) => c !== a0.commodityId);
      if (alt) cur = switchAssetCommodity(cur, a0.id, alt);
    }
    if (getAvailableEnforcers(cur) > 0 && a0.garrison < 2) {
      cur = assignAssetGarrison(cur, a0.id, 1);
    } else if (cur.day % 17 === 0 && a0.garrison > 0) {
      cur = assignAssetGarrison(cur, a0.id, -1);
    }
    if ((a0.assetHeat >= 58 && !a0.mothballed) || (a0.assetHeat <= 18 && a0.mothballed)) {
      cur = toggleMothballAsset(cur, a0.id);
    }
    // T5-02 Fix: Exercise real facility liquidation once 2+ sites exist (or after Day 120 on excess site)
    if (cur.assets.length >= 2 && cur.day % 47 === 0) {
      const last = cur.assets[cur.assets.length - 1];
      const beforeLen = cur.assets.length;
      cur = liquidateAsset(cur, last.id);
      if (cur.assets.length < beforeLen) telemetry.assetsLiquidated += 1;
    }
  }

  // Trade & rotate between asset city & sell hubs (prioritize visiting Bronx to establish 1st Cannabis Estate!)
  const allowIntl = nw >= 25_000 && getSpendableWithChecking(cur) >= 12_000;
  const readyToBuildFirstEstate =
    cur.assets.length === 0 &&
    cur.frontLevel >= 1 &&
    calculateNetWorth(cur, 'player') >= 30_000 &&
    getSpendableWithChecking(cur) >= 36_500;
  if (cur.heat < 56 && !readyToBuildFirstEstate) {
    cur = buyInventorySmart(cur, 0.94, allowIntl ? 6_000 : 0, allowIntl);
  }
  const fullAsset = cur.assets.find(
    (a) => a.storedQty >= Math.round(getAssetMaxStorage(a) * 0.4) && a.cityId !== cur.cityId
  );
  const hasCargo = getCargoUsed(cur.inventory) > 0;
  const targetId = readyToBuildFirstEstate
    ? 'bronx'
    : hasCargo
    ? pickBestSellCity(cur, allowIntl, false)
    : fullAsset
    ? fullAsset.cityId
    : pickBestSourceCity(cur, allowIntl);
  const wantBribe = Boolean(
    targetId && doesCustomsBribeApply(cur, targetId) && calculateCustomsRisk(cur, targetId, false) >= 0.35
  );
  return safeTravelOrStay(cur, targetId, wantBribe).nextState;
}

function stepCartelWarDominationProfile(
  state: GameState,
  difficulty: DifficultyLevel,
  telemetry: ExploitTelemetry
): GameState {
  let cur = state;
  const diff = DIFFICULTY_CONFIGS[difficulty];
  const nw = calculateNetWorth(cur, 'player');

  if (getPocketCash(cur) < 600 && getCargoUsed(cur.inventory) === 0) {
    if (diff.allowStreetHustle && !cur.hustledToday) cur = doStreetHustle(cur);
    else if (getLoanSharkStatus(cur).eligible) cur = takeEmergencyLoan(cur);
  }

  cur = sellInventorySmart(cur, cur.heat >= 62 ? 0.96 : 1.08);
  cur = applySmartSurvivalInstincts(cur);

  if ((cur.heatOps?.layingLowDaysLeft ?? 0) > 0 || cur.heat >= 70) {
    return advanceDays(cur, 1, undefined, false, 'player', true, false);
  }

  if (cur.debt > 0 && getPocketCash(cur) >= cur.debt + 4_000) {
    cur = payDebt(cur, cur.debt);
  }

  // Answer pending War Ultimatums & Commission Petitions
  if (cur.warfare?.pendingUltimatum) {
    cur = respondToUltimatum(cur, cur.day % 2 === 0 ? 'defy' : 'pay', 'player');
  }
  if (cur.syndicateWorld?.pendingPetition) {
    cur = voteOnMembershipPetition(cur, 'approve', 'player');
    telemetry.petitionsVoted += 1;
  }

  // Build combat crew + weapons for Cartel Warfare raids
  const g = normalizeGangState(cur.gang);
  if (g.enforcers < 6 && getSpendableWithChecking(cur) >= 14_000) {
    cur = gangAction(cur, 'hire_combat:soldiers', 'player');
  }
  if (g.enforcers >= 2 && g.arsenal.pistol_9mm.qty < 3 && getSpendableWithChecking(cur) >= 15_000) {
    cur = gangAction(cur, 'buy_weapon:pistol_9mm', 'player');
    cur = gangAction(cur, 'restock_ammo:pistol_9mm', 'player');
  }

  // Per-city Cartel Policy toggling
  if (cur.day % 15 === 0) {
    cur = setCityCartelPolicy(cur, cur.cityId, cur.day % 30 === 0 ? 'squeeze' : 'undercut');
    telemetry.cityPoliciesSet += 1;
  }

  // Sponsor a Rising Crew if wealthy
  if (getSpendableWithChecking(cur) >= 90_000 && cur.day % 21 === 0) {
    const sw = normalizeSyndicateWorldState(cur.syndicateWorld, cur.rivals, cur.difficulty);
    const openCrew = Object.values(sw.risingCrews).find((c) => !c.sponsorId);
    if (openCrew) {
      cur = sponsorRisingCrew(cur, openCrew.id, 'player');
      if (cur.syndicateWorld?.risingCrews[openCrew.id]?.sponsorId === 'player') {
        telemetry.crewsSponsored += 1;
      }
    }
  }

  // Lobby Dons to win Godfather Council, then issue Phase 5 Expanded Council 2.0 Decrees!
  if (cur.council.godfatherId !== 'player' && cur.rivals.length > 0 && cur.day % 8 === 0) {
    const unbribed = cur.rivals.find((r) => !r.bribedForElection);
    if (unbribed && getPocketCash(cur) >= 22_000) {
      cur = lobbyRival(cur, unbribed.id);
    }
  }
  if (
    cur.council.godfatherId === 'player' &&
    cur.day >= cur.council.decreeCooldownUntil &&
    getActiveCouncilDecrees(cur.council, cur.day).length < COUNCIL_V2_CONFIG.maxActiveDecrees &&
    getPocketCash(cur) >= 20_000
  ) {
    const beforeCnt = getActiveCouncilDecrees(cur.council, cur.day).length;
    const decKinds = ['market_embargo', 'price_floor', 'precursor_quota', 'customs_corridor', 'pax_mafiosa'] as const;
    const pickKind = decKinds[cur.day % decKinds.length];
    cur = issueExpandedCouncilDecree(
      cur,
      pickKind,
      { cityId: cur.cityId, commodityId: 'cocaine', category: 'pharma' },
      'player'
    );
    if (getActiveCouncilDecrees(cur.council, cur.day).length > beforeCnt) {
      telemetry.councilV2Decrees += 1;
    }
  }

  // Kinetic Cartel Warfare: Raid local rival facility (Smash & Grab or Loot & Burn), negotiate truce, or demand capitulation!
  const wf = normalizeWarfareState(cur.warfare);
  const sw = normalizeSyndicateWorldState(cur.syndicateWorld, cur.rivals, cur.difficulty);
  if (cur.day >= wf.raidCooldownUntil && getAvailableEnforcers(cur) >= 2 && cur.heat < 52) {
    let raided = false;
    for (const don of Object.values(sw.dons)) {
      const localSite = don.assets.find((a) => a.sealedDaysLeft <= 0 && canRaidFacilityLocally(cur, a.cityId));
      if (localSite) {
        const prevCd = wf.raidCooldownUntil;
        const mode = cur.day % 2 === 0 ? 'smash_grab' : 'loot_burn';
        cur = raidRivalFacility(cur, don.id, localSite.id, mode, 'player');
        if ((cur.warfare?.raidCooldownUntil ?? 1) > prevCd) {
          telemetry.warRaidsExecuted += 1;
        }
        raided = true;
        break;
      }
    }
    if (!raided) {
      const crippled = Object.values(sw.dons).find((d) => d.assets.filter((a) => a.sealedDaysLeft <= 0).length === 0);
      if (crippled) {
        cur = demandSyndicateCapitulation(cur, crippled.id, 'player');
      }
    }
  }
  if (cur.day % 11 === 0 && getSpendableWithChecking(cur) >= 45_000) {
    const warEnemy = cur.rivals.find((r) => isAtWar(cur.warfare, 'player', r.id, cur.day));
    if (warEnemy) {
      cur = negotiateWarTruce(cur, warEnemy.id, 'player');
    }
  }

  // Standard arbitrage & travel (periodically visit a rival's local facility city to trigger kinetic warfare!)
  const allowIntl = nw >= 25_000 && getSpendableWithChecking(cur) >= 12_000;
  if (cur.heat < 50) {
    cur = buyInventorySmart(cur, 0.94, allowIntl ? 6_000 : 0, allowIntl);
  }
  const hasCargo = getCargoUsed(cur.inventory) > 0;
  const targetId = hasCargo
    ? pickBestSellCity(cur, allowIntl, false)
    : cur.day % 9 === 0
    ? 'local_docks'
    : pickBestSourceCity(cur, allowIntl);
  const wantBribe = Boolean(
    targetId && doesCustomsBribeApply(cur, targetId) && calculateCustomsRisk(cur, targetId, false) >= 0.35
  );
  return safeTravelOrStay(cur, targetId, wantBribe).nextState;
}

function stepProfileTurn(
  state: GameState,
  profile: BotProfile,
  difficulty: DifficultyLevel,
  seed: number,
  ctx: RunContext,
  telemetry: ExploitTelemetry,
  collector: AnomalyCollector
): GameState {
  if (profile === 'safehouse_exploit') {
    return stepSafehouseExploitProfile(state, difficulty, seed, ctx, telemetry, collector);
  }
  if (profile === 'three_pillar_shadow') {
    return stepThreePillarShadowProfile(state, difficulty, telemetry);
  }
  if (profile === 'industrial_assets_stress') {
    return stepIndustrialAssetsStressProfile(state, difficulty, telemetry);
  }
  if (profile === 'cartel_war_domination') {
    return stepCartelWarDominationProfile(state, difficulty, telemetry);
  }

  let cur = state;
  const diff = DIFFICULTY_CONFIGS[difficulty];
  const nw = calculateNetWorth(cur, 'player');
  const gang = normalizeGangState(cur.gang);

  // Recovery on Easy/Medium so standard bots don't needlessly starve before testing mid/late game
  if (getPocketCash(cur) < 500 && getCargoUsed(cur.inventory) === 0 && diff.allowStreetHustle && !cur.hustledToday) {
    cur = doStreetHustle(cur);
  }

  // 1. Collect from existing production assets & buy precursors
  for (const asset of cur.assets) {
    if (asset.cityId === cur.cityId && asset.storedQty > 0) {
      cur = collectAssetOutput(cur, asset.id);
    }
  }
  if (
    (cur.cityId === 'mumbai' || cur.cityId === 'rotterdam' || cur.cityId === 'local_docks') &&
    (cur.precursors ?? 0) < 20 &&
    getPocketCash(cur) > 25_000
  ) {
    cur = buyPrecursors(cur, 10);
  }

  // 2. Sell inventory
  cur = sellInventorySmart(cur, cur.heat >= 70 ? 0.95 : 1.12);

  // 3. Banking, Offshore, CDs, Bonds, Stash Houses, Assets & Council
  if (cur.suspicion < 45 && cur.dirtyCash > 8_000) {
    cur = launderMoney(cur, Math.min(cur.dirtyCash - 3_000, 35_000));
  }

  if (profile === 'bank_stash_tycoon' || profile === 'balanced_empire') {
    if (cur.cleanCash > 20_000) {
      cur = depositChecking(cur, Math.floor(cur.cleanCash * 0.6));
    }
    if (cur.bank.checking > 65_000 && cur.bank.cds.length < 2) {
      cur = openCD(cur, 20_000, 30);
    }
    if (cur.bank.checking > 75_000 && cur.bank.bonds.length < 2) {
      cur = buyBond(cur, cur.day % 2 === 0 ? 'gov' : 'corp', 15_000);
    }
    if (!cur.bank.offshoreUnlocked && cur.bank.checking >= 85_000) {
      cur = unlockOffshore(cur);
    }
    if (cur.bank.offshoreUnlocked && cur.bank.checking > 50_000 && cur.day % 10 === 0) {
      cur = depositOffshore(cur, 15_000);
    }

    // Stash House + Drip + Wholesale
    const house = cur.stashHouses?.[cur.cityId];
    const stashCost = getStashOpenOrUpgradeCost(cur.cityId, house?.level ?? 0);
    if ((!house || house.level < 2) && getPocketCash(cur) > stashCost + 35_000 && nw > 70_000) {
      cur = openOrUpgradeStashHouse(cur);
    }
    if (cur.stashHouses?.[cur.cityId]) {
      const cheap = getBestBuyCandidates(cur, false)[0];
      if (cheap && cheap.ratio < 0.85 && cur.dirtyCash > cheap.effUnit * 5 + 5_000) {
        cur = hoardMarketToStash(cur, cheap.c.id, Math.min(5, cheap.entry.stock));
        const stItem = cur.stashHouses?.[cur.cityId]?.items?.[cheap.c.id];
        if (stItem && !stItem.dripEnabled) {
          cur = toggleStashDrip(cur, cheap.c.id);
        }
      }
      if (cur.day % 9 === 0) {
        cur = setCartelPolicy(cur, profile === 'bank_stash_tycoon' ? 'squeeze' : 'balanced');
      }
      const firstInv = Object.entries(cur.inventory).find(([, v]) => v.qty >= 6);
      if (firstInv) {
        cur = depositCargoToStash(cur, firstInv[0], 3);
      }
      const myListings = (cur.wholesaleListings || []).filter((w) => w.sellerId === 'player');
      const stEntry = Object.entries(cur.stashHouses[cur.cityId].items).find(([, v]) => v.qty >= 5);
      if (myListings.length < 2 && stEntry) {
        cur = postWholesaleListing(cur, stEntry[0], 3, 'market', true, 'player');
      }
    }

    // Build & upgrade Production Assets
    if (cur.assets.length < getMaxAssets(cur.frontLevel) && cur.assets.length < 2) {
      const bp = ASSET_BLUEPRINTS.find(
        (b) =>
          cur.frontLevel >= b.unlockFrontLevel &&
          nw >= b.unlockNetWorth &&
          (!b.agricultural || b.idealCities.includes(cur.cityId)) &&
          getPocketCash(cur) >= b.baseCapEx + 35_000
      );
      if (bp) {
        cur = buildAsset(cur, bp.id, cur.cityId, 'player');
      }
    }
    if (cur.assets.length > 0 && cur.day % 15 === 0) {
      const a0 = cur.assets[0];
      const upCost = getAssetUpgradeCost(a0);
      if (a0.tier < 3 && getPocketCash(cur) >= upCost + 35_000) {
        cur = upgradeAsset(cur, a0.id, 'player');
      }
      if (cur.frontLevel >= 3 && a0.method !== 'shell_cover') {
        cur = setAssetMethod(cur, a0.id, 'shell_cover');
      }
    }

    // Council Lobbying & Godfather Decrees
    if (cur.rivals.length > 0 && cur.day % 14 === 0 && cur.dirtyCash > 30_000) {
      cur = lobbyRival(cur, cur.rivals[0].id, 'player');
    }
    if (cur.council.godfatherId === 'player' && cur.day >= cur.council.decreeCooldownUntil) {
      cur = issueGodfatherDecree(cur, 'bribe_precinct', undefined, 'player');
    }
  }

  // 4. Aggressive Stress Profile
  if (profile === 'aggressive_fbi_stress') {
    if (getLoanSharkStatus(cur).eligible && cur.debt < 6000) {
      cur = takeEmergencyLoan(cur);
    }
    if (cur.gang.armoryLevel !== undefined && cur.gang.armoryLevel < 2) {
      const armCost = ARMORY_UPGRADES[cur.gang.armoryLevel + 1]?.cost ?? 9999999;
      if (getPocketCash(cur) >= armCost + 12_000) {
        cur = gangAction(cur, 'upgrade_armory', 'player');
      }
    }
    if (cur.gang.ammoDepotLevel !== undefined && cur.gang.ammoDepotLevel < 2) {
      const depCost = AMMO_DEPOT_UPGRADES[cur.gang.ammoDepotLevel + 1]?.cost ?? 9999999;
      if (getPocketCash(cur) >= depCost + 12_000) {
        cur = gangAction(cur, 'upgrade_ammo_depot', 'player');
      }
    }
    if (gang.enforcers < 4 && getPocketCash(cur) >= 18_000) {
      cur = gangAction(cur, 'hire_combat:soldiers', 'player');
    }
    if (gang.enforcers >= 1 && (gang.arsenal?.pistol_9mm?.qty ?? 0) < 2 && cur.dirtyCash >= 5000) {
      cur = gangAction(cur, 'buy_weapon:pistol_9mm', 'player');
      cur = gangAction(cur, 'restock_ammo:pistol_9mm', 'player');
    }
    if (cur.day % 11 === 0) {
      cur = gangAction(cur, 'maintain_all_weapons', 'player');
    }
    if (cur.day === 40 && Object.keys(cur.inventory).length > 0) {
      const firstCid = Object.keys(cur.inventory)[0];
      cur = dumpCargo(cur, firstCid, 1, 'player');
    }
    if (cur.day === 65 && cur.cargoLevel >= 1) {
      cur = downgradeCargo(cur);
    }
    if (cur.day === 70 && cur.frontLevel >= 1 && cur.assets.length === 0) {
      cur = downgradeFront(cur);
    }
    if (cur.stashHouses?.[cur.cityId]) {
      const stCid = Object.keys(cur.stashHouses[cur.cityId].items)[0];
      if (stCid && cur.day % 17 === 0) {
        cur = peakDumpStash(cur, stCid, 'player');
      }
    }
  }

  // 5. Debt repayment, Front/Cargo upgrades & Heat Ops
  const liquid = getTotalLiquidAndBank(cur);
  if (cur.debt > 0 && cur.heat < 60 && liquid > 18_000) {
    if (getPocketCash(cur) < 8_000 && cur.bank.checking > 10_000) {
      cur = withdrawChecking(cur, 8_000);
    }
    cur = payDebt(cur, Math.min(cur.debt, 6_000));
  }

  const nextFront = FRONT_UPGRADES[cur.frontLevel + 1];
  if (nextFront && getPocketCash(cur) >= nextFront.cost + 20_000) {
    cur = upgradeFront(cur);
  }
  const nextCargo = CARGO_UPGRADES[cur.cargoLevel + 1];
  if (nextCargo && getPocketCash(cur) >= nextCargo.cost + 15_000) {
    cur = upgradeCargo(cur);
  }

  const g2 = normalizeGangState(cur.gang);
  if (!g2.hasSafeHouse && getPocketCash(cur) >= 58_000) {
    cur = gangAction(cur, 'buy_safehouse', 'player');
  }
  if (!g2.hasLawyer && getPocketCash(cur) >= 75_000) {
    cur = gangAction(cur, 'hire_lawyer', 'player');
  }

  const ops = getHeatOpsStatus(cur, 'player');
  if (cur.heat >= 72) {
    if (ops.dossierEligible) cur = burnFederalDossier(cur, 'player');
    else if (ops.scapegoatEligible && cur.heat >= 84) cur = executePreemptiveScapegoat(cur, 'player');
    else if (ops.goDarkEligible) cur = activateGoDark(cur, 'player');
  }

  // 6. Buy arbitrage cargo & travel safely (bootstrap locally first until $25K)
  const allowIntl = nw >= 25_000 && getSpendableWithChecking(cur) >= 12_000;
  if (cur.heat < 68) {
    const reserve = allowIntl ? 6_000 : 0;
    cur = buyInventorySmart(cur, 0.94, reserve, allowIntl);
  }

  const hasCargo = getCargoUsed(cur.inventory) > 0;
  let targetId: string | undefined;
  if (profile === 'bank_stash_tycoon' && !hasCargo && allowIntl && cur.day % 12 === 0 && nw >= 70_000) {
    targetId = cur.cityId === 'cayman' ? 'zurich' : 'cayman';
  } else if (hasCargo) {
    targetId = pickBestSellCity(cur, allowIntl, false);
  } else {
    targetId = pickBestSourceCity(cur, allowIntl);
  }

  const wantBribe = Boolean(
    targetId &&
      doesCustomsBribeApply(cur, targetId) &&
      calculateCustomsRisk(cur, targetId, false) >= 0.35
  );

  cur = safeTravelOrStay(cur, targetId, wantBribe).nextState;
  return cur;
}

function executeSingleRun(
  profile: BotProfile,
  difficulty: DifficultyLevel,
  seed: number,
  maxDays: number,
  collector: AnomalyCollector
): RunReport {
  let state = createInitialState('endless', seed, difficulty, profile === 'cartel_war_domination' ? 'domination' : 'tycoon');
  let peakNetWorth = calculateNetWorth(state, 'player');
  let peakHeat = state.heat;
  let stalledTicks = 0;
  let zombieDays = 0;
  let anomaliesCount = 0;
  const ctx: RunContext = { sourceCampDays: 0 };

  const telemetry: ExploitTelemetry = {
    bribeTrips: 0,
    trivialBribeTrips: 0,
    bribePctSum: 0,
    lowestBribePct: 999,
    peakCargoProfitSmuggled: 0,
    goDarkTotalUses: 0,
    goDarkAt90Plus: 0,
    goDarkFbiDodges: 0,
    goDarkFbiHits: 0,
    goDarkPoliceHits: 0,
    customsIntercepts: 0,
    customsSafeTrips: 0,
    nightlyFbiRaids: 0,
    nightlyPoliceRaids: 0,
    kompromatGathered: 0,
    blackmailsExecuted: 0,
    directThreatsExecuted: 0,
    mafiaDiplomacyOps: 0,
    bulkTendersCompleted: 0,
    assetsBuilt: 0,
    assetsCollected: 0,
    assetsLiquidated: 0,
    warRaidsExecuted: 0,
    petitionsVoted: 0,
    crewsSponsored: 0,
    councilV2Decrees: 0,
    cityPoliciesSet: 0,
  };

  while (!state.gameOver && state.day <= maxDays) {
    const prevDay = state.day;
    const prevPrng = state.prngState;

    state = resolveAllPendingCrises(state, profile, telemetry);
    if (state.gameOver) break;

    state = stepProfileTurn(state, profile, difficulty, seed, ctx, telemetry, collector);
    state = resolveAllPendingCrises(state, profile, telemetry);

    anomaliesCount += checkStateInvariants(
      state,
      prevDay,
      prevPrng,
      profile,
      difficulty,
      seed,
      collector
    );

    // True Softlock / Day stall detection
    if (!state.gameOver && state.day === prevDay) {
      stalledTicks += 1;
      if (stalledTicks >= 4) {
        anomaliesCount += 1;
        collector.add({
          code: 'DAY_STALL_OR_SOFTLOCK',
          severity: 'P0_BUG',
          profile,
          difficulty,
          seed,
          day: state.day,
          detail: `Day stalled at D${state.day} for ${stalledTicks} consecutive turns (raid=${Boolean(state.activeRaid)}, trial=${Boolean(state.activeTrial)}, election=${Boolean(state.council?.electionPending)})`,
        });
        break;
      }
    } else {
      stalledTicks = 0;
    }

    // Periodic Save Export/Import roundtrip integrity verification (FIXED: reads parsed.envelope.state)
    if (
      state.day > prevDay &&
      state.day % 45 === 0 &&
      !state.activeRaid &&
      !state.activeTrial &&
      !state.council?.electionPending
    ) {
      const env = buildSaveEnvelope(state, 'audit', `Audit D${state.day}`, false);
      const raw = serializeSaveFile(env);
      const parsed = parseAndValidateSaveFile(raw);
      const restored = parsed.envelope?.state;
      if (!parsed.ok || !restored || restored.day !== state.day || restored.cityId !== state.cityId) {
        anomaliesCount += 1;
        collector.add({
          code: 'SAVE_ROUNDTRIP_CORRUPTION',
          severity: 'P0_BUG',
          profile,
          difficulty,
          seed,
          day: state.day,
          detail: `Save roundtrip failed: ${parsed.errorEn || `day ${restored?.day} != ${state.day}`}`,
        });
      }
    }

    const nw = calculateNetWorth(state, 'player');
    if (nw > peakNetWorth) peakNetWorth = nw;
    if (state.heat > peakHeat) peakHeat = state.heat;

    // True Inescapable Bankruptcy Zombie check (zero cash, zero cargo, zero assets/gear, AND no Hustle / no eligible Loan Shark)
    const diffCfg = DIFFICULTY_CONFIGS[difficulty];
    const hasNoRecovery = !diffCfg.allowStreetHustle && !getLoanSharkStatus(state).eligible;
    const zGang = normalizeGangState(state.gang);
    const hasLiquidatableGear =
      zGang.armoryLevel > 0 ||
      zGang.ammoDepotLevel > 0 ||
      zGang.hasSafeHouse ||
      zGang.hasEscapeVehicle ||
      getTotalArsenalWeapons(zGang.arsenal) > 0 ||
      getTotalArsenalAmmo(zGang.arsenal) > 0 ||
      (state.precursors ?? 0) > 0;
    if (
      hasNoRecovery &&
      nw < -5000 &&
      getTotalLiquidAndBank(state) === 0 &&
      getCargoUsed(state.inventory) === 0 &&
      state.assets.length === 0 &&
      state.frontLevel === 0 &&
      state.cargoLevel === 0 &&
      !hasLiquidatableGear &&
      !state.gameOver
    ) {
      zombieDays += 1;
      if (zombieDays >= 6) {
        anomaliesCount += 1;
        collector.add({
          code: 'BANKRUPTCY_ZOMBIE',
          severity: 'P1_BUG',
          profile,
          difficulty,
          seed,
          day: state.day,
          detail: `True inescapable bankruptcy persisted ${zombieDays}d (NW=$${nw.toLocaleString()}, debt=$${state.debt.toLocaleString()}, allowHustle=false, loanEligible=false)`,
        });
        zombieDays = 0;
      }
    } else {
      zombieDays = 0;
    }
  }

  const finalNw = calculateNetWorth(state, 'player');
  return {
    profile,
    difficulty,
    seed,
    daysPlayed: state.day,
    finalNetWorth: finalNw,
    peakNetWorth,
    peakHeat,
    finalRank: state.reputation?.rank ?? 1,
    gameOver: state.gameOver,
    endReason: state.gameOver ? state.endReasonEn || 'Game Over' : `Survived ${maxDays}d`,
    crisesCount: computeEmpireAnalytics(state).totalCrises,
    anomaliesCount,
    telemetry,
  };
}

function main() {
  const runsPerPair = parseNumArg('runs', 2);
  const maxDays = parseNumArg('days', 365);
  const baseSeed = parseNumArg('seed', 20261201);
  const profileArg = parseStrArg('profile');
  const diffArg = parseStrArg('difficulty');
  const strictMode = process.argv.includes('--strict');

  const profiles = profileArg
    ? ALL_PROFILES.filter((p) => p === profileArg)
    : ALL_PROFILES;
  const difficulties = diffArg
    ? ALL_DIFFICULTIES.filter((d) => d === diffArg)
    : ALL_DIFFICULTIES;

  if (profiles.length === 0) {
    console.error(`Unknown --profile=${profileArg}. Valid: ${ALL_PROFILES.join(', ')}`);
    process.exit(1);
  }
  if (difficulties.length === 0) {
    console.error(`Unknown --difficulty=${diffArg}. Valid: ${ALL_DIFFICULTIES.join(', ')}`);
    process.exit(1);
  }

  const totalRuns = profiles.length * difficulties.length * runsPerPair;
  console.log('======================================================================');
  console.log('  BLACK LEDGER — AUTOMATED ANOMALY, BUG & EXPLOIT HUNTER (v5)');
  console.log(
    `  Profiles: ${profiles.join(', ')} | Difficulties: ${difficulties.join(', ')}`
  );
  console.log(
    `  Runs: ${totalRuns} (${runsPerPair}/pair) | Max Days/Run: ${maxDays} | Base Seed: ${baseSeed}`
  );
  console.log('======================================================================\n');

  const startedAt = Date.now();
  const collector = new AnomalyCollector();
  const reports: RunReport[] = [];

  let runIdx = 0;
  for (const profile of profiles) {
    for (const difficulty of difficulties) {
      for (let r = 0; r < runsPerPair; r++) {
        runIdx += 1;
        const seed = baseSeed + runIdx * 97;
        const rep = executeSingleRun(profile, difficulty, seed, maxDays, collector);
        reports.push(rep);
        const tag = rep.anomaliesCount > 0 ? `[!${rep.anomaliesCount}]` : '[OK]';
        console.log(
          `${tag} ${profile.padEnd(24)} | ${difficulty.padEnd(9)} | seed=${seed} | D${String(rep.daysPlayed).padStart(3)} | NW=$${rep.finalNetWorth.toLocaleString().padStart(12)} | PeakNW=$${rep.peakNetWorth.toLocaleString().padStart(12)} | R${String(rep.finalRank).padEnd(2)} | Heat=${rep.peakHeat.toFixed(0).padStart(3)}% | Crises=${String(rep.crisesCount).padStart(3)} | ${rep.endReason}`
        );
      }
    }
  }

  const elapsedMs = Date.now() - startedAt;
  console.log('\n======================================================================');
  console.log(`  SUMMARY (${reports.length} runs completed in ${(elapsedMs / 1000).toFixed(2)}s)`);
  console.log('======================================================================');

  const exploitRuns = reports.filter((r) => r.profile === 'safehouse_exploit');
  if (exploitRuns.length > 0) {
    const totBribeTrips = exploitRuns.reduce((a, r) => a + r.telemetry.bribeTrips, 0);
    const totTrivial = exploitRuns.reduce((a, r) => a + r.telemetry.trivialBribeTrips, 0);
    const avgBribePct =
      totBribeTrips > 0
        ? exploitRuns.reduce((a, r) => a + r.telemetry.bribePctSum, 0) / totBribeTrips
        : 0;
    const minBribePct = Math.min(...exploitRuns.map((r) => r.telemetry.lowestBribePct));
    const peakProfit = Math.max(...exploitRuns.map((r) => r.telemetry.peakCargoProfitSmuggled));
    const totGoDark = exploitRuns.reduce((a, r) => a + r.telemetry.goDarkTotalUses, 0);
    const totGoDark90 = exploitRuns.reduce((a, r) => a + r.telemetry.goDarkAt90Plus, 0);
    const totDodges = exploitRuns.reduce((a, r) => a + r.telemetry.goDarkFbiDodges, 0);
    const totFbiHits = exploitRuns.reduce((a, r) => a + r.telemetry.goDarkFbiHits, 0);
    const totPoliceHits = exploitRuns.reduce((a, r) => a + r.telemetry.goDarkPoliceHits, 0);
    const totIntercepts = exploitRuns.reduce((a, r) => a + r.telemetry.customsIntercepts, 0);
    const totSafeTrips = exploitRuns.reduce((a, r) => a + r.telemetry.customsSafeTrips, 0);

    console.log('\n[EXPLOIT TELEMETRY — Safe House + +7d + Cheap Bribe Loop]');
    console.log(
      `  Bribed High-Value Trips : ${totBribeTrips} | Trivial (<1.5% profit): ${totTrivial} | Avg: ${totBribeTrips > 0 ? `${avgBribePct.toFixed(2)}%` : 'N/A'} | Lowest: ${minBribePct < 999 ? `${minBribePct.toFixed(3)}%` : 'N/A'}`
    );
    console.log(
      `  Peak Single Cargo Profit: $${Math.round(peakProfit).toLocaleString()} | Customs Safe vs Caught: ${totSafeTrips} safe / ${totIntercepts} caught`
    );
    console.log(
      `  Go Dark Total Uses      : ${totGoDark} | At 90%+ Heat: ${totGoDark90} -> 0-FBI Dodges: ${totDodges} | FBI Hits: ${totFbiHits} | Police Hits: ${totPoliceHits}`
    );
  }

  const totKomp = reports.reduce((a, r) => a + r.telemetry.kompromatGathered, 0);
  const totBm = reports.reduce((a, r) => a + r.telemetry.blackmailsExecuted, 0);
  const totThr = reports.reduce((a, r) => a + r.telemetry.directThreatsExecuted, 0);
  const totMafia = reports.reduce((a, r) => a + r.telemetry.mafiaDiplomacyOps, 0);
  const totBulk = reports.reduce((a, r) => a + r.telemetry.bulkTendersCompleted, 0);
  const totABuilt = reports.reduce((a, r) => a + r.telemetry.assetsBuilt, 0);
  const totAColl = reports.reduce((a, r) => a + r.telemetry.assetsCollected, 0);
  const totALiq = reports.reduce((a, r) => a + r.telemetry.assetsLiquidated, 0);
  const totWarRaids = reports.reduce((a, r) => a + r.telemetry.warRaidsExecuted, 0);
  const totPetitions = reports.reduce((a, r) => a + r.telemetry.petitionsVoted, 0);
  const totSponsored = reports.reduce((a, r) => a + r.telemetry.crewsSponsored, 0);
  const totDecreesV2 = reports.reduce((a, r) => a + r.telemetry.councilV2Decrees, 0);
  const totPolicies = reports.reduce((a, r) => a + r.telemetry.cityPoliciesSet, 0);
  if (totKomp + totBm + totThr + totMafia + totBulk + totABuilt + totWarRaids > 0) {
    console.log('\n[3-PILLAR, ASSETS & BLACK LEDGER 2.0 COVERAGE TELEMETRY]');
    console.log(
      `  Law & Mafia Ops  : Kompromat=${totKomp} | Blackmails=${totBm} | Threats=${totThr} | Mafia Diplomacy=${totMafia} | Bulk Tenders=${totBulk}`
    );
    console.log(
      `  Production Assets: Built=${totABuilt} | Batches Collected=${totAColl} | Liquidated=${totALiq}`
    );
    console.log(
      `  Black Ledger 2.0 : War Raids=${totWarRaids} | Petitions Voted=${totPetitions} | Crews Sponsored=${totSponsored} | Council 2.0 Decrees=${totDecreesV2} | City Policies=${totPolicies}`
    );
  }

  const counts = collector.getCodeCounts();
  let hasBlockingBug = false;
  if (counts.size === 0) {
    console.log('\n  [CLEAN] ZERO engine bugs, ZERO NaNs, ZERO desyncs, ZERO anomalies detected!');
  } else {
    console.log(`\n[ANOMALIES DETECTED — Total Hits: ${collector.totalHits} across ${counts.size} categories]`);
    const samples = collector.getSamples();
    for (const [code, count] of counts.entries()) {
      const first = samples.find((s) => s.code === code);
      if (first?.severity === 'P0_BUG' || first?.severity === 'P1_BUG') {
        hasBlockingBug = true;
      }
      console.log(`  - ${first?.severity ?? 'INFO'} | ${code}: ${count} hit(s)`);
      for (const s of samples.filter((x) => x.code === code).slice(0, 3)) {
        console.log(
          `      • [${s.profile}/${s.difficulty}/seed=${s.seed}/D${s.day}] ${s.detail}`
        );
      }
    }
  }

  console.log('\nDone.');
  if (strictMode && hasBlockingBug) {
    process.exit(1);
  }
}

main();
