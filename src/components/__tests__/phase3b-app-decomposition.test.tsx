import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../engine/turnProcessor';
import { GameOverModal, NewGameConfirmModal } from '../GameOverModal';
import { MobileBottomNav } from '../MobileBottomNav';
import { NAV_TABS } from '../navTabs';

const noop = () => {};

describe('Phase 3B — App.tsx Decomposition, ARIA Dialogs, Academy DOM Targets & RTL Seal', () => {
  it('1. NAV_TABS exposes all 7 canonical workspace tabs with bilingual labels', () => {
    expect(NAV_TABS.map((t) => t.id)).toEqual([
      'market',
      'travel',
      'assets',
      'bank',
      'gang',
      'council',
      'law',
    ]);
    for (const t of NAV_TABS) {
      expect(t.ar.length).toBeGreaterThan(0);
      expect(t.en.length).toBeGreaterThan(0);
      expect(t.shortAr.length).toBeGreaterThan(0);
      expect(t.shortEn.length).toBeGreaterThan(0);
    }
  });

  it('2. MobileBottomNav preserves all 8 Academy data-tour anchors, RTL directional mirror & ARIA pager sheet', () => {
    const state = createInitialState('90d', 30201, 'medium');
    const htmlAr = renderToStaticMarkup(
      <MobileBottomNav
        state={state}
        lang="ar"
        tab="market"
        mpRoom={null}
        pagerMpProps={null}
        sandboxEnabled={true}
        isTurnBlocked={false}
        autoEndDay={false}
        autoEndDaysTarget={0}
        autoDaysRemaining={null}
        readyCount={0}
        activeCount={0}
        unreadPagerDot={true}
        mobilePagerOpen={true}
        onSelectTab={noop}
        onOpenSandbox={noop}
        onOpenMobilePager={noop}
        onCloseMobilePager={noop}
        onAdvanceDay={noop}
        onAdvanceWeek={noop}
        onToggleReady={noop}
        onToggleAutoEndDay={noop}
        onChangeAutoEndDaysTarget={noop}
      />
    );

    // All 7 nav data-tour anchors + pager-advance-day anchor MUST remain intact for Academy & qa:balance!
    for (const t of NAV_TABS) {
      expect(htmlAr).toContain(`data-tour="nav-${t.id}"`);
    }
    expect(htmlAr).toContain('data-tour="pager-advance-day"');
    expect(htmlAr).toContain('rtl:scale-x-[-1]');
    expect(htmlAr).toContain('role="dialog"');
    expect(htmlAr).toContain('aria-modal="true"');
    expect(htmlAr).toContain('aria-current="page"');
  });

  it('3. GameOverModal & NewGameConfirmModal render accessible ARIA dialogs, Victory Continue Endless & bilingual copy', () => {
    const base = createInitialState('90d', 30202, 'medium');
    const wonState = {
      ...base,
      day: 90,
      gameOver: true,
      victory: true,
      dirtyCash: 450_000,
      endReasonAr: 'انتصار كامل!',
      endReasonEn: 'Total Victory!',
    };

    const winHtml = renderToStaticMarkup(
      <GameOverModal
        state={wonState}
        lang="en"
        myActorId="player"
        isOnline={false}
        onContinueEndless={noop}
        onRestartOrLeave={noop}
      />
    );
    expect(winHtml).toContain('role="dialog"');
    expect(winHtml).toContain('aria-modal="true"');
    expect(winHtml).toContain('RUN COMPLETED!');
    expect(winHtml).toContain('Continue Playing (Free Endless)');

    // Hidden when gameOver is false
    expect(
      renderToStaticMarkup(
        <GameOverModal
          state={base}
          lang="ar"
          myActorId="player"
          isOnline={false}
          onContinueEndless={noop}
          onRestartOrLeave={noop}
        />
      )
    ).toBe('');

    const confirmHtml = renderToStaticMarkup(
      <NewGameConfirmModal
        open={true}
        localState={{ ...base, day: 15 }}
        lang="ar"
        onOpenSaveManager={noop}
        onCancel={noop}
        onConfirmDiscard={noop}
      />
    );
    expect(confirmHtml).toContain('role="dialog"');
    expect(confirmHtml).toContain('aria-modal="true"');
    expect(confirmHtml).toContain('بدء جولة جديدة');
  });
});
