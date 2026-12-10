import { CITIES, CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { ASSET_BLUEPRINT_MAP, ASSET_TIERS } from '../data/assets';
import { COMMODITIES } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  AMMO_DEPOT_UPGRADES,
  ARMORY_UPGRADES,
  BANK_CONSTANTS,
  CARGO_UPGRADES,
  COMBAT_RANK_MAP,
  FRONT_UPGRADES,
  RUNNER_RANK_MAP,
  WEAPON_CATALOG,
  createDefaultGangState,
  getActiveRaidDeterrence,
  getGangDailyWages,
  getMaxEnforcers,
  getMaxRunners,
  getTotalArsenalAmmo,
  getTotalArsenalWeapons,
  normalizeGangState,
} from '../data/upgrades';
import {
  AssetTypeId,
  CombatRankId,
  DifficultyLevel,
  GameMode,
  GameState,
  GlobalMapEvent,
  LawAgencyId,
  LegalCase,
  LeverageTier,
  MapEventKind,
  MarketItemStatus,
  ProductionAsset,
  RunnerRankId,
  UnderworldAlignmentTier,
  WantedStars,
} from './types';
import { advanceDays, appendLog, isBankrupt } from './turnProcessor';
import { generateCityPrices, getCargoCapacity, getCargoUsed, getNetWorth } from './market';
import { adjustCityThirst } from './economy';
import {
  createRaidEncounter,
  getActiveFirepower,
  getEscapeChance,
} from './combat';
import { getAssetDailyOpEx, getAssetMaxStorage, normalizeProductionAssets } from './assets';

import { clampLegitimacy } from './councilDecrees';
import { applyMarketShareGain } from './monopoly';
import { normalizeWarfareState } from './warfare';
import { HEAT_OPS_CONFIG, getEffectiveGoDarkDailyCool, getPlayerHeatFloor, isLayingLow, normalizeHeatOpsState } from './heatOps';
import {
  UNIDENTIFIED_WP_CAP,
  WANTED_MAX_POINTS,
  getAgencySuppression,
  getPlayerWantedStars,
  normalizeWantedState,
} from './wanted';
import {
  UNDERWORLD_REP_MAX,
  UNDERWORLD_REP_MIN,
  getPlayerUnderworldAlignment,
  normalizeUnderworldRepState,
} from './underworld';
import { estimateConvoyEscortFp, normalizeBulkMarketState, refreshBulkTenders } from './bulkMarket';
import { normalizeLedgerState } from './ledger';
import { normalizeLoanSharkState } from './loanShark';
import { normalizeMapEvents } from './worldEvents';
import { computeOperationalAlerts } from './alerts';
import {
  awardReputation,
  normalizeReputationState,
  penalizeReputation,
  reconcileReputationRank,
} from './reputation';

export type SandboxPolicy = 'open' | 'host_gm';

export type SandboxPresetId =
  | 'bankrupt_recovery'
  | 'mid_cartel'
  | 'fbi_most_wanted'
  | 'endgame_tycoon';

export type SandboxAction =
  | {
      kind: 'set_wallets';
      dirtyCash?: number;
      cleanCash?: number;
      checking?: number;
      offshore?: number;
      offshoreUnlocked?: boolean;
      debt?: number;
      precursors?: number;
    }
  | { kind: 'add_cash'; dirty?: number; clean?: number; checking?: number; offshore?: number; debt?: number; precursors?: number }
  | {
      kind: 'set_stats';
      heat?: number;
      suspicion?: number;
      loyalty?: number;
      frontLevel?: number;
      cargoLevel?: number;
    }
  | { kind: 'teleport'; cityId: string }
  | { kind: 'spawn_cargo'; commodityId: string; qty: number; purity: number }
  | { kind: 'remove_cargo'; commodityId: string; qty: number }
  | { kind: 'clear_cargo' }
  | { kind: 'fast_forward'; days: number }
  | { kind: 'jump_election_eve' }
  | { kind: 'trigger_raid'; agency: 'police' | 'fbi' }
  | { kind: 'trigger_trial'; agency: 'police' | 'fbi' }
  | { kind: 'trigger_audit' }
  | { kind: 'trigger_election_now' }
  | { kind: 'clear_crises' }
  | {
      kind: 'set_market_item';
      commodityId: string;
      status?: MarketItemStatus;
      thirst?: number;
      saturation?: number;
    }
  | { kind: 'clear_route_heat' }
  | { kind: 'max_gang_gear' }
  | { kind: 'reset_gang_gear' }
  | {
      kind: 'adjust_gang';
      armoryDelta?: number;
      ammoDepotDelta?: number;
      enforcerTierDelta?: number;
      runnerTierDelta?: number;
      combatRank?: { id: CombatRankId; delta: number };
      runnerRank?: { id: RunnerRankId; delta: number };
    }
  | { kind: 'spawn_asset'; typeId: AssetTypeId; tier: number; cityId?: string }
  | { kind: 'remove_last_asset' }
  | { kind: 'clear_assets' }
  | { kind: 'fill_assets_storage' }
  | { kind: 'heat_assets'; assetHeat: number }
  | { kind: 'adjust_assets_heat'; delta: number }
  | { kind: 'become_godfather'; actorId?: string; actorName?: string }
  | { kind: 'reset_decree_cooldown' }
  | { kind: 'add_rp'; amount: number }
  | { kind: 'clear_snitch' }
  | { kind: 'set_wanted'; points?: number; identified?: boolean; clearCooldowns?: boolean }
  | { kind: 'spawn_kompromat'; agency: LawAgencyId; tier: LeverageTier }
  | { kind: 'set_underworld_rep'; score: number; clearCooldowns?: boolean }
  | { kind: 'refresh_bulk_tenders' }
  | { kind: 'set_game_mode'; gameMode: GameMode }
  | { kind: 'boost_local_monopoly'; commodityId?: string; delta?: number }
  | { kind: 'set_council_legitimacy'; legitimacy: number }
  | { kind: 'spawn_war_ultimatum' }
  | { kind: 'clear_warfare_cooldowns' }
  | { kind: 'set_difficulty'; difficulty: DifficultyLevel }
  | { kind: 'set_prng_seed'; seed: number }
  | { kind: 'spawn_map_event'; eventKind: MapEventKind; cityId: string; durationDays?: number }
  | { kind: 'clear_map_events' }
  | { kind: 'trigger_debt_collector' }
  | { kind: 'spawn_bank_investments' }
  | { kind: 'set_weapons_state'; condition?: number; ammoMode?: 'empty' | 'full' }
  | { kind: 'set_assets_storage_pct'; pct: number }
  | { kind: 'adjust_all_rivals_relation'; relation: number }
  | { kind: 'reset_all_cooldowns' }
  | { kind: 'trigger_alert_stress_test' }
  | { kind: 'apply_preset'; presetId: SandboxPresetId }
  | { kind: 'load_snapshot'; snapshot: GameState };

export interface SandboxDiagnosticCheck {
  id: string;
  ok: boolean;
  severity: 'pass' | 'warn' | 'fail';
  labelAr: string;
  labelEn: string;
  detailAr: string;
  detailEn: string;
}

export interface SandboxDiagnosticsReport {
  passedCount: number;
  warnCount: number;
  failedCount: number;
  totalChecks: number;
  activeAlertsCount: number;
  dangerAlertsCount: number;
  checks: SandboxDiagnosticCheck[];
}

export interface SandboxDryRunResult {
  daysRequested: number;
  daysSimulated: number;
  startDay: number;
  endDay: number;
  startNetWorth: number;
  endNetWorth: number;
  netWorthDelta: number;
  endCashAndBank: number;
  endDebt: number;
  endHeat: number;
  endSuspicion: number;
  raidsTriggered: number;
  trialsTriggered: number;
  auditsTriggered: number;
  bankrupt: boolean;
  victory: boolean;
  gameOver: boolean;
  endReasonAr: string;
  endReasonEn: string;
  alertsAtEnd: number;
  failedInvariants: number;
}

export interface MathXRayData {
  netWorth: number;
  dailyUpkeepTotal: number;
  dailyFrontIncome: number;
  netDailyCashflow: number;
  dailyHeatDecay: number;
  heatFloor: number;
  tonightRaidProbPct: number;
  activeFirepower: number;
  escapePolicePct: number;
  escapeFbiPct: number;
  wantedPoints: number;
  wantedStars: WantedStars;
  wantedIdentified: boolean;
  underworldScore: number;
  underworldTier: UnderworldAlignmentTier;
  convoyEscortFp: number;
  prngState: number;
  seed: number;
  topRoutes: { route: string; heat: number }[];
  thirstHotspots: { cityId: string; commodityId: string; thirst: number }[];
}

