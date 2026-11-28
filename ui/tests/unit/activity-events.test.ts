import { describe, expect, it, vi } from "vitest";
import { ACTIVITY_DATA_UPDATED, notifyActivityDataUpdated, onActivityDataChanged } from "@/lib/activityEvents";

function fakeDoc(state: "visible" | "hidden" = "visible") {
  const target = new EventTarget();
  return {
    get visibilityState() {
      return state;
    },
    set visibilityState(v: "visible" | "hidden") {
      state = v;
    },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    fire: () => target.dispatchEvent(new Event("visibilitychange")),
  };
}

describe("activity data events", () => {
  it("uses the agreed event name", () => {
    expect(ACTIVITY_DATA_UPDATED).toBe("activity-data-updated");
  });

  it("calls the listener when an import announces new Activity data", () => {
    const win = new EventTarget();
    const doc = fakeDoc();
    const onChange = vi.fn();
    onActivityDataChanged(onChange, win, doc);
    notifyActivityDataUpdated(win);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("calls the listener when the tab becomes visible, but not when it is hidden", () => {
    const doc = fakeDoc("hidden");
    const onChange = vi.fn();
    onActivityDataChanged(onChange, new EventTarget(), doc);
    doc.fire();
    expect(onChange).not.toHaveBeenCalled();
    doc.visibilityState = "visible";
    doc.fire();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("stops listening after the returned cleanup runs", () => {
    const win = new EventTarget();
    const doc = fakeDoc();
    const onChange = vi.fn();
    const stop = onActivityDataChanged(onChange, win, doc);
    stop();
    notifyActivityDataUpdated(win);
    doc.fire();
    expect(onChange).not.toHaveBeenCalled();
  });
});
