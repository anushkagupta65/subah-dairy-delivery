import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { AppError } from '../utils/http';

export { AppError };

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: err.errors[0] ? `${err.errors[0].path.join('.') || 'request'}: ${err.errors[0].message}` : 'Validation error',
      errors: err.flatten().fieldErrors,
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({ success: false, code: err.code, message: err.message, details: err.details });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    res.status(409).json({ success: false, code: 'DUPLICATE', message: 'Duplicate request or record' });
    return;
  }

  if ((err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ success: false, code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' });
    return;
  }

  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    code: 'INTERNAL',
    message: env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
}
