// Loaders for the parts of the page nobody needs before the first click. Each
// becomes its own chunk, so the start screen hydrates without them; the
// homepage prefetches them once the browser is idle.
export const loadMarkdown = () => import("@/components/Markdown");
export const loadResults = () => import("@/components/SermonResults");
export const loadHistoryModal = () => import("@/components/HistoryModal");
export const loadPrivacyDialog = () => import("@/components/PrivacyDialog");
export const loadDemoContent = () => import("@/lib/demoContent");

export function prefetchLazyParts() {
  void loadMarkdown();
  void loadResults();
  void loadHistoryModal();
  void loadDemoContent();
  void loadPrivacyDialog();
}
