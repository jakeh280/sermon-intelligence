import Link from "next/link";
import { PrivacyDetails } from "./PrivacyDetails";
import { X } from "./icons";
import { ModalFrame } from "@/components/ModalFrame";

export function PrivacyDialog({ onClose }: { onClose: () => void }) {
  return (
    <ModalFrame
      onClose={onClose}
      titleId="privacy-dialog-title"
      align="bottom"
      panelClassName="w-full max-w-sm rounded-2xl border border-white/10 bg-zinc-950 p-6 shadow-2xl duration-200"
    >
        <div className="mb-4 flex items-center justify-between">
          <h3 id="privacy-dialog-title" className="text-sm font-bold text-white">Privacy</h3>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
            aria-label="Close privacy information"
            data-dialog-initial-focus
          >
            <X className="size-4" />
          </button>
        </div>
        <PrivacyDetails />
        <Link href="/privacy" className="mt-4 inline-block text-sm text-zinc-300 underline underline-offset-4">
          Open privacy page
        </Link>
    </ModalFrame>
  );
}
