import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GAME_UPDATES } from '../../data/updates';
import {
  computeOperationalAlerts,
  getAlertVisualTier,
} from '../../engine/alerts';
import { issuePlayerLoan } from '../../engine/bankingOverhaul';
import {
  postGlobalBulkListing,
  processDailyGlobalBulkTick,
} from '../../engine/bulkMarket';
import { openOrUpgradeStashHouse } from '../../engine/economy';
import { createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import { createSovereignV2Preset } from '../../tutorial/presets';
import { BankFrontTab } from '../BankFrontTab';
import { CouncilTab } from '../CouncilTab';
import { LawEnforcementTab } from '../LawEnforcementTab';
import { TopBar } from '../TopBar';

const noop = () => {};

describe('v2.6.0 — Ironclad Notifications 2.0 (4-Color Priorities, Precision Deep-Links & Go-Dark Bulk Shield)', () => {
  it('1. Enforces strict Red -> Popup channel, emits Loan Default & Bank Lien alerts, and routes Moles to Agencies', () => {
    const base = createInitialState('endless', 26001, 'medium');
    const funded = issuePlayerLoan(
      { ...base, dirtyCash: 100_000 },
      'crew',
      50_000,
      7,
      20
    );
    const contract = funded.bank.lendingContracts![0];
    const stressed: GameState = {
      ...funded,
      heat: 82,
      bank: {
        ...funded.bank,
        bankLienAmount: 15_000,
        lendingContracts: [{ ...contract, status: 'defaulted' }],
      },
      wanted: {
        ...funded.wanted!,
        compromisedOfficials: [
          {
            agency: 'fbi',
            strength: 0.55,
            untilDay: funded.day + 10,
            exposure: 82,
            codenameAr: 'العميل «المسمار»',
            codenameEn: 'Agent "Ironpin"',
            savesCount: 2,
          },
        ],
      },
    };

    const alerts = computeOperationalAlerts(stressed, 'player');
    const redAlerts = alerts.filter((a) => getAlertVisualTier(a) === 'red');
    expect(redAlerts.length).toBeGreaterThanOrEqual(4);

    // Every single RED alert MUST enforce channel='popup' & notifyToast=true!
    for (const r of redAlerts) {
      expect(r.channel).toBe('popup');
      expect(r.notifyToast).toBe(true);
    }

    const loanDef = alerts.find((a) => a.id === `loan_defaulted_${contract.id}`);
    expect(loanDef).toBeDefined();
    expect(loanDef!.route).toBe('bank');
    expect(loanDef!.focusEntityId).toBe('bank-lending-desk');

    const lienAl = alerts.find((a) => a.id === 'bank_lien_active');
    expect(lienAl).toBeDefined();
    expect(lienAl!.focusEntityId).toBe('bank-credit-card');

    const moleAl = alerts.find((a) => a.id === 'mole_exposure_high_fbi');
    expect(moleAl).toBeDefined();
    expect(moleAl!.route).toBe('law');
    expect(moleAl!.subView).toBe('agencies');
    expect(moleAl!.focusEntityId).toBe('mole-fbi');
  });

  it('2. Commission Petition alert is Orange and targets exact council-petition div anchor inside CouncilTab', () => {
    const preset = createSovereignV2Preset();
    const alerts = computeOperationalAlerts(preset, 'player');
    const petAlert = alerts.find((a) => a.id.startsWith('petition_'));
    expect(petAlert).toBeDefined();
    expect(getAlertVisualTier(petAlert!)).toBe('orange');
    expect(petAlert!.route).toBe('council');
    expect(petAlert!.subView).toBe('rising');
    expect(petAlert!.focusEntityId).toBe('council-petition');

    const councilHtml = renderToStaticMarkup(
      <CouncilTab
        state={preset}
        lang="en"
        myActorId="player"
        onLobby={noop}
        onDecree={noop}
        onVotePetition={noop}
      />
    );
    expect(councilHtml).toContain('data-alert-focus="council-petition"');
    expect(councilHtml).toContain('data-alert-focus="council-header"');
    expect(councilHtml).toContain('data-alert-focus="council-families"');
  });

  it('3. BankFrontTab & LawEnforcementTab expose exact data-alert-focus anchors for direct div scrolling', () => {
    const base = createInitialState('endless', 26003, 'medium');
    const bankHtml = renderToStaticMarkup(
      <BankFrontTab
        state={base}
        lang="en"
        onLaunder={noop}
        onUpgradeFront={noop}
        onDowngradeFront={noop}
        onUpgradeCargo={noop}
        onDowngradeCargo={noop}
        onDepositChecking={noop}
        onWithdrawChecking={noop}
        onIssuePlayerLoan={noop}
        onResolveDefaultedLoan={noop}
        onUnlockOffshore={noop}
        onDepositOffshore={noop}
        onWithdrawOffshore={noop}
        onEmergencyLoan={noop}
        onStreetHustle={noop}
      />
    );
    expect(bankHtml).toContain('data-alert-focus="bank-front-launder"');
    expect(bankHtml).toContain('data-alert-focus="bank-emergency-loan"');
    expect(bankHtml).toContain('data-alert-focus="bank-credit-card"');
    expect(bankHtml).toContain('data-alert-focus="bank-lending-desk"');

    const withMole: GameState = {
      ...base,
      wanted: {
        ...base.wanted!,
        compromisedOfficials: [
          { agency: 'fbi', strength: 0.55, untilDay: base.day + 10, exposure: 40 },
        ],
      },
    };
    const lawHtml = renderToStaticMarkup(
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
    expect(lawHtml).toContain('data-alert-focus="law-dossier"');
    expect(lawHtml).toContain('data-alert-focus="law-moles"');
    expect(lawHtml).toContain('data-alert-focus="mole-fbi"');
  });

  it('4. Cartel Bulk pauses expiry during Go Dark, logs city name on expiry return & bridges into Alerts + Updates v2.6.0', () => {
    const base = createInitialState('endless', 26004, 'medium');
    let s: GameState = openOrUpgradeStashHouse({
      ...base,
      day: 20,
      dirtyCash: 200_000,
      reputation: { ...base.reputation!, rank: 5, rp: 1500 },
      inventory: { weed: { qty: 40, avgCost: 45, purity: 1 } },
    });
    s = postGlobalBulkListing(s, 'weed', 30, 'market', false, 'player', 'أنت', 'You', {
      side: 'sell',
      customUnitPrice: 90_000,
    });
    const origExp = s.bulkMarket!.globalListings![0].expiresDay;

    // During Go Dark (pausePlayerSales=true), expiresDay extends +1 instead of burning away!
    const afterGoDark = processDailyGlobalBulkTick({ ...s, day: s.day + 1 }, 'player', true);
    expect(afterGoDark.bulkMarket!.globalListings!.length).toBe(1);
    expect(afterGoDark.bulkMarket!.globalListings![0].expiresDay).toBe(origExp + 1);

    // One day before expiry -> triggers orange bulk_order_expiring alert!
    const nearExpAlerts = computeOperationalAlerts(
      { ...afterGoDark, day: origExp },
      'player'
    );
    expect(nearExpAlerts.some((a) => a.id.startsWith('bulk_order_expiring_'))).toBe(true);

    // On expiry -> cargo returns safely to origin Stash + records bulk_order_returned in Ledger -> surfaced in Alerts!
    const expired = processDailyGlobalBulkTick(
      { ...afterGoDark, day: origExp + 1 },
      'player',
      false
    );
    expect(expired.bulkMarket!.globalListings!.length).toBe(0);
    expect(expired.stashHouses![s.cityId].items.weed.qty).toBe(30);
    expect(expired.ledger!.entries.some((e) => e.kind === 'bulk_order_returned')).toBe(true);

    const postExpAlerts = computeOperationalAlerts(expired, 'player');
    expect(postExpAlerts.some((a) => a.id.startsWith('recent_led-'))).toBe(true);

    // TopBar renders cleanly & latest version is v2.6.0
    const topHtml = renderToStaticMarkup(
      <TopBar
        state={expired}
        lang="en"
        myActorId="player"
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
    expect(topHtml).toContain('BLACK LEDGER');
    expect(GAME_UPDATES.some((u) => u.version === 'v2.6.0')).toBe(true);
  });
});
