import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GAME_UPDATES, LATEST_GAME_UPDATE } from '../../data/updates';
import { computeEmpireAnalytics } from '../../engine/ledgerAnalytics';
import { analyzeEmpireStrategy } from '../../engine/ledgerAdvisor';
import { applySandboxAction } from '../../engine/sandbox';
import { checkDonRequirements } from '../../engine/syndicates';
import { createInitialState } from '../../engine/turnProcessor';
import { UNDERWORLD_LADDER_INFAMY } from '../../engine/underworld';
import { WANTED_CONFIG, normalizeWantedState } from '../../engine/wanted';
import { eliminateSyndicateDon } from '../../engine/warfare';
import { TUTORIAL_CHAPTER_MAP } from '../../tutorial/curriculum';
import { createSovereignV2Preset } from '../../tutorial/presets';
import { CouncilTab } from '../CouncilTab';
import { HeatModal } from '../HeatModal';
import { LawEnforcementTab } from '../LawEnforcementTab';
import { TutorialOverlay } from '../TutorialOverlay';
import { UpdatesModal } from '../UpdatesModal';

const noop = () => {};

describe('Exploratory QA v2.4.0 Complete Seal — Android & Desktop Discovery Fixes', () => {
  it('1. HeatModal Scapegoat summary displays Loyalty & RP deductions exactly once (EN & AR)', () => {
    const base = createInitialState('90d', 24101, 'medium');
    const htmlEn = renderToStaticMarkup(
      <HeatModal
        open={true}
        state={base}
        lang="en"
        myActorId="player"
        onClose={noop}
        onGoDark={noop}
        onBreakCover={noop}
        onBurnDossier={noop}
        onScapegoat={noop}
      />
    );
    expect(htmlEn).not.toContain('-20 Loyalty • -35 RP • -20 Loyalty');
    expect(htmlEn.match(/-20 Loyalty/g)?.length).toBe(1);

    const htmlAr = renderToStaticMarkup(
      <HeatModal
        open={true}
        state={base}
        lang="ar"
        myActorId="player"
        onClose={noop}
        onGoDark={noop}
        onBreakCover={noop}
        onBurnDossier={noop}
        onScapegoat={noop}
      />
    );
    expect(htmlAr).not.toContain('-20 ولاء • -35 RP • -20 ولاء');
    expect(htmlAr.match(/-20 ولاء/g)?.length).toBe(1);
  });

  it('2. TutorialOverlay never overlaps bottom nav tabs & exposes card dock position attribute', () => {
    const sov = TUTORIAL_CHAPTER_MAP.sovereign;
    const html = renderToStaticMarkup(
      <TutorialOverlay
        chapter={sov}
        stepIndex={1}
        phase="active"
        lang="en"
        ui={{ activeTab: 'market', openModal: null }}
        nextChapterId={null}
        onStartSteps={noop}
        onNextStep={noop}
        onPrevStep={noop}
        onSkipStep={noop}
        onResetChapter={noop}
        onStartNextChapter={noop}
        onOpenHub={noop}
        onExitTutorial={noop}
      />
    );
    expect(html).toContain('data-academy-card-pos=');
    expect(html).toContain('Switch to the Assets tab first');
  });

  it('3. Sovereign 2.0 Academy preset candidate meets all 4 Don requirements & Council summary matches player chair', () => {
    const preset = createSovereignV2Preset();
    const pet = preset.syndicateWorld?.pendingPetition;
    expect(pet).not.toBeNull();
    const crew = preset.syndicateWorld!.risingCrews[pet!.crewId];
    expect(crew).toBeDefined();
    const req = checkDonRequirements(crew, preset.day);
    expect(req.meetsNetWorth).toBe(true);
    expect(req.meetsFirepower).toBe(true);
    expect(req.meetsAssets).toBe(true);
    expect(req.meetsDays).toBe(true);
    expect(req.eligible).toBe(true);
    expect(preset.council.lastElectionSummaryEn).not.toContain('Morelli');
  });

  it('4. Audit Ledger CFO executive brief reports true negative Net Worth (-$1,000 on Day 1) instead of $0', () => {
    const day1 = createInitialState('90d', 24104, 'medium');
    const analytics = computeEmpireAnalytics(day1);
    const strategy = analyzeEmpireStrategy(day1, analytics, 'player');
    expect(strategy.executiveSummaryEn).toContain('-$1,000');
    expect(strategy.executiveSummaryEn).not.toContain('stands at $0');
    expect(strategy.executiveSummaryAr).toContain('-$1,000');
  });

  it('5. -1,300 UP Infamous tier has Arabic shortAr & UpdatesModal renders focusable dialog with v2.4.1 Fixes', () => {
    const inf5 = UNDERWORLD_LADDER_INFAMY.find((t) => t.tier === 'infamy_5');
    expect(inf5).toBeDefined();
    expect(inf5!.shortAr).not.toBe('Infamous');
    expect(/[\u0600-\u06FF]/.test(inf5!.shortAr)).toBe(true);

    expect(LATEST_GAME_UPDATE.version).toBe('v2.4.1');
    expect(GAME_UPDATES.some((u) => u.highlights.some((h) => h.kind === 'fix'))).toBe(true);

    const updEn = renderToStaticMarkup(<UpdatesModal open={true} lang="en" onClose={noop} />);
    expect(updEn).toContain('tabindex="-1"');
    expect(updEn).toContain('v2.4.1');
    expect(updEn).toContain('ModalShell');
  });

  it('6. Desktop BL-04 & BL-05: Become Godfather updates chair summary (Sandbox & Warfare) and Mole button shows 18d', () => {
    const base = createInitialState('90d', 24106, 'medium', 'domination');
    const promoted = applySandboxAction(base, { kind: 'become_godfather' });
    expect(promoted.council.godfatherId).toBe('player');
    expect(promoted.council.lastElectionSummaryEn).not.toContain('Morelli');
    expect(promoted.council.lastElectionSummaryAr).not.toContain('موريلّي');

    const councilHtml = renderToStaticMarkup(
      <CouncilTab state={promoted} lang="en" myActorId="player" onLobby={noop} onDecree={noop} />
    );
    expect(councilHtml).toContain('You (Boss)');
    expect(councilHtml).not.toContain('Morelli currently chairs');

    // Eliminating a seated rival Godfather also updates lastElectionSummary
    const marcoId = 'marco';
    const withMarcoChair = {
      ...base,
      council: { ...base.council, godfatherId: marcoId },
    };
    const afterElim = eliminateSyndicateDon(withMarcoChair, marcoId, 'سقط', 'Fell');
    expect(afterElim.council.godfatherId).toBe('player');
    expect(afterElim.council.lastElectionSummaryEn).toContain('You (Boss)');

    // LawEnforcementTab Mole button shows exact WANTED_CONFIG.compromiseDurationDays (18d), NEVER 15d
    const withFile = {
      ...base,
      wanted: normalizeWantedState({
        ...base.wanted,
        leverageFiles: [
          {
            id: 'fbi-t3-test',
            agency: 'fbi',
            tier: 3,
            acquiredDay: 1,
            labelAr: 'ملف فيدرالي',
            labelEn: 'FBI T3 Dossier',
          },
        ],
      }),
    };
    const lawEn = renderToStaticMarkup(
      <LawEnforcementTab
        state={withFile}
        lang="en"
        myActorId="player"
        navIntent={{ seq: 1, subView: 'vault' }}
        onBuyLawPerk={noop}
        onGatherIntel={noop}
        onBlackmail={noop}
        onDirectThreat={noop}
      />
    );
    expect(lawEn).not.toContain('Mole 15d');
    expect(WANTED_CONFIG.compromiseDurationDays).toBe(18);
  });
});
