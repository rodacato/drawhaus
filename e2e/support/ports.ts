/** Other ports let two worktrees run the suite at the same time, each with its own database. */
export const API_PORT = process.env.E2E_API_PORT ?? "4000";
export const WEB_PORT = process.env.E2E_WEB_PORT ?? "5173";
export const API_URL = `http://localhost:${API_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;
