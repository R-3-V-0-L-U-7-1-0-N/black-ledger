import crypto from 'crypto';
import { CITY_MAP } from '../src/data/cities';
import { COMMODITY_MAP } from '../src/data/commodities';
import {
  assignAssetGarrison,
  buildAsset,
  collectAssetOutput,
  liquidateAsset,
  setAssetContract,
  setAssetMethod,
  switchAssetCommodity,
  toggleMothballAsset,
  upgradeAsset,
} from '../src/engine/assets';
import {
  breakCD,
  buyBond,
  depositChecking,
  depositOffshore,
  openCD,
  sellBondEarly,
  unlockOffshore,
  withdrawChecking,
  withdrawOffshore,
} from '../src/engine/bank';
import {
  issuePlayerLoan,
  repayBankCreditLoan,
  repayBankLien,
  resolveDefaultedLoan,
  setFrontOperatingMode,
  takeBankCreditLoan,
} from '../src/engine/bankingOverhaul';
import {
  BULK_MARKET_CONFIG,
  buyGlobalBulkListing,
  cancelGlobalBulkListing,
  executeBulkTender,
  fillGlobalBulkBuyOrder,
  manualRefreshBulkTenders,
  postGlobalBulkListing,
  settleGlobalBulkBuyOrderForBuyer,
  settleGlobalBulkSaleForSeller,
} from '../src/engine/bulkMarket';
import { resolveRaidChoice, resolveTrialChoice } from '../src/engine/combat';
import {
  COUNCIL_CONSTANTS,
  issueGodfatherDecree,
  lobbyRival,
  pickAutoVoteTarget,
} from '../src/engine/council';
import {
  buyPrecursors,
  buyWholesaleListing,
  cancelWholesaleListing,
  depositCargoToStash,
  downgradeOrCloseStashHouse,
  hoardMarketToStash,
  openOrUpgradeStashHouse,
  peakDumpStash,
  postWholesaleListing,
  sabotageRivalSupply,
  sellPrecursors,
  setCartelPolicy,
  setStashHeatBreaker,
  setStashItemRules,
  toggleStashDrip,
  withdrawStashToCargo,
} from '../src/engine/economy';
import {
  activateGoDark,
  breakCoverEarly,
  burnFederalDossier,
  executePreemptiveScapegoat,
  isLayingLow,
} from '../src/engine/heatOps';
import { recordLedger } from '../src/engine/ledger';
import {
  doesCustomsBribeApply,
  getCustomsBribeCost,
  getEffectiveBrokerTax,
  getHeatEffects,
  getNetWorth,
  isCrossBorderRoute,
} from '../src/engine/market';
import { clamp, formatUsd, roundTo, safeNonNeg } from '../src/engine/mathGuards';
import { setCityCartelPolicy } from '../src/engine/monopoly';
import {
  setVassalTributeRate,
  sponsorRisingCrew,
  voteOnMembershipPetition,
} from '../src/engine/syndicates';
import {
  demandSyndicateCapitulation,
  executeStrongholdElimination,
  negotiateWarTruce,
  raidRivalFacility,
  respondToUltimatum,
} from '../src/engine/warfare';
import { awardReputation, computeTradeProfitRp } from '../src/engine/reputation';
import {
  applyDemoteAdmin,
  applyKickPlayer,
  applyPromoteAdmin,
  applyToggleRoomLock,
  applyTransferHost,
  canSetRoomPassword,
  isRoomManager,
} from '../src/engine/roomGovernance';
import { SandboxAction, applySandboxAction } from '../src/engine/sandbox';
import {
  appendLog,
  buyCommodity,
  checkBankruptcy,
  doStreetHustle,
  downgradeCargo,
  downgradeFront,
  dumpCargo,
  gangAction,
  launderMoney,
  payDebt,
  sellCommodity,
  surrenderGame,
  takeEmergencyLoan,
  upgradeCargo,
  upgradeFront,
} from '../src/engine/turnProcessor';
import {
  executeFamilyExtort,
  executeFamilyGift,
  washUnderworldReputation,
} from '../src/engine/underworld';
import {
  buyLawPerk,
  callMoleFavor,
  executeBlackmailOfficial,
  executeDirectThreat,
  gatherAgencyIntel,
  isWantedNoFlyActive,
  manageCompromisedMole,
} from '../src/engine/wanted';
import {
  ROOM_SYNC_CONSTANTS,
  RoomSyncController,
  applyRoomGov,
  buildElectionCandidates,
  canUseSandbox,
  clearElectionTimer,
  clearGhostGodfather,
  getRoomGov,
  purgePlayerListings,
  syncCityMarketDeltaToOthers,
  syncRoomCouncilToPlayers,
  syncSharedEconomyToPlayers,
} from './roomSync';
import { RateLimiter, hashRoomPasswordAsync } from './security';
import { PlayerSlot, Room } from './types';
import {
  UnknownRecord,
  asUnknownRecord,
  boundedInt,
  cleanStr,
  parseAssetTypeId,
  parseAutoVoteMode,
  parseBlackmailMode,
  parseBondKind,
  parseBulkOrderSide,
  parseCartelPolicy,
  parseCityId,
  parseCombatRankId,
  parseGangActionType,
  parseGodfatherDecree,
  parseInputContract,
  parseLawAgencyId,
  parseLawPerkId,
  parseMoleManageAction,
  parseProductionMethod,
  parseRaidChoice,
  parseTrialChoice,
  parseWashDirection,
  parseWholesaleTier,
  posInt,
} from './validation';

export const ACTION_CONSTANTS = {
  maxTradeQty: 100_000,
  maxPrecursorDrums: 500,
  p2pSellerHeatCap: 4,
  p2pSellerHeatWeightFactor: 0.045,
  maxSandboxFastForwardDays: 10,
  minCdTermDays: 30,
  maxCdTermDays: 365,
  minGarrisonDelta: -50,
  maxGarrisonDelta: 50,
} as const;

export interface ActionContext {
  room: Room;
  rooms: Record<string, Room>;
  slot: PlayerSlot;
  clientIp: string;
  rateLimiter: RateLimiter;
  sync: RoomSyncController;
  emitError: (msg: string) => void;
  notifyKickedSocket: (socketId: string, roomCode: string, msg: string) => void;
}

const GOVERNANCE_ACTIONS = new Set<string>([
  'kick_player',
  'toggle_room_lock',
  'set_room_password',
  'promote_admin',
  'demote_admin',
  'transfer_host',
]);

const TRANSIT_ALLOWED_ACTIONS = new Set<string>([
  'surrender',
  'council_vote',
  'council_set_autovote',
  'force_tally_election',
  'sandbox_force_turn',
]);

const BLOCKED_MP_SANDBOX_KINDS = new Set<string>([
  'load_snapshot',
  'set_prng_seed',
  'set_difficulty',
]);

/** Shared DRY helper: mirrors rival net-worth/disruption updates to room while keeping per-player relations isolated. */
function syncRivalDeltaToRoom(room: Room, slot: PlayerSlot): void {
  slot.rivalRelations = Object.fromEntries(slot.state.rivals.map((r) => [r.id, r.relation]));
  const prevRelById = new Map(room.rivals.map((r) => [r.id, r.relation]));
  room.rivals = slot.state.rivals.map((r) => ({
    ...r,
    relation: prevRelById.get(r.id) ?? r.relation,
    bribedForElection: false,
  }));
}

