"use client";

import { useState } from "react";
import { Columns3, Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { FieldResponseDto, ObjectFieldRef } from "@calamo/shared";
import { useProject } from "@/contexts/ProjectContext";
import { useQuery } from "@/hooks/use-query";
import {
  createMetaRecord,
  deleteMetaRecord,
  listFields,
  listMetaRecords,
  updateMetaRecord,
} from "@/data/services/objects.api";
import { cn, displayArrayToastErrors } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Field, FieldLabel } from "@/components/ui/field";
import { ObjectPluralCombobox } from "@/components/ObjectPluralCombobox";
import { WhereEditor } from "@/app/(app)/actions/[actionId]/components/WhereEditor";

const PAGE_SIZE = 50;

function fieldToRef(f: FieldResponseDto): ObjectFieldRef {
  return {
    name: f.name,
    type: f.type as ObjectFieldRef["type"],
    isCreatable: f.isCreatable,
    isUpdatable: f.isUpdatable,
    isRequired: f.isRequired,
    isNullable: f.isNullable,
    isUnique: f.isUnique,
    relatesTo: f.relatesTo,
    enumValues: f.enumValues,
  };
}

function coerceValue(field: FieldResponseDto, raw: string): unknown {
  if (field.type === "NUMBER") return Number(raw);
  if (field.type === "DATETIME")
    return raw.includes("+") || raw.endsWith("Z") ? raw : `${raw}:00.000Z`;
  return raw;
}

function buildPageNumbers(current: number, total: number): (number | "…")[] {
  const out: (number | "…")[] = [];
  const span = 1;
  for (let i = 1; i <= total; i++) {
    if (i === 1 || i === total || (i >= current - span && i <= current + span)) {
      out.push(i);
    } else if (out[out.length - 1] !== "…") {
      out.push("…");
    }
  }
  return out;
}

