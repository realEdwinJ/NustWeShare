"use client";

import Link from "next/link";
import { AlertCircle, CheckCircle2, Copy, FileText, Loader2, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ASSESSMENT_TYPES, TYPE_LABEL, formatBytes, typeHasNumber } from "@/lib/papers/format";

export type UploadState = "ready" | "uploading" | "added" | "duplicate" | "conflict" | "error";
export type FileMeta = {
  key: string;
  file: File;
  assessmentType: string;
  assessmentNumber: number | null;
  academicYear: number | null;
  semester: number | null;
  suggested: boolean;
  state: UploadState;
  progress: number;
  message?: string;
  paperId?: string;
  /** Paper with the same text but different details (conflict state) */
  conflictWith?: { paperId: string; label: string };
};

const thisYear = new Date().getFullYear();
const YEARS = Array.from({ length: 16 }, (_, i) => thisYear - i);

export function FileCard({ meta, onChange, onRemove, onApplyAll, canApplyAll, onConfirm, busy }: { meta: FileMeta; onChange: (p: Partial<FileMeta>) => void; onRemove: () => void; onApplyAll: () => void; canApplyAll: boolean; onConfirm?: () => void; busy?: boolean }) {
  const editable = meta.state === "ready" || meta.state === "error" || meta.state === "conflict";
  const locked = !editable;
  // Editing a detail after a conflict means the student is re-checking: go back to a normal pending file
  const change = (p: Partial<FileMeta>) => onChange(meta.state === "conflict" ? { ...p, state: "ready", message: undefined, conflictWith: undefined } : p);
  const needsNumber = typeHasNumber(meta.assessmentType);
  return (
    <div className={cn("rounded-2xl border bg-card p-4", meta.state === "added" && "border-success/40 bg-success-soft/30", meta.state === "error" && "border-destructive/40", meta.state === "duplicate" && "border-warning/40", meta.state === "conflict" && "border-warning/60 bg-warning-soft/30")}>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-destructive-soft text-destructive">
          <FileText className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={meta.file.name}>{meta.file.name}</p>
          <p className="text-xs text-muted-foreground">
            {formatBytes(meta.file.size)}
            {meta.suggested && meta.state === "ready" && <span className="ml-2 text-success">✓ details read from filename — please check</span>}
          </p>
        </div>
        {meta.state === "uploading" && <Loader2 className="size-5 animate-spin text-info" aria-label="Uploading" />}
        {meta.state === "added" && <CheckCircle2 className="size-5 text-success" aria-label="Added" />}
        {meta.state === "duplicate" && <Copy className="size-5 text-warning" aria-label="Duplicate" />}
        {meta.state === "conflict" && <TriangleAlert className="size-5 text-warning" aria-label="Needs checking" />}
        {meta.state === "error" && <AlertCircle className="size-5 text-destructive" aria-label="Error" />}
        {!locked && (
          <button onClick={onRemove} className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Remove ${meta.file.name}`}>
            <X className="size-4" />
          </button>
        )}
      </div>

      {meta.state === "uploading" && <Progress value={meta.progress} className="mt-3" />}

      {editable && (
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <label className="text-xs font-medium text-muted-foreground">
            Type
            <Select
              value={meta.assessmentType}
              onChange={(e) => change({ assessmentType: e.target.value, assessmentNumber: typeHasNumber(e.target.value) ? meta.assessmentNumber ?? 1 : null })}
              aria-invalid={!meta.assessmentType || undefined}
              className={cn("mt-1 h-10 text-sm text-foreground", !meta.assessmentType && "border-warning")}
            >
              <option value="" disabled>Choose…</option>
              {ASSESSMENT_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </Select>
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            Number
            <Select value={meta.assessmentNumber ?? ""} disabled={!needsNumber} onChange={(e) => change({ assessmentNumber: e.target.value ? Number(e.target.value) : null })} className="mt-1 h-10 text-sm text-foreground">
              <option value="">{needsNumber ? "—" : "n/a"}</option>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            Year
            <Select
              value={meta.academicYear ?? ""}
              onChange={(e) => change({ academicYear: e.target.value ? Number(e.target.value) : null })}
              aria-invalid={!meta.academicYear || undefined}
              className={cn("mt-1 h-10 text-sm text-foreground", !meta.academicYear && "border-warning")}
            >
              <option value="" disabled>Choose…</option>
              {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            Semester
            <Select
              value={meta.semester ?? ""}
              onChange={(e) => change({ semester: e.target.value ? Number(e.target.value) : null })}
              aria-invalid={!meta.semester || undefined}
              className={cn("mt-1 h-10 text-sm text-foreground", !meta.semester && "border-warning")}
            >
              <option value="" disabled>
                Choose…
              </option>
              <option value={1}>1</option>
              <option value={2}>2</option>
            </Select>
          </label>
          {canApplyAll && (
            <button onClick={onApplyAll} className="col-span-2 justify-self-start text-xs font-medium text-info hover:underline sm:col-span-4">
              Apply year & semester to all files
            </button>
          )}
        </div>
      )}

      {meta.state === "conflict" && (
        <div className="mt-3 rounded-xl border border-warning/40 bg-card p-3 text-sm" role="status">
          <p className="text-foreground">
            The text of this file matches{" "}
            {meta.conflictWith ? (
              <Link href={`/papers/${meta.conflictWith.paperId}`} target="_blank" className="font-medium text-info underline underline-offset-2">{meta.conflictWith.label}</Link>
            ) : "a paper"}{" "}
            that&apos;s already on NustWeShare. If the details above are wrong, fix them and share again.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Sure yours are right? Upload it anyway — a moderator will compare the two and fix whichever is mislabelled.</p>
          {onConfirm && (
            <Button size="sm" variant="outline" className="mt-2.5 h-auto min-h-8 whitespace-normal py-1.5 text-left" onClick={onConfirm} disabled={busy}>
              <ShieldCheck /> My details are right — upload for review
            </Button>
          )}
        </div>
      )}

      {meta.message && meta.state !== "ready" && meta.state !== "conflict" && (
        <p className={cn("mt-3 text-sm", meta.state === "error" ? "text-destructive" : meta.state === "duplicate" ? "text-warning" : "text-success")}>
          {meta.message}{" "}
          {meta.paperId && (
            <Link href={`/papers/${meta.paperId}`} className="font-medium underline underline-offset-2">
              {meta.state === "duplicate" ? "See existing paper" : "Open paper"}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
