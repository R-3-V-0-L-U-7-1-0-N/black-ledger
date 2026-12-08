import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { normalizeGangState } from '../../data/upgrades';
import { setAutoVoteMode } from '../../engine/councilRivals';
import { applySandboxAction } from '../../engine/sandbox';
import { setVassalTributeRate, sponsorRisingCrew } from '../../engine/syndicates';
import { createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { executeStrongholdElimination } from '../../engine/warfare';
import { LawEnforcementTab } from '../LawEnforcementTab';
import { MarketTab } from '../MarketTab';
import { TopBar } from '../TopBar';

const noop = () => {};

describe('QA Audit Report (20 Bugs) + Unified Exchange v1 Comprehensive Seal', () => {
  it('1. BUG-004: executeStrongholdElimination enforces raidCooldownUntil and awards FBI Wanted Points', () => {
    const dom = createInitialState('90d', 70101, 'medium', 'domination');
    const donId = Object.keys(dom.syndicateWorld!.dons)[0];
    const ready: GameState = {
      ...dom,
      cityId: dom.syndicateWorld!.dons[donId].homeCityId,
      gang: normalizeGangState({
        ...dom.gang,
        combatUnits: { soldiers: 4, sicarios: 4, militia: 4, specops: 4 },
      }),
      syndicateWorld: {
        ...dom.syndicateWorld!,
        dons: {
          ...dom.syndicateWorld!.dons,
          [donId]: {
            ...dom.syndicateWorld!.dons[donId],
            assets: [],
            firepower: 40,
          },
        },
      },
    };

    const afterStrike = executeStrongholdElimination(ready, donId, 'player');
    expect(afterStrike.warfare!.raidCooldownUntil).toBeGreaterThan(ready.day);
    expect(afterStrike.wanted!.points).toBeGreaterThan(ready.wanted?.points ?? 0);
    expect(executeStrongholdElimination(afterStrike, donId, 'player')).toBe(afterStrike);
  });

  it('2. BUG-006/007/009/011: Rejects out-of-range tribute rates (0, -50, 150) & blocks sandbox/autoVote after gameOver', () => {
    const base = { ...createInitialState('90d', 70102, 'medium'), dirtyCash: 250_000 };
    const crewId = Object.keys(base.syndicateWorld!.risingCrews)[0];
    const sponsored = sponsorRisingCrew(base, crewId, 'player');

    expect(setVassalTributeRate(sponsored, crewId, 0, 'player')).toBe(sponsored);
    expect(setVassalTributeRate(sponsored, crewId, -50, 'player')).toBe(sponsored);
    expect(setVassalTributeRate(sponsored, crewId, 1.0, 'player')).toBe(sponsored);
    expect(setVassalTributeRate(sponsored, crewId, 150, 'player')).toBe(sponsored);
    expect(setVassalTributeRate(sponsored, crewId, 0.05, 'player').syndicateWorld!.risingCrews[crewId].tributeRate).toBe(0.05);

    const dead: GameState = { ...base, gameOver: true };
    expect(applySandboxAction(dead, { kind: 'add_cash', dirty: 500_000 })).toBe(dead);
    expect(setAutoVoteMode(dead, 'self')).toBe(dead);
  });

  it('3. BUG-BB-002/003/005/006: Renders actual Avg Cost in MarketTab, ACTIVE Cold-Case Streak in LawTab & Arabic localization in TopBar', () => {
    const base = createInitialState('90d', 70103, 'medium');
    const withStock: GameState = {
      ...base,
      inventory: { spice: { qty: 10, avgCost: 13, purity: 1 } },
      wanted: { ...base.wanted!, calmStreakDays: 8 },
    };

    const marketHtml = renderToStaticMarkup(
      <MarketTab state={withStock} lang="en" myActorId="player" onBuy={noop} onSell={noop} />
    );
    expect(marketHtml).toContain('Avg $13');
    expect(marketHtml).toContain('data-exchange-tab="true"');

    const lawHtmlEn = renderToStaticMarkup(
      <LawEnforcementTab
        state={withStock}
        lang="en"
        myActorId="player"
        onBuyLawPerk={noop}
        onGatherIntel={noop}
        onBlackmail={noop}
        onDirectThreat={noop}
      />
    );
    expect(lawHtmlEn).toContain('ACTIVE (8d)');
    expect(lawHtmlEn).not.toContain('8/7d');

    const lawHtmlAr = renderToStaticMarkup(
      <LawEnforcementTab
        state={withStock}
        lang="ar"
        myActorId="player"
        onBuyLawPerk={noop}
        onGatherIntel={noop}
        onBlackmail={noop}
        onDirectThreat={noop}
      />
    );
    expect(lawHtmlAr).toContain('نشط (8ي)');

    const topAr = renderToStaticMarkup(
      <TopBar
        state={withStock}
        lang="ar"
        myActorId="player"
        onToggleLang={noop}
        onOpenCodex={noop}
        onOpenSaves={noop}
        onOpenLedger={noop}
        onOpenCargo={noop}
        onOpenReputation={noop}
        onOpenHeat={noop}
        onPayDebt={noop}
        onSurrender={noop}
        onNewGame={noop}
      />
    );
    expect(topAr).toContain('ر1');
    expect(topAr).toContain('data-mobile-bell="true"');
    expect(topAr).toContain('data-desktop-bell="true"');
  });
});
