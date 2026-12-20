import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { PublicTrackingView, TrackingSkeleton } from '@/features/tracking/PublicTrackingView';

export const metadata: Metadata = {
  title: 'Track Shipment | Fulfillio',
  description: 'Track live parcel delivery milestones and courier updates on Fulfillio.',
};

function TrackingPageFallback() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-navy-950 px-4 sm:px-6 py-12">
      <div className="mx-auto max-w-4xl">
        <TrackingSkeleton />
      </div>
    </div>
  );
}

export default function TrackingPage() {
  return (
    <Suspense fallback={<TrackingPageFallback />}>
      <PublicTrackingView />
    </Suspense>
  );
}
