// Icons, the logo and the sieve mascot, drawn inline so the app loads nothing from elsewhere.
import type { ReactNode } from "react";

interface IconProps {
  size?: number;
}

function Icon({ size = 18, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const PlusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);

export const ArrowIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 17 17 7M8 7h9v9" />
  </Icon>
);

export const CloseIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
);

export const CheckIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

export const ChevronLeft = (p: IconProps) => (
  <Icon {...p}>
    <path d="m15 6-6 6 6 6" />
  </Icon>
);

export const ChevronRight = (p: IconProps) => (
  <Icon {...p}>
    <path d="m9 6 6 6-6 6" />
  </Icon>
);

export const LockIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="3" />
    <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
  </Icon>
);

export const ShieldIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3 5 6v5.5c0 4.4 3 8 7 9.5 4-1.5 7-5.1 7-9.5V6l-7-3Z" />
    <path d="m9 12 2.2 2.2L15.5 10" />
  </Icon>
);

export const FileIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
    <path d="M14 3v5h5M9 13h6M9 17h4" />
  </Icon>
);

/** A screen of dots with one row let through as a bar. */
export function Logo() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
      <rect width="34" height="34" rx="11" fill="var(--blue)" />
      <g fill="#fff" opacity="0.55">
        {[10, 17, 24].map((x) => (
          <g key={x}>
            <circle cx={x} cy={9.5} r={1.9} />
            <circle cx={x} cy={24.5} r={1.9} />
          </g>
        ))}
      </g>
      <rect x="7" y="14.75" width="20" height="4.5" rx="2.25" fill="var(--sun)" />
    </svg>
  );
}

/** A hand-drawn squiggle for decoration. */
export function Squiggle({ color = "var(--coral)", width = 46 }: { color?: string; width?: number }) {
  return (
    <svg width={width} height={width / 3.2} viewBox="0 0 46 14" fill="none" aria-hidden="true">
      <path
        d="M2 9c4-6 7-6 10 0s6 6 10 0 7-6 10 0 6 6 10 0"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

const FALLING = [
  { x: 64, color: "var(--coral)", delay: 0 },
  { x: 84, color: "var(--blue)", delay: 0.45 },
  { x: 104, color: "var(--sun)", delay: 0.9 },
  { x: 124, color: "var(--mint)", delay: 1.35 },
  { x: 144, color: "var(--lilac)", delay: 0.2 },
];

/**
 * The mascot: a sieve that lets the transaction rows through and keeps everything else.
 * With `busy`, rows keep dropping through it.
 */
export function Sieve({ busy = false, size = 200 }: { busy?: boolean; size?: number }) {
  return (
    <svg
      className={busy ? "sieve busy" : "sieve"}
      width={size}
      height={size * 0.8}
      viewBox="0 0 208 166"
      aria-hidden="true"
    >
      {/* paper going in */}
      <g className="sieve-paper">
        <rect x="70" y="4" width="68" height="48" rx="8" fill="#fff" stroke="var(--ink)" strokeWidth="2.5" />
        <path d="M82 18h44M82 28h30M82 38h38" stroke="var(--line-strong)" strokeWidth="3" strokeLinecap="round" />
      </g>
      {/* handle */}
      <path d="M176 62h22" stroke="var(--ink)" strokeWidth="7" strokeLinecap="round" />
      {/* bowl */}
      <path
        d="M30 56h148c0 34-30 58-74 58S30 90 30 56Z"
        fill="var(--wash)"
        stroke="var(--ink)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <rect x="24" y="50" width="160" height="12" rx="6" fill="var(--blue)" stroke="var(--ink)" strokeWidth="2.5" />
      <g fill="var(--ink)" opacity="0.35">
        {[
          [62, 74],
          [82, 74],
          [104, 74],
          [126, 74],
          [146, 74],
          [74, 90],
          [94, 90],
          [114, 90],
          [134, 90],
          [88, 104],
          [120, 104],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="2.6" />
        ))}
      </g>
      {/* rows that made it through */}
      <g className="sieve-drops">
        {FALLING.map((drop) => (
          <rect
            key={drop.x}
            x={drop.x - 7}
            y={122}
            width={14}
            height={6}
            rx={3}
            fill={drop.color}
            style={{ animationDelay: `${drop.delay}s` }}
          />
        ))}
      </g>
      {/* decoration */}
      <circle cx="22" cy="22" r="5" fill="none" stroke="var(--coral)" strokeWidth="2.4" />
      <circle cx="190" cy="30" r="4" fill="var(--sun)" />
      <circle cx="12" cy="120" r="3.5" fill="var(--blue)" />
      <path
        d="M168 132c3-4 6-4 8 0s5 4 8 0"
        stroke="var(--lilac)"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
