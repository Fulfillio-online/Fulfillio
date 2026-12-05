import { Module } from '@nestjs/common';
import { BillingService } from './billing.service';
import { BillingController } from './billing.controller';
import { BillingRepository } from './billing.repository';
import { BillingEarningsService } from './billing-earnings.service';
import { BillingPayoutsService } from './billing-payouts.service';
import { BillingFinanceAnalyticsService } from './billing-finance-analytics.service';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [BillingController],
  providers: [
    BillingRepository,
    BillingEarningsService,
    BillingPayoutsService,
    BillingFinanceAnalyticsService,
    BillingService,
  ],
  exports: [
    BillingService,
    BillingEarningsService,
    BillingPayoutsService,
    BillingFinanceAnalyticsService,
  ],
})
export class BillingModule {}
