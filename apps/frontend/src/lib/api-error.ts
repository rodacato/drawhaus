/** Whether the server refused a request only because maintenance mode is on. */
export function isMaintenance(err: unknown): boolean {
  const response = (err as { response?: { status?: number; data?: { code?: string } } })?.response;
  return response?.status === 503 && response.data?.code === "maintenance";
}

export function getErrorMessage(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

/** For a toast: what happened, and then why the server refused it or what to do. */
export function explainFailure(err: unknown, whatHappened: string): string {
  const response = (err as { response?: { status?: number } })?.response;
  return `${whatHappened} ${nextStep(err, response?.status)}`;
}

function nextStep(err: unknown, status: number | undefined): string {
  if (status === undefined) return "Check your connection and try again.";
  if (status === 403) return "You do not have permission to do that.";
  if (status === 404) return "It is no longer there. Reload the page.";
  // The reason of a 409 is written for the person; the texts of the other statuses are not.
  if (status === 409) return getErrorMessage(err, "Reload the page and try again.");
  return "Try again in a moment.";
}

/** The Drive endpoints answer 409 when there is no usable connection to the Drive of the person. */
export function isDriveDisconnected(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 409;
}
