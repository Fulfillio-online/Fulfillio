import { Controller, Get, HttpStatus, Optional, Res } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(@Optional() private readonly prisma?: PrismaService) {}

  @Get()
  async check(@Res({ passthrough: true }) res?: any) {
    const timestamp = new Date().toISOString();
    if (typeof this.prisma?.$queryRaw === 'function') {
      try {
        await this.prisma.$queryRaw`SELECT 1`;
      } catch {
        if (typeof res?.status === 'function') {
          res.status(HttpStatus.SERVICE_UNAVAILABLE);
        }
        return {
          status: 'degraded',
          service: 'fulfillio-api',
          db: 'down',
          timestamp,
        };
      }
    }

    return {
      status: 'ok',
      service: 'fulfillio-api',
      db: 'ok',
      timestamp,
    };
  }
}
