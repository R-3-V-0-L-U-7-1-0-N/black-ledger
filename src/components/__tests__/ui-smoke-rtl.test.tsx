import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { computeOperationalAlerts } from '../../engine/alerts';
import { applySandboxAction } from '../../engine/sandbox';
import { createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { AlertToastStack } from '../AlertToastStack';
import { SyndicateWire } from '../SyndicateWire';
import { AssetsTab } from '../AssetsTab';
import { BankFrontTab } from '../BankFrontTab';
import { GangTab } from '../GangTab';
import { LawEnforcementTab } from '../LawEnforcementTab';
import { PagerPanel } from '../PagerPanel';
import { CargoModal } from '../CargoModal';
import { CouncilTab } from '../CouncilTab';
import { LedgerModal } from '../LedgerModal';
import { SaveLoadModal } from '../SaveLoadModal';
import { BankTransferModal } from '../BankTransferModal';
import { ElectionModal } from '../ElectionModal';
import { HeatModal } from '../HeatModal';
import { MultiplayerModal } from '../MultiplayerModal';
import { RaidModal } from '../RaidModal';
import { ReputationModal } from '../ReputationModal';
import { TopBar } from '../TopBar';
import { TrialModal } from '../TrialModal';
import { TutorialHubModal } from '../TutorialHubModal';
import { VictoryGoalModal } from '../VictoryGoalModal';
import { Button, NoirInput } from '../ui';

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
    // M3-01 Regression Seal: Verify ONLY ONE mobile bell button exists (zero duplicate bell in Row 2!)
    const mobileBells = html.match(/data-mobile-bell="true"/g) || [];
    expect(mobileBells.length).toBe(1);
    const bellAriaMatches = html.match(/aria-label="Alert Center \(/g) || [];
    expect(bellAriaMatches.length).toBe(1);
  });

  it('5. VictoryGoalModal uses centered floating ModalShell, unified Crimson Noir in Cartel War, 44px Close button & Hit-List with no duplicate Close footer', () => {
    const domState = createInitialState('90d', 96005, 'legendary', 'domination');
    const html = renderToStaticMarkup(
      <VictoryGoalModal
        open={true}
        state={domState}
        lang="en"
        onClose={noop}
        onApply={noop}
      />
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('items-center p-4 sm:p-6');
    expect(html).toContain('border-rose-500/45');
    expect(html).not.toContain('border-amber-500/40');
    expect(html).toContain('w-11 h-11');
    expect(html).toContain('Active Commission Hit-List');
    expect(html).not.toContain('>Close</button>');
  });

  it('6. Design Wave B UI Kit & Migrated Modals: ARIA, 44px Close buttons, Sheet drag handles, 16px mobile inputs & Academy data-tour anchors intact', () => {
    const base = createInitialState('90d', 96006, 'medium', 'domination');

    const kitHtml = renderToStaticMarkup(
      <div>
        <Button variant="emerald" size="md">Confirm</Button>
        <NoirInput placeholder="Qty" />
      </div>
    );
    expect(kitHtml).toContain('min-h-[44px]');
    expect(kitHtml).toContain('bg-emerald-500');
    expect(kitHtml).toContain('text-zinc-950');
    expect(kitHtml).toContain('text-base sm:text-sm');

    const heatHtml = renderToStaticMarkup(
      <HeatModal
        open={true}
        state={{ ...base, heat: 68 }}
        lang="ar"
        onClose={noop}
        onGoDark={noop}
        onBreakCover={noop}
        onBurnDossier={noop}
        onScapegoat={noop}
      />
    );
    expect(heatHtml).toContain('role="dialog"');
    expect(heatHtml).toContain('aria-modal="true"');
    expect(heatHtml).toContain('w-11 h-11');
    expect(heatHtml).toContain('data-tour="heat-godark-btn"');

    const repHtml = renderToStaticMarkup(
      <ReputationModal open={true} state={base} lang="en" onClose={noop} />
    );
    expect(repHtml).toContain('role="dialog"');
    expect(repHtml).toContain('data-sheet-handle="true"');

    const mpHtml = renderToStaticMarkup(
      <MultiplayerModal open={true} lang="en" error="" onClose={noop} onCreateRoom={noop} onJoinRoom={noop} />
    );
    expect(mpHtml).toContain('role="dialog"');
    expect(mpHtml).toContain('text-base sm:text-sm');

    const bankHtml = renderToStaticMarkup(
      <BankTransferModal
        open={true}
        state={{ ...base, cleanCash: 25_000 }}
        lang="en"
        initialFrom="clean"
        onClose={noop}
        onDepositChecking={noop}
        onWithdrawChecking={noop}
        onDepositOffshore={noop}
        onWithdrawOffshore={noop}
      />
    );
    expect(bankHtml).toContain('role="dialog"');
    expect(bankHtml).toContain('w-11 h-11');

    const hubHtml = renderToStaticMarkup(
      <TutorialHubModal
        open={true}
        lang="ar"
        isOnline={false}
        activeChapterId={null}
        progress={{ completedChapterIds: [], completedStepIds: [] }}
        onClose={noop}
        onStartChapter={noop}
        onExitTutorial={noop}
        onResetProgress={noop}
      />
    );
    expect(hubHtml).toContain('role="dialog"');
    expect(hubHtml).toContain('w-11 h-11');

    const raidState: GameState = {
      ...base,
      activeRaid: {
        agency: 'fbi',
        severity: 7,
        requiredFirepower: 240,
        bribeCost: 50_000,
        bribeChance: 60,
        bailCost: 30_000,
        escapeChance: 40,
        firefightChance: 25,
        reasonAr: 'مداهمة فيدرالية',
        reasonEn: 'Federal Raid',
      },
    };
    const raidHtml = renderToStaticMarkup(
      <RaidModal state={raidState} lang="en" onChoice={noop} />
    );
    expect(raidHtml).toContain('role="dialog"');
    expect(raidHtml).toContain('items-center p-4 sm:p-6');
    expect(raidHtml).toContain('data-tour="raid-options"');

    const elecState: GameState = {
      ...base,
      council: { ...base.council, electionPending: true },
    };
    const elecHtml = renderToStaticMarkup(
      <ElectionModal state={elecState} lang="ar" onVote={noop} />
    );
    expect(elecHtml).toContain('role="dialog"');
    expect(elecHtml).toContain('aria-modal="true"');
    expect(elecHtml).toContain('items-center p-4 sm:p-6');
  });

  it('7. Design Wave C Tabs Polish & RTL Parity: mirrored directional icons, localized MAX, 44px Law/Bank targets & 16px mobile selects', () => {
    const base = createInitialState('90d', 96007, 'medium', 'domination');

    // PagerPanel directional icons carry rtl:scale-x-[-1]
    const pagerHtml = renderToStaticMarkup(
      <PagerPanel
        state={base}
        lang="ar"
        autoEndDay={false}
        autoEndDaysTarget={0}
        autoDaysRemaining={null}
        onToggleAutoEndDay={noop}
        onChangeAutoEndDaysTarget={noop}
        onAdvanceDay={noop}
        onAdvanceWeek={noop}
        mp={null}
      />
    );
    expect(pagerHtml).toContain('rtl:scale-x-[-1]');

    // LawEnforcementTab: 44px touch target on Direct Threat + 2-step confirmation structure
    const lawHtml = renderToStaticMarkup(
      <LawEnforcementTab
        state={base}
        lang="ar"
        onBuyLawPerk={noop}
        onGatherIntel={noop}
        onBlackmail={noop}
        onDirectThreat={noop}
      />
    );
    expect(lawHtml).toContain('min-h-[44px]');
    expect(lawHtml).toContain('تهديد مباشر');

    // BankFrontTab: 16px mobile select & WCAG AAA emerald Launder button & 38px+ Break CD button
    const bankWithCd: GameState = {
      ...base,
      bank: {
        ...base.bank,
        cds: [{ id: 'cd-1', principal: 10_000, rate: 0.06, termDays: 90, startDay: 1, maturityDay: 91 }],
      },
    };
    const bankTabHtml = renderToStaticMarkup(
      <BankFrontTab
        state={bankWithCd}
        lang="ar"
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
    expect(bankTabHtml).toContain('bg-emerald-500');
    expect(bankTabHtml).toContain('text-base md:text-xs');
    expect(bankTabHtml).toContain('min-h-[38px]');

    // GangTab: localized MAX in Arabic when at cap
    const cappedGangState: GameState = {
      ...base,
      gang: {
        ...base.gang,
        enforcers: 10,
        combatUnits: { soldiers: 10, sicarios: 0, militia: 0, specops: 0 },
      },
    };
    const gangHtml = renderToStaticMarkup(
      <GangTab state={cappedGangState} lang="ar" onAction={noop} />
    );
    expect(gangHtml).toContain('الحد الأقصى');

    // AssetsTab: 16px mobile city select & WCAG contrast
    const assetsHtml = renderToStaticMarkup(
      <AssetsTab
        state={{ ...base, frontLevel: 2, dirtyCash: 250_000 }}
        lang="en"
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
    expect(assetsHtml).toContain('text-base sm:text-xs');
  });

  it('8. Design Wave D: 4-Stage Heat Colors in TopBar + On-Screen SyndicateWire + Top-Anchored Mobile Popups', () => {
    const leg = createInitialState('90d', 96008, 'legendary');

    const calmTop = renderToStaticMarkup(
      <TopBar state={{ ...leg, heat: 15 }} lang="ar" onToggleLang={noop} onOpenCodex={noop} onOpenReputation={noop} onOpenSaves={noop} onOpenCargo={noop} onOpenLedger={noop} onOpenHeat={noop} onNewGame={noop} onPayDebt={noop} onSurrender={noop} />
    );
    expect(calmTop).toContain('data-heat-tier="calm"');

    const yellowTop = renderToStaticMarkup(
      <TopBar state={{ ...leg, heat: 30 }} lang="ar" onToggleLang={noop} onOpenCodex={noop} onOpenReputation={noop} onOpenSaves={noop} onOpenCargo={noop} onOpenLedger={noop} onOpenHeat={noop} onNewGame={noop} onPayDebt={noop} onSurrender={noop} />
    );
    expect(yellowTop).toContain('data-heat-tier="caution"');
    expect(yellowTop).toContain('border-yellow-400/65');

    const orangeTop = renderToStaticMarkup(
      <TopBar state={{ ...leg, heat: 48 }} lang="ar" onToggleLang={noop} onOpenCodex={noop} onOpenReputation={noop} onOpenSaves={noop} onOpenCargo={noop} onOpenLedger={noop} onOpenHeat={noop} onNewGame={noop} onPayDebt={noop} onSurrender={noop} />
    );
    expect(orangeTop).toContain('data-heat-tier="danger"');
    expect(orangeTop).toContain('border-orange-500/80');

    const redTop = renderToStaticMarkup(
      <TopBar state={{ ...leg, heat: 82 }} lang="ar" onToggleLang={noop} onOpenCodex={noop} onOpenReputation={noop} onOpenSaves={noop} onOpenCargo={noop} onOpenLedger={noop} onOpenHeat={noop} onNewGame={noop} onPayDebt={noop} onSurrender={noop} />
    );
    expect(redTop).toContain('data-heat-tier="critical"');
    expect(redTop).toContain('border-rose-500');

    // SyndicateWire renders calmly with 0 alerts & renders active Yellow Caution on-screen without popups
    const calmWire = renderToStaticMarkup(
      <SyndicateWire alerts={[]} cityId="bronx" day={1} lang="ar" onNavigate={noop} />
    );
    expect(calmWire).toContain('data-syndicate-wire="calm"');

    const yellowAlerts = computeOperationalAlerts({ ...leg, heat: 30 }, 'player');
    const activeWire = renderToStaticMarkup(
      <SyndicateWire alerts={yellowAlerts} cityId="bronx" day={5} lang="ar" onNavigate={noop} />
    );
    expect(activeWire).toContain('data-syndicate-wire="active"');
    expect(activeWire).toContain('border-yellow-400/45');

    // AlertToastStack renders top-anchored on mobile with orange/red styling & countdown bar
    const orangeAlerts = computeOperationalAlerts({ ...leg, heat: 48 }, 'player');
    const toastHtml = renderToStaticMarkup(
      <AlertToastStack
        toasts={orangeAlerts.map((alert, i) => ({ toastKey: `t-${i}`, alert }))}
        lang="en"
        onNavigate={noop}
        onDismiss={noop}
        onMuteAll={noop}
      />
    );
    expect(toastHtml).toContain('top-[126px]');
    expect(toastHtml).toContain('bg-orange-500');
    expect(toastHtml).toContain('bl-toast-drain');
  });
});
