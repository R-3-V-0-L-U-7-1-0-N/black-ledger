import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GAME_UPDATES } from '../../data/updates';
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

describe('v2.7.1 — Refined Obsidian Neon Theme (Crimson/Brick Red + Holographic Blue, Eye-Safe)', () => {
  it('1. Theme manager defaults cleanly to Classic, toggles Classic <-> Neon, and exposes Obsidian Crimson/Brick/Blue palette', () => {
    expect(readSavedTheme()).toBe('classic');
    expect(toggleUiTheme('classic')).toBe('neon');
    expect(toggleUiTheme('neon')).toBe('classic');

    // Verify balanced Obsidian Neon palette (Crimson, Brick Red, Blood Red & Holographic Blue)
    expect(NEON_THEME_PALETTE.void).toBe('#09090f');
    expect(NEON_THEME_PALETTE.crimson).toBe('#e63946');
    expect(NEON_THEME_PALETTE.brickRed).toBe('#d9432b');
    expect(NEON_THEME_PALETTE.bloodRed).toBe('#b91c2e');
    expect(NEON_THEME_PALETTE.holoBlue).toBe('#29b6f6');
    expect(NEON_THEME_PALETTE.teal).toBe('#2dd4bf');
    expect(NEON_THEME_PALETTE.gold).toBe('#f5b942');
  });

  it('2. TopBar renders one-tap Classic/Neon switchers for Desktop & Mobile in EN and AR', () => {
    const state = createInitialState('90d', 27102, 'medium');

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
        title="Obsidian Vault"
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

  it('4. NeonPrimitives render cleanly and Updates shows v2.7.1 as latest', () => {
    const html = renderToStaticMarkup(
      <CyberPanel tone="crimson">
        <CyberHeading eyebrow="OBSIDIAN NEON">BLACK LEDGER</CyberHeading>
        <CyberStat label="NET WORTH" value="$2.4M" tone="cyan" />
        <CyberButton variant="danger">Execute</CyberButton>
      </CyberPanel>
    );
    expect(html).toContain('data-cyber-panel="crimson"');
    expect(html).toContain('data-cyber-stat="cyan"');
    expect(html).toContain('data-cyber-btn="danger"');
    expect(html).toContain('BLACK LEDGER');
    expect(GAME_UPDATES.some((u) => u.version === 'v2.7.1')).toBe(true);
  });
});
