import 'reflect-metadata';
import 'dotenv/config';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { ResponseTransformInterceptor } from './common/interceptors/response-transform.interceptor';
import {
  ALLOWED_CORS_HEADERS,
  isSwaggerEnabled,
  isSwaggerPath,
  resolveCorsOrigins,
  resolveTrustProxy,
} from './config/security-http.util';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const nodeEnv = process.env.NODE_ENV || 'development';
  const swaggerEnabled = isSwaggerEnabled(nodeEnv, process.env.ENABLE_SWAGGER);

  const app = await NestFactory.create(AppModule);
  const trustProxy = resolveTrustProxy(process.env.TRUST_PROXY);
  app.set('trust proxy', trustProxy);
  app.useBodyParser('json', { limit: '1mb' });

  const apiHelmet = helmet({
    crossOriginEmbedderPolicy: false,
  });
  const docsHelmet = helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  });

  app.use((req, res, next) => {
    if (swaggerEnabled && isSwaggerPath(req.path)) {
      return docsHelmet(req, res, next);
    }
    return apiHelmet(req, res, next);
  });

  app.use(cookieParser());

  const apiPrefix = 'api/v1';
  app.setGlobalPrefix(apiPrefix);

  const corsOrigins = resolveCorsOrigins(process.env.FRONTEND_URL, nodeEnv);
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [...ALLOWED_CORS_HEADERS],
  });

  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(new ResponseTransformInterceptor());

  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Email Marketing SaaS API')
      .setDescription(
        'REST API documentation for the Email Marketing SaaS platform.',
      )
      .setVersion('1.0.0')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          in: 'header',
          name: 'Authorization',
          description: 'Provide a valid JWT access token.',
        },
        'bearer',
      )
      .addApiKey(
        {
          type: 'apiKey',
          name: 'X-API-Key',
          in: 'header',
          description: 'Organization API key (mp_live_...) for /api/v1/public-api/* endpoints.',
        },
        'api-key',
      )
      .build();

    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, swaggerDocument);
  }

  app.enableShutdownHooks();

  const port = parseInt(process.env.PORT, 10) || 4000;
  await app.listen(port);
  logger.log(`Backend running at http://localhost:${port}/${apiPrefix}`);
  if (swaggerEnabled) {
    if (nodeEnv === 'production') {
      logger.warn('Swagger docs explicitly enabled in production via ENABLE_SWAGGER.');
    }
    logger.log(`Swagger docs available at http://localhost:${port}/api/docs`);
  } else {
    logger.log('Swagger docs disabled.');
  }
}

if (require.main === module) {
  bootstrap().catch((error) => {
    console.error('Failed to bootstrap NestJS backend:', error);
    process.exit(1);
  });
}