/** BUG-002 Fix: Mirrors SyndicateWorld & CartelWarfare mutations (from ANY player, Host or Guest) to room authority. */
function syncWorldAndWarfareToRoom(room: Room, slot: PlayerSlot): void {
  syncRivalDeltaToRoom(room, slot);
  if (slot.state.syndicateWorld) {
    room.syndicateWorld = slot.state.syndicateWorld;
  }
  if (slot.state.warfare) {
    room.warfare = slot.state.warfare;
  }
  if (slot.state.thirst) {
    room.sharedThirst = slot.state.thirst;
  }
  if (slot.state.marketControl) {
    room.sharedMarketControl = slot.state.marketControl;
  }
  syncRoomCouncilToPlayers(room);
}

/** Shared DRY helper: cleans up listings, Ghost Godfather seat & active election when a player surrenders or goes bankrupt. */
function finalizePlayerGameOver(room: Room, slot: PlayerSlot, sync: RoomSyncController): void {
  slot.ready = false;
  slot.pendingTravel = null;
  slot.inTransit = null;
  slot.inCustodyDaysLeft = 0;
  purgePlayerListings(room, slot.playerId);
  clearGhostGodfather(room, slot.playerId);
  syncRoomCouncilToPlayers(room);
  delete room.electionVotes[slot.playerId];
  if (room.council.electionPending) {
    room.council.candidates = buildElectionCandidates(room);
    sync.checkAndFinalizeSharedElection(room);
  }
}