export function computeMathXRay(state: GameState, actorId: string = 'player'): MathXRayData {
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const front = FRONT_UPGRADES[state.frontLevel];
  const cargo = CARGO_UPGRADES[state.cargoLevel];
  const gangWages = getGangDailyWages(state.gang);

  const layingLow = isLayingLow(state);
  const assetOpEx = layingLow
    ? 0
    : (state.assets || []).reduce(
        (sum, a) => sum + (a.sealedDaysLeft > 0 ? 0 : getAssetDailyOpEx(a, state.assets)),
        0
      );
  const stashUpkeep = Object.values(state.stashHouses || {}).reduce(
    (sum, h) => sum + (h.dailyUpkeep || 0),
    0
  );
  const hideoutUpkeep = layingLow ? HEAT_OPS_CONFIG.goDarkDailyUpkeep : 0;

  const dailyUpkeepTotal =
    Math.round((front.dailyUpkeep + cargo.dailyUpkeep + gangWages) * diff.upkeepMult) +
    hideoutUpkeep +
    assetOpEx +
    stashUpkeep;
  const dailyFrontIncome = front.passiveIncome;
  const netDailyCashflow = dailyFrontIncome - dailyUpkeepTotal;

  const netWorth = getNetWorth(state, actorId);
  const heatFloor = getPlayerHeatFloor(state, actorId);

  const cityHeatBonus = CITY_MAP[state.cityId]?.traits?.heatDecayBonus ?? 0;
  const goDarkCool = layingLow ? getEffectiveGoDarkDailyCool(state) : 0;
  const bonusCool =
    front.heatDecayBonus +
    (state.gang.hasLawyer ? 1.5 : 0) +
    (state.council.godfatherId === actorId ? 1.2 : 0) +
    cityHeatBonus +
    goDarkCool;
  const dailyHeatDecay = Number((2.0 + bonusCool * diff.heatCoolMult).toFixed(1));

  const activeFirepower = getActiveFirepower(state);
  let tonightRaidProbPct = 0;
  const isFbiThreat = state.heat >= 76 || getPlayerWantedStars(state) >= 3;
  const hasRaidImmunity =
    state.day < (state.raidImmunityUntilDay ?? 0) ||
    (!isFbiThreat && state.day < (state.policeRaidImmunityUntilDay ?? 0));
  if (state.heat >= diff.raidHeatThreshold && !hasRaidImmunity) {
    const baseProb =
      state.heat >= 85 ? 0.36 : state.heat >= 70 ? 0.22 : state.heat >= 55 ? 0.13 : 0.08;
    const deterrenceMult = isFbiThreat ? 1 : 1 - getActiveRaidDeterrence(activeFirepower);
    const moleSupp = getAgencySuppression(state, isFbiThreat ? 'fbi' : 'local_pd');
    const rawProb = Math.min(
      0.65,
      baseProb * diff.raidProbMult * deterrenceMult * (1 - moleSupp)
    );
    const hideMult =
      state.heat >= 80 ? HEAT_OPS_CONFIG.goDarkManhuntRaidMult : HEAT_OPS_CONFIG.goDarkRaidMult;
    const effProb = layingLow ? rawProb * hideMult : rawProb;
    tonightRaidProbPct = Math.round(effProb * 100);
  }

  const topRoutes = Object.entries(state.routeHeat || {})
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([route, heat]) => ({ route, heat }));

  const thirstHotspots: { cityId: string; commodityId: string; thirst: number }[] = [];
  for (const [cityId, items] of Object.entries(state.thirst || {})) {
    for (const [commodityId, thirst] of Object.entries(items)) {
      if (thirst >= 20) {
        thirstHotspots.push({ cityId, commodityId, thirst: Math.round(thirst) });
      }
    }
  }
  thirstHotspots.sort((a, b) => b.thirst - a.thirst);

  return {
    netWorth,
    dailyUpkeepTotal,
    dailyFrontIncome,
    netDailyCashflow,
    dailyHeatDecay,
    heatFloor,
    tonightRaidProbPct,
    activeFirepower,
    escapePolicePct: getEscapeChance(state, false),
    escapeFbiPct: getEscapeChance(state, true),
    wantedPoints: normalizeWantedState(state.wanted).points,
    wantedStars: getPlayerWantedStars(state),
    wantedIdentified: normalizeWantedState(state.wanted).identified,
    underworldScore: normalizeUnderworldRepState(state.underworldRep).score,
    underworldTier: getPlayerUnderworldAlignment(state).tier,
    convoyEscortFp: estimateConvoyEscortFp(state),
    prngState: state.prngState,
    seed: state.seed,
    topRoutes,
    thirstHotspots: thirstHotspots.slice(0, 6),
  };
}

