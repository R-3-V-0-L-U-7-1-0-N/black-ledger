import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../engine/turnProcessor';
import { AlertToastStack } from '../AlertToastStack';
import { AssetsTab } from '../AssetsTab';
import { BankFrontTab } from '../BankFrontTab';
import { CouncilTab } from '../CouncilTab';
import { GangTab } from '../GangTab';
import { LawEnforcementTab } from '../LawEnforcementTab';
import { MarketTab } from '../MarketTab';
import { PagerPanel } from '../PagerPanel';
import { SyndicateWire } from '../SyndicateWire';
import { TopBar } from '../TopBar';
import { TravelTab } from '../TravelTab';

const noop = () => {};

function isMemoComponent(comp: unknown): boolean {
  if (!comp || typeof comp !== 'object') return false;
  const sym = (comp as { $$typeof?: symbol }).$$typeof;
  return Boolean(sym && sym.toString() === 'Symbol(react.memo)');
}

describe('Phase 3C — Final UI Performance (React.memo), Bilingual Render & Lifecycle Seal', () => {
  it('1. wraps all 11 heavy HUD & workspace tab components in React.memo for render isolation', () => {
    const memoizedComponents = [
      TopBar,
      SyndicateWire,
      AlertToastStack,
      PagerPanel,
      MarketTab,
      TravelTab,
      AssetsTab,
      BankFrontTab,
      GangTab,
      CouncilTab,
      LawEnforcementTab,
    ];
    for (const comp of memoizedComponents) {
      expect(isMemoComponent(comp)).toBe(true);
    }
  });

  it('2. renders all 7 memoized workspace tabs cleanly in both Arabic (RTL) and English (LTR)', () => {
    const state = createInitialState('90d', 30301, 'medium');

    for (const lang of ['ar', 'en'] as const) {
      const marketHtml = renderToStaticMarkup(
        <MarketTab state={state} lang={lang} myActorId="player" onBuy={noop} onSell={noop} />
      );
      expect(marketHtml.length).toBeGreaterThan(200);

      const travelHtml = renderToStaticMarkup(
        <TravelTab state={state} lang={lang} myActorId="player" onTravel={noop} />
      );
      expect(travelHtml.length).toBeGreaterThan(200);

      const assetsHtml = renderToStaticMarkup(
        <AssetsTab
          state={state}
          lang={lang}
          myActorId="player"
          onBuild={noop}
          onUpgrade={noop}
          onSwitchCommodity={noop}
          onSetMethod={noop}
          onSetContract={noop}
          onToggleMothball={noop}
          onAssignGarrison={noop}
          onCollect={noop}
          onLiquidate={noop}
        />
      );
      expect(assetsHtml.length).toBeGreaterThan(200);

      const bankHtml = renderToStaticMarkup(
        <BankFrontTab
          state={state}
          lang={lang}
          onLaunder={noop}
          onUpgradeFront={noop}
          onDowngradeFront={noop}
          onUpgradeCargo={noop}
          onDowngradeCargo={noop}
          onDepositChecking={noop}
          onWithdrawChecking={noop}
          onSetFrontMode={noop}
          onTakeBankCredit={noop}
          onRepayBankCredit={noop}
          onIssuePlayerLoan={noop}
          onResolveDefaultedLoan={noop}
          onUnlockOffshore={noop}
          onDepositOffshore={noop}
          onWithdrawOffshore={noop}
          onEmergencyLoan={noop}
          onStreetHustle={noop}
        />
      );
      expect(bankHtml.length).toBeGreaterThan(200);

      const gangHtml = renderToStaticMarkup(
        <GangTab state={state} lang={lang} myActorId="player" onAction={noop} />
      );
      expect(gangHtml.length).toBeGreaterThan(200);

      const councilHtml = renderToStaticMarkup(
        <CouncilTab
          state={state}
          lang={lang}
          myActorId="player"
          onLobby={noop}
          onDecree={noop}
        />
      );
      expect(councilHtml.length).toBeGreaterThan(200);

      const lawHtml = renderToStaticMarkup(
        <LawEnforcementTab
          state={state}
          lang={lang}
          myActorId="player"
          onBuyLawPerk={noop}
          onGatherIntel={noop}
          onBlackmail={noop}
          onDirectThreat={noop}
        />
      );
      expect(lawHtml.length).toBeGreaterThan(200);
    }
  });
});
