import Image, { type StaticImageData } from 'next/image';
import coupleDenim from '../../public/images/photos/couple-denim.jpg';
import coupleHug from '../../public/images/photos/couple-hug.jpg';
import coupleRedDress from '../../public/images/photos/couple-red-dress.jpg';
import coupleSeated from '../../public/images/photos/couple-seated.jpg';
import coupleStudio from '../../public/images/photos/couple-studio.jpg';
import coupleTeal from '../../public/images/photos/couple-teal.jpg';
import friendsGreen from '../../public/images/photos/friends-green.jpg';
import manCap from '../../public/images/photos/man-cap.jpg';
import manGlasses from '../../public/images/photos/man-glasses.jpg';
import manPortrait from '../../public/images/photos/man-portrait.jpg';
import manSmile from '../../public/images/photos/man-smile.jpg';
import womanBraids from '../../public/images/photos/woman-braids.jpg';
import womanLocs from '../../public/images/photos/woman-locs.jpg';
import womanPortrait from '../../public/images/photos/woman-portrait.jpg';
import womanSmile from '../../public/images/photos/woman-smile.jpg';

/**
 * Real photographs from Unsplash (free Unsplash License; sources in docs/brand.md). The people
 * pictured are models, not members: these appear only on marketing, sign-in and onboarding
 * screens, never on introduction or chat cards.
 */
export const STOCK = {
  coupleDenim: { src: coupleDenim, position: '50% 30%' },
  coupleHug: { src: coupleHug, position: '50% 25%' },
  coupleRedDress: { src: coupleRedDress, position: '50% 35%' },
  coupleSeated: { src: coupleSeated, position: '50% 30%' },
  coupleStudio: { src: coupleStudio, position: '50% 25%' },
  coupleTeal: { src: coupleTeal, position: '50% 35%' },
  friendsGreen: { src: friendsGreen, position: '50% 30%' },
  manCap: { src: manCap, position: '45% 30%' },
  manGlasses: { src: manGlasses, position: '55% 30%' },
  manPortrait: { src: manPortrait, position: '50% 25%' },
  manSmile: { src: manSmile, position: '45% 30%' },
  womanBraids: { src: womanBraids, position: '50% 30%' },
  womanLocs: { src: womanLocs, position: '50% 25%' },
  womanPortrait: { src: womanPortrait, position: '50% 30%' },
  womanSmile: { src: womanSmile, position: '50% 25%' },
} satisfies Record<string, { src: StaticImageData; position: string }>;

export type StockName = keyof typeof STOCK;

/** Fills its (relatively positioned) parent. Decorative by default. */
export function StockPhoto({
  name,
  alt = '',
  sizes = '(max-width: 640px) 50vw, 320px',
  priority,
  className = '',
  quality = 85,
}: {
  name: StockName;
  alt?: string;
  sizes?: string;
  priority?: boolean;
  className?: string;
  quality?: number;
}) {
  const s = STOCK[name];
  return (
    <Image
      src={s.src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      quality={quality}
      placeholder="blur"
      className={`object-cover ${className}`}
      style={{ objectPosition: s.position }}
    />
  );
}
