import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { ServerErrorFilter } from './common/http/server-error.filter';
import { installJsonBodyParser, installVoipWebhookSupport } from './common/http/json-body';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { IoAdapter } from '@nestjs/platform-socket.io';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import fastifyCookie from '@fastify/cookie';
import { join } from 'path';
import * as fs from 'fs';
import { AppModule } from './app.module';
import { LoggerService } from './modules/logger/logger.service';
import { setUploadResponseHeaders } from './modules/messaging/upload-utils';
import axios from 'axios';

/**
 * Attach the shared INTERNAL_SERVICE_SECRET to every outgoing axios call that targets the
 * admin backend (ADMIN_BACKEND_URL) — and only those, so the secret never reaches third parties.
 * The admin backend's InternalServiceGuard rejects internal calls without it.
 */
function installInternalServiceAuth(): void {
  const adminBase = (process.env.ADMIN_BACKEND_URL || '').replace(/\/+$/, '');
  const secret = process.env.INTERNAL_SERVICE_SECRET || '';
  if (!adminBase || !secret) return;
  axios.interceptors.request.use((config) => {
    const url = `${config.baseURL || ''}${config.url || ''}`;
    if (url === adminBase || url.startsWith(`${adminBase}/`)) {
      (config.headers as any)['x-internal-service-key'] = secret;
    }
    return config;
  });
}

async function bootstrap() {

  // Ensure uploads directory exists
  const uploadsDir = join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ logger: false }), // Fastify's own logger disabled — Winston handles everything
  );

  // Enable graceful shutdown on SIGTERM / SIGINT for Docker containers
  app.enableShutdownHooks();

  // After app creation so ConfigModule has loaded .env into process.env (local dev)
  installInternalServiceAuth();

  // Wire ALL NestJS Logger calls (in every module) through our Winston LoggerService
  const logger = app.get(LoggerService);
  app.useLogger(logger);

  // WebSocket adapter for Socket.io - must be set before plugins
  app.useWebSocketAdapter(new IoAdapter(app));

  const configService = app.get(ConfigService);

  // Register cookie plugin for HttpOnly cookies
  await app.register(fastifyCookie as any, {
    secret: configService.get<string>(
      'COOKIE_SECRET',
      'your-cookie-secret-change-in-production',
    ),
  });

  // Register multipart for file uploads
  await app.register(multipart as any, {
    limits: {
      fileSize: 5 * 1024 * 1024, // 5MB
      files: 1,
    },
  });

  // Serve static files (uploads)
  await app.register(fastifyStatic as any, {
    root: uploadsDir,
    prefix: '/uploads/',
    index: false,
    list: false,
    dotfiles: 'deny',
    // SECURITY: nosniff + sandbox CSP + forced download for non-media types,
    // so an uploaded file can never execute script on the API origin.
    setHeaders: (res: any, filePath: string) => setUploadResponseHeaders(res, filePath),
  });

  // Register Fastify content type parsers for ADMS biometric terminals (text/plain, octet-stream)
  const fastifyInstance = app.getHttpAdapter().getInstance();
  if (fastifyInstance && typeof fastifyInstance.addContentTypeParser === 'function') {
    fastifyInstance.addContentTypeParser('text/plain', { parseAs: 'string' }, (_req: any, body: any, done: any) => {
      done(null, body);
    });
    fastifyInstance.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req: any, body: any, done: any) => {
      done(null, body ? body.toString('utf-8') : '');
    });
    // Terminals also post form-encoded or untyped bodies (e.g. POST /iclock/registry). Read those as
    // text on /iclock only; every other route keeps refusing a content type it does not know (415).
    fastifyInstance.addContentTypeParser('*', { parseAs: 'string' }, (req: any, body: any, done: any) => {
      const url = String(req.url ?? '');
      if (url.startsWith('/iclock') || url.startsWith('/fleet/osmand')) return done(null, body ?? '');
      const err: any = new Error('Unsupported Media Type');
      err.statusCode = 415;
      return done(err, undefined);
    });
  }

  // Global prefix (excluding /iclock and /fleet/osmand routes so device root requests connect directly)
  const apiPrefix = configService.get<string>('API_PREFIX', 'api/v1');
  app.setGlobalPrefix(apiPrefix, {
    exclude: ['iclock/(.*)', 'iclock', 'fleet/osmand/(.*)', 'fleet/osmand'],
  });

  // Validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // A 500 is logged with its method, path and stack (Nest's own line has only the message).
  app.useGlobalFilters(new ServerErrorFilter(app.get(HttpAdapterHost).httpAdapter));

  // CORS — restrict to whitelisted origins only
  // Set CORS_ORIGINS in .env as a comma-separated list of allowed origins.
  // Example: CORS_ORIGINS=https://app.humanitas.io,https://admin.humanitas.io
  const corsOriginsEnv = configService.get<string>('CORS_ORIGINS', 'http://localhost:1300');
  const allowedOrigins = corsOriginsEnv
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, Postman in dev)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      // Match *.ziontech.tech (including any subdomain, optional port, and protocol)
      if (
        /^https?:\/\/([a-zA-Z0-9-]+\.)*ziontech\.tech(:\d+)?$/i.test(origin) ||
        origin.toLowerCase() === 'https://ziontech.tech' ||
        origin.toLowerCase() === 'http://ziontech.tech'
      ) {
        return callback(null, true);
      }
      if (origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')) {
        return callback(null, true);
      }
      // Return null, false to reject origin without throwing unhandled 500 error in Fastify
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
    allowedHeaders: [
      'Content-Type',
      'content-type',
      'Authorization',
      'authorization',
      'X-Tenant-ID',
      'x-tenant-id',
      'X-Tenant-Slug',
      'x-tenant-slug',
      'X-Company-ID',
      'x-company-id',
      'X-Branch-ID',
      'x-branch-id',
      'x-client-platform',
      'x-client-device',
      'x-app-version',
      'Accept',
      'accept',
      'Origin',
      'origin',
      'Pragma',
      'pragma',
      'Cache-Control',
      'cache-control',
      'If-Modified-Since',
      'if-modified-since',
      'X-Fleet-Gateway-Secret',
      'x-fleet-gateway-secret',
      'X-Device-Token',
      'x-device-token',
      'X-Requested-With',
      'x-requested-with',
    ],
    credentials: true,
  });

  // Swagger documentation
  if (configService.get<string>('NODE_ENV') !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Tenant API')
      .setDescription('Multi-tenant SaaS API for tenant users')
      .setVersion('1.0')
      .addBearerAuth()
      .addApiKey(
        { type: 'apiKey', name: 'X-Tenant-ID', in: 'header' },
        'tenant-id',
      )
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document, {
      useGlobalPrefix: false,
    });
  }

  const port = configService.get<number>('PORT', 3001);

  // Actions without data (POST /x/:id/authorize) come with Content-Type application/json and no body;
  // Fastify's own parser answers 400. Ours reads an empty body as {}. It has to replace Nest's JSON parser
  // after init, or the API does not start (common/http/json-body.ts).
  await installJsonBodyParser(app);
  installVoipWebhookSupport(app);
  await app.listen(port, '0.0.0.0');

  logger.log(`Tenant API is running on: http://localhost:${port}/${apiPrefix}`, 'Bootstrap');
  logger.log(`Swagger docs: http://localhost:${port}/docs`, 'Bootstrap');
}

bootstrap();