export function applySandboxAction(
  state: GameState,
  action: SandboxAction
): GameState {
  if (state.gameOver) return state;
  switch (action.kind) {
    case 'set_wallets': {
      const capMoney = (n: number | undefined, fallback: number) =>
        typeof n === 'number' && Number.isFinite(n)
          ? Math.max(0, Math.min(1_000_000_000_000, Math.round(n)))
          : fallback;
      const nextOffshore = capMoney(action.offshore, state.bank.offshore);
      return {
        ...state,
        dirtyCash: capMoney(action.dirtyCash, state.dirtyCash),
        cleanCash: capMoney(action.cleanCash, state.cleanCash),
        debt: capMoney(action.debt, state.debt),
        precursors:
          typeof action.precursors === 'number' && Number.isFinite(action.precursors)
            ? Math.max(0, Math.min(500, Math.round(action.precursors)))
            : state.precursors ?? 0,
        bank: {
          ...state.bank,
          checking: capMoney(action.checking, state.bank.checking),
          offshore: nextOffshore,
          offshoreUnlocked:
            action.offshoreUnlocked !== undefined
              ? Boolean(action.offshoreUnlocked)
              : state.bank.offshoreUnlocked || nextOffshore > 0,
        },
      };
    }

    case 'add_cash': {
      const addMoney = (cur: number, delta: number | undefined) =>
        typeof delta === 'number' && Number.isFinite(delta)
          ? Math.max(0, Math.min(1_000_000_000_000, cur + Math.round(delta)))
          : cur;
      const offDelta =
        typeof action.offshore === 'number' && Number.isFinite(action.offshore)
          ? Math.round(action.offshore)
          : 0;
      const precDelta =
        typeof action.precursors === 'number' && Number.isFinite(action.precursors)
          ? Math.round(action.precursors)
          : 0;
      return {
        ...state,
        dirtyCash: addMoney(state.dirtyCash, action.dirty),
        cleanCash: addMoney(state.cleanCash, action.clean),
        debt: addMoney(state.debt, action.debt),
        precursors: Math.max(0, Math.min(500, (state.precursors ?? 0) + precDelta)),
        bank: {
          ...state.bank,
          checking: addMoney(state.bank.checking, action.checking),
          offshore: addMoney(state.bank.offshore, offDelta),
          offshoreUnlocked: state.bank.offshoreUnlocked || offDelta > 0,
        },
      };
    }

    case 'set_stats': {
      const numOr = (v: unknown, fb: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : fb;
      };
      return {
        ...state,
        heat:
          action.heat !== undefined
            ? Math.max(0, Math.min(100, numOr(action.heat, state.heat)))
            : state.heat,
        suspicion:
          action.suspicion !== undefined
            ? Math.max(0, Math.min(100, numOr(action.suspicion, state.suspicion)))
            : state.suspicion,
        frontLevel:
          action.frontLevel !== undefined
            ? Math.max(
                0,
                Math.min(
                  FRONT_UPGRADES.length - 1,
                  Math.round(numOr(action.frontLevel, state.frontLevel))
                )
              )
            : state.frontLevel,
        cargoLevel:
          action.cargoLevel !== undefined
            ? Math.max(
                0,
                Math.min(
                  CARGO_UPGRADES.length - 1,
                  Math.round(numOr(action.cargoLevel, state.cargoLevel))
                )
              )
            : state.cargoLevel,
        gang: normalizeGangState({
          ...state.gang,
          loyalty:
            action.loyalty !== undefined
              ? Math.max(0, Math.min(100, Math.round(numOr(action.loyalty, state.gang.loyalty))))
              : state.gang.loyalty,
        }),
      };
    }

    case 'teleport': {
      const target = CITY_MAP[action.cityId];
      if (!target) return state;
      const pRes = generateCityPrices(
        action.cityId,
        state.saturation,
        null,
        state.prngState,
        state.difficulty || 'medium',
        false,
        state.thirst,
        state.mapEvents,
        state.gang,
        state.reputation?.rank ?? 1
      );
      return appendLog(
        {
          ...state,
          cityId: action.cityId,
          prices: pRes.prices,
          prngState: pRes.nextPrng,
        },
        'info',
        `[Sandbox] انتقال فوري إلى ${target.nameAr} (0 أيام، 0 جمارك).`,
        `[Sandbox] Teleported instantly to ${target.nameEn} (0d, 0 customs).`
      );
    }

    case 'spawn_cargo': {
      const item = COMMODITY_MAP[action.commodityId];
      const addQty = Number.isFinite(action.qty) ? Math.min(100_000, Math.floor(action.qty)) : 0;
      if (!item || addQty <= 0) return state;
      const rawPurity = Number(action.purity);
      const purity = Math.max(0.5, Math.min(1.5, Number.isFinite(rawPurity) ? rawPurity : 1));
      const prev = state.inventory[action.commodityId] || {
        qty: 0,
        avgCost: item.basePrice,
        purity: 1,
      };
      const nextQty = prev.qty + addQty;
      const nextPurity = Number(
        ((prev.qty * (prev.purity ?? 1) + addQty * purity) / nextQty).toFixed(3)
      );
      return {
        ...state,
        inventory: {
          ...state.inventory,
          [action.commodityId]: {
            qty: nextQty,
            avgCost: item.basePrice,
            purity: nextPurity,
          },
        },
      };
    }

    case 'remove_cargo': {
      const owned = state.inventory[action.commodityId];
      const dec = Number.isFinite(action.qty) ? Math.max(0, Math.round(action.qty)) : 0;
      if (!owned || dec <= 0) return state;
      const nextQty = owned.qty - dec;
      const nextInv = { ...state.inventory };
      if (nextQty <= 0) delete nextInv[action.commodityId];
      else nextInv[action.commodityId] = { ...owned, qty: nextQty };
      return { ...state, inventory: nextInv };
    }

    case 'clear_cargo': {
      return { ...state, inventory: {} };
    }

    case 'fast_forward': {
      const steps = Math.max(1, Math.min(60, Math.round(action.days)));
      return advanceDays(state, steps);
    }

    case 'jump_election_eve': {
      const diffDays = Math.max(1, state.council.nextElectionDay - state.day - 1);
      return advanceDays(state, Math.min(30, diffDays));
    }

    case 'trigger_raid': {
      const raid = createRaidEncounter(
        state,
        action.agency,
        action.agency === 'fbi'
          ? '[Sandbox] محاكاة مداهمة FBI فيدرالية!'
          : '[Sandbox] محاكاة كبسة شرطة محلية!',
        action.agency === 'fbi'
          ? '[Sandbox] Simulated Federal FBI Raid!'
          : '[Sandbox] Simulated Local Police Raid!'
      );
      return { ...state, activeRaid: raid, activeTrial: null };
    }

    case 'trigger_trial': {
      const isFBI = action.agency === 'fbi';
      const lawyerDisc = state.gang.hasLawyer ? 0.65 : 1.0;
      const legalCase: LegalCase = {
        agency: action.agency,
        caseStrength: isFBI ? 68 : 42,
        bailCost: Math.round(12000 * lawyerDisc),
        pleaFine: Math.round(45000 * lawyerDisc),
        defenseLegalFee: Math.round((isFBI ? 18000 : 4000) * lawyerDisc),
        acquittalChance: state.gang.hasLawyer ? 64 : 40,
        defenseWinChance: state.gang.hasLawyer ? 54 : 32,
        seizedCargoValue: 8500,
        seizedDirtyCash: Math.round(state.dirtyCash * (isFBI ? 0.5 : 0.25)),
        reasonAr: isFBI
          ? '[Sandbox] محاكاة محاكمة فيدرالية (FBI)!'
          : '[Sandbox] محاكاة احتجاز في قسم الشرطة!',
        reasonEn: isFBI
          ? '[Sandbox] Simulated FBI Federal Trial!'
          : '[Sandbox] Simulated Police Precinct Custody!',
      };
      return { ...state, activeRaid: null, activeTrial: legalCase };
    }

    case 'trigger_audit': {
      const fine = Math.round(state.cleanCash * 0.25 + 2500);
      return appendLog(
        {
          ...state,
          cleanCash: Math.max(0, state.cleanCash - fine),
          suspicion: 20,
          heat: Math.min(100, state.heat + 15),
        },
        'danger',
        `[Sandbox] تفتيش ضريبي مُحاكى! غرامة $${fine.toLocaleString()} و+15% Heat.`,
        `[Sandbox] Simulated Financial Audit! Fined $${fine.toLocaleString()} & +15% Heat.`
      );
    }

    case 'trigger_election_now': {
      return {
        ...state,
        council: {
          ...state.council,
          nextElectionDay: state.day,
          electionPending: true,
          electionDeadlineTs: null,
        },
      };
    }

    case 'clear_crises': {
      return {
        ...state,
        activeRaid: null,
        activeTrial: null,
        gameOver: false,
        victory: false,
        endReasonAr: '',
        endReasonEn: '',
      };
    }

    case 'set_market_item': {
      const entry = state.prices[action.commodityId];
      if (!entry) return state;
      let nextThirst = state.thirst || {};
      // P3-01 Security: Strictly validate numeric bounds so malformed client payloads can NEVER poison shared market with NaN!
      if (typeof action.thirst === 'number' && Number.isFinite(action.thirst)) {
        const cur = nextThirst[state.cityId]?.[action.commodityId] ?? 0;
        nextThirst = adjustCityThirst(
          nextThirst,
          state.cityId,
          action.commodityId,
          action.thirst - cur
        );
      }
      let nextSat = state.saturation;
      if (typeof action.saturation === 'number' && Number.isFinite(action.saturation)) {
        nextSat = {
          ...nextSat,
          [state.cityId]: {
            ...(nextSat[state.cityId] || {}),
            [action.commodityId]: Math.max(-0.65, Math.min(0.65, action.saturation)),
          },
        };
      }
      const pRes = generateCityPrices(
        state.cityId,
        nextSat,
        state.prices,
        state.prngState,
        state.difficulty || 'medium',
        false,
        nextThirst,
        state.mapEvents,
        state.gang,
        state.reputation?.rank ?? 1
      );
      const updatedEntry = pRes.prices[action.commodityId];
      if (
        updatedEntry &&
        (action.status === 'normal' ||
          action.status === 'surplus' ||
          action.status === 'shortage' ||
          action.status === 'crackdown')
      ) {
        updatedEntry.status = action.status;
        if (action.status === 'crackdown') updatedEntry.stock = 0;
        else if (action.status === 'surplus') {
          updatedEntry.price = Math.max(
            5,
            Math.round((COMMODITY_MAP[action.commodityId]?.basePrice ?? updatedEntry.price) * 0.72)
          );
          updatedEntry.stock = Math.max(50, updatedEntry.maxStock * 2);
        } else if (action.status === 'shortage') {
          updatedEntry.price = Math.round(updatedEntry.price * 1.35);
          updatedEntry.stock = Math.max(3, Math.round(updatedEntry.maxStock * 0.3));
        }
      }
      return {
        ...state,
        thirst: nextThirst,
        saturation: nextSat,
        prices: pRes.prices,
        prngState: pRes.nextPrng,
      };
    }

    case 'clear_route_heat': {
      return { ...state, routeHeat: {} };
    }

    case 'max_gang_gear': {
      const maxR = getMaxRunners(state.cargoLevel);
      const maxE = getMaxEnforcers(state.frontLevel);

      const specops = state.frontLevel >= 4 ? Math.ceil(maxE * 0.45) : 0;
      const militia = state.frontLevel >= 3 ? Math.ceil((maxE - specops) * 0.5) : 0;
      const sicarios = state.frontLevel >= 1 ? Math.ceil((maxE - specops - militia) * 0.6) : 0;
      const soldiers = Math.max(0, maxE - specops - militia - sicarios);

      const capos = state.cargoLevel >= 4 ? Math.ceil(maxR * 0.45) : 0;
      const lieutenants = state.cargoLevel >= 3 ? Math.ceil((maxR - capos) * 0.5) : 0;
      const couriers = state.cargoLevel >= 1 ? Math.ceil((maxR - capos - lieutenants) * 0.6) : 0;
      const mules = Math.max(0, maxR - capos - lieutenants - couriers);

      const nextGang = normalizeGangState({
        ...state.gang,
        runnerTier: 4,
        enforcerTier: 4,
        hasDriver: true,
        hasLawyer: true,
        loyalty: 100,
        hasSafeHouse: true,
        hasFakePassport: true,
        hasEscapeVehicle: true,
        armoryLevel: 5,
        ammoDepotLevel: 5,
        combatUnits: { soldiers, sicarios, militia, specops },
        runnerUnits: { mules, couriers, lieutenants, capos },
        arsenal: {
          pistol_9mm: { qty: 10, ammo: 100, condition: 100 },
          shotgun_tac: { qty: 10, ammo: 100, condition: 100 },
          smg_mp5: { qty: 15, ammo: 180, condition: 100 },
          rifle_ak: { qty: 20, ammo: 240, condition: 100 },
          sniper_50: { qty: 15, ammo: 150, condition: 100 },
          hmg_m2: { qty: 15, ammo: 240, condition: 100 },
          rpg_7: { qty: 15, ammo: 180, condition: 100 },
        },
      });

      return appendLog(
        {
          ...state,
          gang: nextGang,
        },
        'success',
        '[Sandbox] تم تجهيز الجيش الهرمي ومخزن السلاح والذخيرة (Lv.6) بالكامل!',
        '[Sandbox] Maxed out Hierarchical Syndicate, Armory Lv.6, Ammo Depot Lv.6 & Full Arsenal!'
      );
    }

    case 'reset_gang_gear': {
      return appendLog(
        {
          ...state,
          gang: createDefaultGangState(),
        },
        'info',
        '[Sandbox] تم تصفير العصابة والترسانة والمعدات للوضع الابتدائي.',
        '[Sandbox] Reset Gang, Arsenal & Escape Gear to starter state.'
      );
    }

    case 'adjust_gang': {
      const norm = normalizeGangState(state.gang);
      const nextCombat = { ...norm.combatUnits };
      const nextRunners = { ...norm.runnerUnits };
      const safeDelta = (v: unknown) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.round(n) : 0;
      };

      if (action.combatRank && action.combatRank.id in COMBAT_RANK_MAP) {
        const cur = nextCombat[action.combatRank.id] || 0;
        nextCombat[action.combatRank.id] = Math.max(0, Math.min(50, cur + safeDelta(action.combatRank.delta)));
      }
      if (action.runnerRank && action.runnerRank.id in RUNNER_RANK_MAP) {
        const cur = nextRunners[action.runnerRank.id] || 0;
        nextRunners[action.runnerRank.id] = Math.max(0, Math.min(50, cur + safeDelta(action.runnerRank.delta)));
      }

      const nextArmory = Math.max(
        0,
        Math.min(ARMORY_UPGRADES.length - 1, norm.armoryLevel + safeDelta(action.armoryDelta))
      );
      const nextDepot = Math.max(
        0,
        Math.min(AMMO_DEPOT_UPGRADES.length - 1, norm.ammoDepotLevel + safeDelta(action.ammoDepotDelta))
      );
      const nextEnfTier = Math.max(
        1,
        Math.min(4, norm.enforcerTier + safeDelta(action.enforcerTierDelta))
      );
      const nextRunTier = Math.max(
        1,
        Math.min(4, norm.runnerTier + safeDelta(action.runnerTierDelta))
      );

      return {
        ...state,
        gang: normalizeGangState({
          ...norm,
          armoryLevel: nextArmory,
          ammoDepotLevel: nextDepot,
          enforcerTier: nextEnfTier,
          runnerTier: nextRunTier,
          combatUnits: nextCombat,
          runnerUnits: nextRunners,
        }),
      };
    }

    case 'spawn_asset': {
      const bp = ASSET_BLUEPRINT_MAP[action.typeId];
      if (!bp) return state;
      // P3-01 Security: Cap sandbox facilities at 12 to prevent JSONB memory DoS on multiplayer server
      if ((state.assets || []).length >= 12) return state;
      const tier = Math.max(1, Math.min(4, Math.round(action.tier || 1)));
      const tierCfg = ASSET_TIERS[tier - 1];
      const cityId =
        action.cityId && CITY_MAP[action.cityId]
          ? action.cityId
          : bp.idealCities[0] || state.cityId;
      const nextSeq = state.logSeq + 1;
      const newAsset: ProductionAsset = {
        id: `sb-asset-${action.typeId}-${state.day}-${nextSeq}`,
        typeId: action.typeId,
        cityId,
        commodityId: bp.defaultCommodityId,
        tier,
        method: 'standard',
        methodCooldownUntil: state.day,
        inputContract: 'standard',
        cycleProgress: 0,
        retoolDaysLeft: 0,
        storedQty: 0,
        storedAvgCost: Math.round(bp.baseInputPerBatch / Math.max(1, bp.baseBatchOutput)),
        storedPurity: tierCfg.purity,
        assetHeat: 5,
        garrison: 0,
        mothballed: false,
        sealedDaysLeft: 0,
        investedCapEx: bp.baseCapEx,
      };
      return appendLog(
        {
          ...state,
          logSeq: nextSeq,
          assets: [...(state.assets || []), newAsset],
        },
        'success',
        `[Sandbox] تم إنشاء ${bp.nameAr} (Tier ${tier}) في ${CITY_MAP[cityId]?.nameAr}.`,
        `[Sandbox] Spawned Tier ${tier} ${bp.nameEn} in ${CITY_MAP[cityId]?.nameEn}.`
      );
    }

    case 'fill_assets_storage': {
      return {
        ...state,
        assets: (state.assets || []).map((a) => {
          const maxSt = getAssetMaxStorage(a);
          const purity = ASSET_TIERS[Math.max(0, Math.min(3, a.tier - 1))].purity;
          return { ...a, storedQty: maxSt, storedPurity: purity };
        }),
      };
    }

    case 'remove_last_asset': {
      const list = state.assets || [];
      if (list.length === 0) return state;
      return { ...state, assets: list.slice(0, -1) };
    }

    case 'clear_assets': {
      return { ...state, assets: [] };
    }

    case 'heat_assets': {
      if (typeof action.assetHeat !== 'number' || !Number.isFinite(action.assetHeat)) return state;
      const val = Math.max(0, Math.min(100, Math.round(action.assetHeat)));
      return {
        ...state,
        assets: (state.assets || []).map((a) => ({ ...a, assetHeat: val })),
      };
    }

    case 'adjust_assets_heat': {
      const delta = typeof action.delta === 'number' && Number.isFinite(action.delta) ? Math.round(action.delta) : 0;
      return {
        ...state,
        assets: (state.assets || []).map((a) => ({
          ...a,
          assetHeat: Math.max(0, Math.min(100, Math.round(a.assetHeat + delta))),
        })),
      };
    }

    case 'become_godfather': {
      const id = action.actorId || 'player';
      const nameAr = action.actorName || 'أنت (الزعيم)';
      const nameEn = action.actorName || 'You (Boss)';
      return appendLog(
        {
          ...state,
          council: {
            ...state.council,
            godfatherId: id,
            godfatherNameAr: nameAr,
            godfatherNameEn: nameEn,
            decreeCooldownUntil: state.day,
            electionPending: false,
            electionDeadlineTs: null,
            lastElectionSummaryAr: `${nameAr} يترأس مجلس العرّاب حاليًا (تنصيب عبر المختبر).`,
            lastElectionSummaryEn: `${nameEn} currently chairs the Commission (installed via Sandbox Lab).`,
          },
        },
        'success',
        '[Sandbox] تم تنصيبك عرّابًا للمجلس فورًا!',
        '[Sandbox] Installed you as Godfather of the Council!'
      );
    }

    case 'reset_decree_cooldown': {
      return {
        ...state,
        council: { ...state.council, decreeCooldownUntil: state.day },
      };
    }

    case 'add_rp': {
      const amt = Math.round(Number(action.amount) || 0);
      if (amt === 0) return state;
      if (amt > 0) {
        return awardReputation(
          state,
          amt,
          `[Sandbox] حقن +${amt.toLocaleString()} RP`,
          `[Sandbox] Injected +${amt.toLocaleString()} RP`,
          { skipDiffMult: true }
        );
      }
      return penalizeReputation(state, {
        flatPenalty: Math.abs(amt),
        reasonAr: `[Sandbox] خصم -${Math.abs(amt).toLocaleString()} RP`,
        reasonEn: `[Sandbox] Deducted -${Math.abs(amt).toLocaleString()} RP`,
      });
    }

    case 'clear_snitch': {
      const rep = normalizeReputationState(state.reputation);
      return reconcileReputationRank({
        ...state,
        reputation: { ...rep, snitchUntilDay: 0 },
      });
    }

    case 'set_wanted': {
      const cur = normalizeWantedState(state.wanted);
      const nextIdentified =
        action.identified !== undefined ? Boolean(action.identified) : cur.identified;
      const nextPoints =
        action.points !== undefined && Number.isFinite(action.points)
          ? Math.max(0, Math.min(WANTED_MAX_POINTS, Math.round(action.points)))
          : cur.points;
      const effectiveIdentified = nextIdentified || nextPoints > UNIDENTIFIED_WP_CAP;
      return {
        ...state,
        wanted: {
          ...cur,
          points: effectiveIdentified ? nextPoints : Math.min(UNIDENTIFIED_WP_CAP, nextPoints),
          identified: effectiveIdentified,
          ...(action.clearCooldowns
            ? {
                intelCooldownUntil: 1,
                blackmailCooldownUntil: 1,
                threatCooldownUntil: 1,
              }
            : {}),
        },
      };
    }

    case 'spawn_kompromat': {
      if (
        action.agency !== 'local_pd' &&
        action.agency !== 'customs_dea' &&
        action.agency !== 'fbi' &&
        action.agency !== 'interpol'
      ) {
        return state;
      }
      const cur = normalizeWantedState(state.wanted);
      const tier: LeverageTier = action.tier === 3 ? 3 : action.tier === 2 ? 2 : 1;
      const file = {
        id: `sb_komp_${action.agency}_${state.day}_${cur.leverageFiles.length + 1}`,
        agency: action.agency,
        tier,
        acquiredDay: state.day,
        labelAr: `[Sandbox] ملف ابتزاز T${tier} (${action.agency})`,
        labelEn: `[Sandbox] T${tier} Kompromat (${action.agency})`,
      };
      return {
        ...state,
        wanted: {
          ...cur,
          leverageFiles: [file, ...cur.leverageFiles].slice(0, 12),
        },
      };
    }

    case 'set_underworld_rep': {
      const cur = normalizeUnderworldRepState(state.underworldRep);
      const score = Math.max(
        UNDERWORLD_REP_MIN,
        Math.min(UNDERWORLD_REP_MAX, Math.round(Number(action.score) || 0))
      );
      return {
        ...state,
        underworldRep: {
          ...cur,
          score,
          ...(action.clearCooldowns
            ? { washCooldownUntil: 1, familyActionCooldownUntil: 1 }
            : {}),
        },
      };
    }

    case 'refresh_bulk_tenders': {
      return refreshBulkTenders(state, true);
    }

    case 'set_game_mode': {
      return appendLog(
        {
          ...state,
          gameMode: action.gameMode === 'domination' ? 'domination' : 'tycoon',
        },
        'info',
        `[Sandbox] تم تبديل نمط اللعب إلى: ${action.gameMode === 'domination' ? 'حروب الكارتيلات' : 'Tycoon'}.`,
        `[Sandbox] Switched Game Mode to: ${action.gameMode === 'domination' ? 'Cartel War' : 'Tycoon'}.`
      );
    }

    case 'boost_local_monopoly': {
      const cid = action.commodityId && COMMODITY_MAP[action.commodityId] ? action.commodityId : 'cocaine';
      const delta = Math.max(5, Math.min(100, Number(action.delta) || 40));
      const nextMc = applyMarketShareGain(state.marketControl, state.cityId, cid, 'player', delta);
      return appendLog(
        { ...state, marketControl: nextMc },
        'info',
        `[Sandbox] رفع الحصة السوقية (+${delta}%) لـ ${COMMODITY_MAP[cid]?.nameAr || cid} في ${CITY_MAP[state.cityId]?.nameAr || state.cityId}.`,
        `[Sandbox] Boosted Market Share (+${delta}%) for ${COMMODITY_MAP[cid]?.nameEn || cid} in ${CITY_MAP[state.cityId]?.nameEn || state.cityId}.`
      );
    }

    case 'set_council_legitimacy': {
      const nextLeg = clampLegitimacy(Number(action.legitimacy) || 0);
      return appendLog(
        {
          ...state,
          council: { ...state.council, legitimacy: nextLeg },
        },
        'info',
        `[Sandbox] تم ضبط شرعية العرّاب إلى ${nextLeg}%.`,
        `[Sandbox] Set Council Legitimacy to ${nextLeg}%.`
      );
    }

    case 'spawn_war_ultimatum': {
      const firstDon = state.rivals[0];
      if (!firstDon) return state;
      const wf = normalizeWarfareState(state.warfare);
      return appendLog(
        {
          ...state,
          gameMode: 'domination',
          warfare: {
            ...wf,
            pendingUltimatum: {
              id: `sb-ult-${firstDon.id}-${state.day}`,
              fromRivalId: firstDon.id,
              fromNameAr: firstDon.nameAr,
              fromNameEn: firstDon.nameEn,
              cityId: firstDon.homeCityId || firstDon.cityId,
              demandCash: 25_000,
              issuedDay: state.day,
              deadlineDay: state.day + 2,
              reasonAr: '[Sandbox] إنذار اختبار حربي فوري.',
              reasonEn: '[Sandbox] Instant test war ultimatum.',
            },
          },
        },
        'danger',
        `[Sandbox] تم إطلاق إنذار حرب من ${firstDon.nameAr}.`,
        `[Sandbox] Spawned War Ultimatum from ${firstDon.nameEn}.`
      );
    }

    case 'set_difficulty': {
      const nextDiff =
        action.difficulty in DIFFICULTY_CONFIGS ? action.difficulty : null;
      if (!nextDiff) return state;
      return appendLog(
        { ...state, difficulty: nextDiff },
        'info',
        `[Sandbox] تم تغيير مستوى الصعوبة حيًا إلى: ${DIFFICULTY_CONFIGS[nextDiff].nameAr}.`,
        `[Sandbox] Live-switched Difficulty to: ${DIFFICULTY_CONFIGS[nextDiff].nameEn}.`
      );
    }

    case 'set_prng_seed': {
      if (typeof action.seed !== 'number' || !Number.isFinite(action.seed)) return state;
      const cleanSeed = Math.max(1, Math.floor(Math.abs(action.seed)) % 2_147_483_647);
      return appendLog(
        { ...state, seed: cleanSeed, prngState: cleanSeed },
        'info',
        `[Sandbox] تم ضبط بذرة PRNG إلى ${cleanSeed} لإعادة إنتاج الاختبار بدقة.`,
        `[Sandbox] Set PRNG seed & state to ${cleanSeed} for deterministic reproduction.`
      );
    }

    case 'spawn_map_event': {
      const city = CITY_MAP[action.cityId];
      const validKinds: MapEventKind[] = [
        'festival_boom',
        'customs_strike',
        'dea_crackdown',
        'port_surplus',
        'shadow_amnesty',
      ];
      if (!city || !validKinds.includes(action.eventKind)) return state;
      const dur =
        typeof action.durationDays === 'number' && Number.isFinite(action.durationDays)
          ? Math.max(1, Math.min(14, Math.floor(action.durationDays)))
          : 4;
      const labels: Record<MapEventKind, { tAr: string; tEn: string; eAr: string; eEn: string }> = {
        festival_boom: {
          tAr: `موسم مهرجانات في ${city.nameAr}`,
          tEn: `${city.nameEn} Festival Surge`,
          eAr: '+45% سعر وطلب على سلع المدينة',
          eEn: '+45% price & demand on signature goods',
        },
        customs_strike: {
          tAr: `إضراب جمارك في ${city.nameAr}`,
          tEn: `${city.nameEn} Customs Strike`,
          eAr: '-45% خطر تفتيش و-30% رشوة',
          eEn: '-45% customs risk & -30% bribe',
        },
        dea_crackdown: {
          tAr: `حملة أمنية مشددة في ${city.nameAr}`,
          tEn: `${city.nameEn} Joint DEA Sweep`,
          eAr: '+25% خطر جمارك و+30% ضغط شرطة (+12% أرضية Heat)',
          eEn: '+25% customs risk & +30% police pressure (12% Heat floor)',
        },
        port_surplus: {
          tAr: `فائض شحنات في ${city.nameAr}`,
          tEn: `${city.nameEn} Supply Glut`,
          eAr: '-28% سعر شراء و+70% مخزون',
          eEn: '-28% buy price & +70% stock',
        },
        shadow_amnesty: {
          tAr: `نافذة تمويل ظل في ${city.nameAr}`,
          tEn: `${city.nameEn} Shadow Finance Window`,
          eAr: '-2% رسوم أوفشور و+30% سقف غسيل يومي',
          eEn: '-2% Offshore wire fee & +30% safe launder cap',
        },
      };
      const meta = labels[action.eventKind];
      const newEv: GlobalMapEvent = {
        id: `sb-ev-${state.day}-${action.cityId}-${action.eventKind}`,
        cityId: action.cityId,
        kind: action.eventKind,
        titleAr: meta.tAr,
        titleEn: meta.tEn,
        effectAr: meta.eAr,
        effectEn: meta.eEn,
        expiresDay: state.day + dur,
      };
      const existing = normalizeMapEvents(state.mapEvents).filter((e) => e.cityId !== action.cityId);
      return appendLog(
        { ...state, mapEvents: [newEv, ...existing].slice(0, 6) },
        'info',
        `[Sandbox] تم حقن حدث عالمي (${dur} أيام): ${meta.tAr}.`,
        `[Sandbox] Injected Global Event (${dur}d): ${meta.tEn}.`
      );
    }

    case 'clear_map_events': {
      return appendLog(
        { ...state, mapEvents: [] },
        'info',
        '[Sandbox] تم مسح جميع الأحداث العالمية النشطة.',
        '[Sandbox] Cleared all active Global Map Events.'
      );
    }

    case 'trigger_debt_collector': {
      const curLs = normalizeLoanSharkState(state.loanShark);
      return appendLog(
        {
          ...state,
          debt: Math.max(state.debt, 6_000),
          loanShark: {
            ...curLs,
            loansTaken: Math.max(1, curLs.loansTaken),
            lastLoanDay: Math.max(1, state.day - 10),
            collectorDueDay: state.day,
          },
        },
        'warn',
        '[Sandbox] تم تجهيز دين مرابي متأخر (محصّلو الديون جاهزون للمداهمة عند إنهاء اليوم).',
        '[Sandbox] Armed overdue Loan Shark debt (Debt Collectors will strike on End Day).'
      );
    }

    case 'spawn_bank_investments': {
      const seq = state.logSeq + 1;
      const cd = {
        id: `sb-cd-${state.day}-${seq}`,
        principal: 25_000,
        rate: 0.03,
        termDays: 30,
        startDay: Math.max(1, state.day - 29),
        maturityDay: state.day + 1,
      };
      const bond = {
        id: `sb-bond-${state.day}-${seq + 1}`,
        kind: 'corp' as const,
        principal: 25_000,
        monthlyCouponRate: BANK_CONSTANTS.corpBondMonthlyCoupon,
        startDay: Math.max(1, state.day - 178),
        maturityDay: state.day + 2,
        lastCouponDay: Math.max(1, state.day - 29),
      };
      return appendLog(
        {
          ...state,
          logSeq: seq + 1,
          bank: {
            ...state.bank,
            cds: [...(state.bank.cds || []), cd].slice(-12),
            bonds: [...(state.bank.bonds || []), bond].slice(-12),
          },
        },
        'success',
        '[Sandbox] تم حقن شهادة CD تستحق غدًا وسند شركات يستحق خلال يومين للاختبار.',
        '[Sandbox] Injected 1 maturing-tomorrow CD ($25K) & 1 Corporate Bond ($25K, 2d left).'
      );
    }

    case 'set_weapons_state': {
      const norm = normalizeGangState(state.gang);
      const nextArsenal = { ...norm.arsenal };
      const condOverride =
        typeof action.condition === 'number' && Number.isFinite(action.condition)
          ? Math.max(0, Math.min(100, Math.round(action.condition)))
          : undefined;
      for (const w of WEAPON_CATALOG) {
        const st = norm.arsenal[w.id];
        if (!st || st.qty <= 0) continue;
        nextArsenal[w.id] = {
          ...st,
          ...(condOverride !== undefined ? { condition: condOverride } : {}),
          ...(action.ammoMode === 'empty'
            ? { ammo: 0 }
            : action.ammoMode === 'full'
            ? { ammo: Math.max(st.ammo, st.qty * w.ammoPerFight * 3) }
            : {}),
        };
      }
      return appendLog(
        { ...state, gang: normalizeGangState({ ...norm, arsenal: nextArsenal }) },
        'info',
        '[Sandbox] تم تحديث حالة وذخيرة جميع الأسلحة المملوكة للاختبار.',
        '[Sandbox] Updated condition/ammo state of all owned weapons for debugging.'
      );
    }

    case 'set_assets_storage_pct': {
      if (typeof action.pct !== 'number' || !Number.isFinite(action.pct)) return state;
      const frac = Math.max(0, Math.min(1, action.pct / 100));
      return {
        ...state,
        assets: (state.assets || []).map((a) => {
          const maxSt = getAssetMaxStorage(a);
          return { ...a, storedQty: Math.round(maxSt * frac) };
        }),
      };
    }

    case 'adjust_all_rivals_relation': {
      if (typeof action.relation !== 'number' || !Number.isFinite(action.relation)) return state;
      const clampedRel = Math.max(-100, Math.min(100, Math.round(action.relation)));
      const nextRivals = state.rivals.map((r) => ({ ...r, relation: clampedRel }));
      const nextWorld = state.syndicateWorld
        ? {
            ...state.syndicateWorld,
            dons: Object.fromEntries(
              Object.entries(state.syndicateWorld.dons).map(([id, d]) => [
                id,
                { ...d, relation: clampedRel },
              ])
            ),
          }
        : state.syndicateWorld;
      return appendLog(
        { ...state, rivals: nextRivals, syndicateWorld: nextWorld },
        'info',
        `[Sandbox] تم ضبط علاقات جميع الدونات إلى ${clampedRel}.`,
        `[Sandbox] Set all Commission Don relations to ${clampedRel}.`
      );
    }

    case 'reset_all_cooldowns': {
      const hOps = normalizeHeatOpsState(state.heatOps);
      const wNorm = normalizeWantedState(state.wanted);
      const uwNorm = normalizeUnderworldRepState(state.underworldRep);
      const wfNorm = normalizeWarfareState(state.warfare);
      const bmNorm = normalizeBulkMarketState(state.bulkMarket);
      return appendLog(
        {
          ...state,
          heatOps: {
            ...hOps,
            goDarkCooldownUntil: 1,
            dossierCooldownUntil: 1,
            scapegoatCooldownUntil: 1,
          },
          wanted: {
            ...wNorm,
            intelCooldownUntil: 1,
            blackmailCooldownUntil: 1,
            threatCooldownUntil: 1,
          },
          underworldRep: {
            ...uwNorm,
            washCooldownUntil: 1,
            familyActionCooldownUntil: 1,
          },
          warfare: {
            ...wfNorm,
            raidCooldownUntil: 1,
            sanctionedUntilDay: 0,
          },
          bulkMarket: {
            ...bmNorm,
            manualRefreshCooldownUntil: 1,
            dailyExecutedCount: 0,
          },
          council: {
            ...state.council,
            decreeCooldownUntil: 1,
          },
          assets: (state.assets || []).map((a) => ({
            ...a,
            methodCooldownUntil: 1,
            retoolDaysLeft: 0,
            sealedDaysLeft: 0,
          })),
        },
        'success',
        '[Sandbox] تم تصفير جميع فترات الانتظار (Cooldowns) عبر كل أنظمة اللعبة!',
        '[Sandbox] Reset ALL cooldowns across HeatOps, Law, Mafia, Warfare, Bulk, Council & Assets!'
      );
    }

    case 'trigger_alert_stress_test': {
      let next = applySandboxAction(state, {
        kind: 'set_stats',
        heat: 84,
        suspicion: 72,
        loyalty: 24,
        frontLevel: Math.max(2, state.frontLevel),
      });
      if ((next.assets || []).length === 0) {
        next = applySandboxAction(next, {
          kind: 'spawn_asset',
          typeId: 'cannabis_estate',
          tier: 1,
          cityId: next.cityId,
        });
      }
      const hasActiveChem = (next.assets || []).some((a) => a.typeId === 'synthetic_lab');
      if (!hasActiveChem) {
        next = applySandboxAction(next, {
          kind: 'spawn_asset',
          typeId: 'synthetic_lab',
          tier: 2,
          cityId: next.cityId,
        });
      }
      next = {
        ...next,
        assets: (next.assets || []).map((a, idx) => {
          const maxSt = getAssetMaxStorage(a);
          // First site at 100% (Full Standby alert), second/chemical site at 50% active (triggers precursors_low + hot site alert!)
          return {
            ...a,
            storedQty: idx === 0 ? maxSt : Math.round(maxSt * 0.5),
            assetHeat: 62,
          };
        }),
      };
      next = { ...next, precursors: 0 };
      const g = normalizeGangState(next.gang);
      next = {
        ...next,
        gang: normalizeGangState({
          ...g,
          combatUnits: { ...g.combatUnits, soldiers: Math.max(2, g.combatUnits.soldiers) },
          arsenal: {
            ...g.arsenal,
            pistol_9mm: { qty: Math.max(1, g.arsenal.pistol_9mm.qty), ammo: 0, condition: 8 },
          },
        }),
      };
      next = applySandboxAction(next, { kind: 'trigger_debt_collector' });
      next = applySandboxAction(next, { kind: 'spawn_bank_investments' });
      return appendLog(
        next,
        'warn',
        '[Sandbox] تم إطلاق حزمة اختبار الإشعارات الشاملة (حرارة، شك، مصنع ممتلئ وساخن، سلاح معطّل، ولاء منخفض، مرابي)!',
        '[Sandbox] Triggered Notification Stress Test (FBI Heat, Audit Suspicion, Full/Hot Lab, Jammed Gun, Low Loyalty & Collector)!'
      );
    }

    case 'clear_warfare_cooldowns': {
      const wf = normalizeWarfareState(state.warfare);
      return appendLog(
        {
          ...state,
          warfare: {
            ...wf,
            raidCooldownUntil: 1,
            sanctionedUntilDay: 0,
          },
        },
        'info',
        '[Sandbox] تم تصفير انتظار الغارات وعقوبة المجلس.',
        '[Sandbox] Cleared Cartel Raid cooldown & Commission Sanction.'
      );
    }

    case 'apply_preset': {
      let next: GameState = { ...state, activeRaid: null, activeTrial: null, gameOver: false };
      if (action.presetId === 'bankrupt_recovery') {
        next = {
          ...next,
          dirtyCash: 0,
          cleanCash: 0,
          debt: 15000,
          heat: 85,
          suspicion: 40,
          inventory: {},
          bank: { ...next.bank, checking: 0 },
        };
      } else if (action.presetId === 'mid_cartel') {
        next = {
          ...next,
          dirtyCash: 250000,
          cleanCash: 150000,
          debt: 0,
          heat: 25,
          suspicion: 10,
          frontLevel: 3,
          cargoLevel: 3,
          precursors: 80,
          bank: { ...next.bank, checking: 100000, offshoreUnlocked: true, offshore: 50000 },
        };
        next = applySandboxAction(next, { kind: 'spawn_asset', typeId: 'cannabis_estate', tier: 2, cityId: 'chefchaouen' });
        next = applySandboxAction(next, { kind: 'spawn_asset', typeId: 'synthetic_lab', tier: 2, cityId: 'rotterdam' });
        next = applySandboxAction(next, { kind: 'fill_assets_storage' });
      } else if (action.presetId === 'fbi_most_wanted') {
        next = {
          ...next,
          dirtyCash: 450000,
          cleanCash: 300000,
          debt: 0,
          heat: 92,
          suspicion: 72,
          frontLevel: 4,
          cargoLevel: 4,
          bank: { ...next.bank, checking: 250000, offshoreUnlocked: true, offshore: 120000 },
          wanted: {
            ...normalizeWantedState(next.wanted),
            points: 2150,
            identified: true,
            timesArrested: 2,
          },
          underworldRep: {
            ...normalizeUnderworldRepState(next.underworldRep),
            score: -1350,
          },
        };
        next = applySandboxAction(next, { kind: 'max_gang_gear' });
      } else if (action.presetId === 'endgame_tycoon') {
        next = {
          ...next,
          dirtyCash: 2_500_000,
          cleanCash: 1_500_000,
          debt: 0,
          heat: 10,
          suspicion: 5,
          frontLevel: 5,
          cargoLevel: 5,
          precursors: 300,
          bank: { ...next.bank, checking: 1_000_000, offshoreUnlocked: true, offshore: 750_000 },
          underworldRep: {
            ...normalizeUnderworldRepState(next.underworldRep),
            score: 1350,
          },
        };
        next = applySandboxAction(next, { kind: 'max_gang_gear' });
        next = applySandboxAction(next, { kind: 'spawn_asset', typeId: 'cocaine_refinery', tier: 4, cityId: 'medellin' });
        next = applySandboxAction(next, { kind: 'spawn_asset', typeId: 'fentanyl_microlab', tier: 4, cityId: 'hongkong' });
        next = applySandboxAction(next, { kind: 'fill_assets_storage' });
        next = refreshBulkTenders(next, true);
      }
      return appendLog(
        next,
        'info',
        `[Sandbox] تم تحميل قالب المحاكاة: ${action.presetId}.`,
        `[Sandbox] Loaded simulation preset: ${action.presetId}.`
      );
    }

    case 'load_snapshot': {
      const snap = action.snapshot;
      if (
        !snap ||
        typeof snap !== 'object' ||
        typeof snap.day !== 'number' ||
        !Number.isFinite(snap.day) ||
        snap.day < 1 ||
        typeof snap.cityId !== 'string' ||
        !CITY_MAP[snap.cityId] ||
        !snap.bank ||
        typeof snap.bank !== 'object' ||
        !snap.gang ||
        typeof snap.gang !== 'object'
      ) {
        return state;
      }
      const cleanInv: GameState['inventory'] = {};
      if (snap.inventory && typeof snap.inventory === 'object' && !Array.isArray(snap.inventory)) {
        for (const [cid, slot] of Object.entries(snap.inventory)) {
          if (!COMMODITY_MAP[cid] || !slot || typeof slot !== 'object') continue;
          const qty = Math.floor(Number(slot.qty) || 0);
          if (qty <= 0) continue;
          cleanInv[cid] = {
            qty,
            avgCost: Math.max(1, Math.round(Number(slot.avgCost) || COMMODITY_MAP[cid].basePrice)),
            purity: Math.max(0.5, Math.min(2.0, Number.isFinite(slot.purity) ? Number(slot.purity) : 1)),
          };
        }
      }
      return {
        ...snap,
        day: Math.max(1, Math.floor(snap.day)),
        dirtyCash: Math.max(0, Number.isFinite(snap.dirtyCash) ? Math.round(snap.dirtyCash) : 0),
        cleanCash: Math.max(0, Number.isFinite(snap.cleanCash) ? Math.round(snap.cleanCash) : 0),
        debt: Math.max(0, Number.isFinite(snap.debt) ? Math.round(snap.debt) : 0),
        precursors: Math.max(0, Math.min(500, Math.floor(Number(snap.precursors) || 0))),
        frontLevel: Math.max(0, Math.min(FRONT_UPGRADES.length - 1, Math.floor(Number(snap.frontLevel) || 0))),
        cargoLevel: Math.max(0, Math.min(CARGO_UPGRADES.length - 1, Math.floor(Number(snap.cargoLevel) || 0))),
        heat: Math.max(0, Math.min(100, Number.isFinite(snap.heat) ? snap.heat : 0)),
        suspicion: Math.max(0, Math.min(100, Number.isFinite(snap.suspicion) ? snap.suspicion : 0)),
        raidImmunityUntilDay: Math.max(0, Math.floor(Number(snap.raidImmunityUntilDay) || 0)),
        policeRaidImmunityUntilDay: Math.max(0, Math.floor(Number(snap.policeRaidImmunityUntilDay) || 0)),
        inventory: cleanInv,
        bank: {
          checking: Math.max(0, Number.isFinite(snap.bank.checking) ? Math.round(snap.bank.checking) : 0),
          offshore: Math.max(0, Number.isFinite(snap.bank.offshore) ? Math.round(snap.bank.offshore) : 0),
          offshoreUnlocked: Boolean(snap.bank.offshoreUnlocked),
          lastOffshoreInterestDay: Math.max(0, Math.floor(Number(snap.bank.lastOffshoreInterestDay) || 0)),
          cds: Array.isArray(snap.bank.cds) ? snap.bank.cds : [],
          bonds: Array.isArray(snap.bank.bonds) ? snap.bank.bonds : [],
        },
        gang: normalizeGangState(snap.gang),
        assets: normalizeProductionAssets(snap.assets),
        reputation: normalizeReputationState(snap.reputation),
        loanShark: normalizeLoanSharkState(snap.loanShark),
        ledger: normalizeLedgerState(snap.ledger),
        heatOps: normalizeHeatOpsState(snap.heatOps),
        wanted: normalizeWantedState(snap.wanted),
        underworldRep: normalizeUnderworldRepState(snap.underworldRep),
        bulkMarket: normalizeBulkMarketState(snap.bulkMarket),
        mapEvents: normalizeMapEvents(snap.mapEvents),
        pagerLog: Array.isArray(snap.pagerLog) ? snap.pagerLog : [],
      };
    }

    default:
      return state;
  }
}

