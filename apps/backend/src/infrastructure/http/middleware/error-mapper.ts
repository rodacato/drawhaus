import {
  DomainError,
  NotFoundError,
  ForbiddenError,
  ConflictError,
  ExpiredError,
  UnauthorizedError,
  InvalidInputError,
  DriveTokenError,
  BusyError,
  MaintenanceError,
} from "../../../domain/errors";

export function domainErrorToStatus(error: DomainError): number {
  if (error instanceof UnauthorizedError) return 401;
  // Not 401: the frontend reads that as an ended session and leaves the page for /login.
  if (error instanceof DriveTokenError) return 409;
  if (error instanceof ForbiddenError) return 403;
  if (error instanceof NotFoundError) return 404;
  if (error instanceof ConflictError) return 409;
  if (error instanceof ExpiredError) return 410;
  if (error instanceof InvalidInputError) return 400;
  if (error instanceof BusyError) return 429;
  if (error instanceof MaintenanceError) return 503;
  return 500;
}
