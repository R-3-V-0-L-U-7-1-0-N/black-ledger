import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import {
  THEME_STORAGE_KEY,
  applyThemeToDom,
  persistTheme,
  readStoredTheme,
} from '../../context/themeUtils';
import { createInitialState } from '../../engine/turnProcessor';
import { MobileBottomNav } from '../MobileBottomNav';
import { TopBar } from '../TopBar';
import { Button } from '../ui/Button';
import { ModalShell } from '../ui/ModalShell';
import { ThemeToggle } from '../ui/ThemeToggle';

const noop = () => {};

describe('Dual-Theme System (Classic Noir Baseline + Neon Cyberpunk) & UX Polish Seal', () => {
  it('1. Defaults safely to Classic Noir without crashing SSR or standalone renders', () => {
    expect(readStoredTheme()).toBe('classic');

    const toggleHtml = renderToStaticMarkup(
      <ThemeProvider initialTheme="classic">
        <ThemeToggle lang="en" />
      </ThemeProvider>
    );
    expect(toggleHtml).toContain('data-testid="theme-toggle"');
    expect(toggleHtml).toContain('data-active-theme="classic"');
    expect(toggleHtml).toContain('aria-pressed="true"');
    expect(toggleHtml).toContain('min-h-[48px]');
    expect(toggleHtml).toContain('Classic');
    expect(toggleHtml).toContain('Neon');
  });

  it('2. Switches cleanly to Neon theme with bilingual Arabic/English labels', () => {
    const neonArHtml = renderToStaticMarkup(
      <ThemeProvider initialTheme="neon">
        <ThemeToggle lang="ar" fullWidth />
      </ThemeProvider>
    );
    expect(neonArHtml).toContain('data-active-theme="neon"');
    expect(neonArHtml).toContain('كلاسيك');
    expect(neonArHtml).toContain('نيون');
  });

  it('3. ModalShell preserves all legacy portal/drag/padding contracts while exposing Neon theme hooks', () => {
    const dialogHtml = renderToStaticMarkup(
      <ModalShell open={true} title="Tribute Policy" variant="dialog" onClose={noop}>
        <div>Dialog Body</div>
      </ModalShell>
    );
    expect(dialogHtml).toContain('items-center p-4 sm:p-6');
    expect(dialogHtml).toContain('w-11 h-11');
    expect(dialogHtml).toContain('bl-modal-close-btn');
    expect(dialogHtml).toContain('bl-modal-header');
    expect(dialogHtml).toContain('bl-modal-body');
    expect(dialogHtml).toContain('data-modal-theme-surface="true"');

    const sheetHtml = renderToStaticMarkup(
      <ModalShell open={true} title="Mobile Sheet" variant="sheet" onClose={noop}>
        <div>Sheet Body</div>
      </ModalShell>
    );
    expect(sheetHtml).toContain('z-[70]');
    expect(sheetHtml).toContain('max-h-[88dvh]');
    expect(sheetHtml).toContain('data-sheet-handle="true"');
    expect(sheetHtml).toContain('md:cursor-grab');
  });

  it('4. Button supports Classic & Neon interactive variants including warning action and disabled state', () => {
    const primaryHtml = renderToStaticMarkup(
      <Button variant="primary" pulseOnClick>
        Execute Deal
      </Button>
    );
    const warningHtml = renderToStaticMarkup(
      <Button variant="warning" pulseOnClick>
        Adjust Tribute
      </Button>
    );
    const dangerHtml = renderToStaticMarkup(
      <Button variant="danger" disabled>
        Stronghold Hit
      </Button>
    );

    expect(primaryHtml).toContain('bl-btn-base');
    expect(primaryHtml).toContain('bl-btn-primary');
    expect(primaryHtml).toContain('min-h-[44px]');
    expect(warningHtml).toContain('bl-btn-warning');
    expect(dangerHtml).toContain('bl-btn-danger');
    expect(dangerHtml).toContain('disabled=""');
  });

  it('5. TopBar stays React.memo-wrapped, embeds ThemeToggle & MobileBottomNav exposes Neon dock hook', () => {
    const state = createInitialState('90d', 51501, 'medium');
    const sym = (TopBar as unknown as { $$typeof?: symbol }).$$typeof;
    expect(sym?.toString()).toBe('Symbol(react.memo)');

    const topHtml = renderToStaticMarkup(
      <ThemeProvider initialTheme="neon">
        <TopBar
          state={state}
          lang="en"
          onToggleLang={noop}
          onOpenCodex={noop}
          onOpenReputation={noop}
          onOpenSaves={noop}
          onOpenCargo={noop}
          onOpenLedger={noop}
          onOpenHeat={noop}
          onNewGame={noop}
          onPayDebt={noop}
          onSurrender={noop}
        />
      </ThemeProvider>
    );
    expect(topHtml).toContain('data-topbar-surface="true"');
    expect(topHtml).toContain('data-testid="theme-toggle"');
    expect(topHtml).toContain('data-active-theme="neon"');

    const dockHtml = renderToStaticMarkup(
      <MobileBottomNav
        state={state}
        lang="en"
        tab="market"
        mpRoom={null}
        pagerMpProps={null}
        sandboxEnabled={false}
        isTurnBlocked={false}
        autoEndDay={false}
        autoEndDaysTarget={0}
        autoDaysRemaining={null}
        readyCount={0}
        activeCount={0}
        unreadPagerDot={false}
        mobilePagerOpen={false}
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
    expect(dockHtml).toContain('data-mobile-dock="true"');
  });

  it('6. Server theme hydration & SSR DOM/storage helpers behave safely without cascading effects', () => {
    expect(THEME_STORAGE_KEY).toBe('black_ledger_theme_v1');
    expect(() => applyThemeToDom('classic')).not.toThrow();
    expect(() => applyThemeToDom('neon')).not.toThrow();
    expect(() => persistTheme('neon')).not.toThrow();

    const serverNeonHtml = renderToStaticMarkup(
      <ThemeProvider serverTheme="neon">
        <ThemeToggle lang="en" />
      </ThemeProvider>
    );
    expect(serverNeonHtml).toContain('data-active-theme="neon"');

    const serverClassicHtml = renderToStaticMarkup(
      <ThemeProvider initialTheme="neon" serverTheme="classic">
        <ThemeToggle lang="en" />
      </ThemeProvider>
    );
    expect(serverClassicHtml).toContain('data-active-theme="classic"');
  });
});
