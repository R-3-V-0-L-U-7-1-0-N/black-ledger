import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  isDeleteConfirmationValid,
  mergeCloudWithLocalProfile,
} from '../../utils/cloudProfileService';
import { createDefaultProfile } from '../../utils/profileManager';
import { ProfileModal } from '../ProfileModal';

const noop = () => {};

describe('v3.1.0 — Supabase Cloud Auth, Hybrid Login & Safe Delete Confirmation', () => {
  it('1. Enforces strict "delete" typed confirmation (case-insensitive, trimmed)', () => {
    expect(isDeleteConfirmationValid('')).toBe(false);
    expect(isDeleteConfirmationValid('del')).toBe(false);
    expect(isDeleteConfirmationValid('confirm')).toBe(false);
    expect(isDeleteConfirmationValid('delete')).toBe(true);
    expect(isDeleteConfirmationValid('DELETE')).toBe(true);
    expect(isDeleteConfirmationValid('  Delete  ')).toBe(true);
  });

  it('2. Merges cloud & local profiles non-destructively (keeps highest career, union achievements & entitlements)', () => {
    const local = createDefaultProfile(1_700_000_000_000);
    local.career.peakNetWorth = 2_000_000;
    local.unlockedAchievements.first_million = { unlockedAt: 1_700_000_000_000, runDay: 15 };

    const merged = mergeCloudWithLocalProfile(
      local,
      {
        id: 'user-123',
        username: 'el_patron',
        career: { peakNetWorth: 500_000, longestDaysSurvived: 120, highestRank: 6, careerXp: 1500 },
        unlocked_achievements: {
          debt_free: { unlockedAt: 1_700_000_000_100, runDay: 5 },
        },
        sync_version: 2,
      },
      ['bl_avatar_obsidian_kingpin'],
      'google'
    );

    expect(merged.accountMode).toBe('linked');
    expect(merged.username).toBe('el_patron');
    expect(merged.career.peakNetWorth).toBe(2_000_000);
    expect(merged.career.longestDaysSurvived).toBe(120);
    expect(merged.career.highestRank).toBe(6);
    expect(merged.unlockedAchievements.first_million).toBeDefined();
    expect(merged.unlockedAchievements.debt_free).toBeDefined();
    expect(merged.entitlements).toContain('bl_avatar_obsidian_kingpin');
  });

  it('3. Renders ProfileModal Account tab with Google, Discord, @Username/Password & Delete Account controls', () => {
    const profile = { ...createDefaultProfile(), characterName: 'El Patron' };

    const html = renderToStaticMarkup(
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

    expect(html).toContain('data-cloud-auth-box="true"');
    expect(html).toContain('data-oauth-google-btn="true"');
    expect(html).toContain('data-oauth-discord-btn="true"');
    expect(html).toContain('data-auth-username-input="true"');
    expect(html).toContain('data-auth-password-input="true"');
    expect(html).toContain('data-profile-username-input="true"');
    expect(html).toContain('data-delete-profile-btn="true"');
    expect(html).toContain('Identity');
    expect(html).not.toContain('Identity &amp; Cosmetics');
  });
});
