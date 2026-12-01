import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'rate_limit_options';
export const SKIP_RATE_LIMIT_KEY = 'skip_rate_limit';

export interface RateLimitOptions {
  /** Maximum requests allowed within the time window. */
  limit: number;
  /** Time window duration in milliseconds. */
  windowMs: number;
  /** Optional namespace key to isolate counters per route group (e.g. 'auth'). */
  scope?: string;
}

export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);

export const SkipRateLimit = () => SetMetadata(SKIP_RATE_LIMIT_KEY, true);
