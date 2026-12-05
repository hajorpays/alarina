import { SiteHeader } from '@/components/ui';
import { PageSkeleton, ListSkeleton } from '@/components/skeleton';

/** Shown instantly while this page's code and data load. */
export default function Loading() {
  return (
    <>
      <SiteHeader />
      <PageSkeleton>
        <ListSkeleton rows={5} />
      </PageSkeleton>
    </>
  );
}
