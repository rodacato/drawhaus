import { useLocation } from "react-router-dom";
import type { ReturnState } from "@/lib/dashboard-url";

/** Goes with every navigation to a board, so that the board can lead back here. */
export function useReturnState(): ReturnState {
  const { pathname, search } = useLocation();
  return { from: pathname + search };
}
