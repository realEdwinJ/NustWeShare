"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Eye, EyeOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { EditPaperDialog } from "@/components/papers/EditPaperDialog";
import { TypeBadge } from "@/components/papers/ModulePapers";
import { compactNumber } from "@/lib/papers/format";
import { RelTime } from "@/components/ui/rel-time";

type Item = {
  fileId: string; paperId: string; moduleCode: string; moduleName: string; academicYear: number; semester: number;
  assessmentType: string; assessmentNumber: number | null; views: number; downloads: number; status: string; statusReason?: string | null; hideUploader: boolean; uploadedAt: string; isBackup?: boolean;
};

export function MyUploads({ items }: { items: Item[] }) {
  const [hidden, setHidden] = useState<Record<string, boolean>>(Object.fromEntries(items.map((i) => [i.fileId, i.hideUploader])));
  const { toast } = useToast();
  const router = useRouter();

  const [gone, setGone] = useState<Set<string>>(new Set());
  async function removeBackup(id: string) {
    const r = await fetch(`/api/account/uploads/${id}`, { method: "DELETE" });
    if (!r.ok) return toast({ tone: "error", title: "Couldn't remove the backup" });
    setGone((g) => new Set(g).add(id));
    toast({ tone: "success", title: "Backup copy removed" });
    router.refresh();
  }

  async function toggleHide(id: string, v: boolean) {
    setHidden((h) => ({ ...h, [id]: v }));
    const r = await fetch(`/api/account/uploads/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hideUploader: v }) });
    if (!r.ok) {
      setHidden((h) => ({ ...h, [id]: !v }));
      toast({ tone: "error", title: "Couldn't update" });
    } else {
      toast({ tone: "success", title: v ? "Now shown as Anonymous" : "Your name is shown" });
      router.refresh();
    }
  }

  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="border-b bg-surface-2 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 font-medium">Paper</th>
            <th className="px-4 py-2.5 font-medium">Stats</th>
            <th className="px-4 py-2.5 font-medium">Uploaded</th>
            <th className="px-4 py-2.5 font-medium">Show my name</th>
            <th className="px-4 py-2.5 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {items.filter((u) => !gone.has(u.fileId)).map((u) => (
            <tr key={u.fileId} className="border-b last:border-0">
              <td className="px-4 py-3">
                {u.status === "active" ? (
                  <Link href={`/papers/${u.paperId}`} className="group block">
                    <span className="flex items-center gap-2">
                      <span className="font-mono font-semibold group-hover:underline">{u.moduleCode}</span>
                      <TypeBadge type={u.assessmentType} number={u.assessmentNumber} />
                      <span className="tabular-nums text-muted-foreground">{u.academicYear} S{u.semester}</span>
                      {u.isBackup && <Badge variant="outline" title="Someone had already shared this paper; your copy is stored as a backup">Backup copy</Badge>}
                    </span>
                    <span className="block max-w-xs truncate text-xs text-muted-foreground">{u.moduleName}</span>
                  </Link>
                ) : (
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <span className="font-mono">{u.moduleCode}</span> {u.academicYear}{" "}
                    {u.status === "pending" && u.statusReason === "reports_review" ? (
                      <Badge variant="warning" title="Several students reported it; a moderator will restore it or remove it">Under review</Badge>
                    ) : u.status === "pending" ? (
                      <Badge variant="warning" title="The stored file went missing — re-uploading your copy restores it">File missing</Badge>
                    ) : (
                      <Badge variant="destructive">Removed</Badge>
                    )}
                  </span>
                )}
              </td>
              <td className="px-4 py-3 text-muted-foreground">
                {u.isBackup ? (
                  <span title="Stats belong to the main copy">—</span>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1"><Eye className="size-3.5" />{compactNumber(u.views)}</span>
                    <span className="ml-3 inline-flex items-center gap-1"><Download className="size-3.5" />{compactNumber(u.downloads)}</span>
                  </>
                )}
              </td>
              <td className="px-4 py-3 text-muted-foreground"><RelTime date={u.uploadedAt} /></td>
              <td className="px-4 py-3">
                {u.status === "active" && !u.isBackup && (
                  <span className="flex items-center gap-2">
                    <Switch checked={!hidden[u.fileId]} onCheckedChange={(v) => toggleHide(u.fileId, !v)} label="Show my name on this paper" />
                    {hidden[u.fileId] && <EyeOff className="size-4 text-muted-foreground" aria-label="Anonymous" />}
                  </span>
                )}
              </td>
              <td className="px-4 py-3 text-right">
                {u.status === "active" && u.isBackup && (
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => removeBackup(u.fileId)}>
                    <Trash2 /> Remove backup
                  </Button>
                )}
                {u.status === "active" && !u.isBackup && (
                  <EditPaperDialog compact paper={{ id: u.paperId, moduleCode: u.moduleCode, academicYear: u.academicYear, semester: u.semester, assessmentType: u.assessmentType, assessmentNumber: u.assessmentNumber }} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
