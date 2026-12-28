'use strict';

const assert = require('assert');
const { BadRequestException, HttpStatus, ServiceUnavailableException } = require('@nestjs/common');
const { Prisma } = require('@prisma/client');
const { GlobalExceptionFilter } = require('../dist/common/filters/global-exception.filter');

function createMockHost(method = 'POST', url = '/api/v1/templates') {
  let statusCode = null;
  let jsonBody = null;

  const response = {
    status(code) {
      statusCode = code;
      return response;
    },
    json(body) {
      jsonBody = body;
      return response;
    },
  };

  const request = { method, url };

  const host = {
    switchToHttp() {
      return {
        getResponse: () => response,
        getRequest: () => request,
      };
    },
  };

  return {
    host,
    getResult: () => ({ statusCode, jsonBody }),
  };
}

function run() {
  const filter = new GlobalExceptionFilter();

  // 1. body-parser PayloadTooLargeError (type: 'entity.too.large', status: 413)
  {
    const err = new Error('request entity too large');
    err.name = 'PayloadTooLargeError';
    err.type = 'entity.too.large';
    err.status = 413;
    err.statusCode = 413;
    err.expected = 1200000;
    err.limit = 1048576;

    const mock = createMockHost('POST', '/api/v1/templates');
    filter.catch(err, mock.host);
    const { statusCode, jsonBody } = mock.getResult();

    assert.strictEqual(statusCode, HttpStatus.PAYLOAD_TOO_LARGE);
    assert.strictEqual(jsonBody.success, false);
    assert.strictEqual(jsonBody.statusCode, 413);
    assert.strictEqual(jsonBody.message, 'Request payload exceeds the maximum allowed size.');
    assert.strictEqual(jsonBody.errors, null);
    assert.strictEqual(jsonBody.path, '/api/v1/templates');
    assert.strictEqual(typeof jsonBody.timestamp, 'string');
    assert(!('stack' in jsonBody), 'Must not expose stack trace');
    assert(!JSON.stringify(jsonBody).includes('1200000'), 'Must not expose internal parser metadata');
    assert(!JSON.stringify(jsonBody).includes('1048576'), 'Must not expose internal limit details');
  }

  // 2. type === 'entity.too.large' even without explicit status field
  {
    const err = new Error('too big');
    err.type = 'entity.too.large';

    const mock = createMockHost('POST', '/api/v1/templates');
    filter.catch(err, mock.host);
    const { statusCode, jsonBody } = mock.getResult();

    assert.strictEqual(statusCode, 413);
    assert.strictEqual(jsonBody.statusCode, 413);
    assert.strictEqual(jsonBody.success, false);
  }

  // 3. Valid http-errors style parser error with statusCode 413 and expose: true
  {
    const err = new Error('payload too large');
    err.statusCode = 413;
    err.expose = true;

    const mock = createMockHost('PATCH', '/api/v1/templates/abc');
    filter.catch(err, mock.host);
    const { statusCode, jsonBody } = mock.getResult();

    assert.strictEqual(statusCode, 413);
    assert.strictEqual(jsonBody.statusCode, 413);
    assert.strictEqual(jsonBody.path, '/api/v1/templates/abc');
  }

  // 4. Production mode also returns safe 413 without internals
  {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const err = new Error('request entity too large');
      err.type = 'entity.too.large';
      err.status = 413;

      const mock = createMockHost('POST', '/api/v1/templates');
      filter.catch(err, mock.host);
      const { statusCode, jsonBody } = mock.getResult();

      assert.strictEqual(statusCode, 413);
      assert.strictEqual(jsonBody.message, 'Request payload exceeds the maximum allowed size.');
      assert.strictEqual(jsonBody.errors, null);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  }

  // 5. Existing NestJS HttpException mapping preserved
  {
    const mock = createMockHost('POST', '/api/v1/templates');
    filter.catch(new BadRequestException('Invalid payload'), mock.host);
    const { statusCode, jsonBody } = mock.getResult();

    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonBody.message, 'Invalid payload');
  }

  // 6. Existing Prisma P2002 mapping preserved
  {
    const prismaErr = new Prisma.PrismaClientKnownRequestError('Unique failed', {
      code: 'P2002',
      clientVersion: '6.19.3',
    });
    const mock = createMockHost('POST', '/api/v1/users');
    filter.catch(prismaErr, mock.host);
    const { statusCode, jsonBody } = mock.getResult();

    assert.strictEqual(statusCode, 409);
    assert.strictEqual(jsonBody.statusCode, 409);
    assert.strictEqual(jsonBody.message, 'A record with the provided unique value already exists.');
  }

  // 7. MulterError LIMIT_FILE_SIZE -> 413 Payload Too Large
  {
    const err = new Error('File too large');
    err.name = 'MulterError';
    err.code = 'LIMIT_FILE_SIZE';

    const mock = createMockHost('POST', '/api/v1/assets/upload');
    filter.catch(err, mock.host);
    const { statusCode, jsonBody } = mock.getResult();

    assert.strictEqual(statusCode, 413);
    assert.strictEqual(jsonBody.statusCode, 413);
    assert.strictEqual(jsonBody.success, false);
    assert.strictEqual(jsonBody.message, 'Uploaded file exceeds the maximum allowed size.');
    assert.strictEqual(jsonBody.errors, null);
  }

  // 8. MulterError other codes -> 400 Bad Request
  {
    const err = new Error('Unexpected field');
    err.name = 'MulterError';
    err.code = 'LIMIT_UNEXPECTED_FILE';

    const mock = createMockHost('POST', '/api/v1/assets/upload');
    filter.catch(err, mock.host);
    const { statusCode, jsonBody } = mock.getResult();

    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonBody.statusCode, 400);
    assert.strictEqual(jsonBody.message, 'Invalid multipart file upload request.');
  }

  // 9. Unknown/unhandled errors still map safely to 500
  {
    const mock = createMockHost('GET', '/api/v1/unknown');
    filter.catch(new Error('unexpected failure'), mock.host);
    const { statusCode, jsonBody } = mock.getResult();

    assert.strictEqual(statusCode, 500);
    assert.strictEqual(jsonBody.message, 'Internal server error');
    assert.strictEqual(jsonBody.errors, null);
    assert(!('code' in jsonBody), 'Must not add code when absent');
  }

  // 10. HttpException with explicit sanitized code preserves code in response
  {
    const mock = createMockHost('POST', '/api/v1/email-verifier/check');
    filter.catch(
      new ServiceUnavailableException({
        code: 'PROVIDER_NOT_CONFIGURED',
        message: 'Email verification provider is not configured.',
      }),
      mock.host,
    );
    const { statusCode, jsonBody } = mock.getResult();

    assert.strictEqual(statusCode, 503);
    assert.strictEqual(jsonBody.code, 'PROVIDER_NOT_CONFIGURED');
    assert.strictEqual(jsonBody.message, 'Email verification provider is not configured.');
  }

  console.log('GLOBAL_EXCEPTION_FILTER_TESTS_PASSED (10/10)');
}

run();
