import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { COMMODITY_MAP } from '../../data/commodities';
import { createInitialState } from '../../engine/turnProcessor';
import { BankTransferModal } from '../BankTransferModal';
import { GameOverModal, NewGameConfirmModal } from '../GameOverModal';
import { LawEnforcementTab } from '../LawEnforcementTab';
import { MarketMatrixView } from '../MarketMatrixView';
import { ModalShell } from '../ui/ModalShell';
import { OverlayPortal } from '../ui/OverlayPortal';

const noop = () => {};

describe('Global Bottom-Sheet Portal Escape, Mobile Scroll Safety & Active Moles Roster Seal', () => {
  it('1. OverlayPortal, ModalShell, BankTransferModal & GameOverModal enforce z-[70] & viewport max-height', () => {
    const portalHtml = renderToStaticMarkup(
      <OverlayPortal>
        <div data-test="inside-portal">OK</div>
      </OverlayPortal>
    );
    expect(portalHtml).toContain('data-test="inside-portal"');

    const modalHtml = renderToStaticMarkup(
      <ModalShell open={true} title="Sheet Check" variant="sheet" onClose={noop}>
        <div>Sheet Content</div>
      </ModalShell>
    );
    expect(modalHtml).toContain('z-[70]');
    expect(modalHtml).toContain('max-h-[88dvh]');

    const base = createInitialState('90d', 40201, 'medium');
    const bankModalHtml = renderToStaticMarkup(
      <BankTransferModal
        open={true}
        state={{ ...base, cleanCash: 50_000 }}
        lang="en"
        initialFrom="clean"
        onClose={noop}
        onDepositChecking={noop}
        onWithdrawChecking={noop}
        onDepositOffshore={noop}
        onWithdrawOffshore={noop}
      />
    );
    expect(bankModalHtml).toContain('z-[70]');
    expect(bankModalHtml).toContain('max-h-[88dvh]');
    expect(bankModalHtml).toContain('Private Bank Transfer');

    const gameOverHtml = renderToStaticMarkup(
      <GameOverModal
        state={{ ...base, gameOver: true, victory: false, endReasonAr: 'خسارة', endReasonEn: 'Defeat' }}
        lang="ar"
        myActorId="player"
        isOnline={false}
        onContinueEndless={noop}
        onRestartOrLeave={noop}
      />
    );
    expect(gameOverHtml).toContain('z-[70]');
    expect(gameOverHtml).toContain('max-h-[90dvh]');

    const confirmHtml = renderToStaticMarkup(
      <NewGameConfirmModal
        open={true}
        localState={base}
        lang="en"
        onOpenSaveManager={noop}
        onCancel={noop}
        onConfirmDiscard={noop}
      />
    );
    expect(confirmHtml).toContain('z-[70]');
    expect(confirmHtml).toContain('max-h-[88dvh]');
  });

  it('2. MarketMatrixView renders desktop buy/sell controls & mobile Quick Trade Ticket entry cleanly', () => {
    const state = createInitialState('90d', 40202, 'medium');
    const weed = state.prices.weed;
    const html = renderToStaticMarkup(
      <MarketMatrixView
        rows={[
          {
            c: COMMODITY_MAP.weed,
            p: weed,
            stock: weed.stock ?? 20,
            demand: weed.demand ?? 20,
            status: weed.status,
            thirst: 0,
            thirstMult: 1,
            inv: undefined,
            ownedQty: 0,
            purity: 1,
            buyUnitPrice: weed.price,
            sellUnitPrice: weed.price,
            diffPct: 0,
            unitProfit: 0,
            maxBuy: 10,
            maxSell: 0,
            maxHoard: 0,
          },
        ]}
        lang="en"
        brokerTax={0}
        hasLocalStash={false}
        onBuy={noop}
        onSell={noop}
      />
    );
    expect(html).toContain(COMMODITY_MAP.weed.nameEn);
    expect(html).toContain('Max (10)');
    expect(html).toContain('All');
    expect(html).toContain('Tap any tile to open the Quick Trade Ticket');
  });

  it('3. LawEnforcementTab displays active Compromised Moles badge on agency cards & tracks activeMoles count', () => {
    const base = createInitialState('90d', 40203, 'medium');
    const withMole = {
      ...base,
      day: 10,
      wanted: {
        ...base.wanted!,
        compromisedOfficials: [
          { agency: 'fbi' as const, untilDay: 25, strength: 0.35 },
          { agency: 'customs_dea' as const, untilDay: 20, strength: 0.3 },
        ],
      },
    };

    const htmlEn = renderToStaticMarkup(
      <LawEnforcementTab
        state={withMole}
        lang="en"
        myActorId="player"
        onBuyLawPerk={noop}
        onGatherIntel={noop}
        onBlackmail={noop}
        onDirectThreat={noop}
      />
    );
    expect(htmlEn).toContain('2 / 4');
    expect(htmlEn).toContain('-35% • 15d');
    expect(htmlEn).toContain('-30% • 10d');
  });
});
