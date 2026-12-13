import { Skeleton } from '@/components/ui/data';

/**
 * Shown the moment you pick another section, while it loads: a title bar and tile shapes in
 * the bento layout, so moving between sections never looks frozen.
 */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-9 w-48 rounded-ctl" />
        <Skeleton className="h-4 w-72 max-w-full rounded-ctl" />
      </div>
      <div className="grid gap-4 md:grid-cols-6 xl:grid-cols-12">
        <Skeleton className="h-40 rounded-tile md:col-span-3 xl:col-span-4" />
        <Skeleton className="h-40 rounded-tile md:col-span-3 xl:col-span-4" />
        <Skeleton className="h-40 rounded-tile md:col-span-6 xl:col-span-4" />
        <Skeleton className="h-64 rounded-tile md:col-span-6 xl:col-span-8" />
        <Skeleton className="h-64 rounded-tile md:col-span-6 xl:col-span-4" />
      </div>
    </div>
  );
}
