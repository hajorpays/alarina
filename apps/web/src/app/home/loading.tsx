import { SiteHeader } from '@/components/ui';
import { PageSkeleton, CardsSkeleton } from '@/components/skeleton';

/** Shown instantly while this page's code and data load. */
export default function Loading() {
  return (
    <>
      <SiteHeader />
      <PageSkeleton>
        <CardsSkeleton cards={3} />
      </PageSkeleton>
    </>
  );
}
