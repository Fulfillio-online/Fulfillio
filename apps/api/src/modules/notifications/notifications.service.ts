import { Injectable, Logger, Optional } from '@nestjs/common';
import { UserRole } from '@fulfillio/contracts';
import { PrismaService } from '../../prisma/prisma.service';
import { QueueService } from '../queue/queue.service';

export type WebhookEvent =
  | 'order.created'
  | 'order.status_changed'
  | 'order.packed'
  | 'order.courier_booked'
  | 'order.dispatched'
  | 'order.delivered'
  | 'order.partial_delivered'
  | 'order.returned'
  | 'order.return_updated'
  | 'fulfillment.status_changed'
  | 'shipment.dispatched'
  | 'shipment.delivered'
  | 'return.initiated'
  | 'return.received'
  | 'product.approved'
  | 'product.stocked'
  | 'product.published'
  | 'product.rejected'
  | 'inventory.updated'
  | 'restock.approved'
  | 'restock.rejected';

export interface NotificationPayload {
  merchantId: string;
  event: WebhookEvent;
  data: Record<string, unknown>;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Optional() private readonly queueService?: QueueService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  /**
   * Dispatch a notification event. Enqueues to jobs.webhooks via BullMQ
   * when the merchant has a configured webhookUrl.
   */
  async dispatch(payload: NotificationPayload): Promise<void> {
    this.logger.log(
      `[Notify] merchant=${payload.merchantId} event=${payload.event}`,
    );

    if (!payload?.merchantId || !this.prisma || !this.queueService) {
      return;
    }

    try {
      const merchant = await this.prisma.merchant.findUnique({
        where: { id: payload.merchantId },
        select: { id: true, webhookUrl: true },
      });

      if (merchant?.webhookUrl) {
        await this.queueService.enqueueWebhook(
          merchant.id,
          payload.event,
          payload.data || {},
        );
      }
    } catch (err: any) {
      this.logger.warn(
        `Failed to dispatch webhook notification for merchant=${payload.merchantId}: ${err?.message || err}`,
      );
    }
  }

  /**
   * Send an in-app notification (persisted in PostgreSQL for dashboard bell icon).
   */
  async sendInApp(
    merchantId: string,
    title: string,
    message: string,
    options?: {
      recipientRole?: UserRole;
      recipientUserId?: string;
      type?: string;
      linkUrl?: string;
    },
  ): Promise<void> {
    this.logger.log(`[InApp] merchant=${merchantId} title=${title}`);

    if (!this.prisma || !merchantId) {
      return;
    }

    try {
      await this.prisma.inAppNotification.create({
        data: {
          recipientRole: options?.recipientRole ?? UserRole.MERCHANT,
          recipientUserId: options?.recipientUserId,
          merchantId,
          title,
          message,
          type: options?.type ?? 'SYSTEM_ALERT',
          linkUrl: options?.linkUrl,
        },
      });
    } catch (err: any) {
      this.logger.warn(
        `Failed to persist in-app notification for merchant=${merchantId}: ${err?.message || err}`,
      );
    }
  }
}
