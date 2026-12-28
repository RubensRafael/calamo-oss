"use client";

import { Button } from "@/components/ui/button";

export function LogPagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (next: number) => void;
  onPageSize: (size: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = Math.min(total, (page - 1) * pageSize + 1);
  const to = Math.min(total, page * pageSize);

  return (
    <div className="flex items-center justify-between gap-4">
      <span className="font-mono text-[12px] text-muted-foreground">
        {total === 0 ? "0 results" : `${from}–${to} of ${total}`}
      </span>

      <div className="flex items-center gap-2">
        <select
          value={pageSize}
          onChange={(event) => onPageSize(Number(event.target.value))}
          className="h-7 rounded-md border border-input bg-background px-2 font-mono text-[12px] text-foreground"
        >
          {[10, 25, 50].map((size) => (
            <option key={size} value={size}>
              {size} / page
            </option>
          ))}
        </select>

        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="h-7 px-2 font-mono text-[12px]"
        >
          ←
        </Button>
        <span className="font-mono text-[12px] text-muted-foreground">
          {page} / {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
          className="h-7 px-2 font-mono text-[12px]"
        >
          →
        </Button>
      </div>
    </div>
  );
}
