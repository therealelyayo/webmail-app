/**
 * RFC-7807 compliant RESTful API Error hierarchy & formatter.
 */

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  code: string;
  requestId: string;
  timestamp: string;
  fields?: Record<string, string>;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly title: string;
  public readonly fields?: Record<string, string>;

  constructor(params: {
    status: number;
    code: string;
    title: string;
    detail: string;
    fields?: Record<string, string>;
  }) {
    super(params.detail);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.title = params.title;
    this.fields = params.fields;
  }
}

export class ValidationError extends ApiError {
  constructor(detail: string, fields?: Record<string, string>) {
    super({
      status: 400,
      code: 'VALIDATION_ERROR',
      title: 'Invalid Request Payload',
      detail,
      fields,
    });
  }
}

export class UnauthorizedError extends ApiError {
  constructor(detail = 'Valid Bearer JWT token is required to access this endpoint.') {
    super({
      status: 401,
      code: 'UNAUTHORIZED',
      title: 'Authentication Required',
      detail,
    });
  }
}

export class ForbiddenError extends ApiError {
  constructor(detail = 'Insufficient scope or resource permissions.') {
    super({
      status: 403,
      code: 'FORBIDDEN',
      title: 'Access Denied',
      detail,
    });
  }
}

export class NotFoundError extends ApiError {
  constructor(resource: string, id?: string) {
    super({
      status: 404,
      code: 'NOT_FOUND',
      title: 'Resource Not Found',
      detail: id ? `${resource} '${id}' was not found.` : `${resource} was not found.`,
    });
  }
}

export class ConflictError extends ApiError {
  constructor(detail: string) {
    super({
      status: 409,
      code: 'CONFLICT',
      title: 'State Conflict',
      detail,
    });
  }
}

export class RateLimitError extends ApiError {
  constructor(retryAfterSeconds = 60) {
    super({
      status: 429,
      code: 'RATE_LIMITED',
      title: 'Too Many Requests',
      detail: `Rate limit exceeded. Retry after ${retryAfterSeconds} seconds.`,
    });
  }
}

export function formatProblemDetails(err: unknown, requestId: string): ProblemDetails {
  const timestamp = new Date().toISOString();

  if (err instanceof ApiError) {
    return {
      type: `https://api.webmailclient.ai/errors/${err.code.toLowerCase()}`,
      title: err.title,
      status: err.status,
      detail: err.message,
      code: err.code,
      requestId,
      timestamp,
      ...(err.fields ? { fields: err.fields } : {}),
    };
  }

  return {
    type: 'https://api.webmailclient.ai/errors/internal_error',
    title: 'Internal Server Error',
    status: 500,
    detail: 'An unexpected server error occurred. The incident has been logged.',
    code: 'INTERNAL_ERROR',
    requestId,
    timestamp,
  };
}
