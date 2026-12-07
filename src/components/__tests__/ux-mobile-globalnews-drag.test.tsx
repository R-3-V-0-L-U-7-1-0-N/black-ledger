import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../engine/turnProcessor';
import { GlobalMapEvent } from '../../engine/types';
import { AlertToastStack } from '../AlertToastStack';
import { CouncilTab } from '../CouncilTab';
import { GameOverModal, NewGameConfirmModal } from '../GameOverModal';
import { GlobalNewsCard } from '../GlobalNewsCard';
import { MarketTab } from '../MarketTab';
import { TacticalMilestoneBanner } from '../TacticalMilestoneBanner';
import { TravelTab } from '../TravelTab';
import { ModalShell } from '../ui/ModalShell';

const noop = () => {};

describe('UI/UX Polish — Mobile Overflow Seal, Scrollbar Clearance, Independent Global News & PC Drag', () => {
  it('1. CouncilTab keeps all decree selects & buttons strictly inside mobile card borders (min-w-0 & responsive flex)', () => {
    const base = createInitialState('90d', 40101, 'medium', 'domination');
    const godfatherState = {
      ...base,
      dirtyCash: 250_000,
      council: {
        ...base.council,
        godfatherId: 'player',
        godfatherNameAr: 'أنت',
        godfatherNameEn: 'You',
      },
    };

    const html = renderToStaticMarkup(
      <CouncilTab
        state={godfatherState}
        lang="en"
        myActorId="player"
        onLobby={noop}
        onDecree={noop}
        onExpandedDecree={noop}
      />
    );

    expect(html).toContain('4. FBI Tip-Off Strike');
    expect(html).toContain('5. Market Embargo');
    expect(html).toContain('6. Cartel Price Floor');
    expect(html).toContain('8. Customs Corridor');
    expect(html).toContain('10. Commission Sanction');
    expect(html).toContain('w-full sm:flex-1 min-w-0');
    expect(html).toContain('w-full sm:w-auto shrink-0');
  });

  it('2. MarketTab & TravelTab filter pill rails provide generous bottom clearance (pb-3 + bl-pill-rail) for scrollbar', () => {
    const state = createInitialState('90d', 40102, 'medium');

    const marketHtml = renderToStaticMarkup(
      <MarketTab state={state} lang="en" myActorId="player" onBuy={noop} onSell={noop} />
    );
    expect(marketHtml).toContain('bl-pill-rail');
    expect(marketHtml).toContain('pb-3');

    const travelHtml = renderToStaticMarkup(
      <TravelTab state={state} lang="en" myActorId="player" onTravel={noop} />
    );
    expect(travelHtml).toContain('bl-pill-rail');
    expect(travelHtml).toContain('pb-3');
  });

  it('3. GlobalNewsCard renders as an independent entity & TravelTab city hero no longer nests Active Global Map Events', () => {
    const state = createInitialState('90d', 40103, 'medium');
    const sampleEvents: GlobalMapEvent[] = [
      {
        id: 'ev-bronx-1',
        kind: 'dea_crackdown',
        cityId: 'bronx',
        titleAr: 'حملة أمنية كبرى في برونكس',
        titleEn: 'DEA Crackdown in Bronx',
        effectAr: '+40% خطر جمارك',
        effectEn: '+40% customs risk',
        expiresDay: 6,
      },
    ];

    const globalNewsEn = renderToStaticMarkup(
      <GlobalNewsCard mapEvents={sampleEvents} day={2} currentCityId="bronx" lang="en" />
    );
    expect(globalNewsEn).toContain('data-global-news-card="true"');
    expect(globalNewsEn).toContain('GLOBAL NEWS');
    expect(globalNewsEn).toContain('DEA Crackdown in Bronx');
    expect(globalNewsEn).toContain('HERE');

    const globalNewsAr = renderToStaticMarkup(
      <GlobalNewsCard mapEvents={sampleEvents} day={2} currentCityId="bronx" lang="ar" />
    );
    expect(globalNewsAr).toContain('أخبار عالمية');
    expect(globalNewsAr).toContain('موقعك');

    expect(
      renderToStaticMarkup(
        <GlobalNewsCard mapEvents={[]} day={2} currentCityId="bronx" lang="en" />
      )
    ).toBe('');

    const travelWithEvents = renderToStaticMarkup(
      <TravelTab
        state={{ ...state, mapEvents: sampleEvents }}
        lang="en"
        myActorId="player"
        onTravel={noop}
      />
    );
    expect(travelWithEvents).not.toContain('Active Global Map Events');
  });

  it('4. PC draggable handles exist on ModalShell, AlertToastStack, TacticalMilestoneBanner & GameOverModal', () => {
    const base = createInitialState('90d', 40104, 'medium');

    const modalHtml = renderToStaticMarkup(
      <ModalShell open={true} title="Test Dialog" onClose={noop}>
        <div>Body</div>
      </ModalShell>
    );
    expect(modalHtml).toContain('data-drag-handle="true"');
    expect(modalHtml).toContain('md:cursor-grab');

    const alertHtml = renderToStaticMarkup(
      <AlertToastStack
        toasts={[
          {
            toastKey: 'k1',
            alert: {
              id: 'heat_fbi',
              category: 'security',
              severity: 'danger',
              priority: 'high',
              toneHint: 'red',
              titleAr: 'إنذار',
              titleEn: 'FBI Alert',
              detailAr: 'تفاصيل',
              detailEn: 'Details',
              route: 'heat_modal',
            },
          },
        ]}
        lang="en"
        onNavigate={noop}
        onDismiss={noop}
        onMuteAll={noop}
      />
    );
    expect(alertHtml).toContain('data-drag-handle="true"');
    expect(alertHtml).toContain('Drag to move');

    const milestoneHtml = renderToStaticMarkup(
      <TacticalMilestoneBanner
        toast={{
          id: 1,
          tone: 'amber',
          icon: 'crown',
          titleAr: 'ترقية',
          titleEn: 'Rank Up',
          subAr: 'تفاصيل',
          subEn: 'Details',
        }}
        lang="en"
        onNavigateTab={noop}
        onDismiss={noop}
      />
    );
    expect(milestoneHtml).toContain('data-drag-handle="true"');

    const gameOverHtml = renderToStaticMarkup(
      <GameOverModal
        state={{ ...base, gameOver: true, victory: true, endReasonAr: 'فوز', endReasonEn: 'Win' }}
        lang="en"
        myActorId="player"
        isOnline={false}
        onContinueEndless={noop}
        onRestartOrLeave={noop}
      />
    );
    expect(gameOverHtml).toContain('data-drag-handle="true"');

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
    expect(confirmHtml).toContain('data-drag-handle="true"');
  });
});
