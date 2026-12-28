"use client";

import React, { useRef } from "react";
import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";

export function WorkspaceNavigation({ children }: { children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  React.useEffect(() => { dialog.current?.close(); }, [pathname]);
  return <>
    <div className="workspace-desktop-navigation">{children}</div>
    <button ref={trigger} type="button" className="workspace-menu-trigger btn btn-secondary" onClick={() => dialog.current?.showModal()} aria-haspopup="dialog"><Menu size={20} /> Workspace menu</button>
    <dialog ref={dialog} className="workspace-nav-dialog" aria-label="Workspace navigation" onClose={() => trigger.current?.focus()} onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="workspace-dialog-heading"><strong>Workspace menu</strong><button type="button" className="btn btn-secondary" aria-label="Close workspace menu" onClick={() => dialog.current?.close()}><X size={20} /></button></div>
      <div onClick={(event) => { if ((event.target as HTMLElement).closest("a")) dialog.current?.close(); }}>{children}</div>
    </dialog>
  </>;
}
