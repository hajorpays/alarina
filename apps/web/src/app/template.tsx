/**
 * Next.js remounts a template on every navigation, so each screen eases in. CSS-only, so it
 * works in every browser and is switched off for people who prefer reduced motion.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animate-page-in">{children}</div>;
}
