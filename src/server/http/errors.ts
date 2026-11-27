/** Typed API error with a stable code; the client maps codes to Indonesian text (src/copy/id.ts errors). */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

export const Errors = {
  unauthenticated: () => new ApiError(401, 'UNAUTHENTICATED'),
  forbidden: () => new ApiError(403, 'FORBIDDEN'),
  csrf: () => new ApiError(403, 'CSRF'),
  validation: (detail?: string) => new ApiError(400, 'VALIDATION', detail),
  notFound: () => new ApiError(404, 'NOT_FOUND'),
  conflict: (detail?: string) => new ApiError(409, 'CONFLICT', detail),
  rateLimited: () => new ApiError(429, 'RATE_LIMITED'),
  consentRequired: () => new ApiError(403, 'CONSENT_REQUIRED'),
  photoConsentRequired: () => new ApiError(403, 'PHOTO_CONSENT_REQUIRED'),
  aiUnavailable: () => new ApiError(503, 'AI_UNAVAILABLE'),
  aiFailed: () => new ApiError(502, 'AI_FAILED'),
  photoLimit: () => new ApiError(429, 'PHOTO_LIMIT'),
  tooLarge: () => new ApiError(413, 'PAYLOAD_TOO_LARGE'),
  unsupportedMedia: () => new ApiError(415, 'UNSUPPORTED_MEDIA'),
  emailUnavailable: () => new ApiError(503, 'EMAIL_UNAVAILABLE'),
  emailFailed: () => new ApiError(502, 'EMAIL_FAILED'),
  emailLimit: () => new ApiError(429, 'EMAIL_LIMIT'),
};
