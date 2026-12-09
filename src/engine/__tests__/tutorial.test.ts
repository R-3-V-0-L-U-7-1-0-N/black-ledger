import { describe, expect, it } from 'vitest';
import {
  TUTORIAL_CHAPTERS,
  TUTORIAL_CHAPTER_MAP,
  TOTAL_TUTORIAL_STEPS,
} from '../../tutorial/curriculum';
import {
  createDefaultTutorialProgress,
  markTutorialChapterDone,
  markTutorialStepDone,
} from '../../tutorial/storage';
import {
  advanceDays,
  buyCommodity,
  gangAction,
  launderMoney,
  sellCommodity,
  upgradeFront,
} from '../turnProcessor';
import { depositOffshore } from '../bank';
import { takeBankCreditLoan } from '../bankingOverhaul';
import { activateGoDark } from '../heatOps';
import { resolveRaidChoice } from '../combat';
import { postGlobalBulkListing } from '../bulkMarket';
import { openOrUpgradeStashHouse, setStashItemRules } from '../economy';
import { buildAsset } from '../assets';
import { issueExpandedCouncilDecree, lobbyRival } from '../council';
import { voteOnMembershipPetition } from '../syndicates';
import { raidRivalFacility } from '../warfare';

function hasAnyNan(obj: unknown): boolean {
  if (typeof obj === 'number') return !Number.isFinite(obj);
  if (Array.isArray(obj)) return obj.some(hasAnyNan);
  if (obj && typeof obj === 'object') return Object.values(obj).some(hasAnyNan);
  return false;
}