export function getAllCityIds(): string[] {
  return CITIES.map((c) => c.id);
}

function findNonFinitePaths(obj: unknown, prefix: string = 'state', out: string[] = []): string[] {
  if (out.length >= 6) return out;
  if (typeof obj === 'number') {
    if (!Number.isFinite(obj)) out.push(`${prefix}=${String(obj)}`);
    return out;
  }
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      findNonFinitePaths(obj[i], `${prefix}[${i}]`, out);
      if (out.length >= 6) break;
    }
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    findNonFinitePaths(v, `${prefix}.${k}`, out);
    if (out.length >= 6) break;
  }
  return out;
}

/**
 * Live 12-Point Engine Invariant & Integrity Debugger (in-browser QA inspector).
 */
export function runSandboxDiagnostics(
  state: GameState,
  actorId: string = 'player'
): SandboxDiagnosticsReport {
  const checks: SandboxDiagnosticCheck[] = [];

  // 1. Deep NaN / Infinity scan
  const badNums = findNonFinitePaths(state);
  checks.push({
    id: 'no_nan',
    ok: badNums.length === 0,
    severity: badNums.length === 0 ? 'pass' : 'fail',
    labelAr: 'خلو الحالة من NaN / Infinity',
    labelEn: 'Zero NaN / Infinity Scan',
    detailAr: badNums.length === 0 ? 'جميع الأرقام في GameState صالحة 100%.' : `قيم تالفة: ${badNums.join(', ')}`,
    detailEn: badNums.length === 0 ? 'All numeric fields in GameState are finite.' : `Corrupt fields: ${badNums.join(', ')}`,
  });

  // 2. Non-negative balances
  const negFields: string[] = [];
  if (state.dirtyCash < 0) negFields.push('dirtyCash');
  if (state.cleanCash < 0) negFields.push('cleanCash');
  if ((state.bank?.checking ?? 0) < 0) negFields.push('checking');
  if ((state.bank?.offshore ?? 0) < 0) negFields.push('offshore');
  if (state.debt < 0) negFields.push('debt');
  if ((state.precursors ?? 0) < 0) negFields.push('precursors');
  checks.push({
    id: 'non_negative_balances',
    ok: negFields.length === 0,
    severity: negFields.length === 0 ? 'pass' : 'fail',
    labelAr: 'عدم سالبية الأرصدة والديون',
    labelEn: 'Non-Negative Wallets & Debt',
    detailAr: negFields.length === 0 ? 'كل الأرصدة والبنوك >= 0.' : `أرصدة سالبة: ${negFields.join(', ')}`,
    detailEn: negFields.length === 0 ? 'All wallet, bank & debt balances >= 0.' : `Negative fields: ${negFields.join(', ')}`,
  });

  // 3. Heat / Suspicion / Loyalty bounds
  const g = normalizeGangState(state.gang);
  const boundsOk =
    state.heat >= 0 && state.heat <= 100 && state.suspicion >= 0 && state.suspicion <= 100 && g.loyalty >= 0 && g.loyalty <= 100;
  checks.push({
    id: 'meter_bounds',
    ok: boundsOk,
    severity: boundsOk ? 'pass' : 'fail',
    labelAr: 'حدود الحرارة والشك والولاء (0–100%)',
    labelEn: 'Heat / Suspicion / Loyalty Bounds',
    detailAr: `Heat=${state.heat}% • Susp=${state.suspicion}% • Loy=${g.loyalty}%`,
    detailEn: `Heat=${state.heat}% • Susp=${state.suspicion}% • Loy=${g.loyalty}%`,
  });

  // 4. Cargo weight capacity parity
  const usedW = getCargoUsed(state.inventory);
  const capW = getCargoCapacity(state);
  const cargoOk = usedW <= capW + 0.01;
  checks.push({
    id: 'cargo_parity',
    ok: cargoOk,
    severity: cargoOk ? 'pass' : 'warn',
    labelAr: 'تطابق سعة الشحن (Cargo Cap)',
    labelEn: 'Pocket Cargo Capacity Parity',
    detailAr: `المستخدم ${usedW}w من أصل ${capW}w.`,
    detailEn: `Using ${usedW}w / ${capW}w capacity.`,
  });

  // 5. Garrison pool parity
  const totalGar = (state.assets || []).reduce((s, a) => s + Math.max(0, a.garrison || 0), 0);
  const garOk = totalGar <= g.enforcers;
  checks.push({
    id: 'garrison_parity',
    ok: garOk,
    severity: garOk ? 'pass' : 'fail',
    labelAr: 'تطابق حاميات المصانع مع المقاتلين',
    labelEn: 'Facility Garrison Pool Parity',
    detailAr: `حاميات ${totalGar} من أصل ${g.enforcers} مقاتل.`,
    detailEn: `${totalGar} garrisoned / ${g.enforcers} total fighters.`,
  });

  // 6. Armory & Ammo Depot parity
  const usedGuns = getTotalArsenalWeapons(g.arsenal);
  const usedAmmo = getTotalArsenalAmmo(g.arsenal);
  const gunCap = ARMORY_UPGRADES[g.armoryLevel]?.weaponCapacity ?? 0;
  const ammoCap = AMMO_DEPOT_UPGRADES[g.ammoDepotLevel]?.ammoCapacity ?? 0;
  const arsOk = usedGuns <= gunCap && usedAmmo <= ammoCap;
  checks.push({
    id: 'arsenal_parity',
    ok: arsOk,
    severity: arsOk ? 'pass' : 'warn',
    labelAr: 'سعة مخزن السلاح والذخيرة',
    labelEn: 'Armory & Ammo Depot Caps',
    detailAr: `سلاح ${usedGuns}/${gunCap} • ذخيرة ${usedAmmo}/${ammoCap}.`,
    detailEn: `Guns ${usedGuns}/${gunCap} • Ammo ${usedAmmo}/${ammoCap}.`,
  });

  // 7. Ledger Daily Snapshot Reconciliation
  const snaps = normalizeLedgerState(state.ledger).dailySnapshots || [];
  let badSnaps = 0;
  for (const sn of snaps) {
    const fSum = (sn.cashFactors || [])
      .filter((f) => f.code !== 'unpaid_shortfall')
      .reduce((acc, f) => acc + f.val, 0);
    if (sn.cashStart + sn.cashDelta !== sn.cashEnd || Math.abs(fSum - sn.cashDelta) > 2) {
      badSnaps += 1;
    }
  }
  checks.push({
    id: 'ledger_reconciliation',
    ok: badSnaps === 0,
    severity: badSnaps === 0 ? 'pass' : 'fail',
    labelAr: 'مطابقة جسر السجل اليومي (0 انحراف)',
    labelEn: 'Daily Ledger Bridge Reconciliation',
    detailAr: badSnaps === 0 ? `تم فحص ${snaps.length} لقطة يومية — تطابق 100%.` : `انحراف في ${badSnaps} من ${snaps.length} لقطات!`,
    detailEn: badSnaps === 0 ? `Audited ${snaps.length} daily snapshot(s) — 100% reconciled.` : `${badSnaps}/${snaps.length} snapshots drifted!`,
  });

  // 8. 20 Commodities live prices complete
  const missingPrices = COMMODITIES.filter((c) => {
    const p = state.prices?.[c.id];
    return !p || !Number.isFinite(p.price) || p.price <= 0;
  }).length;
  checks.push({
    id: 'prices_complete',
    ok: missingPrices === 0,
    severity: missingPrices === 0 ? 'pass' : 'fail',
    labelAr: 'اكتمال تسعير الـ 20 سلعة',
    labelEn: 'All 20 Commodity Prices Valid',
    detailAr: missingPrices === 0 ? 'جميع الـ 20 سلعة مسعّرة بقيم موجبة سليمة.' : `${missingPrices} سلعة مفقودة أو غير صالحة.`,
    detailEn: missingPrices === 0 ? 'All 20 commodities have valid positive quotes.' : `${missingPrices} missing/invalid quotes.`,
  });

  // 9. Wanted Ghost Gate
  const w = normalizeWantedState(state.wanted);
  const ghostOk = w.identified || w.points <= UNIDENTIFIED_WP_CAP;
  checks.push({
    id: 'wanted_ghost_gate',
    ok: ghostOk,
    severity: ghostOk ? 'pass' : 'fail',
    labelAr: 'بوابة هوية الشبح (Wanted Ghost Gate)',
    labelEn: 'Wanted Identification Ghost Gate',
    detailAr: w.identified ? `مُعرّف رسميًا (${w.points} WP).` : `شبح غير مُعرّف (${w.points}/${UNIDENTIFIED_WP_CAP} WP).`,
    detailEn: w.identified ? `Identified (${w.points} WP).` : `Unidentified Ghost (${w.points}/${UNIDENTIFIED_WP_CAP} WP).`,
  });

  // 10. Market Control Share Sum <= 100%
  let over100 = 0;
  for (const items of Object.values(state.marketControl || {})) {
    for (const entry of Object.values(items || {})) {
      const tot = Object.values(entry?.shares || {}).reduce((a, b) => a + b, 0);
      if (tot > 100.2) over100 += 1;
    }
  }
  checks.push({
    id: 'market_share_sum',
    ok: over100 === 0,
    severity: over100 === 0 ? 'pass' : 'fail',
    labelAr: 'سقف الحصص السوقية (≤ 100%)',
    labelEn: 'Market Control Shares ≤ 100%',
    detailAr: over100 === 0 ? 'لا يوجد أي سوق تتجاوز حصصه 100%.' : `${over100} سوق تجاوزت 100%!`,
    detailEn: over100 === 0 ? 'Zero city×commodity markets exceed 100% total share.' : `${over100} markets exceed 100%!`,
  });

  // 11. SyndicateWorld <-> Rivals 1:1 sync
  const donIds = Object.keys(state.syndicateWorld?.dons || {}).sort().join(',');
  const rivalIds = (state.rivals || []).map((r) => r.id).sort().join(',');
  const synOk = !state.syndicateWorld || donIds === rivalIds;
  checks.push({
    id: 'syndicate_sync',
    ok: synOk,
    severity: synOk ? 'pass' : 'warn',
    labelAr: 'مزامنة الدونات بين Rivals وSyndicateWorld',
    labelEn: 'SyndicateWorld ↔ Rivals 1:1 Sync',
    detailAr: synOk ? `${state.rivals.length} دون متطابق 1:1.` : 'عدم تطابق بين قائمتي الدونات!',
    detailEn: synOk ? `${state.rivals.length} Commission Dons synced 1:1.` : 'Mismatch between rivals[] and syndicateWorld.dons!',
  });

  // 12. Bankruptcy detector sanity
  const bankruptNow = isBankrupt(state, actorId);
  checks.push({
    id: 'bankruptcy_check',
    ok: !bankruptNow,
    severity: bankruptNow ? 'warn' : 'pass',
    labelAr: 'فحص سلامة الإفلاس التلقائي',
    labelEn: 'Bankruptcy Detector Status',
    detailAr: bankruptNow ? 'الحالة تستوفي شروط الإفلاس التام الآن!' : 'اللاعب يملك سيولة أو أصولاً قابلة للاسترداد.',
    detailEn: bankruptNow ? 'Current state meets Total Bankruptcy conditions!' : 'Player holds recoverable liquidity or assets.',
  });

  const liveAlerts = computeOperationalAlerts(state, actorId);
  return {
    passedCount: checks.filter((c) => c.severity === 'pass').length,
    warnCount: checks.filter((c) => c.severity === 'warn').length,
    failedCount: checks.filter((c) => c.severity === 'fail').length,
    totalChecks: checks.length,
    activeAlertsCount: liveAlerts.length,
    dangerAlertsCount: liveAlerts.filter((a) => a.severity === 'danger').length,
    checks,
  };
}

