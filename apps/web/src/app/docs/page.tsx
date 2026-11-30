import React from 'react';
import type { Metadata } from 'next';
import { DocsPortal } from '@/features/docs';

export const metadata: Metadata = {
  title: 'API & Webhooks Documentation — Fulfillio',
  description:
    'Integrate your WooCommerce, Shopify, or custom website with Fulfillio 3PL WMS. Create orders, sync warehouse inventory, check BD fraud shield, track parcels, and receive HMAC-SHA256 webhooks.',
};

export default function ApiDocsPage() {
  return <DocsPortal />;
}