/** Domain 1: Street Market, Stash Houses, Cartel Policy, Precursors, Bulk Tenders & P2P Wholesale. */
function handleMarketAndStashAction(ctx: ActionContext, type: string, p: UnknownRecord): boolean {
  const { room, slot } = ctx;
  const ac = ACTION_CONSTANTS;

  switch (type) {
    case 'buy': {
      const qty = posInt(p.qty, ac.maxTradeQty);
      const id = cleanStr(p.id, 32);
      if (!qty || !id) return true;
      const prevStock = slot.state.prices?.[id]?.stock ?? 0;
      slot.state = buyCommodity(slot.state, id, qty, slot.playerId);
      const consumedStock = Math.max(0, prevStock - (slot.state.prices?.[id]?.stock ?? 0));
      room.sharedSaturation = slot.state.saturation;
      room.sharedThirst = slot.state.thirst || room.sharedThirst;
      syncSharedEconomyToPlayers(room);
      syncCityMarketDeltaToOthers(room, slot.playerId, slot.state.cityId, id, consumedStock, 0);
      return true;
    }
    case 'sell': {
      const qty = posInt(p.qty, ac.maxTradeQty);
      const id = cleanStr(p.id, 32);
      if (!qty || !id) return true;
      const prevDemand = slot.state.prices?.[id]?.demand ?? 0;
      slot.state = sellCommodity(slot.state, id, qty, slot.playerId);
      const consumedDemand = Math.max(0, prevDemand - (slot.state.prices?.[id]?.demand ?? 0));
      room.sharedSaturation = slot.state.saturation;
      room.sharedThirst = slot.state.thirst || room.sharedThirst;
      room.sharedMarketControl = slot.state.marketControl;
      syncSharedEconomyToPlayers(room);
      syncCityMarketDeltaToOthers(room, slot.playerId, slot.state.cityId, id, 0, consumedDemand);
      return true;
    }
    case 'dump_cargo': {
      const qty = posInt(p.qty, ac.maxTradeQty);
      const id = cleanStr(p.id, 32);
      if (!qty || !id) return true;
      slot.state = dumpCargo(slot.state, id, qty, slot.playerId);
      return true;
    }
    case 'stash_open_upgrade':
      slot.state = openOrUpgradeStashHouse(slot.state, slot.playerId);
      return true;
    case 'stash_downgrade_close':
      slot.state = downgradeOrCloseStashHouse(slot.state);
      return true;
    case 'stash_hoard': {
      const qty = posInt(p.qty, ac.maxTradeQty);
      const id = cleanStr(p.id, 32);
      if (!qty || !id) return true;
      const prevStock = slot.state.prices?.[id]?.stock ?? 0;
      slot.state = hoardMarketToStash(slot.state, id, qty, slot.playerId);
      const consumedStock = Math.max(0, prevStock - (slot.state.prices?.[id]?.stock ?? 0));
      room.sharedSaturation = slot.state.saturation;
      room.sharedThirst = slot.state.thirst || room.sharedThirst;
      syncSharedEconomyToPlayers(room);
      syncCityMarketDeltaToOthers(room, slot.playerId, slot.state.cityId, id, consumedStock, 0);
      return true;
    }
    case 'stash_deposit': {
      const qty = posInt(p.qty, ac.maxTradeQty);
      const id = cleanStr(p.id, 32);
      if (!qty || !id) return true;
      slot.state = depositCargoToStash(slot.state, id, qty);
      return true;
    }
    case 'stash_withdraw': {
      const qty = posInt(p.qty, ac.maxTradeQty);
      const id = cleanStr(p.id, 32);
      if (!qty || !id) return true;
      slot.state = withdrawStashToCargo(slot.state, id, qty);
      return true;
    }
    case 'stash_toggle_drip': {
      const id = cleanStr(p.id, 32);
      if (!id) return true;
      const cityId = cleanStr(p.cityId, 32) || undefined;
      slot.state = toggleStashDrip(slot.state, id, cityId);
      return true;
    }
    case 'stash_set_item_rules': {
      const id = cleanStr(p.id, 32);
      if (!id) return true;
      const cityId = cleanStr(p.cityId, 32) || undefined;
      const rawRules: UnknownRecord =
        p.rules && typeof p.rules === 'object' && !Array.isArray(p.rules)
          ? (p.rules as UnknownRecord)
          : {};
      const dripMinPrice =
        typeof rawRules.dripMinPrice === 'number' && Number.isFinite(rawRules.dripMinPrice)
          ? rawRules.dripMinPrice
          : undefined;
      const autoPeakDumpPrice =
        typeof rawRules.autoPeakDumpPrice === 'number' && Number.isFinite(rawRules.autoPeakDumpPrice)
          ? rawRules.autoPeakDumpPrice
          : undefined;
      const reserveQty =
        typeof rawRules.reserveQty === 'number' && Number.isFinite(rawRules.reserveQty)
          ? rawRules.reserveQty
          : undefined;
      slot.state = setStashItemRules(
        slot.state,
        id,
        {
          dripMinPrice,
          autoPeakDumpPrice,
          reserveQty,
          spoilageGuard: Boolean(rawRules.spoilageGuard),
        },
        cityId
      );
      return true;
    }
    case 'stash_set_heat_breaker': {
      const cityId = cleanStr(p.cityId, 32) || undefined;
      const maxHeatPause =
        typeof p.maxHeatPause === 'number' && Number.isFinite(p.maxHeatPause) && p.maxHeatPause > 0
          ? p.maxHeatPause
          : undefined;
      slot.state = setStashHeatBreaker(slot.state, maxHeatPause, cityId);
      return true;
    }
    case 'stash_peak_dump': {
      const id = cleanStr(p.id, 32);
      if (!id) return true;
      const prevStock = slot.state.prices?.[id]?.stock ?? 0;
      const prevDemand = slot.state.prices?.[id]?.demand ?? 0;
      slot.state = peakDumpStash(slot.state, id, slot.playerId);
      const consumedStock = Math.max(0, prevStock - (slot.state.prices?.[id]?.stock ?? 0));
      const consumedDemand = Math.max(0, prevDemand - (slot.state.prices?.[id]?.demand ?? 0));
      room.sharedSaturation = slot.state.saturation;
      room.sharedThirst = slot.state.thirst || room.sharedThirst;
      room.sharedMarketControl = slot.state.marketControl;
      syncSharedEconomyToPlayers(room);
      syncCityMarketDeltaToOthers(
        room,
        slot.playerId,
        slot.state.cityId,
        id,
        consumedStock,
        consumedDemand
      );
      return true;
    }
    case 'cartel_set_policy': {
      const policy = parseCartelPolicy(p.policy);
      if (policy) slot.state = setCartelPolicy(slot.state, policy);
      return true;
    }
    case 'city_cartel_policy': {
      const cid = cleanStr(p.cityId, 32);
      const policy = parseCartelPolicy(p.policy);
      if (cid && policy) slot.state = setCityCartelPolicy(slot.state, cid, policy);
      return true;
    }
    case 'buy_precursors': {
      const drums = posInt(p.drums, ac.maxPrecursorDrums);
      if (!drums) return true;
      slot.state = buyPrecursors(slot.state, drums, slot.playerId);
      return true;
    }
    case 'sell_precursors': {
      const drums = posInt(p.drums, ac.maxPrecursorDrums);
      if (!drums) return true;
      slot.state = sellPrecursors(slot.state, drums);
      return true;
    }
    case 'bulk_refresh':
      slot.state = manualRefreshBulkTenders(slot.state);
      return true;
    case 'bulk_execute': {
      const tenderId = cleanStr(p.tenderId, 80);
      if (!tenderId) return true;
      slot.state = executeBulkTender(slot.state, tenderId, Boolean(p.useEscort), slot.playerId);
      room.sharedSaturation = slot.state.saturation;
      room.sharedMarketControl = slot.state.marketControl;
      syncSharedEconomyToPlayers(room);
      return true;
    }
    case 'bulk_post_global': {
      const commodityId = cleanStr(p.commodityId, 32);
      const qty = posInt(p.qty, ac.maxTradeQty);
      const tier = parseWholesaleTier(p.tier) ?? 'market';
      const side = parseBulkOrderSide(p.side);
      const customUnitPrice =
        p.customUnitPrice !== undefined
          ? posInt(p.customUnitPrice, BULK_MARKET_CONFIG.maxTenderUnitPrice) ?? undefined
          : undefined;
      if (!commodityId || !qty) return true;
      if (slot.state.bulkMarket) {
        slot.state.bulkMarket = {
          ...slot.state.bulkMarket,
          globalListings: room.sharedGlobalBulkListings || [],
        };
      }
      slot.state = postGlobalBulkListing(
        slot.state,
        commodityId,
        qty,
        tier,
        Boolean(p.useEscort),
        slot.playerId,
        slot.name,
        slot.name,
        { side, customUnitPrice }
      );
      room.sharedGlobalBulkListings = slot.state.bulkMarket?.globalListings || [];
      syncSharedEconomyToPlayers(room);
      return true;
    }
    case 'bulk_cancel_global': {
      const listingId = cleanStr(p.listingId, 80);
      if (!listingId) return true;
      if (slot.state.bulkMarket) {
        slot.state.bulkMarket = {
          ...slot.state.bulkMarket,
          globalListings: room.sharedGlobalBulkListings || [],
        };
      }
      slot.state = cancelGlobalBulkListing(slot.state, listingId, slot.playerId);
      room.sharedGlobalBulkListings = slot.state.bulkMarket?.globalListings || [];
      syncSharedEconomyToPlayers(room);
      return true;
    }
    case 'bulk_buy_global': {
      const listingId = cleanStr(p.listingId, 80);
      if (!listingId) return true;
      const allGlobal = room.sharedGlobalBulkListings || [];
      const target = allGlobal.find((l) => l.id === listingId);
      if (!target || target.side === 'buy' || target.sellerId === slot.playerId) return true;
      const buyRes = buyGlobalBulkListing(slot.state, target, slot.playerId);
      if (!buyRes.bought) return true;
      slot.state = buyRes.nextBuyerState;
      const sellerSlot = room.players[target.sellerId];
      if (sellerSlot && !sellerSlot.state.gameOver) {
        sellerSlot.state = settleGlobalBulkSaleForSeller(
          sellerSlot.state,
          target,
          sellerSlot.playerId
        ).nextState;
      }
      room.sharedGlobalBulkListings = allGlobal.filter((l) => l.id !== listingId);
      syncSharedEconomyToPlayers(room);
      return true;
    }
    case 'bulk_fill_buy_order': {
      const listingId = cleanStr(p.listingId, 80);
      if (!listingId) return true;
      const allGlobal = room.sharedGlobalBulkListings || [];
      const target = allGlobal.find((l) => l.id === listingId);
      if (!target || target.side !== 'buy' || target.sellerId === slot.playerId) return true;
      const fillRes = fillGlobalBulkBuyOrder(slot.state, target, slot.playerId);
      if (!fillRes.filled) return true;
      slot.state = fillRes.nextSellerState;
      const buyerSlot = room.players[target.sellerId];
      if (buyerSlot && !buyerSlot.state.gameOver) {
        buyerSlot.state = settleGlobalBulkBuyOrderForBuyer(
          buyerSlot.state,
          target,
          buyerSlot.playerId,
          fillRes.avgPurity,
          slot.name,
          slot.name
        ).nextState;
      }
      room.sharedGlobalBulkListings = allGlobal.filter((l) => l.id !== listingId);
      syncSharedEconomyToPlayers(room);
      return true;
    }
    case 'wholesale_post': {
      const qty = posInt(p.qty, ac.maxTradeQty);
      const id = cleanStr(p.id, 32);
      const tier = parseWholesaleTier(p.tier);
      if (!qty || !id || !tier) return true;
      slot.state.wholesaleListings = room.sharedWholesaleListings;
      slot.state = postWholesaleListing(
        slot.state,
        id,
        qty,
        tier,
        Boolean(p.fromStash),
        slot.playerId,
        slot.name,
        slot.name
      );
      room.sharedWholesaleListings = slot.state.wholesaleListings || [];
      syncSharedEconomyToPlayers(room);
      return true;
    }
    case 'wholesale_buy': {
      const listingId = cleanStr(p.listingId, 64);
      if (!listingId) return true;
      const listing = room.sharedWholesaleListings.find((l) => l.id === listingId);
      if (!listing || listing.sellerId === slot.playerId) return true;
      const prevQty = listing.qty;
      const reqQty = p.qty !== undefined ? posInt(p.qty, ac.maxTradeQty) ?? undefined : undefined;
      slot.state.wholesaleListings = room.sharedWholesaleListings;
      slot.state = buyWholesaleListing(slot.state, listingId, reqQty, slot.playerId);
      room.sharedWholesaleListings = slot.state.wholesaleListings || [];
      room.sharedThirst = slot.state.thirst || room.sharedThirst;

      const updated = room.sharedWholesaleListings.find((l) => l.id === listingId);
      const boughtQty = prevQty - (updated ? updated.qty : 0);
      if (boughtQty > 0 && listing.isHuman && room.players[listing.sellerId]) {
        const sellerSlot = room.players[listing.sellerId];
        const sellerBrokerTax = getEffectiveBrokerTax(sellerSlot.state);
        const netUnit = Math.max(1, Math.round(listing.unitPrice * (1 - sellerBrokerTax)));
        const rev = boughtQty * netUnit;
        const p2pProfit = (netUnit - (listing.origAvgCost ?? listing.unitPrice)) * boughtQty;
        const item = COMMODITY_MAP[listing.commodityId];
        const p2pHeat = Math.min(
          ac.p2pSellerHeatCap,
          Number(
            (boughtQty * (item?.weight ?? 1) * ac.p2pSellerHeatWeightFactor * (item?.heatFactor ?? 1)).toFixed(2)
          )
        );
        const nextSellerHeat = clamp(roundTo(safeNonNeg(sellerSlot.state.heat) + p2pHeat, 1), 0, 100);
        let nextSeller = recordLedger(
          appendLog(
            {
              ...sellerSlot.state,
              dirtyCash: safeNonNeg(sellerSlot.state.dirtyCash) + rev,
              heat: nextSellerHeat,
            },
            'success',
            `صفقة جملة P2P! اشترى ${slot.name} كمية ${boughtQty} ${
              item?.nameAr || ''
            } من عرضك مقابل $${formatUsd(rev)}!`,
            `P2P Wholesale Sale! ${slot.name} bought ${boughtQty}x ${
              item?.nameEn || ''
            } from your lot for $${formatUsd(rev)}!`
          ),
          {
            category: 'trade',
            kind: 'p2p_wholesale_sale',
            cityId: listing.cityId,
            itemId: listing.commodityId,
            qty: boughtQty,
            unitPrice: netUnit,
            cashDelta: rev,
            profit: p2pProfit,
            heatDelta: p2pHeat > 0 ? p2pHeat : undefined,
            titleAr: `بيع جملة P2P: ${boughtQty} ${item?.nameAr || ''}`,
            titleEn: `P2P Wholesale Sale: ${boughtQty}x ${item?.nameEn || ''}`,
            detailAr: `المشتري: ${slot.name} • +$${formatUsd(rev)}`,
            detailEn: `Buyer: ${slot.name} • +$${formatUsd(rev)}`,
            severity: 'positive',
          },
          { totalTradeRevenue: rev, totalRealizedProfit: p2pProfit }
        );
        if (p2pProfit > 0) {
          const rpGain = computeTradeProfitRp(p2pProfit, listing.purity);
          if (rpGain > 0) {
            nextSeller = awardReputation(
              nextSeller,
              rpGain,
              `ربح صفقة جملة P2P (${item?.nameAr || ''})`,
              `P2P wholesale profit (${item?.nameEn || ''})`,
              { isTradeProfit: true, actorId: listing.sellerId }
            );
          }
        }
        sellerSlot.state = nextSeller;
      }
      syncSharedEconomyToPlayers(room);
      return true;
    }
    case 'wholesale_cancel': {
      const listingId = cleanStr(p.listingId, 64);
      if (!listingId) return true;
      slot.state.wholesaleListings = room.sharedWholesaleListings;
      slot.state = cancelWholesaleListing(slot.state, listingId, slot.playerId);
      room.sharedWholesaleListings = slot.state.wholesaleListings || [];
      syncSharedEconomyToPlayers(room);
      return true;
    }
    default:
      return false;
  }
}

