/**
 * Alárinà illustration set — hand-built SVG, no stock photos.
 *
 * Two families, on purpose:
 * - `People`: generic, faceless figures for marketing, onboarding and empty states. They never
 *   stand for a real member.
 * - `AdireArt`: abstract cover art (after Yoruba adire indigo cloth) for match and conversation
 *   cards. It is derived from an opaque id, so it implies nothing about the person — no gender,
 *   skin tone or looks — and can't be mistaken for a blurred photo of them (CLAUDE.md §3.1, §6.8).
 */

const PALETTES = [
  // "Soft daylight" (2026-11-17): navy, violet, sky, lilac and mint.
  { bg: '#14213d', a: '#26365e', b: '#dbe8ff', c: '#9f93ff' },
  { bg: '#5b4bdb', a: '#4636c2', b: '#ece3ff', c: '#ffffff' },
  { bg: '#dbe8ff', a: '#bfd4ff', b: '#14213d', c: '#5b4bdb' },
  { bg: '#ece3ff', a: '#d9cbff', b: '#14213d', c: '#5b4bdb' },
  { bg: '#dff5ea', a: '#c3ead6', b: '#14213d', c: '#237a52' },
  { bg: '#26365e', a: '#14213d', b: '#dff5ea', c: '#9f93ff' },
] as const;

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

type Pattern = 'oniko' | 'stripes' | 'sun' | 'dots';
const PATTERNS: Pattern[] = ['oniko', 'stripes', 'sun', 'dots'];

/** Abstract adire-style cover. `initial` overlays a letter (only once a name is shared). */
export function AdireArt({
  seed,
  className = '',
  initial,
  rounded = true,
}: {
  seed: string;
  className?: string;
  initial?: string;
  rounded?: boolean;
}) {
  const h = hash(seed);
  const p = PALETTES[h % PALETTES.length]!;
  const pattern = PATTERNS[(h >>> 4) % PATTERNS.length]!;
  const id = `adire-${h.toString(36)}`;
  const ox = 30 + ((h >>> 8) % 60);
  const oy = 35 + ((h >>> 14) % 80);
  return (
    <svg
      viewBox="0 0 120 150"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={`${id}-clip`}>
          <rect width="120" height="150" rx={rounded ? 14 : 0} />
        </clipPath>
        <pattern id={`${id}-dots`} width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r="1.6" fill={p.b} opacity="0.35" />
        </pattern>
        <pattern id={`${id}-stripes`} width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M0 5h10" stroke={p.a} strokeWidth="3" />
        </pattern>
      </defs>
      <g clipPath={`url(#${id}-clip)`}>
        <rect width="120" height="150" fill={p.bg} />
        {pattern === 'oniko' &&
          [44, 34, 24, 14].map((r, i) => (
            <circle
              key={r}
              cx={ox}
              cy={oy}
              r={r}
              fill="none"
              stroke={i % 2 ? p.b : p.a}
              strokeWidth="5"
              opacity={i % 2 ? 0.3 : 0.9}
            />
          ))}
        {pattern === 'stripes' && (
          <>
            <rect width="120" height="150" fill={`url(#${id}-stripes)`} />
            <rect x="18" y="22" width="56" height="56" rx="28" fill={p.b} opacity="0.2" />
          </>
        )}
        {pattern === 'sun' &&
          Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              d={`M${ox} ${oy} L${ox + 90 * Math.cos((i * Math.PI) / 6)} ${oy + 90 * Math.sin((i * Math.PI) / 6)}`}
              stroke={p.a}
              strokeWidth="7"
            />
          ))}
        {pattern === 'dots' && <rect width="120" height="150" fill={`url(#${id}-dots)`} />}
        <circle cx={120 - ox / 2} cy={150 - oy / 3} r="26" fill={p.c} opacity="0.9" />
        <path d="M-10 120 Q30 100 60 118 T130 112 V160 H-10Z" fill={p.a} opacity="0.85" />
        {initial && (
          <text
            x="60"
            y="88"
            textAnchor="middle"
            fontSize="54"
            fontFamily="var(--font-jakarta), sans-serif"
            fontWeight={800}
            fill={p.b}
          >
            {initial}
          </text>
        )}
      </g>
    </svg>
  );
}

