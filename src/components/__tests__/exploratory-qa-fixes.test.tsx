import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CODEX_PAGES } from '../../data/codex';
import { DON_MEMBERSHIP_REQUIREMENTS } from '../../data/syndicates';
import { recordLedger } from '../../engine/ledger';
import { processDailySyndicateWorldTick } from '../../engine/syndicates';
import { createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { TUTORIAL_CHAPTERS } from '../../tutorial/curriculum';
import { BankFrontTab } from '../BankFrontTab';
import { LedgerModal } from '../LedgerModal';
import { TutorialOverlay } from '../TutorialOverlay';

const noop = () => {};

describe('Exploratory QA Report Fixes (BL-01..BL-04) & Ledger Polish', () => {
  it('1. BL-01: Academy toolbar docks at bottom on desktop so TopBar Ledger button is never overlapped', () => {
    const beginner = TUTORIAL_CHAPTERS[0];
    const html = renderToStaticMarkup(
      <TutorialOverlay
        chapter={beginner}
        stepIndex={7}
        phase="active"
        lang="en"
        ui={{ activeTab: 'market', openModal: null }}
        nextChapterId="operator"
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
    expect(html).toContain('data-academy-toolbar-pos="bottom"');
    expect(html).toContain('bottom-3');
  });

  it('2. BL-02: Codex accurately describes 5 Academy chapters and 40 objectives in EN and AR', () => {
    const allText = CODEX_PAGES.flatMap((p) =>
      p.sections.flatMap((s) => [...(s.bulletsEn || []), ...(s.bulletsAr || [])])
    ).join('\n');
    expect(allText).toContain('5-chapter');
    expect(allText).toContain('40 live');
    expect(allText).toContain('5 فصول');
    expect(allText).toContain('40 مهمة');
    expect(allText).not.toContain('4-level hands-on curriculum');
    expect(allText).not.toContain('32 live spotlight');
  });

  it('3. BL-03 / Bank Overhaul: BankFrontTab removes passive CDs/Bonds and renders Custom Credit & Loan Shark Desk', () => {
    const base = createInitialState('90d', 80103, 'medium');
    const funded: GameState = {
      ...base,
      frontLevel: 2,
      cleanCash: 5_000,
      bank: { ...base.bank, checking: 5_000 },
    };
    const html = renderToStaticMarkup(
      <BankFrontTab
        state={funded}
        lang="en"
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
    expect(html).toContain('data-bank-credit-card="true"');
    expect(html).toContain('data-lending-desk="true"');
    expect(html).toContain('data-front-mode-bar="true"');
    expect(html).not.toContain('Open CD');
    expect(html).not.toContain('Term CDs');
  });

  it('4. BL-04: Expired Commission petition applies 15-day deferral cooldown and does NOT reopen on the same day', () => {
    const base = createInitialState('90d', 80104, 'medium');
    const crewId = Object.keys(base.syndicateWorld!.risingCrews)[0];
    const eligibleCrew = {
      ...base.syndicateWorld!.risingCrews[crewId],
      cash: 400_000,
      netWorth: 450_000,
      firepower: 220,
      foundedDay: 1,
      nextPetitionDay: 1,
      assets: [
        {
          id: 'site_1',
          typeId: 'cannabis_estate' as const,
          cityId: 'bronx',
          commodityId: 'weed',
          tier: 1,
          method: 'standard' as const,
          methodCooldownUntil: 1,
          inputContract: 'standard' as const,
          cycleProgress: 0,
          retoolDaysLeft: 0,
          storedQty: 0,
          storedAvgCost: 0,
          storedPurity: 1,
          assetHeat: 10,
          garrison: 0,
          mothballed: false,
          sealedDaysLeft: 0,
          investedCapEx: 32_000,
          ownerId: crewId,
        },
      ],
    };

    const day34: GameState = {
      ...base,
      day: 34,
      syndicateWorld: {
        ...base.syndicateWorld!,
        risingCrews: {
          [crewId]: eligibleCrew,
        },
        pendingPetition: {
          id: `pet-${crewId}-28`,
          crewId,
          crewNameAr: eligibleCrew.nameAr,
          crewNameEn: eligibleCrew.nameEn,
          proposedDay: 28,
          expiresDay: 33, // Expired on Day 34!
          requiredVotes: 5,
          totalVoters: 8,
          playerVote: null,
        },
      },
    };

    const tick = processDailySyndicateWorldTick(day34, 'player');
    expect(tick.nextWorld.pendingPetition).toBeNull();
    expect(tick.nextWorld.risingCrews[crewId].nextPetitionDay).toBe(
      34 + DON_MEMBERSHIP_REQUIREMENTS.rejectionCooldownDays
    );
  });

  it('5. LedgerModal hides empty Full Breakdown when only heatDelta exists and wraps signed values in dir="ltr"', () => {
    const base = createInitialState('90d', 80105, 'medium');
    const withEntry = recordLedger(base, {
      category: 'trade',
      kind: 'bulk_container_buy',
      cityId: 'manhattan',
      itemId: 'cocaine',
      qty: 90,
      cashDelta: -219_210,
      heatDelta: 10.9,
      titleAr: 'شراء حاوية استيراد كارتيل: +90 كوكايين',
      titleEn: 'Cartel Container Buy: +90x Cocaine',
      detailAr: 'تسليم نظيف',
      detailEn: 'Clean delivery',
      severity: 'positive',
    });
    const html = renderToStaticMarkup(
      <LedgerModal
        open={true}
        state={withEntry}
        lang="ar"
        myActorId="player"
        initialView="feed"
        onClose={noop}
      />
    );
    expect(html).toContain('dir="ltr"');
    expect(html).toContain('شراء حاوية استيراد كارتيل');
    expect(html).not.toContain('تفصيل كامل');
    expect(html).not.toContain('إخفاء التفصيل');
  });
});
