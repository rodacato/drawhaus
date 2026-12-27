export function getErrorMessage(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

/** The Drive endpoints answer 409 when there is no usable connection to the Drive of the person. */
export function isDriveDisconnected(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 409;
}
