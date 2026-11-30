"use client";

import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

type Opts = { title: string; description?: React.ReactNode; confirmLabel?: string; destructive?: boolean };

/** Promise-based confirmation: `if (await confirm({ title: "…" })) …`. Render `dialog` once in the component. */
export function useConfirm() {
  const [opts, setOpts] = useState<Opts | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const confirm = useCallback((o: Opts) => {
    setOpts(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);
  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  };
  const dialog = (
    <Dialog
      open={!!opts}
      onClose={() => close(false)}
      size="sm"
      title={opts?.title ?? ""}
      description={opts?.description}
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>Cancel</Button>
          <Button variant={opts?.destructive ? "destructive" : "default"} onClick={() => close(true)}>{opts?.confirmLabel ?? "Confirm"}</Button>
        </>
      }
    />
  );
  return { confirm, dialog };
}
