import React, { useId } from 'react';
import { MAX_RANK, MIN_RANK } from '../data/reputation';

interface Props {
  rank: number;
  isSnitch?: boolean;
  size?: number;
  className?: string;
}

/**
 * Custom hand-crafted vector Rank Insignias (R1 Nobody -> R10 Shadow Sovereign)
 * plus a fractured Snitch override crest. Uses React useId() so gradients never collide.
 */
export const RankEmblem: React.FC<Props> = ({
  rank,
  isSnitch = false,
  size = 18,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const lvl = Math.max(MIN_RANK, Math.min(MAX_RANK, Math.floor(rank || MIN_RANK)));

  // Special Snitch / Rat Fractured Shield Emblem
  if (isSnitch) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={`shrink-0 ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`sn-${uid}`} x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fb7185" />
            <stop offset="100%" stopColor="#9f1239" />
          </linearGradient>
        </defs>
        <path
          d="M12 2.5L4.5 5.6V11.6C4.5 16.4 7.7 20.5 12 22C16.3 20.5 19.5 16.4 19.5 11.6V5.6L12 2.5Z"
          fill={`url(#sn-${uid})`}
          fillOpacity="0.22"
          stroke="#fb7185"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M13.3 5.2L10.3 11.3H13.7L10.6 18.8"
          stroke="#fda4af"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  switch (lvl) {
    // R1: Nobody — Hollow Dashed Anonymity Ring & Ghost Dot
    case 1:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="#71717a" strokeWidth="1.6" strokeDasharray="3.2 2.6" />
          <circle cx="12" cy="10.2" r="2.3" stroke="#a1a1aa" strokeWidth="1.5" />
          <path d="M8.3 16.5C9.1 14.9 10.4 14.1 12 14.1C13.6 14.1 14.9 14.9 15.7 16.5" stroke="#a1a1aa" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    // R2: Street Hustler — Brushed Bronze Single Chevron & Street Spark
    case 2:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
          <defs>
            <linearGradient id={`r2-${uid}`} x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#e7e5e4" />
              <stop offset="100%" stopColor="#a8a29e" />
            </linearGradient>
          </defs>
          <path d="M12 3.2L14.3 7.8L12 10.1L9.7 7.8L12 3.2Z" fill={`url(#r2-${uid})`} />
          <path
            d="M4.8 14.8L12 9.8L19.2 14.8V18.4L12 13.5L4.8 18.4V14.8Z"
            fill={`url(#r2-${uid})`}
            stroke="#d6d3d1"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        </svg>
      );

    // R3: Corner Boss — Emerald Twin Chevrons + Turf Diamond Crest
    case 3:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
          <defs>
            <linearGradient id={`r3-${uid}`} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6ee7b7" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
          </defs>
          <path d="M12 2.5L15 6L12 9.5L9 6L12 2.5Z" fill={`url(#r3-${uid})`} />
          <path d="M5 13L12 8.8L19 13V15.8L12 11.7L5 15.8V13Z" fill={`url(#r3-${uid})`} />
          <path d="M5 18L12 13.8L19 18V20.8L12 16.7L5 20.8V18Z" fill={`url(#r3-${uid})`} fillOpacity="0.82" />
        </svg>
      );

    // R4: Smuggler — Teal Winged Compass / Cross-Border Vector
    case 4:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
          <defs>
            <linearGradient id={`r4-${uid}`} x1="2" y1="4" x2="22" y2="20" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#5eead4" />
              <stop offset="100%" stopColor="#0d9488" />
            </linearGradient>
          </defs>
          <path d="M2.2 10.5L9.5 11.5L7.5 14.5L3.6 13.5L2.2 10.5Z" fill={`url(#r4-${uid})`} fillOpacity="0.85" />
          <path d="M21.8 10.5L14.5 11.5L16.5 14.5L20.4 13.5L21.8 10.5Z" fill={`url(#r4-${uid})`} fillOpacity="0.85" />
          <path d="M12 2.5L15.6 12L12 21.5L8.4 12L12 2.5Z" fill={`url(#r4-${uid})`} stroke="#99f6e4" strokeWidth="1" strokeLinejoin="round" />
          <circle cx="12" cy="12" r="2" fill="#042f2e" stroke="#99f6e4" strokeWidth="1" />
        </svg>
      );

    // R5: Syndicate Broker — Sky Blue Balanced Ledger Scales & Jewel
    case 5:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
          <defs>
            <linearGradient id={`r5-${uid}`} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7dd3fc" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
          </defs>
          <path d="M12 3V19M7.5 20H16.5M5 7.5H19" stroke={`url(#r5-${uid})`} strokeWidth="1.7" strokeLinecap="round" />
          <path d="M5 7.5L2.8 13.5H7.2L5 7.5Z" fill={`url(#r5-${uid})`} fillOpacity="0.35" stroke="#7dd3fc" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M19 7.5L16.8 13.5H21.2L19 7.5Z" fill={`url(#r5-${uid})`} fillOpacity="0.35" stroke="#7dd3fc" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M12 4.5L14.2 7.5L12 10.5L9.8 7.5L12 4.5Z" fill="#e0f2fe" />
        </svg>
      );

    // R6: Capo — Royal Indigo Armored Shield with Triple Command Bars & Star
    case 6:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
          <defs>
            <linearGradient id={`r6-${uid}`} x1="4" y1="2" x2="20" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#a5b4fc" />
              <stop offset="100%" stopColor="#4338ca" />
            </linearGradient>
          </defs>
          <path
            d="M12 2.4L4.6 5.4V11.8C4.6 16.5 7.8 20.4 12 22C16.2 20.4 19.4 16.5 19.4 11.8V5.4L12 2.4Z"
            fill={`url(#r6-${uid})`}
            fillOpacity="0.28"
            stroke={`url(#r6-${uid})`}
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M12 5.4L13 7.6L15.4 7.9L13.6 9.5L14.1 11.8L12 10.6L9.9 11.8L10.4 9.5L8.6 7.9L11 7.6L12 5.4Z" fill="#c7d2fe" />
          <path d="M8.5 14.5L12 16.6L15.5 14.5M9.5 17.5L12 19L14.5 17.5" stroke="#a5b4fc" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    // R7: Cartel Boss — Amethyst Laurel-Flanked Hex Crest & Star
    case 7:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
          <defs>
            <linearGradient id={`r7-${uid}`} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#e879f9" />
              <stop offset="50%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#6b21a8" />
            </linearGradient>
          </defs>
          <path
            d="M12 2.5L19.5 6.8V15.4L12 19.7L4.5 15.4V6.8L12 2.5Z"
            fill={`url(#r7-${uid})`}
            fillOpacity="0.25"
            stroke={`url(#r7-${uid})`}
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M12 5.8L13.7 9.5L17.6 10L14.7 12.6L15.5 16.5L12 14.5L8.5 16.5L9.3 12.6L6.4 10L10.3 9.5L12 5.8Z"
            fill={`url(#r7-${uid})`}
            stroke="#f5d0fe"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          <path d="M6.5 19.2C8.2 21 10 21.8 12 22C14 21.8 15.8 21 17.5 19.2" stroke="#d8b4fe" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );

    // R8: Kingpin — Molten Gold Spiked Crown over Cut Vault Diamond
    case 8:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
          <defs>
            <linearGradient id={`r8-${uid}`} x1="2" y1="3" x2="22" y2="21" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="55%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <path
            d="M3.5 13.5L5.2 6.2L9.5 10L12 4.2L14.5 10L18.8 6.2L20.5 13.5H3.5Z"
            fill={`url(#r8-${uid})`}
            stroke="#fef3c7"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <rect x="4.5" y="14.8" width="15" height="2.4" rx="1" fill={`url(#r8-${uid})`} />
          <path d="M12 17.8L15.2 20L12 22.2L8.8 20L12 17.8Z" fill="#fde68a" />
        </svg>
      );

    // R9: Don — Burnished Sovereign Signet Crest (Laurel Wreath + Imperial Crown)
    case 9:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
          <defs>
            <linearGradient id={`r9-${uid}`} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fed7aa" />
              <stop offset="45%" stopColor="#fb923c" />
              <stop offset="100%" stopColor="#c2410c" />
            </linearGradient>
          </defs>
          {/* Laurel Wreath */}
          <path d="M6.8 6.8C4 9.5 3.6 14.5 6.4 18C7.8 19.7 9.8 20.8 12 21.2C14.2 20.8 16.2 19.7 17.6 18C20.4 14.5 20 9.5 17.2 6.8" stroke={`url(#r9-${uid})`} strokeWidth="1.9" strokeLinecap="round" />
          <path d="M4.2 11.8L2.6 11M4.8 15.2L3.2 15.6M19.8 11.8L21.4 11M19.2 15.2L20.8 15.6" stroke="#fdba74" strokeWidth="1.3" strokeLinecap="round" />
          {/* Inner Sovereign Crown + Signet Gem */}
          <path d="M7.5 14.2L8.6 8.6L11 11L12 7L13 11L15.4 8.6L16.5 14.2H7.5Z" fill={`url(#r9-${uid})`} stroke="#ffedd5" strokeWidth="0.8" strokeLinejoin="round" />
          <circle cx="12" cy="16.8" r="1.7" fill="#ffedd5" />
        </svg>
      );

    // R10: Shadow Sovereign — Crimson-Gold Apex Starburst + Sovereign Eye of the Ledger
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`shrink-0 ${className}`} aria-hidden="true">
          <defs>
            <linearGradient id={`r10-${uid}`} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="50%" stopColor="#f43f5e" />
              <stop offset="100%" stopColor="#9f1239" />
            </linearGradient>
          </defs>
          {/* 8-Point Apex Starburst */}
          <path
            d="M12 1.8L14.5 6.4L19.6 5.2L18 10.2L22.2 13L17.4 15.2L18.2 20.4L13.3 18.6L12 22.4L10.7 18.6L5.8 20.4L6.6 15.2L1.8 13L6 10.2L4.4 5.2L9.5 6.4L12 1.8Z"
            fill={`url(#r10-${uid})`}
            fillOpacity="0.28"
            stroke={`url(#r10-${uid})`}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {/* All-Seeing Sovereign Eye */}
          <path
            d="M6.2 12.2C7.8 9.7 9.8 8.6 12 8.6C14.2 8.6 16.2 9.7 17.8 12.2C16.2 14.7 14.2 15.8 12 15.8C9.8 15.8 7.8 14.7 6.2 12.2Z"
            fill="#18181b"
            stroke="#fda4af"
            strokeWidth="1.2"
          />
          <circle cx="12" cy="12.2" r="2.1" fill="#fde047" />
          <circle cx="12" cy="12.2" r="0.9" fill="#881337" />
        </svg>
      );
  }
};
