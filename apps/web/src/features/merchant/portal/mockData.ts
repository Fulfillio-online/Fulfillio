import {
  MerchantCategoryItem,
  MerchantOrderItem,
  MerchantProductItem,
  MerchantProfileData,
} from './types';

export const STORAGE_KEY_MERCHANT_PROFILE = 'fulfillio_merchant_profile_v1';
export const STORAGE_KEY_MERCHANT_ORDERS = 'fulfillio_merchant_orders_v1';
export const STORAGE_KEY_MERCHANT_PRODUCTS = 'fulfillio_merchant_products_v1';
export const STORAGE_KEY_MERCHANT_MEMOS = 'fulfillio_merchant_memos_v1';
export const STORAGE_KEY_STOCK_REQUESTS = 'fulfillio_merchant_stock_requests_v1';
export const STORAGE_KEY_MERCHANT_CATEGORIES = 'fulfillio_merchant_categories_v1';

export const INITIAL_MERCHANT_CATEGORIES: MerchantCategoryItem[] = [];

export const INITIAL_MERCHANT_PROFILE: MerchantProfileData = {
  merchantCode: '',
  storeName: '',
  ownerName: '',
  email: '',
  phone: '',
  location: '',
  personalAddress: '',
  status: 'Pending',
  verified: false,
  payoutMethod: '',
  payoutSchedule: '',
  payoutAccount: {
    provider: '',
    accountHolder: '',
    accountNumber: '',
    branchName: '',
    routingNumber: '',
    frequency: 'Weekly',
    status: 'UNVERIFIED',
    chequeLeafUrl: '',
  },
  kycData: {
    tradeLicenseNo: '',
    nidNumber: '',
    verificationStatus: 'UNVERIFIED',
  },
  socialChannels: [],
};

export const INITIAL_MERCHANT_PRODUCTS: MerchantProductItem[] = [];

export const INITIAL_MERCHANT_ORDERS: MerchantOrderItem[] = [];
