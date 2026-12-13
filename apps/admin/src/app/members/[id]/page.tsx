import { redirect } from 'next/navigation';

/** /members/<id> is a friendly deep link; the account opens inside the lookup screen. */
export default async function MemberLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/members?id=${encodeURIComponent(id)}`);
}
