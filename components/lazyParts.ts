// Keep the initial form independent of results, dialogs, and demo content.
export const loadMarkdown = () => import("@/components/Markdown");
export const loadResults = () => import("@/components/SermonResults");
export const loadHistoryModal = () => import("@/components/HistoryModal");
export const loadPrivacyDialog = () => import("@/components/PrivacyDialog");
export const loadDemoContent = () => import("@/lib/demoContent");
export const loadClipVerification = () => import("@/lib/verifiedClips");

export function prefetchLazyParts() {
  void Promise.all([loadResults(), loadHistoryModal(), loadPrivacyDialog()]).catch(() => {});
}

export function prefetchMarkdown() {
  void loadMarkdown().catch(() => {});
}
