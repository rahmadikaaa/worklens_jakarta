// One shared signal: "the Activity Master changed" (a successful import). Pages that show data derived from it
// (the Workflow page) listen and reload from the service. Nothing here reads or writes data.

export const ACTIVITY_DATA_UPDATED = "activity-data-updated";

/** Call after an import has completed successfully. Same-window listeners reload at once. */
export function notifyActivityDataUpdated(target: EventTarget = window): void {
  target.dispatchEvent(new Event(ACTIVITY_DATA_UPDATED));
}

/** Calls `onChange` when `activity-data-updated` fires, and when this tab becomes visible again (the fallback for an
 *  import done in another tab or window). Returns the function that removes both listeners. */
export function onActivityDataChanged(
  onChange: () => void,
  target: EventTarget = window,
  doc: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener"> = document,
): () => void {
  const onVisible = () => {
    if (doc.visibilityState === "visible") onChange();
  };
  target.addEventListener(ACTIVITY_DATA_UPDATED, onChange);
  doc.addEventListener("visibilitychange", onVisible);
  return () => {
    target.removeEventListener(ACTIVITY_DATA_UPDATED, onChange);
    doc.removeEventListener("visibilitychange", onVisible);
  };
}
