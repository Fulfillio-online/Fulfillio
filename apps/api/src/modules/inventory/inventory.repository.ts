import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ProductRepository } from './product.repository';
import { StockReservationRepository } from './stock-reservation.repository';
import { InventoryLifecycleRepository } from './inventory-lifecycle.repository';
import { StockRequestRepository } from './stock-request.repository';

/**
 * Facade repository delegating to focused inventory domain repositories:
 * - ProductRepository: products, variants, locations, bin transfers, stock intake
 * - StockReservationRepository: atomic stock adjustments, reserve/consume/release
 * - InventoryLifecycleRepository: approvals, revisions, edit access, suspend/reactivate, logs/notifications
 * - StockRequestRepository: restock/return/stock-manage requests & recall reconciliation
 */
@Injectable()
export class InventoryRepository {
  private readonly productRepo: ProductRepository;
  private readonly stockReservationRepo: StockReservationRepository;
  private readonly lifecycleRepo: InventoryLifecycleRepository;
  private readonly stockRequestRepo: StockRequestRepository;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() productRepo?: ProductRepository,
    @Optional() stockReservationRepo?: StockReservationRepository,
    @Optional() lifecycleRepo?: InventoryLifecycleRepository,
    @Optional() stockRequestRepo?: StockRequestRepository,
  ) {
    this.productRepo = productRepo ?? new ProductRepository(prisma);
    this.stockReservationRepo = stockReservationRepo ?? new StockReservationRepository(prisma);
    this.lifecycleRepo = lifecycleRepo ?? new InventoryLifecycleRepository(prisma, this.productRepo);
    this.stockRequestRepo = stockRequestRepo ?? new StockRequestRepository(prisma, this.productRepo);
  }

  findMerchantById(...args: Parameters<ProductRepository['findMerchantById']>): ReturnType<ProductRepository['findMerchantById']> {
    return (this.productRepo.findMerchantById as any)(...args);
  }

  ensureProductImagesColumn(...args: Parameters<ProductRepository['ensureProductImagesColumn']>): ReturnType<ProductRepository['ensureProductImagesColumn']> {
    return (this.productRepo.ensureProductImagesColumn as any)(...args);
  }

  findProductByMerchantAndBaseSku(...args: Parameters<ProductRepository['findProductByMerchantAndBaseSku']>): ReturnType<ProductRepository['findProductByMerchantAndBaseSku']> {
    return (this.productRepo.findProductByMerchantAndBaseSku as any)(...args);
  }

  upsertMerchantStub(...args: Parameters<ProductRepository['upsertMerchantStub']>): ReturnType<ProductRepository['upsertMerchantStub']> {
    return (this.productRepo.upsertMerchantStub as any)(...args);
  }

  upsertLocation(...args: Parameters<ProductRepository['upsertLocation']>): ReturnType<ProductRepository['upsertLocation']> {
    return (this.productRepo.upsertLocation as any)(...args);
  }

  listLocations(...args: Parameters<ProductRepository['listLocations']>): ReturnType<ProductRepository['listLocations']> {
    return (this.productRepo.listLocations as any)(...args);
  }

  createProductWithVariants(...args: Parameters<ProductRepository['createProductWithVariants']>): ReturnType<ProductRepository['createProductWithVariants']> {
    return (this.productRepo.createProductWithVariants as any)(...args);
  }

  updateProductWithVariants(...args: Parameters<ProductRepository['updateProductWithVariants']>): ReturnType<ProductRepository['updateProductWithVariants']> {
    return (this.productRepo.updateProductWithVariants as any)(...args);
  }

  updateProductImages(...args: Parameters<ProductRepository['updateProductImages']>): ReturnType<ProductRepository['updateProductImages']> {
    return (this.productRepo.updateProductImages as any)(...args);
  }

  findProductByVariantId(...args: Parameters<ProductRepository['findProductByVariantId']>): ReturnType<ProductRepository['findProductByVariantId']> {
    return (this.productRepo.findProductByVariantId as any)(...args);
  }

  updateProductStatus(...args: Parameters<ProductRepository['updateProductStatus']>): ReturnType<ProductRepository['updateProductStatus']> {
    return (this.productRepo.updateProductStatus as any)(...args);
  }

  approveProduct(...args: Parameters<ProductRepository['approveProduct']>): ReturnType<ProductRepository['approveProduct']> {
    return (this.productRepo.approveProduct as any)(...args);
  }

  transferProductBin(...args: Parameters<ProductRepository['transferProductBin']>): ReturnType<ProductRepository['transferProductBin']> {
    return (this.productRepo.transferProductBin as any)(...args);
  }

  acceptStock(...args: Parameters<ProductRepository['acceptStock']>): ReturnType<ProductRepository['acceptStock']> {
    return (this.productRepo.acceptStock as any)(...args);
  }

  deleteProduct(...args: Parameters<ProductRepository['deleteProduct']>): ReturnType<ProductRepository['deleteProduct']> {
    return (this.productRepo.deleteProduct as any)(...args);
  }

  findProducts(...args: Parameters<ProductRepository['findProducts']>): ReturnType<ProductRepository['findProducts']> {
    return (this.productRepo.findProducts as any)(...args);
  }

  findProductById(...args: Parameters<ProductRepository['findProductById']>): ReturnType<ProductRepository['findProductById']> {
    return (this.productRepo.findProductById as any)(...args);
  }

  findAuditLogs(...args: Parameters<ProductRepository['findAuditLogs']>): ReturnType<ProductRepository['findAuditLogs']> {
    return (this.productRepo.findAuditLogs as any)(...args);
  }

  checkOrderEligibility(...args: Parameters<ProductRepository['checkOrderEligibility']>): ReturnType<ProductRepository['checkOrderEligibility']> {
    return (this.productRepo.checkOrderEligibility as any)(...args);
  }

  adjustStock(...args: Parameters<StockReservationRepository['adjustStock']>): ReturnType<StockReservationRepository['adjustStock']> {
    return (this.stockReservationRepo.adjustStock as any)(...args);
  }

  reserveStockAtomically(...args: Parameters<StockReservationRepository['reserveStockAtomically']>): ReturnType<StockReservationRepository['reserveStockAtomically']> {
    return (this.stockReservationRepo.reserveStockAtomically as any)(...args);
  }

  consumeReservedStockAtomically(...args: Parameters<StockReservationRepository['consumeReservedStockAtomically']>): ReturnType<StockReservationRepository['consumeReservedStockAtomically']> {
    return (this.stockReservationRepo.consumeReservedStockAtomically as any)(...args);
  }

  releaseReservedStock(...args: Parameters<StockReservationRepository['releaseReservedStock']>): ReturnType<StockReservationRepository['releaseReservedStock']> {
    return (this.stockReservationRepo.releaseReservedStock as any)(...args);
  }

  submitApprovalRequest(...args: Parameters<InventoryLifecycleRepository['submitApprovalRequest']>): ReturnType<InventoryLifecycleRepository['submitApprovalRequest']> {
    return (this.lifecycleRepo.submitApprovalRequest as any)(...args);
  }

  cancelApprovalRequest(...args: Parameters<InventoryLifecycleRepository['cancelApprovalRequest']>): ReturnType<InventoryLifecycleRepository['cancelApprovalRequest']> {
    return (this.lifecycleRepo.cancelApprovalRequest as any)(...args);
  }

  approveSubmission(...args: Parameters<InventoryLifecycleRepository['approveSubmission']>): ReturnType<InventoryLifecycleRepository['approveSubmission']> {
    return (this.lifecycleRepo.approveSubmission as any)(...args);
  }

  rejectSubmission(...args: Parameters<InventoryLifecycleRepository['rejectSubmission']>): ReturnType<InventoryLifecycleRepository['rejectSubmission']> {
    return (this.lifecycleRepo.rejectSubmission as any)(...args);
  }

  receiveInitialStock(...args: Parameters<InventoryLifecycleRepository['receiveInitialStock']>): ReturnType<InventoryLifecycleRepository['receiveInitialStock']> {
    return (this.lifecycleRepo.receiveInitialStock as any)(...args);
  }

  requestEditAccess(...args: Parameters<InventoryLifecycleRepository['requestEditAccess']>): ReturnType<InventoryLifecycleRepository['requestEditAccess']> {
    return (this.lifecycleRepo.requestEditAccess as any)(...args);
  }

  reviewEditAccess(...args: Parameters<InventoryLifecycleRepository['reviewEditAccess']>): ReturnType<InventoryLifecycleRepository['reviewEditAccess']> {
    return (this.lifecycleRepo.reviewEditAccess as any)(...args);
  }

  submitRevision(...args: Parameters<InventoryLifecycleRepository['submitRevision']>): ReturnType<InventoryLifecycleRepository['submitRevision']> {
    return (this.lifecycleRepo.submitRevision as any)(...args);
  }

  cancelRevision(...args: Parameters<InventoryLifecycleRepository['cancelRevision']>): ReturnType<InventoryLifecycleRepository['cancelRevision']> {
    return (this.lifecycleRepo.cancelRevision as any)(...args);
  }

  reviewRevision(...args: Parameters<InventoryLifecycleRepository['reviewRevision']>): ReturnType<InventoryLifecycleRepository['reviewRevision']> {
    return (this.lifecycleRepo.reviewRevision as any)(...args);
  }

  suspendProduct(...args: Parameters<InventoryLifecycleRepository['suspendProduct']>): ReturnType<InventoryLifecycleRepository['suspendProduct']> {
    return (this.lifecycleRepo.suspendProduct as any)(...args);
  }

  reactivateProduct(...args: Parameters<InventoryLifecycleRepository['reactivateProduct']>): ReturnType<InventoryLifecycleRepository['reactivateProduct']> {
    return (this.lifecycleRepo.reactivateProduct as any)(...args);
  }

  listApprovalRequests(...args: Parameters<InventoryLifecycleRepository['listApprovalRequests']>): ReturnType<InventoryLifecycleRepository['listApprovalRequests']> {
    return (this.lifecycleRepo.listApprovalRequests as any)(...args);
  }

  listEditRequests(...args: Parameters<InventoryLifecycleRepository['listEditRequests']>): ReturnType<InventoryLifecycleRepository['listEditRequests']> {
    return (this.lifecycleRepo.listEditRequests as any)(...args);
  }

  listInventoryTransactions(...args: Parameters<InventoryLifecycleRepository['listInventoryTransactions']>): ReturnType<InventoryLifecycleRepository['listInventoryTransactions']> {
    return (this.lifecycleRepo.listInventoryTransactions as any)(...args);
  }

  listActivityLogs(...args: Parameters<InventoryLifecycleRepository['listActivityLogs']>): ReturnType<InventoryLifecycleRepository['listActivityLogs']> {
    return (this.lifecycleRepo.listActivityLogs as any)(...args);
  }

  listNotifications(...args: Parameters<InventoryLifecycleRepository['listNotifications']>): ReturnType<InventoryLifecycleRepository['listNotifications']> {
    return (this.lifecycleRepo.listNotifications as any)(...args);
  }

  markNotificationRead(...args: Parameters<InventoryLifecycleRepository['markNotificationRead']>): ReturnType<InventoryLifecycleRepository['markNotificationRead']> {
    return (this.lifecycleRepo.markNotificationRead as any)(...args);
  }

  markAllNotificationsRead(...args: Parameters<InventoryLifecycleRepository['markAllNotificationsRead']>): ReturnType<InventoryLifecycleRepository['markAllNotificationsRead']> {
    return (this.lifecycleRepo.markAllNotificationsRead as any)(...args);
  }

  createRestockRequest(...args: Parameters<StockRequestRepository['createRestockRequest']>): ReturnType<StockRequestRepository['createRestockRequest']> {
    return (this.stockRequestRepo.createRestockRequest as any)(...args);
  }

  reviewRestockRequest(...args: Parameters<StockRequestRepository['reviewRestockRequest']>): ReturnType<StockRequestRepository['reviewRestockRequest']> {
    return (this.stockRequestRepo.reviewRestockRequest as any)(...args);
  }

  receiveRestockStock(...args: Parameters<StockRequestRepository['receiveRestockStock']>): ReturnType<StockRequestRepository['receiveRestockStock']> {
    return (this.stockRequestRepo.receiveRestockStock as any)(...args);
  }

  createReturnRequest(...args: Parameters<StockRequestRepository['createReturnRequest']>): ReturnType<StockRequestRepository['createReturnRequest']> {
    return (this.stockRequestRepo.createReturnRequest as any)(...args);
  }

  reviewReturnRequest(...args: Parameters<StockRequestRepository['reviewReturnRequest']>): ReturnType<StockRequestRepository['reviewReturnRequest']> {
    return (this.stockRequestRepo.reviewReturnRequest as any)(...args);
  }

  dispatchReturnStock(...args: Parameters<StockRequestRepository['dispatchReturnStock']>): ReturnType<StockRequestRepository['dispatchReturnStock']> {
    return (this.stockRequestRepo.dispatchReturnStock as any)(...args);
  }

  listRestockRequests(...args: Parameters<StockRequestRepository['listRestockRequests']>): ReturnType<StockRequestRepository['listRestockRequests']> {
    return (this.stockRequestRepo.listRestockRequests as any)(...args);
  }

  listReturnRequests(...args: Parameters<StockRequestRepository['listReturnRequests']>): ReturnType<StockRequestRepository['listReturnRequests']> {
    return (this.stockRequestRepo.listReturnRequests as any)(...args);
  }

  manageProductStock(...args: Parameters<StockRequestRepository['manageProductStock']>): ReturnType<StockRequestRepository['manageProductStock']> {
    return (this.stockRequestRepo.manageProductStock as any)(...args);
  }

  submitStockManageRequest(...args: Parameters<StockRequestRepository['submitStockManageRequest']>): ReturnType<StockRequestRepository['submitStockManageRequest']> {
    return (this.stockRequestRepo.submitStockManageRequest as any)(...args);
  }

  listStockManageRequests(...args: Parameters<StockRequestRepository['listStockManageRequests']>): ReturnType<StockRequestRepository['listStockManageRequests']> {
    return (this.stockRequestRepo.listStockManageRequests as any)(...args);
  }

  reviewStockManageRequest(...args: Parameters<StockRequestRepository['reviewStockManageRequest']>): ReturnType<StockRequestRepository['reviewStockManageRequest']> {
    return (this.stockRequestRepo.reviewStockManageRequest as any)(...args);
  }

  cancelStockManageRequest(...args: Parameters<StockRequestRepository['cancelStockManageRequest']>): ReturnType<StockRequestRepository['cancelStockManageRequest']> {
    return (this.stockRequestRepo.cancelStockManageRequest as any)(...args);
  }
}
