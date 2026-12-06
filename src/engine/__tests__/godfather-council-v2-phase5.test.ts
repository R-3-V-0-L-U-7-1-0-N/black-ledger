import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import { hydrateSavedState } from '../../utils/saveManager';
import { computeOperationalAlerts } from '../alerts';
import { buildAsset, processDailyAssetsTick } from '../assets';
import {
  issueExpandedCouncilDecree,
  processRivalsAndCouncilTurn,
} from '../council';
import {
  COUNCIL_V2_CONFIG,
  evaluateCouncilCoup,
  getActiveCouncilDecrees,
  getCouncilCustomsModifiers,
  getCouncilLegitimacy,
  getCouncilMarketModifiers,
  getCouncilPrecursorModifiers,
  isActorCouncilSanctioned,
  isPaxMafiosaActive,
} from '../councilDecrees';
import { buyPrecursors } from '../economy';
import { calculateCustomsRisk, generateCityPrices, getCustomsBribeCost } from '../market';
import { buildWorldMarketContext } from '../monopoly';
import { advanceDays, createInitialState } from '../turnProcessor';
import { GameState } from '../types';
import { normalizeUnderworldRepState } from '../underworld';
import { raidRivalFacility } from '../warfare';

function makePlayerGodfatherState(seed: number, mode: 'tycoon' | 'domination' = 'tycoon'): GameState {
  const base = createInitialState('90d', seed, 'medium', mode);
  const normGang = normalizeGangState(base.gang);
  return {
    ...base,
    dirtyCash: 500_000,
    cleanCash: 100_000,
    frontLevel: 4,
    cargoLevel: 4,
    gang: normalizeGangState({
      ...normGang,
      combatUnits: { soldiers: 8, sicarios: 6, militia: 4, specops: 4 },
      arsenal: {
        ...normGang.arsenal,
        rifle_ak: { qty: 10, ammo: 80, condition: 100 },
      },
    }),
    council: {
      ...base.council,
      godfatherId: 'player',
      godfatherNameAr: 'أنت (الزعيم)',
      godfatherNameEn: 'You (Boss)',
      decreeCooldownUntil: 1,
      legitimacy: COUNCIL_V2_CONFIG.initialLegitimacy,
      activeDecrees: [],
    },
  };
}

