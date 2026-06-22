import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LayoutDashboard, ToggleLeft, Shirt, FolderOpen, Tag, 
  ShoppingBag, BarChart3, Users, Settings2, LogOut, 
  Plus, Search, Edit2, Trash2, CheckCircle, AlertCircle, 
  User, Mail, Calendar, ArrowUpRight, DollarSign,
  Star, X, Copy,
  Layers, HelpCircle, Menu, PanelLeftClose, PanelLeftOpen, Download, ChevronDown
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getFirebaseAuth } from '../lib/firebaseAuth';
import { signOut } from 'firebase/auth';
import { 
  collection, doc, getDocs, setDoc, 
  addDoc, deleteDoc, updateDoc, serverTimestamp, 
  onSnapshot, query, orderBy
} from 'firebase/firestore';
import { 
  BarChart, Bar, XAxis, YAxis, Tooltip, 
  ResponsiveContainer, AreaChart, Area 
} from 'recharts';
import { 
  Product, Category, Discount, Order, 
  Customer, SiteSettings, Collection, FAQ, ReturnRequest, GiftCardCredit
} from '../types';
import { getApiUrl, getAppCheckHeaders } from '../lib/api';
import { getTotalStock } from '../lib/productVariants';

interface AdminPanelProps {
  adminEmail: string;
  adminRole: 'admin' | 'root';
}

interface PostHogStatsData {
  configured: boolean;
  startDate?: string;
  endDate?: string;
  fetchedAt?: string;
  totals?: {
    pageviews: number;
    visitors: number;
    events: number;
    uniqueUsers: number;
  };
  realtime?: {
    activeUsers: number;
    pageviews: number;
    events: number;
  };
  daily?: Array<{ date: string; pageviews: number; visitors: number; events: number }>;
  pages?: Array<{ path: string; pageviews: number; visitors: number }>;
  cities?: Array<{ city: string; country: string; pageviews: number; visitors: number }>;
}

const ImageRatioNote = ({ title, body }: { title: string; body: string }) => (
  <div className="rounded border border-white/10 bg-black/30 px-3 py-2 text-[10px] uppercase tracking-[0.14em] leading-relaxed text-white/45">
    <span className="block text-white/70 font-semibold mb-1">{title}</span>
    <span>{body}</span>
  </div>
);

const formatDateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getDefaultDateRange = () => {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 30);
  return {
    startDate: formatDateInputValue(start),
    endDate: formatDateInputValue(end)
  };
};

async function compressImageForUpload(file: File, folder: string) {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') {
    return file;
  }

  const image = await createImageBitmap(file);
  try {
    const bounds = folder === 'products'
      ? { width: 1600, height: 2000, quality: 0.84 }
      : { width: 1920, height: 1080, quality: 0.82 };
    const scale = Math.min(1, bounds.width / image.width, bounds.height / image.height);
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(image, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/webp', bounds.quality);
    });
    if (!blob || blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
  } finally {
    image.close();
  }
}

function sortProducts(products: Product[], sortType: 'name-asc' | 'name-desc' | 'price-asc' | 'price-desc' | 'stock-asc' | 'stock-desc' | 'drop') {
  const sorted = [...products];
  
  switch (sortType) {
    case 'name-asc':
      return sorted.sort((a, b) => a.name.localeCompare(b.name));
    case 'name-desc':
      return sorted.sort((a, b) => b.name.localeCompare(a.name));
    case 'price-asc':
      return sorted.sort((a, b) => a.price - b.price);
    case 'price-desc':
      return sorted.sort((a, b) => b.price - a.price);
    case 'stock-asc':
      return sorted.sort((a, b) => getTotalStock(a) - getTotalStock(b));
    case 'stock-desc':
      return sorted.sort((a, b) => getTotalStock(b) - getTotalStock(a));
    case 'drop':
      return sorted.sort((a, b) => {
        if (!a.dropName && !b.dropName) return 0;
        if (!a.dropName) return 1;
        if (!b.dropName) return -1;
        return a.dropName.localeCompare(b.dropName);
      });
    default:
      return sorted;
  }
}

