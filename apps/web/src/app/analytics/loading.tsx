import { SiteHeader } from '@/components/ui';
import { PageSkeleton, TableSkeleton } from '@/components/skeleton';

/** Shown instantly while this page's code and data load. */
export default function Loading() {
  return (
    <>
      <SiteHeader />
      <PageSkeleton>
        <TableSkeleton rows={5} />
      </PageSkeleton>
    </>
  );
}