function CellValue({ value, field }: { value: unknown; field: FieldResponseDto }) {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground">—</span>;
  }
  if (field.type === "PASSWORD") {
    return <span className="text-muted-foreground">••••••••</span>;
  }
  if (field.type === "ENUM") {
    return (
      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
        {String(value)}
      </span>
    );
  }
  if (field.type === "UUID") {
    return <span className="text-[11px] text-muted-foreground">{String(value)}</span>;
  }
  return <>{String(value)}</>;
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex h-64 items-center justify-center">
      <p className="max-w-sm text-center text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function FieldInput({
  field,
  value,
  onChange,
  onEnter,
  id,
}: {
  field: FieldResponseDto;
  value: string;
  onChange: (val: string) => void;
  onEnter?: () => void;
  id?: string;
}) {
  const handleKeyDown = onEnter
    ? (e: React.KeyboardEvent) => {
        if (e.key === "Enter") onEnter();
      }
    : undefined;

  if (field.type === "ENUM" && field.enumValues.length > 0) {
    return (
      <select
        id={id}
        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">— select —</option>
        {field.enumValues.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    );
  }

  if (field.type === "DATETIME") {
    return (
      <Input
        id={id}
        type="datetime-local"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
      />
    );
  }

  return (
    <Input
      id={id}
      type={
        field.type === "NUMBER"
          ? "number"
          : field.type === "PASSWORD"
            ? "password"
            : "text"
      }
      placeholder={field.name}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={handleKeyDown}
    />
  );
}

export default function DataPage() {
  const { objects } = useProject();

  const [selectedPluralName, setSelectedPluralName] = useState("");
  const [page, setPage] = useState(1);
  const [where, setWhere] = useState<Record<string, unknown>>({});
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createValues, setCreateValues] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [editRow, setEditRow] = useState<{ rowId: string; row: Record<string, unknown> } | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const selectedObject = objects.find((o) => o.pluralName === selectedPluralName);
  const objectId = selectedObject?.id;

  const fieldsQuery = useQuery(async () => {
    if (!objectId) return [];
    const result = await listFields(objectId);
    return result.data ?? [];
  }, [objectId]);

  const whereKey = JSON.stringify(where);
  const recordsQuery = useQuery(async () => {
    if (!objectId) return { rows: [] as Record<string, unknown>[], total: 0 };
    const result = await listMetaRecords(objectId, {
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
      where: Object.keys(where).length > 0 ? where : undefined,
    });
    return result.data ?? { rows: [], total: 0 };
  }, [objectId, page, whereKey]);

  const fields = fieldsQuery.data ?? [];
  const visibleFields = fields.filter((f) => !hiddenCols.has(f.name));
  const rows = recordsQuery.data?.rows ?? [];
  const total = recordsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filterCount = Object.keys(where).length;
  const creatableFields = fields.filter((f) => f.isCreatable);

  const start = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end = Math.min(page * PAGE_SIZE, total);

  function handleSelectObject(pluralName: string) {
    setSelectedPluralName(pluralName);
    setPage(1);
    setWhere({});
    setHiddenCols(new Set());
    setEditRow(null);
    setDeleteTarget(null);
    setFiltersOpen(false);
  }

  function handleWhereChange(next: Record<string, unknown>) {
    setWhere(next);
    setPage(1);
  }

  function handleToggleCol(name: string) {
    setHiddenCols((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget || !objectId) return;
    const result = await deleteMetaRecord(objectId, deleteTarget);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
    } else {
      toast.success("Record deleted");
      recordsQuery.refetch();
    }
    setDeleteTarget(null);
  }

  function openEditDialog(rowId: string, row: Record<string, unknown>) {
    const updatableFields = fields.filter((f) => f.isUpdatable && f.type !== "PASSWORD");
    const initial: Record<string, string> = {};
    for (const field of updatableFields) {
      initial[field.name] = row[field.name] == null ? "" : String(row[field.name]);
    }
    setEditValues(initial);
    setEditRow({ rowId, row });
  }

  async function handleCommitEdit() {
    if (!editRow || !objectId) return;
    setSaving(true);
    const body: Record<string, unknown> = {};
    for (const field of fields.filter((f) => f.isUpdatable && f.type !== "PASSWORD")) {
      const raw = editValues[field.name] ?? "";
      if (raw !== "") body[field.name] = coerceValue(field, raw);
    }
    const result = await updateMetaRecord(objectId, editRow.rowId, body);
    setSaving(false);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
    } else {
      toast.success("Saved");
      setEditRow(null);
      recordsQuery.refetch();
    }
  }

  function openCreateDialog() {
    const initial: Record<string, string> = {};
    for (const field of creatableFields) initial[field.name] = "";
    setCreateValues(initial);
    setCreateOpen(true);
  }

  async function handleCreate() {
    if (!objectId) return;
    setCreating(true);
    const body: Record<string, unknown> = {};
    for (const field of creatableFields) {
      const raw = createValues[field.name] ?? "";
      if (raw !== "") body[field.name] = coerceValue(field, raw);
    }
    const result = await createMetaRecord(objectId, body);
    setCreating(false);
    if (result.errors) {
      displayArrayToastErrors(result.errors);
    } else {
      toast.success("Record created");
      setCreateOpen(false);
      recordsQuery.refetch();
    }
  }

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-7xl px-6 py-6">
        <div className="mb-4 flex items-center gap-3">
          <h1 className="text-[18px] font-semibold tracking-tight">Data Browser</h1>
          <span className="text-[12px] text-muted-foreground">
            Inspect and edit records across your objects
          </span>
        </div>

        <Card className="overflow-hidden rounded-xl">
          {/* Toolbar row 1: object selector + new record */}
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <div className="min-w-0 flex-1">
              <ObjectPluralCombobox
                value={selectedPluralName}
                onChange={handleSelectObject}
                objects={objects}
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={!objectId || creatableFields.length === 0}
              onClick={openCreateDialog}
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              New record
            </Button>
          </div>

          {/* Toolbar row 2: filters + column toggle */}
          <div className="flex items-center gap-2 border-b border-border px-4 py-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={!objectId || fields.length === 0}
              onClick={() => setFiltersOpen((v) => !v)}
              className={cn(filtersOpen && "bg-muted")}
            >
              <SlidersHorizontal className="mr-1 h-3.5 w-3.5" />
              Filters
              {filterCount > 0 && (
                <span className="ml-1.5 rounded bg-primary/15 px-1.5 text-[11px] font-medium text-primary">
                  {filterCount}
                </span>
              )}
            </Button>
            <div className="flex-1" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!objectId || fields.length === 0}
                >
                  <Columns3 className="mr-1 h-3.5 w-3.5" />
                  Columns
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <div className="px-2 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Toggle columns
                </div>
                {fields.map((f) => (
                  <label
                    key={f.id}
                    className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-sm hover:bg-muted"
                  >
                    <Checkbox
                      checked={!hiddenCols.has(f.name)}
                      onCheckedChange={() => handleToggleCol(f.name)}
                    />
                    <span className="font-mono text-[12.5px]">{f.name}</span>
                  </label>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Inline filter builder */}
          {filtersOpen && objectId && fields.length > 0 && (
            <div className="border-b border-border bg-muted/30 px-4 py-3">
              <WhereEditor
                fields={fields.map(fieldToRef)}
                value={where}
                onChange={handleWhereChange}
                refSuggestions={[]}
              />
            </div>
          )}

          {/* Table */}
          {!objectId ? (
            <EmptyState text="Select an object to browse its records." />
          ) : recordsQuery.isLoading || fieldsQuery.isLoading ? (
            <div className="flex justify-center p-8">
              <Spinner />
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              text={
                filterCount > 0
                  ? "No records match the current filters."
                  : "No records yet — create the first one with + New record."
              }
            />
          ) : (
            <div className="overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    {visibleFields.map((f) => (
                      <TableHead
                        key={f.id}
                        className="h-9 px-3 text-[11px] uppercase tracking-wide text-muted-foreground"
                      >
                        {f.name}
                      </TableHead>
                    ))}
                    <TableHead className="w-20" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row, idx) => {
                    const rowId = String(row.id);
                    return (
                      <TableRow
                        key={rowId + idx}
                        className={cn(
                          "group border-b border-border",
                          idx % 2 === 1 && "bg-muted/30",
                        )}
                      >
                        {visibleFields.map((f) => {
                          const value = row[f.name];
                          const isLocked = !f.isUpdatable || f.type === "PASSWORD";
                          return (
                            <TableCell
                              key={f.id}
                              className={cn(
                                "px-3 py-2 font-mono text-[12px]",
                                isLocked && "bg-muted/30",
                              )}
                            >
                              <CellValue value={value} field={f} />
                            </TableCell>
                          );
                        })}
                        <TableCell className="px-2 py-2 text-right">
                          <div className="flex items-center justify-end gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => openEditDialog(rowId, row)}
                            >
                              <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => setDeleteTarget(rowId)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Pagination */}
          {objectId && rows.length > 0 && (
            <div className="flex flex-col items-center gap-2 border-t border-border px-4 py-3 sm:flex-row sm:justify-between">
              <p className="text-[12px] text-muted-foreground">
                Showing {start}–{end} of {total} records
              </p>
              <Pagination className="mx-0 w-auto">
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious
                      href="#"
                      onClick={(e) => {
                        e.preventDefault();
                        setPage((p) => Math.max(1, p - 1));
                      }}
                    />
                  </PaginationItem>
                  {buildPageNumbers(page, totalPages).map((p, i) =>
                    p === "…" ? (
                      <PaginationItem key={`e${i}`}>
                        <PaginationEllipsis />
                      </PaginationItem>
                    ) : (
                      <PaginationItem key={p}>
                        <PaginationLink
                          href="#"
                          isActive={p === page}
                          onClick={(e) => {
                            e.preventDefault();
                            setPage(p as number);
                          }}
                        >
                          {p}
                        </PaginationLink>
                      </PaginationItem>
                    ),
                  )}
                  <PaginationItem>
                    <PaginationNext
                      href="#"
                      onClick={(e) => {
                        e.preventDefault();
                        setPage((p) => Math.min(totalPages, p + 1));
                      }}
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          )}
        </Card>

        {/* Create record dialog */}
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New record</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              {creatableFields.map((f) => (
                <Field key={f.id}>
                  <FieldLabel htmlFor={`create-${f.name}`}>
                    {f.label}
                    {f.isRequired && <span className="ml-1 text-destructive">*</span>}
                  </FieldLabel>
                  <FieldInput
                    id={`create-${f.name}`}
                    field={f}
                    value={createValues[f.name] ?? ""}
                    onChange={(val) =>
                      setCreateValues((prev) => ({ ...prev, [f.name]: val }))
                    }
                    onEnter={handleCreate}
                  />
                </Field>
              ))}
              {creatableFields.length === 0 && (
                <p className="text-[12.5px] text-muted-foreground">
                  No creatable fields defined.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreate} disabled={creating}>
                {creating ? <Spinner /> : "Create"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Edit record dialog */}
        <Dialog open={editRow !== null} onOpenChange={(open) => { if (!open) setEditRow(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit record</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              {fields
                .filter((f) => f.isUpdatable && f.type !== "PASSWORD")
                .map((f) => (
                  <Field key={f.id}>
                    <FieldLabel htmlFor={`edit-${f.name}`}>{f.label}</FieldLabel>
                    <FieldInput
                      id={`edit-${f.name}`}
                      field={f}
                      value={editValues[f.name] ?? ""}
                      onChange={(val) =>
                        setEditValues((prev) => ({ ...prev, [f.name]: val }))
                      }
                      onEnter={handleCommitEdit}
                    />
                  </Field>
                ))}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditRow(null)}>
                Cancel
              </Button>
              <Button onClick={() => void handleCommitEdit()} disabled={saving}>
                {saving ? <Spinner /> : "Save"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Delete confirmation dialog */}
        <Dialog open={deleteTarget !== null} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete record?</DialogTitle>
            </DialogHeader>
            <p className="text-[13px] text-muted-foreground">This action cannot be undone.</p>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleteTarget(null)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={() => void handleDeleteConfirm()}>
                Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
