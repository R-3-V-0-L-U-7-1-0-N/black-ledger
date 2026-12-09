import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import { computeOperationalAlerts } from '../../engine/alerts';
import { initiateLegalCase } from '../../engine/combatCore';
import { calculateCustomsRisk } from '../../engine/market';
import { advanceDays, createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import {
  MOLE_NETWORK_CONFIG,
  addWantedPoints,
  callMoleFavor,
  executeBlackmailOfficial,
  gatherAgencyIntel,
  getMoleCoverTracksCost,
  isMoleCustomsCorridorActive,
  manageCompromisedMole,
  normalizeWantedState,
  processDailyWantedTick,
  recordMoleIntercept,
} from '../../engine/wanted';
import {
  executeStrongholdElimination,
  getStrongholdStrikePreview,
} from '../../engine/warfare';
import { hydrateSavedState } from '../../utils/saveManager';
import { LATEST_GAME_UPDATE } from '../../data/updates';
import { CouncilTab } from '../CouncilTab';
import { LawEnforcementTab } from '../LawEnforcementTab';
import { TopBar } from '../TopBar';
import { TravelTab } from '../TravelTab';
import { UpdatesModal } from '../UpdatesModal';

const noop = () => {};

function buildStateWithAllMoles(): GameState {
  const base = createInitialState('90d', 88201, 'medium', 'domination');
  const withWp = addWantedPoints(
    {
      ...base,
      day: 20,
      dirtyCash: 350_000,
      heat: 45,
      suspicion: 22,
      routeHeat: { 'bronx-london': 60, 'miami-medellin': 45 },
      inventory: { cocaine: { qty: 20, avgCost: 1_000, purity: 1 } },
    },
    600,
    { identifyOnAdd: true, frontCoverApplies: false }
  );
  return {
    ...withWp,
    wanted: normalizeWantedState({
      ...withWp.wanted,
      compromisedOfficials: [
        { agency: 'local_pd', untilDay: 38, strength: 0.45, recruitedDay: 20, exposure: 12 },
        { agency: 'customs_dea', untilDay: 38, strength: 0.45, recruitedDay: 20, exposure: 12 },
        { agency: 'fbi', untilDay: 38, strength: 0.55, recruitedDay: 20, exposure: 12 },
        { agency: 'interpol', untilDay: 38, strength: 0.55, recruitedDay: 20, exposure: 12 },
      ],
    }),
  };
}

describe('Mole Network 2.0 (Living Espionage) + Stronghold Strike Transparency Seal', () => {
  it('1. Recruiting a Mole assigns persona, exposure & live wire; Save/Hydrate preserves all telemetry cleanly', () => {
    let s: GameState = {
      ...createInitialState('90d', 88202, 'medium'),
      dirtyCash: 300_000,
      council: { ...createInitialState('90d', 88202, 'medium').council, godfatherId: 'player' },
      wanted: normalizeWantedState({
        hasWiretapNetwork: true,
        hasMediaFixer: true,
        leverageFiles: [],
        compromisedOfficials: [],
      }),
    };
    s = gatherAgencyIntel(s, 'fbi');
    const file = s.wanted!.leverageFiles[0];
    let recruited = s;
    for (let seed = 1; seed <= 25; seed++) {
      const attempt = executeBlackmailOfficial({ ...s, prngState: seed * 7919 }, file.id, 'compromise', 'player');
      if (attempt.wanted!.compromisedOfficials.length > 0) {
        recruited = attempt;
        break;
      }
    }
    const mole = recruited.wanted!.compromisedOfficials[0];
    expect(mole).toBeDefined();
    expect(mole.codenameEn!.length).toBeGreaterThan(3);
    expect(mole.exposure).toBe(MOLE_NETWORK_CONFIG.initialExposure);
    expect(mole.savesCount).toBe(0);

    // Record a verified intercept & round-trip through save hydration
    const afterIntercept = recordMoleIntercept(
      recruited,
      'fbi',
      'raid',
      'أخفى المذكرة الليلة',
      'Buried warrant tonight'
    );
    const hydrated = hydrateSavedState(JSON.parse(JSON.stringify(afterIntercept)));
    const hm = hydrated.wanted!.compromisedOfficials[0];
    expect(hm.savesCount).toBe(1);
    expect(hm.exposure).toBe(MOLE_NETWORK_CONFIG.initialExposure + MOLE_NETWORK_CONFIG.interceptExposureGainRaid);
    expect(hm.lastReportEn).toContain('Buried warrant tonight');
  });

  it('2. All 4 Active Mole Favors apply real mechanical effects, respect cooldowns, and scale Exposure', () => {
    const s0 = buildStateWithAllMoles();

    // Local PD favor: 2d Local Police immunity (NEVER touches FBI raidImmunityUntilDay!)
    const sPd = callMoleFavor(s0, 'local_pd', 'player');
    expect(sPd.policeRaidImmunityUntilDay).toBe(s0.day + 2);
    expect(sPd.raidImmunityUntilDay ?? 0).toBe(0);
    // Cooldown enforces no-op on immediate repeat
    expect(callMoleFavor(sPd, 'local_pd', 'player')).toBe(sPd);

    // Customs & DEA favor: 3d -35% customs backdoor corridor + visible in TravelTab
    const riskBefore = calculateCustomsRisk(s0, 'london', false);
    const sDea = callMoleFavor(s0, 'customs_dea', 'player');
    expect(isMoleCustomsCorridorActive(sDea)).toBe(true);
    expect(calculateCustomsRisk(sDea, 'london', false)).toBeLessThan(riskBefore);
    const travelHtml = renderToStaticMarkup(
      <TravelTab state={sDea} lang="en" myActorId="player" onTravel={noop} />
    );
    expect(travelHtml).toContain('data-mole-corridor-badge="true"');

    // FBI favor: shreds -120 WP & cools Heat
    const sFbi = callMoleFavor(s0, 'fbi', 'player');
    expect(sFbi.wanted!.points).toBe(s0.wanted!.points - MOLE_NETWORK_CONFIG.favors.fbi.wpCut);
    expect(sFbi.heat).toBeLessThan(s0.heat);

    // Interpol favor: scrubs all Route Heat & cuts Suspicion
    const sInt = callMoleFavor(s0, 'interpol', 'player');
    expect(Object.keys(sInt.routeHeat || {}).length).toBe(0);
    expect(sInt.suspicion).toBeLessThan(s0.suspicion);
  });

  it('3. High Exposure triggers Critical Alert, Cover Tracks cools Exposure, Cut Loose cleanly severs, and >=80% can burn', () => {
    const s0 = buildStateWithAllMoles();
    const exposedState: GameState = {
      ...s0,
      wanted: {
        ...s0.wanted!,
        compromisedOfficials: s0.wanted!.compromisedOfficials.map((m) =>
          m.agency === 'fbi' ? { ...m, exposure: 86 } : m
        ),
      },
    };

    const alerts = computeOperationalAlerts(exposedState);
    expect(alerts.some((a) => a.id === 'mole_exposure_high_fbi')).toBe(true);

    // Cover Tracks deducts cost and drops Exposure by -42
    const coverCost = getMoleCoverTracksCost(exposedState, 'fbi');
    const covered = manageCompromisedMole(exposedState, 'fbi', 'cover_tracks');
    expect(covered.dirtyCash).toBe(exposedState.dirtyCash - coverCost);
    expect(covered.wanted!.compromisedOfficials.find((m) => m.agency === 'fbi')!.exposure).toBe(44);

    // Cut Loose removes mole cleanly with zero Heat/WP backlash
    const cut = manageCompromisedMole(exposedState, 'fbi', 'cut_loose');
    expect(cut.wanted!.compromisedOfficials.some((m) => m.agency === 'fbi')).toBe(false);
    expect(cut.heat).toBe(exposedState.heat);
    expect(cut.wanted!.points).toBe(exposedState.wanted!.points);

    // Deterministic burn check fires cleanly at extreme exposure without mutating prngState
    let burnedFound = false;
    for (let d = 21; d <= 50; d++) {
      const probe: GameState = {
        ...exposedState,
        day: d,
        wanted: {
          ...exposedState.wanted!,
          compromisedOfficials: [{ agency: 'fbi', untilDay: d + 10, strength: 0.55, exposure: 98, lastReportDay: d }],
        },
      };
      const ticked = processDailyWantedTick(probe, { layingLow: false, pacingMult: 1 });
      expect(ticked.prngState).toBe(probe.prngState);
      if (ticked.wanted!.compromisedOfficials.length === 0) {
        expect(ticked.heat).toBeGreaterThan(probe.heat);
        expect(ticked.wanted!.points).toBeGreaterThan(probe.wanted!.points);
        burnedFound = true;
        break;
      }
    }
    expect(burnedFound).toBe(true);

    // LawEnforcementTab renders Living Mole Network command desk cleanly
    const lawHtml = renderToStaticMarkup(
      <LawEnforcementTab
        state={exposedState}
        lang="en"
        myActorId="player"
        onBuyLawPerk={noop}
        onGatherIntel={noop}
        onBlackmail={noop}
        onDirectThreat={noop}
        onCallMoleFavor={noop}
        onManageMole={noop}
      />
    );
    expect(lawHtml).toContain('data-mole-card="fbi"');
    expect(lawHtml).toContain('data-mole-favor="fbi"');
    expect(lawHtml).toContain('data-mole-cover="fbi"');
    expect(lawHtml).toContain('data-mole-cut="fbi"');
    expect(lawHtml).toContain('BURN RISK!');
  });

  it('4. Stronghold Strike Preview matches engine odds, records failure in Ledger, and renders Live Outcome + Odds Bar in CouncilTab', () => {
    const base = createInitialState('90d', 88204, 'legendary', 'domination');
    const donId = Object.keys(base.syndicateWorld!.dons)[0];
    const don = base.syndicateWorld!.dons[donId];

    // Weak 3-soldier squad against high-FP Legendary Don -> low odds (~25% floor)
    const weakReady: GameState = {
      ...base,
      day: 25,
      cityId: don.homeCityId,
      gang: normalizeGangState({
        ...base.gang,
        combatUnits: { soldiers: 3, sicarios: 0, militia: 0, specops: 0 },
      }),
      syndicateWorld: {
        ...base.syndicateWorld!,
        dons: {
          ...base.syndicateWorld!.dons,
          [donId]: { ...don, firepower: 650, assets: [] },
        },
      },
      warfare: { ...base.warfare!, raidCooldownUntil: 1 },
    };

    const preview = getStrongholdStrikePreview(weakReady, donId);
    expect(preview).not.toBeNull();
    expect(preview!.guardFp).toBeGreaterThan(500);
    expect(preview!.winOddsPct).toBeLessThan(40);

    // Find deterministic seed that triggers Stronghold Failure and verify Ledger + war- banner
    let failedState = weakReady;
    for (let sd = 1; sd <= 30; sd++) {
      const attempt = executeStrongholdElimination({ ...weakReady, prngState: sd * 1013 }, donId, 'player');
      if (attempt.syndicateWorld!.dons[donId]) {
        failedState = attempt;
        break;
      }
    }
    expect(failedState.syndicateWorld!.dons[donId]).toBeDefined();
    expect(failedState.ledger!.entries.some((e) => e.kind === 'war_stronghold_fail')).toBe(true);
    expect(failedState.pagerLog[0].id.startsWith('war-')).toBe(true);

    // CouncilTab displays both the live Warfare Outcome Banner and the Stronghold Win Odds Bar
    const councilHtml = renderToStaticMarkup(
      <CouncilTab
        state={failedState}
        lang="en"
        myActorId="player"
        onLobby={noop}
        onDecree={noop}
        onDemandCapitulation={noop}
        onStrongholdEliminate={noop}
      />
    );
    expect(councilHtml).toContain('data-warfare-outcome-banner="true"');
    expect(councilHtml).toContain(`data-stronghold-preview="${donId}"`);
    expect(councilHtml).toContain('Stronghold Hit Win Odds');
    expect(councilHtml).toContain('FAILED');

    // Trial Mole Intercept: arrest with active FBI mole weakens case & logs live trial intercept
    const withFbiMole = buildStateWithAllMoles();
    const arrested = initiateLegalCase(withFbiMole, withFbiMole.prngState, 'fbi', 'تحقيق فيدرالي', 'Federal indictment');
    const fbiAfterTrial = arrested.nextState.wanted!.compromisedOfficials.find((m) => m.agency === 'fbi')!;
    expect(fbiAfterTrial.savesCount).toBe(1);
    expect(fbiAfterTrial.exposure).toBe(
      MOLE_NETWORK_CONFIG.initialExposure + MOLE_NETWORK_CONFIG.interceptExposureGainTrial
    );
    expect(arrested.nextState.ledger!.entries.some((e) => e.kind === 'law_mole_intercept')).toBe(true);

    // Also verify advancing days with active moles never produces NaN or throws
    const advanced = advanceDays(buildStateWithAllMoles(), 3);
    expect(Number.isFinite(advanced.heat)).toBe(true);
    expect(Number.isFinite(advanced.wanted!.points)).toBe(true);
  });

  it('5. UpdatesModal renders bilingual changelog & TopBar exposes Updates inside Menu without cluttering main HUD', () => {
    const base = createInitialState('90d', 88205, 'medium');

    // TopBar renders cleanly without showing UpdatesModal on the main bar when closed
    const topHtmlEn = renderToStaticMarkup(
      <TopBar
        state={base}
        lang="en"
        myActorId="player"
        onToggleLang={noop}
        onOpenCodex={noop}
        onOpenUpdates={noop}
        onOpenReputation={noop}
        onOpenSaves={noop}
        onOpenCargo={noop}
        onOpenLedger={noop}
        onOpenHeat={noop}
        onNewGame={noop}
        onPayDebt={noop}
        onSurrender={noop}
      />
    );
    expect(topHtmlEn).toContain('BLACK LEDGER');
    expect(topHtmlEn).not.toContain('data-updates-modal="true"');

    // UpdatesModal renders latest version, highlights & bilingual content cleanly
    const updHtmlEn = renderToStaticMarkup(
      <UpdatesModal open={true} lang="en" onClose={noop} />
    );
    expect(updHtmlEn).toContain('data-updates-modal="true"');
    expect(updHtmlEn).toContain(LATEST_GAME_UPDATE.version);
    expect(updHtmlEn).toContain('Living Mole Network 2.0');

    const updHtmlAr = renderToStaticMarkup(
      <UpdatesModal open={true} lang="ar" onClose={noop} />
    );
    expect(updHtmlAr).toContain('شبكة الجواسيس الحية');
  });
});