describe('Interactive Tutorial Mode (Beginner -> Master) Integrity Suite', () => {
  it('defines 5 structured chapters totaling 40 unique bilingual steps with valid NaN-free presets', () => {
    expect(TUTORIAL_CHAPTERS.length).toBe(5);
    expect(TOTAL_TUTORIAL_STEPS).toBe(40);

    const seenStepIds = new Set<string>();
    for (const ch of TUTORIAL_CHAPTERS) {
      expect(ch.steps.length).toBe(8);
      const preset = ch.createPreset();
      expect(hasAnyNan(preset)).toBe(false);
      expect(preset.gameOver).toBe(false);

      for (const step of ch.steps) {
        expect(seenStepIds.has(step.id)).toBe(false);
        seenStepIds.add(step.id);
        expect(step.chapterId).toBe(ch.id);
        expect(step.titleAr.length).toBeGreaterThan(2);
        expect(step.titleEn.length).toBeGreaterThan(2);
        expect(step.bodyAr.length).toBeGreaterThan(10);
        expect(step.bodyEn.length).toBeGreaterThan(10);
        expect(step.target.length).toBeGreaterThan(2);
        if (step.mode === 'action') {
          expect(typeof step.isCompleted).toBe('function');
        }
      }
    }
  });

  it('Chapter 1 (Beginner) action predicates succeed end-to-end on the real engine', () => {
    const ch = TUTORIAL_CHAPTER_MAP.beginner;
    let s = ch.createPreset();
    const ui = { activeTab: 'market' as const, openModal: null };

    const sBuyStep = ch.steps[1];
    const afterBuy = buyCommodity(s, 'weed', 5);
    expect(sBuyStep.isCompleted!(afterBuy, s, ui)).toBe(true);
    s = afterBuy;

    const sTravel = ch.steps[4];
    const inManhattan = advanceDays(s, 1, 'manhattan');
    expect(sTravel.isCompleted!(inManhattan, s, { activeTab: 'travel', openModal: null })).toBe(true);
    s = inManhattan;

    const sSell = ch.steps[5];
    const afterSell = sellCommodity(s, 'weed', 5);
    expect(sSell.isCompleted!(afterSell, s, ui)).toBe(true);
    s = afterSell;

    const sAdv = ch.steps[6];
    const nextDay = advanceDays(s, 1);
    expect(sAdv.isCompleted!(nextDay, s, ui)).toBe(true);
  });

  it('Chapter 2 (Operator) action predicates succeed: Front upgrade, launder, CD, Go Dark & guided Police Raid', () => {
    const ch = TUTORIAL_CHAPTER_MAP.operator;
    let s = ch.createPreset();
    const ui = { activeTab: 'bank' as const, openModal: null };

    const afterFront = upgradeFront(s);
    expect(ch.steps[1].isCompleted!(afterFront, s, ui)).toBe(true);
    s = afterFront;

    const afterLaunder = launderMoney(s, 5_000);
    expect(ch.steps[2].isCompleted!(afterLaunder, s, ui)).toBe(true);
    s = afterLaunder;

    const afterCredit = takeBankCreditLoan(s, 5_000, 15);
    expect(ch.steps[3].isCompleted!(afterCredit, s, ui)).toBe(true);
    s = afterCredit;

    const afterGoDark = activateGoDark(s, 'player');
    expect(ch.steps[5].isCompleted!(afterGoDark, s, { activeTab: 'bank', openModal: 'heat' })).toBe(true);
    s = afterGoDark;

    const raidStep = ch.steps[6];
    const withRaid = raidStep.onEnterState!(s);
    expect(withRaid.activeRaid).not.toBeNull();
    expect(withRaid.activeRaid?.agency).toBe('police');
    const resolved = resolveRaidChoice(withRaid, 'bribe', 'player', false).nextState;
    if (!resolved.activeTrial) {
      expect(raidStep.isCompleted!(resolved, withRaid, { activeTab: 'bank', openModal: null })).toBe(true);
    }
  });

  it('Chapter 3 (Syndicate) & Chapter 4 (Master) presets satisfy all high-tier action predicates', () => {
    const syn = TUTORIAL_CHAPTER_MAP.syndicate;
    let s3 = syn.createPreset();
    const hired = gangAction(s3, 'hire_combat:soldiers', 'player');
    expect(syn.steps[1].isCompleted!(hired, s3, { activeTab: 'gang', openModal: null })).toBe(true);
    s3 = hired;

    const armed = gangAction(
      gangAction(s3, 'buy_weapon:pistol_9mm', 'player'),
      'restock_ammo:pistol_9mm',
      'player'
    );
    expect(syn.steps[2].isCompleted!(armed, s3, { activeTab: 'gang', openModal: null })).toBe(true);
    s3 = armed;

    const stashed = openOrUpgradeStashHouse(s3);
    expect(syn.steps[3].isCompleted!(stashed, s3, { activeTab: 'market', openModal: null })).toBe(true);
    s3 = stashed;

    const built = buildAsset(s3, 'synthetic_lab', 'bronx');
    expect(syn.steps[5].isCompleted!(built, s3, { activeTab: 'assets', openModal: null })).toBe(true);
    s3 = built;

    const flew = advanceDays(s3, 1, 'miami', true);
    expect(syn.steps[6].isCompleted!(flew, s3, { activeTab: 'travel', openModal: null })).toBe(true);

    const mas = TUTORIAL_CHAPTER_MAP.master;
    let s4 = mas.createPreset();
    const wired = depositOffshore(s4, 10_000);
    expect(mas.steps[1].isCompleted!(wired, s4, { activeTab: 'bank', openModal: null })).toBe(true);
    s4 = wired;

    const listed = postGlobalBulkListing(
      s4,
      'cocaine',
      25,
      'market',
      false,
      'player',
      'أنت (كارتيل)',
      'You (Cartel)',
      { side: 'sell', customUnitPrice: 2_800 }
    );
    expect(mas.steps[2].isCompleted!(listed, s4, { activeTab: 'market', openModal: null })).toBe(true);
    s4 = listed;

    const lobbied = lobbyRival(s4, s4.rivals[0].id, 'player');
    expect(mas.steps[4].isCompleted!(lobbied, s4, { activeTab: 'council', openModal: null })).toBe(true);

    // Chapter 5 (Sovereign 2.0) action predicates: Stash Smart Order, Petition Vote, Kinetic Raid & Council 2.0 Decree
    const sov = TUTORIAL_CHAPTER_MAP.sovereign;
    let s5 = sov.createPreset();
    const smartOrdered = setStashItemRules(s5, 'cocaine', { dripMinPrice: 2_000, autoPeakDumpPrice: 3_200 });
    expect(sov.steps[3].isCompleted!(smartOrdered, s5, { activeTab: 'market', openModal: null })).toBe(true);
    s5 = smartOrdered;

    const voted = voteOnMembershipPetition(s5, 'approve', 'player');
    expect(sov.steps[4].isCompleted!(voted, s5, { activeTab: 'council', openModal: null })).toBe(true);
    s5 = voted;

    const marcoSite = s5.syndicateWorld!.dons.marco.assets[0];
    const raided = raidRivalFacility(s5, 'marco', marcoSite.id, 'smash_grab', 'player');
    expect(sov.steps[5].isCompleted!(raided, s5, { activeTab: 'council', openModal: null })).toBe(true);
    s5 = raided;

    const decreed = issueExpandedCouncilDecree(s5, 'price_floor', { category: 'pharma' }, 'player');
    expect(sov.steps[6].isCompleted!(decreed, s5, { activeTab: 'council', openModal: null })).toBe(true);
  });

  it('progress storage helpers deduplicate steps and chapters cleanly', () => {
    let p = createDefaultTutorialProgress();
    p = markTutorialStepDone(p, 'beg-1-telemetry');
    p = markTutorialStepDone(p, 'beg-1-telemetry');
    expect(p.completedStepIds).toEqual(['beg-1-telemetry']);

    p = markTutorialChapterDone(p, 'beginner', ['beg-1-telemetry', 'beg-2-buy-cheap']);
    expect(p.completedChapterIds).toEqual(['beginner']);
    expect(p.completedStepIds.length).toBe(2);
  });
});
