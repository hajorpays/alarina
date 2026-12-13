'use client';

import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { Button } from './controls';
import { Empty, Skeleton } from './data';

/** Table features used across the dashboard (TanStack Table v9): client-side sorting only. */
export const tableFx = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, datetime: sortFn_datetime, text: sortFn_text },
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- column value types vary per column
export type Col<T extends RowData> = ColumnDef<typeof tableFx, T, any>;

/**
 * Column builder for DataTable. Define columns at module scope (stable inputs):
 *   const col = columns<Row>();
 *   const COLS = col.columns([col.accessor('status', { header: 'Status' })]);
 */
export function columns<T extends RowData>() {
  return createColumnHelper<typeof tableFx, T>();
}

/**
 * A glass data table: sortable headers, rows that fade in, hover highlight, optional row click,
 * and "Load more" for cursor pagination (the API pages; this never loads everything).
 */
export function DataTable<T extends RowData>({
  columns: cols,
  data,
  loading,
  onRowClick,
  emptyTitle = 'All clear for now',
  emptyText,
  hasMore,
  onLoadMore,
  loadingMore,
}: {
  columns: Col<T>[];
  data: T[];
  loading?: boolean;
  onRowClick?: (row: T) => void;
  emptyTitle?: string;
  emptyText?: string;
  hasMore?: boolean;
  onLoadMore?: () => void;
  loadingMore?: boolean;
}) {
  const calm = useCalm();
  const [sorting, setSorting] = useState<SortingState>([]);
  const table = useTable({ features: tableFx, columns: cols, data, state: { sorting }, onSortingChange: setSorting });

  if (loading) {
    return (
      <div className="flex flex-col gap-2 p-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-11" />
        ))}
      </div>
    );
  }
  if (!data.length) return <Empty title={emptyTitle}>{emptyText}</Empty>;

  return (
    <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:thin]">
      {/* On phones the table scrolls sideways (cells stay on one line) instead of squashing. */}
      <table className="w-full border-separate border-spacing-y-1 text-[13px]">
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((h) => {
                const sort = h.column.getIsSorted();
                return (
                  <th key={h.id} className="whitespace-nowrap px-3 pb-1 text-left text-[11.5px] font-semibold uppercase tracking-wider text-fg-faint">
                    {h.isPlaceholder ? null : h.column.getCanSort() ? (
                      <button onClick={h.column.getToggleSortingHandler()} className="inline-flex items-center gap-1 hover:text-fg">
                        <table.FlexRender header={h} />
                        {sort === 'asc' ? <ArrowUp className="size-3" /> : sort === 'desc' ? <ArrowDown className="size-3" /> : null}
                      </button>
                    ) : (
                      <table.FlexRender header={h} />
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row, i) => (
            <motion.tr
              key={row.id}
              initial={calm ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: calm ? 0 : Math.min(i, 12) * 0.03 }}
              onClick={onRowClick ? () => onRowClick(row.original) : undefined}
              className={cn('group', onRowClick && 'cursor-pointer')}
            >
              {row.getAllCells().map((cell, ci, all) => (
                <td
                  key={cell.id}
                  className={cn(
                    'whitespace-nowrap bg-[var(--glass)] px-3 py-2.5 transition-colors group-hover:bg-[var(--glass-hover)] md:whitespace-normal',
                    ci === 0 && 'rounded-l-ctl',
                    ci === all.length - 1 && 'rounded-r-ctl',
                  )}
                >
                  <table.FlexRender cell={cell} />
                </td>
              ))}
            </motion.tr>
          ))}
        </tbody>
      </table>
      {hasMore && onLoadMore && (
        <div className="mt-3 flex justify-center">
          <Button size="sm" onClick={onLoadMore} busy={loadingMore}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
