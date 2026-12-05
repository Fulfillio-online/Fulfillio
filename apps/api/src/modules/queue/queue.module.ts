import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { QueueService } from './queue.service';

function buildBullRedisConnection(config: ConfigService) {
  const redisUrl = (config.get<string>('REDIS_URL') || process.env.REDIS_URL || '').trim();
  const common = {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    retryStrategy: (times: number) => Math.min(times * 500, 10_000),
  };

  if (redisUrl) {
    try {
      const parsed = new URL(redisUrl);
      return {
        host: parsed.hostname || 'localhost',
        port: parsed.port ? Number(parsed.port) : 6379,
        username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
        password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
        db: parsed.pathname && parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) || 0 : undefined,
        ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
        ...common,
      };
    } catch {
      // Fall back to discrete host/port env vars if REDIS_URL is malformed
    }
  }

  return {
    host: config.get<string>('REDIS_HOST', 'localhost'),
    port: Number(config.get<number>('REDIS_PORT', 6379)),
    password: config.get<string>('REDIS_PASSWORD', undefined) || undefined,
    ...common,
  };
}

/**
 * QueueModule (apps/api)
 * Producer-only module: Enqueues jobs to Redis (jobs.pdf, jobs.webhooks, jobs.couriers).
 * All worker consumers are strictly isolated in `apps/worker` to protect API throughput.
 */
@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        connection: buildBullRedisConnection(config),
      }),
      inject: [ConfigService],
    }),
    BullModule.registerQueue(
      { name: 'jobs.pdf' },
      { name: 'jobs.webhooks' },
      { name: 'jobs.couriers' },
    ),
  ],
  providers: [QueueService],
  exports: [QueueService, BullModule],
})
export class QueueModule {}
