import { StockPhoto, type StockName } from './stock';

/**
 * Organic shapes for the landing page (after the product owner's Dribbble reference): portraits
 * cut into blobs, scallops and flowers. Each shape is a polar curve sampled into an SVG path in
 * objectBoundingBox units (0–1), so one definition clips any size of element.
 */

type Polar = (theta: number) => number;

function path(r: Polar, steps = 180): string {
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const rr = r(t);
    pts.push(`${(0.5 + rr * Math.cos(t)).toFixed(4)},${(0.5 + rr * Math.sin(t)).toFixed(4)}`);
  }
  return `M${pts.join('L')}Z`;
}

export const SHAPES = {
  scallop: path((t) => 0.455 + 0.035 * Math.cos(12 * t)),
  flower: path((t) => 0.4 + 0.09 * Math.pow(Math.abs(Math.cos(3 * t)), 0.7)),
  blob: path((t) => 0.44 + 0.035 * Math.sin(3 * t + 0.6) + 0.025 * Math.cos(5 * t + 1.3)),
  pebble: path((t) => 0.45 + 0.04 * Math.sin(2 * t + 0.4) + 0.012 * Math.cos(7 * t)),
  star: path((t) => 0.42 + 0.075 * Math.cos(8 * t)),
} as const;
export type ShapeName = keyof typeof SHAPES;

/** Render once per page: the clip paths every `ShapedPhoto` refers to. */
export function ShapeDefs() {
  return (
    <svg width="0" height="0" aria-hidden="true" className="absolute">
      <defs>
        {(Object.keys(SHAPES) as ShapeName[]).map((k) => (
          <clipPath key={k} id={`shape-${k}`} clipPathUnits="objectBoundingBox">
            <path d={SHAPES[k]} />
          </clipPath>
        ))}
      </defs>
    </svg>
  );
}

/** A soft decorative shape (petals, washes). */
export function Shape({
  name,
  className = '',
  fill = 'currentColor',
}: {
  name: ShapeName;
  className?: string;
  fill?: string;
}) {
  return (
    <svg viewBox="0 0 1 1" aria-hidden="true" className={className}>
      <path d={SHAPES[name]} fill={fill} />
    </svg>
  );
}

/**
 * How wide a copy to request for a shape `w` CSS pixels across. The square is cut from photos
 * that are often wider than tall (3:2), and slightly zoomed, so the copy must be about three times
 * the box width or it is stretched and looks soft. The browser then multiplies by the screen's
 * pixel density.
 */
const shapeSizes = (w: number) => `${Math.round(w * 3)}px`;

/**
 * A real photo (models via Unsplash, never members) cut into a shape, over a coloured
 * backdrop of the same shape, offset and turned a little for depth.
 */
export function ShapedPhoto({
  photo,
  shape,
  backdrop,
  className = '',
  width = 220,
  priority,
  turn = 0,
}: {
  photo: StockName;
  shape: ShapeName;
  backdrop: string;
  className?: string;
  /** Largest width the shape is shown at, in CSS pixels. */
  width?: number;
  priority?: boolean;
  turn?: number;
}) {
  return (
    <div
      className={`${className.includes('absolute') ? '' : 'relative '}aspect-square ${className}`}
      aria-hidden="true"
    >
      <div
        className="absolute inset-0"
        style={{
          clipPath: `url(#shape-${shape})`,
          background: backdrop,
          transform: `translate(6%, 5%) rotate(${turn + 14}deg)`,
        }}
      />
      <div
        className="absolute inset-0 overflow-hidden"
        style={{ clipPath: `url(#shape-${shape})`, transform: `rotate(${turn}deg)` }}
      >
        <div className="absolute inset-0" style={{ transform: `rotate(${-turn}deg) scale(1.12)` }}>
          <StockPhoto name={photo} sizes={shapeSizes(width)} priority={priority} quality={90} />
        </div>
      </div>
    </div>
  );
}
