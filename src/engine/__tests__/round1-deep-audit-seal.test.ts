import { describe, expect, it } from 'vitest';
import { SPONSORSHIP_CONFIG } from '../../data/syndicates';
import { normalizeGangState } from '../../data/upgrades';
import {
  issueExpandedCouncilDecree,
  issueGodfatherDecree,
  processRivalsAndCouncilTurn,
} from '../council';
import { COUNCIL_V2_CONFIG } from '../councilDecrees';
import { hoardMarketToStash, openOrUpgradeStashHouse } from '../economy';
import { generateCityPrices } from '../market';
import { applyMarketShareGain, setCityCartelPolicy } from '../monopoly';
import { applySandboxAction } from '../sandbox';
import { sponsorRisingCrew } from '../syndicates';
import {
  advanceDays,
  buyCommodity,
  createInitialState,
  sellCommodity,
} from '../turnProcessor';
import { GameState } from '../types';
import { normalizeUnderworldRepState } from '../underworld';
import { executeStrongholdElimination, raidRivalFacility } from '../warfare';
import { estimateCargoPayoutInCity } from '../worldEvents';

describe('Round 1 Deep Audit Seal — All 10 Red-Team Exploits & Logic Bugs Closed', () => {
  it('1. P0 #1 Fix: Monopoly Squeeze Round-Trip Exploit is 100% closed on Buy->Sell AND Hoard->Sell', () => {
    const base = createInitialState('90d', 99101, 'medium');
    const miamiPrices = generateCityPrices('miami', {}, null, 99102, 'medium').prices;
    const readyPrices = {
      ...miamiPrices,
      cocaine: { ...miamiPrices.cocaine, price: 2000, stock: 50, maxStock: 50, demand: 50, maxDemand: 50 },
    };

    let s: GameState = {
      ...base,
      cityId: 'miami',
      heat: 10,
      dirtyCash: 300_000,
      prices: readyPrices,
      marketControl: applyMarketShareGain(
        applyMarketShareGain(base.marketControl, 'miami', 'cocaine', 'player', 85),
        'miami',
        'crack',
        'player',
        85
      ),
    };
    s = setCityCartelPolicy(s, 'miami', 'squeeze');

    const startCash = s.dirtyCash;
    const afterBuy = buyCommodity(s, 'cocaine', 10, 'player');
    const afterRoundTrip = sellCommodity(afterBuy, 'cocaine', 10, 'player');
    expect(afterRoundTrip.dirtyCash).toBeLessThanOrEqual(startCash);

    const withStash = openOrUpgradeStashHouse(s, 'player');
    const cashBeforeHoard = withStash.dirtyCash;
    const afterHoard = hoardMarketToStash(withStash, 'cocaine', 10, 'player');
    expect(cashBeforeHoard - afterHoard.dirtyCash).toBeGreaterThanOrEqual(Math.round(2000 * 1.3) * 10);
  });

  it('2. P0 #2 & P1 #4 Fixes: Stronghold Hit enforces Anti-Teleport & Pax Mafiosa; Jammed RPG gets zero +35% bonus', () => {
    const dom = createInitialState('90d', 99102, 'medium', 'domination');
    const normGang = normalizeGangState(dom.gang);
    const armed: GameState = {
      ...dom,
      dirtyCash: 400_000,
      cargoLevel: 4,
      gang: normalizeGangState({
        ...normGang,
        combatUnits: { soldiers: 6, sicarios: 4, militia: 2, specops: 2 },
        arsenal: {
          ...normGang.arsenal,
          rifle_ak: { qty: 6, ammo: 60, condition: 100 },
          rpg_7: { qty: 1, ammo: 2, condition: 0 },
        },
      }),
    };

    const site = armed.syndicateWorld!.dons.marco.assets[0];
    const afterJammedRaid = raidRivalFacility({ ...armed, cityId: site.cityId }, 'marco', site.id, 'loot_burn', 'player');
    expect(normalizeGangState(afterJammedRaid.gang).arsenal.rpg_7.ammo).toBe(2);

    const crippledMarco: GameState = {
      ...armed,
      cityId: 'tokyo',
      syndicateWorld: {
        ...armed.syndicateWorld!,
        dons: {
          ...armed.syndicateWorld!.dons,
          marco: { ...armed.syndicateWorld!.dons.marco, assets: [], firepower: 30 },
        },
      },
    };
    expect(executeStrongholdElimination(crippledMarco, 'marco', 'player')).toBe(crippledMarco);

    const withPax: GameState = {
      ...crippledMarco,
      cityId: crippledMarco.syndicateWorld!.dons.marco.homeCityId,
      council: {
        ...crippledMarco.council,
        godfatherId: 'player',
        activeDecrees: [
          {
            id: 'pax-test',
            kind: 'pax_mafiosa',
            issuedBy: 'player',
            issuedDay: 1,
            expiresDay: 11,
            titleAr: 'هدنة',
            titleEn: 'Pax Mafiosa',
          },
        ],
      },
    };
    let hitDone: GameState | null = null;
    for (let sd = 99200; sd < 99230; sd++) {
      const res = executeStrongholdElimination({ ...withPax, prngState: sd }, 'marco', 'player');
      if (!res.syndicateWorld!.dons.marco) {
        hitDone = res;
        break;
      }
    }
    expect(hitDone).not.toBeNull();
    expect(normalizeUnderworldRepState(hitDone!.underworldRep).score).toBe(
      COUNCIL_V2_CONFIG.paxMafiosaBreakInfamy
    );
  });

  it('3. P1 #6, #7, #9 Fixes: Max 2 Vassals cap, Zero empty solo elections, & Godfather Decrees draw from Checking', () => {
    let s: GameState = {
      ...createInitialState('90d', 99103, 'medium'),
      dirtyCash: 500_000,
    };
    const crewIds = Object.keys(s.syndicateWorld!.risingCrews);
    expect(crewIds.length).toBeGreaterThanOrEqual(3);

    s = sponsorRisingCrew(s, crewIds[0], 'player');
    s = sponsorRisingCrew(s, crewIds[1], 'player');
    const after3rd = sponsorRisingCrew(s, crewIds[2], 'player');
    expect(SPONSORSHIP_CONFIG.maxActiveVassals).toBe(2);
    expect(after3rd.syndicateWorld!.risingCrews[crewIds[2]].sponsorId).toBeNull();

    const soloKing: GameState = {
      ...s,
      day: 30,
      rivals: [],
      council: { ...s.council, nextElectionDay: 30, electionPending: false },
    };
    const cTurn = processRivalsAndCouncilTurn(soloKing, 'player');
    expect(cTurn.nextCouncil.electionPending).toBe(false);
    expect(cTurn.nextCouncil.godfatherId).toBe('player');

    const bankOnlyGf: GameState = {
      ...s,
      dirtyCash: 0,
      cleanCash: 0,
      bank: { ...s.bank, checking: 50_000 },
      council: { ...s.council, godfatherId: 'player', decreeCooldownUntil: 1 },
    };
    const afterBribe = issueGodfatherDecree(bankOnlyGf, 'bribe_precinct', undefined, 'player');
    expect(afterBribe.bank.checking).toBe(42_000);
    const afterFloor = issueExpandedCouncilDecree(
      { ...bankOnlyGf, council: { ...bankOnlyGf.council, decreeCooldownUntil: 1 } },
      'price_floor',
      { category: 'pharma' },
      'player'
    );
    expect(afterFloor.bank.checking).toBe(40_000);
  });

  it('4. P1 #8 & P2 #10 Fixes: Travel profit preview includes 2.0 modifiers & Sandbox 2.0 actions work cleanly', () => {
    const base: GameState = {
      ...createInitialState('90d', 99104, 'medium'),
      cityId: 'bronx',
      inventory: { cocaine: { qty: 10, avgCost: 900, purity: 1.0 } },
    };
    const prevBase = estimateCargoPayoutInCity(base, 'miami', 1000);

    let boosted = applySandboxAction(
      { ...base, cityId: 'miami' },
      { kind: 'boost_local_monopoly', commodityId: 'cocaine', delta: 85 }
    );
    boosted = setCityCartelPolicy({ ...boosted, cityId: 'bronx' }, 'miami', 'squeeze');
    const prevBoosted = estimateCargoPayoutInCity(boosted, 'miami', 1000);
    expect(prevBoosted.estRevenue).toBeGreaterThan(prevBase.estRevenue);

    const domSb = applySandboxAction(base, { kind: 'set_game_mode', gameMode: 'domination' });
    expect(domSb.gameMode).toBe('domination');
    const ultSb = applySandboxAction(domSb, { kind: 'spawn_war_ultimatum' });
    expect(ultSb.warfare?.pendingUltimatum).not.toBeNull();
    const legSb = applySandboxAction(ultSb, { kind: 'set_council_legitimacy', legitimacy: 15 });
    expect(legSb.council.legitimacy).toBe(15);

    expect(advanceDays(base, 1).day).toBe(2);
  });
});