/** Domain 2: Heat Ops, Law Enforcement Operations & Underworld Mafia Diplomacy. */
function handleHeatLawMafiaAction(ctx: ActionContext, type: string, p: UnknownRecord): boolean {
  const { room, slot } = ctx;

  switch (type) {
    case 'heat_go_dark':
      slot.state = activateGoDark(slot.state, slot.playerId);
      return true;
    case 'heat_break_cover':
      slot.state = breakCoverEarly(slot.state);
      return true;
    case 'heat_burn_dossier':
      slot.state = burnFederalDossier(slot.state, slot.playerId);
      return true;
    case 'heat_scapegoat':
      slot.state = executePreemptiveScapegoat(slot.state, slot.playerId);
      return true;
    case 'law_buy_perk': {
      const perkId = parseLawPerkId(p.perkId);
      if (perkId) slot.state = buyLawPerk(slot.state, perkId);
      return true;
    }
    case 'law_gather_intel': {
      const agency = parseLawAgencyId(p.agency);
      if (agency) slot.state = gatherAgencyIntel(slot.state, agency);
      return true;
    }
    case 'law_blackmail': {
      const fileId = cleanStr(p.fileId, 64);
      const mode = parseBlackmailMode(p.mode);
      if (fileId && mode) {
        slot.state = executeBlackmailOfficial(slot.state, fileId, mode, slot.playerId);
      }
      return true;
    }
    case 'law_threat': {
      const agency = parseLawAgencyId(p.agency);
      if (agency) slot.state = executeDirectThreat(slot.state, agency, slot.playerId);
      return true;
    }
    case 'law_mole_favor': {
      const agency = parseLawAgencyId(p.agency);
      if (agency) slot.state = callMoleFavor(slot.state, agency, slot.playerId);
      return true;
    }
    case 'law_mole_manage': {
      const agency = parseLawAgencyId(p.agency);
      const action = parseMoleManageAction(p.action);
      if (agency && action) slot.state = manageCompromisedMole(slot.state, agency, action);
      return true;
    }
    case 'mafia_wash_rep': {
      const dir = parseWashDirection(p.direction);
      if (dir) {
        slot.state = washUnderworldReputation(slot.state, dir);
        slot.rivalRelations = Object.fromEntries(slot.state.rivals.map((r) => [r.id, r.relation]));
      }
      return true;
    }
    case 'mafia_family_gift': {
      const rivalId = cleanStr(p.rivalId, 32);
      if (rivalId) {
        slot.state = executeFamilyGift(slot.state, rivalId);
        slot.rivalRelations = Object.fromEntries(slot.state.rivals.map((r) => [r.id, r.relation]));
      }
      return true;
    }
    case 'syndicate_sponsor_crew': {
      const crewId = cleanStr(p.crewId, 64);
      if (crewId) {
        slot.state = sponsorRisingCrew(slot.state, crewId, slot.playerId);
        syncWorldAndWarfareToRoom(room, slot);
      }
      return true;
    }
    case 'syndicate_set_tribute': {
      const targetId = cleanStr(p.targetId, 64);
      const rate = Number(p.rate);
      const validRate =
        Number.isFinite(rate) &&
        (Math.abs(rate - 0.05) < 1e-6 || Math.abs(rate - 0.12) < 1e-6 || Math.abs(rate - 0.22) < 1e-6);
      if (!targetId || !validRate) {
        ctx.emitError('نسبة إتاوة غير صالحة (المسموح: 5% أو 12% أو 22%) / Invalid tribute rate');
        return true;
      }
      slot.state = setVassalTributeRate(slot.state, targetId, rate, slot.playerId);
      syncWorldAndWarfareToRoom(room, slot);
      return true;
    }
    case 'syndicate_vote_petition': {
      const vote = p.vote === 'approve' ? 'approve' : p.vote === 'reject' ? 'reject' : null;
      if (vote) {
        slot.state = voteOnMembershipPetition(slot.state, vote, slot.playerId);
        syncWorldAndWarfareToRoom(room, slot);
      }
      return true;
    }
    case 'warfare_raid_facility': {
      const targetRivalId = cleanStr(p.targetRivalId, 64);
      const facilityId = cleanStr(p.facilityId, 80);
      const mode = p.mode === 'loot_burn' ? 'loot_burn' : p.mode === 'smash_grab' ? 'smash_grab' : null;
      if (targetRivalId && facilityId && mode) {
        slot.state = raidRivalFacility(slot.state, targetRivalId, facilityId, mode, slot.playerId);
        syncWorldAndWarfareToRoom(room, slot);
      }
      return true;
    }
    case 'warfare_demand_capitulation': {
      const targetRivalId = cleanStr(p.targetRivalId, 64);
      if (targetRivalId) {
        slot.state = demandSyndicateCapitulation(slot.state, targetRivalId, slot.playerId);
        syncWorldAndWarfareToRoom(room, slot);
      }
      return true;
    }
    case 'warfare_stronghold_eliminate': {
      const targetRivalId = cleanStr(p.targetRivalId, 64);
      if (targetRivalId) {
        slot.state = executeStrongholdElimination(slot.state, targetRivalId, slot.playerId);
        syncWorldAndWarfareToRoom(room, slot);
      }
      return true;
    }
    case 'warfare_negotiate_truce': {
      const rivalId = cleanStr(p.rivalId, 64);
      if (rivalId) {
        slot.state = negotiateWarTruce(slot.state, rivalId, slot.playerId);
        syncWorldAndWarfareToRoom(room, slot);
      }
      return true;
    }
    case 'warfare_respond_ultimatum': {
      const choice = p.choice === 'pay' ? 'pay' : p.choice === 'defy' ? 'defy' : null;
      if (choice) {
        slot.state = respondToUltimatum(slot.state, choice, slot.playerId);
        syncWorldAndWarfareToRoom(room, slot);
      }
      return true;
    }
    case 'mafia_family_extort': {
      const rivalId = cleanStr(p.rivalId, 32);
      if (rivalId) {
        const prevCash = slot.state.dirtyCash;
        slot.state = executeFamilyExtort(slot.state, rivalId);
        if (slot.state.dirtyCash !== prevCash) {
          syncRivalDeltaToRoom(room, slot);
          syncRoomCouncilToPlayers(room);
        }
      }
      return true;
    }
    default:
      return false;
  }
}