describe('Phase 5 — Godfather Council 2.0 (Expanded Market & War Decrees, Legitimacy & Emergency Coup)', () => {
  it('1. Market Embargo & Cartel Price Floor genuinely shift live city stock & prices + enforce 2-decree concurrency cap', () => {
    const gf = makePlayerGodfatherState(95001, 'tycoon');

    // Enact Market Embargo on Cocaine in Miami
    const withEmbargo = issueExpandedCouncilDecree(
      gf,
      'market_embargo',
      { cityId: 'miami', commodityId: 'cocaine' },
      'player'
    );
    expect(getActiveCouncilDecrees(withEmbargo.council, withEmbargo.day).length).toBe(1);
    expect(getCouncilLegitimacy(withEmbargo.council)).toBe(
      COUNCIL_V2_CONFIG.initialLegitimacy + COUNCIL_V2_CONFIG.decrees.market_embargo.legitimacyDelta
    );

    const embMod = getCouncilMarketModifiers(withEmbargo.council, 'miami', 'cocaine', 'stimulants', withEmbargo.day);
    expect(embMod.embargoed).toBe(true);
    expect(embMod.stockMult).toBe(COUNCIL_V2_CONFIG.embargoStockMult);
    expect(embMod.priceMult).toBe(COUNCIL_V2_CONFIG.embargoPriceMult);

    // Pick deterministic non-crackdown seed to verify live generateCityPrices stock drop & price jump
    let pickedSeed = -1;
    let pBase = generateCityPrices('miami', {}, null, 95010, 'medium', false, {}, [], gf.gang, 1, buildWorldMarketContext(gf, 'miami')).prices.cocaine;
    for (let sd = 95010; sd < 95060; sd++) {
      const cand = generateCityPrices('miami', {}, null, sd, 'medium', false, {}, [], gf.gang, 1, buildWorldMarketContext(gf, 'miami')).prices.cocaine;
      if (cand.status !== 'crackdown' && cand.stock > 4) {
        pickedSeed = sd;
        pBase = cand;
        break;
      }
    }
    expect(pickedSeed).toBeGreaterThan(0);
    const pEmbargo = generateCityPrices(
      'miami',
      {},
      null,
      pickedSeed,
      'medium',
      false,
      {},
      [],
      withEmbargo.gang,
      1,
      buildWorldMarketContext(withEmbargo, 'miami')
    ).prices.cocaine;
    expect(pEmbargo.stock).toBeLessThan(pBase.stock);
    expect(pEmbargo.price).toBeGreaterThan(pBase.price);

    // Enact 2nd decree (Price Floor on Pharma) after cooldown clears -> succeeds
    const readyFor2nd: GameState = {
      ...withEmbargo,
      council: { ...withEmbargo.council, decreeCooldownUntil: 1 },
    };
    const withTwo = issueExpandedCouncilDecree(readyFor2nd, 'price_floor', { category: 'pharma' }, 'player');
    expect(getActiveCouncilDecrees(withTwo.council, withTwo.day).length).toBe(2);

    // Attempt 3rd concurrent decree -> strictly blocked by maxActiveDecrees=2 cap!
    const readyFor3rd: GameState = {
      ...withTwo,
      council: { ...withTwo.council, decreeCooldownUntil: 1 },
    };
    const blocked3rd = issueExpandedCouncilDecree(readyFor3rd, 'precursor_quota', {}, 'player');
    expect(blocked3rd).toBe(readyFor3rd);
  });

  it('2. Precursor Quota Redirect & Syndicate Customs Corridor apply real discounts to barrels, chemical labs, customs risk & bribes', () => {
    const gf = makePlayerGodfatherState(95002, 'tycoon');

    // A) Precursor Quota (-25% barrel cost & -15% chemical batch inputs)
    const atPort: GameState = { ...gf, cityId: 'rotterdam', precursors: 0 };
    const beforeBuy = buyPrecursors(atPort, 10, 'player');
    const normalCost = atPort.dirtyCash - beforeBuy.dirtyCash;

    const withQuota = issueExpandedCouncilDecree(atPort, 'precursor_quota', {}, 'player');
    expect(getCouncilPrecursorModifiers(withQuota.council, 'player', withQuota.day).buyMult).toBe(0.75);
    const afterQuotaBuy = buyPrecursors(withQuota, 10, 'player');
    const discountedCost = withQuota.dirtyCash - afterQuotaBuy.dirtyCash;
    expect(discountedCost).toBeLessThan(normalCost);

    // Chemical lab batch input discount
    const labBase = buildAsset({ ...gf, cityId: 'tijuana', precursors: 20 }, 'synthetic_lab', 'tijuana', 'player');
    const labQuota = issueExpandedCouncilDecree(labBase, 'precursor_quota', {}, 'player');
    const tickNormal = processDailyAssetsTick({
      ...labBase,
      assets: [{ ...labBase.assets[0], cycleProgress: 1 }],
    });
    const tickQuota = processDailyAssetsTick({
      ...labQuota,
      assets: [{ ...labQuota.assets[0], cycleProgress: 1 }],
    });
    expect(tickQuota.inputCostSpent).toBeLessThan(tickNormal.inputCostSpent);

    // B) Syndicate Customs Corridor (-30% customs risk & -20% bribe cost)
    const loaded: GameState = {
      ...gf,
      cityId: 'tijuana',
      heat: 30,
      inventory: { cocaine: { qty: 20, avgCost: 900, purity: 1 } },
    };
    const riskBefore = calculateCustomsRisk(loaded, 'tokyo', false);
    const bribeBefore = getCustomsBribeCost(loaded, 'tokyo');

    const withCorridor = issueExpandedCouncilDecree(loaded, 'customs_corridor', { cityId: 'tokyo' }, 'player');
    expect(getCouncilCustomsModifiers(withCorridor.council, 'tijuana', 'tokyo', withCorridor.day).corridorActive).toBe(true);
    expect(calculateCustomsRisk(withCorridor, 'tokyo', false)).toBeLessThan(riskBefore);
    expect(getCustomsBribeCost(withCorridor, 'tokyo')).toBeLessThan(bribeBefore);
  });

  it('3. War Decrees (Pax Mafiosa & Commission Sanction): Mode-gated, enforces -300 Outlaw penalty on breaking ceasefire & grants Casus Belli on sanctioned Dons', () => {
    // War decrees are blocked in Tycoon mode
    const tycoonGf = makePlayerGodfatherState(95003, 'tycoon');
    expect(issueExpandedCouncilDecree(tycoonGf, 'pax_mafiosa', {}, 'player')).toBe(tycoonGf);

    // In Cartel War (Domination) mode, Pax Mafiosa clears active wars and punishes breaking ceasefire by -300 Infamy!
    const domGf = makePlayerGodfatherState(95004, 'domination');
    const marco = domGf.syndicateWorld!.dons.marco;
    const site = marco.assets[0];
    const withWar: GameState = {
      ...domGf,
      cityId: site.cityId,
      warfare: {
        ...domGf.warfare!,
        activeWars: [
          {
            id: 'w-test',
            actorA: 'player',
            actorB: 'marco',
            startedDay: 1,
            expiresDay: 15,
            aggressorId: 'player',
            casualtiesA: 0,
            casualtiesB: 0,
          },
        ],
      },
    };
    const afterPax = issueExpandedCouncilDecree(withWar, 'pax_mafiosa', {}, 'player');
    expect(isPaxMafiosaActive(afterPax.council, afterPax.day)).toBe(true);
    expect(afterPax.warfare!.activeWars.length).toBe(0);
    const uwAfterPax = normalizeUnderworldRepState(afterPax.underworldRep).score;

    // Breaking Pax Mafiosa by raiding an unsanctioned Don inflicts -300 Infamy!
    const brokePaxState = raidRivalFacility(afterPax, 'marco', site.id, 'smash_grab', 'player');
    expect(normalizeUnderworldRepState(brokePaxState.underworldRep).score).toBe(
      uwAfterPax + COUNCIL_V2_CONFIG.paxMafiosaBreakInfamy
    );

    // Commission Sanction strips Grace Period & grants valid Casus Belli (+65 Honor on strike)
    const graceDom: GameState = {
      ...domGf,
      cityId: site.cityId,
      syndicateWorld: {
        ...domGf.syndicateWorld!,
        dons: {
          ...domGf.syndicateWorld!.dons,
          marco: { ...marco, commissionGraceUntilDay: domGf.day + 10 },
        },
      },
    };
    const afterSanction = issueExpandedCouncilDecree(graceDom, 'council_sanction', { targetRivalId: 'marco' }, 'player');
    expect(isActorCouncilSanctioned(afterSanction.council, 'marco', afterSanction.day)).toBe(true);
    const struckSanctioned = raidRivalFacility(afterSanction, 'marco', site.id, 'smash_grab', 'player');
    expect(normalizeUnderworldRepState(struckSanctioned.underworldRep).score).toBeGreaterThan(0);
  });

  it('4. Council Legitimacy & Emergency Coup: Low legitimacy + 4 hostile Dons triggers Coup Warning Alert & forces Emergency Snap Election', () => {
    const gf = makePlayerGodfatherState(95005, 'tycoon');
    const tyrannical: GameState = {
      ...gf,
      rivals: gf.rivals.map((r, idx) => ({ ...r, relation: idx < 5 ? -50 : 10 })),
      council: {
        ...gf.council,
        legitimacy: 18,
        nextElectionDay: 30,
        electionPending: false,
      },
    };

    expect(computeOperationalAlerts(tyrannical).some((a) => a.id === 'council_coup_risk')).toBe(true);
    const coupCheck = evaluateCouncilCoup(tyrannical.council, tyrannical.rivals);
    expect(coupCheck.triggered).toBe(true);
    expect(coupCheck.hostileCount).toBe(5);

    const turnRes = processRivalsAndCouncilTurn(tyrannical, 'player');
    expect(turnRes.nextCouncil.electionPending).toBe(true);
    expect(turnRes.logs.some((l) => l.en.includes('COMMISSION COUP'))).toBe(true);
  });

  it('5. Multi-day Simulation & Legacy Save Hydration preserve Council 2.0 legitimacy & activeDecrees cleanly', () => {
    const gf = makePlayerGodfatherState(95006, 'tycoon');
    const withDecree = issueExpandedCouncilDecree(gf, 'price_floor', { category: 'pharma' }, 'player');
    const advanced = advanceDays(withDecree, 3);
    expect(getActiveCouncilDecrees(advanced.council, advanced.day).length).toBe(1);

    const legacy = {
      ...advanced,
      council: {
        ...advanced.council,
        legitimacy: undefined,
        activeDecrees: undefined,
      },
    };
    const hydrated = hydrateSavedState(legacy);
    expect(hydrated.council.legitimacy).toBe(COUNCIL_V2_CONFIG.initialLegitimacy);
    expect(hydrated.council.activeDecrees).toEqual([]);
  });
});
