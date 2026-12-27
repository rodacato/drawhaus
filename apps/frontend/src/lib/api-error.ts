/** Whether the server refused a request only because maintenance mode is on. */
export function isMaintenance(err: unknown): boolean {
  const response = (err as { response?: { status?: number; data?: { code?: string } } })?.response;
  return response?.status === 503 && response.data?.code === "maintenance";
}

export function getErrorMessage(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

/** The Drive endpoints answer 409 when there is no usable connection to the Drive of the person. */
export function isDriveDisconnected(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 409;
}