/**
 * Non-Destructive Multi-Day Dry-Run Simulator:
 * Clones state and simulates N days forward (1..60) to forecast Cashflow, Raids, Audits & Invariants
 * WITHOUT altering the live run!
 */
export function simulateSandboxDryRun(
  state: GameState,
  days: number,
  actorId: string = 'player'
): SandboxDryRunResult {
  const safeDays = Math.max(1, Math.min(60, Math.floor(Number(days) || 7)));
  const startDay = state.day;
  const startNetWorth = getNetWorth(state, actorId);
  let sim: GameState = JSON.parse(JSON.stringify(state));

  let raidsTriggered = 0;
  let trialsTriggered = 0;
  let auditsTriggered = 0;
  let daysSimulated = 0;

  for (let i = 0; i < safeDays; i++) {
    if (sim.gameOver) break;
    // Clear blocking modals in dry-run clone so forecast can continue measuring multi-day survival
    if (sim.activeRaid || sim.activeTrial || sim.council?.electionPending) {
      sim = {
        ...sim,
        activeRaid: null,
        activeTrial: null,
        council: { ...sim.council, electionPending: false },
      };
    }
    const prevAuditCount = (sim.ledger?.entries || []).filter((e) => e.kind === 'tax_audit').length;
    sim = advanceDays(sim, 1, undefined, false, actorId);
    daysSimulated += 1;
    if (sim.activeRaid) raidsTriggered += 1;
    if (sim.activeTrial) trialsTriggered += 1;
    const nextAuditCount = (sim.ledger?.entries || []).filter((e) => e.kind === 'tax_audit').length;
    if (nextAuditCount > prevAuditCount) auditsTriggered += nextAuditCount - prevAuditCount;
  }

  const endNetWorth = getNetWorth(sim, actorId);
  const diag = runSandboxDiagnostics(sim, actorId);
  const endCashAndBank = Math.round(
    sim.dirtyCash +
      sim.cleanCash +
      (sim.bank?.checking || 0) +
      (sim.bank?.offshore || 0) +
      (sim.bank?.cds || []).reduce((s, c) => s + c.principal, 0) +
      (sim.bank?.bonds || []).reduce((s, b) => s + b.principal, 0)
  );

  return {
    daysRequested: safeDays,
    daysSimulated,
    startDay,
    endDay: sim.day,
    startNetWorth,
    endNetWorth,
    netWorthDelta: endNetWorth - startNetWorth,
    endCashAndBank,
    endDebt: Math.round(sim.debt),
    endHeat: Math.round(sim.heat * 10) / 10,
    endSuspicion: Math.round(sim.suspicion * 10) / 10,
    raidsTriggered,
    trialsTriggered,
    auditsTriggered,
    bankrupt: isBankrupt(sim, actorId) || (sim.gameOver && !sim.victory && sim.endReasonEn.includes('Bankruptcy')),
    victory: Boolean(sim.victory),
    gameOver: Boolean(sim.gameOver),
    endReasonAr: sim.endReasonAr || '',
    endReasonEn: sim.endReasonEn || '',
    alertsAtEnd: diag.activeAlertsCount,
    failedInvariants: diag.failedCount,
  };
}