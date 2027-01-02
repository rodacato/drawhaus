import { ui } from "@/lib/ui";

export function NewDiagramButton({
  onClick,
  isCreating,
  disabled = false,
}: {
  readonly onClick: () => void;
  readonly isCreating: boolean;
  readonly disabled?: boolean;
}) {
  return (
    <button
      className={`${ui.btn} ${ui.btnPrimary} gap-2`}
      onClick={onClick}
      disabled={disabled || isCreating}
      type="button"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
      <span>{isCreating ? "Creating..." : "New Diagram"}</span>
    </button>
  );
}
