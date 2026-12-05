import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

export interface RedisRateLimitResult {
  count: number;
  ttlMs: number;
}

/**
 * Shared Redis client wrapper for distributed rate limiting, idempotency locks,
 * and short-lived auth status caching.
 *
 * Designed to fail open / fall back gracefully when Redis is temporarily unreachable
 * so the API never hangs on offline queues.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private lastErrorLogAt = 0;

  constructor(private readonly configService?: ConfigService) {}

  onModuleInit() {
    this.initClient();
  }

  async onModuleDestroy() {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        this.client.disconnect();
      } finally {
        this.client = null;
      }
    }
  }

  private initClient(): Redis | null {
    if (this.client) return this.client;

    const redisUrl = this.configService?.get<string>('REDIS_URL') || process.env.REDIS_URL;
    const host = this.configService?.get<string>('REDIS_HOST') || process.env.REDIS_HOST || 'localhost';
    const port = Number(this.configService?.get<number>('REDIS_PORT') || process.env.REDIS_PORT || 6379);
    const password = this.configService?.get<string>('REDIS_PASSWORD') || process.env.REDIS_PASSWORD || undefined;

    const commonOpts = {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 1500,
      retryStrategy: (times: number) => Math.min(times * 500, 10_000),
    };

    const instance = redisUrl
      ? new Redis(redisUrl, commonOpts)
      : new Redis({ host, port, password, ...commonOpts });

    instance.on('error', (err) => {
      const now = Date.now();
      if (now - this.lastErrorLogAt > 30_000) {
        this.lastErrorLogAt = now;
        this.logger.warn(`Redis connection issue (falling back gracefully): ${err?.message || err}`);
      }
    });

    this.client = instance;
    instance.connect().catch(() => {
      // Handled by error listener and graceful fallback paths
    });

    return this.client;
  }

  isAvailable(): boolean {
    return this.client?.status === 'ready';
  }

  getClient(): Redis | null {
    return this.client;
  }

  async get(key: string): Promise<string | null> {
    if (!this.isAvailable() || !this.client) return null;
    try {
      return await this.client.get(key);
    } catch {
      return null;
    }
  }

  async set(key: string, value: string, ttlMs?: number): Promise<boolean> {
    if (!this.isAvailable() || !this.client) return false;
    try {
      if (ttlMs && ttlMs > 0) {
        await this.client.set(key, value, 'PX', ttlMs);
      } else {
        await this.client.set(key, value);
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Atomically sets a key only if it does not already exist (SET key value PX ttlMs NX).
   * Returns:
   * - true  if lock/key was acquired
   * - false if key already existed
   * - null  if Redis is unavailable / errored (caller should use fallback)
   */
  async setNx(key: string, value: string, ttlMs: number): Promise<boolean | null> {
    if (!this.isAvailable() || !this.client) return null;
    try {
      const res = await this.client.set(key, value, 'PX', ttlMs, 'NX');
      return res === 'OK';
    } catch {
      return null;
    }
  }

  async del(key: string): Promise<boolean> {
    if (!this.isAvailable() || !this.client) return false;
    try {
      await this.client.del(key);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Distributed fixed-window counter using Redis INCR + PEXPIRE.
   * Returns null if Redis is unavailable so callers can gracefully fall back.
   */
  async incrWithPexpire(key: string, windowMs: number): Promise<RedisRateLimitResult | null> {
    if (!this.isAvailable() || !this.client) return null;
    try {
      const count = await this.client.incr(key);
      if (count === 1) {
        await this.client.pexpire(key, windowMs);
        return { count, ttlMs: windowMs };
      }

      let ttlMs = await this.client.pttl(key);
      if (ttlMs < 0) {
        await this.client.pexpire(key, windowMs);
        ttlMs = windowMs;
      }
      return { count, ttlMs };
    } catch {
      return null;
    }
  }
}
