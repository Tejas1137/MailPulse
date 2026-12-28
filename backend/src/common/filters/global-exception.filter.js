import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

const PRISMA_ERROR_MAP = {
  P2002: {
    status: HttpStatus.CONFLICT,
    message: 'A record with the provided unique value already exists.',
  },
  P2025: {
    status: HttpStatus.NOT_FOUND,
    message: 'The requested resource was not found.',
  },
  P2003: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Invalid reference to a related resource.',
  },
};

function isPayloadTooLargeError(exception) {
  if (!exception || typeof exception !== 'object') {
    return false;
  }

  const status = exception.status ?? exception.statusCode;
  return (
    exception.type === 'entity.too.large' ||
    (status === HttpStatus.PAYLOAD_TOO_LARGE &&
      (exception.name === 'PayloadTooLargeError' ||
        typeof exception.type === 'string' ||
        exception.expose === true))
  );
}

@Catch()
export class GlobalExceptionFilter {
  constructor() {
    this.logger = new Logger(GlobalExceptionFilter.name);
  }

  catch(exception, host) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();
    const isProduction = process.env.NODE_ENV === 'production';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let details = null;
    let errorCode = null;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (exceptionResponse && typeof exceptionResponse === 'object') {
        message = exceptionResponse.message || exception.message || message;
        details = exceptionResponse.errors || exceptionResponse.details || null;
        errorCode =
          typeof exceptionResponse.code === 'string' && exceptionResponse.code.trim()
            ? exceptionResponse.code.trim()
            : null;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = PRISMA_ERROR_MAP[exception.code];
      if (mapped) {
        status = mapped.status;
        message = mapped.message;
      } else {
        status = HttpStatus.BAD_REQUEST;
        message = 'Unable to process the database request.';
      }

      if (!isProduction) {
        this.logger.warn(`Prisma error code=${exception.code} on ${request.method} ${request.url}`);
      }
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      message = 'Invalid database request.';
      if (!isProduction) {
        this.logger.warn(`Prisma validation error on ${request.method} ${request.url}`);
      }
    } else if (
      exception instanceof Prisma.PrismaClientInitializationError ||
      exception instanceof Prisma.PrismaClientUnknownRequestError ||
      exception instanceof Prisma.PrismaClientRustPanicError
    ) {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = 'Internal server error';
      this.logger.error(
        isProduction
          ? `Prisma runtime error on ${request.method} ${request.url}`
          : `Prisma runtime error (${exception.name}) on ${request.method} ${request.url}`,
      );
    } else if (exception?.name === 'MulterError') {
      if (exception.code === 'LIMIT_FILE_SIZE') {
        status = HttpStatus.PAYLOAD_TOO_LARGE;
        message = 'Uploaded file exceeds the maximum allowed size.';
      } else {
        status = HttpStatus.BAD_REQUEST;
        message = 'Invalid multipart file upload request.';
      }
      details = null;
      if (!isProduction) {
        this.logger.warn(`Multipart error code=${exception.code} on ${request.method} ${request.url}`);
      }
    } else if (isPayloadTooLargeError(exception)) {
      status = HttpStatus.PAYLOAD_TOO_LARGE;
      message = 'Request payload exceeds the maximum allowed size.';
      details = null;
      if (!isProduction) {
        this.logger.warn(`Payload too large on ${request.method} ${request.url}`);
      }
    } else if (!isProduction) {
      this.logger.error(exception?.message || 'Unhandled error', exception?.stack);
    } else {
      this.logger.error(`Unhandled server error on ${request.method} ${request.url}`);
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      ...(errorCode ? { code: errorCode } : {}),
      message,
      errors: details,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
