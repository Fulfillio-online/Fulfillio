import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as crypto from 'crypto';
import {
  RATE_LIMIT_KEY,
  RateLimitOptions,
  SKIP_RATE_LIMIT_KEY,
} from '../decorators/rate-limit.decorator';
import { RedisService } from '../../redis/redis.service';

interface BucketEntry {
  count: number;
  resetAt: number;
}

const DEFAULT_RATE_LIMIT: RateLimitOptions = {
  limit: 120,
  windowMs: 60_000,
  scope: 'global',
};

/**
 * Global API rate-limiting guard.
 * Enforces 120 req/min default per API key / authenticated user / IP,
 * with tighter per-route overrides (e.g. auth login brute-force protection).
 *
 * Uses Redis (INCR + PEXPIRE) so counters survive restarts and are shared
 * across horizontally scaled instances, with graceful in-memory fallback
 * if Redis is temporarily unreachable.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly fallbackBuckets = new Map<string, BucketEntry>();
  private lastCleanupAt = Date.now();

  constructor(
    private readonly reflector: Reflector,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') {
      return true;
    }

    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) {
      return true;
    }

    const options =
      this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || DEFAULT_RATE_LIMIT;

    const http = context.switchToHttp();
    const request = http.getRequest();
    const response = http.getResponse();

    const now = Date.now();
    const identifier = this.extractClientIdentifier(request);
    const scope = options.scope || `${request.method}:${request.route?.path || request.path || 'global'}`;
    const bucketKey = `${scope}:${identifier}`;

    let count: number;
    let resetAt: number;

    const redisResult = await this.redis?.incrWithPexpire(`ratelimit:${bucketKey}`, options.windowMs);
    if (redisResult) {
      count = redisResult.count;
      resetAt = now + redisResult.ttlMs;
    } else {
      // Graceful local fallback when Redis is temporarily unreachable
      this.cleanupExpiredFallbackBuckets(now);
      let entry = this.fallbackBuckets.get(bucketKey);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + options.windowMs };
        this.fallbackBuckets.set(bucketKey, entry);
      }
      entry.count += 1;
      count = entry.count;
      resetAt = entry.resetAt;
    }

    const remaining = Math.max(0, options.limit - count);
    const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));

    if (typeof response?.setHeader === 'function') {
      response.setHeader('X-RateLimit-Limit', String(options.limit));
      response.setHeader('X-RateLimit-Remaining', String(remaining));
      response.setHeader('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
    }

    if (count > options.limit) {
      if (typeof response?.setHeader === 'function') {
        response.setHeader('Retry-After', String(retryAfterSec));
      }
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Rate limit exceeded (${options.limit} requests per ${Math.round(options.windowMs / 1000)}s). Retry after ${retryAfterSec}s.`,
          error: 'Too Many Requests',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private static readonly MAX_FALLBACK_BUCKETS = 10_000;

  private extractClientIdentifier(request: any): string {
    const rawApiKey = request?.headers?.['x-fulfillio-api-key'] || request?.headers?.['x-api-key'];
    const apiKey = Array.isArray(rawApiKey) ? rawApiKey[0] : rawApiKey;
    if (typeof apiKey === 'string' && apiKey.trim()) {
      const digest = crypto.createHash('sha256').update(apiKey.trim()).digest('hex').slice(0, 16);
      return `key:${digest}`;
    }

    if (request?.user?.sub) {
      return `usr:${request.user.sub}`;
    }
    if (request?.merchant?.id) {
      return `mrc:${request.merchant.id}`;
    }

    // Rely on Express's req.ip (respects configured `trust proxy`) rather than raw spoofable headers
    const ip =
      (typeof request?.ip === 'string' && request.ip.trim()) ||
      request?.socket?.remoteAddress ||
      'unknown';
    return `ip:${ip}`;
  }

  private cleanupExpiredFallbackBuckets(now: number): void {
    const needsPeriodicSweep = now - this.lastCleanupAt >= 60_000;
    const overCapacity = this.fallbackBuckets.size >= RateLimitGuard.MAX_FALLBACK_BUCKETS;
    if (!needsPeriodicSweep && !overCapacity) {
      return;
    }
    this.lastCleanupAt = now;
    for (const [key, entry] of this.fallbackBuckets.entries()) {
      if (entry.resetAt <= now) {
        this.fallbackBuckets.delete(key);
      }
    }
    // Hard cap to prevent unbounded memory growth under IP-flooding when Redis is offline
    if (this.fallbackBuckets.size >= RateLimitGuard.MAX_FALLBACK_BUCKETS) {
      const excess = this.fallbackBuckets.size - Math.floor(RateLimitGuard.MAX_FALLBACK_BUCKETS * 0.8);
      let evicted = 0;
      for (const key of this.fallbackBuckets.keys()) {
        this.fallbackBuckets.delete(key);
        evicted += 1;
        if (evicted >= excess) break;
      }
    }
  }
}
