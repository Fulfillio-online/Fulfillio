import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

const STATUS_ERROR_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.METHOD_NOT_ALLOWED]: 'METHOD_NOT_ALLOWED',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.GONE]: 'GONE',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
  [HttpStatus.BAD_GATEWAY]: 'BAD_GATEWAY',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

interface ResolvedError {
  statusCode: number;
  errorCode: string;
  message: string | string[];
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  private mapPrismaKnownError(exception: any): ResolvedError {
    const code = String(exception?.code || '');
    const meta = exception?.meta || {};

    switch (code) {
      case 'P2002': {
        const target = Array.isArray(meta.target)
          ? meta.target.join(', ')
          : typeof meta.target === 'string'
            ? meta.target
            : '';
        return {
          statusCode: HttpStatus.CONFLICT,
          errorCode: 'UNIQUE_CONSTRAINT_VIOLATION',
          message: target
            ? `A record with this ${target} already exists.`
            : 'A record with this unique value already exists.',
        };
      }
      case 'P2025':
        return {
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: 'RECORD_NOT_FOUND',
          message:
            typeof meta.cause === 'string' && meta.cause.trim()
              ? meta.cause
              : 'Requested record was not found.',
        };
      case 'P2003': {
        const field =
          typeof meta.field_name === 'string' && meta.field_name.trim()
            ? meta.field_name
            : '';
        return {
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: 'FOREIGN_KEY_CONSTRAINT_FAILED',
          message: field
            ? `Invalid reference for field '${field}': related record does not exist.`
            : 'Invalid reference: related record does not exist.',
        };
      }
      case 'P2000':
        return {
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: 'VALUE_TOO_LONG',
          message: 'One or more input values exceed the maximum allowed length.',
        };
      case 'P2014':
        return {
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: 'RELATION_VIOLATION',
          message: 'The requested change violates a required relation constraint.',
        };
      case 'P1017':
      case 'P2024':
      case 'P2034':
        return {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          errorCode: `PRISMA_${code}`,
          message: 'Database service is temporarily busy or unavailable. Please retry.',
        };
      case 'P2021':
      case 'P2022':
      default:
        return {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          errorCode: `PRISMA_${code || 'REQUEST_ERROR'}`,
          message: 'Internal database error.',
        };
    }
  }

  private resolveException(exception: unknown): ResolvedError {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        return {
          statusCode,
          errorCode: STATUS_ERROR_CODES[statusCode] || 'HTTP_ERROR',
          message: exceptionResponse,
        };
      }

      const body = (exceptionResponse || {}) as Record<string, any>;
      const message = body.message ?? exception.message ?? 'Internal server error';
      const isValidationError =
        statusCode === HttpStatus.BAD_REQUEST && Array.isArray(body.message);
      const errorCode =
        typeof body.errorCode === 'string' && body.errorCode.trim()
          ? body.errorCode.trim()
          : isValidationError
            ? 'VALIDATION_ERROR'
            : STATUS_ERROR_CODES[statusCode] || 'HTTP_ERROR';

      return { statusCode, errorCode, message };
    }

    const err = exception as any;
    const isPrismaKnown =
      exception instanceof Prisma.PrismaClientKnownRequestError ||
      (typeof err?.code === 'string' &&
        /^P2\d{3}$/.test(err.code) &&
        err?.name === 'PrismaClientKnownRequestError');

    if (isPrismaKnown) {
      return this.mapPrismaKnownError(err);
    }

    const isPrismaValidation =
      exception instanceof Prisma.PrismaClientValidationError ||
      err?.name === 'PrismaClientValidationError';

    if (isPrismaValidation) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: 'DATABASE_VALIDATION_ERROR',
        message: 'Invalid database query parameters.',
      };
    }

    const isPrismaUnavailable =
      exception instanceof Prisma.PrismaClientInitializationError ||
      exception instanceof Prisma.PrismaClientRustPanicError ||
      err?.name === 'PrismaClientInitializationError' ||
      err?.name === 'PrismaClientRustPanicError';

    if (isPrismaUnavailable) {
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        errorCode: 'DATABASE_UNAVAILABLE',
        message: 'Database service is temporarily unavailable.',
      };
    }

    const isProd = process.env.NODE_ENV === 'production';
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      errorCode: 'INTERNAL_SERVER_ERROR',
      message: isProd
        ? 'Internal server error'
        : err?.message || 'Internal server error',
    };
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const { statusCode, errorCode, message } = this.resolveException(exception);
    const path = String(request?.url || '').split('?')[0];
    const method = request?.method || 'UNKNOWN';

    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `${method} ${path} -> ${statusCode} [${errorCode}]: ${JSON.stringify(message)}`,
        (exception as any)?.stack,
      );
    } else {
      this.logger.warn(
        `${method} ${path} -> ${statusCode} [${errorCode}]: ${JSON.stringify(message)}`,
      );
    }

    response.status(statusCode).json({
      statusCode,
      errorCode,
      message,
      path,
      timestamp: new Date().toISOString(),
    });
  }
}
