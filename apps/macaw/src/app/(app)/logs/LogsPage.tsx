"use client";

import { useMemo, useState } from "react";
import { useProject } from "@/contexts/ProjectContext";
import { useQuery } from "@/hooks/use-query";
import { Spinner } from "@/components/ui/spinner";
import { TextH1, TextMuted } from "@/components/ui/typography";
import { getProjectRunLogs } from "@/data/services/run-log.api";
import type { ActionResponseDto, RunLogResponseDto, RunLogQueryDto } from "@calamo/shared";
import { LogFilters } from "./components/LogFilters";
import { LogsTable } from "./components/LogsTable";
import { LogPagination } from "./components/LogPagination";
import { LogDetailSheet } from "./components/LogDetailSheet";

type Filters = {
  actionId: string;
  status: RunLogQueryDto["status"] | "";
  source: RunLogQueryDto["source"] | "";
  from: string;
  to: string;
};

const DEFAULT_FILTERS: Filters = {
  actionId: "",
  status: "",
  source: "",
  from: "",
  to: "",
};

export default function LogsPage() {
  const { currentProject, actions } = useProject();

  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selected, setSelected] = useState<RunLogResponseDto | null>(null);
  const [selectedAction, setSelectedAction] = useState<ActionResponseDto | null>(null);

  const queryParams = useMemo(
    () => ({
      ...(filters.actionId ? { actionId: filters.actionId } : {}),
      ...(filters.status ? { status: filters.status as RunLogQueryDto["status"] } : {}),
      ...(filters.source ? { source: filters.source as RunLogQueryDto["source"] } : {}),
      ...(filters.from ? { from: new Date(filters.from) } : {}),
      ...(filters.to ? { to: new Date(filters.to) } : {}),
      page,
      pageSize,
    }),
    [filters, page, pageSize],
  );

  const { data, isLoading } = useQuery(async () => {
    if (!currentProject?.id) return null;
    const result = await getProjectRunLogs(currentProject.id, queryParams);
    return result.data;
  }, [currentProject?.id, queryParams]);

  const actionNameById = useMemo(
    () => new Map(actions.map((action) => [action.id, action.name])),
    [actions],
  );

  function handleFilterChange(next: Partial<Filters>) {
    setFilters((prev) => ({ ...prev, ...next }));
    setPage(1);
  }

  function handlePageSize(size: number) {
    setPageSize(size);
    setPage(1);
  }

  function handleSelect(log: RunLogResponseDto) {
    setSelected(log);
    setSelectedAction(actions.find((action) => action.id === log.actionId) ?? null);
  }

  if (!currentProject) {
    return (
      <div className="flex h-40 items-center justify-center">
        <TextMuted>Select a project to view logs.</TextMuted>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <TextH1 className="mb-1">Logs</TextH1>
        <TextMuted>
          Production run history for{" "}
          <span className="font-mono">@{currentProject.slug}</span>.
        </TextMuted>
      </div>

      <LogFilters
        filters={filters}
        actions={actions}
        onChange={handleFilterChange}
      />

      {isLoading ? (
        <div className="flex h-40 items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <LogsTable
          items={data?.items ?? []}
          actionNameById={actionNameById}
          onSelect={handleSelect}
        />
      )}

      <LogPagination
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPage={setPage}
        onPageSize={handlePageSize}
      />

      <LogDetailSheet
        log={selected}
        action={selectedAction}
        onClose={() => { setSelected(null); setSelectedAction(null); }}
      />
    </div>
  );
}
