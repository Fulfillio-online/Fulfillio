import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as crypto from 'crypto';
import {
  RATE_LIMIT_KEY,
  RateLimitOptions,
  SKIP_RATE_LIMIT_KEY,
} from '../decorators/rate-limit.decorator';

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
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, BucketEntry>();
  private lastCleanupAt = Date.now();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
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
    this.cleanupExpiredBuckets(now);

    const identifier = this.extractClientIdentifier(request);
    const scope = options.scope || `${request.method}:${request.route?.path || request.path || 'global'}`;
    const bucketKey = `${scope}:${identifier}`;

    let entry = this.buckets.get(bucketKey);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + options.windowMs };
      this.buckets.set(bucketKey, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, options.limit - entry.count);
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    if (typeof response?.setHeader === 'function') {
      response.setHeader('X-RateLimit-Limit', String(options.limit));
      response.setHeader('X-RateLimit-Remaining', String(remaining));
      response.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));
    }

    if (entry.count > options.limit) {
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

    const forwarded = request?.headers?.['x-forwarded-for'];
    const realIp = request?.headers?.['x-real-ip'];
    const ip =
      (typeof realIp === 'string' && realIp.trim()) ||
      (typeof forwarded === 'string' && forwarded.split(',')[0]?.trim()) ||
      request?.ip ||
      request?.socket?.remoteAddress ||
      'unknown';
    return `ip:${ip}`;
  }

  private cleanupExpiredBuckets(now: number): void {
    if (now - this.lastCleanupAt < 60_000 && this.buckets.size < 5000) {
      return;
    }
    this.lastCleanupAt = now;
    for (const [key, entry] of this.buckets.entries()) {
      if (entry.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}
