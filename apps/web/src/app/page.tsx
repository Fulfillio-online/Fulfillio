import type { Metadata } from 'next';
import { MarketingPageClient } from '@/features/marketing/home/MarketingPageClient';

export const metadata: Metadata = {
  title: 'Fulfillio — Modern 3PL Warehousing, Pick & Pack & COD Settlement',
  description:
    'Send your inventory once. Fulfillio stores, barcode-verifies, packs, hands off to couriers, and settles your COD payouts every week.',
};

export default function HomePage() {
  return <MarketingPageClient />;
}
