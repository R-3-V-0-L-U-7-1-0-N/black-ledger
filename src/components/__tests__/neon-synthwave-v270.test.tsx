import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LATEST_GAME_UPDATE } from '../../data/updates';
import { createInitialState } from '../../engine/turnProcessor';
import {
  NEON_THEME_PALETTE,
  readSavedTheme,
  toggleUiTheme,
} from '../../utils/themeManager';
import { TopBar } from '../TopBar';
import { ModalShell } from '../ui/ModalShell';
import {
  CyberButton,
  CyberHeading,
  CyberPanel,
  CyberStat,
} from '../ui/NeonPrimitives';

const noop = () => {};

describe('v2.7.0 — Radical Synthwave Neon Theme Overhaul (Dual-Theme & Components)', () => {
  it('1. Theme manager defaults cleanly to Classic, toggles Classic <-> Neon, and exposes balanced Synthwave palette', () => {
    expect(readSavedTheme()).toBe('classic');
    expect(toggleUiTheme('classic')).toBe('neon');
    expect(toggleUiTheme('neon')).toBe('classic');

    // Verify true Synthwave color hierarchy (Void Indigo, Hot Magenta, Electric Purple, Blood Crimson, Cyber Cyan)
    expect(NEON_THEME_PALETTE.void).toBe('#080012');
    expect(NEON_THEME_PALETTE.magenta).toBe('#ff00e5');
    expect(NEON_THEME_PALETTE.purple).toBe('#9d00ff');
    expect(NEON_THEME_PALETTE.crimson).toBe('#ff003c');
    expect(NEON_THEME_PALETTE.cyan).toBe('#00f0ff');
  });

  it('2. TopBar renders one-tap Classic/Neon switchers for Desktop & Mobile in EN and AR', () => {
    const state = createInitialState('90d', 27002, 'medium');

    const neonEn = renderToStaticMarkup(
      <TopBar
        state={state}
        lang="en"
        myActorId="player"
        uiTheme="neon"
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
    expect(neonEn).toContain('data-topbar-theme="desktop"');
    expect(neonEn).toContain('data-topbar-theme="mobile-pill"');
    expect(neonEn).toContain('Neon');

    const classicAr = renderToStaticMarkup(
      <TopBar
        state={state}
        lang="ar"
        myActorId="player"
        uiTheme="classic"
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
    expect(classicAr).toContain('كلاسيك');
  });

  it('3. ModalShell exposes Neon semantic hooks (data-modal-close, tone, variant) while preserving z-[70] & max-h-[88dvh]', () => {
    const html = renderToStaticMarkup(
      <ModalShell
        open={true}
        onClose={noop}
        title="Synthwave Vault"
        tone="crimson"
        variant="dialog"
      >
        <div>Payload</div>
      </ModalShell>
    );
    expect(html).toContain('z-[70]');
    expect(html).toContain('max-h-[88dvh]');
    expect(html).toContain('data-modal-backdrop="crimson"');
    expect(html).toContain('data-modal-tone="crimson"');
    expect(html).toContain('data-modal-variant="dialog"');
    expect(html).toContain('data-modal-close="true"');
  });

  it('4. NeonPrimitives render CyberButton, CyberPanel, CyberHeading & CyberStat cleanly and Updates shows v2.7.0', () => {
    const html = renderToStaticMarkup(
      <CyberPanel tone="magenta">
        <CyberHeading eyebrow="SYNTHWAVE">BLACK LEDGER</CyberHeading>
        <CyberStat label="NET WORTH" value="$2.4M" tone="cyan" />
        <CyberButton variant="danger">Execute</CyberButton>
      </CyberPanel>
    );
    expect(html).toContain('data-cyber-panel="magenta"');
    expect(html).toContain('data-cyber-stat="cyan"');
    expect(html).toContain('data-cyber-btn="danger"');
    expect(html).toContain('BLACK LEDGER');
    expect(LATEST_GAME_UPDATE.version).toBe('v2.7.0');
  });
});