/** Round avatar version of AdireArt. */
export function AdireAvatar({
  seed,
  initial,
  size = 48,
}: {
  seed: string;
  initial?: string;
  size?: number;
}) {
  return (
    <span
      className="relative inline-block shrink-0 overflow-hidden rounded-full"
      style={{ width: size, height: size }}
    >
      <AdireArt seed={seed} rounded={false} className="absolute inset-0 size-full" />
      {initial && (
        <span
          className="absolute inset-0 flex items-center justify-center font-display text-snow drop-shadow"
          style={{ fontSize: size * 0.48 }}
        >
          {initial}
        </span>
      )}
    </span>
  );
}

type Hair = 'afro' | 'gele' | 'low' | 'braids' | 'bun' | 'locs';

const PEOPLE: Record<
  string,
  {
    skin: string;
    shade: string;
    hair: Hair;
    hairColor: string;
    cloth: string;
    wrap?: string;
    bg: string;
    earring?: boolean;
  }
> = {
  ada: {
    skin: '#8d5524',
    shade: '#74451d',
    hair: 'gele',
    hairColor: '#1b1310',
    cloth: '#262a62',
    wrap: '#e8a33d',
    bg: '#f8dccd',
    earring: true,
  },
  tunde: {
    skin: '#5c3a21',
    shade: '#4a2e1a',
    hair: 'low',
    hairColor: '#120c09',
    cloth: '#c2412d',
    bg: '#e9e3f5',
  },
  zainab: {
    skin: '#a0663d',
    shade: '#865331',
    hair: 'braids',
    hairColor: '#1b1310',
    cloth: '#3f6b57',
    bg: '#fde7c2',
    earring: true,
  },
  kola: {
    skin: '#6b3e26',
    shade: '#57321f',
    hair: 'afro',
    hairColor: '#17100c',
    cloth: '#e8a33d',
    bg: '#dbe7e0',
  },
  ife: {
    skin: '#7a4a2a',
    shade: '#653c22',
    hair: 'bun',
    hairColor: '#1b1310',
    cloth: '#4a1f3d',
    bg: '#f3ece3',
    earring: true,
  },
  seun: {
    skin: '#4a2c1d',
    shade: '#3b2317',
    hair: 'locs',
    hairColor: '#1b1310',
    cloth: '#f8dccd',
    bg: '#262a62',
  },
};

export type PersonName = keyof typeof PEOPLE;

/** A generic, faceless illustrated person. Never used to represent a real member. */
export function Person({ who, className = '' }: { who: PersonName; className?: string }) {
  const p = PEOPLE[who]!;
  return (
    <svg viewBox="0 0 200 250" className={className} aria-hidden="true">
      <rect width="200" height="250" fill={p.bg} />
      <circle cx="160" cy="48" r="30" fill="#fbf8f4" opacity="0.35" />
      {p.hair === 'afro' && <circle cx="100" cy="100" r="54" fill={p.hairColor} />}
      {p.hair === 'braids' && (
        <rect x="58" y="86" width="84" height="116" rx="40" fill={p.hairColor} />
      )}
      {p.hair === 'locs' &&
        [64, 78, 92, 108, 122, 136].map((x) => (
          <rect key={x} x={x - 6} y="84" width="12" height="96" rx="6" fill={p.hairColor} />
        ))}
      <path d="M28 250 C34 192 68 170 100 170 C132 170 166 192 172 250Z" fill={p.cloth} />
      <rect x="87" y="138" width="26" height="42" rx="12" fill={p.shade} />
      <ellipse cx="100" cy="114" rx="34" ry="40" fill={p.skin} />
      {(p.hair === 'low' || p.hair === 'braids' || p.hair === 'bun' || p.hair === 'locs') && (
        <path d="M65 110 C63 70 137 70 135 110 C128 86 72 86 65 110Z" fill={p.hairColor} />
      )}
      {p.hair === 'bun' && <circle cx="100" cy="66" r="17" fill={p.hairColor} />}
      {p.hair === 'gele' && (
        <>
          <path d="M56 102 C46 44 154 44 144 102 C134 80 66 80 56 102Z" fill={p.wrap} />
          <path d="M70 70 C80 40 120 40 130 70 C118 58 82 58 70 70Z" fill="#c98722" />
          <ellipse cx="138" cy="70" rx="14" ry="20" fill={p.wrap} transform="rotate(25 138 70)" />
        </>
      )}
      {p.earring && <circle cx="66" cy="128" r="4" fill="#e8a33d" />}
    </svg>
  );
}

