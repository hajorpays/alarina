import { SiteHeader } from '@/components/ui';
import { PageSkeleton, FormSkeleton } from '@/components/skeleton';

/** Shown instantly while this page's code and data load. */
export default function Loading() {
  return (
    <>
      <SiteHeader />
      <PageSkeleton>
        <FormSkeleton fields={3} />
      </PageSkeleton>
    </>
  );
}
