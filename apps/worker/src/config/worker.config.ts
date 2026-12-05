import * as dotenv from 'dotenv';
dotenv.config();

function resolveRedisConfig() {
  const redisUrl = (process.env.REDIS_URL || '').trim();
  if (redisUrl) {
    try {
      const parsed = new URL(redisUrl);
      return {
        host: parsed.hostname || 'localhost',
        port: parsed.port ? Number(parsed.port) : 6379,
        username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
        password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
        ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
      };
    } catch {
      // fall through
    }
  }
  return {
    host: process.env.REDIS_HOST || 'localhost',
    port: Number(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
  };
}

export const workerConfig = {
  redis: resolveRedisConfig(),
  couriers: {
    steadfast: {
      baseUrl: process.env.STEADFAST_BASE_URL || 'https://portal.packzy.com/api/v1',
      apiKey: process.env.STEADFAST_API_KEY || '',
      secretKey: process.env.STEADFAST_SECRET_KEY || '',
    },
    pathao: {
      baseUrl: process.env.PATHAO_BASE_URL || 'https://api-hermes.pathao.com',
      clientId: process.env.PATHAO_CLIENT_ID || '',
      clientSecret: process.env.PATHAO_CLIENT_SECRET || '',
      username: process.env.PATHAO_USERNAME || '',
      password: process.env.PATHAO_PASSWORD || '',
    },
    redx: {
      baseUrl: process.env.REDX_BASE_URL || 'https://openapi.redx.com.bd/v1.0.0-beta',
      token: process.env.REDX_API_TOKEN || '',
    },
  },
  storage: {
    invoicesDir: process.env.INVOICES_DIR || './uploads/invoices',
  },
  pdf: {
    concurrency: Number(process.env.PDF_WORKER_CONCURRENCY) || 3,
    maxJobsPerBrowser: Number(process.env.PDF_MAX_JOBS_PER_BROWSER) || 200,
    idleTimeoutMs: Number(process.env.PDF_BROWSER_IDLE_TIMEOUT_MS) || 5 * 60 * 1000,
  },
};