/** Domain 3: Council Sabotage, Lobbying, Godfather Decrees & Shared Elections. */
function handleCouncilAndElectionAction(ctx: ActionContext, type: string, p: UnknownRecord): boolean {
  const { room, slot, sync } = ctx;

  switch (type) {
    case 'council_sabotage': {
      const rivalId = cleanStr(p.rivalId, 32);
      if (!rivalId) return true;
      slot.state.wholesaleListings = room.sharedWholesaleListings;
      slot.state = sabotageRivalSupply(slot.state, rivalId, slot.playerId);
      syncRivalDeltaToRoom(room, slot);
      room.sharedThirst = slot.state.thirst || room.sharedThirst;
      room.sharedMarketControl = slot.state.marketControl;
      room.sharedWholesaleListings = slot.state.wholesaleListings || [];
      syncRoomCouncilToPlayers(room);
      return true;
    }
    case 'council_set_autovote': {
      // BUG-011 Fix: Block autoVoteMode changes after gameOver
      if (slot.state.gameOver) return true;
      const mode = parseAutoVoteMode(p.mode) ?? 'manual';
      slot.autoVoteMode = mode;
      slot.state = {
        ...slot.state,
        council: { ...slot.state.council, autoVoteMode: mode },
      };
      if (
        room.council.electionPending &&
        !slot.state.gameOver &&
        !room.electionVotes[slot.playerId] &&
        mode !== 'manual'
      ) {
        const ids = (room.council.candidates || buildElectionCandidates(room)).map((c) => c.id);
        room.electionVotes[slot.playerId] = pickAutoVoteTarget(
          ids,
          slot.playerId,
          mode,
          room.prngState ^ room.day
        );
        sync.checkAndFinalizeSharedElection(room, false);
      }
      return true;
    }
    case 'council_lobby': {
      const rivalId = cleanStr(p.rivalId, 32);
      if (!rivalId) return true;
      const prevBribed = slot.bribedRivals.includes(rivalId);
      slot.state = lobbyRival(slot.state, rivalId, slot.playerId);
      const nowBribed = slot.state.rivals.find((r) => r.id === rivalId)?.bribedForElection;
      if (!prevBribed && nowBribed) {
        slot.bribedRivals.push(rivalId);
        slot.rivalRelations = Object.fromEntries(slot.state.rivals.map((r) => [r.id, r.relation]));
        syncRoomCouncilToPlayers(room);
      }
      return true;
    }
    case 'council_decree': {
      const decree = parseGodfatherDecree(p.decree);
      if (!decree) return true;
      const prevCooldown = slot.state.council.decreeCooldownUntil;
      slot.state.wholesaleListings = room.sharedWholesaleListings;
      slot.state = issueGodfatherDecree(
        slot.state,
        decree,
        cleanStr(p.targetRivalId, 32) || undefined,
        slot.playerId
      );
      if (slot.state.council.decreeCooldownUntil !== prevCooldown) {
        const cdDays = Math.max(
          COUNCIL_CONSTANTS.decreeBaseCooldownDays,
          slot.state.council.decreeCooldownUntil - slot.state.day
        );
        room.council = {
          ...room.council,
          decreeCooldownUntil: room.day + cdDays,
          marketTaxActiveUntil:
            decree === 'market_tax'
              ? room.day + COUNCIL_CONSTANTS.marketTaxDurationDays
              : room.council.marketTaxActiveUntil,
          nextElectionDay:
            decree === 'martial_law'
              ? room.council.nextElectionDay + COUNCIL_CONSTANTS.martialLawDelayDays
              : room.council.nextElectionDay,
          legitimacy: slot.state.council.legitimacy,
        };
        syncRivalDeltaToRoom(room, slot);
        room.sharedThirst = slot.state.thirst || room.sharedThirst;
        room.sharedWholesaleListings = slot.state.wholesaleListings || [];
        syncRoomCouncilToPlayers(room);
      }
      return true;
    }
    case 'council_vote': {
      const candidateId = cleanStr(p.candidateId, 64);
      const validCandidates = room.council.candidates || buildElectionCandidates(room);
      if (
        candidateId &&
        validCandidates.some((c) => c.id === candidateId) &&
        room.council.electionPending &&
        !slot.state.gameOver &&
        !room.electionVotes[slot.playerId]
      ) {
        room.electionVotes[slot.playerId] = candidateId;
        sync.checkAndFinalizeSharedElection(room, false);
      }
      return true;
    }
    case 'force_tally_election': {
      const isManagerCaller = isRoomManager(getRoomGov(room), slot.playerId);
      const deadlinePassed =
        !room.council.electionDeadlineTs || Date.now() >= room.council.electionDeadlineTs;
      if (
        room.council.electionPending &&
        !slot.state.gameOver &&
        (isManagerCaller || deadlinePassed)
      ) {
        if (deadlinePassed) {
          const ids = (room.council.candidates || buildElectionCandidates(room)).map((c) => c.id);
          for (const pl of Object.values(room.players)) {
            if (!pl.state.gameOver && !room.electionVotes[pl.playerId]) {
              room.electionVotes[pl.playerId] = pickAutoVoteTarget(
                ids,
                pl.playerId,
                pl.autoVoteMode === 'random' ? 'random' : 'self',
                room.prngState ^ room.day
              );
            }
          }
        }
        sync.checkAndFinalizeSharedElection(room, true);
      }
      return true;
    }
    default:
      return false;
  }
}

