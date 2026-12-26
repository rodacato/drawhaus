import type { ReactNode } from "react";

/**
 * The title and the state of a board, over its canvas. The toolbar of the editor is in the middle
 * of the first row and measures about 560 px. The bar stays at its left when the title has at least
 * 290 px there, and otherwise goes below it, past the narrow panel of styles.
 * `topBarEnd` in ExcalidrawCanvas follows the same rule.
 */
export function CanvasTopBar({ children }: { readonly children: ReactNode }) {
  return (
    <div className="@container pointer-events-none absolute inset-x-0 top-0 z-20">
      <div className="absolute left-2 top-17 flex max-w-[calc(100cqw-1rem)] flex-col gap-1 @min-[600px]:left-18 @min-[600px]:max-w-[calc(100cqw-6rem)] @min-[1180px]:left-2 @min-[1180px]:top-3 @min-[1180px]:max-w-[calc((100cqw-560px)/2-1rem)]">
        {children}
      </div>
    </div>
  );
}
