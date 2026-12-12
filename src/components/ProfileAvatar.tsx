import React from 'react';
import { AVATAR_MAP, FRAME_MAP } from '../data/profileCatalog';

interface ProfileAvatarProps {
  avatarId: string;
  frameId: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-8 h-8 rounded-lg',
  sm: 'w-9 h-9 rounded-lg',
  md: 'w-14 h-14 rounded-xl',
  lg: 'w-20 h-20 rounded-2xl',
};

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  avatarId,
  frameId,
  size = 'md',
  className = '',
}) => {
  const avatar = AVATAR_MAP[avatarId] || AVATAR_MAP.noir_fedora;
  const frame = FRAME_MAP[frameId] || FRAME_MAP.obsidian_matte;
  const c1 = avatar.accentHex;
  const c2 = avatar.secondaryHex;

  return (
    <div
      data-profile-frame={frame.id}
      data-profile-avatar={avatar.id}
      className={`relative inline-flex items-center justify-center overflow-hidden border bg-zinc-950 shrink-0 ${SIZE_MAP[size]} ${frame.ringClass} ${className}`}
      style={{
        backgroundImage: `radial-gradient(circle at 30% 20%, ${c1}26 0%, ${c2}55 58%, #09090f 100%)`,
      }}
    >
      <svg viewBox="0 0 64 64" className="w-full h-full p-1.5" fill="none" aria-hidden="true">
        {avatar.id === 'noir_fedora' || avatar.id === 'velvet_don' ? (
          <>
            <path d="M12 29C22 25 42 25 52 29L46 31C38 29 26 29 18 31L12 29Z" fill={c1} />
            <path d="M21 26L25 14H39L43 26" stroke={c1} strokeWidth="2.4" strokeLinejoin="round" />
            <circle cx="32" cy="36" r="7.5" stroke="#f4f4f5" strokeWidth="2" opacity="0.9" />
            <path d="M17 55C19 46 25 43 32 43C39 43 45 46 47 55" stroke={c1} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M29 44L32 52L35 44" stroke="#f4f4f5" strokeWidth="1.6" />
          </>
        ) : avatar.id === 'shadow_syndicate' || avatar.id === 'hologram_architect' ? (
          <>
            <polygon points="32,8 52,20 52,44 32,56 12,44 12,20" stroke={c1} strokeWidth="2" />
            <polygon points="32,16 44,23 44,41 32,48 20,41 20,23" stroke={c1} strokeWidth="1.4" opacity="0.55" />
            <circle cx="26" cy="31" r="2.2" fill={c1} />
            <circle cx="38" cy="31" r="2.2" fill={c1} />
            <path d="M25 39H39" stroke="#f4f4f5" strokeWidth="2" strokeLinecap="round" />
          </>
        ) : avatar.id === 'crimson_ledger' ? (
          <>
            <rect x="16" y="11" width="32" height="42" rx="4" stroke={c1} strokeWidth="2.2" />
            <line x1="22" y1="22" x2="42" y2="22" stroke="#f4f4f5" strokeWidth="2" strokeLinecap="round" />
            <line x1="22" y1="30" x2="38" y2="30" stroke={c1} strokeWidth="2" strokeLinecap="round" />
            <line x1="22" y1="38" x2="34" y2="38" stroke="#f4f4f5" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
            <circle cx="43" cy="43" r="6" fill="#09090f" stroke={c1} strokeWidth="2" />
            <path d="M43 40V46M40 43H46" stroke={c1} strokeWidth="1.8" strokeLinecap="round" />
          </>
        ) : avatar.id === 'cyber_skull' ? (
          <>
            <path d="M20 34C20 21 25 14 32 14C39 14 44 21 44 34C44 40 40 44 38 46V51H26V46C24 44 20 40 20 34Z" stroke={c1} strokeWidth="2.2" />
            <rect x="24" y="28" width="6" height="4.5" rx="1.5" fill={c1} />
            <rect x="34" y="28" width="6" height="4.5" rx="1.5" fill={c1} />
            <path d="M30 46V51M34 46V51" stroke="#f4f4f5" strokeWidth="1.6" />
          </>
        ) : avatar.id === 'ironman_crest' ? (
          <>
            <path d="M32 10L50 18V33C50 44 42 52 32 56C22 52 14 44 14 33V18L32 10Z" stroke={c1} strokeWidth="2.4" />
            <path d="M24 33L30 39L41 26" stroke="#f4f4f5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </>
        ) : avatar.id === 'godfather_crown' || avatar.id === 'blood_emperor' ? (
          <>
            <path d="M12 44L16 22L26 32L32 16L38 32L48 22L52 44H12Z" stroke={c1} strokeWidth="2.4" strokeLinejoin="round" />
            <line x1="14" y1="50" x2="50" y2="50" stroke="#f4f4f5" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="32" cy="14" r="2.2" fill={c1} />
            <circle cx="16" cy="20" r="1.8" fill={c1} />
            <circle cx="48" cy="20" r="1.8" fill={c1} />
          </>
        ) : (
          <>
            <circle cx="32" cy="32" r="21" stroke={c1} strokeWidth="2.2" />
            <path d="M22 25L32 17L42 25L38 43H26L22 25Z" stroke="#f4f4f5" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="32" cy="31" r="4" fill={c1} />
          </>
        )}
      </svg>
    </div>
  );
};