/** Domain 4: Production Assets, Banking, Front/Cargo Upgrades, Debt, Gang & Surrender. */
function handleAssetsFinanceGangAction(ctx: ActionContext, type: string, p: UnknownRecord): boolean {
  const { room, slot, sync } = ctx;
  const ac = ACTION_CONSTANTS;

  switch (type) {
    case 'pay_debt': {
      const amt = posInt(p.amount);
      if (amt) slot.state = payDebt(slot.state, amt, slot.playerId);
      return true;
    }
    case 'surrender': {
      slot.state = surrenderGame(slot.state);
      finalizePlayerGameOver(room, slot, sync);
      return true;
    }
    case 'emergency_loan':
      slot.state = takeEmergencyLoan(slot.state);
      return true;
    case 'street_hustle':
      slot.state = doStreetHustle(slot.state);
      return true;
    case 'asset_build': {
      const typeId = parseAssetTypeId(p.typeId);
      const cityId = parseCityId(p.cityId);
      if (typeId && cityId) {
        slot.state = buildAsset(slot.state, typeId, cityId, slot.playerId);
      }
      return true;
    }
    case 'asset_upgrade':
      slot.state = upgradeAsset(slot.state, cleanStr(p.assetId, 64), slot.playerId);
      return true;
    case 'asset_switch_commodity':
      slot.state = switchAssetCommodity(
        slot.state,
        cleanStr(p.assetId, 64),
        cleanStr(p.commodityId, 32)
      );
      return true;
    case 'asset_set_method': {
      const method = parseProductionMethod(p.method);
      if (method) slot.state = setAssetMethod(slot.state, cleanStr(p.assetId, 64), method);
      return true;
    }
    case 'asset_set_contract': {
      const contract = parseInputContract(p.contract);
      if (contract) slot.state = setAssetContract(slot.state, cleanStr(p.assetId, 64), contract);
      return true;
    }
    case 'asset_toggle_mothball':
      slot.state = toggleMothballAsset(slot.state, cleanStr(p.assetId, 64));
      return true;
    case 'asset_assign_garrison': {
      const delta = boundedInt(p.delta, ac.minGarrisonDelta, ac.maxGarrisonDelta);
      const rankId = p.rankId !== undefined ? parseCombatRankId(p.rankId) : undefined;
      if (p.rankId !== undefined && !rankId) return true;
      if (delta !== null && delta !== 0) {
        slot.state = assignAssetGarrison(
          slot.state,
          cleanStr(p.assetId, 64),
          delta,
          rankId ?? undefined
        );
      }
      return true;
    }
    case 'asset_collect':
      slot.state = collectAssetOutput(slot.state, cleanStr(p.assetId, 64));
      return true;
    case 'asset_liquidate':
      slot.state = liquidateAsset(slot.state, cleanStr(p.assetId, 64));
      return true;
    case 'launder': {
      const amt = posInt(p.amount);
      if (amt) slot.state = launderMoney(slot.state, amt);
      return true;
    }
    case 'upgrade_front':
      slot.state = upgradeFront(slot.state);
      return true;
    case 'downgrade_front':
      slot.state = downgradeFront(slot.state);
      return true;
    case 'upgrade_cargo':
      slot.state = upgradeCargo(slot.state);
      return true;
    case 'downgrade_cargo':
      slot.state = downgradeCargo(slot.state);
      return true;
    case 'gang': {
      const act = parseGangActionType(p.action);
      if (act) slot.state = gangAction(slot.state, act, slot.playerId);
      return true;
    }
    case 'bank_deposit': {
      const amt = posInt(p.amount);
      if (amt) slot.state = depositChecking(slot.state, amt);
      return true;
    }
    case 'bank_withdraw': {
      const amt = posInt(p.amount);
      if (amt) slot.state = withdrawChecking(slot.state, amt);
      return true;
    }
    case 'bank_open_cd': {
      const amt = posInt(p.amount);
      const term = boundedInt(p.termDays, ac.minCdTermDays, ac.maxCdTermDays);
      if (amt && term) slot.state = openCD(slot.state, amt, term);
      return true;
    }
    case 'bank_break_cd': {
      const id = cleanStr(p.id, 64);
      if (id) slot.state = breakCD(slot.state, id);
      return true;
    }
    case 'bank_buy_bond': {
      const amt = posInt(p.amount);
      const kind = parseBondKind(p.kind);
      if (amt && kind) slot.state = buyBond(slot.state, kind, amt);
      return true;
    }
    case 'bank_sell_bond': {
      const id = cleanStr(p.id, 64);
      if (id) slot.state = sellBondEarly(slot.state, id);
      return true;
    }
    case 'bank_unlock_offshore':
      slot.state = unlockOffshore(slot.state);
      return true;
    case 'bank_deposit_offshore': {
      const amt = posInt(p.amount);
      if (amt) slot.state = depositOffshore(slot.state, amt, slot.playerId);
      return true;
    }
    case 'bank_withdraw_offshore': {
      const amt = posInt(p.amount);
      if (amt) slot.state = withdrawOffshore(slot.state, amt);
      return true;
    }
    case 'bank_set_front_mode': {
      const mode = p.mode === 'legit' || p.mode === 'balanced' || p.mode === 'skim' ? p.mode : null;
      if (mode) slot.state = setFrontOperatingMode(slot.state, mode);
      return true;
    }
    case 'bank_take_credit': {
      const amt = posInt(p.amount);
      const term = boundedInt(p.termDays, 5, 60);
      if (amt && term) slot.state = takeBankCreditLoan(slot.state, amt, term);
      return true;
    }
    case 'bank_repay_credit': {
      const id = cleanStr(p.id, 64);
      const amt = posInt(p.amount);
      if (id && amt) slot.state = repayBankCreditLoan(slot.state, id, amt);
      return true;
    }
    case 'bank_repay_lien': {
      const amt = posInt(p.amount);
      if (amt) slot.state = repayBankLien(slot.state, amt);
      return true;
    }
    case 'bank_issue_loan': {
      const tier =
        p.tier === 'merchant' || p.tier === 'broker' || p.tier === 'crew' || p.tier === 'cartel'
          ? p.tier
          : null;
      const amt = posInt(p.amount, 5_000_000_000);
      const term = boundedInt(p.termDays, 1, 365);
      const ratePct = boundedInt(p.interestPct, 1, 250);
      const repaymentDest =
        p.repaymentDest === 'clean' ||
        p.repaymentDest === 'checking' ||
        p.repaymentDest === 'offshore'
          ? p.repaymentDest
          : 'dirty';
      const fundingSource = p.fundingSource === 'offshore' ? 'offshore' : 'local';
      if (tier && amt && term && ratePct) {
        slot.state = issuePlayerLoan(slot.state, tier, amt, term, ratePct, {
          repaymentDest,
          fundingSource,
        });
      }
      return true;
    }
    case 'bank_resolve_loan': {
      const id = cleanStr(p.id, 64);
      const act = p.action === 'enforce' || p.action === 'extend' || p.action === 'seize' ? p.action : null;
      if (id && act) slot.state = resolveDefaultedLoan(slot.state, id, act, slot.playerId);
      return true;
    }
    default:
      return false;
  }
}

