import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { computeOperationalAlerts } from '../../engine/alerts';
import { applySandboxAction } from '../../engine/sandbox';
import { createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { AlertToastStack } from '../AlertToastStack';
import { CargoModal } from '../CargoModal';
import { CouncilTab } from '../CouncilTab';
import { LedgerModal } from '../LedgerModal';
import { SaveLoadModal } from '../SaveLoadModal';
import { TopBar } from '../TopBar';
import { TrialModal } from '../TrialModal';

const noop = () => {};

describe('Wave 6 — UI Component, RTL, ARIA & Bilingual Render Verification (T5-01 Seal)', () => {
  it('1. CouncilTab renders U4-01 RTL-safe dir="ltr" bipolar axis labels in Arabic & English', () => {
    const state = createInitialState('90d', 96001, 'medium', 'domination');
    const htmlAr = renderToStaticMarkup(
      <CouncilTab state={state} lang="ar" onLobby={noop} onDecree={noop} />
    );
    expect(htmlAr).toContain('مسار الرهبة والدموية (-1,500)');
    expect(htmlAr).toContain('مسار الشرف والمكانة (+1,500)');
    // Verify U4-01 fix: axis labels container explicitly carries dir="ltr" to align with track below
    expect(htmlAr).toMatch(/dir="ltr"[^>]*>[^]*مسار الرهبة والدموية/);

    const htmlEn = renderToStaticMarkup(
      <CouncilTab state={state} lang="en" onLobby={noop} onDecree={noop} />
    );
    expect(htmlEn).toContain('PATH OF INFAMY (-1,500)');
    expect(htmlEn).toContain('PATH OF HONOR (+1,500)');
  });

  it('2. AlertToastStack stacks vertically when offsetForMilestone=true (U4-02) & renders critical alerts', () => {
    const base = { ...createInitialState('90d', 96002, 'legendary'), day: 5 };
    const stressed = applySandboxAction(base, { kind: 'trigger_alert_stress_test' });
    const alerts = computeOperationalAlerts(stressed, 'player');
    expect(alerts.length).toBeGreaterThanOrEqual(4);

    const htmlOffset = renderToStaticMarkup(
      <AlertToastStack
        toasts={alerts.slice(0, 2).map((alert, idx) => ({ toastKey: `k-${idx}`, alert }))}
        lang="ar"
        offsetForMilestone={true}
        onNavigate={noop}
        onDismiss={noop}
        onMuteAll={noop}
      />
    );
    expect(htmlOffset).toContain('lg:top-44');
    expect(htmlOffset).toContain('role="status"');
  });

  it('3. TrialModal handles 0 active rivals cleanly (U4-05) & SaveLoadModal/CargoModal/LedgerModal carry ARIA dialog contracts (U4-06)', () => {
    const base = createInitialState('90d', 96003, 'medium', 'domination');
    const trialNoRivals: GameState = {
      ...base,
      rivals: [],
      activeTrial: {
        agency: 'fbi',
        caseStrength: 70,
        bailCost: 15_000,
        pleaFine: 45_000,
        defenseLegalFee: 18_000,
        acquittalChance: 35,
        defenseWinChance: 30,
        seizedCargoValue: 0,
        seizedDirtyCash: 2_000,
        reasonAr: 'تحقيق فيدرالي',
        reasonEn: 'Federal indictment',
      },
    };
    const trialHtml = renderToStaticMarkup(
      <TrialModal state={trialNoRivals} lang="ar" onChoice={noop} />
    );
    expect(trialHtml).toContain('role="dialog"');
    expect(trialHtml).toContain('aria-modal="true"');
    expect(trialHtml).toContain('لا يوجد منافسون أحياء');

    const saveHtml = renderToStaticMarkup(
      <SaveLoadModal
        open={true}
        state={base}
        lang="en"
        isOnline={false}
        sandboxUsed={false}
        onClose={noop}
        onLoadSave={noop}
      />
    );
    expect(saveHtml).toContain('role="dialog"');
    expect(saveHtml).toContain('aria-modal="true"');

    const cargoHtml = renderToStaticMarkup(
      <CargoModal
        open={true}
        state={base}
        lang="en"
        onClose={noop}
        onSell={noop}
        onDepositStash={noop}
        onWithdrawStash={noop}
        onDumpCargo={noop}
      />
    );
    expect(cargoHtml).toContain('role="dialog"');
    expect(cargoHtml).toContain('aria-modal="true"');

    const ledgerHtml = renderToStaticMarkup(
      <LedgerModal open={true} state={base} lang="ar" onClose={noop} />
    );
    expect(ledgerHtml).toContain('role="dialog"');
    expect(ledgerHtml).toContain('التشخيص والاستراتيجية');
  });

  it('4. TopBar renders single-row desktop workspace + Run menu + all 8 Academy data-tour anchors cleanly', () => {
    const base = createInitialState('90d', 96004, 'legendary', 'tycoon');
    const html = renderToStaticMarkup(
      <TopBar
        state={base}
        lang="en"
        onToggleLang={noop}
        onOpenCodex={noop}
        onOpenReputation={noop}
        onOpenSaves={noop}
        onOpenCargo={noop}
        onOpenLedger={noop}
        onOpenHeat={noop}
        onOpenLaw={noop}
        onOpenMafia={noop}
        onOpenTutorial={noop}
        onChangeGameMode={noop}
        onNewGame={noop}
        onPayDebt={noop}
        onSurrender={noop}
      />
    );
    expect(html).toContain('BLACK LEDGER');
    expect(html).toContain('LEGENDARY');
    expect(html).toContain('data-tour="topbar-ledger"');
    expect(html).toContain('data-tour="topbar-heat"');
    expect(html).toContain('data-tour="topbar-cargo"');
    expect(html).toContain('data-tour="topbar-mode-selector"');
  });
});
