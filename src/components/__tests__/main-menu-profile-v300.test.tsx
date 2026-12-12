import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AVATAR_MAP,
  PROFILE_ACHIEVEMENTS,
  PROFILE_AVATARS,
  PROFILE_TITLES,
  isCosmeticUnlocked,
} from '../../data/profileCatalog';
import { LATEST_GAME_UPDATE } from '../../data/updates';
import { createInitialState } from '../../engine/turnProcessor';
import { GameState } from '../../engine/types';
import {
  computeCareerLevel,
  createDefaultProfile,
  evaluateLiveProfileProgress,
  exportProfileJson,
  getDisplayHandle,
  getMultiplayerDefaultName,
  importProfileJson,
  sanitizeCharacterName,
  validateUsername,
} from '../../utils/profileManager';
import { GameOverModal } from '../GameOverModal';
import { MainMenu } from '../MainMenu';
import { MultiplayerModal } from '../MultiplayerModal';
import { ProfileModal } from '../ProfileModal';
import { TopBar } from '../TopBar';

const noop = () => {};

describe('v3.0.0 — Main Menu & Persistent Boss Profile (PC & Android Foundation)', () => {
  it('1. Validates unique @Username rules, blocks impersonation/reserved handles & sanitizes Character Name', () => {
    expect(validateUsername('El_Patron_99')).toMatchObject({ valid: true, normalized: 'el_patron_99' });
    expect(validateUsername('@vito_corleone')).toMatchObject({ valid: true, normalized: 'vito_corleone' });
    expect(validateUsername('ab').valid).toBe(false);
    expect(validateUsername('admin').valid).toBe(false);
    expect(validateUsername('revolutiongames').valid).toBe(false);
    expect(validateUsername('guest_12345').valid).toBe(false);
    expect(validateUsername('_bad_name').valid).toBe(false);
    expect(validateUsername('bad__name').valid).toBe(false);
    expect(validateUsername('عربي').valid).toBe(false);

    // Character Name supports Arabic & English freely while stripping unsafe markup
    expect(sanitizeCharacterName('  الدون   فيتو  ')).toBe('الدون فيتو');
    expect(sanitizeCharacterName('<script>Don</script>')).toBe('scriptDonscript');
    expect(sanitizeCharacterName('x')).toBe('The Boss');
  });

  it('2. Isolates Sandbox runs completely, awards Pure Ironman & Achievements cleanly, and round-trips portable .blprofile backups', () => {
    const base = createDefaultProfile(1_700_000_000_000);
    const richWin: GameState = {
      ...createInitialState('90d', 30001, 'hard'),
      day: 90,
      dirtyCash: 1_500_000,
      cleanCash: 600_000,
      debt: 0,
      bank: { ...createInitialState('90d', 30001, 'hard').bank, offshore: 75_000 },
      reputation: { ...createInitialState('90d', 30001, 'hard').reputation!, rank: 7, rp: 3500 },
      council: { ...createInitialState('90d', 30001, 'hard').council, godfatherId: 'player' },
      gameOver: true,
      victory: true,
    };

    // Strict Sandbox Isolation: zero achievements or Hall of Fame entries recorded when sandboxUsed=true
    const sandboxEval = evaluateLiveProfileProgress(base, richWin, {
      sandboxUsed: true,
      rewindUsed: false,
      academyCompletedCount: 0,
    });
    expect(Object.keys(sandboxEval.unlockedAchievements).length).toBe(0);
    expect(sandboxEval.hallOfFame.length).toBe(0);
    expect(sandboxEval.career.peakNetWorth).toBe(0);

    // Clean run WITH Rewind: unlocks regular achievements & Hall of Fame, but NOT Pure Ironman!
    const rewoundEval = evaluateLiveProfileProgress(base, richWin, {
      sandboxUsed: false,
      rewindUsed: true,
      academyCompletedCount: 5,
    });
    expect(rewoundEval.unlockedAchievements.first_million).toBeDefined();
    expect(rewoundEval.unlockedAchievements.godfather_chair).toBeDefined();
    expect(rewoundEval.unlockedAchievements.academy_graduate).toBeDefined();
    expect(rewoundEval.unlockedAchievements.pure_ironman_seal).toBeUndefined();
    expect(rewoundEval.hallOfFame.length).toBe(1);
    expect(rewoundEval.hallOfFame[0].pureIronman).toBe(false);

    // Clean run WITHOUT Sandbox and WITHOUT Rewind: earns Pure Ironman Certified + Ironman cosmetics!
    const pureEval = evaluateLiveProfileProgress(base, richWin, {
      sandboxUsed: false,
      rewindUsed: false,
      academyCompletedCount: 5,
    });
    expect(pureEval.unlockedAchievements.pure_ironman_seal).toBeDefined();
    expect(pureEval.career.pureIronmanRuns).toBe(1);
    expect(computeCareerLevel(pureEval.career.careerXp).level).toBeGreaterThan(1);
    expect(isCosmeticUnlocked(AVATAR_MAP.ironman_crest, pureEval.unlockedAchievements, [])).toBe(true);
    expect(isCosmeticUnlocked(AVATAR_MAP.obsidian_kingpin, pureEval.unlockedAchievements, [])).toBe(false);
    expect(
      isCosmeticUnlocked(AVATAR_MAP.obsidian_kingpin, pureEval.unlockedAchievements, [
        'bl_avatar_obsidian_kingpin',
      ])
    ).toBe(true);

    // Portable export/import preserves identity, achievements, and Hall of Fame
    const named = { ...pureEval, characterName: 'El Patron' };
    const restored = importProfileJson(exportProfileJson(named));
    expect(restored).not.toBeNull();
    expect(restored!.characterName).toBe('El Patron');
    expect(restored!.hallOfFame.length).toBe(1);
    expect(getDisplayHandle(restored!)).toBe(`@${restored!.guestTag}`);
    expect(getMultiplayerDefaultName(restored!)).toBe('El Patron');
  });

  it('3. Renders MainMenu in EN & AR with Continue Run, New Empire, Academy, Profile Card & Theme controls', () => {
    const state = createInitialState('90d', 30002, 'medium');
    const profile = { ...createDefaultProfile(), characterName: 'Don Corleone' };

    const enHtml = renderToStaticMarkup(
      <MainMenu
        localState={state}
        lang="en"
        uiTheme="classic"
        profile={profile}
        tutorialCompletedCount={2}
        hasActiveCampaign={true}
        onContinueRun={noop}
        onStartNewEmpire={noop}
        onOpenSaves={noop}
        onOpenMultiplayer={noop}
        onOpenAcademy={noop}
        onOpenProfile={noop}
        onOpenCodex={noop}
        onOpenUpdates={noop}
        onToggleTheme={noop}
        onToggleLang={noop}
        onToggleAutoResume={noop}
      />
    );
    expect(enHtml).toContain('data-main-menu="true"');
    expect(enHtml).toContain('data-menu-open-profile="true"');
    expect(enHtml).not.toContain('data-menu-profile-card="true"');
    expect(enHtml).toContain('calc(1.25rem+env(safe-area-inset-top,0px))');
    expect(enHtml).toContain('CONTINUE RUN');
    expect(enHtml).toContain('Don Corleone');
    expect(enHtml).toContain('RECOMMENDED');
    expect(enHtml).toContain('2/5');
    expect(enHtml).toContain('data-menu-online="true"');
    expect(enHtml).toContain('Soon');

    const arHtml = renderToStaticMarkup(
      <MainMenu
        localState={state}
        lang="ar"
        uiTheme="neon"
        profile={profile}
        tutorialCompletedCount={5}
        hasActiveCampaign={false}
        onContinueRun={noop}
        onStartNewEmpire={noop}
        onOpenSaves={noop}
        onOpenMultiplayer={noop}
        onOpenAcademy={noop}
        onOpenProfile={noop}
        onOpenCodex={noop}
        onOpenUpdates={noop}
        onToggleTheme={noop}
        onToggleLang={noop}
        onToggleAutoResume={noop}
      />
    );
    expect(arHtml).toContain('ابدأ اللعب الآن');
    expect(arHtml).toContain('ملف الزعيم (Profile)');
    expect(arHtml).toContain('قريبًا');

    const endedHtml = renderToStaticMarkup(
      <MainMenu
        localState={{ ...state, gameOver: true, victory: false }}
        lang="en"
        uiTheme="classic"
        profile={profile}
        tutorialCompletedCount={0}
        hasActiveCampaign={false}
        onContinueRun={noop}
        onStartNewEmpire={noop}
        onOpenSaves={noop}
        onOpenMultiplayer={noop}
        onOpenAcademy={noop}
        onOpenProfile={noop}
        onOpenCodex={noop}
        onOpenUpdates={noop}
        onToggleTheme={noop}
        onToggleLang={noop}
        onToggleAutoResume={noop}
      />
    );
    expect(endedHtml).toContain('START NEW RUN');
  });

  it('4. Renders ProfileModal (Identity/Account), TopBar, MultiplayerModal & GameOverModal cleanly with v3.0.0 Updates', () => {
    const state: GameState = {
      ...createInitialState('90d', 30003, 'medium'),
      gameOver: true,
      victory: true,
    };
    const profile = { ...createDefaultProfile(), characterName: 'Scarface' };

    const idHtml = renderToStaticMarkup(
      <ProfileModal
        open={true}
        lang="en"
        profile={profile}
        initialTab="identity"
        onClose={noop}
        onUpdateProfile={noop}
        onDeleteLocalProfile={noop}
      />
    );
    expect(idHtml).toContain('data-profile-character-input="true"');
    expect(idHtml).toContain('Scarface');
    expect(idHtml).toContain('PREMIUM');
    expect(PROFILE_AVATARS.length).toBe(10);
    expect(PROFILE_TITLES.length).toBe(10);
    expect(PROFILE_ACHIEVEMENTS.length).toBe(12);

    const accHtml = renderToStaticMarkup(
      <ProfileModal
        open={true}
        lang="en"
        profile={profile}
        initialTab="account"
        onClose={noop}
        onUpdateProfile={noop}
        onDeleteLocalProfile={noop}
      />
    );
    expect(accHtml).toContain('data-profile-username-input="true"');
    expect(accHtml).toContain('data-delete-profile-btn="true"');

    const topHtml = renderToStaticMarkup(
      <TopBar
        state={state}
        lang="en"
        myActorId="player"
        characterName="Scarface"
        profileAvatarId="noir_fedora"
        profileFrameId="noir_brass"
        onOpenProfile={noop}
        onOpenMainMenu={noop}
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
    expect(topHtml).toContain('BLACK LEDGER');
    expect(topHtml).toContain('data-hud-profile-card="desktop"');
    expect(topHtml).toContain('data-hud-profile-card="mobile"');
    expect(topHtml).toContain('Scarface');

    const mpHtml = renderToStaticMarkup(
      <MultiplayerModal
        open={true}
        lang="en"
        error=""
        defaultPlayerName="Scarface"
        onClose={noop}
        onCreateRoom={noop}
        onJoinRoom={noop}
      />
    );
    expect(mpHtml).toContain('Scarface');

    const goHtml = renderToStaticMarkup(
      <GameOverModal
        state={state}
        lang="en"
        myActorId="player"
        isOnline={false}
        profile={profile}
        pureIronman={true}
        onContinueEndless={noop}
        onRestartOrLeave={noop}
        onReturnToMainMenu={noop}
      />
    );
    expect(goHtml).toContain('Scarface');
    expect(goHtml).toContain('PURE IRONMAN');
    expect(goHtml).toContain('Return to Main Menu');
    expect(LATEST_GAME_UPDATE.version).toBe('v3.0.0');
  });
});
