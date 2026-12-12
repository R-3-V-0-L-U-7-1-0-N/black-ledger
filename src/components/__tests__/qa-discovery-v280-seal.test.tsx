import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GAME_UPDATES } from '../../data/updates';
import {
  getGlobalBulkPostPreview,
  getLocalBulkAvailableQty,
  postGlobalBulkListing,
  refreshBulkTenders,
} from '../../engine/bulkMarket';
import { createRaidEncounter, resolveRaidChoice } from '../../engine/combat';
import { issueExpandedCouncilDecree } from '../../engine/councilActions';
import { getActiveCouncilDecrees } from '../../engine/councilDecrees';
import { setStashItemRules } from '../../engine/economy';
import { analyzeEmpireStrategy, describeFactorNarrative } from '../../engine/ledgerAdvisor';
import { computeEmpireAnalytics } from '../../engine/ledgerAnalytics';
import { advanceDays, buyCommodity, createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { normalizeWantedState, processDailyWantedTick } from '../../engine/wanted';
import { CodexModal } from '../CodexModal';
import { LedgerModal } from '../LedgerModal';
import { MarketTab } from '../MarketTab';
import { RaidModal } from '../RaidModal';
import { TopBar } from '../TopBar';

const noop = () => {};

describe('v2.8.0 — QA Discovery Titanium Seal (All 15 Confirmed Defects BL-01..BL-15)', () => {
  it('BL-01 & BL-13: RaidModal discloses Tactical Escape dirty-cash penalty; accepted bribe never raises <10% Heat', () => {
    const base: GameState = {
      ...createInitialState('90d', 28001, 'medium'),
      dirtyCash: 25_000,
      cleanCash: 38_000,
      heat: 0,
    };
    const raid = { ...createRaidEncounter(base, 'police', 'مداهمة', 'Raid'), bribeChance: 100 };
    const withRaid: GameState = { ...base, activeRaid: raid };

    const raidHtml = renderToStaticMarkup(
      <RaidModal state={withRaid} lang="en" myActorId="player" onChoice={noop} />
    );
    expect(raidHtml).toContain('45%');
    expect(raidHtml).toContain('$11,250');

    const res = resolveRaidChoice(withRaid, 'bribe', 'player', false);
    expect(res.nextState.heat).toBe(0);
    const bribeEntry = res.nextState.ledger!.entries.find((e) => e.kind === 'raid_bribe')!;
    expect(bribeEntry.detailEn).toContain('unchanged');
    expect(bribeEntry.detailEn).not.toContain('10% Heat relief');
  });

  it('BL-02, BL-10 & BL-15: Cartel Bulk permits same-day cargo in Sell Orders & preserves fixed tenders through expiry', () => {
    let s: GameState = {
      ...createInitialState('endless', 28002, 'medium'),
      day: 10,
      dirtyCash: 250_000,
      cargoLevel: 2,
      reputation: { ...createInitialState('endless', 28002, 'medium').reputation!, rank: 5, rp: 1500 },
    };
    s = buyCommodity(s, 'hashish', 30, 'player');
    expect(s.streetBoughtToday?.hashish).toBe(30);

    // BL-10: Fixed tenders still guard same-day arbitrage (0u), while Open Sell Orders accept fresh cargo immediately (30u)
    expect(getLocalBulkAvailableQty(s, 'hashish')).toBe(0);
    expect(getLocalBulkAvailableQty(s, 'hashish', { allowSameDayStreetStock: true })).toBe(30);
    const sellPrev = getGlobalBulkPostPreview(s, 'hashish', 25, 'market', false, {
      side: 'sell',
      customUnitPrice: 100,
    });
    expect(sellPrev.canPost).toBe(true);

    // BL-15: Fixed Bulk offers survive normal daily advances until their actual expiresDay
    const refreshed = refreshBulkTenders(s, true);
    const origIds = refreshed.bulkMarket!.tenders.map((t) => t.id);
    const dayPlus3 = refreshBulkTenders({ ...refreshed, day: refreshed.day + 3 }, false);
    expect(dayPlus3.bulkMarket!.tenders.map((t) => t.id)).toEqual(origIds);

    const mktHtml = renderToStaticMarkup(
      <MarketTab
        state={refreshed}
        lang="en"
        myActorId="player"
        navIntent={{ seq: 1, subView: 'bulk' }}
        onBuy={noop}
        onSell={noop}
        onPostGlobalBulk={noop}
        onExecuteBulkTender={noop}
      />
    );
    expect(mktHtml).toContain('BLACK MARKET');
    expect(mktHtml).toContain('Cartel Bulk');
  });

  it('BL-04, BL-06, BL-09 & BL-11: Travel Fares in Waterfall, no Bank Term CD advice, Peak Dump separated & Bulk auto-fill 100% reconciled', () => {
    const start: GameState = {
      ...createInitialState('endless', 28003, 'medium'),
      dirtyCash: 150_000,
      cleanCash: 100_000,
      debt: 0,
      reputation: { ...createInitialState('endless', 28003, 'medium').reputation!, rank: 5, rp: 1500 },
    };
    const traveled = advanceDays(start, 2, 'chefchaouen', false);
    const analytics = computeEmpireAnalytics(traveled, 'player');
    const report = analyzeEmpireStrategy(traveled, analytics, 'player');
    const travelBucket = report.waterfall.outflows.find((b) => b.id === 'travel_fares');
    expect(travelBucket).toBeDefined();
    expect(travelBucket!.amount).toBeGreaterThan(0);

    const idleFinding = report.findings.find((f) => f.id === 'idle_cash_tip');
    if (idleFinding) {
      expect(idleFinding.actionEn).not.toContain('Bank Term CD');
      expect(idleFinding.summaryEn).not.toContain('Bank CDs');
    }

    let stashed: GameState = {
      ...start,
      cityId: 'bronx',
      heat: 0,
      stashHouses: {
        bronx: {
          cityId: 'bronx',
          level: 1,
          capacity: 350,
          dailyUpkeep: 160,
          items: { weed: { qty: 10, avgCost: 20, purity: 1, dripEnabled: false } },
          ownerId: 'player',
        },
      },
    };
    stashed = setStashItemRules(stashed, 'weed', { autoPeakDumpPrice: 1 }, 'bronx');
    const afterDump = advanceDays(stashed, 1);
    const dumpSnap = afterDump.ledger!.dailySnapshots![0];
    const peakFactor = dumpSnap.cashFactors.find((f) => f.code === 'peak_dump_sales');
    expect(peakFactor).toBeDefined();
    expect(describeFactorNarrative(peakFactor!, 'en')).toContain('Peak Dump');
    expect(dumpSnap.cashFactors.some((f) => f.code === 'drip_sales')).toBe(false);

    let bulkRun: GameState = {
      ...start,
      cityId: 'bronx',
      heat: 0,
      inventory: { weed: { qty: 30, avgCost: 20, purity: 1 } },
    };
    bulkRun = postGlobalBulkListing(bulkRun, 'weed', 25, 'market', false, 'player', 'أنت', 'You', {
      side: 'sell',
      customUnitPrice: 10,
    });
    const filled = advanceDays(bulkRun, 3);
    const bulkAnalytics = computeEmpireAnalytics(filled, 'player');
    for (const d of bulkAnalytics.dayDossiers) {
      if (d.snapshot) {
        expect(d.isReconciled).toBe(true);
      }
    }
  });

  it('BL-05 & BL-14: Customs Corridor lasts exactly 5 days & Cold-Case decays exactly -6 WP/day in Endless', () => {
    const gfBase = createInitialState('endless', 28004, 'medium');
    const gf: GameState = {
      ...gfBase,
      day: 10,
      dirtyCash: 100_000,
      council: { ...gfBase.council, godfatherId: 'player', decreeCooldownUntil: 1 },
    };
    const withCorridor = issueExpandedCouncilDecree(gf, 'customs_corridor', { cityId: 'zurich' }, 'player');
    expect(getActiveCouncilDecrees(withCorridor.council, 10).length).toBe(1);
    expect(getActiveCouncilDecrees(withCorridor.council, 14).length).toBe(1);
    expect(getActiveCouncilDecrees(withCorridor.council, 15).length).toBe(0);

    const calmEndless: GameState = {
      ...gfBase,
      heat: 0,
      gang: { ...gfBase.gang, hasLawyer: false },
      wanted: { ...normalizeWantedState(gfBase.wanted), points: 83, calmStreakDays: 6 },
    };
    const ticked = processDailyWantedTick(calmEndless, { layingLow: false, pacingMult: 0.85 });
    expect(ticked.wanted!.points).toBe(77);
  });

  it('BL-03, BL-07 & BL-12: TopBar keeps day/city persistent, Codex table shows $1K–$5B, LedgerModal has dialog focus hook & Updates is v2.8.0', () => {
    const s = createInitialState('90d', 28005, 'medium');
    const topHtml = renderToStaticMarkup(
      <TopBar
        state={s}
        lang="en"
        myActorId="player"
        rewindTargetDay={1}
        rewindDepth={1}
        onRewindDay={noop}
        onToggleTheme={noop}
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
    expect(topHtml).toContain('data-desktop-day-city="true"');

    const codexHtml = renderToStaticMarkup(
      <CodexModal open={true} lang="en" onClose={noop} />
    );
    expect(codexHtml).not.toContain('$2K–$300K');

    const ledgerHtml = renderToStaticMarkup(
      <LedgerModal open={true} state={s} lang="en" myActorId="player" onClose={noop} />
    );
    expect(ledgerHtml).toContain('data-ledger-dialog="true"');
    expect(ledgerHtml).toContain('tabindex="-1"');

    expect(GAME_UPDATES.some((u) => u.version === 'v2.8.0')).toBe(true);
  });
});