/** Domain 5: Raid/Trial Crisis Resolution, Travel/Ready Queueing & Hardened Multiplayer Sandbox. */
function handleCrisisTurnAndSandboxAction(ctx: ActionContext, type: string, p: UnknownRecord): boolean {
  const { room, slot, clientIp, rateLimiter, sync } = ctx;
  const ac = ACTION_CONSTANTS;

  switch (type) {
    case 'raid_choice': {
      const choice = parseRaidChoice(p.choice);
      if (!choice) return true;
      const res = resolveRaidChoice(slot.state, choice, slot.playerId, true);
      slot.state =
        res.ar || res.en ? appendLog(res.nextState, res.logType, res.ar, res.en) : res.nextState;
      if ((res.deferredDays ?? 0) > 0) {
        slot.inCustodyDaysLeft = (slot.inCustodyDaysLeft ?? 0) + (res.deferredDays ?? 0);
        slot.ready = true;
      }
      return true;
    }
    case 'trial_choice': {
      const choice = parseTrialChoice(p.choice);
      if (!choice) return true;
      const targetRivalId = cleanStr(p.targetRivalId, 32) || undefined;
      const res = resolveTrialChoice(slot.state, choice, targetRivalId, slot.playerId, true);
      slot.state =
        res.ar || res.en ? appendLog(res.nextState, res.logType, res.ar, res.en) : res.nextState;
      if ((res.deferredDays ?? 0) > 0) {
        slot.inCustodyDaysLeft = (slot.inCustodyDaysLeft ?? 0) + (res.deferredDays ?? 0);
        slot.ready = true;
      }
      if (choice === 'flip' && targetRivalId) {
        syncRivalDeltaToRoom(room, slot);
        room.sharedWholesaleListings = slot.state.wholesaleListings || [];
        syncRoomCouncilToPlayers(room);
      }
      return true;
    }
    case 'queue_travel': {
      const cityId = parseCityId(p.cityId);
      const targetCity = cityId ? CITY_MAP[cityId] : undefined;
      const nw = getNetWorth(slot.state, slot.playerId);
      const wantBribe = Boolean(p.withBribe);
      if (
        cityId &&
        targetCity &&
        cityId !== slot.state.cityId &&
        (targetCity.unlockMinNetWorth <= 0 || nw >= targetCity.unlockMinNetWorth) &&
        !isLayingLow(slot.state) &&
        !slot.inTransit &&
        !room.council.electionPending &&
        !slot.state.activeRaid &&
        !slot.state.activeTrial &&
        !slot.state.gameOver
      ) {
        const crossBorder = isCrossBorderRoute(slot.state.cityId, cityId);
        const bribeApplies = wantBribe && doesCustomsBribeApply(slot.state, cityId);
        const heatFx = getHeatEffects(slot.state.heat);
        const blockedByNoFly =
          crossBorder &&
          (heatFx.internationalBlocked || isWantedNoFlyActive(slot.state)) &&
          !slot.state.gang.hasFakePassport &&
          !bribeApplies;
        const bribeCost = bribeApplies ? getCustomsBribeCost(slot.state, cityId) : 0;
        const totalTripCost = targetCity.travelCost + bribeCost;
        const availFunds =
          safeNonNeg(slot.state.dirtyCash) +
          safeNonNeg(slot.state.cleanCash) +
          safeNonNeg(slot.state.bank?.checking);

        if (!blockedByNoFly && availFunds >= totalTripCost) {
          slot.pendingTravel = { cityId, withBribe: wantBribe };
          slot.ready = true;
        }
      }
      return true;
    }
    case 'toggle_ready':
      if (
        !room.council.electionPending &&
        !slot.state.activeRaid &&
        !slot.state.activeTrial &&
        !slot.state.gameOver
      ) {
        slot.ready = !slot.ready;
        if (!slot.ready) {
          slot.pendingTravel = null;
        }
      }
      return true;
    case 'sandbox_action': {
      // BUG-009 Fix: Block sandbox_action mutations after gameOver
      if (slot.state.gameOver) return true;
      const actRec = asUnknownRecord(p.action);
      if (!canUseSandbox(room, slot) || typeof actRec.kind !== 'string') return true;
      if (BLOCKED_MP_SANDBOX_KINDS.has(actRec.kind)) return true;

      const act = actRec as unknown as SandboxAction;
      if (act.kind === 'fast_forward') {
        if (!rateLimiter.allow(clientIp, 'sandbox_ff', 3, 60_000)) return true;
        const steps = boundedInt(act.days, 1, ac.maxSandboxFastForwardDays) ?? 1;
        for (let s = 0; s < steps; s++) {
          if (room.council.electionPending) break;
          if (!sync.tryAdvanceRoomTurn(room, true)) break;
        }
        return true;
      }

      if (act.kind === 'jump_election_eve') {
        if (!rateLimiter.allow(clientIp, 'sandbox_ff', 3, 60_000)) return true;
        const rawSteps = room.council.nextElectionDay - room.day - 1;
        const steps = clamp(rawSteps, 0, ac.maxSandboxFastForwardDays);
        for (let s = 0; s < steps; s++) {
          if (room.council.electionPending) break;
          if (!sync.tryAdvanceRoomTurn(room, true)) break;
        }
        return true;
      }

      slot.state = applySandboxAction(slot.state, act);
      if (act.kind === 'become_godfather') {
        clearElectionTimer(room);
        room.council = {
          ...room.council,
          godfatherId: slot.playerId,
          godfatherNameAr: slot.name,
          godfatherNameEn: slot.name,
          decreeCooldownUntil: room.day,
          electionPending: false,
          electionDeadlineTs: null,
        };
        syncRoomCouncilToPlayers(room);
      } else if (act.kind === 'trigger_election_now') {
        room.council.nextElectionDay = room.day;
        sync.startSharedElection(room);
        syncRoomCouncilToPlayers(room);
      } else if (act.kind === 'reset_decree_cooldown') {
        room.council.decreeCooldownUntil = room.day;
        syncRoomCouncilToPlayers(room);
      } else if (act.kind === 'set_market_item') {
        room.sharedSaturation = slot.state.saturation;
        room.sharedThirst = slot.state.thirst || room.sharedThirst;
        syncSharedEconomyToPlayers(room);
      } else if (act.kind === 'spawn_map_event' || act.kind === 'clear_map_events') {
        room.sharedMapEvents = slot.state.mapEvents || [];
        syncSharedEconomyToPlayers(room);
      }
      return true;
    }
    case 'sandbox_force_turn':
      if (canUseSandbox(room, slot)) {
        // BUG-005 Fix: Enforce same 3/min sandbox_ff rate limit on sandbox_force_turn
        if (!rateLimiter.allow(clientIp, 'sandbox_ff', 3, 60_000)) {
          ctx.emitError('تم تجاوز حد تسريع الأيام (3/دقيقة) / Fast-forward rate limit exceeded');
          return true;
        }
        sync.tryAdvanceRoomTurn(room, true);
      }
      return true;
    default:
      return false;
  }
}

