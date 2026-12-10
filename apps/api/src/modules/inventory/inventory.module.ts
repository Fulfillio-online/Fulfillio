import { Module } from '@nestjs/common';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { InventoryRepository } from './inventory.repository';
import { ProductRepository } from './product.repository';
import { StockReservationRepository } from './stock-reservation.repository';
import { InventoryLifecycleRepository } from './inventory-lifecycle.repository';
import { StockRequestRepository } from './stock-request.repository';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [InventoryController],
  providers: [
    InventoryService,
    ProductRepository,
    StockReservationRepository,
    InventoryLifecycleRepository,
    StockRequestRepository,
    InventoryRepository,
  ],
  exports: [
    InventoryService,
    ProductRepository,
    StockReservationRepository,
    InventoryLifecycleRepository,
    StockRequestRepository,
    InventoryRepository,
  ],
})
export class InventoryModule {}
