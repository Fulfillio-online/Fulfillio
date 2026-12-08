import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import * as compression from 'compression';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

function buildAllowedCorsOrigins(): Set<string> {
  const isProd = process.env.NODE_ENV === 'production';
  const configured = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const origins = new Set<string>([
    'https://fulfillio.online',
    'https://www.fulfillio.online',
    'https://api.fulfillio.online',
    ...configured,
  ]);

  if (!isProd) {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://localhost:3001');
  }

  return origins;
}

async function bootstrap() {
  // Disable Nest's default bodyParser so our custom json() middleware runs first
  // and reliably populates req.rawBody for HMAC-SHA256 webhook signature verification.
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  // Hide Express fingerprint header, configure proxy trust, and set defensive HTTP security headers
  const expressInstance = app.getHttpAdapter().getInstance();
  if (typeof expressInstance?.disable === 'function') {
    expressInstance.disable('x-powered-by');
  }
  if (
    typeof expressInstance?.set === 'function' &&
    (process.env.TRUST_PROXY === 'true' || process.env.NODE_ENV === 'production')
  ) {
    expressInstance.set('trust proxy', 1);
  }
  app.use((req: any, res: any, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    const reqPath = String(req?.path || req?.url || '').split('?')[0];
    if (reqPath === '/api/auth' || reqPath.startsWith('/api/auth/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(
    compression({
      threshold: 1024,
      filter: (req: any, res: any) => {
        if (req.method === 'HEAD' || res.statusCode === 204 || res.statusCode === 304) {
          return false;
        }
        const accept = String(req.headers?.accept || '').toLowerCase();
        const contentType = String(res.getHeader('content-type') || '').toLowerCase();
        if (accept.includes('text/event-stream') || contentType.includes('text/event-stream')) {
          return false;
        }
        if (res.getHeader('content-encoding') || req.headers?.['x-no-compression']) {
          return false;
        }
        return compression.filter(req, res);
      },
    }),
  );

  // Cap payload limit at 10MB and capture rawBody for HMAC webhook signature verification
  app.use(
    json({
      limit: '10mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(urlencoded({ extended: true, limit: '10mb' }));

  app.setGlobalPrefix('api');

  const allowedOrigins = buildAllowedCorsOrigins();

  app.enableCors({
    origin: (origin, callback) => {
      // Allow non-browser server-to-server requests (cURL, WooCommerce, Shopify, mobile)
      if (!origin) {
        return callback(null, true);
      }
      const cleanOrigin = origin.replace(/\/+$/, '');
      if (allowedOrigins.has(cleanOrigin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Fulfillio-Api-Key',
      'X-Api-Key',
      'X-Merchant-Code',
      'X-Fulfillio-Signature',
      'Idempotency-Key',
      'X-Staff-Id',
    ],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();

  const port = process.env.PORT || 4000;
  await app.listen(port);
  console.log(`[Fulfillio API] Running on http://localhost:${port}/api`);
}

bootstrap();