/** Domain 6: Room Governance (Kick, Lock, Password, Promote/Demote Admin, Transfer Host). */
async function handleGovernanceAction(
  ctx: ActionContext,
  type: string,
  p: UnknownRecord
): Promise<boolean> {
  const { room, rooms, slot, clientIp, rateLimiter, sync, emitError, notifyKickedSocket } = ctx;

  switch (type) {
    case 'kick_player': {
      const targetId = cleanStr(p.targetPlayerId, 48);
      const targetSlot = targetId ? room.players[targetId] : undefined;
      if (!targetId || !targetSlot) return true;
      const nextGov = applyKickPlayer(
        getRoomGov(room),
        slot.playerId,
        targetId,
        Object.keys(room.players)
      );
      if (!nextGov) {
        emitError('لا تملك صلاحية طرد هذا اللاعب / Not authorized to kick this player');
        return true;
      }
      const kickedName = targetSlot.name;
      const kickedSocketId = targetSlot.socketId;
      const kickedIpHash = targetSlot.lastIpHash;
      delete room.players[targetId];
      delete room.electionVotes[targetId];
      purgePlayerListings(room, targetId);
      clearGhostGodfather(room, targetId);
      applyRoomGov(room, nextGov);
      if (kickedIpHash) {
        const nextIps = new Set(room.kickedIpHashes || []);
        nextIps.add(kickedIpHash);
        room.kickedIpHashes = Array.from(nextIps).slice(-ROOM_SYNC_CONSTANTS.maxKickedIpHashes);
      }
      if (kickedSocketId) {
        notifyKickedSocket(
          kickedSocketId,
          room.code,
          `تم طردك من الغرفة بواسطة ${slot.name} / You were kicked from the room by ${slot.name}`
        );
      }
      for (const pl of Object.values(room.players)) {
        pl.state = appendLog(
          pl.state,
          'warn',
          `تم طرد ${kickedName} من الغرفة بواسطة ${slot.name}.`,
          `${kickedName} was kicked from the room by ${slot.name}.`
        );
      }
      syncSharedEconomyToPlayers(room);
      if (room.council.electionPending) {
        room.council.candidates = buildElectionCandidates(room);
        sync.checkAndFinalizeSharedElection(room);
      }
      return true;
    }
    case 'toggle_room_lock': {
      const nextGov = applyToggleRoomLock(getRoomGov(room), slot.playerId);
      if (!nextGov) {
        emitError('هذه الصلاحية للهوست والـ Admins فقط / Host or Admin only');
        return true;
      }
      applyRoomGov(room, nextGov);
      for (const pl of Object.values(room.players)) {
        pl.state = appendLog(
          pl.state,
          'info',
          nextGov.isLocked
            ? `تم قفل الغرفة بواسطة ${slot.name} (لا دخول للاعبين جدد).`
            : `تم فتح الغرفة بواسطة ${slot.name} لاستقبال لاعبين جدد.`,
          nextGov.isLocked
            ? `Room locked by ${slot.name} (no new players can join).`
            : `Room unlocked by ${slot.name} (open for new players).`
        );
      }
      return true;
    }
    case 'set_room_password': {
      if (!rateLimiter.allow(clientIp, 'set_room_password', 5, 60_000)) {
        emitError('محاولات كثيرة لتغيير كلمة السر / Too many password updates');
        return true;
      }
      if (!canSetRoomPassword(getRoomGov(room), slot.playerId)) {
        emitError('هذه الصلاحية للهوست والـ Admins فقط / Host or Admin only');
        return true;
      }
      const nextPass = cleanStr(p.password, 32);
      if (nextPass) {
        const salt = crypto.randomBytes(16).toString('hex');
        const computedHash = await hashRoomPasswordAsync(nextPass, salt);
        // S3-01 Re-verify room & manager role AFTER async scrypt
        if (
          rooms[room.code] !== room ||
          !room.players[slot.playerId] ||
          !canSetRoomPassword(getRoomGov(room), slot.playerId)
        ) {
          return true;
        }
        room.passwordSalt = salt;
        room.passwordHash = computedHash;
      } else {
        room.passwordSalt = null;
        room.passwordHash = null;
      }
      for (const pl of Object.values(room.players)) {
        pl.state = appendLog(
          pl.state,
          'info',
          nextPass
            ? `تم تعيين/تحديث كلمة سر الغرفة بواسطة ${slot.name}.`
            : `تمت إزالة كلمة سر الغرفة بواسطة ${slot.name}.`,
          nextPass
            ? `Room password was updated by ${slot.name}.`
            : `Room password was removed by ${slot.name}.`
        );
      }
      return true;
    }
    case 'promote_admin': {
      const targetId = cleanStr(p.targetPlayerId, 48);
      const targetSlot = targetId ? room.players[targetId] : undefined;
      if (!targetId || !targetSlot) return true;
      const nextGov = applyPromoteAdmin(
        getRoomGov(room),
        slot.playerId,
        targetId,
        Object.keys(room.players)
      );
      if (!nextGov) {
        emitError('ترقية الـ Admin حصرية لصاحب الغرفة فقط / Host only');
        return true;
      }
      applyRoomGov(room, nextGov);
      for (const pl of Object.values(room.players)) {
        pl.state = appendLog(
          pl.state,
          'success',
          `تمت ترقية ${targetSlot.name} إلى Admin بكامل صلاحيات الإدارة!`,
          `${targetSlot.name} was promoted to Room Admin with full management privileges!`
        );
      }
      return true;
    }
    case 'demote_admin': {
      const targetId = cleanStr(p.targetPlayerId, 48);
      const targetSlot = targetId ? room.players[targetId] : undefined;
      if (!targetId || !targetSlot) return true;
      const nextGov = applyDemoteAdmin(
        getRoomGov(room),
        slot.playerId,
        targetId,
        Object.keys(room.players)
      );
      if (!nextGov) {
        emitError('تنزيل الـ Admin حصري لصاحب الغرفة فقط / Host only');
        return true;
      }
      applyRoomGov(room, nextGov);
      for (const pl of Object.values(room.players)) {
        pl.state = appendLog(
          pl.state,
          'info',
          `تم سحب صلاحيات Admin من ${targetSlot.name}.`,
          `${targetSlot.name} was demoted from Room Admin.`
        );
      }
      return true;
    }
    case 'transfer_host': {
      const targetId = cleanStr(p.targetPlayerId, 48);
      const targetSlot = targetId ? room.players[targetId] : undefined;
      if (!targetId || !targetSlot) return true;
      const nextGov = applyTransferHost(
        getRoomGov(room),
        slot.playerId,
        targetId,
        Object.keys(room.players)
      );
      if (!nextGov) {
        emitError('نقل ملكية الغرفة حصري لصاحب الغرفة فقط / Host only');
        return true;
      }
      applyRoomGov(room, nextGov);
      for (const pl of Object.values(room.players)) {
        pl.state = appendLog(
          pl.state,
          'success',
          `تم نقل قيادة الغرفة (Host) إلى ${targetSlot.name}!`,
          `Room Host ownership transferred to ${targetSlot.name}!`
        );
      }
      return true;
    }
    default:
      return false;
  }
}

/**
 * Top-level authoritative action dispatcher (replaces 1,079-line monolith in `server/index.ts`).
 * Enforces replay-guard, transit/custody lock, queued-travel invalidation, bankruptcy check,
 * turn advancement, persistence, and room broadcast.
 */
export async function dispatchPlayerAction(
  ctx: ActionContext,
  input: {
    type: string;
    payload: UnknownRecord;
    hasActionSeq: boolean;
    actionSeq: number | null;
  }
): Promise<boolean> {
  const { room, slot, sync } = ctx;
  const { type, payload: p, hasActionSeq, actionSeq } = input;

  // BUG-001 Fix: Mandatory monotonic per-session actionSeq replay guard (omitting actionSeq is now strictly rejected!)
  if (!hasActionSeq || actionSeq === null || actionSeq <= (slot.lastActionSeq ?? 0)) {
    ctx.emitError('تسلسل إجراء غير صالح أو مكرر / Invalid or missing actionSeq');
    return false;
  }
  slot.lastActionSeq = actionSeq;

  const isLockedInTransitOrCustody =
    Boolean(slot.inTransit) || (slot.inCustodyDaysLeft ?? 0) > 0;
  const isGovernanceAction = GOVERNANCE_ACTIONS.has(type);

  if (isLockedInTransitOrCustody && !isGovernanceAction && !TRANSIT_ALLOWED_ACTIONS.has(type)) {
    return false;
  }

  // BUG-008 Fix: Any non-governance gameplay action by a ready player (with or without pendingTravel) cancels ready state!
  if (
    (slot.ready || slot.pendingTravel) &&
    !isGovernanceAction &&
    type !== 'queue_travel' &&
    type !== 'toggle_ready' &&
    type !== 'council_set_autovote'
  ) {
    slot.pendingTravel = null;
    slot.ready = false;
  }

  const handled =
    handleMarketAndStashAction(ctx, type, p) ||
    handleHeatLawMafiaAction(ctx, type, p) ||
    handleCouncilAndElectionAction(ctx, type, p) ||
    handleAssetsFinanceGangAction(ctx, type, p) ||
    handleCrisisTurnAndSandboxAction(ctx, type, p) ||
    (await handleGovernanceAction(ctx, type, p));

  // BUG-012 & BUG-014 Fix: Reject unknown action types immediately (zero DB save, zero broadcast, explicit room_error!)
  if (!handled) {
    ctx.emitError('نوع إجراء غير معروف / Unknown action type');
    return false;
  }

  if (type !== 'sandbox_action') {
    const wasOver = slot.state.gameOver;
    slot.state = checkBankruptcy(slot.state, slot.playerId);
    if (!wasOver && slot.state.gameOver) {
      finalizePlayerGameOver(room, slot, sync);
    }
  }

  sync.tryAdvanceRoomTurn(room);
  sync.persistRoom(room);
  sync.broadcastRoom(room);
  return true;
}
