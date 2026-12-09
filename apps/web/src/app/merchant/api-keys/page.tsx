'use client';

import React from 'react';
import { useMerchant } from '@/features/merchant/portal/MerchantContext';
import { MerchantApiKeysTab } from '@/features/merchant/portal/components/tabs/MerchantApiKeysTab';

export default function MerchantApiKeysPage() {
  const { profile, showToast } = useMerchant();

  return (
    <MerchantApiKeysTab
      merchantCode={profile.merchantCode}
      webhookUrl={profile.webhookUrl}
      onTriggerToast={showToast}
    />
  );
}
