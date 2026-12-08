import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SPONSORSHIP_CONFIG } from '../../data/syndicates';
import { normalizeGangState } from '../../data/upgrades';
import { computeOperationalAlerts } from '../../engine/alerts';
import { buildAsset } from '../../engine/assets';
import {
  cancelGlobalBulkListing,
  getGlobalBulkPostPreview,
  postGlobalBulkListing,
} from '../../engine/bulkMarket';
import { initiateLegalCase } from '../../engine/combatCore';
import { calculateCustomsRisk, getCustomsBribeCost } from '../../engine/market';
import {
  processDailySyndicateWorldTick,
  setVassalTributeRate,
  sponsorRisingCrew,
} from '../../engine/syndicates';
import { createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { executeFamilyGift, shiftUnderworldRep } from '../../engine/underworld';
import {
  addWantedPoints,
  executeDirectThreat,
  getAgencySuppression,
  getDirectThreatPreview,
  isWantedNoFlyActive,
} from '../../engine/wanted';
import { CouncilTab } from '../CouncilTab';
import { MarketTab } from '../MarketTab';
import { SyndicateWire } from '../SyndicateWire';

const noop = () => {};

describe('Strict Audit Mega-Fix Seal — Notifications Deep Routing, Vassal Loyalty, Law/Interpol & Player Cartel Bulk', () => {
  it('1. NOTIF-01/02: Emits deep subView/focusEntityId routes, fixes precursors_low & renders mobile CTA', () => {
    const base = createInitialState('90d', 60101, 'medium');
    const funded = { ...base, frontLevel: 4, dirtyCash: 500_000, precursors: 0 };
    const withChem = buildAsset(funded, 'synthetic_lab', 'tijuana');
    const crewId = Object.keys(withChem.syndicateWorld!.risingCrews)[0];
    let s = sponsorRisingCrew(withChem, crewId, 'player');
    s = {
      ...s,
      syndicateWorld: {
        ...s.syndicateWorld!,
        risingCrews: {
          ...s.syndicateWorld!.risingCrews,
          [crewId]: {
            ...s.syndicateWorld!.risingCrews[crewId],
            ambition: SPONSORSHIP_CONFIG.betrayalWarningAmbition + 5,
            sponsorLoyalty: SPONSORSHIP_CONFIG.betrayalWarningLoyalty - 5,
          },
        },
      },
    };

    const alerts = computeOperationalAlerts(s, 'player');
    const vassalAl = alerts.find((a) => a.id === `vassal_rebel_${crewId}`);
    expect(vassalAl).toBeDefined();
    expect(vassalAl?.route).toBe('council');
    expect(vassalAl?.subView).toBe('rising');
    expect(vassalAl?.focusEntityId).toBe(crewId);

    const precAl = alerts.find((a) => a.id === 'precursors_low');
    expect(precAl?.route).toBe('market');
    expect(precAl?.subView).toBe('street');

    const wireHtml = renderToStaticMarkup(
      <SyndicateWire alerts={[vassalAl!]} cityId="bronx" day={5} lang="en" onNavigate={noop} />
    );
    expect(wireHtml).toContain('data-wire-cta="true"');
    expect(wireHtml).toContain('Adjust Tribute');
    expect(wireHtml).not.toContain('hidden sm:inline-flex');
  });

  it('2. MAFIA-01/03: 5% generous tribute rescues a strong Don vassal even at Apex Infamy & Family Gift reinforces vassal loyalty', () => {
    let s: GameState = {
      ...createInitialState('90d', 60102, 'medium'),
      dirtyCash: 600_000,
      cityId: 'london',
      gang: normalizeGangState({
        ...createInitialState('90d', 60102, 'medium').gang,
        combatUnits: { soldiers: 4, sicarios: 4, militia: 2, specops: 2 },
      }),
    };
    s = shiftUnderworldRep(s, -1000, 'رهبة', 'Apex Infamy');
    const donId = Object.keys(s.syndicateWorld!.dons)[0];
    s = {
      ...s,
      rivals: s.rivals.map((r) => (r.id === donId ? { ...r, netWorth: 900_000 } : r)),
      syndicateWorld: {
        ...s.syndicateWorld!,
        dons: {
          ...s.syndicateWorld!.dons,
          [donId]: {
            ...s.syndicateWorld!.dons[donId],
            sponsorId: 'player',
            tributeRate: 0.05,
            sponsorLoyalty: 32,
            ambition: 74,
            netWorth: 900_000,
          },
        },
      },
    };

    const tick = processDailySyndicateWorldTick(s, 'player');
    const nextDon = tick.nextWorld.dons[donId];
    expect(nextDon.sponsorLoyalty).toBe(33);
    expect(nextDon.ambition).toBe(73);
    expect(nextDon.sponsorId).toBe('player');

    const gifted = executeFamilyGift(s, donId);
    expect(gifted.syndicateWorld!.dons[donId].sponsorLoyalty).toBe(47);
    expect(gifted.syndicateWorld!.dons[donId].ambition).toBe(64);

    const updatedRate = setVassalTributeRate(s, donId, 0.12, 'player');
    expect(updatedRate.syndicateWorld!.dons[donId].tributeRate).toBe(0.12);

    const councilHtml = renderToStaticMarkup(
      <CouncilTab
        state={s}
        lang="en"
        myActorId="player"
        onLobby={noop}
        onDecree={noop}
        onSetVassalTribute={noop}
      />
    );
    expect(councilHtml).toContain('Tax Cut You Collect');
    expect(councilHtml).toContain('+3 Loy');
    expect(councilHtml).toContain('-3 Loy');
  });

  it('3. LAW-01/02/04: Interpol mole bypasses No-Fly, cuts customs/bribes & weakens Federal Trials; Threat requires local fighters & grants suppression', () => {
    const base = createInitialState('90d', 60103, 'medium');
    const highWanted = addWantedPoints(
      {
        ...base,
        cityId: 'bronx',
        dirtyCash: 250_000,
        heat: 55,
        inventory: { cocaine: { qty: 15, avgCost: 1200, purity: 1 } },
      },
      1600,
      { identifyOnAdd: true, frontCoverApplies: false }
    );
    expect(isWantedNoFlyActive(highWanted)).toBe(true);

    const withInterpolMole = {
      ...highWanted,
      wanted: {
        ...highWanted.wanted!,
        compromisedOfficials: [{ agency: 'interpol' as const, untilDay: highWanted.day + 15, strength: 0.45 }],
      },
    };
    expect(isWantedNoFlyActive(withInterpolMole)).toBe(false);
    expect(calculateCustomsRisk(withInterpolMole, 'medellin', false)).toBeLessThan(
      calculateCustomsRisk(highWanted, 'medellin', false)
    );
    expect(getCustomsBribeCost(withInterpolMole, 'medellin')).toBeLessThan(
      getCustomsBribeCost(highWanted, 'medellin')
    );
    const trialNoMole = initiateLegalCase(highWanted, 12345, 'fbi', 'ar', 'en').nextState.activeTrial!;
    const trialWithMole = initiateLegalCase(withInterpolMole, 12345, 'fbi', 'ar', 'en').nextState.activeTrial!;
    expect(trialWithMole.caseStrength).toBeLessThan(trialNoMole.caseStrength);

    const remoteLab = buildAsset(
      {
        ...base,
        cityId: 'bronx',
        frontLevel: 4,
        dirtyCash: 1_000_000,
        gang: normalizeGangState({
          ...base.gang,
          combatUnits: { soldiers: 2, sicarios: 0, militia: 0, specops: 0 },
        }),
      },
      'synthetic_lab',
      'tijuana'
    );
    const allStationedAway = {
      ...remoteLab,
      assets: remoteLab.assets.map((a) => ({
        ...a,
        garrison: 2,
        garrisonUnits: { soldiers: 2, sicarios: 0, militia: 0, specops: 0 },
      })),
    };
    expect(getDirectThreatPreview(allStationedAway, 'local_pd').eligible).toBe(false);

    const armedInfamous = shiftUnderworldRep(
      {
        ...highWanted,
        gang: normalizeGangState({
          ...highWanted.gang,
          combatUnits: { soldiers: 6, sicarios: 4, militia: 0, specops: 0 },
        }),
      },
      -1200,
      'رهبة',
      'Infamous'
    );
    let succeededState = armedInfamous;
    for (let seed = 1; seed <= 25; seed++) {
      const res = executeDirectThreat({ ...armedInfamous, prngState: seed * 777 }, 'customs_dea');
      if (getAgencySuppression(res, 'customs_dea') > 0) {
        succeededState = res;
        break;
      }
    }
    expect(getAgencySuppression(succeededState, 'customs_dea')).toBeGreaterThanOrEqual(0.3);
  });

  it('4. Unified Exchange v1: Global Bulk uses Supply & Demand listings (no instant money-printer!) & cancels cleanly', () => {
    const base = createInitialState('90d', 60104, 'medium');
    const ready = {
      ...base,
      dirtyCash: 100_000,
      reputation: { ...base.reputation!, rank: 4, rp: 1500 },
      inventory: { weed: { qty: 60, avgCost: 50, purity: 1.15 } },
    };

    const preview = getGlobalBulkPostPreview(ready, 'weed', 50, 'market', false);
    expect(preview.canPost).toBe(true);
    expect(preview.grossValue).toBeGreaterThan(0);

    const listed = postGlobalBulkListing(ready, 'weed', 50, 'market', false, 'player');
    expect(listed.inventory.weed?.qty ?? 0).toBe(10);
    expect(listed.dirtyCash).toBe(ready.dirtyCash);
    expect(listed.bulkMarket!.globalListings?.length).toBe(1);

    const cancelled = cancelGlobalBulkListing(listed, listed.bulkMarket!.globalListings![0].id, 'player');
    expect(cancelled.bulkMarket!.globalListings?.length).toBe(0);

    const marketHtml = renderToStaticMarkup(
      <MarketTab
        state={listed}
        lang="en"
        myActorId="player"
        onBuy={noop}
        onSell={noop}
        onPostGlobalBulk={noop}
        onCancelGlobalBulk={noop}
        navIntent={{ seq: 1, subView: 'bulk' }}
      />
    );
    expect(marketHtml).toContain('data-exchange-tab="true"');
  });
});