export default function AdminPanel({ adminEmail, adminRole }: AdminPanelProps) {
  const auth = getFirebaseAuth();
  const defaultDateRange = getDefaultDateRange();
  const [activeTab, setActiveTab] = useState<'dashboard' | 'modes' | 'products' | 'categories' | 'drops' | 'discounts' | 'orders' | 'revenue' | 'traffic' | 'customers' | 'reviews' | 'emails' | 'faq' | 'settings'>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [dangerZoneOpen, setDangerZoneOpen] = useState(false);
  
  // Real time & CRUD states
  const [siteSettings, setSiteSettings] = useState<SiteSettings>({
    waitlistMode: true,
    restockingMode: false,
    ecommerceMode: false,
    issueMode: false,
    allowOneDollarGiftCard: false,
    updatedAt: null,
    updatedBy: ''
  });
  
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [drops, setDrops] = useState<Collection[]>([]);
  const [faqs, setFaqs] = useState<FAQ[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [returnRequests, setReturnRequests] = useState<ReturnRequest[]>([]);
  const [adminGiftCards, setAdminGiftCards] = useState<Array<GiftCardCredit & { pin?: string; pinRecoverable?: boolean }>>([]);
  const [admins, setAdmins] = useState<any[]>([]);
  
  const [waitlistUsers, setWaitlistUsers] = useState<any[]>([]);
  const [restockUsers, setRestockUsers] = useState<any[]>([]);
  const [newsletterUsers, setNewsletterUsers] = useState<any[]>([]);

  // Search/Filters states
  const [prodSearch, setProdSearch] = useState('');
  const [prodCatFilter, setProdCatFilter] = useState('');
  const [prodSort, setProdSort] = useState<'name-asc' | 'name-desc' | 'price-asc' | 'price-desc' | 'stock-asc' | 'stock-desc' | 'drop'>('name-asc');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [custSearch, setCustSearch] = useState('');
  const [reviewProductFilter, setReviewProductFilter] = useState('');
  const [massEmailList, setMassEmailList] = useState<'waitlist' | 'restock' | 'newsletter'>('newsletter');
  const [massEmailSubject, setMassEmailSubject] = useState('');
  const [massEmailBody, setMassEmailBody] = useState('');
  const [massEmailSending, setMassEmailSending] = useState(false);
  const [manualEmailTemplate, setManualEmailTemplate] = useState<'custom' | 'auth-code' | 'order-confirmation' | 'draft-invoice' | 'tracking-update' | 'abandoned-cart' | 'post-purchase' | 'waitlist' | 'restock' | 'newsletter'>('custom');
  const [manualEmailRecipients, setManualEmailRecipients] = useState('');
  const [manualEmailSubject, setManualEmailSubject] = useState('A note from NOX. Afterhours');
  const [manualEmailBody, setManualEmailBody] = useState('Thanks for being part of NOX. Afterhours.');
  const [manualEmailOrderLookup, setManualEmailOrderLookup] = useState('');
  const [manualEmailInvoiceUrl, setManualEmailInvoiceUrl] = useState('');
  const [manualEmailCarrier, setManualEmailCarrier] = useState('');
  const [manualEmailTrackingNumber, setManualEmailTrackingNumber] = useState('');
  const [manualEmailSending, setManualEmailSending] = useState(false);
  const [revenueStartDate, setRevenueStartDate] = useState(defaultDateRange.startDate);
  const [revenueEndDate, setRevenueEndDate] = useState(defaultDateRange.endDate);
  const [posthogStartDate, setPosthogStartDate] = useState(defaultDateRange.startDate);
  const [posthogEndDate, setPosthogEndDate] = useState(defaultDateRange.endDate);
  const [posthogStats, setPosthogStats] = useState<PostHogStatsData | null>(null);
  const [posthogLoading, setPosthogLoading] = useState(false);
  const [posthogError, setPosthogError] = useState<string | null>(null);
  const [orderExportStartDate, setOrderExportStartDate] = useState(defaultDateRange.startDate);
  const [orderExportEndDate, setOrderExportEndDate] = useState(defaultDateRange.endDate);

  // Modals & form submissions
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  const [dropFormOpen, setDropFormOpen] = useState(false);
  const [editingDrop, setEditingDrop] = useState<Collection | null>(null);

  const [faqFormOpen, setFaqFormOpen] = useState(false);
  const [editingFaq, setEditingFaq] = useState<FAQ | null>(null);

  const [uploadingImage, setUploadingImage] = useState<string | null>(null);

  const [discountFormOpen, setDiscountFormOpen] = useState(false);
  const [editingDiscount, setEditingDiscount] = useState<Discount | null>(null);

  const [viewingOrder, setViewingOrder] = useState<Order | null>(null);
  const [trackingNumberForm, setTrackingNumberForm] = useState({ number: '', carrier: '' });
  const [itemTrackingForms, setItemTrackingForms] = useState<Record<string, { number: string; carrier: string }>>({});
  const [draftOrderOpen, setDraftOrderOpen] = useState(false);
  const draftStreetInputRef = useRef<HTMLInputElement | null>(null);
  const [draftAddressAutocompleteStatus, setDraftAddressAutocompleteStatus] = useState('');
  const [giftCreditOpen, setGiftCreditOpen] = useState(false);
  const [editingGiftCard, setEditingGiftCard] = useState<{ cardNumber: string; balance: string; note: string; customerEmail: string } | null>(null);
  const [draftOrderForm, setDraftOrderForm] = useState({
    customerName: '',
    customerEmail: '',
    itemsText: 'Hoodie | 1 | 75 | M | Black',
    shippingTotal: '15',
    discountTotal: '0',
    shippingAddressLine1: '',
    shippingAddressLine2: '',
    shippingCity: '',
    shippingState: '',
    shippingPostal: '',
    shippingCountry: '',
    adminNotes: ''
  });
  const [giftCreditForm, setGiftCreditForm] = useState({ customerEmail: '', amount: '', note: '' });
  const [lastGiftCard, setLastGiftCard] = useState<{ cardNumber: string; pin: string; expiresAt: string } | null>(null);
  const manualEmailBodyRef = useRef<HTMLTextAreaElement | null>(null);

  // Notifications
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const triggerToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ message: msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const getAdminIdToken = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Admin session expired. Please sign in again.');
    return currentUser.getIdToken();
  };

  const postAdminJson = async (path: string, payload: any) => {
    const idToken = await getAdminIdToken();
    const appCheckHeaders = await getAppCheckHeaders();
    const response = await fetch(getApiUrl(path), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        ...appCheckHeaders
      },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Admin request failed.');
    }
    return data;
  };

  const getItemTrackingKey = (orderId: string, itemIndex: number) => `${orderId}-${itemIndex}`;

  const getOrderItemTrackingDrafts = (order: Order) => {
    const drafts: Record<string, { number: string; carrier: string }> = {};
    order.items?.forEach((item, index) => {
      drafts[getItemTrackingKey(order.id || order.orderNumber, index)] = {
        number: item.trackingNumber || order.trackingNumber || '',
        carrier: item.carrier || order.carrier || ''
      };
    });
    return drafts;
  };

  const fetchAdminJson = async (path: string) => {
    const idToken = await getAdminIdToken();
    const appCheckHeaders = await getAppCheckHeaders();
    const response = await fetch(getApiUrl(path), {
      headers: {
        Authorization: `Bearer ${idToken}`,
        ...appCheckHeaders
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Admin request failed.');
    }
    return data;
  };

  const fetchPostHogStats = async (
    override?: { startDate?: string; endDate?: string },
    options?: { silent?: boolean }
  ) => {
    if (!options?.silent) {
      setPosthogLoading(true);
    }
    setPosthogError(null);
    try {
      const params = new URLSearchParams();
      const startDate = override ? override.startDate : posthogStartDate;
      const endDate = override ? override.endDate : posthogEndDate;
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const queryString = params.toString();
      const data = await fetchAdminJson(`/admin/posthog/stats${queryString ? `?${queryString}` : ''}`);
      setPosthogStats(data as PostHogStatsData);
    } catch (err: any) {
      setPosthogError(err.message || 'PostHog stats could not be loaded.');
    } finally {
      if (!options?.silent) {
        setPosthogLoading(false);
      }
    }
  };

  const manualEmailTemplates = {
    custom: {
      label: 'Custom Email',
      subject: 'A note from NOX. Afterhours',
      body: 'Hi {customerName},\n\nThanks for being part of NOX. Afterhours.\n\n{supportEmail}'
    },
    'auth-code': {
      label: 'Auth Code',
      subject: 'Your NOX. Afterhours verification code',
      body: 'Hi {customerName},\n\nYour one-time verification code is:\n\n# {verificationCode}\n\nThis code expires shortly. If you did not request it, you can ignore this email.'
    },
    'order-confirmation': {
      label: 'Order Confirmation',
      subject: 'Order confirmation - NOX. Afterhours',
      body: 'Hi {customerName},\n\n# Order {orderNumber} is confirmed\n\nYour total was **{total}**.\n\nShipping to: {shippingAddress}\n\nWe will email tracking as soon as the package is ready.'
    },
    'draft-invoice': {
      label: 'Draft Invoice',
      subject: 'Your NOX. Afterhours invoice is ready',
      body: 'Hi {customerName},\n\n# Invoice {orderNumber} is ready\n\nYour draft order total is **{total}**.\n\nShipping to: {shippingAddress}\n\n[button:Pay secure invoice|{invoiceUrl}]\n\nThis invoice includes applicable shipping and tax based on the delivery address. If anything looks off, reply to this email before paying.'
    },
    'tracking-update': {
      label: 'Tracking Update',
      subject: 'Tracking added to your NOX. Afterhours order',
      body: 'Hi {customerName},\n\n# Tracking is ready for {orderNumber}\n\nCarrier: **{carrier}**\nTracking number: **{trackingNumber}**\n\nTracking updates can take a little time to appear after the carrier receives the package.'
    },
    waitlist: {
      label: 'Waitlist Update',
      subject: 'NOX. Afterhours waitlist update',
      body: '# Waitlist update\n\nA new NOX. Afterhours update is ready. Thanks for waiting with us.\n\n[button:Shop NOX. Afterhours|{siteUrl}/shop]'
    },
    restock: {
      label: 'Restock Alert',
      subject: 'NOX. Afterhours restock alert',
      body: '# Restock alert\n\nA piece you were watching has new stock available. Quantities may be limited.\n\n[button:View the shop|{siteUrl}/shop]'
    },
    newsletter: {
      label: 'Newsletter',
      subject: 'NOX. Afterhours update',
      body: '# NOX. Afterhours update\n\nHere is the latest from NOX. Afterhours.'
    },
    'abandoned-cart': {
      label: 'Abandoned Cart',
      subject: 'Your NOX. Afterhours cart is still saved',
      body: 'Hi {customerName},\n\nYou left a few pieces in your cart. If you still want them, your saved cart is waiting in your account.\n\n[button:Return to cart|{siteUrl}/cart]'
    },
    'post-purchase': {
      label: 'Post Purchase',
      subject: 'How did your NOX. Afterhours order feel?',
      body: 'Hi {customerName},\n\nThanks again for ordering from NOX. Afterhours. Once you have had a chance to wear your piece, we would love your feedback.\n\n[button:Review your pieces|{siteUrl}/account]'
    }
  };

  const handleManualEmailTemplateChange = (template: keyof typeof manualEmailTemplates) => {
    const preset = manualEmailTemplates[template];
    setManualEmailTemplate(template);
    setManualEmailSubject(preset.subject);
    setManualEmailBody(preset.body);
  };

  const insertManualEmailText = (before: string, after = '', fallback = '') => {
    const input = manualEmailBodyRef.current;
    if (!input) {
      setManualEmailBody((current) => `${current}${before}${fallback}${after}`);
      return;
    }

    const start = input.selectionStart;
    const end = input.selectionEnd;
    const selected = manualEmailBody.slice(start, end) || fallback;
    const next = `${manualEmailBody.slice(0, start)}${before}${selected}${after}${manualEmailBody.slice(end)}`;
    setManualEmailBody(next);

    window.requestAnimationFrame(() => {
      input.focus();
      const cursorStart = start + before.length;
      const cursorEnd = cursorStart + selected.length;
      input.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const insertManualEmailLine = (snippet: string) => {
    const input = manualEmailBodyRef.current;
    const needsBreak = manualEmailBody && !manualEmailBody.endsWith('\n') ? '\n' : '';
    if (!input) {
      setManualEmailBody((current) => `${current}${needsBreak}${snippet}`);
      return;
    }
    const start = input.selectionStart;
    const next = `${manualEmailBody.slice(0, start)}${needsBreak}${snippet}${manualEmailBody.slice(input.selectionEnd)}`;
    setManualEmailBody(next);
    window.requestAnimationFrame(() => {
      input.focus();
      const cursor = start + needsBreak.length + snippet.length;
      input.setSelectionRange(cursor, cursor);
    });
  };

  // Confirmation Modal state
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    actionLabel?: string;
    onConfirm: () => void | Promise<void>;
  } | null>(null);

  const showConfirm = (
    title: string,
    message: string,
    onConfirm: () => void | Promise<void>,
    actionLabel = 'Confirm'
  ) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      actionLabel,
      onConfirm
    });
  };

  // Listeners Setup (Real-time synced databases)
  useEffect(() => {
    // 1. Site modes Settings listener
    const settingsPath = 'siteSettings/main';
    const unsubSettings = onSnapshot(doc(db, 'siteSettings', 'main'), (dSnap) => {
      if (dSnap.exists()) {
        setSiteSettings(dSnap.data() as SiteSettings);
      } else {
        // Initial setup default
        postAdminJson('/admin/site-mode', { mode: 'waitlist' }).catch((e) => {
          console.error("Auto initialized site settings writing fail:", e);
        });
      }
    }, (err) => handleFirestoreError(err, OperationType.GET, settingsPath));

    // 2. Products listener
    const pPath = 'products';
    const unsubProducts = onSnapshot(query(collection(db, pPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: Product[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Product));
      setProducts(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, pPath));

    // 3. Categories listener
    const cPath = 'categories';
    const unsubCats = onSnapshot(query(collection(db, cPath), orderBy('sortOrder', 'asc')), (snap) => {
      const items: Category[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Category));
      setCategories(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, cPath));

    // 4. Discounts listener
    const dPath = 'discounts';
    const unsubDiscounts = onSnapshot(query(collection(db, dPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: Discount[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Discount));
      setDiscounts(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, dPath));

    // 5. Orders listener
    const oPath = 'orders';
    const unsubOrders = onSnapshot(query(collection(db, oPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: Order[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Order));
      setOrders(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, oPath));

    const returnsPath = 'returnRequests';
    const unsubReturns = onSnapshot(query(collection(db, returnsPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: ReturnRequest[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as ReturnRequest));
      setReturnRequests(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, returnsPath));

    // 6. Customers list listener
    const cuPath = 'customers';
    const unsubCustomers = onSnapshot(query(collection(db, cuPath), orderBy('createdAt', 'desc')), (snap) => {
      const byEmail = new Map<string, Customer>();
      snap.forEach(d => {
        const data = d.data();
        const customer = {
          id: d.id,
          ...data,
          orderCount: typeof data.orderCount === 'number' ? data.orderCount : 0,
          totalSpent: typeof data.totalSpent === 'number' ? data.totalSpent : 0
        } as Customer;
        const emailKey = String(customer.email || (customer as any).customerEmail || d.id).toLowerCase().trim();
        const existing = byEmail.get(emailKey);
        if (!existing) {
          byEmail.set(emailKey, customer);
          return;
        }
        byEmail.set(emailKey, {
          ...existing,
          ...customer,
          id: String(customer.id || '').includes('@') ? existing.id : customer.id,
          orderCount: Math.max(Number(existing.orderCount || 0), Number(customer.orderCount || 0)),
          totalSpent: Math.max(Number(existing.totalSpent || 0), Number(customer.totalSpent || 0))
        } as Customer);
      });
      setCustomers(Array.from(byEmail.values()));
    }, (err) => handleFirestoreError(err, OperationType.LIST, cuPath));

    // 7. Admin users listener
    const adPath = 'adminUsers';
    const unsubAdmins = onSnapshot(query(collection(db, adPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: any[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() }));
      setAdmins(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, adPath));

    // 8. Collections (Drops) listener
    const colPath = 'collections';
    const unsubCollections = onSnapshot(query(collection(db, colPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: Collection[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Collection));
      setDrops(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, colPath));

    // 9. FAQs listener
    const faqPath = 'faqs';
    const unsubFaqs = onSnapshot(query(collection(db, faqPath), orderBy('sortOrder', 'asc')), (snap) => {
      const items: FAQ[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as FAQ));
      setFaqs(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, faqPath));

    const reviewPath = 'reviews';
    const unsubReviews = onSnapshot(query(collection(db, reviewPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: any[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() }));
      setReviews(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, reviewPath));

    // 10. Email Lists
    const unsubWait = onSnapshot(collection(db, 'WaitlistUsers'), (snap) => {
      const items: any[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() }));
      setWaitlistUsers(items);
    }, (err) => console.error("WaitlistUsers error", err));
    
    const unsubRestock = onSnapshot(collection(db, 'RestockUsers'), (snap) => {
      const items: any[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() }));
      setRestockUsers(items);
    }, (err) => console.error("RestockUsers error", err));

    const unsubNews = onSnapshot(collection(db, 'Newsletter'), (snap) => {
      const items: any[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() }));
      setNewsletterUsers(items);
    }, (err) => console.error("Newsletter error", err));

    return () => {
      unsubSettings();
      unsubProducts();
      unsubCats();
      unsubDiscounts();
      unsubOrders();
      unsubReturns();
      unsubCustomers();
      unsubAdmins();
      unsubCollections();
      unsubFaqs();
      unsubReviews();
      unsubWait();
      unsubRestock();
      unsubNews();
    };
  }, [adminEmail]);

  useEffect(() => {
    if (activeTab === 'traffic' && !posthogStats && !posthogLoading) {
      fetchPostHogStats();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'traffic') return;

    const intervalId = window.setInterval(() => {
      fetchPostHogStats(undefined, { silent: true });
    }, 30_000);

    return () => window.clearInterval(intervalId);
  }, [activeTab, posthogStartDate, posthogEndDate]);

  useEffect(() => {
    if (activeTab === 'discounts') {
      fetchAdminGiftCards();
    }
  }, [activeTab]);

  // TOGGLING MODES EXCLUSIVELY
  const updateSiteMode = async (mode: 'waitlist' | 'restocking' | 'ecommerce' | 'issue') => {
    const nextSettings = {
      waitlistMode: mode === 'waitlist',
      restockingMode: mode === 'restocking',
      ecommerceMode: mode === 'ecommerce',
      issueMode: mode === 'issue',
      allowOneDollarGiftCard: siteSettings.allowOneDollarGiftCard === true,
      updatedAt: serverTimestamp(),
      updatedBy: adminEmail
    };

    const path = 'siteSettings/main';
    try {
      await postAdminJson('/admin/site-mode', { mode });
      setSiteSettings(nextSettings);
      triggerToast(`Exclusive site mode changed layout to: ${mode.toUpperCase()} MODE`);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, path);
    }
  };

  const updateGiftCardTestingMode = async (enabled: boolean) => {
    const nextSettings = {
      ...siteSettings,
      allowOneDollarGiftCard: enabled,
      updatedAt: serverTimestamp(),
      updatedBy: adminEmail
    };

    const path = 'siteSettings/main';
    try {
      await postAdminJson('/admin/gift-card-testing', { allowOneDollarGiftCard: enabled });
      setSiteSettings(nextSettings);
      triggerToast(enabled ? '$1 gift card testing option enabled.' : '$1 gift card testing option disabled.');
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, path);
    }
  };

  // PRODUCTS CRUD
  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const formValues = new FormData(f);

    const imagesInput = formValues.get('images') as string;
    const imagesArray = imagesInput ? imagesInput.split(',').map(u => u.trim()) : [];
    
    const sizesInput = formValues.get('sizes') as string;
    const sizesArray = sizesInput ? sizesInput.split(',').map(s => s.trim()) : ['S', 'M', 'L',];

    const colorsInput = formValues.get('colors') as string;
    const colorsArray = colorsInput ? colorsInput.split(',').map(c => c.trim()) : ['Default'];

    const priceVal = parseFloat(formValues.get('price') as string);
    const salePriceVal = parseFloat(formValues.get('salePrice') as string) || 0;
    const inventoryVal = parseInt(formValues.get('inventory') as string) || 0;
    
    const dropIdVal = formValues.get('dropId') as string;
    const selectedDrop = drops.find(d => d.id === dropIdVal);

    const pData: Partial<Product> = {
      name: formValues.get('name') as string,
      slug: (formValues.get('slug') as string || formValues.get('name') as string || '').toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9-_]/g, ''),
      description: formValues.get('description') as string,
      shortDescription: formValues.get('shortDescription') as string,
      price: priceVal,
      salePrice: salePriceVal,
      categoryId: formValues.get('categoryId') as string,
      categoryName: categories.find(c => c.id === formValues.get('categoryId'))?.name || 'STREETWEAR',
      images: imagesArray.length ? imagesArray : [],
      sizes: sizesArray,
      colors: colorsArray,
      inventory: inventoryVal,
      stockLabel: formValues.get('stockLabel') as Product['stockLabel'],
      sku: formValues.get('sku') as string,
      status: formValues.get('status') as 'active' | 'inactive',
      featured: formValues.get('featured') === 'true',
      isFeatured: formValues.get('featured') === 'true',
      isSale: salePriceVal > 0 && salePriceVal < priceVal,
      isOutOfStock: inventoryVal <= 0,
      isNewArrival: formValues.get('isNewArrival') === 'true',
      isFinalSale: formValues.get('isFinalSale') === 'true',
      dropId: dropIdVal || '',
      dropName: selectedDrop?.name || '',
      dropSlug: selectedDrop?.slug || '',
      updatedAt: serverTimestamp()
    };

    try {
      let productId = editingProduct?.id;
      if (productId) {
        await updateDoc(doc(db, 'products', productId), pData);
        triggerToast('Product details updated successfully.');
      } else {
        pData.createdAt = serverTimestamp();
        const docRef = await addDoc(collection(db, 'products'), pData);
        productId = docRef.id;
        triggerToast('New product added successfully.');
      }

      // Sync collections (drops)
      if (productId) {
        const newDropId = pData.dropId;
        const oldDropId = editingProduct?.dropId;

        if (oldDropId && oldDropId !== newDropId) {
          const oldDrop = drops.find(d => d.id === oldDropId);
          if (oldDrop) {
            const updatedIds = (oldDrop.productIds || []).filter(id => id !== productId);
            await updateDoc(doc(db, 'collections', oldDropId), { productIds: updatedIds, updatedAt: serverTimestamp() });
          }
        }

        if (newDropId) {
          const newDrop = drops.find(d => d.id === newDropId);
          if (newDrop) {
            const currentIds = newDrop.productIds || [];
            if (!currentIds.includes(productId)) {
              await updateDoc(doc(db, 'collections', newDropId), { productIds: [...currentIds, productId], updatedAt: serverTimestamp() });
            }
          }
        }
      }

      setProductFormOpen(false);
      setEditingProduct(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
  };

  const deleteProductDoc = (id: string) => {
    showConfirm(
      'Delete Product',
      'This product deletion is irreversible. Do you wish to proceed?',
      async () => {
        try {
          // Remove from collection/drop if exists
          const pDoc = products.find(p => p.id === id);
          if (pDoc?.dropId) {
            const dropDoc = drops.find(d => d.id === pDoc.dropId);
            if (dropDoc) {
              const updatedIds = (dropDoc.productIds || []).filter(productId => productId !== id);
              await updateDoc(doc(db, 'collections', pDoc.dropId), { productIds: updatedIds, updatedAt: serverTimestamp() });
            }
          }
          await deleteDoc(doc(db, 'products', id));
          triggerToast('Product deleted from inventory catalog.', 'success');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
        }
      },
      'Delete'
    );
  };

  const duplicateProductDoc = async (product: Product) => {
    const { id, ...productData } = product;

    try {
      const docRef = await addDoc(collection(db, 'products'), {
        ...productData,
        images: [...(productData.images || [])],
        sizes: [...(productData.sizes || [])],
        colors: [...(productData.colors || [])],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      if (productData.dropId) {
        const dropDoc = drops.find(d => d.id === productData.dropId);
        if (dropDoc) {
          const currentIds = dropDoc.productIds || [];
          await updateDoc(doc(db, 'collections', productData.dropId), {
            productIds: currentIds.includes(docRef.id) ? currentIds : [...currentIds, docRef.id],
            updatedAt: serverTimestamp()
          });
        }
      }

      triggerToast('Product duplicated with the same details.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `products/${id || 'duplicate'}`);
    }
  };

  // IMAGE STORAGE UPLOAD HANDLER
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, folder: string, onUploadComplete: (url: string) => void) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(folder);

    try {
      const [{ ref, uploadBytes, getDownloadURL, getStorage }, { firebaseApp }] = await Promise.all([
        import('firebase/storage'),
        import('../lib/firebase')
      ]);
      const storage = getStorage(firebaseApp);
      const uploadFile = await compressImageForUpload(file, folder);
      const cleanedName = uploadFile.name.replace(/[^a-zA-Z0-9.-]/g, '_');
      const storageRef = ref(storage, `${folder}/${Date.now()}_${cleanedName}`);

      await uploadBytes(storageRef, uploadFile, {
        contentType: uploadFile.type || 'application/octet-stream'
      });

      const downloadURL = await getDownloadURL(storageRef);
      onUploadComplete(downloadURL);
      triggerToast('Image optimized and uploaded successfully to Firebase Storage.');
    } catch (err: any) {
      console.error('Firebase Storage upload failed:', err);
      triggerToast(`Image upload failed: ${err.message || String(err)}`, 'error');
    } finally {
      setUploadingImage(null);
    }
  };

  // DROPS CRUD
  const saveDrop = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const formValues = new FormData(f);

    const dData = {
      name: formValues.get('name') as string,
      slug: (formValues.get('slug') as string || formValues.get('name') as string || '').toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9-_]/g, ''),
      description: formValues.get('description') as string,
      image: formValues.get('image') as string || '',
      status: formValues.get('status') as 'active' | 'inactive',
      featured: formValues.get('featured') === 'true',
      launchDate: formValues.get('launchDate') as string || '',
      productIds: editingDrop ? editingDrop.productIds || [] : [],
      updatedAt: serverTimestamp()
    };

    try {
      if (editingDrop?.id) {
        await updateDoc(doc(db, 'collections', editingDrop.id), dData);
        triggerToast('Drop details updated.');
      } else {
        const payload = { ...dData, createdAt: serverTimestamp() };
        await addDoc(collection(db, 'collections'), payload);
        triggerToast('New limited drop collection created.');
      }
      setDropFormOpen(false);
      setEditingDrop(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'collections');
    }
  };

  const deleteDropDoc = (id: string) => {
    showConfirm(
      'Delete Drop',
      'This drop deletion is irreversible. Products inside will remain in general catalog. Continue?',
      async () => {
        try {
          await deleteDoc(doc(db, 'collections', id));
          triggerToast('Limited drop deleted.', 'success');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `collections/${id}`);
        }
      },
      'Delete'
    );
  };

  // FAQS CRUD
  const saveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const formValues = new FormData(f);

    const faqData = {
      question: formValues.get('question') as string,
      answer: formValues.get('answer') as string,
      sortOrder: parseInt(formValues.get('sortOrder') as string) || 0,
      updatedAt: serverTimestamp()
    };

    try {
      if (editingFaq?.id) {
        await updateDoc(doc(db, 'faqs', editingFaq.id), faqData);
        triggerToast('FAQ question revised.');
      } else {
        const payload = { ...faqData, createdAt: serverTimestamp() };
        await addDoc(collection(db, 'faqs'), payload);
        triggerToast('New FAQ question added.');
      }
      setFaqFormOpen(false);
      setEditingFaq(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'faqs');
    }
  };

  const deleteFaqDoc = (id: string) => {
    showConfirm(
      'Delete FAQ',
      'This FAQ entry deletion is irreversible. Continue?',
      async () => {
        try {
          await deleteDoc(doc(db, 'faqs', id));
          triggerToast('FAQ entry deleted.', 'success');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `faqs/${id}`);
        }
      },
      'Delete'
    );
  };

  const resetDangerTargets = [
    {
      id: 'products',
      label: 'Products',
      collectionPath: 'products',
      count: products.length,
      description: 'Deletes storefront product documents. Drops and order history are not deleted.'
    },
    {
      id: 'collections',
      label: 'Collections / Drops',
      collectionPath: 'collections',
      count: drops.length,
      description: 'Deletes collection and limited-drop documents. Products are not deleted.'
    },
    {
      id: 'categories',
      label: 'Categories',
      collectionPath: 'categories',
      count: categories.length,
      description: 'Deletes category documents used for product browsing.'
    },
    {
      id: 'discounts',
      label: 'Discount Codes',
      collectionPath: 'discounts',
      count: discounts.length,
      description: 'Deletes promo and discount code documents.'
    },
    {
      id: 'reviews',
      label: 'Reviews',
      collectionPath: 'reviews',
      count: reviews.length,
      description: 'Deletes customer product review documents.'
    },
    {
      id: 'customers',
      label: 'Customers',
      collectionPath: 'customers',
      count: customers.length,
      description: 'Deletes Firestore customer profile documents. Firebase Auth users are not deleted here.'
    },
    {
      id: 'orders',
      label: 'Order History',
      collectionPath: 'orders',
      count: orders.length,
      description: 'Deletes order history documents. Payment records in Stripe are not deleted.'
    }
  ] as const;

  // DATABASE RESET UTILITY
  const resetCollection = (target: typeof resetDangerTargets[number]) => {
    showConfirm(
      `Reset ${target.label}`,
      `WARNING: This will permanently delete ${target.count.toLocaleString()} document${target.count === 1 ? '' : 's'} from ${target.label}. ${target.description} This action cannot be undone. Continue?`,
      async () => {
        try {
          const snapshots = await getDocs(collection(db, target.collectionPath));
          for (const d of snapshots.docs) {
            await deleteDoc(doc(db, target.collectionPath, d.id));
          }
          triggerToast(`${target.label} reset complete. Deleted ${snapshots.size.toLocaleString()} document${snapshots.size === 1 ? '' : 's'}.`, 'success');
        } catch (err) {
          triggerToast(`${target.label} reset failed.`, 'error');
          console.error(err);
        }
      },
      `RESET ${target.label.toUpperCase()}`
    );
  };

  // CATEGORIES CRUD
  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const formValues = new FormData(f);

    const cData = {
      name: formValues.get('name') as string,
      slug: (formValues.get('slug') as string || formValues.get('name') as string || '').toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9-_]/g, ''),
      description: formValues.get('description') as string,
      image: formValues.get('image') as string || '',
      status: formValues.get('status') as 'active' | 'inactive',
      sortOrder: parseInt(formValues.get('sortOrder') as string) || 0,
      updatedAt: serverTimestamp()
    };

    try {
      if (editingCategory?.id) {
        await updateDoc(doc(db, 'categories', editingCategory.id), cData);
        triggerToast('Category details revised.');
      } else {
        const payload = { ...cData, createdAt: serverTimestamp() };
        await addDoc(collection(db, 'categories'), payload);
        triggerToast('E-commerce collection created successfully.');
      }
      setCategoryFormOpen(false);
      setEditingCategory(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'categories');
    }
  };

  const deleteCategoryDoc = (id: string) => {
    showConfirm(
      'Delete Category',
      'Warning: Deleting this category may orphan products. Continue?',
      async () => {
        try {
          await deleteDoc(doc(db, 'categories', id));
          triggerToast('Category destroyed.', 'success');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `categories/${id}`);
        }
      },
      'Delete'
    );
  };

  // DISCOUNTS CRUD
  const saveDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const formValues = new FormData(f);

    const normalizedCode = (formValues.get('code') as string).toUpperCase().replace(/[^A-Z0-9]/g, '');

    const dData = {
      code: normalizedCode,
      type: formValues.get('type') as 'percentage' | 'fixed',
      value: parseFloat(formValues.get('value') as string),
      active: formValues.get('active') === 'true',
      expiresAt: formValues.get('expiresAt') as string || null,
      usageLimit: parseInt(formValues.get('usageLimit') as string) || 9999,
      usageCount: editingDiscount ? editingDiscount.usageCount : 0,
      updatedAt: serverTimestamp()
    };

    try {
      if (editingDiscount?.id) {
        if (editingDiscount.id !== normalizedCode) {
          await setDoc(doc(db, 'discounts', normalizedCode), dData);
          await deleteDoc(doc(db, 'discounts', editingDiscount.id));
        } else {
          await updateDoc(doc(db, 'discounts', editingDiscount.id), dData);
        }
        triggerToast('Coupon modified on checkout gates.');
      } else {
        const payload = { ...dData, createdAt: serverTimestamp() };
        await setDoc(doc(db, 'discounts', normalizedCode), payload);
        triggerToast('Active store discount code generated.');
      }
      setDiscountFormOpen(false);
      setEditingDiscount(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'discounts');
    }
  };

  const deleteDiscountDoc = (id: string) => {
    showConfirm(
      'Delete Coupon',
      'Permadelete this discount coupon?',
      async () => {
        try {
          await deleteDoc(doc(db, 'discounts', id));
          triggerToast('Coupon deleted.', 'success');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `discounts/${id}`);
        }
      },
      'Delete'
    );
  };

  // ORDERS MANAGEMENT
  const updateOrderStatus = async (orderId: string, fStatus: any, pStatus: any) => {
    try {
      const result = await postAdminJson(`/admin/orders/${orderId}/status`, {
        fulfillmentStatus: fStatus,
        paymentStatus: pStatus
      });
      triggerToast(
        pStatus === 'refunded'
          ? 'Order marked as refunded. No payment refund was issued.'
          : result.emailSent
            ? 'Fulfillment status synchronized and customer email sent.'
            : 'Fulfillment status synchronized.'
      );
      if (viewingOrder && viewingOrder.id === orderId) {
        setViewingOrder(prev => prev ? { ...prev, fulfillmentStatus: fStatus, paymentStatus: pStatus } : null);
      }
    } catch (e: any) {
      triggerToast(e.message || 'Failed to update order status.', 'error');
    }
  };

  const updateReturnRequestStatus = async (requestId: string, status: 'approved' | 'denied') => {
    try {
      await updateDoc(doc(db, 'returnRequests', requestId), {
        status,
        reviewedBy: adminEmail,
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      triggerToast(`Return request marked ${status}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `returnRequests/${requestId}`);
    }
  };

  const closeReturnRequest = async (requestId: string) => {
    try {
      await deleteDoc(doc(db, 'returnRequests', requestId));
      triggerToast('Return request removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `returnRequests/${requestId}`);
    }
  };

  const saveTrackingInfo = async (e: React.FormEvent, orderId: string) => {
    e.preventDefault();
    try {
      const result = await postAdminJson(`/admin/orders/${orderId}/tracking`, {
        trackingNumber: trackingNumberForm.number,
        carrier: trackingNumberForm.carrier
      });
      triggerToast(result.emailSent ? 'Tracking saved and customer email sent.' : 'Tracking saved, but email failed to send.');
      setTrackingNumberForm({ number: '', carrier: '' });
      if (viewingOrder && viewingOrder.id === orderId) {
        setViewingOrder(prev => prev ? { ...prev, trackingNumber: trackingNumberForm.number, carrier: trackingNumberForm.carrier, fulfillmentStatus: 'shipped' } : null);
      }
    } catch (e: any) {
      triggerToast(e.message || 'Failed to save tracking information.', 'error');
    }
  };

  const saveItemTrackingInfo = async (e: React.FormEvent, order: Order, itemIndex: number) => {
    e.preventDefault();
    const orderId = order.id!;
    const key = getItemTrackingKey(orderId, itemIndex);
    const draft = itemTrackingForms[key] || { number: '', carrier: '' };
    try {
      const result = await postAdminJson(`/admin/orders/${orderId}/tracking`, {
        trackingNumber: draft.number,
        carrier: draft.carrier,
        itemIndex
      });
      triggerToast(result.emailSent ? 'Item tracking saved and customer email sent.' : 'Item tracking saved, but email failed to send.');
      setViewingOrder(prev => {
        if (!prev || prev.id !== orderId) return prev;
        const items = [...(prev.items || [])];
        items[itemIndex] = {
          ...items[itemIndex],
          trackingNumber: draft.number,
          carrier: draft.carrier,
          fulfillmentStatus: 'shipped'
        };
        return { ...prev, items, fulfillmentStatus: 'shipped' };
      });
    } catch (e: any) {
      triggerToast(e.message || 'Failed to save item tracking.', 'error');
    }
  };

  const fetchAdminGiftCards = async () => {
    try {
      const data = await fetchAdminJson('/admin/gift-credits');
      setAdminGiftCards(Array.isArray(data.cards) ? data.cards : []);
    } catch (err: any) {
      triggerToast(err.message || 'Failed to load gift cards.', 'error');
    }
  };

  const updateGiftCard = async () => {
    if (!editingGiftCard) return;
    try {
      const result = await postAdminJson(`/admin/gift-credits/${editingGiftCard.cardNumber}`, {
        balance: Number(editingGiftCard.balance || 0),
        note: editingGiftCard.note,
        customerEmail: editingGiftCard.customerEmail,
        emailCustomer: true
      });
      triggerToast(`Gift card ${result.cardNumber} updated.`);
      setEditingGiftCard(null);
      fetchAdminGiftCards();
    } catch (err: any) {
      triggerToast(err.message || 'Failed to update gift card.', 'error');
    }
  };

  const deleteGiftCard = async (cardNumber: string) => {
    try {
      await postAdminJson(`/admin/gift-credits/${cardNumber}/delete`, {});
      triggerToast(`Gift card ${String(cardNumber).replace(/(\d{4})(?=\d)/g, '$1 ')} deleted.`);
      fetchAdminGiftCards();
    } catch (err: any) {
      triggerToast(err.message || 'Failed to delete gift card.', 'error');
    }
  };

  const parseDraftItems = () => draftOrderForm.itemsText
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [name, quantity, price, size, color, productId, slug, image] = line.split('|').map(part => part.trim());
      return {
        name: name || `Manual item ${index + 1}`,
        quantity: Number(quantity || 1),
        price: Number(price || 0),
        size: size || '',
        color: color || '',
        productId: productId || 'manual-item',
        slug: slug || '',
        image: image || ''
      };
    });

  const getDraftSubtotal = () => parseDraftItems().reduce((total, item) => {
    return total + (Number(item.price || 0) * Number(item.quantity || 1));
  }, 0);

  const getCanadianClothingTaxRateAndLabel = (stateStr: string, countryStr: string) => {
    const normCountry = (countryStr || '').trim().toLowerCase();
    const normState = (stateStr || '').trim().toUpperCase();
    const isCanada = normCountry === 'canada' || normCountry === 'ca' || normCountry === '';

    if (!isCanada) {
      return { rate: 0, label: 'Export zero-rated (0%)' };
    }

    switch (normState) {
      case 'ON': case 'ONTARIO':
        return { rate: 0.13, label: 'HST (13%)' };
      case 'NB': case 'NEW BRUNSWICK':
      case 'NL': case 'NEWFOUNDLAND': case 'NEWFOUNDLAND AND LABRADOR':
      case 'NS': case 'NOVA SCOTIA':
      case 'PE': case 'PEI': case 'PRINCE EDWARD ISLAND':
        return { rate: 0.15, label: 'HST (15%)' };
      case 'AB': case 'ALBERTA':
      case 'BC': case 'BRITISH COLUMBIA':
      case 'SK': case 'SASKATCHEWAN':
      case 'MB': case 'MANITOBA':
      case 'QC': case 'QUEBEC': case 'QUÉBEC':
      case 'YT': case 'YUKON':
      case 'NT': case 'NORTHWEST TERRITORIES':
      case 'NU': case 'NUNAVUT':
      default:
        return { rate: 0.05, label: 'GST (5%)' };
    }
  };

  const draftHasTaxAddress = Boolean(draftOrderForm.shippingState.trim() && draftOrderForm.shippingCountry.trim());
  const draftTaxInfo = draftHasTaxAddress ? getCanadianClothingTaxRateAndLabel(draftOrderForm.shippingState, draftOrderForm.shippingCountry) : null;
  const draftTaxTotal = draftTaxInfo
    ? Math.round(Math.max(0, getDraftSubtotal() - Number(draftOrderForm.discountTotal || 0) + Number(draftOrderForm.shippingTotal || 0)) * draftTaxInfo.rate * 100) / 100
    : 0;

  useEffect(() => {
    if (!draftOrderOpen) return;
    const googleMapsApiKey = ((import.meta as any).env || {}).VITE_GOOGLE_MAPS_API_KEY || '';
    if (!googleMapsApiKey || !draftStreetInputRef.current) {
      setDraftAddressAutocompleteStatus(googleMapsApiKey ? '' : 'Address autocomplete activates when VITE_GOOGLE_MAPS_API_KEY is configured.');
      return;
    }

    let autocomplete: any = null;
    let listener: any = null;

    const getComponent = (components: any[], type: string, useShortName = false) => {
      const match = components.find((component) => component.types?.includes(type));
      return match ? (useShortName ? match.short_name : match.long_name) : '';
    };

    const initAutocomplete = () => {
      const google = (window as any).google;
      if (!google?.maps?.places || !draftStreetInputRef.current) return;
      if (autocomplete) return;

      autocomplete = new google.maps.places.Autocomplete(draftStreetInputRef.current, {
        fields: ['address_components', 'formatted_address'],
        types: ['address']
      });

      listener = autocomplete.addListener('place_changed', () => {
        const place = autocomplete.getPlace();
        const components = place.address_components || [];
        const streetNumber = getComponent(components, 'street_number');
        const route = getComponent(components, 'route');
        const locality =
          getComponent(components, 'locality') ||
          getComponent(components, 'postal_town') ||
          getComponent(components, 'sublocality');
        const adminArea = getComponent(components, 'administrative_area_level_1');
        const postalCode = getComponent(components, 'postal_code');
        const selectedCountry = getComponent(components, 'country');

        setDraftOrderForm(prev => ({
          ...prev,
          shippingAddressLine1: [streetNumber, route].filter(Boolean).join(' ') || place.formatted_address || prev.shippingAddressLine1,
          shippingCity: locality,
          shippingState: adminArea,
          shippingPostal: postalCode,
          shippingCountry: selectedCountry
        }));
      });

      setDraftAddressAutocompleteStatus('');
    };

    let retryCount = 0;
    let retryTimer: number | null = null;
    const retryInitAutocomplete = () => {
      initAutocomplete();
      if (autocomplete || retryCount >= 24) return;
      retryCount += 1;
      retryTimer = window.setTimeout(retryInitAutocomplete, 250);
    };

    const existingScript = document.querySelector<HTMLScriptElement>('script[data-google-maps-places="true"]');
    if ((window as any).google?.maps?.places) {
      retryInitAutocomplete();
    } else if (existingScript) {
      existingScript.addEventListener('load', retryInitAutocomplete, { once: true });
      existingScript.addEventListener('error', () => {
        setDraftAddressAutocompleteStatus('Google address autocomplete failed to load. Check API key, allowed domains, billing, and Maps JavaScript + Places APIs.');
      }, { once: true });
    } else {
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(googleMapsApiKey)}&libraries=places&loading=async`;
      script.async = true;
      script.defer = true;
      script.dataset.googleMapsPlaces = 'true';
      script.addEventListener('load', retryInitAutocomplete, { once: true });
      script.addEventListener('error', () => {
        setDraftAddressAutocompleteStatus('Google address autocomplete failed to load. Check API key, allowed domains, billing, and Maps JavaScript + Places APIs.');
      });
      document.head.appendChild(script);
    }

    return () => {
      if (retryTimer) window.clearTimeout(retryTimer);
      if (listener?.remove) listener.remove();
      autocomplete = null;
    };
  }, [draftOrderOpen]);

  const createDraftOrder = async () => {
    const items = parseDraftItems();
    if (items.length === 0) {
      triggerToast('At least one draft order item is required.', 'error');
      return;
    }
    if (!draftOrderForm.customerEmail.trim()) {
      triggerToast('Customer email is required.', 'error');
      return;
    }

    const shippingAddressRequired = !draftOrderForm.shippingAddressLine1.trim() ||
      !draftOrderForm.shippingCity.trim() ||
      !draftOrderForm.shippingState.trim() ||
      !draftOrderForm.shippingPostal.trim() ||
      !draftOrderForm.shippingCountry.trim();

    if (shippingAddressRequired) {
      triggerToast('Shipping address is required for draft invoices.', 'error');
      return;
    }

    try {
      const result = await postAdminJson('/admin/draft-orders', {
        customerName: draftOrderForm.customerName,
        customerEmail: draftOrderForm.customerEmail,
        items,
        shippingTotal: Number(draftOrderForm.shippingTotal || 0),
        discountTotal: Number(draftOrderForm.discountTotal || 0),
        taxTotal: draftTaxTotal,
        shippingAddress: {
          addressLine1: draftOrderForm.shippingAddressLine1,
          addressLine2: draftOrderForm.shippingAddressLine2,
          city: draftOrderForm.shippingCity,
          state: draftOrderForm.shippingState,
          postalCode: draftOrderForm.shippingPostal,
          country: draftOrderForm.shippingCountry
        },
        adminNotes: draftOrderForm.adminNotes
      });
      triggerToast(`Draft order ${result.orderNumber} created.`);
      setDraftOrderOpen(false);
    } catch (err: any) {
      triggerToast(err.message || 'Failed to create draft order.', 'error');
    }
  };

  const refreshStripeRisk = async (orderId: string) => {
    try {
      const result = await postAdminJson(`/admin/orders/${orderId}/risk-refresh`, {});
      triggerToast('Stripe fraud/risk details refreshed.');
      setViewingOrder(prev => prev ? { ...prev, ...result.risk } : null);
    } catch (err: any) {
      triggerToast(err.message || 'Failed to refresh risk details.', 'error');
    }
  };

  const createGiftCredit = async () => {
    try {
      const result = await postAdminJson('/admin/gift-credits', {
        customerEmail: giftCreditForm.customerEmail,
        amount: Number(giftCreditForm.amount || 0),
        note: giftCreditForm.note
      });
      setLastGiftCard({ cardNumber: result.cardNumber, pin: result.pin, expiresAt: result.expiresAt });
      triggerToast(result.emailSent ? `Gift card ${result.cardNumber} created and emailed.` : `Gift card ${result.cardNumber} created. ${result.emailError ? 'Email failed; PIN is shown below.' : 'Save the PIN now.'}`, result.emailError ? 'error' : 'success');
      setGiftCreditForm({ customerEmail: '', amount: '', note: '' });
      fetchAdminGiftCards();
    } catch (err: any) {
      triggerToast(err.message || 'Failed to create gift card/store credit.', 'error');
    }
  };

  const deleteCustomerAccount = (customer: Customer) => {
    showConfirm(
      'Delete customer account',
      `Delete the customer login/profile for ${customer.email}? Order records will remain for tax and support history.`,
      async () => {
        try {
          const result = await postAdminJson('/admin/customers/delete', {
            customerId: customer.id,
            email: customer.email
          });
          triggerToast(result.emailSent ? 'Customer account deleted and email sent.' : 'Customer account deleted.');
        } catch (err: any) {
          triggerToast(err.message || 'Failed to delete customer account.', 'error');
        }
      },
      'Delete'
    );
  };

  const deleteReview = (reviewId: string) => {
    showConfirm(
      'Delete review',
      'Delete this customer review permanently?',
      async () => {
        try {
          await postAdminJson('/admin/reviews/delete', { reviewId });
          triggerToast('Review deleted.');
        } catch (err: any) {
          triggerToast(err.message || 'Failed to delete review.', 'error');
        }
      },
      'Delete'
    );
  };

  const removeEmailListUser = (collectionName: 'WaitlistUsers' | 'RestockUsers' | 'Newsletter', id: string, email: string) => {
    showConfirm(
      'Remove email',
      `Remove ${email || id} from this email list?`,
      async () => {
        try {
          await deleteDoc(doc(db, collectionName, id));
          triggerToast('Email removed from list.');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `${collectionName}/${id}`);
        }
      },
      'Remove'
    );
  };

  const sendMassEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setMassEmailSending(true);
    try {
      const result = await postAdminJson('/admin/email-lists/send', {
        list: massEmailList,
        subject: massEmailSubject,
        body: massEmailBody
      });
      triggerToast(`Email sent to ${result.sent} recipients${result.failed ? ` (${result.failed} failed)` : ''}.`);
      setMassEmailSubject('');
      setMassEmailBody('');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to send email.', 'error');
    } finally {
      setMassEmailSending(false);
    }
  };

  const sendManualEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualEmailSending(true);
    try {
      const result = await postAdminJson('/admin/emails/send-manual', {
        template: manualEmailTemplate,
        recipients: manualEmailRecipients,
        subject: manualEmailSubject,
        body: manualEmailBody,
        orderLookup: manualEmailOrderLookup,
        invoiceUrl: manualEmailInvoiceUrl,
        carrier: manualEmailCarrier,
        trackingNumber: manualEmailTrackingNumber
      });
      triggerToast(`Manual email sent to ${result.sent} recipient${result.sent === 1 ? '' : 's'}.`);
      setManualEmailRecipients('');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to send manual email.', 'error');
    } finally {
      setManualEmailSending(false);
    }
  };

  const removeAdmin = (uid: string, email: string, role?: string) => {
    if (adminRole !== 'root') {
      triggerToast('Only root administrators can revoke admin access.', 'error');
      return;
    }
    if (role === 'root') {
      triggerToast('Root administrator access cannot be removed.', 'error');
      return;
    }
    showConfirm(
      'Revoke admin access',
      `Revoke administrator access for ${email}?`,
      async () => {
        try {
          await postAdminJson(`/admin/users/${uid}/revoke`, {});
          triggerToast('Administrator access revoked.');
        } catch (err) {
          triggerToast(err instanceof Error ? err.message : 'Failed to revoke admin access.', 'error');
        }
      },
      'Revoke'
    );
  };

  const handleLogout = () => {
    showConfirm(
      'Sign Out',
      'Are you sure you want to sign out of the admin panel?',
      async () => {
        await signOut(auth);
        window.location.reload();
      },
      'Sign Out'
    );
  };

  const getOrderDate = (order: Order) => {
    const raw = order.createdAt;
    const date = raw?.seconds ? new Date(raw.seconds * 1000) : new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date;
  };

  const getDateRangeBounds = (startDate: string, endDate: string) => {
    const start = startDate ? new Date(`${startDate}T00:00:00`) : null;
    const end = endDate ? new Date(`${endDate}T23:59:59.999`) : null;
    return { start, end };
  };

  const isOrderInDateRange = (order: Order, startDate: string, endDate: string) => {
    const orderDate = getOrderDate(order);
    if (!orderDate) return false;
    const { start, end } = getDateRangeBounds(startDate, endDate);
    if (start && orderDate < start) return false;
    if (end && orderDate > end) return false;
    return true;
  };

  const getOrderNetRevenue = (order: Order) => {
    if (!['paid', 'partially_refunded'].includes(order.paymentStatus)) return 0;
    return Math.max(0, Number(order.total || 0) - Number(order.amountRefunded || 0));
  };

  const isRevenueOrder = (order: Order) => getOrderNetRevenue(order) > 0;
  const isSalesCountOrder = (order: Order) => ['paid', 'partially_refunded'].includes(order.paymentStatus);

  const escapeCsvValue = (value: unknown) => {
    const normalized = value === null || value === undefined ? '' : String(value);
    return `"${normalized.replace(/"/g, '""')}"`;
  };

  const exportOrdersCsv = () => {
    const ordersToExport = orders
      .filter(order => isOrderInDateRange(order, orderExportStartDate, orderExportEndDate))
      .sort((a, b) => {
        const aTime = getOrderDate(a)?.getTime() || 0;
        const bTime = getOrderDate(b)?.getTime() || 0;
        return bTime - aTime;
      });

    if (ordersToExport.length === 0) {
      triggerToast('No orders found in the selected export window.', 'error');
      return;
    }

    const headers = [
      'Order Number',
      'Order Date',
      'Customer Name',
      'Customer Email',
      'Customer Phone',
      'Payment Status',
      'Fulfillment Status',
      'Subtotal CAD',
      'Discount CAD',
      'Shipping CAD',
      'Tax CAD',
      'Gross Total CAD',
      'Refunded CAD',
      'Net Revenue CAD',
      'Shipping Address',
      'Items',
      'Tracking Number',
      'Carrier'
    ];

    const rows = ordersToExport.map(order => {
      const address = order.shippingAddress
        ? [
            order.shippingAddress.addressLine1,
            order.shippingAddress.addressLine2,
            order.shippingAddress.city,
            order.shippingAddress.state,
            order.shippingAddress.postalCode,
            order.shippingAddress.country
          ].filter(Boolean).join(', ')
        : '';
      const items = (order.items || [])
        .map(item => `${item.quantity}x ${item.name} (${item.size || 'N/A'} / ${item.color || 'N/A'}) @ $${item.price}`)
        .join(' | ');
      const orderDate = getOrderDate(order);
      const grossTotal = order.total || 0;
      const refundedTotal = Number(order.amountRefunded || (order.paymentStatus === 'refunded' ? grossTotal : 0));
      const netRevenue = getOrderNetRevenue(order);

      return [
        order.orderNumber,
        orderDate ? orderDate.toISOString() : '',
        order.customerName,
        order.customerEmail,
        order.customerPhone || '',
        order.paymentStatus,
        order.fulfillmentStatus,
        (order.subtotal || 0).toFixed(2),
        (order.discountTotal || 0).toFixed(2),
        (order.shippingTotal || 0).toFixed(2),
        (order.taxTotal || 0).toFixed(2),
        grossTotal.toFixed(2),
        refundedTotal.toFixed(2),
        netRevenue.toFixed(2),
        address,
        items,
        order.trackingNumber || '',
        order.carrier || ''
      ];
    });

    const csv = [headers, ...rows]
      .map(row => row.map(escapeCsvValue).join(','))
      .join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const startLabel = orderExportStartDate || 'all-start';
    const endLabel = orderExportEndDate || 'all-end';
    anchor.href = url;
    anchor.download = `nox-afterhours-orders-${startLabel}-to-${endLabel}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    triggerToast(`Exported ${ordersToExport.length} orders as CSV.`);
  };

  const exportProductsCsv = () => {
    if (products.length === 0) {
      triggerToast('No products to export.', 'error');
      return;
    }

    const headers = ['SKU', 'Name', 'Slug', 'Category', 'Drop', 'Price CAD', 'Sale Price CAD', 'Total Stock', 'Status', 'Stock Label'];
    const rows = products.map(product => [
      product.sku || '',
      product.name,
      product.slug || '',
      product.categoryName || '',
      product.dropName || '',
      (product.price || 0).toFixed(2),
      (product.salePrice || 0).toFixed(2),
      getTotalStock(product),
      product.status || '',
      product.stockLabel || ''
    ]);
    const csv = [headers, ...rows].map(row => row.map(escapeCsvValue).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `nox-afterhours-products-${formatDateInputValue(new Date())}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    triggerToast(`Exported ${products.length} products.`);
  };

  // --- ANALYTICS CALCULATIONS ---
  const getRevenueAnalytics = () => {
    const rangedOrders = orders.filter(order => isOrderInDateRange(order, revenueStartDate, revenueEndDate));
    const revenueOrders = rangedOrders.filter(isRevenueOrder);
    const salesCountOrders = rangedOrders.filter(isSalesCountOrder);
    const totalRev = revenueOrders.reduce((sum, o) => sum + getOrderNetRevenue(o), 0);
    const totalOrdersCount = revenueOrders.length;
    const refundedOrdersCount = rangedOrders.filter(o => o.paymentStatus === 'refunded' || o.paymentStatus === 'partially_refunded').length;
    const refundedTotal = rangedOrders
      .reduce((sum, o) => sum + Number(o.amountRefunded || (o.paymentStatus === 'refunded' ? o.total || 0 : 0)), 0);
    const avgOrderVal = totalOrdersCount > 0 ? (totalRev / totalOrdersCount) : 0;
    
    // Revenue categories
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

    const oneMonthAgo = new Date();
    oneMonthAgo.setDate(oneMonthAgo.getDate() - 30);

    let revToday = 0;
    let revWeek = 0;
    let revMonth = 0;
    let ordersToday = 0;
    let ordersWeek = 0;
    let ordersMonth = 0;

    revenueOrders.forEach(o => {
      const oDate = getOrderDate(o);
      if (!oDate) return;
      const net = getOrderNetRevenue(o);

      if (oDate >= today) {
        revToday += net;
        ordersToday += 1;
      }
      if (oDate >= oneWeekAgo) {
        revWeek += net;
        ordersWeek += 1;
      }
      if (oDate >= oneMonthAgo) {
        revMonth += net;
        ordersMonth += 1;
      }
    });

    // Chart datasets aggregation for selected range or last 7 days.
    const dailyMap: { [key: string]: { date: string; revenue: number; orders: number } } = {};
    const { start, end } = getDateRangeBounds(revenueStartDate, revenueEndDate);
    const chartStart = start || (() => {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      d.setHours(0, 0, 0, 0);
      return d;
    })();
    const chartEnd = end || (() => {
      const d = new Date();
      d.setHours(23, 59, 59, 999);
      return d;
    })();

    const crossesYear = chartStart.getFullYear() !== chartEnd.getFullYear();
    const daySpan = Math.ceil((chartEnd.getTime() - chartStart.getTime()) / (1000 * 60 * 60 * 24));
    const useYearLabels = crossesYear || daySpan > 330;
    const makeDateKey = (date: Date) => date.toISOString().slice(0, 10);
    const makeDateLabel = (date: Date) => date.toLocaleDateString('en-US', useYearLabels
      ? { month: 'short', day: 'numeric', year: '2-digit' }
      : { month: 'short', day: 'numeric' }
    );

    for (let d = new Date(chartStart); d <= chartEnd; d.setDate(d.getDate() + 1)) {
      const key = makeDateKey(d);
      dailyMap[key] = { date: makeDateLabel(d), revenue: 0, orders: 0 };
    }

    revenueOrders.forEach(o => {
      const oDate = getOrderDate(o);
      if (!oDate) return;
      
      const key = makeDateKey(oDate);
      if (dailyMap[key]) {
        dailyMap[key].revenue += getOrderNetRevenue(o);
        dailyMap[key].orders += 1;
      }
    });

    const chartData = Object.values(dailyMap);

    // Bootstrapped chart data if database is empty so graphics render stunningly
    const fallbackChartData = [
      { date: 'May 13', revenue: 475, orders: 3 },
      { date: 'May 14', revenue: 850, orders: 5 },
      { date: 'May 15', revenue: 540, orders: 3 },
      { date: 'May 16', revenue: 1290, orders: 7 },
      { date: 'May 17', revenue: 350, orders: 2 },
      { date: 'May 18', revenue: 1650, orders: 10 },
      { date: 'May 19', revenue: 2150, orders: 12 },
    ];

    const chartToRender = totalOrdersCount > 0 || revenueStartDate || revenueEndDate ? chartData : fallbackChartData;

    // Hot Selling products
    const prodCounts: { [key: string]: { id: string; name: string; image: string; sold: number; revenue: number; status: 'active' | 'inactive' } } = {};
    const categoryCounts: { [name: string]: { name: string; sold: number; revenue: number } } = {};
    const dropCounts: { [name: string]: { name: string; sold: number; revenue: number } } = {};

    products.forEach(product => {
      if (!product.id) return;
      prodCounts[product.id] = {
        id: product.id,
        name: product.name || 'Untitled Product',
        image: product.images?.[0] || '',
        sold: 0,
        revenue: 0,
        status: product.status || 'inactive'
      };
    });

    salesCountOrders.forEach(o => {
      (o.items || []).forEach(it => {
        const productMeta = products.find(product => product.id === it.productId);
        const productKey = String(it.productId || `${it.name}-${it.size || ''}-${it.color || ''}`).trim();
        const productName = productMeta?.name || it.name || 'Unknown Product';
        const productImage = productMeta?.images?.[0] || it.image || '';
        const productStatus = productMeta?.status || 'inactive';

        if (!prodCounts[productKey]) {
          prodCounts[productKey] = { id: productKey, name: productName, image: productImage, sold: 0, revenue: 0, status: productStatus };
        }
        prodCounts[productKey].sold += Number(it.quantity || 0);
        prodCounts[productKey].revenue += (Number(it.price || 0) * Number(it.quantity || 0));

        const categoryName = productMeta?.categoryName || 'Uncategorized';
        const dropName = productMeta?.dropName || 'General Catalog';
        if (!categoryCounts[categoryName]) {
          categoryCounts[categoryName] = { name: categoryName, sold: 0, revenue: 0 };
        }
        if (!dropCounts[dropName]) {
          dropCounts[dropName] = { name: dropName, sold: 0, revenue: 0 };
        }
        categoryCounts[categoryName].sold += it.quantity;
        categoryCounts[categoryName].revenue += (it.price * it.quantity);
        dropCounts[dropName].sold += it.quantity;
        dropCounts[dropName].revenue += (it.price * it.quantity);
      });
    });

    const topSelling = Object.values(prodCounts).sort((a, b) => {
      if (b.sold !== a.sold) return b.sold - a.sold;
      if (b.revenue !== a.revenue) return b.revenue - a.revenue;
      return a.name.localeCompare(b.name);
    });
    const salesByCategory = Object.values(categoryCounts).sort((a, b) => b.revenue - a.revenue).slice(0, 6);
    const salesByDrop = Object.values(dropCounts).sort((a, b) => b.revenue - a.revenue).slice(0, 6);

    return {
      totalRev,
      avgOrderVal,
      revToday,
      revWeek,
      revMonth,
      ordersToday,
      ordersWeek,
      ordersMonth,
      ordersInRange: totalOrdersCount,
      refundedOrdersInRange: refundedOrdersCount,
      refundedTotal,
      chartToRender,
      topSelling,
      salesByCategory,
      salesByDrop
    };
  };

  const analytics = getRevenueAnalytics();
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
    { id: 'modes', label: 'Site Modes', Icon: ToggleLeft },
    { id: 'products', label: 'Products', Icon: Shirt },
    { id: 'categories', label: 'Categories', Icon: FolderOpen },
    { id: 'drops', label: 'Drops', Icon: Layers },
    { id: 'discounts', label: 'Discounts', Icon: Tag },
    { id: 'orders', label: 'Orders', Icon: ShoppingBag },
    { id: 'revenue', label: 'Revenue', Icon: BarChart3 },
    { id: 'traffic', label: 'Traffic', Icon: BarChart3 },
    { id: 'customers', label: 'Customers', Icon: Users },
    { id: 'reviews', label: 'Reviews', Icon: Star },
    { id: 'emails', label: 'Email Lists', Icon: Mail },
    { id: 'faq', label: 'FAQ Manager', Icon: HelpCircle },
    { id: 'settings', label: 'Settings', Icon: Settings2 }
  ] as const;

  const handleAdminNav = (tabId: typeof activeTab) => {
    setActiveTab(tabId);
    setMobileSidebarOpen(false);
  };

  return (
    <div id="admin-dashboard-layout" className="min-h-screen md:h-screen bg-brand-black text-white flex relative font-sans overflow-x-hidden md:overflow-hidden">

      {/* TOAST NOTIFIER */}
      <AnimatePresence>
        {toast && (
          <motion.div
            id="admin-notification-toast"
            initial={{ opacity: 0, y: -40, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`fixed top-4 left-3 right-3 sm:left-auto sm:top-6 sm:right-6 z-50 flex items-center gap-3 px-4 sm:px-5 py-3 sm:py-4 border rounded-md shadow-2xl backdrop-blur-md sm:max-w-sm ${toast.type === 'success' ? 'bg-zinc-950/90 border-zinc-500/20 text-white' : 'bg-red-950/95 border-red-500/30 text-red-200'}`}
          >
            {toast.type === 'success' ? (
              <CheckCircle className="h-5 w-5 text-white animate-pulse" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-400" />
            )}
            <span className="font-mono text-xs uppercase tracking-wider leading-relaxed">{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SIDEBAR NAVIGATION */}
      <AnimatePresence>
        {mobileSidebarOpen && (
          <motion.button
            type="button"
            aria-label="Close admin navigation"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMobileSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-black/75 backdrop-blur-sm md:hidden"
          />
        )}
      </AnimatePresence>

      <aside className={`fixed inset-y-0 left-0 z-40 bg-brand-gray border-r border-white/5 flex flex-col justify-between shrink-0 transition-all duration-300 md:relative md:inset-auto md:h-screen ${
        mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
      } w-[min(88vw,20rem)] ${sidebarCollapsed ? 'md:w-20' : 'md:w-72'}`}>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Logo Identity */}
          <div className={`px-4 py-5 border-b border-white/5 flex items-center gap-3 ${sidebarCollapsed ? 'justify-center' : 'justify-between'}`}>
            <div className={`min-w-0 ${sidebarCollapsed ? 'block md:hidden' : 'block'}`}>
              <img src="/nox-logo-small.png" alt="NOX." className="h-6 w-auto nox-logo-on-dark object-contain" width="420" height="175" decoding="async" />
              <span className="font-mono text-[9px] uppercase tracking-[0.3em] text-white/30 block mt-2">ADMIN PANEL v1.2</span>
            </div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed(prev => !prev)}
              aria-label={sidebarCollapsed ? 'Expand admin sidebar' : 'Collapse admin sidebar'}
              className="hidden h-10 w-10 rounded border border-white/10 bg-black/30 text-white/50 hover:text-white hover:border-white/30 md:flex items-center justify-center transition"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close admin sidebar"
              className="h-10 w-10 rounded border border-white/10 bg-black/30 text-white/50 hover:text-white hover:border-white/30 flex items-center justify-center transition md:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Links list */}
          <nav className={`p-3 space-y-1 ${sidebarCollapsed ? 'px-2' : 'px-4'}`}>
            {navItems.map(nav => {
              const ActiveIcon = nav.Icon;
              return (
                <button
                  id={`nav-tab-${nav.id}`}
                  key={nav.id}
                  onClick={() => handleAdminNav(nav.id)}
                  title={nav.label}
                  className={`w-full flex items-center rounded text-xs font-mono uppercase tracking-widest transition cursor-pointer ${
                    sidebarCollapsed ? 'gap-3.5 px-4 py-3 md:justify-center md:gap-0 md:px-0 md:py-3.5' : 'gap-3.5 px-4 py-3'
                  } ${activeTab === nav.id ? 'bg-white text-black font-semibold' : 'text-white/40 hover:text-white/80 hover:bg-white/5'}`}
                >
                  <ActiveIcon className="h-4 w-4 shrink-0" />
                  <span className={sidebarCollapsed ? 'truncate md:sr-only' : 'truncate'}>{nav.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* User Badge / Logout */}
        <div className="p-4 border-t border-white/5 space-y-3">
          <div className={`flex items-center gap-3 px-2 ${sidebarCollapsed ? 'justify-center' : ''}`}>
            <div className="h-8 w-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
              <User className="h-4 w-4 text-white/60" />
            </div>
            <div className={`overflow-hidden ${sidebarCollapsed ? 'block md:hidden' : 'block'}`}>
              <span className="font-mono text-[10px] uppercase tracking-wider text-white/40 block">Authenticated</span>
              <span className="font-mono text-[11px] text-white/80 truncate block">{adminEmail}</span>
            </div>
          </div>

          <button
            id="admin-logout-btn"
            onClick={handleLogout}
            title="Sign out"
            className="w-full bg-brand-black hover:bg-neutral-900 border border-white/10 hover:border-white/30 text-white/50 hover:text-white py-2.5 rounded text-[11px] font-mono uppercase tracking-[0.15em] flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className={sidebarCollapsed ? 'md:sr-only' : ''}>SIGN OUT</span>
          </button>
        </div>
      </aside>

      {/* PRIMARY VIEWS CONTAINER */}
      <main className="flex-1 min-w-0 w-full p-3 sm:p-6 lg:p-10 xl:p-12 overflow-y-auto md:h-screen">
        <div className="w-full max-w-none space-y-6 sm:space-y-10">
          
          {/* HEADER BAR */}
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-white/5 pb-5 sm:pb-6">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Open admin navigation"
                className="mt-1 h-11 w-11 shrink-0 rounded border border-white/10 bg-brand-gray text-white/70 hover:text-white hover:border-white/30 flex items-center justify-center transition md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="font-display font-light text-xl sm:text-4xl uppercase tracking-[0.08em] sm:tracking-[0.15em] text-white break-words">
                  {activeTab.toUpperCase()}
                </h1>
                <p className="font-mono text-[10px] sm:text-[10.5px] uppercase tracking-[0.14em] sm:tracking-widest text-white/30 mt-1 leading-relaxed">
                  Manage products, orders, customers, and live site mode / {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>

            {/* QUICK INDICATOR OF ACTIVE MODE */}
            <div className="w-full lg:w-auto bg-brand-gray border border-white/5 py-2.5 px-3 sm:px-4 rounded flex flex-wrap items-center gap-2 sm:gap-3 font-mono text-[10px] sm:text-[11px] tracking-widest uppercase shrink-0">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
              </span>
              <span className="text-white/40">Active Layout:</span>
              <span className="text-white font-semibold">
                {siteSettings.waitlistMode && 'WAITLIST'}
                {siteSettings.restockingMode && 'RESTOCKING'}
                {siteSettings.ecommerceMode && 'ECOMMERCE SHOP'}
                {siteSettings.issueMode && 'ISSUE PAUSE'}
              </span>
            </div>
          </div>

          {/* TAB 1: DASHBOARD OVERVIEW */}
          {activeTab === 'dashboard' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
              {/* Core stat cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                
                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-white/40">Total Revenue</span>
                    <DollarSign className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">${analytics.totalRev.toLocaleString()}</p>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-white/20 block mt-2">Paid order total</span>
                </div>

                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-white/40">Orders Received</span>
                    <ShoppingBag className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">{orders.length}</p>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-white/20 block mt-2">Orders placed by customers</span>
                </div>

                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-white/40">Total Customers</span>
                    <Users className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">{customers.length}</p>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-white/20 block mt-2">Customer accounts and buyers</span>
                </div>

                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-white/40">Active Products</span>
                    <Shirt className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">{products.length}</p>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-white/20 block mt-2">{categories.length} core collections</span>
                </div>

              </div>

              {/* QUICK INSTANT LAYOUT TOGGLES */}
              <div className="bg-brand-gray/40 border border-white/5 rounded p-6 space-y-4">
                <h3 className="font-mono text-[12px] uppercase tracking-widest text-white/70">Exclusive Layout Deployment Switch</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-4">
                  
                  <button
                    onClick={() => updateSiteMode('waitlist')}
                    className={`p-4 rounded border text-left flex flex-col items-stretch justify-between min-h-32 cursor-pointer transition ${siteSettings.waitlistMode ? 'bg-white text-black border-white' : 'bg-[#0b0b0b] border-white/5 text-white/50 hover:bg-[#111]'}`}
                  >
                    <span className="block w-full text-left font-mono text-[10px] uppercase tracking-widest font-semibold">Option A</span>
                    <div className="w-full text-left">
                      <h4 className="font-display uppercase tracking-widest text-sm font-semibold">Waitlist Page</h4>
                      <p className="font-mono text-[9px] uppercase tracking-wider opacity-60 mt-1">Collects emails for waitlist</p>
                    </div>
                  </button>

                  <button
                    onClick={() => updateSiteMode('restocking')}
                    className={`p-4 rounded border text-left flex flex-col items-stretch justify-between min-h-32 cursor-pointer transition ${siteSettings.restockingMode ? 'bg-white text-black border-white' : 'bg-[#0b0b0b] border-white/5 text-white/50 hover:bg-[#111]'}`}
                  >
                    <span className="block w-full text-left font-mono text-[10px] uppercase tracking-widest font-semibold">Option B</span>
                    <div className="w-full text-left">
                      <h4 className="font-display uppercase tracking-widest text-sm font-semibold">Restocking Page</h4>
                      <p className="font-mono text-[9px] uppercase tracking-wider opacity-60 mt-1">Collects emails for returning pieces</p>
                    </div>
                  </button>

                  <button
                    onClick={() => updateSiteMode('ecommerce')}
                    className={`p-4 rounded border text-left flex flex-col items-stretch justify-between min-h-32 cursor-pointer transition ${siteSettings.ecommerceMode ? 'bg-white text-black border-white' : 'bg-[#0b0b0b] border-white/5 text-white/50 hover:bg-[#111]'}`}
                  >
                    <span className="block w-full text-left font-mono text-[10px] uppercase tracking-widest font-semibold">Option C</span>
                    <div className="w-full text-left">
                      <h4 className="font-display uppercase tracking-widest text-sm font-semibold">E-Commerce Shop</h4>
                      <p className="font-mono text-[9px] uppercase tracking-wider opacity-60 mt-1">Launches the active collection catalog</p>
                    </div>
                  </button>

                  <button
                    onClick={() => updateSiteMode('issue')}
                    className={`p-4 rounded border text-left flex flex-col items-stretch justify-between min-h-32 cursor-pointer transition ${siteSettings.issueMode ? 'bg-white text-black border-white' : 'bg-[#0b0b0b] border-white/5 text-white/50 hover:bg-[#111]'}`}
                  >
                    <span className="block w-full text-left font-mono text-[10px] uppercase tracking-widest font-semibold">Option D</span>
                    <div className="w-full text-left">
                      <h4 className="font-display uppercase tracking-widest text-sm font-semibold">Issue Pause</h4>
                      <p className="font-mono text-[9px] uppercase tracking-wider opacity-60 mt-1">Temporary notice with no email form</p>
                    </div>
                  </button>

                </div>
              </div>

              {/* RECENT ORDERS CAROUSEL GRID */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                
                {/* Orders Log */}
                <div className="bg-brand-gray border border-white/5 rounded p-6 space-y-4">
                  <header className="flex justify-between items-center border-b border-white/5 pb-3">
                    <h3 className="font-mono text-[12px] uppercase tracking-widest text-white/80">RECENT ORDERS LOG</h3>
                    <button onClick={() => setActiveTab('orders')} className="text-white/40 hover:text-white uppercase font-mono text-[10px] tracking-wider transition">View All</button>
                  </header>
                  
                  {orders.length === 0 ? (
                    <p className="font-mono text-[11px] text-white/30 uppercase tracking-widest py-8 text-center">No orders filed.</p>
                  ) : (
                    <div className="space-y-3.5">
                      {orders.slice(0, 4).map(o => (
                        <div key={o.id} className="flex justify-between items-center p-3 rounded bg-black/40 border border-white/5 text-xs">
                          <div>
                            <span className="font-mono text-white/80 font-bold block">{o.orderNumber}</span>
                            <span className="font-mono text-[10px] text-white/40 block mt-0.5">{o.customerName} &bull; {o.items.length} items</span>
                          </div>
                          <div className="text-right">
                            <span className="font-mono font-medium block">${o.total}</span>
                            <span className={`text-[10px] uppercase tracking-[0.15em] font-mono font-medium ${o.fulfillmentStatus === 'delivered' ? 'text-green-400' : 'text-zinc-400'}`}>{o.fulfillmentStatus}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Hot Products log */}
                <div className="bg-brand-gray border border-white/5 rounded p-6 space-y-4">
                  <h3 className="font-mono text-[12px] uppercase tracking-widest text-white/80 border-b border-white/5 pb-3">TOP SELLING PRODUCTS</h3>
                  {products.length === 0 ? (
                    <p className="font-mono text-[11px] text-white/30 uppercase tracking-widest py-8 text-center">No products in catalog yet.</p>
                  ) : (
                    <div className="max-h-[360px] space-y-3.5 overflow-y-auto pr-1 custom-scrollbar">
                      {analytics.topSelling.map((p, idx) => (
                        <div key={p.id || idx} className="flex items-center justify-between gap-3 p-3 rounded bg-black/40 border border-white/5 text-xs">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-12 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-white/10 bg-black/50">
                              {p.image ? (
                                <img src={p.image} alt={p.name} className="h-full w-full object-contain p-1" loading="lazy" referrerPolicy="no-referrer" />
                              ) : (
                                <Shirt className="h-4 w-4 text-white/20" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <span className="block font-display uppercase tracking-wider text-white/80 truncate">{p.name}</span>
                              <span className="block font-mono text-[9px] uppercase tracking-widest text-white/25 truncate">#{idx + 1} / {p.status}</span>
                            </div>
                          </div>
                          <span className="shrink-0 text-right font-mono text-[12px] text-white/40 font-medium">{p.sold} sold<br /><span className="text-white font-semibold">${p.revenue.toFixed(2)}</span></span>
                        </div>
                      ))}
                      {analytics.topSelling.length === 0 && (
                        <p className="font-mono text-[11px] text-white/30 uppercase tracking-widest py-8 text-center">No paid product sales yet.</p>
                      )}
                    </div>
                  )}
                </div>

              </div>
            </motion.div>
          )}

          {/* TAB 2: EXCLUSIVE MODE SWITCH CONTROLS */}
          {activeTab === 'modes' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8 w-full max-w-none">
              <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-6">
                <div>
                  <h2 className="font-mono text-xs uppercase tracking-widest text-white/60 mb-2">Configure Target Main Domain View</h2>
                  <p className="font-mono text-[11.5px] leading-relaxed text-white/30 tracking-wider">
                    Choose what visitors see on www.noxafterhours.com. Changes save to Firebase and update the live experience.
                  </p>
                </div>

                <div className="space-y-4 pt-4 border-t border-white/5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 bg-brand-black border border-white/10 rounded">
                    <div className="min-w-0">
                      <span className="block font-display text-sm tracking-wider uppercase font-semibold">1. WAITLIST COMING SOON</span>
                      <span className="font-mono text-[9px] text-white/30 tracking-widest uppercase">Displays original count timer to September 30, 2026.</span>
                    </div>
                    <button
                      id="mode-set-waitlist-btn"
                      onClick={() => updateSiteMode('waitlist')}
                      className={`w-full sm:w-auto px-4 py-2.5 font-mono text-[10px] uppercase tracking-widest rounded transition ${siteSettings.waitlistMode ? 'bg-white text-black font-semibold' : 'bg-white/5 text-white hover:bg-white/10'}`}
                    >
                      {siteSettings.waitlistMode ? 'ACTIVE' : 'ACTIVATE'}
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 bg-brand-black border border-white/10 rounded">
                    <div className="min-w-0">
                      <span className="block font-display text-sm tracking-wider uppercase font-semibold">2. ARCHIVE RESTOCKING</span>
                      <span className="font-mono text-[9px] text-white/30 tracking-widest uppercase">Displays locked stockpile message + priority sign-up form.</span>
                    </div>
                    <button
                      id="mode-set-restock-btn"
                      onClick={() => updateSiteMode('restocking')}
                      className={`w-full sm:w-auto px-4 py-2.5 font-mono text-[10px] uppercase tracking-widest rounded transition ${siteSettings.restockingMode ? 'bg-white text-black font-semibold' : 'bg-white/5 text-white hover:bg-white/10'}`}
                    >
                      {siteSettings.restockingMode ? 'ACTIVE' : 'ACTIVATE'}
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 bg-brand-black border border-white/10 rounded">
                    <div className="min-w-0">
                      <span className="block font-display text-sm tracking-wider uppercase font-semibold">3. CAMPAIGN E-COMMERCE</span>
                      <span className="font-mono text-[9px] text-white/30 tracking-widest uppercase">Activates the full clothing catalog and checkout pipeline.</span>
                    </div>
                    <button
                      id="mode-set-ecommerce-btn"
                      onClick={() => updateSiteMode('ecommerce')}
                      className={`w-full sm:w-auto px-4 py-2.5 font-mono text-[10px] uppercase tracking-widest rounded transition ${siteSettings.ecommerceMode ? 'bg-white text-black font-semibold' : 'bg-white/5 text-white hover:bg-white/10'}`}
                    >
                      {siteSettings.ecommerceMode ? 'ACTIVE' : 'ACTIVATE'}
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 bg-brand-black border border-white/10 rounded">
                    <div className="min-w-0">
                      <span className="block font-display text-sm tracking-wider uppercase font-semibold">4. ISSUE PAUSE</span>
                      <span className="font-mono text-[9px] text-white/30 tracking-widest uppercase">Temporarily shuts down the site experience with no email collection.</span>
                    </div>
                    <button
                      id="mode-set-issue-btn"
                      onClick={() => updateSiteMode('issue')}
                      className={`w-full sm:w-auto px-4 py-2.5 font-mono text-[10px] uppercase tracking-widest rounded transition ${siteSettings.issueMode ? 'bg-white text-black font-semibold' : 'bg-white/5 text-white hover:bg-white/10'}`}
                    >
                      {siteSettings.issueMode ? 'ACTIVE' : 'ACTIVATE'}
                    </button>
                  </div>
                </div>

                <div className="bg-brand-black p-4 rounded text-[10.5px] font-mono tracking-widest text-white/30 border border-white/5 space-y-1 block uppercase">
                  <span>Last updated by: {siteSettings.updatedBy || 'Admin'}</span>
                  <span>Updated at: {siteSettings.updatedAt?.seconds ? new Date(siteSettings.updatedAt.seconds * 1000).toLocaleString() : 'N/A'}</span>
                </div>

                <div className="mt-6 border-t border-white/5 pt-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 bg-brand-black border border-white/10 rounded">
                    <div className="min-w-0">
                      <span className="block font-display text-sm tracking-wider uppercase font-semibold">$1 Gift Card Testing</span>
                      <span className="font-mono text-[9px] text-white/30 tracking-widest uppercase">
                        Shows a $1 gift card option on the public gift-card page for testing only.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateGiftCardTestingMode(!(siteSettings.allowOneDollarGiftCard === true))}
                      className={`w-full sm:w-auto px-4 py-2.5 font-mono text-[10px] uppercase tracking-widest rounded transition ${siteSettings.allowOneDollarGiftCard ? 'bg-white text-black font-semibold' : 'bg-white/5 text-white hover:bg-white/10'}`}
                    >
                      {siteSettings.allowOneDollarGiftCard ? 'ENABLED' : 'DISABLED'}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 3: PRODUCT CATALOG CRUD */}
          {activeTab === 'products' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
                  
                  {/* Search Bar */}
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-3 top-3.5 h-3.5 w-3.5 text-white/30" />
                    <input
                      id="prod-search-input"
                      type="text"
                      placeholder="Search products"
                      value={prodSearch}
                      onChange={(e) => setProdSearch(e.target.value)}
                      className="w-full bg-brand-gray border border-white/5 rounded pl-9 pr-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20 uppercase"
                    />
                  </div>

                  {/* Cat Selection Grid */}
                  <select
                    id="prod-cat-select"
                    value={prodCatFilter}
                    onChange={(e) => setProdCatFilter(e.target.value)}
                    className="w-full sm:w-48 bg-brand-gray border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/25 uppercase cursor-pointer"
                  >
                    <option value="">ALL COLLECTIONS</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>

                  {/* Sort Selection */}
                  <select
                    id="prod-sort-select"
                    value={prodSort}
                    onChange={(e) => setProdSort(e.target.value as 'name-asc' | 'name-desc' | 'price-asc' | 'price-desc' | 'stock-asc' | 'stock-desc' | 'drop')}
                    className="w-full sm:w-48 bg-brand-gray border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/25 uppercase cursor-pointer"
                  >
                    <option value="name-asc">Sort: A-Z</option>
                    <option value="name-desc">Sort: Z-A</option>
                    <option value="price-asc">Sort: Price Low</option>
                    <option value="price-desc">Sort: Price High</option>
                    <option value="stock-asc">Sort: Stock Low</option>
                    <option value="stock-desc">Sort: Stock High</option>
                    <option value="drop">Sort by Drop</option>
                  </select>

                </div>

                <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={exportProductsCsv}
                    className="w-full sm:w-auto bg-white/5 hover:bg-white/10 border border-white/10 text-white px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.18em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                  >
                    <Download className="h-4 w-4" />
                    EXPORT CSV
                  </button>
                  <button
                    id="add-product-btn"
                    onClick={() => {
                      setEditingProduct(null);
                      setProductFormOpen(true);
                    }}
                    className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    ADD PRODUCT GEAR
                  </button>
                </div>
              </div>

              {products.some(product => getTotalStock(product) > 0 && getTotalStock(product) <= 3) && (
                <div className="border border-amber-500/20 bg-amber-950/10 rounded p-4">
                  <span className="block font-mono text-[11px] uppercase tracking-widest text-amber-200 font-bold">Low-stock alerts</span>
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                    {products
                      .filter(product => getTotalStock(product) > 0 && getTotalStock(product) <= 3)
                      .map(product => (
                        <button
                          key={product.id}
                          type="button"
                          onClick={() => {
                            setEditingProduct(product);
                            setProductFormOpen(true);
                          }}
                          className="text-left border border-white/10 rounded bg-black/30 px-3 py-2 hover:bg-white/5 cursor-pointer"
                        >
                          <span className="block text-white text-[11px] uppercase tracking-widest font-bold truncate">{product.name}</span>
                          <span className="block text-amber-200/80 text-[10px] uppercase tracking-widest mt-1">{getTotalStock(product)} units left</span>
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <div className="space-y-3 md:hidden">
                {sortProducts(
                  products
                    .filter(p => !prodSearch || p.name.toLowerCase().includes(prodSearch.toLowerCase()) || p.sku.toLowerCase().includes(prodSearch.toLowerCase()))
                    .filter(p => !prodCatFilter || p.categoryId === prodCatFilter),
                  prodSort
                ).map(p => (
                  <article key={p.id} className="rounded border border-white/5 bg-brand-gray p-4 font-mono text-xs text-white/50">
                    <div className="flex gap-3">
                      <img src={p.images[0]} alt="" className="h-20 w-16 shrink-0 rounded bg-black/30 object-contain p-1" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="truncate text-[13px] font-semibold uppercase tracking-widest text-white">{p.name}</h3>
                            <span className="mt-1 block truncate text-[10px] uppercase tracking-widest text-white/30">SKU: {p.sku || 'N/A'}</span>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-semibold uppercase tracking-wider ${p.status === 'active' ? 'bg-white/10 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                            {p.status}
                          </span>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] uppercase tracking-widest">
                          <div className="rounded bg-black/25 p-2">
                            <span className="block text-white/30">Price</span>
                            <span className="mt-1 block text-white">{p.salePrice > 0 ? `$${p.salePrice}` : `$${p.price}`}</span>
                          </div>
                          <div className="rounded bg-black/25 p-2">
                            <span className="block text-white/30">Stock</span>
                            <span className="mt-1 block text-white">{getTotalStock(p)} units</span>
                          </div>
                          <div className="rounded bg-black/25 p-2">
                            <span className="block text-white/30">Collection</span>
                            <span className="mt-1 block truncate text-white">{p.categoryName}</span>
                          </div>
                          <div className="rounded bg-black/25 p-2">
                            <span className="block text-white/30">Drop</span>
                            <span className="mt-1 block truncate text-white">{p.dropName || 'General'}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProduct(p);
                          setProductFormOpen(true);
                        }}
                        className="flex items-center justify-center gap-2 rounded border border-white/10 bg-white/5 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-white/80"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateProductDoc(p)}
                        className="flex items-center justify-center gap-2 rounded border border-white/10 bg-white/5 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-white/80"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteProductDoc(p.id!)}
                        className="flex items-center justify-center gap-2 rounded border border-red-500/20 bg-red-950/20 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
                {products.length === 0 && (
                  <div className="rounded border border-white/5 bg-brand-gray p-6 text-center font-mono text-[11px] uppercase tracking-widest text-white/30">
                    No products registered.
                  </div>
                )}
              </div>

              {/* PRODUCTS CATALOG TABLE */}
              <div className="hidden bg-brand-gray border border-white/5 rounded overflow-hidden md:block">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1080px] lg:min-w-full table-fixed text-left border-collapse text-xs font-mono text-white/50" id="products-crud-table">
                    <thead>
                      <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[11px]">
                        <th className="py-4 px-6 font-semibold">SKU / Item Details</th>
                        <th className="py-4 px-6 font-semibold">Collection Group</th>
                        <th className="py-4 px-6 font-semibold text-center">Stock Badge</th>
                        <th className="py-4 px-6 font-semibold text-center">Drop</th>
                        <th className="py-4 px-6 font-semibold text-right">Price</th>
                        <th className="py-4 px-6 font-semibold text-center">In Stock</th>
                        <th className="py-4 px-6 font-semibold text-center">Status</th>
                        <th className="py-4 px-6 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {sortProducts(
                        products
                          .filter(p => !prodSearch || p.name.toLowerCase().includes(prodSearch.toLowerCase()) || p.sku.toLowerCase().includes(prodSearch.toLowerCase()))
                          .filter(p => !prodCatFilter || p.categoryId === prodCatFilter),
                        prodSort
                      )
                        .map(p => (
                          <tr key={p.id} className="hover:bg-white/5 transition-colors">
                            <td className="py-4 px-6">
                              <div className="flex items-center gap-3">
                                <img src={p.images[0]} alt="" className="h-12 w-10 object-contain p-1 bg-transparent rounded" />
                                <div>
                                  <span className="text-white font-medium block uppercase text-[12.5px]">{p.name}</span>
                                  <span className="text-white/30 text-[10px] tracking-widest block uppercase mt-0.5">SKU: {p.sku || 'N/A'}</span>
                                </div>
                              </div>
                            </td>
                            <td className="py-4 px-6 text-white/70 uppercase tracking-wider">{p.categoryName}</td>
                            <td className="py-4 px-6 text-center">
                              <span className="inline-block px-2 py-1 rounded text-[10px] uppercase tracking-wider font-semibold bg-white/10 border border-white/10 text-white/80">
                                {String(p.stockLabel || 'permanent').replace(/-/g, ' ')}
                              </span>
                            </td>
                            <td className="py-4 px-6 text-center">
                              <span className={`inline-block px-2 py-1 rounded text-[10px] uppercase tracking-wider font-semibold ${p.dropName ? 'bg-black/80 border border-white/20 text-white' : 'bg-transparent border border-white/10 text-white/30'}`}>
                                {p.dropName || 'General Catalog'}
                              </span>
                            </td>
                            <td className="py-4 px-6 text-right font-medium text-white">
                              {p.salePrice > 0 ? (
                                <div className="space-y-0.5">
                                  <span>${p.salePrice}</span>
                                  <span className="text-[11px] text-white/20 line-through block">${p.price}</span>
                                </div>
                              ) : (
                                <span>${p.price}</span>
                              )}
                            </td>
                            <td className="py-4 px-6 text-center text-white">
                              {getTotalStock(p)} units
                            </td>
                            <td className="py-4 px-6 text-center">
                              <span className={`px-2 py-1 rounded-full text-[10px] uppercase tracking-wider font-semibold ${p.status === 'active' ? 'bg-white/10 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                                {p.status}
                              </span>
                            </td>
                            <td className="py-4 px-6 text-right">
                              <div className="flex items-center justify-end gap-3 font-medium">
                                <button
                                  id={`edit-item-${p.sku}`}
                                  onClick={() => {
                                    setEditingProduct(p);
                                    setProductFormOpen(true);
                                  }}
                                  aria-label={`Edit ${p.name}`}
                                  title="Edit product"
                                  className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                                >
                                  <Edit2 className="h-4 w-4" />
                                </button>
                                <button
                                  id={`duplicate-item-${p.sku}`}
                                  onClick={() => duplicateProductDoc(p)}
                                  aria-label={`Duplicate ${p.name}`}
                                  title="Duplicate product"
                                  className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                                >
                                  <Copy className="h-4 w-4" />
                                </button>
                                <button
                                  id={`delete-item-${p.sku}`}
                                  onClick={() => deleteProductDoc(p.id!)}
                                  aria-label={`Delete ${p.name}`}
                                  title="Delete product"
                                  className="p-1 text-red-500/50 hover:text-red-400 transition cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 4: CATEGORY CRUD */}
          {activeTab === 'categories' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex justify-between items-center sm:flex-row flex-col gap-4">
                <span className="font-mono text-[11px] uppercase tracking-widest text-white/30">Total active categories: {categories.length}</span>
                <button
                  id="add-category-btn"
                  onClick={() => {
                    setEditingCategory(null);
                    setCategoryFormOpen(true);
                  }}
                  className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  CREATE COLLECTION
                </button>
              </div>

              <div className="space-y-3 md:hidden">
                {categories.map(c => (
                  <article key={c.id} className="rounded border border-white/5 bg-brand-gray p-4 font-mono text-xs text-white/50">
                    <div className="flex items-center gap-3">
                      <img src={c.image} alt="" className="h-14 w-16 shrink-0 rounded bg-black/30 object-contain p-1" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="truncate text-[13px] font-semibold uppercase tracking-widest text-white">{c.name}</h3>
                            <span className="mt-1 block truncate text-[10px] uppercase tracking-widest text-white/35">{c.slug}</span>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-semibold uppercase tracking-wider ${c.status === 'active' ? 'bg-white/10 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                            {c.status}
                          </span>
                        </div>
                        <span className="mt-3 inline-block rounded bg-black/25 px-2 py-1 text-[10px] uppercase tracking-widest text-white/60">
                          Sort {c.sortOrder}
                        </span>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCategory(c);
                          setCategoryFormOpen(true);
                        }}
                        className="flex items-center justify-center gap-2 rounded border border-white/10 bg-white/5 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-white/80"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCategoryDoc(c.id!)}
                        className="flex items-center justify-center gap-2 rounded border border-red-500/20 bg-red-950/20 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
                {categories.length === 0 && (
                  <div className="rounded border border-white/5 bg-brand-gray p-6 text-center font-mono text-[11px] uppercase tracking-widest text-white/30">
                    No categories registered.
                  </div>
                )}
              </div>

              {/* TABLE LIST */}
              <div className="hidden bg-brand-gray border border-white/5 rounded overflow-x-auto md:block">
                <table className="w-full min-w-[760px] lg:min-w-full table-fixed text-left font-mono text-xs text-white/50" id="category-crud-table">
                  <thead>
                    <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[11px]">
                      <th className="py-4 px-6 font-semibold">Crest Image / Category Title</th>
                      <th className="py-4 px-6 font-semibold">Slug Identifier</th>
                      <th className="py-4 px-6 font-semibold text-center">Priority Sort</th>
                      <th className="py-4 px-6 font-semibold text-center">Status</th>
                      <th className="py-4 px-6 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {categories.map(c => (
                      <tr key={c.id} className="hover:bg-white/5 transition-colors">
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-3">
                            <img src={c.image} alt="" className="h-10 w-12 object-contain p-1 bg-transparent rounded" />
                            <span className="text-white text-[12px] font-medium uppercase">{c.name}</span>
                          </div>
                        </td>
                        <td className="py-4 px-6 uppercase tracking-wider text-white/70">{c.slug}</td>
                        <td className="py-4 px-6 text-center text-white font-medium">{c.sortOrder} Order</td>
                        <td className="py-4 px-6 text-center">
                          <span className={`px-2 py-1 rounded-full text-[10px] uppercase tracking-wider font-semibold ${c.status === 'active' ? 'bg-white/10 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                            {c.status}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-3 font-medium">
                            <button
                              id={`edit-cat-${c.slug}`}
                              onClick={() => {
                                setEditingCategory(c);
                                setCategoryFormOpen(true);
                              }}
                              aria-label={`Edit ${c.name}`}
                              title="Edit category"
                              className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            <button
                              id={`delete-cat-${c.slug}`}
                              onClick={() => deleteCategoryDoc(c.id!)}
                              aria-label={`Delete ${c.name}`}
                              title="Delete category"
                              className="p-1 text-red-500/50 hover:text-red-400 transition cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {/* TAB 4.5: DROPS (COLLECTIONS) CRUD */}
          {activeTab === 'drops' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <span className="font-mono text-xs uppercase tracking-widest text-white/60">Manage Product Drops</span>
                </div>
                <button
                  id="add-drop-btn"
                  onClick={() => {
                    setEditingDrop(null);
                    setDropFormOpen(true);
                  }}
                  className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  ADD NEW DROP
                </button>
              </div>

              <div className="space-y-3 md:hidden">
                {drops.map(d => (
                  <article key={d.id} className="rounded border border-white/5 bg-brand-gray p-4 font-mono text-xs text-white/50">
                    <div className="flex items-center gap-3">
                      <img src={d.image} alt="" className="h-16 w-14 shrink-0 rounded bg-black/30 object-contain p-1" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="truncate text-[13px] font-semibold uppercase tracking-widest text-white">{d.name}</h3>
                            <span className="mt-1 block truncate text-[10px] uppercase tracking-widest text-white/35">{d.slug}</span>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-semibold uppercase tracking-wider ${d.status === 'active' ? 'bg-white/10 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                            {d.status}
                          </span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2 text-[10px] uppercase tracking-widest">
                          <span className="rounded bg-black/25 px-2 py-1 text-white/60">{d.launchDate || 'No launch date'}</span>
                          <span className="rounded bg-black/25 px-2 py-1 text-white/60">{(d.productIds || []).length} items</span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDrop(d);
                          setDropFormOpen(true);
                        }}
                        className="flex items-center justify-center gap-2 rounded border border-white/10 bg-white/5 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-white/80"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteDropDoc(d.id!)}
                        className="flex items-center justify-center gap-2 rounded border border-red-500/20 bg-red-950/20 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
                {drops.length === 0 && (
                  <div className="rounded border border-white/5 bg-brand-gray p-6 text-center font-mono text-[11px] uppercase tracking-widest text-white/30">
                    No drop collections registered.
                  </div>
                )}
              </div>

              <div className="hidden bg-brand-gray border border-white/5 rounded overflow-hidden md:block">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] lg:min-w-full table-fixed text-left border-collapse text-xs font-mono text-white/50" id="drops-crud-table">
                    <thead>
                      <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[11px]">
                        <th className="py-4 px-6 font-semibold">Drop Name</th>
                        <th className="py-4 px-6 font-semibold">Slug</th>
                        <th className="py-4 px-6 font-semibold">Launch Date</th>
                        <th className="py-4 px-6 font-semibold text-center">Products</th>
                        <th className="py-4 px-6 font-semibold text-center">Status</th>
                        <th className="py-4 px-6 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {drops.map(d => (
                        <tr key={d.id} className="hover:bg-white/5 transition-colors">
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-3">
                              <img src={d.image} alt="" className="h-12 w-10 object-contain p-1 bg-transparent rounded shrink-0" />
                              <span className="text-white font-medium block uppercase text-[12.5px]">{d.name}</span>
                            </div>
                          </td>
                          <td className="py-4 px-6 text-white/70">{d.slug}</td>
                          <td className="py-4 px-6 text-white/70">{d.launchDate || 'N/A'}</td>
                          <td className="py-4 px-6 text-center text-white">{(d.productIds || []).length} items</td>
                          <td className="py-4 px-6 text-center">
                            <span className={`px-2 py-1 rounded-full text-[10px] uppercase tracking-wider font-semibold ${d.status === 'active' ? 'bg-white/10 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                              {d.status}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right">
                            <div className="flex items-center justify-end gap-3 font-medium">
                              <button
                                onClick={() => {
                                  setEditingDrop(d);
                                  setDropFormOpen(true);
                                }}
                                aria-label={`Edit ${d.name}`}
                                title="Edit drop"
                                className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => deleteDropDoc(d.id!)}
                                aria-label={`Delete ${d.name}`}
                                title="Delete drop"
                                className="p-1 text-red-500/50 hover:text-red-400 transition cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {drops.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-white/30 uppercase tracking-widest text-[11px]">No drop collections registered.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 5: DISCOUNTS CRUD */}
          {activeTab === 'discounts' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex justify-between items-center sm:flex-row flex-col gap-4">
                <span className="font-mono text-[11px] uppercase tracking-widest text-white/30">Active promotional coupons: {discounts.length}</span>
                <button
                  id="add-discount-btn"
                  onClick={() => {
                    setEditingDiscount(null);
                    setDiscountFormOpen(true);
                  }}
                  className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  CREATE DISCOUNT CODE
                </button>
              </div>

              {/* COU PON CODES TABLE */}
              <div className="bg-brand-gray border border-white/5 rounded overflow-x-auto">
                <table className="w-full min-w-[760px] lg:min-w-full table-fixed text-left font-mono text-xs text-white/50" id="discount-crud-table">
                  <thead>
                    <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[11px]">
                      <th className="py-4 px-6 font-semibold">Promo Code</th>
                      <th className="py-4 px-6 font-semibold">Value Formula</th>
                      <th className="py-4 px-6 font-semibold text-center">Usage Limits / Count</th>
                      <th className="py-4 px-6 font-semibold text-center">Status</th>
                      <th className="py-4 px-6 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {discounts.map(d => (
                      <tr key={d.id} className="hover:bg-white/5 transition-colors">
                        <td className="py-4 px-6">
                          <span className="block font-display text-white text-[13px] font-semibold tracking-widest">{d.code}</span>
                        </td>
                        <td className="py-4 px-6 uppercase tracking-wider text-white">
                          {d.type === 'percentage' ? `${d.value}% Off Basket` : `$${d.value} Flat Off Basket`}
                        </td>
                        <td className="py-4 px-6 text-center text-white/70">
                          {d.usageCount} / {d.usageLimit} claims
                        </td>
                        <td className="py-4 px-6 text-center">
                          <span className={`px-2 py-1 rounded-full text-[10px] uppercase tracking-wider font-semibold ${d.active ? 'bg-white/10 text-white' : 'bg-red-950/20 text-red-400 border border-red-500/10'}`}>
                            {d.active ? 'active' : 'disabled'}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-3 font-medium">
                            <button
                              id={`edit-disc-${d.code}`}
                              onClick={() => {
                                setEditingDiscount(d);
                                setDiscountFormOpen(true);
                              }}
                              className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            <button
                              id={`delete-disc-${d.code}`}
                              onClick={() => deleteDiscountDoc(d.id!)}
                              className="p-1 text-red-500/50 hover:text-red-400 transition cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-brand-gray border border-white/5 rounded p-4 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div>
                    <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Gift Cards / Store Credit</h3>
                    <p className="font-mono text-[10px] text-white/30 uppercase tracking-widest mt-1">
                      Active cards with card number, balance, expiry, and customer email. PINs are only shown when a card is created.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button onClick={fetchAdminGiftCards} className="px-4 py-2 rounded bg-white/5 border border-white/10 text-white text-[10px] uppercase tracking-widest font-bold cursor-pointer">Refresh</button>
                    <button onClick={() => setGiftCreditOpen(prev => !prev)} className="px-4 py-2 rounded bg-white text-black text-[10px] uppercase tracking-widest font-bold cursor-pointer">
                      {giftCreditOpen ? 'Close Creator' : 'Create Gift Card'}
                    </button>
                  </div>
                </div>

                {giftCreditOpen && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded border border-white/10 bg-black/25 p-4">
                    <input value={giftCreditForm.amount} onChange={(e) => setGiftCreditForm(prev => ({ ...prev, amount: e.target.value }))} placeholder="Amount CAD" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                    <input value={giftCreditForm.customerEmail} onChange={(e) => setGiftCreditForm(prev => ({ ...prev, customerEmail: e.target.value }))} placeholder="Customer email to send card" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                    <input value={giftCreditForm.note} onChange={(e) => setGiftCreditForm(prev => ({ ...prev, note: e.target.value }))} placeholder="Note optional" className="md:col-span-2 bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                    <button onClick={createGiftCredit} className="md:col-span-2 bg-white text-black rounded px-4 py-2 text-[10px] uppercase tracking-widest font-bold cursor-pointer">Create And Email Gift Card</button>
                    {lastGiftCard && (
                      <div className="md:col-span-2 rounded border border-amber-400/20 bg-amber-950/10 p-4 text-[11px] uppercase tracking-widest text-amber-100/80 space-y-2">
                        <p className="text-amber-200 font-bold">Save this PIN now. For security, it will not appear in the active card list again.</p>
                        <p>Card: <span className="select-all text-white">{lastGiftCard.cardNumber.replace(/(\d{4})(?=\d)/g, '$1 ')}</span></p>
                        <p>PIN: <span className="select-all text-white">{lastGiftCard.pin}</span></p>
                        <p>EXP: <span className="text-white">{lastGiftCard.expiresAt}</span></p>
                      </div>
                    )}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[980px] table-fixed text-left font-mono text-xs text-white/50">
                    <thead>
                      <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[11px]">
                        <th className="py-4 px-4 font-semibold">Card Number</th>
                        <th className="py-4 px-4 font-semibold">Customer</th>
                        <th className="py-4 px-4 font-semibold text-right">Initial</th>
                        <th className="py-4 px-4 font-semibold text-right">Balance</th>
                        <th className="py-4 px-4 font-semibold text-center">Expires</th>
                        <th className="py-4 px-4 font-semibold text-center">Status</th>
                        <th className="py-4 px-4 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {adminGiftCards.map(card => (
                        <tr key={card.id || card.cardNumber} className="hover:bg-white/5">
                          <td className="py-4 px-4 text-white font-semibold select-all">{String(card.cardNumber || card.code).replace(/(\d{4})(?=\d)/g, '$1 ')}</td>
                          <td className="py-4 px-4 text-white/70 truncate">{card.customerEmail || 'No email attached'}</td>
                          <td className="py-4 px-4 text-right text-white">${Number(card.initialValue || 0).toFixed(2)}</td>
                          <td className="py-4 px-4 text-right text-white">${Number(card.balance || 0).toFixed(2)}</td>
                          <td className="py-4 px-4 text-center text-white/70">{card.expiresAt || 'N/A'}</td>
                          <td className="py-4 px-4 text-center">
                            <span className="px-2 py-1 rounded-full text-[10px] uppercase tracking-wider font-semibold bg-green-950/30 text-green-300 border border-green-500/15">{card.status}</span>
                          </td>
                          <td className="py-4 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingGiftCard({ cardNumber: card.cardNumber, balance: Number(card.balance || 0).toFixed(2), note: card.note || '', customerEmail: card.customerEmail || '' })}
                                className="px-2 py-1 rounded bg-white/5 text-white/70 hover:bg-white/10 hover:text-white text-[10px] uppercase tracking-widest"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`Delete gift card ${String(card.cardNumber).replace(/(\d{4})(?=\d)/g, '$1 ')}?`)) {
                                    deleteGiftCard(card.cardNumber);
                                  }
                                }}
                                className="px-2 py-1 rounded bg-red-950/30 text-red-300 hover:bg-red-900/30 text-[10px] uppercase tracking-widest"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {adminGiftCards.length === 0 && (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-white/30 uppercase tracking-widest text-[11px]">No active gift cards or store credits found.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {editingGiftCard && (
                  <div className="rounded border border-white/10 bg-black/25 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h4 className="text-[11px] uppercase tracking-[0.2em] text-white/70 font-semibold">Adjust Gift Card</h4>
                        <p className="text-[10px] text-white/30">Update balance, email customer, or disable a gift card.</p>
                      </div>
                      <button type="button" onClick={() => setEditingGiftCard(null)} className="text-[10px] uppercase tracking-widest text-white/50 hover:text-white">Cancel</button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="bg-white/5 rounded px-3 py-2 text-[11px] text-white">Card: {String(editingGiftCard.cardNumber).replace(/(\d{4})(?=\d)/g, '$1 ')}</div>
                      <input value={editingGiftCard.customerEmail} onChange={(e) => setEditingGiftCard(prev => prev ? { ...prev, customerEmail: e.target.value } : prev)} placeholder="Customer email" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                      <input value={editingGiftCard.balance} onChange={(e) => setEditingGiftCard(prev => prev ? { ...prev, balance: e.target.value } : prev)} placeholder="New balance" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                    </div>
                    <textarea value={editingGiftCard.note} onChange={(e) => setEditingGiftCard(prev => prev ? { ...prev, note: e.target.value } : prev)} placeholder="Adjustment note or email message" className="min-h-24 w-full bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => updateGiftCard()} className="bg-white text-black rounded px-4 py-2 text-[10px] uppercase tracking-widest font-bold">Save Changes</button>
                      <button type="button" onClick={() => setEditingGiftCard(null)} className="bg-white/5 text-white rounded px-4 py-2 text-[10px] uppercase tracking-widest">Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* TAB 6: ORDER TRACKING LOGS */}
          {activeTab === 'orders' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex flex-col xl:flex-row xl:items-end gap-3 w-full">
                {/* Search orders */}
                <div className="relative w-full xl:w-80">
                  <label className="block font-mono text-[9px] uppercase tracking-widest text-white/30 mb-1.5">Search Orders</label>
                  <Search className="absolute left-3 top-[35px] h-3.5 w-3.5 text-white/30" />
                  <input
                    id="order-search-input"
                    type="text"
                    placeholder="Search orders"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    className="w-full bg-brand-gray border border-white/5 rounded pl-9 pr-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20 uppercase"
                  />
                </div>

                <div className="w-full xl:w-56">
                  <label className="block font-mono text-[9px] uppercase tracking-widest text-white/30 mb-1.5">Fulfillment</label>
                  <select
                    id="order-status-filter"
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className="w-full bg-brand-gray border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                  >
                    <option value="">ALL FULFILLMENT STATUS</option>
                    <option value="draft">Draft</option>
                    <option value="unfulfilled">Unfulfilled</option>
                    <option value="on_hold">On Hold</option>
                    <option value="processing">Processing</option>
                    <option value="shipped">Shipped</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[180px_180px_auto] gap-3 w-full xl:flex-1">
                  <div>
                    <label className="block font-mono text-[9px] uppercase tracking-widest text-white/30 mb-1.5">Export Start</label>
                    <input
                      type="date"
                      value={orderExportStartDate}
                      onChange={(e) => setOrderExportStartDate(e.target.value)}
                      className="w-full bg-brand-gray border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[9px] uppercase tracking-widest text-white/30 mb-1.5">Export End</label>
                    <input
                      type="date"
                      value={orderExportEndDate}
                      onChange={(e) => setOrderExportEndDate(e.target.value)}
                      className="w-full bg-brand-gray border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={exportOrdersCsv}
                    className="w-full bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.18em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition self-end"
                  >
                    <Download className="h-4 w-4" />
                    Export CSV
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="bg-brand-gray border border-white/5 rounded p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Draft Orders & Invoices</h3>
                      <p className="font-mono text-[10px] text-white/30 uppercase tracking-widest mt-1">Create a manual order, then send a secure Stripe invoice link.</p>
                    </div>
                    <button onClick={() => setDraftOrderOpen(prev => !prev)} className="px-4 py-2 rounded bg-white text-black text-[10px] uppercase tracking-widest font-bold cursor-pointer">
                      {draftOrderOpen ? 'Close' : 'New Draft'}
                    </button>
                  </div>
                  {draftOrderOpen && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <input value={draftOrderForm.customerName} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, customerName: e.target.value }))} placeholder="Customer name" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                      <input value={draftOrderForm.customerEmail} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, customerEmail: e.target.value }))} placeholder="Customer email" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                      <textarea value={draftOrderForm.itemsText} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, itemsText: e.target.value }))} placeholder="Item | Qty | Price | Size | Color" className="md:col-span-2 min-h-24 bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                      <div className="md:col-span-2 space-y-1">
                        <input ref={draftStreetInputRef} value={draftOrderForm.shippingAddressLine1} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, shippingAddressLine1: e.target.value }))} placeholder="Shipping street address" className="w-full bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                        {draftAddressAutocompleteStatus && (
                          <p className="text-[10px] uppercase tracking-wider text-white/30">{draftAddressAutocompleteStatus}</p>
                        )}
                      </div>
                      <input value={draftOrderForm.shippingAddressLine2} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, shippingAddressLine2: e.target.value }))} placeholder="Apt / room / house no. (optional)" className="md:col-span-2 bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                      <input value={draftOrderForm.shippingCity} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, shippingCity: e.target.value }))} placeholder="Shipping city" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                      <input value={draftOrderForm.shippingState} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, shippingState: e.target.value }))} placeholder="Shipping province / state" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                      <input value={draftOrderForm.shippingPostal} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, shippingPostal: e.target.value }))} placeholder="Shipping postal / ZIP" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                      <input value={draftOrderForm.shippingCountry} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, shippingCountry: e.target.value }))} placeholder="Shipping country" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                      <div className="space-y-1">
                        <input value={draftOrderForm.shippingTotal} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, shippingTotal: e.target.value }))} placeholder="Shipping" className="w-full bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                        <p className="font-mono text-[9px] uppercase tracking-wider text-white/30">Canada/US: $15 + $5 duplicates. Other countries: $20 + $7.50 duplicates.</p>
                      </div>
                      <input value={draftOrderForm.discountTotal} onChange={(e) => setDraftOrderForm(prev => ({ ...prev, discountTotal: e.target.value }))} placeholder="Discount" className="bg-black/50 border border-white/10 rounded px-3 py-2 text-xs text-white" />
                      <div className="p-3 rounded border border-white/10 bg-white/5 text-white text-xs">
                        <div className="font-semibold uppercase tracking-[0.2em] mb-2">Tax {draftTaxInfo ? `(${draftTaxInfo.label})` : ''}</div>
                        <div className="text-[12px] font-medium">{draftTaxInfo ? `$${draftTaxTotal.toFixed(2)} CAD` : 'Calculating after address'}</div>
                      </div>
                      <button onClick={createDraftOrder} className="bg-white text-black rounded px-4 py-2 text-[10px] uppercase tracking-widest font-bold cursor-pointer">Create Draft</button>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-brand-gray border border-white/5 rounded p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
                  <div>
                    <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Refund / Return Dashboard</h3>
                    <p className="font-mono text-[10px] text-white/30 uppercase tracking-widest mt-1">
                      Customer return and exchange requests from account pages.
                    </p>
                  </div>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-white/35">{returnRequests.length} requests</span>
                </div>
                {returnRequests.length === 0 ? (
                  <div className="border border-dashed border-white/10 rounded p-5 text-center text-[11px] uppercase tracking-widest text-white/30">
                    No return requests yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                    {returnRequests.slice(0, 8).map(request => (
                      <div key={request.id} className="border border-white/10 bg-black/30 rounded p-4 space-y-3">
                        <div className="flex justify-between gap-3">
                          <div className="min-w-0">
                            <span className="block text-white text-[12px] uppercase tracking-widest font-bold truncate">{request.orderNumber}</span>
                            <span className="block text-white/35 text-[10px] uppercase tracking-widest mt-1 truncate">{request.customerEmail}</span>
                            {request.productName && (
                              <span className="block text-[#d6cbbc]/80 text-[10px] uppercase tracking-widest mt-1 truncate">
                                {request.productName} {request.size ? `/ ${request.size}` : ''} {request.color ? `/ ${request.color}` : ''}
                              </span>
                            )}
                          </div>
                          <span className="shrink-0 text-[9px] uppercase tracking-widest px-2 py-1 rounded bg-white/10 text-white/70 h-fit">{request.status}</span>
                        </div>
                        <p className="text-[11px] text-white/55 uppercase tracking-wider leading-relaxed line-clamp-3">{request.reason}</p>
                        <div className="flex flex-wrap gap-2">
                          <button onClick={() => updateReturnRequestStatus(request.id!, 'approved')} className="px-3 py-2 rounded bg-white text-black text-[9px] uppercase tracking-widest font-bold cursor-pointer">Approve</button>
                          <button onClick={() => updateReturnRequestStatus(request.id!, 'denied')} className="px-3 py-2 rounded bg-red-950/30 text-red-300 border border-red-500/20 text-[9px] uppercase tracking-widest font-bold cursor-pointer">Deny</button>
                          <button onClick={() => closeReturnRequest(request.id!)} className="px-3 py-2 rounded bg-white/5 text-white border border-white/10 text-[9px] uppercase tracking-widest font-bold cursor-pointer">Close</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ORDERS TABLE */}
              <div className="space-y-3 md:hidden">
                {orders
                  .filter(o => !orderSearch || o.orderNumber.toLowerCase().includes(orderSearch.toLowerCase()) || o.customerName.toLowerCase().includes(orderSearch.toLowerCase()))
                  .filter(o => !orderStatusFilter || o.fulfillmentStatus === orderStatusFilter)
                  .map(o => (
                    <article key={o.id} className="rounded border border-white/5 bg-brand-gray p-4 font-mono text-xs text-white/50">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-[13px] font-bold uppercase tracking-widest text-white">{o.orderNumber}</h3>
                          <span className="mt-1 block truncate text-[10px] uppercase tracking-widest text-white/35">{o.customerName}</span>
                          <span className="mt-0.5 block truncate text-[10px] uppercase tracking-widest text-white/25">{o.customerEmail}</span>
                        </div>
                        <span className="shrink-0 text-right text-[12px] font-semibold uppercase tracking-widest text-white">${o.total} CAD</span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <span className={`rounded-full px-2 py-1 text-[9px] font-semibold uppercase tracking-wider ${
                          o.paymentStatus === 'paid'
                            ? 'bg-green-950/30 text-green-400'
                            : o.paymentStatus === 'refunded' || o.paymentStatus === 'partially_refunded'
                              ? 'bg-amber-950/40 text-amber-300 border border-amber-500/20'
                              : 'bg-zinc-800 text-zinc-400'
                        }`}>
                          {o.paymentStatus}
                        </span>
                        <span className={`rounded-full px-2 py-1 text-[9px] font-semibold uppercase tracking-wider ${o.fulfillmentStatus === 'delivered' ? 'bg-white/10 text-white' : 'bg-brand-black text-white/50 border border-white/10'}`}>
                          {o.fulfillmentStatus}
                        </span>
                        {o.items?.some((item) => item.preorder || item.fulfillmentType === 'preorder') && (
                          <span className="rounded-full border border-amber-300/25 bg-amber-950/20 px-2 py-1 text-[9px] uppercase tracking-widest text-amber-200">Preorder</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setViewingOrder(o);
                          setTrackingNumberForm({ number: o.trackingNumber || '', carrier: o.carrier || '' });
                          setItemTrackingForms(getOrderItemTrackingDrafts(o));
                        }}
                        className="mt-4 w-full rounded border border-white/10 bg-white/5 px-3 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-white/80"
                      >
                        Details
                      </button>
                    </article>
                  ))}
                {orders.length === 0 && (
                  <div className="rounded border border-white/5 bg-brand-gray p-6 text-center font-mono text-[11px] uppercase tracking-widest text-white/30">
                    No orders found.
                  </div>
                )}
              </div>

              <div className="hidden bg-brand-gray border border-white/5 rounded overflow-x-auto md:block" id="orders-list-table">
                <table className="w-full min-w-[900px] lg:min-w-full table-fixed text-left font-mono text-xs text-white/50 border-collapse">
                  <colgroup>
                    <col className="w-[16%]" />
                    <col className="w-[26%]" />
                    <col className="w-[13%]" />
                    <col className="w-[15%]" />
                    <col className="w-[18%]" />
                    <col className="w-[12%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[11px]">
                      <th className="py-4 px-6 font-semibold">Order Number</th>
                      <th className="py-4 px-6 font-semibold">Customer</th>
                      <th className="py-4 px-6 font-semibold">Total Price</th>
                      <th className="py-4 px-6 font-semibold text-center">Payment Status</th>
                      <th className="py-4 px-6 font-semibold text-center">Fulfillment Status</th>
                      <th className="py-4 px-6 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {orders
                      .filter(o => !orderSearch || o.orderNumber.toLowerCase().includes(orderSearch.toLowerCase()) || o.customerName.toLowerCase().includes(orderSearch.toLowerCase()))
                      .filter(o => !orderStatusFilter || o.fulfillmentStatus === orderStatusFilter)
                      .map(o => (
                        <tr key={o.id} className="hover:bg-white/5 transition-colors">
                          <td className="py-4 px-6">
                            <span className="text-white font-bold block">{o.orderNumber}</span>
                            {o.items?.some((item) => item.preorder || item.fulfillmentType === 'preorder') && (
                              <span className="inline-block mt-1 rounded border border-amber-300/25 bg-amber-950/20 px-1.5 py-0.5 text-[8px] uppercase tracking-widest text-amber-200">Preorder</span>
                            )}
                          </td>
                          <td className="py-4 px-6">
                            <span className="text-white font-medium block uppercase text-[12px] truncate">{o.customerName}</span>
                            <span className="text-white/30 text-[10px] block uppercase mt-0.5 truncate">{o.customerEmail}</span>
                          </td>
                          <td className="py-4 px-6 font-medium text-white text-right">${o.total} CAD</td>
                          <td className="py-4 px-6 text-center">
                            <span className={`px-2 py-1 rounded-full text-[10px] uppercase tracking-wider font-semibold ${
                              o.paymentStatus === 'paid'
                                ? 'bg-green-950/30 text-green-400'
                                : o.paymentStatus === 'refunded' || o.paymentStatus === 'partially_refunded'
                                  ? 'bg-amber-950/40 text-amber-300 border border-amber-500/20'
                                  : 'bg-zinc-800 text-zinc-400'
                            }`}>
                              {o.paymentStatus}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-center">
                            <span className={`px-2 py-1 rounded-full text-[10px] uppercase tracking-widest font-semibold ${o.fulfillmentStatus === 'delivered' ? 'bg-white/10 text-white' : 'bg-brand-black text-white/50 border border-white/10'}`}>
                              {o.fulfillmentStatus}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right font-medium">
                            <button
                              id={`view-order-btn-${o.orderNumber}`}
                              onClick={() => {
                                setViewingOrder(o);
                                setTrackingNumberForm({ number: o.trackingNumber || '', carrier: o.carrier || '' });
                                setItemTrackingForms(getOrderItemTrackingDrafts(o));
                              }}
                              className="bg-white/5 border border-white/10 hover:bg-white/15 px-3 py-1.5 rounded text-[11px] uppercase tracking-[0.15em] text-white/80 transition cursor-pointer"
                            >
                              Details
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {/* TAB 7: REVENUE ANALYTICS CHARTS */}
          {activeTab === 'revenue' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
              <div className="bg-brand-gray border border-white/5 rounded p-4">
                <div className="flex flex-col lg:flex-row lg:items-end gap-3">
                  <div className="flex-1">
                    <p className="font-mono text-xs uppercase tracking-widest text-white/80">Revenue Time Frame</p>
                    <p className="font-mono text-[10px] text-white/30 uppercase tracking-widest mt-1">
                      Filter graph and summary cards by order date. Refunded and failed orders stay in records but are excluded from revenue.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[180px_180px_auto] gap-3 w-full lg:w-auto">
                    <div>
                      <label className="block font-mono text-[9px] uppercase tracking-widest text-white/30 mb-1.5">Start Date</label>
                      <input
                        type="date"
                        value={revenueStartDate}
                        onChange={(e) => setRevenueStartDate(e.target.value)}
                        className="w-full bg-black/40 border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[9px] uppercase tracking-widest text-white/30 mb-1.5">End Date</label>
                      <input
                        type="date"
                        value={revenueEndDate}
                        onChange={(e) => setRevenueEndDate(e.target.value)}
                        className="w-full bg-black/40 border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextRange = getDefaultDateRange();
                        setRevenueStartDate(nextRange.startDate);
                        setRevenueEndDate(nextRange.endDate);
                      }}
                      className="w-full bg-black/40 hover:bg-white/10 border border-white/5 hover:border-white/20 text-white/60 hover:text-white px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.18em] font-semibold cursor-pointer transition self-end"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </div>

              {/* Analytics headers */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                
                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-white/40">Net Sales Volume</span>
                    <DollarSign className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">${analytics.totalRev.toLocaleString()}</p>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-white/20 block mt-2">
                    {analytics.ordersInRange} paid orders
                    {analytics.refundedOrdersInRange > 0 ? ` / ${analytics.refundedOrdersInRange} refunded ($${analytics.refundedTotal.toFixed(2)})` : ''}
                  </span>
                </div>

                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-white/40">Average Transaction Ticket</span>
                    <ArrowUpRight className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">${analytics.avgOrderVal.toFixed(2)}</p>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-white/20 block mt-2">Calculated from paid orders only</span>
                </div>

                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-white/40">Sales Active This Week</span>
                    <Calendar className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">${analytics.revToday.toLocaleString()}</p>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-white/25 block mt-2">{analytics.ordersToday} orders today</span>
                </div>

              </div>

              {/* GRAPH PLOT */}
              <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-4">
                <div>
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">NET REVENUE GRAPH (CAD $)</h3>
                  <p className="font-mono text-[10px] text-white/30 uppercase tracking-widest">Paid order totals only. Refunded orders are excluded.</p>
                </div>

                <div className="h-80 w-full pt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={analytics.chartToRender} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#ffffff" stopOpacity={0.15}/>
                          <stop offset="95%" stopColor="#ffffff" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="date" stroke="#ffffff" strokeOpacity={0.15} fontSize={10} fontFamily="monospace" />
                      <YAxis stroke="#ffffff" strokeOpacity={0.15} fontSize={10} fontFamily="monospace" />
                      <Tooltip contentStyle={{ backgroundColor: '#151515', borderColor: '#333', borderRadius: '4px', fontFamily: 'monospace', fontSize: '11px' }} />
                      <Area type="monotone" dataKey="revenue" stroke="#ffffff" strokeWidth={1} fillOpacity={1} fill="url(#colorRevenue)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-4">
                <header>
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">ORDER FREQUENCY</h3>
                  <p className="font-mono text-[10px] text-white/30 uppercase tracking-widest">Paid checkout count by date. Refunded orders are excluded.</p>
                </header>

                <div className="h-64 w-full pt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.chartToRender}>
                      <XAxis dataKey="date" stroke="#ffffff" strokeOpacity={0.15} fontSize={10} fontFamily="monospace" />
                      <YAxis stroke="#ffffff" strokeOpacity={0.15} fontSize={10} fontFamily="monospace" />
                      <Tooltip contentStyle={{ backgroundColor: '#151515', borderColor: '#333', borderRadius: '4px', fontFamily: 'monospace', fontSize: '11px' }} />
                      <Bar dataKey="orders" fill="#ffffff" radius={[2, 2, 0, 0]} barSize={25} fillOpacity={0.2} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-4">
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Sales By Category</h3>
                  <div className="space-y-3">
                    {analytics.salesByCategory.length > 0 ? analytics.salesByCategory.map(item => (
                      <div key={item.name} className="flex items-center justify-between gap-4 border-b border-white/5 pb-2">
                        <span className="text-xs uppercase tracking-widest text-white/70 truncate">{item.name}</span>
                        <span className="font-mono text-[11px] uppercase tracking-widest text-white/45">{item.sold} sold / ${item.revenue.toFixed(2)}</span>
                      </div>
                    )) : (
                      <p className="font-mono text-[11px] uppercase tracking-widest text-white/30">No category sales in this time frame.</p>
                    )}
                  </div>
                </div>
                <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-4">
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Sales By Drop</h3>
                  <div className="space-y-3">
                    {analytics.salesByDrop.length > 0 ? analytics.salesByDrop.map(item => (
                      <div key={item.name} className="flex items-center justify-between gap-4 border-b border-white/5 pb-2">
                        <span className="text-xs uppercase tracking-widest text-white/70 truncate">{item.name}</span>
                        <span className="font-mono text-[11px] uppercase tracking-widest text-white/45">{item.sold} sold / ${item.revenue.toFixed(2)}</span>
                      </div>
                    )) : (
                      <p className="font-mono text-[11px] uppercase tracking-widest text-white/30">No drop sales in this time frame.</p>
                    )}
                  </div>
                </div>
              </div>

            </motion.div>
          )}

          {/* TAB 8: POSTHOG ANALYTICS */}
          {activeTab === 'traffic' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
              <div className="bg-brand-gray border border-white/5 rounded p-4">
                <div className="flex flex-col xl:flex-row xl:items-end gap-3">
                  <div className="flex-1">
                    <p className="font-mono text-xs uppercase tracking-widest text-white/80">PostHog Traffic</p>
                    <p className="font-mono text-[9px] text-white/35 uppercase tracking-widest mt-2 leading-relaxed max-w-3xl">
                      Live site analytics from PostHog. Admin routes are excluded from browser capture.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[180px_180px_auto_auto] gap-3 w-full xl:w-auto">
                    <div>
                      <label className="block font-mono text-[8px] uppercase tracking-widest text-white/30 mb-1.5">Start Date</label>
                      <input
                        type="date"
                        value={posthogStartDate}
                        onChange={(e) => setPosthogStartDate(e.target.value)}
                        className="w-full bg-black/40 border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[8px] uppercase tracking-widest text-white/30 mb-1.5">End Date</label>
                      <input
                        type="date"
                        value={posthogEndDate}
                        onChange={(e) => setPosthogEndDate(e.target.value)}
                        className="w-full bg-black/40 border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => fetchPostHogStats()}
                      disabled={posthogLoading}
                      className="w-full bg-white text-black hover:bg-white/90 border border-white px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.18em] font-semibold cursor-pointer transition self-end disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {posthogLoading ? 'Loading' : 'Apply'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextRange = getDefaultDateRange();
                        setPosthogStartDate(nextRange.startDate);
                        setPosthogEndDate(nextRange.endDate);
                        setPosthogStats(null);
                        fetchPostHogStats(nextRange);
                      }}
                      className="w-full bg-black/40 hover:bg-white/10 border border-white/5 hover:border-white/20 text-white/60 hover:text-white px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.18em] font-semibold cursor-pointer transition self-end"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </div>

              {posthogError && (
                <div className="bg-red-950/30 border border-red-500/20 rounded p-5 text-red-100">
                  <p className="font-mono text-xs uppercase tracking-widest font-semibold">PostHog setup needed</p>
                  <p className="mt-2 text-sm text-red-100/80 leading-relaxed">{posthogError}</p>
                  <p className="mt-3 font-mono text-[10px] uppercase tracking-widest text-red-100/50">
                    Add POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID in Hostinger to read stats into this panel.
                  </p>
                </div>
              )}

              {posthogLoading && !posthogStats && (
                <div className="bg-brand-gray border border-white/5 rounded p-8 text-center font-mono text-xs uppercase tracking-widest text-white/40">
                  Loading PostHog stats...
                </div>
              )}

              {posthogStats?.configured ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                    {[
                      ['Live 30 Min', posthogStats.realtime?.activeUsers || 0],
                      ['Visitors', posthogStats.totals?.visitors || 0],
                      ['Page Views', posthogStats.totals?.pageviews || 0],
                      ['Events', posthogStats.totals?.events || 0],
                      ['Unique Users', posthogStats.totals?.uniqueUsers || 0]
                    ].map(([label, value]) => (
                      <div key={String(label)} className="bg-brand-gray border border-white/5 p-5 rounded">
                        <span className="font-mono text-[9px] uppercase tracking-widest text-white/40">{label}</span>
                        <p className="font-display font-light text-3xl tracking-wide mt-2">{Number(value).toLocaleString()}</p>
                      </div>
                    ))}
                  </div>

                  <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
                      <div>
                        <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Traffic Trend</h3>
                        <p className="font-mono text-[9px] text-white/30 uppercase tracking-widest">
                          Visitors, page views, and event volume by day.
                        </p>
                      </div>
                      <p className="font-mono text-[9px] text-white/25 uppercase tracking-widest">
                        Auto-refreshes every 30 seconds / updated {posthogStats.fetchedAt ? new Date(posthogStats.fetchedAt).toLocaleString() : 'recently'}
                      </p>
                    </div>
                    <div className="h-80 w-full pt-4">
                      {(posthogStats.daily || []).length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={posthogStats.daily || []} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                            <defs>
                              <linearGradient id="colorPosthogVisitors" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#ffffff" stopOpacity={0.18}/>
                                <stop offset="95%" stopColor="#ffffff" stopOpacity={0}/>
                              </linearGradient>
                            </defs>
                            <XAxis dataKey="date" stroke="#ffffff" strokeOpacity={0.15} fontSize={10} fontFamily="monospace" />
                            <YAxis stroke="#ffffff" strokeOpacity={0.15} fontSize={10} fontFamily="monospace" />
                            <Tooltip contentStyle={{ backgroundColor: '#151515', borderColor: '#333', borderRadius: '4px', fontFamily: 'monospace', fontSize: '11px' }} />
                            <Area type="monotone" dataKey="visitors" name="Visitors" stroke="#ffffff" strokeWidth={1.2} fillOpacity={1} fill="url(#colorPosthogVisitors)" />
                            <Area type="monotone" dataKey="pageviews" name="Page views" stroke="#a3a3a3" strokeWidth={1} fillOpacity={0} />
                            <Area type="monotone" dataKey="events" name="Events" stroke="#666666" strokeWidth={1} fillOpacity={0} />
                          </AreaChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full flex items-center justify-center border border-white/5 rounded bg-black/20 text-center px-4">
                          <p className="font-mono text-[10px] uppercase tracking-widest text-white/35 leading-relaxed">
                            No PostHog events found for this date range yet. Open the public site after deploying and this panel will refresh automatically.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                    <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-4">
                      <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Top Pages</h3>
                      <div className="space-y-2">
                        {(posthogStats.pages || []).length > 0 ? (posthogStats.pages || []).map((item) => (
                          <div key={item.path} className="flex items-center justify-between gap-4 border-b border-white/5 pb-2">
                            <span className="text-sm text-white/80 truncate">{item.path}</span>
                            <span className="font-mono text-[10px] uppercase tracking-widest text-white/45">{item.pageviews.toLocaleString()} views / {item.visitors.toLocaleString()} visitors</span>
                          </div>
                        )) : (
                          <p className="font-mono text-[10px] uppercase tracking-widest text-white/35 leading-relaxed">No page views in this date range.</p>
                        )}
                      </div>
                    </div>

                    <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-4">
                      <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Cities</h3>
                      <div className="space-y-2">
                        {(posthogStats.cities || []).length > 0 ? (posthogStats.cities || []).map((item) => (
                          <div key={`${item.city}-${item.country}`} className="flex items-center justify-between gap-4 border-b border-white/5 pb-2">
                            <span className="text-sm text-white/80 truncate">{item.city}, {item.country}</span>
                            <span className="font-mono text-[10px] uppercase tracking-widest text-white/45">{item.visitors.toLocaleString()} visitors / {item.pageviews.toLocaleString()} views</span>
                          </div>
                        )) : (
                          <p className="font-mono text-[10px] uppercase tracking-widest text-white/35 leading-relaxed">No city data in this date range yet.</p>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : !posthogLoading && !posthogError && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-black/30 border border-white/5 rounded p-5">
                    <span className="font-mono text-[9px] uppercase tracking-widest text-white/40">Tracking Tool</span>
                    <p className="font-display font-light text-2xl tracking-wide mt-2">PostHog</p>
                  </div>
                  <div className="bg-black/30 border border-white/5 rounded p-5">
                    <span className="font-mono text-[9px] uppercase tracking-widest text-white/40">Admin Traffic</span>
                    <p className="font-display font-light text-2xl tracking-wide mt-2">Excluded</p>
                  </div>
                  <div className="bg-black/30 border border-white/5 rounded p-5">
                    <span className="font-mono text-[9px] uppercase tracking-widest text-white/40">Event Mode</span>
                    <p className="font-display font-light text-2xl tracking-wide mt-2">Live Capture</p>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* TAB 9: CUSTOMERS LIST */}
          {activeTab === 'customers' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              {/* Search customer */}
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-3.5 h-3.5 w-3.5 text-white/30" />
                <input
                  id="customer-search-input"
                  type="text"
                  placeholder="Search customers"
                  value={custSearch}
                  onChange={(e) => setCustSearch(e.target.value)}
                  className="w-full bg-brand-gray border border-white/5 rounded pl-9 pr-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20 uppercase"
                />
              </div>

              {/* CUSTOMERS TABLE */}
              <div className="bg-brand-gray border border-white/5 rounded overflow-x-auto">
                <table className="w-full min-w-[960px] lg:min-w-full table-fixed text-left font-mono text-xs text-white/50 border-collapse">
                  <thead>
                    <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[11px]">
                      <th className="py-4 px-6 font-semibold">User shopper</th>
                      <th className="py-4 px-6 font-semibold">Email</th>
                      <th className="py-4 px-6 font-semibold text-center font-medium">Baskets Checked Out</th>
                      <th className="py-4 px-6 font-semibold text-right">Total Spent</th>
                      <th className="py-4 px-6 font-semibold text-right">Last Order</th>
                      <th className="py-4 px-6 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {customers
                      .filter(c => !custSearch || c.name.toLowerCase().includes(custSearch.toLowerCase()) || c.email.toLowerCase().includes(custSearch.toLowerCase()))
                      .map(c => (
                        <tr key={c.id} className="hover:bg-white/5 transition-colors">
                          <td className="py-4 px-6">
                            <span className="text-white font-[12.5px] font-medium block uppercase">{c.name}</span>
                          </td>
                          <td className="py-4 px-6 text-white/70">{c.email}</td>
                          <td className="py-4 px-6 text-center text-white font-medium">{c.orderCount ?? 0} checkouts</td>
                          <td className="py-4 px-6 text-white font-medium text-right">${(c.totalSpent ?? 0).toFixed(2)} CAD</td>
                          <td className="py-4 px-6 text-right text-white/30">
                            {c.lastOrderAt?.seconds ? new Date(c.lastOrderAt.seconds * 1000).toLocaleDateString() : 'Simulated Checkout'}
                          </td>
                          <td className="py-4 px-6 text-right">
                            <button
                              onClick={() => deleteCustomerAccount(c)}
                              className="inline-flex items-center gap-1.5 text-red-400 hover:text-red-300 uppercase tracking-widest text-[10px] cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {/* TAB 8.25: REVIEWS */}
          {activeTab === 'reviews' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                <div>
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Customer Reviews</h3>
                  <p className="font-mono text-[10px] text-white/30 uppercase tracking-widest mt-1">Sort by product and remove reviews when needed.</p>
                </div>
                <select
                  value={reviewProductFilter}
                  onChange={(e) => setReviewProductFilter(e.target.value)}
                  className="w-full sm:w-72 bg-brand-gray border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                >
                  <option value="">All Products</option>
                  {products.map(product => (
                    <option key={product.id} value={product.id}>{product.name}</option>
                  ))}
                </select>
              </div>

              <div className="bg-brand-gray border border-white/5 rounded overflow-hidden">
                <div className="divide-y divide-white/5">
                  {reviews
                    .filter(review => !reviewProductFilter || review.productId === reviewProductFilter)
                    .map(review => {
                      const product = products.find(p => p.id === review.productId);
                      return (
                        <div key={review.id} className="p-5 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                          <div className="space-y-2 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-widest">
                              <span className="text-[#d6cbbc]">{product?.name || review.productName || 'Unknown Product'}</span>
                              <span className="text-white/25">/</span>
                              <span className="text-white/45">{review.userName || review.customerName || review.customerEmail || 'Customer'}</span>
                              {review.verifiedBuyer && <span className="rounded border border-green-300/20 bg-green-950/20 px-2 py-0.5 text-green-200">Verified buyer</span>}
                              {review.edited && <span className="rounded bg-white/10 px-2 py-0.5 text-white/60">Edited</span>}
                            </div>
                            <div className="text-white text-xs uppercase tracking-widest">{Number(review.rating || 0)} / 5 Stars</div>
                            <p className="text-white/65 text-xs leading-relaxed max-w-3xl whitespace-pre-wrap">{review.comment}</p>
                          </div>
                          <button
                            onClick={() => deleteReview(review.id)}
                            className="inline-flex items-center gap-1.5 text-red-400 hover:text-red-300 uppercase tracking-widest text-[10px] cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete Review
                          </button>
                        </div>
                      );
                    })}
                  {reviews.filter(review => !reviewProductFilter || review.productId === reviewProductFilter).length === 0 && (
                    <div className="p-8 text-center text-white/30 uppercase tracking-widest font-mono text-[11px]">No reviews found.</div>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 8.5: EMAIL LISTS */}
          {activeTab === 'emails' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <form onSubmit={sendMassEmail} className="bg-brand-gray border border-white/10 rounded p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-end gap-4">
                  <div className="flex-1">
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1.5">Send To</label>
                    <select
                      value={massEmailList}
                      onChange={(e) => setMassEmailList(e.target.value as any)}
                      className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                    >
                      <option value="newsletter">Newsletter</option>
                      <option value="waitlist">Waitlist</option>
                      <option value="restock">Restock</option>
                    </select>
                  </div>
                  <div className="flex-[2]">
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1.5">Subject Line</label>
                    <input
                      value={massEmailSubject}
                      onChange={(e) => setMassEmailSubject(e.target.value)}
                      placeholder="Subject"
                      className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1.5">Message Body</label>
                  <textarea
                    value={massEmailBody}
                    onChange={(e) => setMassEmailBody(e.target.value)}
                    rows={7}
                    placeholder="Write the email message..."
                    className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs leading-relaxed text-white focus:outline-none resize-y"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={massEmailSending}
                    className="bg-white hover:bg-neutral-200 disabled:bg-white/40 text-black px-6 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <Mail className="h-4 w-4" />
                    {massEmailSending ? 'Sending...' : 'Send Email'}
                  </button>
                </div>
              </form>

              <form onSubmit={sendManualEmail} className="bg-brand-gray border border-white/10 rounded p-6 space-y-5">
                <div>
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Manual Template Email</h3>
                  <p className="text-xs text-white/45 mt-1">Send a premade NOX email to exact addresses. Order templates can reuse saved order details.</p>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1.5">Template</label>
                    <select
                      value={manualEmailTemplate}
                      onChange={(e) => handleManualEmailTemplateChange(e.target.value as keyof typeof manualEmailTemplates)}
                      className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                    >
                      {Object.entries(manualEmailTemplates).map(([value, preset]) => (
                        <option key={value} value={value}>{preset.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1.5">Order Number / Doc ID</label>
                    <input
                      value={manualEmailOrderLookup}
                      onChange={(e) => setManualEmailOrderLookup(e.target.value)}
                      placeholder="NOX-030121"
                      className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1.5">Subject</label>
                    <input
                      value={manualEmailSubject}
                      onChange={(e) => setManualEmailSubject(e.target.value)}
                      placeholder="Subject"
                      className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1.5">Recipients</label>
                    <textarea
                      value={manualEmailRecipients}
                      onChange={(e) => setManualEmailRecipients(e.target.value)}
                      rows={5}
                      placeholder="customer@email.com, second@email.com"
                      className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs leading-relaxed text-white focus:outline-none resize-y"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-1.5">
                      <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40">Message Body</label>
                      <span className="text-[10px] text-white/30 uppercase tracking-widest">Use {'{placeholders}'}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 mb-2">
                      <button type="button" onClick={() => insertManualEmailText('**', '**', 'bold text')} className="px-3 py-1.5 rounded border border-white/10 bg-black/40 text-[11px] font-mono text-white/70 hover:text-white cursor-pointer">Bold</button>
                      <button type="button" onClick={() => insertManualEmailText('*', '*', 'italic text')} className="px-3 py-1.5 rounded border border-white/10 bg-black/40 text-[11px] font-mono text-white/70 hover:text-white cursor-pointer">Italic</button>
                      <button type="button" onClick={() => insertManualEmailLine('# Large heading')} className="px-3 py-1.5 rounded border border-white/10 bg-black/40 text-[11px] font-mono text-white/70 hover:text-white cursor-pointer">Large</button>
                      <button type="button" onClick={() => insertManualEmailLine('## Medium heading')} className="px-3 py-1.5 rounded border border-white/10 bg-black/40 text-[11px] font-mono text-white/70 hover:text-white cursor-pointer">Medium</button>
                      <button type="button" onClick={() => insertManualEmailLine('### Small heading')} className="px-3 py-1.5 rounded border border-white/10 bg-black/40 text-[11px] font-mono text-white/70 hover:text-white cursor-pointer">Small</button>
                      <button type="button" onClick={() => insertManualEmailLine('[button:Shop now|{siteUrl}/shop]')} className="px-3 py-1.5 rounded border border-white/10 bg-black/40 text-[11px] font-mono text-white/70 hover:text-white cursor-pointer">Button</button>
                      <label className="px-3 py-1.5 rounded border border-white/10 bg-black/40 text-[11px] font-mono text-white/70 hover:text-white cursor-pointer">
                        Upload Image
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleImageUpload(e, 'email-images', (url) => insertManualEmailLine(`[image:${url}|NOX. Afterhours]`))}
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-2 mb-2">
                      {['{customerName}', '{orderNumber}', '{total}', '{shippingAddress}', '{invoiceUrl}', '{carrier}', '{trackingNumber}', '{siteUrl}', '{supportEmail}'].map((token) => (
                        <button
                          key={token}
                          type="button"
                          onClick={() => insertManualEmailText(token)}
                          className="px-2.5 py-1 rounded bg-white/5 text-[10px] font-mono text-white/45 hover:text-white border border-white/5 cursor-pointer"
                        >
                          {token}
                        </button>
                      ))}
                    </div>
                    <textarea
                      ref={manualEmailBodyRef}
                      value={manualEmailBody}
                      onChange={(e) => setManualEmailBody(e.target.value)}
                      rows={9}
                      placeholder="Write the email message..."
                      className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs leading-relaxed text-white focus:outline-none resize-y"
                    />
                    <p className="text-[11px] text-white/35 mt-2 leading-relaxed">
                      Formatting: <span className="text-white/55">**bold**</span>, <span className="text-white/55">*italic*</span>, <span className="text-white/55"># headings</span>, <span className="text-white/55">[button:Text|url]</span>, <span className="text-white/55">[image:url|alt text]</span>.
                    </p>
                    {uploadingImage === 'email-images' && <span className="text-[11px] text-yellow-400 block mt-1 animate-pulse">Uploading image to Firebase Storage...</span>}
                  </div>
                </div>
                {manualEmailTemplate === 'tracking-update' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1.5">Carrier</label>
                      <input
                        value={manualEmailCarrier}
                        onChange={(e) => setManualEmailCarrier(e.target.value)}
                        placeholder="Canada Post"
                        className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1.5">Tracking Number</label>
                      <input
                        value={manualEmailTrackingNumber}
                        onChange={(e) => setManualEmailTrackingNumber(e.target.value)}
                        placeholder="Tracking number"
                        className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}
                {manualEmailTemplate === 'draft-invoice' && (
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-white/40 mb-1.5">Manual Invoice Link</label>
                    <input
                      value={manualEmailInvoiceUrl}
                      onChange={(e) => setManualEmailInvoiceUrl(e.target.value)}
                      placeholder="https://checkout.stripe.com/..."
                      className="w-full bg-black/50 border border-white/10 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                    />
                    <p className="mt-2 text-[11px] text-white/35 leading-relaxed">This fills the {'{invoiceUrl}'} button in the draft invoice template.</p>
                  </div>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={manualEmailSending}
                    className="bg-white hover:bg-neutral-200 disabled:bg-white/40 text-black px-6 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <Mail className="h-4 w-4" />
                    {manualEmailSending ? 'Sending...' : 'Send Manual Email'}
                  </button>
                </div>
              </form>

              <div className="bg-brand-gray border border-white/10 rounded p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
                  <div>
                    <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">Manual Abandoned Cart Emails</h3>
                    <p className="text-xs text-white/45 mt-1">Logged-in customers with saved cart items. Pick one and press send when you want the reminder to go out.</p>
                  </div>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-white/35">
                    {customers.filter(customer => (customer.savedCart || []).length > 0).length} active saved carts
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {customers
                    .filter(customer => (customer.savedCart || []).length > 0)
                    .slice(0, 10)
                    .map(customer => (
                      <div key={customer.id} className="border border-white/10 bg-black/30 rounded p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="min-w-0">
                          <span className="block text-white text-[12px] uppercase tracking-widest font-bold truncate">{customer.name || customer.email}</span>
                          <span className="block text-white/35 text-[10px] uppercase tracking-widest mt-1 truncate">{customer.email}</span>
                          <span className="block text-[#d6cbbc] text-[10px] uppercase tracking-widest mt-1">{(customer.savedCart || []).length} cart item(s)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            handleManualEmailTemplateChange('abandoned-cart');
                            setManualEmailRecipients(customer.email || '');
                            setManualEmailSubject('Your NOX. Afterhours cart is still saved');
                            window.requestAnimationFrame(() => manualEmailBodyRef.current?.focus());
                          }}
                          className="shrink-0 px-4 py-2 rounded bg-white text-black text-[10px] uppercase tracking-widest font-bold cursor-pointer"
                        >
                          Prepare Email
                        </button>
                      </div>
                    ))}
                  {customers.filter(customer => (customer.savedCart || []).length > 0).length === 0 && (
                    <div className="lg:col-span-2 border border-dashed border-white/10 rounded p-5 text-center text-[11px] uppercase tracking-widest text-white/30">
                      No logged-in saved carts right now.
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                
                {/* WAITLIST */}
                <div className="bg-brand-gray border border-white/10 rounded p-6">
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80 mb-4 flex items-center gap-2"><Mail className="h-4 w-4"/> Waitlist Users ({waitlistUsers.length})</h3>
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
                    {waitlistUsers.map((u, i) => (
                      <div key={u.id || i} className="text-[11px] font-mono text-white/60 bg-black/40 p-2 rounded border border-white/5 flex items-center justify-between gap-2">
                        <span className="truncate">{u.email}</span>
                        <button onClick={() => removeEmailListUser('WaitlistUsers', u.id, u.email)} className="text-red-400 hover:text-red-300 shrink-0 cursor-pointer" aria-label="Remove waitlist email">
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {waitlistUsers.length === 0 && <div className="text-[10px] text-white/30 uppercase">No entries</div>}
                  </div>
                </div>

                {/* RESTOCK */}
                <div className="bg-brand-gray border border-white/10 rounded p-6">
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80 mb-4 flex items-center gap-2"><Mail className="h-4 w-4"/> Restock Alerts ({restockUsers.length})</h3>
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
                    {restockUsers.map((u, i) => (
                      <div key={u.id || i} className="text-[11px] font-mono text-white/60 bg-black/40 p-2 rounded border border-white/5 flex items-center justify-between gap-2">
                        <span className="truncate">{u.email}</span>
                        <button onClick={() => removeEmailListUser('RestockUsers', u.id, u.email)} className="text-red-400 hover:text-red-300 shrink-0 cursor-pointer" aria-label="Remove restock email">
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {restockUsers.length === 0 && <div className="text-[10px] text-white/30 uppercase">No entries</div>}
                  </div>
                </div>

                {/* NEWSLETTER */}
                <div className="bg-brand-gray border border-white/10 rounded p-6">
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80 mb-4 flex items-center gap-2"><Mail className="h-4 w-4"/> Newsletter ({newsletterUsers.length})</h3>
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
                    {newsletterUsers.map((u, i) => (
                      <div key={u.id || i} className="text-[11px] font-mono text-white/60 bg-black/40 p-2 rounded border border-white/5 flex items-center justify-between gap-2">
                        <span className="truncate">{u.email}</span>
                        <button onClick={() => removeEmailListUser('Newsletter', u.id, u.email)} className="text-red-400 hover:text-red-300 shrink-0 cursor-pointer" aria-label="Remove newsletter email">
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {newsletterUsers.length === 0 && <div className="text-[10px] text-white/30 uppercase">No entries</div>}
                  </div>
                </div>

              </div>
            </motion.div>
          )}

          {/* TAB 9: FAQ CRUD */}
          {activeTab === 'faq' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <span className="font-mono text-xs uppercase tracking-widest text-white/60">Manage FAQ Section</span>
                </div>
                <button
                  id="add-faq-btn"
                  onClick={() => {
                    setEditingFaq(null);
                    setFaqFormOpen(true);
                  }}
                  className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  ADD FAQ ENTRY
                </button>
              </div>

              <div className="bg-brand-gray border border-white/5 rounded overflow-hidden">
                <div className="divide-y divide-white/5">
                  {faqs.map((f, idx) => (
                    <div key={f.id} className="p-6 hover:bg-white/5 transition flex items-start justify-between gap-4 text-xs font-mono">
                      <div className="space-y-2">
                        <span className="text-white/30 text-[10px] tracking-widest block uppercase">FAQ #{idx + 1} (Sort Order: {f.sortOrder})</span>
                        <h4 className="text-white font-semibold text-sm uppercase">{f.question}</h4>
                        <p className="text-white/60 leading-relaxed max-w-2xl">{f.answer}</p>
                      </div>
                      <div className="flex items-center gap-3 font-medium shrink-0 pt-4">
                        <button
                          onClick={() => {
                            setEditingFaq(f);
                            setFaqFormOpen(true);
                          }}
                          className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => deleteFaqDoc(f.id!)}
                          className="p-1 text-red-500/50 hover:text-red-400 transition cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {faqs.length === 0 && (
                    <div className="p-6 text-center text-white/30 uppercase tracking-widest font-mono text-[11px]">No FAQ questions registered.</div>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 9: SETTINGS PANEL */}
          {activeTab === 'settings' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8 w-full max-w-none">
              
              {/* Database reset and utilities */}
              <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-6">
                <div>
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/70">ADMIN TOOLS</h3>
                  <p className="font-mono text-[11px] text-white/30 tracking-widest uppercase mt-1">Manage catalog cleanup and admin access</p>
                </div>

                <div className="space-y-4">
                  <div className="bg-red-950/20 border border-red-500/10 rounded overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setDangerZoneOpen(prev => !prev)}
                      aria-expanded={dangerZoneOpen}
                      className="flex w-full items-center justify-between gap-4 p-4 text-left transition hover:bg-red-500/5 cursor-pointer"
                    >
                      <div className="space-y-2">
                        <span className="block font-display text-sm tracking-wider uppercase font-semibold text-red-400">Danger Zone: Individual Database Resets</span>
                        <p className="font-mono text-[11.5px] leading-relaxed text-red-200/50 uppercase">
                          Collapsed by default. Open only when you need to permanently reset a Firestore collection.
                        </p>
                      </div>
                      <ChevronDown className={`h-5 w-5 shrink-0 text-red-300/70 transition-transform ${dangerZoneOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <AnimatePresence initial={false}>
                      {dangerZoneOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.18 }}
                          className="overflow-hidden"
                        >
                          <div className="space-y-4 border-t border-red-500/10 p-4">
                            <p className="font-mono text-[11.5px] leading-relaxed text-red-200/50 uppercase">
                              Choose one Firestore collection to reset at a time. Each action is permanent and cannot be undone.
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                              {resetDangerTargets.map((target) => (
                                <div key={target.id} className="rounded border border-red-500/10 bg-black/30 p-4 space-y-3">
                                  <div className="flex items-start justify-between gap-3">
                                    <div>
                                      <span className="block font-display text-xs tracking-wider uppercase font-semibold text-red-200">{target.label}</span>
                                      <span className="mt-1 block font-mono text-[9px] uppercase tracking-widest text-red-200/35">{target.count.toLocaleString()} documents</span>
                                    </div>
                                    <Trash2 className="h-4 w-4 text-red-400/70 shrink-0" />
                                  </div>
                                  <p className="min-h-12 font-mono text-[10px] leading-relaxed uppercase tracking-wider text-white/35">
                                    {target.description}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => resetCollection(target)}
                                    className="w-full px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-mono text-[10px] uppercase tracking-widest rounded transition cursor-pointer font-bold"
                                  >
                                    RESET {target.label}
                                  </button>
                                </div>
                              ))}
                            </div>
                            <div className="border-t border-red-500/10 pt-3">
                              <span className="font-mono text-[10px] uppercase tracking-widest text-red-200/45">
                                Deleted Firestore collections do not delete Firebase Auth users, Stripe payments, or external email/payment records.
                              </span>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                  <div className="p-4 bg-black/40 border border-white/5 rounded space-y-2">
                    <span className="block font-display text-sm tracking-wider uppercase font-semibold text-white/70">Live Presence Removed</span>
                    <p className="font-mono text-[11.5px] leading-relaxed text-red-200/50 uppercase">
                      No app code, server code, or Firestore rule references livePresence anymore. You can delete the livePresence collection directly in Firestore.
                    </p>
                  </div>
                </div>

                <div className="space-y-2 pt-4 border-t border-white/5">
                  <span className="block text-[10px] font-mono uppercase tracking-widest text-white/40">Active Administrators</span>
                  {admins.map(a => (
                    <div key={a.id} className="flex justify-between items-center p-3 rounded bg-black/40 border border-white/5 text-xs font-mono">
                      <span>{a.email}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] uppercase tracking-widest text-white/30 font-semibold">{a.role}</span>
                        {adminRole === 'root' && a.role !== 'root' && (
                          <button
                            onClick={() => removeAdmin(a.id, a.email, a.role)}
                            className="text-red-500/60 hover:text-red-400 transition cursor-pointer"
                          >
                            Revoke Access
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>



            </motion.div>
          )}

        </div>
      </main>

      {/* MODAL WINDOW 1: ADD/EDIT PRODUCT */}
      <AnimatePresence>
        {productFormOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 pt-6 sm:items-center sm:p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setProductFormOpen(false)} className="absolute inset-0 bg-black/90" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-xl bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-4 sm:p-6 space-y-5 sm:space-y-6 max-h-[92svh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">{editingProduct ? 'EDIT PRODUCT' : 'ADD NEW PRODUCT'}</h3>
                <button onClick={() => setProductFormOpen(false)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <form onSubmit={saveProduct} className="space-y-4 font-mono text-xs text-white/50">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Product Name</label>
                    <input
                      id="p-form-name"
                      type="text"
                      required
                      name="name"
                      defaultValue={editingProduct?.name || ''}
                      placeholder="Product name"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">URL Link / Slug (Hyphenated)</label>
                    <input
                      id="p-form-slug"
                      type="text"
                      required
                      name="slug"
                      defaultValue={editingProduct?.slug || ''}
                      placeholder="product-slug"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Price ($ CAD)</label>
                    <input
                      id="p-form-price"
                      type="number"
                      required
                      step="0.01"
                      name="price"
                      defaultValue={editingProduct?.price || ''}
                      placeholder="Price"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Sale Price ($ CAD - Optional)</label>
                    <input
                      id="p-form-saleprice"
                      type="number"
                      step="0.01"
                      name="salePrice"
                      defaultValue={editingProduct?.salePrice || ''}
                      placeholder="Sale price"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Category</label>
                    <select
                      id="p-form-catId"
                      name="categoryId"
                      defaultValue={editingProduct?.categoryId || ''}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                      required
                    >
                      <option value="">Select Category</option>
                      {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">SKU / Item Code</label>
                    <input
                      id="p-form-sku"
                      type="text"
                      required
                      name="sku"
                      defaultValue={editingProduct?.sku || ''}
                      placeholder="SKU"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Inventory Stock</label>
                    <input
                      id="p-form-inventory"
                      type="number"
                      required
                      name="inventory"
                      defaultValue={editingProduct?.inventory ?? 20}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Display Status</label>
                    <select
                      id="p-form-status"
                      name="status"
                      defaultValue={editingProduct?.status || 'active'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="active">Active (Visible)</option>
                      <option value="inactive">Inactive (Hidden)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded border border-white/10 bg-white/[0.025] p-4">
                    <span className="block text-[10px] uppercase tracking-[0.22em] text-white/35 mb-3">Drop Assignment</span>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Assigned Drop</label>
                    <select
                      id="p-form-dropId"
                      name="dropId"
                      defaultValue={editingProduct?.dropId || ''}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                    >
                      <option value="">No Drop (General Catalog)</option>
                      {drops.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </div>

                  <div className="rounded border border-white/10 bg-white/[0.025] p-4">
                    <span className="block text-[10px] uppercase tracking-[0.22em] text-white/35 mb-3">Stock Badge</span>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Stock Label</label>
                    <select
                      id="p-form-stockLabel"
                      name="stockLabel"
                      defaultValue={editingProduct?.stockLabel || 'permanent'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="permanent">Permanent</option>
                      <option value="limited-drop">Limited Stock Badge</option>
                      <option value="restock-coming">Restock Coming</option>
                      <option value="sold-out">Sold Out</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-[10px] uppercase tracking-wider text-white/40">Product Images (Comma separated URLs)</label>
                    <label className="text-[10px] text-white hover:underline cursor-pointer flex items-center gap-1">
                      Upload File
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, 'products', (url) => {
                          const input = document.getElementById('p-form-images') as HTMLInputElement;
                          if (input) {
                            const val = input.value.trim();
                            input.value = val ? `${val}, ${url}` : url;
                          }
                        })}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <input
                    id="p-form-images"
                    type="text"
                    name="images"
                    defaultValue={editingProduct?.images?.join(', ') || ''}
                    placeholder="Image URLs separated by commas"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                  <div className="mt-2">
                    <ImageRatioNote
                      title="Product image ratio: 4:5 portrait"
                      body="Recommended upload size: 1600 x 2000 px. Product cards use a fixed 4:5 frame and product pages fit images inside the frame without stretching, so transparent empty space stays transparent."
                    />
                  </div>
                  {uploadingImage === 'products' && <span className="text-[11px] text-yellow-400 block mt-1 animate-pulse">Uploading file to storage...</span>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Available Sizes (Comma separated)</label>
                    <input
                      id="p-form-sizes"
                      type="text"
                      name="sizes"
                      defaultValue={editingProduct?.sizes?.join(', ') || 'S, M, L'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Available Colors (Comma separated)</label>
                    <input
                      id="p-form-colors"
                      type="text"
                      name="colors"
                      defaultValue={editingProduct?.colors?.join(', ') || 'Black, Bone'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Short Description</label>
                    <input
                      id="p-form-shortDesc"
                      type="text"
                      name="shortDescription"
                      defaultValue={editingProduct?.shortDescription || ''}
                      placeholder="Short product description"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Feature Status</label>
                    <select
                      id="p-form-featured"
                      name="featured"
                      defaultValue={editingProduct?.featured ? 'true' : 'false'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="false">Standard Item</option>
                      <option value="true">Featured (Prominent Display)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">New Arrival Status</label>
                    <select
                      id="p-form-newarrival"
                      name="isNewArrival"
                      defaultValue={editingProduct?.isNewArrival ? 'true' : 'false'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="false">Standard Item</option>
                      <option value="true">New Arrival (Badge Shown)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Final Sale Status</label>
                    <select
                      id="p-form-finalsale"
                      name="isFinalSale"
                      defaultValue={editingProduct?.isFinalSale ? 'true' : 'false'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="false">Returnable Item</option>
                      <option value="true">Final Sale (No Returns)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Broad Description (Markdown supported)</label>
                  <textarea
                    id="p-form-desc"
                    name="description"
                    rows={4}
                    defaultValue={editingProduct?.description || ''}
                    placeholder="Full product description"
                    className="w-full bg-black/60 border border-white/10 rounded p-3 text-white font-mono focus:border-white/30 focus:outline-none resize-none"
                    required
                  />
                </div>

                <button
                  id="p-form-submit"
                  type="submit"
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-xs uppercase tracking-[0.2em] font-semibold cursor-pointer duration-200"
                >
                  SAVE PRODUCT
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL WINDOW 2: ADD/EDIT CATEGORIES */}
      <AnimatePresence>
        {categoryFormOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 pt-6 sm:items-center sm:p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setCategoryFormOpen(false)} className="absolute inset-0 bg-black/95" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-4 sm:p-6 space-y-5 sm:space-y-6 max-h-[92svh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">{editingCategory ? 'EDIT CATEGORY' : 'ADD NEW CATEGORY'}</h3>
                <button onClick={() => setCategoryFormOpen(false)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <form onSubmit={saveCategory} className="space-y-4 font-mono text-xs text-white/50">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Category Name</label>
                  <input
                    id="cat-form-name"
                    type="text"
                    required
                    name="name"
                    defaultValue={editingCategory?.name || ''}
                    placeholder="Category name"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Category URL Link / Slug (Hyphenated)</label>
                  <input
                    id="cat-form-slug"
                    type="text"
                    required
                    name="slug"
                    defaultValue={editingCategory?.slug || ''}
                    placeholder="category-slug"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Display Priority Order</label>
                    <input
                      id="cat-form-order"
                      type="number"
                      required
                      name="sortOrder"
                      defaultValue={editingCategory?.sortOrder ?? 1}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Display Status</label>
                    <select
                      id="cat-form-status"
                      name="status"
                      defaultValue={editingCategory?.status || 'active'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="active">Active (Visible)</option>
                      <option value="inactive">Inactive (Hidden)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-[10px] uppercase tracking-wider text-white/40">Banner Image URL</label>
                    <label className="text-[10px] text-white hover:underline cursor-pointer flex items-center gap-1">
                      Upload File
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, 'categories', (url) => {
                          const input = document.getElementById('cat-form-image') as HTMLInputElement;
                          if (input) input.value = url;
                        })}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <input
                    id="cat-form-image"
                    type="text"
                    name="image"
                    defaultValue={editingCategory?.image || ''}
                    placeholder="Image URL"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                  <div className="mt-2">
                    <ImageRatioNote
                      title="Category image ratio: 16:9 landscape"
                      body="Recommended upload size: 1920 x 1080 px. Category tiles use responsive cover cropping, so keep the main subject centered with extra room near the edges."
                    />
                  </div>
                  {uploadingImage === 'categories' && <span className="text-[11px] text-yellow-400 block mt-1 animate-pulse">Uploading file to storage...</span>}
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Description</label>
                  <textarea
                    id="cat-form-desc"
                    name="description"
                    rows={3}
                    defaultValue={editingCategory?.description || ''}
                    placeholder="Category description"
                    className="w-full bg-black/60 border border-white/10 rounded p-3 text-white font-mono focus:border-white/30 focus:outline-none resize-none"
                  />
                </div>

                <button
                  id="cat-form-submit"
                  type="submit"
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-xs uppercase tracking-[0.2em] font-semibold cursor-pointer duration-200"
                >
                  SAVE CATEGORY
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL WINDOW 3: ADD/EDIT DISCOUNTS */}
      <AnimatePresence>
        {discountFormOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 pt-6 sm:items-center sm:p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setDiscountFormOpen(false)} className="absolute inset-0 bg-black/95" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-4 sm:p-6 space-y-5 sm:space-y-6 max-h-[92svh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">{editingDiscount ? 'REVISE COUPON RULES' : 'CREATE BASKET COUPON'}</h3>
                <button onClick={() => setDiscountFormOpen(false)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <form onSubmit={saveDiscount} className="space-y-4 font-mono text-xs text-white/50">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Coupon Core Code</label>
                  <input
                    id="disc-form-code"
                    type="text"
                    required
                    name="code"
                    defaultValue={editingDiscount?.code || ''}
                    placeholder="Discount code"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Coupon Formula Type</label>
                    <select
                      id="disc-form-type"
                      name="type"
                      defaultValue={editingDiscount?.type || 'percentage'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="percentage">Percentage Off</option>
                      <option value="fixed">Fixed Dollar Off</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Discount Factor value</label>
                    <input
                      id="disc-form-value"
                      type="number"
                      required
                      name="value"
                      defaultValue={editingDiscount?.value || ''}
                      placeholder="Discount value"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Active Status</label>
                    <select
                      id="disc-form-active"
                      name="active"
                      defaultValue={editingDiscount?.active ? 'true' : 'false'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="true">Active (Use Allowed)</option>
                      <option value="false">Disabled (Blocked Gates)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Max Coupon Claims (Limits)</label>
                    <input
                      id="disc-form-limit"
                      type="number"
                      required
                      name="usageLimit"
                      defaultValue={editingDiscount?.usageLimit ?? 100}
                      className="w-full bg-[#0d0d0d] border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Expiry deadline date (YYYY-MM-DD)</label>
                  <input
                    id="disc-form-expires"
                    type="date"
                    name="expiresAt"
                    defaultValue={editingDiscount?.expiresAt || ''}
                    className="w-full bg-black/60 border border-[#222] rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <button
                  id="disc-form-submit"
                  type="submit"
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-xs uppercase tracking-[0.2em] font-semibold cursor-pointer duration-200 animate-fade-in"
                >
                  TRANSMIT TO VAULT
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL WINDOW 4: ORDER DETAILS VIEW & UPDATE */}
      <AnimatePresence>
        {viewingOrder && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 pt-6 sm:items-center sm:p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setViewingOrder(null)} className="absolute inset-0 bg-black/95" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-3xl bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-4 sm:p-5 space-y-4 max-h-[90svh] overflow-y-auto text-white"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <div>
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/40">Order tracking detail panel</h3>
                  <span className="font-display text-base font-semibold uppercase tracking-wider block mt-0.5">{viewingOrder.orderNumber}</span>
                </div>
                <button onClick={() => setViewingOrder(null)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[0.85fr_1.15fr] gap-4 text-xs">
                
                {/* Shopper / Customer Delivery */}
                <div className="space-y-3">
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40 block">SHOPPER</span>
                    <span className="text-xs font-semibold block uppercase mt-1">{viewingOrder.customerName}</span>
                    <span className="font-mono text-[11px] text-white/50 block mt-0.5 break-all">{viewingOrder.customerEmail}</span>
                    {viewingOrder.customerPhone && (
                      <span className="font-mono text-[11px] text-white/50 block mt-0.5 break-all">{viewingOrder.customerPhone}</span>
                    )}
                  </div>

                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40 block">DELIVERY ADDRESS</span>
                    <p className="font-mono text-[11px] leading-relaxed text-white/70 block mt-1 uppercase">
                      {viewingOrder.shippingAddress.addressLine1} <br />
                      {viewingOrder.shippingAddress.addressLine2 && <>{viewingOrder.shippingAddress.addressLine2} <br /></>}
                      {viewingOrder.shippingAddress.city}, {viewingOrder.shippingAddress.state} <br />
                      {viewingOrder.shippingAddress.postalCode} | {viewingOrder.shippingAddress.country}
                    </p>
                  </div>

                  {/* Status updates buttons */}
                  <div className="space-y-2 pt-2 border-t border-white/5">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40 block">Shipping update</span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => updateOrderStatus(viewingOrder.id!, 'processing', viewingOrder.paymentStatus)}
                        className={`px-3 py-1 bg-black rounded font-mono text-[10px] uppercase tracking-wider border hover:text-white transition cursor-pointer ${viewingOrder.fulfillmentStatus === 'processing' ? 'border-white text-white' : 'border-white/10 text-white/40'}`}
                      >
                        Process
                      </button>
                      <button
                        onClick={() => updateOrderStatus(viewingOrder.id!, 'shipped', viewingOrder.paymentStatus)}
                        className={`px-3 py-1 bg-black rounded font-mono text-[10px] uppercase tracking-wider border hover:text-white transition cursor-pointer ${viewingOrder.fulfillmentStatus === 'shipped' ? 'border-white text-white' : 'border-white/10 text-white/40'}`}
                      >
                        Ship
                      </button>
                      <button
                        onClick={() => updateOrderStatus(viewingOrder.id!, 'delivered', 'paid')}
                        className={`px-3 py-1 bg-black rounded font-mono text-[10px] uppercase tracking-wider border hover:text-white transition cursor-pointer ${viewingOrder.fulfillmentStatus === 'delivered' ? 'border-white text-white font-bold' : 'border-white/10 text-white/40'}`}
                      >
                        Deliver
                      </button>
                      <button
                        onClick={() => updateOrderStatus(viewingOrder.id!, 'cancelled', viewingOrder.paymentStatus)}
                        className={`px-3 py-1 bg-red-950/20 text-red-400 rounded font-mono text-[10px] uppercase tracking-wider border border-red-500/10 hover:border-red-500/20 transition cursor-pointer`}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/5">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40 block">Payment status</span>
                    <div className="flex flex-wrap gap-2">
                      {viewingOrder.paymentStatus === 'paid' && (
                        <button
                          onClick={() => updateOrderStatus(viewingOrder.id!, viewingOrder.fulfillmentStatus, 'refunded')}
                          className="px-3 py-1 bg-black rounded font-mono text-[10px] uppercase tracking-wider border border-white/10 text-white hover:text-white hover:border-white/30 transition cursor-pointer"
                        >
                          Mark Refunded
                        </button>
                      )}
                      {viewingOrder.paymentStatus === 'refunded' && (
                        <button
                          onClick={() => updateOrderStatus(viewingOrder.id!, viewingOrder.fulfillmentStatus, 'paid')}
                          className="px-3 py-1 bg-black rounded font-mono text-[10px] uppercase tracking-wider border border-white/10 text-white/50 hover:text-white hover:border-white/30 transition cursor-pointer"
                        >
                          Mark Paid
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Items loop */}
                <div className="space-y-3">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-white/40 block">ORDER BASKET</span>
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {viewingOrder.items.map((it, i) => {
                      const trackingKey = getItemTrackingKey(viewingOrder.id || viewingOrder.orderNumber, i);
                      const itemTracking = itemTrackingForms[trackingKey] || { number: it.trackingNumber || viewingOrder.trackingNumber || '', carrier: it.carrier || viewingOrder.carrier || '' };
                      return (
                      <div key={i} className="bg-black/30 border border-white/5 p-2 rounded space-y-2">
                        <div className="flex gap-3 justify-between items-center">
                          <img src={it.image} alt="" className="h-10 w-8 object-contain p-1 rounded bg-transparent shrink-0" />
                          <div className="flex-1 overflow-hidden ml-1">
                            <span className="text-white block uppercase truncate font-medium text-[12px]">{it.name}</span>
                            <span className="text-white/40 text-[9px] font-mono tracking-widest block uppercase">Qty: {it.quantity} &bull; Size: {it.size || 'OS'} &bull; {it.color || 'Default'}</span>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {(it.preorder || it.fulfillmentType === 'preorder') && (
                                <span className="rounded border border-amber-300/25 bg-amber-950/20 px-1.5 py-0.5 text-[8px] uppercase tracking-widest text-amber-200">Preorder</span>
                              )}
                              {(it.trackingNumber || viewingOrder.trackingNumber) && (
                                <span className="rounded border border-green-300/20 bg-green-950/20 px-1.5 py-0.5 text-[8px] uppercase tracking-widest text-green-200">Tracked</span>
                              )}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-white shrink-0 font-medium">${(it.price * it.quantity).toFixed(2)}</span>
                        </div>
                        <form onSubmit={(e) => saveItemTrackingInfo(e, viewingOrder, i)} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                          <input
                            type="text"
                            required
                            placeholder="Carrier"
                            value={itemTracking.carrier}
                            onChange={(e) => setItemTrackingForms(prev => ({ ...prev, [trackingKey]: { ...itemTracking, carrier: e.target.value } }))}
                            className="bg-black/80 border border-white/10 rounded px-2 py-1.5 text-[10px] font-mono uppercase text-white focus:outline-none focus:border-white/30"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Tracking number"
                            value={itemTracking.number}
                            onChange={(e) => setItemTrackingForms(prev => ({ ...prev, [trackingKey]: { ...itemTracking, number: e.target.value } }))}
                            className="bg-black/80 border border-white/10 rounded px-2 py-1.5 text-[10px] font-mono uppercase text-white focus:outline-none focus:border-white/30"
                          />
                          <button type="submit" className="bg-white hover:bg-neutral-200 text-black rounded px-3 py-1.5 text-[9px] font-mono uppercase tracking-widest font-semibold cursor-pointer duration-200">
                            Save
                          </button>
                        </form>
                      </div>
                      );
                    })}
                  </div>

                  {/* Pricing summaries */}
                  <div className="border-t border-white/5 pt-3 space-y-1.5 font-mono text-[11px] uppercase tracking-wider text-white/40">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span className="text-white/80">${Number(viewingOrder.subtotal || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Shipping</span>
                      <span className="text-white/80">${Number(viewingOrder.shippingTotal || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between font-display text-white text-xs tracking-wider border-t border-white/5 pt-1.5 font-bold">
                      <span>Total</span>
                      <span className="text-sm font-semibold">${Number(viewingOrder.total || 0).toFixed(2)} CAD</span>
                    </div>
                  </div>
                </div>

              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-white/5 pt-4">
                <div className="rounded border border-white/10 bg-black/25 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">Stripe fraud / risk</span>
                    <button onClick={() => refreshStripeRisk(viewingOrder.id!)} className="px-3 py-1 rounded bg-white/5 border border-white/10 text-[9px] uppercase tracking-widest text-white/70 cursor-pointer">Refresh</button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] uppercase tracking-wider">
                    <div className="rounded bg-black/40 p-3">
                      <span className="block text-white/30">Risk Level</span>
                      <span className="text-white font-bold">{viewingOrder.stripeRiskLevel || 'Not loaded'}</span>
                    </div>
                    <div className="rounded bg-black/40 p-3">
                      <span className="block text-white/30">Risk Score</span>
                      <span className="text-white font-bold">{viewingOrder.stripeRiskScore ?? 'N/A'}</span>
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-white/45">{viewingOrder.stripeRiskReason || 'Open Refresh after payment to pull Stripe charge risk indicators.'}</p>
                </div>

              </div>

              {/* COURIER ATTACH FORM */}
              <div className="border-t border-white/5 pt-4 space-y-3">
                <span className="font-mono text-[10px] uppercase tracking-widest text-white/40 block">Whole-order tracking fallback</span>
                
                <form onSubmit={(e) => saveTrackingInfo(e, viewingOrder.id!)} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    id="tracking-carrier-input"
                    type="text"
                    required
                    placeholder="Carrier"
                    value={trackingNumberForm.carrier}
                    onChange={(e) => setTrackingNumberForm(prev => ({ ...prev, carrier: e.target.value }))}
                    className="bg-black/80 border border-white/10 rounded px-3 py-2 text-xs font-mono uppercase text-white focus:outline-none focus:border-white/30"
                  />
                  <input
                    id="tracking-number-input"
                    type="text"
                    required
                    placeholder="Tracking number"
                    value={trackingNumberForm.number}
                    onChange={(e) => setTrackingNumberForm(prev => ({ ...prev, number: e.target.value }))}
                    className="bg-black/80 border border-white/10 rounded px-3 py-2 text-xs font-mono uppercase text-white focus:outline-none focus:border-white/30"
                  />
                  <button
                    id="tracking-submit-btn"
                    type="submit"
                    className="bg-white hover:bg-neutral-200 text-black rounded px-4 py-2 text-xs font-mono uppercase tracking-widest font-semibold cursor-pointer duration-200"
                  >
                    Save tracking
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL WINDOW 4.5: ADD/EDIT DROP */}
      <AnimatePresence>
        {dropFormOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 pt-6 sm:items-center sm:p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setDropFormOpen(false)} className="absolute inset-0 bg-black/95" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-4 sm:p-6 space-y-5 sm:space-y-6 max-h-[92svh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">{editingDrop ? 'EDIT DROP COLLECTION' : 'CREATE NEW DROP'}</h3>
                <button onClick={() => setDropFormOpen(false)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <form onSubmit={saveDrop} className="space-y-4 font-mono text-xs text-white/50">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Drop Name</label>
                  <input
                    type="text"
                    required
                    name="name"
                    defaultValue={editingDrop?.name || ''}
                    placeholder="Collection name"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Slug (Hyphenated)</label>
                  <input
                    type="text"
                    required
                    name="slug"
                    defaultValue={editingDrop?.slug || ''}
                    placeholder="collection-slug"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Launch Date</label>
                    <input
                      type="date"
                      name="launchDate"
                      defaultValue={editingDrop?.launchDate || ''}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Display Status</label>
                    <select
                      name="status"
                      defaultValue={editingDrop?.status || 'active'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="active">Active (Visible)</option>
                      <option value="inactive">Inactive (Hidden)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Display Priority Status</label>
                  <select
                    name="featured"
                    defaultValue={editingDrop?.featured ? 'true' : 'false'}
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  >
                    <option value="false">Standard Drop</option>
                    <option value="true">Featured Drop (Top Banner)</option>
                  </select>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-[10px] uppercase tracking-wider text-white/40">Drop Image URL</label>
                    <label className="text-[10px] text-white hover:underline cursor-pointer flex items-center gap-1">
                      Upload File
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, 'collections', (url) => {
                          const input = document.getElementById('drop-form-image-url') as HTMLInputElement;
                          if (input) input.value = url;
                        })}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <input
                    id="drop-form-image-url"
                    type="text"
                    name="image"
                    defaultValue={editingDrop?.image || ''}
                    placeholder="Image URL"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                  <div className="mt-2">
                    <ImageRatioNote
                      title="Drop image ratio: 16:9 landscape"
                      body="Recommended upload size: 1920 x 1080 px. Drop artwork is best as a wide campaign/banner image with centered text or product focus."
                    />
                  </div>
                  {uploadingImage === 'collections' && <span className="text-[11px] text-yellow-400 block mt-1 animate-pulse">Uploading file to storage...</span>}
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Description</label>
                  <textarea
                    name="description"
                    rows={3}
                    defaultValue={editingDrop?.description || ''}
                    placeholder="Collection description"
                    className="w-full bg-black/60 border border-white/10 rounded p-3 text-white font-mono focus:border-white/30 focus:outline-none resize-none"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-xs uppercase tracking-[0.2em] font-semibold cursor-pointer duration-200"
                >
                  SAVE DROP
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL WINDOW 8.5: ADD/EDIT FAQ */}
      <AnimatePresence>
        {faqFormOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 pt-6 sm:items-center sm:p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setFaqFormOpen(false)} className="absolute inset-0 bg-black/95" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-4 sm:p-6 space-y-5 sm:space-y-6 max-h-[92svh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">{editingFaq ? 'EDIT FAQ ENTRY' : 'CREATE FAQ ENTRY'}</h3>
                <button onClick={() => setFaqFormOpen(false)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <form onSubmit={saveFaq} className="space-y-4 font-mono text-xs text-white/50">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Question</label>
                  <input
                    type="text"
                    required
                    name="question"
                    defaultValue={editingFaq?.question || ''}
                    placeholder="Question"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Sort Order (Priority)</label>
                  <input
                    type="number"
                    required
                    name="sortOrder"
                    defaultValue={editingFaq?.sortOrder ?? 0}
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider mb-1 text-white/40">Answer</label>
                  <textarea
                    required
                    name="answer"
                    rows={4}
                    defaultValue={editingFaq?.answer || ''}
                    placeholder="Answer"
                    className="w-full bg-black/60 border border-white/10 rounded p-3 text-white font-mono focus:border-white/30 focus:outline-none resize-none"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-xs uppercase tracking-[0.2em] font-semibold cursor-pointer duration-200"
                >
                  SAVE FAQ ENTRY
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SYSTEM CONFIRMATION OVERLAY (SANDBOX COMPATIBLE) */}
      <AnimatePresence>
        {confirmModal?.isOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 0.8 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setConfirmModal(prev => prev ? { ...prev, isOpen: false } : null)} 
              className="absolute inset-0 bg-black/90 pointer-events-auto" 
            />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="bg-[#0c0c0c] border border-white/10 w-full max-w-sm rounded overflow-hidden shadow-2xl z-50 p-6 flex flex-col gap-4 font-mono relative"
            >
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded bg-red-500/10 flex items-center justify-center text-red-500 border border-red-500/20">
                  <AlertCircle className="h-4 w-4" />
                </div>
                <h3 className="text-xs uppercase tracking-[0.2em] font-bold text-white">
                  {confirmModal.title}
                </h3>
              </div>

              <p className="text-[11px] text-white/50 leading-relaxed uppercase tracking-wider">
                {confirmModal.message}
              </p>

              <div className="flex items-center justify-end gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setConfirmModal(prev => prev ? { ...prev, isOpen: false } : null)}
                  className="px-4 py-2 rounded text-[10px] uppercase tracking-widest text-white/40 hover:text-white bg-white/5 hover:bg-white/10 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const action = confirmModal.onConfirm;
                    setConfirmModal(null);
                    await action();
                  }}
                  className="px-4 py-2 rounded text-[10px] uppercase tracking-widest bg-red-600 hover:bg-red-500 text-white transition cursor-pointer font-bold"
                >
                  {confirmModal.actionLabel}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
  