/** Two cups — "a first conversation" — for empty states. */
export function EmptyCups({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 110" className={className} aria-hidden="true">
      <ellipse cx="80" cy="96" rx="70" ry="8" fill="#e2e5ef" />
      <path d="M30 44h40v30a18 18 0 0 1-18 18h-4a18 18 0 0 1-18-18z" fill="#5b4bdb" />
      <path d="M70 52a10 10 0 0 1 0 20" fill="none" stroke="#5b4bdb" strokeWidth="5" />
      <path d="M92 44h40v30a18 18 0 0 1-18 18h-4a18 18 0 0 1-18-18z" fill="#14213d" />
      <path d="M92 52a10 10 0 0 0 0 20" fill="none" stroke="#14213d" strokeWidth="5" />
      <path
        d="M44 34c0-8 8-8 8-16M106 34c0-8 8-8 8-16"
        fill="none"
        stroke="#9f93ff"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx="80" cy="20" r="6" fill="#9f93ff" />
    </svg>
  );
}

/** Two speech shapes leaning together, for the empty inbox. */
export function EmptyChat({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 110" className={className} aria-hidden="true">
      <rect x="18" y="16" width="78" height="52" rx="22" fill="#14213d" />
      <path d="M38 62l-6 18 22-14z" fill="#14213d" />
      <rect x="64" y="40" width="78" height="52" rx="22" fill="#dbe8ff" />
      <path d="M122 86l6 18-22-14z" fill="#dbe8ff" />
      <circle cx="44" cy="42" r="4" fill="#ffffff" />
      <circle cx="58" cy="42" r="4" fill="#ffffff" />
      <circle cx="72" cy="42" r="4" fill="#ffffff" />
      <circle cx="103" cy="66" r="9" fill="#9f93ff" />
    </svg>
  );
}

/**
 * Faint adire (Yoruba indigo resist-dye) texture for indigo panels: dots, rings and stitched
 * lines on a 40px tile. Purely decorative.
 */
