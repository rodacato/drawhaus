import { describe, test, expect } from "vitest";
import type { ReactNode } from "react";
import { renderHook, act, screen } from "@testing-library/react";
import { ToastProvider, useToast } from "@/components/Toast";
import {
  useCollaborationFeedback,
  type CollaborationView,
} from "../lib/hooks/useCollaborationFeedback";

const ana = { userId: "user-ana", name: "Ana" };

function wrapper({ children }: { readonly children: ReactNode }) {
  return <ToastProvider>{children}</ToastProvider>;
}

function renderFeedback(view: CollaborationView = { presenceUsers: [ana], canEdit: true }) {
  const hook = renderHook(() => ({ feedback: useCollaborationFeedback(), toast: useToast() }), {
    wrapper,
  });
  hook.result.current.feedback.collabRef.current = view;
  return hook;
}

function toastCard(message: string): HTMLElement {
  const card = screen.getByText(message);
  expect(card.textContent).toBe(message);
  return card;
}

function isErrorToast(card: HTMLElement): boolean {
  return card.className.includes("text-error");
}

function feedbackToasts(): HTMLElement[] {
  return screen.queryAllByText(/you were editing|was replaced/);
}

describe("useCollaborationFeedback", () => {
  test("a conflict on one element names the collaborator, as info", () => {
    const { result } = renderFeedback();

    act(() => result.current.feedback.callbacks.onConflict(["a"], "user-ana"));

    expect(isErrorToast(toastCard("Ana changed an element you were editing"))).toBe(false);
  });

  test("a conflict on several elements counts them", () => {
    const { result } = renderFeedback();

    act(() => result.current.feedback.callbacks.onConflict(["a", "b", "c"], "user-ana"));

    toastCard("Ana changed 3 elements you were editing");
  });

  test("a collaborator missing from presence is 'Another user'", () => {
    const { result } = renderFeedback();

    act(() => result.current.feedback.callbacks.onConflict(["a"], "user-gone"));

    toastCard("Another user changed an element you were editing");
  });

  test("a remote delete names the collaborator and pluralises, as info", () => {
    const { result } = renderFeedback();

    act(() => {
      result.current.feedback.callbacks.onRemoteDelete(["a"], "user-ana");
      result.current.feedback.callbacks.onRemoteDelete(["a", "b"], "user-gone");
    });

    expect(isErrorToast(toastCard("Ana deleted an element you were editing"))).toBe(false);
    expect(isErrorToast(toastCard("Another user deleted 2 elements you were editing"))).toBe(false);
  });

  test("a replace that discarded edits is an error toast, singular and plural", () => {
    const { result } = renderFeedback();

    act(() => {
      result.current.feedback.callbacks.onEditsReplaced(["a"]);
      result.current.feedback.callbacks.onEditsReplaced(["a", "b"]);
    });

    const one = toastCard("The diagram was replaced; your changes to an element were discarded");
    const two = toastCard("The diagram was replaced; your changes to 2 elements were discarded");
    expect(isErrorToast(one)).toBe(true);
    expect(isErrorToast(two)).toBe(true);
  });

  test("names come from presence as it is when the event lands, not when the hook mounted", () => {
    const { result } = renderFeedback({ presenceUsers: [], canEdit: true });
    result.current.feedback.collabRef.current = { presenceUsers: [ana], canEdit: true };

    act(() => result.current.feedback.callbacks.onConflict(["a"], "user-ana"));

    toastCard("Ana changed an element you were editing");
  });

  test("a read-only user hears none of the three", () => {
    const { result } = renderFeedback({ presenceUsers: [ana], canEdit: false });

    act(() => {
      result.current.feedback.callbacks.onConflict(["a"], "user-ana");
      result.current.feedback.callbacks.onRemoteDelete(["a"], "user-ana");
      result.current.feedback.callbacks.onEditsReplaced(["a"]);
    });
    expect(feedbackToasts()).toHaveLength(0);

    act(() => result.current.toast("control", "info"));
    expect(screen.queryAllByText("control")).toHaveLength(1);
  });
});
