import { appleAssociation } from '@/lib/app-links';

export const dynamic = 'force-dynamic';

/** iOS Universal Links: proves the app may open invite, circle and pass links (ADR 0050). */
export function GET() {
  const body = appleAssociation(process.env.APPLE_TEAM_ID);
  if (!body) return new Response('Not found', { status: 404 });
  return Response.json(body, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