export function AdireTexture({
  className = '',
  variant = 'eleko',
}: {
  className?: string;
  variant?: 'eleko' | 'oniko';
}) {
  const id = `adire-tex-${variant}`;
  return (
    <svg
      className={`pointer-events-none ${className}`}
      aria-hidden="true"
      width="100%"
      height="100%"
    >
      <defs>
        <pattern id={id} width="40" height="40" patternUnits="userSpaceOnUse">
          {variant === 'eleko' ? (
            <g fill="none" stroke="#fbf8f4" strokeWidth="1.2">
              <circle cx="20" cy="20" r="6" />
              <circle cx="20" cy="20" r="1.6" fill="#fbf8f4" />
              <path d="M0 0l8 8M40 0l-8 8M0 40l8-8M40 40l-8-8" strokeDasharray="2 2.5" />
              <circle cx="0" cy="20" r="1.4" fill="#fbf8f4" />
              <circle cx="40" cy="20" r="1.4" fill="#fbf8f4" />
              <circle cx="20" cy="0" r="1.4" fill="#fbf8f4" />
              <circle cx="20" cy="40" r="1.4" fill="#fbf8f4" />
            </g>
          ) : (
            <g fill="none" stroke="#fbf8f4" strokeWidth="1.2">
              <circle cx="20" cy="20" r="12" strokeDasharray="1.5 3" />
              <circle cx="20" cy="20" r="7" />
              <circle cx="20" cy="20" r="2.5" />
            </g>
          )}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/**
 * Lagos at dusk: lagoon, a cable-stayed bridge (after the Lekki–Ikoyi Link), towers, palms and
 * a yellow danfo crossing. Drawn for indigo backgrounds. `animate` sends the danfo across.
 */
export function LagosSkyline({
  className = '',
  animate = true,
}: {
  className?: string;
  animate?: boolean;
}) {
  const towers = [
    [8, 70, 16],
    [26, 52, 14],
    [42, 78, 18],
    [62, 40, 12],
    [76, 64, 16],
    [94, 30, 13],
    [109, 58, 15],
    [126, 74, 12],
    [140, 46, 16],
  ] as const;
  return (
    <svg
      viewBox="0 0 400 170"
      preserveAspectRatio="xMidYMax slice"
      className={className}
      aria-hidden="true"
    >
      {/* Setting sun, half in the lagoon */}
      <circle cx="318" cy="118" r="30" fill="#e8a33d" />
      <circle cx="318" cy="118" r="44" fill="#e8a33d" opacity="0.18" />
      {/* Island towers */}
      <g fill="#1a1d4a">
        {towers.map(([x, h, w]) => (
          <rect key={x} x={x} y={120 - h} width={w} height={h} rx="1.5" />
        ))}
        <path d="M152 120V60l9-8 9 8v60z" />
        <rect x="174" y="84" width="14" height="36" />
      </g>
      <g fill="#f8dccd" opacity="0.55">
        {towers.flatMap(([x, h, w], i) =>
          [0, 1, 2].map((r) => (
            <rect
              key={`${x}-${r}`}
              x={x + 3 + ((i + r) % 2) * (w - 9)}
              y={120 - h + 8 + r * 12}
              width="3"
              height="3"
            />
          )),
        )}
      </g>
      {/* Cable-stayed bridge */}
      <g stroke="#f8dccd" strokeWidth="0.8" opacity="0.7">
        {[200, 214, 228, 242, 256].map((x) => (
          <path key={`l${x}`} d={`M266 36 L${x} 112`} />
        ))}
        {[276, 290, 304, 318, 332].map((x) => (
          <path key={`r${x}`} d={`M266 36 L${x} 112`} />
        ))}
      </g>
      <path d="M262 120 L264 30 L268 30 L270 120Z" fill="#11143a" />
      <rect x="188" y="110" width="212" height="4" rx="1" fill="#11143a" />
      {/* Danfo */}
      <g className={animate ? 'animate-[danfo_16s_linear_infinite]' : ''}>
        <g transform="translate(206 99)">
          <rect width="26" height="11" rx="3" fill="#f2c230" />
          <rect y="6" width="26" height="1.6" fill="#16121c" />
          <rect y="8.6" width="26" height="1.2" fill="#16121c" />
          <rect x="3" y="2" width="5" height="3" rx="0.8" fill="#16121c" opacity="0.75" />
          <rect x="10" y="2" width="5" height="3" rx="0.8" fill="#16121c" opacity="0.75" />
          <rect x="17" y="2" width="6" height="3" rx="0.8" fill="#16121c" opacity="0.75" />
          <circle cx="6" cy="11.5" r="2" fill="#16121c" />
          <circle cx="20" cy="11.5" r="2" fill="#16121c" />
        </g>
      </g>
      {/* Palms */}
      <g fill="none" stroke="#11143a" strokeLinecap="round">
        <path d="M368 122 Q364 96 372 74" strokeWidth="3.5" />
        <path d="M388 124 Q390 104 384 88" strokeWidth="3" />
      </g>
      <g fill="#11143a">
        <path d="M372 74c-10-6-22-2-26 6 8-4 16-4 26-6z" />
        <path d="M372 74c10-7 22-4 26 4-8-3-16-3-26-4z" />
        <path d="M372 74c-4-10-14-14-20-12 7 2 13 6 20 12z" />
        <path d="M372 74c4-10 14-13 20-10-7 2-13 5-20 10z" />
        <path d="M384 88c-8-5-17-1-20 5 6-3 13-3 20-5z" />
        <path d="M384 88c8-5 17-2 20 4-6-2-13-3-20-4z" />
      </g>
      {/* Lagoon */}
      <rect y="120" width="400" height="50" fill="#11143a" />
      <g stroke="#e8a33d" strokeLinecap="round" opacity="0.8">
        <path d="M296 128h44M302 136h30M308 144h18M312 152h10" strokeWidth="2" />
      </g>
      <g stroke="#f8dccd" strokeLinecap="round" opacity="0.18">
        <path
          d="M20 132h60M110 140h50M40 152h70M180 134h40M210 150h50M360 140h30"
          strokeWidth="1.5"
        />
      </g>
    </svg>
  );
}

const AREAS = [
  'Lagos',
  'Abuja',
  'Port Harcourt',
  'Kano',
  'Ibadan',
  'Enugu',
  'Benin City',
  'Kaduna',
  'Abeokuta',
  'Jos',
  'Calabar',
  'Owerri',
  'Uyo',
  'Ilorin',
  'Warri',
  'Asaba',
];

/** Slow marquee of Nigerian cities. Duplicated list for a seamless loop. */
export function AreaMarquee({ className = '' }: { className?: string }) {
  return (
    <div
      className={`overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)] ${className}`}
      aria-label="Across Nigeria: Lagos, Abuja, Port Harcourt, Kano, Ibadan, Enugu and more"
    >
      <ul className="flex w-max animate-[marquee_38s_linear_infinite] gap-3" aria-hidden="true">
        {[...AREAS, ...AREAS].map((a, i) => (
          <li
            key={`${a}-${i}`}
            className="flex items-center gap-3 whitespace-nowrap font-display text-2xl text-ink-soft"
          >
            {a}
            <span className="size-1.5 rounded-full bg-marigold" />
          </li>
        ))}
      </ul>
    </div>
  );
}
