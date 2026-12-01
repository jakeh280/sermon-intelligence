"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { createPortal } from "react-dom";
import { loadPrivacyDialog } from "./lazyParts";

const PrivacyDialog = dynamic(() => loadPrivacyDialog().then((m) => m.PrivacyDialog));

// The one interactive part of the footer. The dialog renders into <body>
// because the footer's backdrop blur would otherwise become the containing
// block for the dialog's fixed positioning.
export function FooterLegal() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mx-auto max-w-6xl mt-12 pt-8 border-t border-white/5 flex flex-col items-center gap-3 text-center sm:flex-row sm:justify-between">
      <p className="text-xs text-zinc-400 font-semibold uppercase tracking-[0.18em]">
        © {new Date().getFullYear()} Overflow Creative. All Rights Reserved.
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs text-zinc-400 font-semibold uppercase tracking-[0.18em] hover:text-white transition-colors"
      >
        Privacy
      </button>
      {open && createPortal(<PrivacyDialog onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}
