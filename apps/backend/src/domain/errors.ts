export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export class NotFoundError extends DomainError {
  constructor(resource: string) {
    super("NOT_FOUND", `${resource} not found`);
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = "Insufficient permissions") {
    super("FORBIDDEN", message);
  }
}

export class ConflictError extends DomainError {
  constructor(message: string) {
    super("CONFLICT", message);
  }
}

/** Raised by a change that would leave an instance with users and no active admin. */
export class LastAdminError extends ConflictError {
  constructor() {
    super("This is the only active admin. Make somebody else an admin first.");
  }
}

export class TagNameTakenError extends ConflictError {
  constructor() {
    super("You already have a tag with that name. Use another name.");
  }
}

export class ExpiredError extends DomainError {
  constructor(resource: string) {
    super("EXPIRED", `${resource} has expired`);
  }
}

export class UnauthorizedError extends DomainError {
  constructor() {
    super("UNAUTHORIZED", "Unauthorized");
  }
}

export class InvalidInputError extends DomainError {
  constructor(message = "Invalid input") {
    super("INVALID_INPUT", message);
  }
}

export class BusyError extends DomainError {
  constructor(message: string) {
    super("BUSY", message);
  }
}

export class MaintenanceError extends DomainError {
  constructor() {
    super("MAINTENANCE", "Drawhaus is under maintenance. Please try again in a few minutes.");
  }
}

export class DriveTokenError extends DomainError {
  constructor(message = "Google Drive authorization required") {
    super("DRIVE_TOKEN_ERROR", message);
  }
}
