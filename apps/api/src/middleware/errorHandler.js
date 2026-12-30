import { redactForLog } from './logRedactor.js';

export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export function errorHandler(err, req, res, _next) {
  const requestId = req?.requestId || 'unknown';

  if (err instanceof AppError) {
    res.status(err.status).json({
      code: err.code,
      message: err.message,
      requestId
    });
    return;
  }

  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    res.status(400).json({
      code: 'INVALID_QUERY',
      message: 'Malformed JSON request body.',
      requestId
    });
    return;
  }

  if (err?.code === 'P2002') {
    res.status(409).json({
      code: 'CONFLICT',
      message: 'A record with that unique value already exists.',
      requestId
    });
    return;
  }

  if (err?.code === 'P2023' || err?.code === 'P2003') {
    res.status(400).json({
      code: 'INVALID_INPUT',
      message: err.code === 'P2023'
        ? 'Invalid identifier or parameter format.'
        : 'Referenced record does not exist.',
      requestId
    });
    return;
  }

  console.error(
    JSON.stringify(
      redactForLog({
        requestId,
        code: err?.code || 'INTERNAL_ERROR',
        message: typeof err?.message === 'string' ? err.message : 'Unexpected error',
      })
    )
  );

  res.status(500).json({
    code: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred.',
    requestId
  });
}
