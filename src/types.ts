export interface SiteSettings {
  waitlistMode: boolean;
  restockingMode: boolean;
  ecommerceMode: boolean;
  issueMode: boolean;
  allowOneDollarGiftCard?: boolean;
  updatedAt: any; // Firestore Timestamp
  updatedBy: string;
}

export interface Product {
  id?: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  price: number;
  salePrice: number;
  categoryId: string;
  categoryName: string;
  images: string[];
  sizes: string[];
  colors: string[];
  inventory: number;
  stockLabel?: 'permanent' | 'limited-drop' | 'restock-coming' | 'sold-out';
  sku: string;
  status: 'active' | 'inactive';
  featured: boolean;
  // Multiple status flags requested
  isFeatured: boolean;
  isSale: boolean;
  isFinalSale: boolean;
  isOutOfStock: boolean;
  isNewArrival: boolean;
  // Collection/Drop association
  dropId?: string;
  dropName?: string;
  dropSlug?: string;
  createdAt: any;
  updatedAt: any;
}

export interface Collection {
  id?: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  status: 'active' | 'inactive';
  featured: boolean;
  productIds: string[];
  launchDate: string;
  createdAt: any;
  updatedAt: any;
}

export interface Category {
  id?: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  status: 'active' | 'inactive';
  sortOrder: number;
  createdAt: any;
  updatedAt: any;
}

export interface Discount {
  id?: string;
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  active: boolean;
  expiresAt: string | null;
  usageLimit: number;
  usageCount: number;
  createdAt: any;
  updatedAt: any;
}

export interface OrderItem {
  productId: string;
  name: string;
  slug: string;
  price: number;
  quantity: number;
  size: string;
  color: string;
  image: string;
  preorder?: boolean;
  fulfillmentType?: 'standard' | 'preorder';
  trackingNumber?: string;
  carrier?: string;
  trackingUpdatedAt?: any;
  fulfillmentStatus?: 'unfulfilled' | 'processing' | 'shipped' | 'delivered';
}

export interface Address {
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface Order {
  id?: string;
  orderNumber: string;
  customerId?: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  shippingAddress: Address;
  billingAddress?: Address;
  items: OrderItem[];
  subtotal: number;
  discountTotal: number;
  shippingTotal: number;
  taxTotal: number;
  total: number;
  paymentStatus: 'pending' | 'paid' | 'failed' | 'partially_refunded' | 'refunded';
  fulfillmentStatus: 'draft' | 'unfulfilled' | 'on_hold' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  orderType?: 'checkout' | 'draft' | 'manual';
  invoiceStatus?: 'draft' | 'sent' | 'paid' | 'cancelled';
  invoiceUrl?: string;
  amountRefunded?: number;
  refundableAmount?: number;
  stripeRefundIds?: string[];
  stripeRiskLevel?: string;
  stripeRiskScore?: number;
  stripeRiskReason?: string;
  stripeChargeId?: string;
  adminNotes?: string;
  fulfillmentHoldReason?: string;
  partiallyFulfilledQuantity?: number;
  statusTimeline?: Array<{
    status: string;
    label: string;
    at: any;
    note?: string;
  }>;
  trackingNumber?: string;
  carrier?: string;
  createdAt: any;
  updatedAt: any;
}

export interface Customer {
  id?: string;
  name: string;
  email: string;
  phone?: string;
  orderCount: number;
  totalSpent: number;
  lastOrderAt: any;
  createdAt: any;
  emailConsent?: boolean;
  marketingConsent?: boolean;
  savedCart?: any[];
}

export interface GiftCardCredit {
  id?: string;
  code: string;
  cardNumber?: string;
  cardLast4?: string;
  expiresAt?: string;
  customerEmail?: string;
  initialValue: number;
  balance: number;
  status: 'active' | 'disabled' | 'redeemed' | 'expired';
  note?: string;
  createdAt: any;
  updatedAt: any;
}

export interface AdminUser {
  id: string; // Firebase Auth UID
  email: string;
  role: 'admin';
  createdAt: any;
}

export interface Review {
  id?: string;
  productId: string;
  customerId: string;
  customerName: string;
  rating: number;
  comment: string;
  verifiedBuyer?: boolean;
  createdAt: any;
}

export interface ReturnRequest {
  id?: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerEmail: string;
  requestType: 'return' | 'exchange';
  reason: string;
  itemIndex?: number;
  productId?: string;
  productName?: string;
  size?: string;
  color?: string;
  quantity?: number;
  image?: string;
  status: 'requested' | 'approved' | 'denied' | 'received' | 'refunded' | 'closed';
  adminNote?: string;
  createdAt: any;
  updatedAt: any;
}

export interface FAQ {
  id?: string;
  question: string;
  answer: string;
  sortOrder: number;
  createdAt?: any;
  updatedAt?: any;
}
