"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EyeOff, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm";

/** Shown to moderators previewing a paper that's hidden from students. */
export function HiddenPaperBanner({ paperId, reason }: { paperId: string; reason: string | null }) {
  const [busy, setBusy] = useState<"restore" | "remove" | null>(null);
  const { toast } = useToast();
  const { confirm, dialog } = useConfirm();
  const router = useRouter();
  const byReports = reason === "reports_review";

  async function act(action: "dismiss" | "remove") {
    if (action === "remove" && !(await confirm({ title: "Remove this paper for good?", description: "Its file is deleted from storage and students can't get it back. This can't be undone.", confirmLabel: "Remove paper", destructive: true }))) return;
    setBusy(action === "dismiss" ? "restore" : "remove");
    const r = await fetch(`/api/admin/papers/${paperId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const j = (await r.json().catch(() => ({}))) as any;
    setBusy(null);
    if (!r.ok) return toast({ tone: "error", title: "Action failed", description: j?.error?.message });
    toast({ tone: "success", title: action === "dismiss" ? "Paper restored — students can see it again" : "Paper removed" });
    router.push("/admin");
  }

  return (
    <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-destructive/40 bg-destructive-soft/50 p-4 sm:flex-row sm:items-center" role="status">
      <EyeOff className="size-5 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">Hidden from students{byReports ? " after reports" : " — file missing"}</p>
        <p className="text-muted-foreground">You&apos;re seeing it because you&apos;re a moderator. {byReports ? "Check it, then restore it or remove it." : "Restore it once the file is back, or remove it."}</p>
      </div>
      {byReports && (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => act("dismiss")} loading={busy === "restore"} disabled={!!busy}><RotateCcw /> Restore</Button>
          <Button size="sm" variant="destructive" onClick={() => act("remove")} loading={busy === "remove"} disabled={!!busy}><Trash2 /> Remove</Button>
        </div>
      )}
      {dialog}
    </div>
  );
}
