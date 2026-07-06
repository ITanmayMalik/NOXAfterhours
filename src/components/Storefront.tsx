import React, { Suspense, lazy, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useScroll, useTransform } from 'motion/react';
import { ShoppingBag, ChevronRight, ChevronDown, X, Plus, Minus, Check, ArrowRight, Mail, ShieldCheck, MapPin, AlertCircle, Heart, ChevronLeft, User as UserIcon, Truck, Clock3, Instagram, Star } from 'lucide-react';
import { db } from '../lib/firebase';
import type { User as FirebaseUser } from 'firebase/auth';
import { collection, onSnapshot, doc, setDoc, serverTimestamp, query, where, getDoc } from 'firebase/firestore';
import { Product, Category, Collection } from '../types';
import { navigateTo } from '../lib/navigation';
import { getApiUrl, getAppCheckHeaders } from '../lib/api';
import { useCurrency } from '../lib/currency';
import { getTotalStock, getVariantStock, isLowStock, isPreorderProduct, variantKey } from '../lib/productVariants';
import { SHIPPING_RATE_LABEL } from '../lib/shipping';

// Import our custom modular sub-components
import Navbar from './Navbar';
import ProductCard from './ProductCard';
import CartDrawer, { CartItem } from './CartDrawer';
import SEO from './SEO';
import {
  CheckoutPageSkeleton,
  StorefrontPageSkeleton,
  SkeletonBlock
} from './SkeletonLoaders';

const CheckoutPage = lazy(() => import('./CheckoutPage'));
const CustomerAccount = lazy(() => import('./CustomerAccount'));
const ProductReviews = lazy(() => import('./ProductReviews'));
const GiftCardPurchasePage = lazy(() => import('./GiftCardPurchasePage'));

interface HomeReview {
  id: string;
  productId?: string;
  productName?: string;
  productSlug?: string;
  userName?: string;
  rating: number;
  comment?: string;
  verifiedBuyer?: boolean;
  createdAt?: any;
}

// Default dynamic categories when database is empty
const BOOTSTRAP_CATEGORIES: Category[] = [
  {
    id: 'hoodies',
    name: 'Hoodies',
    slug: 'hoodies',
    description: 'Premium NOX Afterhours hoodies and heavyweight layers.',
    image: '',
    status: 'active',
    sortOrder: 1,
    createdAt: null,
    updatedAt: null
  },
  {
    id: 't-shirts',
    name: 'T-Shirts',
    slug: 't-shirts',
    description: 'Everyday NOX Afterhours graphic and essential tees.',
    image: '',
    status: 'active',
    sortOrder: 2,
    createdAt: null,
    updatedAt: null
  },
  {
    id: 'pants',
    name: 'Pants',
    slug: 'pants',
    description: 'Streetwear pants, sweats, and bottoms.',
    image: '',
    status: 'active',
    sortOrder: 3,
    createdAt: null,
    updatedAt: null
  },
  {
    id: 'activewear',
    name: 'Activewear',
    slug: 'activewear',
    description: 'Performance-inspired activewear and training pieces.',
    image: '',
    status: 'active',
    sortOrder: 4,
    createdAt: null,
    updatedAt: null
  },
  {
    id: 'accessories',
    name: 'Accessories',
    slug: 'accessories',
    description: 'Finishing pieces, hats, bags, and NOX Afterhours essentials.',
    image: '',
    status: 'active',
    sortOrder: 5,
    createdAt: null,
    updatedAt: null
  }
];

const BOOTSTRAP_COLLECTIONS: Collection[] = [];

const CATEGORY_SEO_COPY: Record<string, { title: string; description: string; keywords: string }> = {
  hoodies: {
    title: 'Hoodies | NOX AFTERHOURS',
    description: 'Shop heavyweight hoodies and limited streetwear layers from NOX AFTERHOURS, an independent Calgary, Alberta clothing brand.',
    keywords: 'NOX hoodies, Calgary streetwear hoodies, Alberta streetwear, heavyweight hoodies Canada'
  },
  't-shirts': {
    title: 'T-Shirts | NOX AFTERHOURS',
    description: 'Shop NOX AFTERHOURS graphic T-shirts and everyday streetwear tees designed in Calgary, Alberta.',
    keywords: 'NOX t-shirts, Calgary streetwear tees, Alberta clothing, graphic tees Canada'
  },
  pants: {
    title: 'Pants | NOX AFTERHOURS',
    description: 'Shop NOX AFTERHOURS streetwear pants, sweats, cargos, and relaxed bottoms from Alberta, Canada.',
    keywords: 'NOX pants, Calgary streetwear pants, Alberta streetwear, cargo pants Canada'
  },
  activewear: {
    title: 'Activewear | NOX AFTERHOURS',
    description: 'Shop performance-inspired NOX AFTERHOURS activewear and training layers designed in Calgary, Alberta.',
    keywords: 'NOX activewear, Calgary activewear, Alberta activewear, Canadian activewear brand'
  },
  accessories: {
    title: 'Accessories | NOX AFTERHOURS',
    description: 'Shop NOX AFTERHOURS hats, bags, and limited streetwear accessories from Calgary, Alberta.',
    keywords: 'NOX accessories, Calgary streetwear accessories, Alberta clothing brand, hats and bags Canada'
  }
};

const DEFAULT_FAQS = [
  { id: 'faq-shipping-time', question: 'When will my order ship?', answer: 'Orders usually process within 3 to 5 business days after payment is received. Delivery timing depends on the carrier, destination, customs, weather, and high-volume periods. Tracking is emailed when it is available.' },
  { id: 'faq-shipping-cost', question: 'How much is shipping?', answer: 'Canada and US orders ship at $15.00 CAD for each new product, plus $5.00 CAD for each duplicate item of that product. Orders outside Canada and the US ship at $20.00 CAD for each new product, plus $7.50 CAD for each duplicate item.' },
  { id: 'faq-account-checkout', question: 'Do I need an account to checkout?', answer: 'Yes. Customers must create or sign in to an account before checkout so order history, saved address details, and checkout updates can be connected to the right customer profile.' },
  { id: 'faq-size-color', question: 'Do I need to choose a size and color before adding to cart?', answer: 'Yes. If a product has size or color options, you must select the available size and color before adding it to your cart. If an option is unavailable, it may be sold out or not offered for that item.' },
  { id: 'faq-returns', question: 'Can I return or exchange an item?', answer: 'Return requests must be submitted within 14 days of delivery. Standard refunds are reviewed only for confirmed defective items, incorrect items, or the wrong size sent by NOX. Afterhours. Customer-choice returns are not standard eligible unless required by law. Discretionary exceptions may be credited as a NOX. Afterhours store gift card or store credit, not refunded to the original payment method unless required by law.' },
  { id: 'faq-restocks', question: 'Will sold-out products restock?', answer: 'Many NOX. Afterhours pieces are limited drops and may not restock after they sell out. If a restock alert or waitlist is available, use it to register interest.' },
  { id: 'faq-taxes', question: 'How are taxes and duties calculated?', answer: 'Canadian sales tax is calculated from the shipping address when it is provided. International orders may be zero-rated for Canadian sales tax, but customs duties, import fees, or local taxes may be charged by the destination country.' },
  { id: 'faq-address', question: 'Can I change my shipping address after ordering?', answer: 'Contact info@noxafterhours.com as soon as possible. Address changes are not guaranteed once an order has entered processing or has been handed to the carrier.' },
  { id: 'faq-secure-checkout', question: 'Is checkout secure?', answer: 'Yes. Payments are processed through Stripe. NOX. Afterhours does not store or see full credit card numbers.' },
  { id: 'faq-contact', question: 'Who do I contact for order help?', answer: 'Email info@noxafterhours.com with your order number, account email, and a short description of the issue so support can review it faster.' }
];

const homeReveal = {
  hidden: { opacity: 0, y: 42, filter: 'blur(10px)' },
  visible: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: { duration: 0.8, ease: [0.22, 1, 0.36, 1] }
  }
};

const homeStagger = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.08
    }
  }
};

const homeCardReveal = {
  hidden: { opacity: 0, y: 34, scale: 0.96 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.65, ease: [0.22, 1, 0.36, 1] }
  }
};



export default function Storefront() {
  const { currency, formatCurrency } = useCurrency();
  const { scrollYProgress } = useScroll();
  const heroBackdropY = useTransform(scrollYProgress, [0, 0.28], [0, 110]);
  const heroBackdropScale = useTransform(scrollYProgress, [0, 0.28], [1.04, 1.14]);
  const heroContentY = useTransform(scrollYProgress, [0, 0.22], [0, -42]);
  const heroContentOpacity = useTransform(scrollYProgress, [0, 0.18], [1, 0.2]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [faqs, setFaqs] = useState<any[]>([]);
  const [homeReviews, setHomeReviews] = useState<HomeReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkoutCustomer, setCheckoutCustomer] = useState<FirebaseUser | null>(null);
  const [checkoutAuthReady, setCheckoutAuthReady] = useState(false);
  const [checkoutAccountPromptOpen, setCheckoutAccountPromptOpen] = useState(false);
  const consumeRecentOrderConfirmation = (orderNumber: string) => {
    try {
      const raw = window.sessionStorage.getItem('nox_recent_order_confirmation');
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      const storedOrderNumber = String(parsed?.orderNumber || '').trim();
      const createdAt = Number(parsed?.createdAt || 0);
      const isFresh = Number.isFinite(createdAt) && Date.now() - createdAt < 15 * 60 * 1000;
      if (storedOrderNumber !== orderNumber || !isFresh) return false;
      window.sessionStorage.removeItem('nox_recent_order_confirmation');
      return true;
    } catch {
      window.sessionStorage.removeItem('nox_recent_order_confirmation');
      return false;
    }
  };
  const [loadHomeCategoryImages, setLoadHomeCategoryImages] = useState(false);

  // Newsletter State
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error'; message: string }>({ type: 'idle', message: '' });

  const handleNewsletterSubmit = async () => {
    if (!newsletterEmail) return;
    setNewsletterStatus({ type: 'loading', message: '' });
    const email = newsletterEmail.toLowerCase().trim();
    
    try {
      const docRef = doc(db, 'Newsletter', email);
      await setDoc(docRef, {
        email,
        createdAt: serverTimestamp(),
      });
      setNewsletterStatus({ type: 'success', message: 'Subscribed successfully!' });
      setNewsletterEmail('');
    } catch (err) {
      if (String((err as any)?.code || '').includes('permission-denied')) {
        setNewsletterStatus({ type: 'success', message: 'If this email is already saved, you are still subscribed.' });
        setNewsletterEmail('');
        return;
      }
      console.error("Newsletter error:", err);
      setNewsletterStatus({ type: 'error', message: 'Failed to subscribe.' });
    }
  };

  // Contact Form State
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactReason, setContactReason] = useState('');
  const [contactWebsite, setContactWebsite] = useState('');
  const [contactStatus, setContactStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error'; message: string }>({ type: 'idle', message: '' });
  const [giftCardNumber, setGiftCardNumber] = useState('');
  const [giftCardPin, setGiftCardPin] = useState('');
  const [giftCardStatus, setGiftCardStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error'; message: string }>({ type: 'idle', message: '' });

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactStatus({ type: 'loading', message: '' });
    if (contactWebsite.trim()) {
      setContactStatus({ type: 'success', message: 'Message sent successfully. We will be in touch.' });
      return;
    }

    try {
      const web3FormsAccessKey = ((import.meta as any).env || {}).VITE_WEB3FORMS_ACCESS_KEY || '';
      if (!web3FormsAccessKey) {
        throw new Error('Contact form is not configured. Add VITE_WEB3FORMS_ACCESS_KEY in Hostinger environment variables.');
      }

      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({
          access_key: web3FormsAccessKey,
          name: contactName,
          email: contactEmail,
          message: contactReason,
          subject: 'New Contact Request: NOX AFTERHOURS',
          from_name: 'NOX. Afterhours Contact Form',
          replyto: contactEmail,
          botcheck: false
        })
      });

      const result = await response.json().catch(() => ({}));
      if (response.ok && result.success) {
        setContactStatus({ type: 'success', message: 'Message sent successfully. We will be in touch.' });
        setContactName('');
        setContactEmail('');
        setContactReason('');
      } else {
        setContactStatus({ type: 'error', message: result.error || result.message || result?.body?.message || `Web3Forms returned HTTP ${response.status}.` });
      }
    } catch (error) {
      console.error('Contact form error:', error);
      setContactStatus({ type: 'error', message: error instanceof Error ? error.message : 'A network error occurred. Please try again later.' });
    }
  };

  const handleGiftCardBalanceCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setGiftCardStatus({ type: 'loading', message: '' });
    try {
      const appCheckHeaders = await getAppCheckHeaders();
      const response = await fetch(getApiUrl('/api/gift-card/balance'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...appCheckHeaders },
        body: JSON.stringify({ cardNumber: giftCardNumber, pin: giftCardPin })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Gift card balance could not be checked.');
      setGiftCardStatus({
        type: 'success',
        message: `Card ending ${data.cardLast4} has $${Number(data.balance || 0).toFixed(2)} CAD remaining. Status: ${String(data.status || '').toUpperCase()}. Expires: ${data.expiresAt || 'N/A'}.`
      });
    } catch (err: any) {
      setGiftCardStatus({ type: 'error', message: err.message || 'Gift card balance could not be checked.' });
    }
  };



  // Real-path router system
  const [currentPath, setCurrentPath] = useState(window.location.pathname);

  useEffect(() => {
    const checkAdminRedirect = () => {
      const hostname = window.location.hostname;
      const isMainProdDomain = hostname === 'noxafterhours.com' || hostname === 'www.noxafterhours.com';
      if (isMainProdDomain && (window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/') || window.location.hash === '#admin')) {
        window.location.href = 'https://admin.noxafterhours.com';
      }
    };
    checkAdminRedirect();
    window.addEventListener('hashchange', checkAdminRedirect);
    return () => window.removeEventListener('hashchange', checkAdminRedirect);
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [currentPath]);

  useEffect(() => {
    const reviewQuery = query(collection(db, 'reviews'));
    const unsubscribe = onSnapshot(reviewQuery, (snapshot) => {
      const items: HomeReview[] = [];
      snapshot.forEach((reviewDoc) => {
        const data = reviewDoc.data();
        const rating = Number(data.rating || 0);
        if (!Number.isFinite(rating) || rating <= 0) return;
        items.push({
          id: reviewDoc.id,
          productId: String(data.productId || ''),
          productName: String(data.productName || 'NOX. Afterhours Piece'),
          productSlug: String(data.productSlug || data.productId || ''),
          userName: String(data.userName || data.customerName || 'Verified buyer'),
          rating,
          comment: String(data.comment || ''),
          verifiedBuyer: data.verifiedBuyer === true,
          createdAt: data.createdAt
        });
      });
      items.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setHomeReviews(items);
    }, (error) => {
      console.error('Home reviews subscription error:', error);
      setHomeReviews([]);
    });

    return unsubscribe;
  }, []);

  // Derive active view from URL path
  const getDerivedViewFromPath = (path: string): string => {
    const parts = path.split('/').filter(Boolean);
    if (parts.length === 0) return 'home';
    const first = parts[0];
    if (first === 'shop') return 'shop';
    if (first === 'sale') return 'shop-sale';
    if (first === 'account') return 'account';
    if (first === 'product') return 'product-detail';
    if (first === 'category' && parts[1]) return `category-${parts[1]}`;
    if (first === 'collections') {
      if (parts[1]) return `drop-${parts[1]}`;
      return 'collections';
    }
    if (first === 'cart') return 'cart';
    if (first === 'wishlist') return 'wishlist';
    if (first === 'checkout') return 'checkout';
    if (first === 'order-confirmation') return 'order-confirmation';
    if (first === 'contact') return 'contact';
    if (first === 'gift-cards') return 'gift-cards';
    if (first === 'gift-card-balance') return 'gift-card-balance';
    if (first === 'faq') return 'faq';
    if (first === 'shipping-policy') return 'shipping-policy';
    if (first === 'refund-policy') return 'refund-policy';
    if (first === 'privacy-policy') return 'privacy-policy';
    if (first === 'terms-of-service') return 'terms-of-service';
    if (first === 'cookie-notice') return 'cookie-notice';
    return 'home';
  };

  const currentView = getDerivedViewFromPath(currentPath);

  useEffect(() => {
    if (currentView !== 'home') {
      setLoadHomeCategoryImages(true);
      return;
    }
    if (loading) return;

    setLoadHomeCategoryImages(false);
    const grid = document.getElementById('home-categories-grid');
    if (!grid || !('IntersectionObserver' in window)) {
      const fallbackTimer = window.setTimeout(() => setLoadHomeCategoryImages(true), 10000);
      return () => window.clearTimeout(fallbackTimer);
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) {
        setLoadHomeCategoryImages(true);
        observer.disconnect();
      }
    }, { rootMargin: '250px 0px' });

    observer.observe(grid);
    return () => observer.disconnect();
  }, [currentView, categories.length, loading]);

  // Backward compatible dispatcher for click buttons inside old subcomponents
  const setView = (view: string) => {
    if (view === 'home') navigateTo('/');
    else if (view === 'shop') navigateTo('/shop');
    else if (view === 'collections') navigateTo('/collections');
    else if (view === 'contact') navigateTo('/contact');
    else if (view === 'gift-cards') navigateTo('/gift-cards');
    else if (view === 'gift-card-balance') navigateTo('/gift-card-balance');
    else if (view === 'checkout') navigateTo('/checkout');
    else if (view === 'cart') navigateTo('/cart');
    else if (view === 'wishlist') navigateTo('/wishlist');
    else if (view === 'shop-sale') navigateTo('/sale');
    else if (view === 'account') navigateTo('/account');
    else if (view === 'shipping-policy') navigateTo('/shipping-policy');
    else if (view === 'refund-policy') navigateTo('/refund-policy');
    else if (view === 'privacy-policy') navigateTo('/privacy-policy');
    else if (view === 'terms-of-service') navigateTo('/terms-of-service');
    else if (view === 'cookie-notice') navigateTo('/cookie-notice');
    else if (view === 'faq') navigateTo('/faq');
    else if (view.startsWith('category-')) {
      navigateTo(`/category/${view.replace('category-', '')}`);
    } else if (view.startsWith('drop-')) {
      navigateTo(`/collections/${view.replace('drop-', '')}`);
    } else {
      navigateTo('/');
    }
  };

  // Filters for Shop Page
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterDrop, setFilterDrop] = useState<string>('all');
  const [filterPriceRange, setFilterPriceRange] = useState<number>(300);
  const [filterStatus, setFilterStatus] = useState<string>('all'); // 'all', 'featured', 'sale', 'new'
  const [sortBy, setSortBy] = useState<string>('newest'); // 'newest', 'price-low', 'price-high', 'best-seller', 'drop-name'
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [recentlyViewed, setRecentlyViewed] = useState<Array<{ id: string; viewedAt: number }>>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('nox_recently_viewed_products') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Cart operations
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [cartSyncUser, setCartSyncUser] = useState<FirebaseUser | null>(null);
  const customerCartLoadedRef = useRef(false);
  const applyingRemoteCartRef = useRef(false);
  const lastSavedCartSnapshotRef = useRef('');
  const orderJustPlacedRef = useRef(false);

  const parseSavedCart = (value: string | null): CartItem[] => {
    if (!value) return [];
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Failed to parse saved cart data:', e);
      return [];
    }
  };

  const parseSavedWishlist = (value: string | null): string[] => {
    if (!value) return [];
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : [];
    } catch (e) {
      console.error('Failed to parse saved wishlist data:', e);
      return [];
    }
  };

  const mergeCartItems = (base: CartItem[], extra: CartItem[], mode: 'sum' | 'max' = 'sum'): CartItem[] => {
    const map = new Map<string, CartItem>();
    const keyForItem = (item: CartItem) => `${item.product?.id || 'unknown'}::${item.size}::${item.color}`;

    const addItem = (item: CartItem) => {
      if (!item.product?.id) return;
      const key = keyForItem(item);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { ...item });
        return;
      }
      const maxInv = getVariantStock(item.product) || getVariantStock(existing.product) || 99;
      existing.quantity = Math.min(
        mode === 'max' ? Math.max(existing.quantity, item.quantity) : existing.quantity + item.quantity,
        maxInv
      );
    };

    base.forEach(addItem);
    extra.forEach(addItem);
    return Array.from(map.values());
  };

  const getCartSyncSnapshot = (nextCart: CartItem[], nextWishlistIds: string[]) => JSON.stringify({
    cart: nextCart.map(item => ({
      productId: item.product?.id || '',
      size: item.size || '',
      color: item.color || '',
      quantity: Number(item.quantity || 0)
    })).sort((a, b) => `${a.productId}-${a.size}-${a.color}`.localeCompare(`${b.productId}-${b.size}-${b.color}`)),
    wishlistIds: [...nextWishlistIds].sort()
  });

  const saveCustomerCartAndWishlist = async (customerId: string, nextCart: CartItem[], nextWishlistIds: string[], customerEmail = '') => {
    if (!customerId) return;
    try {
      const customerRef = doc(db, 'customers', customerId);
      const customerSnap = await getDoc(customerRef).catch(() => null);
      await setDoc(customerRef, {
        ...(customerEmail ? { email: customerEmail.toLowerCase().trim() } : {}),
        savedCart: nextCart,
        wishlistIds: nextWishlistIds,
        ...(customerSnap?.exists() ? {} : { createdAt: serverTimestamp() }),
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (error) {
      console.error('Failed to save customer cart/wishlist:', error);
    }
  };

  const clearCartAfterOrder = () => {
    orderJustPlacedRef.current = true;
    setCart([]);
    setCartOpen(false);
    localStorage.removeItem('nox_cart_list');
    lastSavedCartSnapshotRef.current = getCartSyncSnapshot([], wishlistIds);
    if (cartSyncUser) {
      saveCustomerCartAndWishlist(cartSyncUser.uid, [], wishlistIds, cartSyncUser.email || '');
    }
  };

  // Product selection state
  const [chosenSize, setChosenSize] = useState('');
  const [chosenColor, setChosenColor] = useState('');
  const [chosenQuantity, setChosenQuantity] = useState(1);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [quickViewMode, setQuickViewMode] = useState<'view' | 'add'>('view');
  const [quickViewSize, setQuickViewSize] = useState('');
  const [quickViewColor, setQuickViewColor] = useState('');
  const [quickViewImageIndex, setQuickViewImageIndex] = useState(0);
  const [zoomImage, setZoomImage] = useState<{ src: string; alt: string } | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomOffset, setZoomOffset] = useState({ x: 0, y: 0 });
  const [zoomMouseDragging, setZoomMouseDragging] = useState(false);
  const [cookieConsent, setCookieConsent] = useState(() => localStorage.getItem('nox_cookie_consent') === 'accepted');
  const [helpfulPagesOpen, setHelpfulPagesOpen] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const galleryTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const gallerySwipePreventClickRef = useRef(false);
  const zoomMouseRef = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const zoomTouchRef = useRef<{
    mode: 'pinch' | 'pan';
    distance?: number;
    scale: number;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const clampZoomScale = (scale: number) => Math.min(4, Math.max(1, scale));

  useEffect(() => {
    if (!zoomImage) return;
    const scrollY = window.scrollY;
    const previousBodyPosition = document.body.style.position;
    const previousBodyTop = document.body.style.top;
    const previousBodyLeft = document.body.style.left;
    const previousBodyRight = document.body.style.right;
    const previousBodyWidth = document.body.style.width;
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    const previousRootOverscroll = document.documentElement.style.overscrollBehavior;
    const preventDocumentScroll = (event: WheelEvent | TouchEvent) => {
      event.preventDefault();
    };

    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    window.addEventListener('wheel', preventDocumentScroll, { passive: false });
    window.addEventListener('touchmove', preventDocumentScroll, { passive: false });

    return () => {
      window.removeEventListener('wheel', preventDocumentScroll);
      window.removeEventListener('touchmove', preventDocumentScroll);
      document.body.style.position = previousBodyPosition;
      document.body.style.top = previousBodyTop;
      document.body.style.left = previousBodyLeft;
      document.body.style.right = previousBodyRight;
      document.body.style.width = previousBodyWidth;
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
      document.documentElement.style.overscrollBehavior = previousRootOverscroll;
      window.scrollTo(0, scrollY);
    };
  }, [zoomImage]);

  const handleGalleryTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches[0];
    galleryTouchStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const handleGalleryTouchEnd = (
    event: React.TouchEvent,
    showPrevious: () => void,
    showNext: () => void
  ) => {
    const start = galleryTouchStartRef.current;
    const touch = event.changedTouches[0];
    galleryTouchStartRef.current = null;
    if (!start || !touch) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) < 45 || Math.abs(deltaX) < Math.abs(deltaY) * 1.3) return;

    gallerySwipePreventClickRef.current = true;
    if (deltaX > 0) {
      showPrevious();
    } else {
      showNext();
    }
    window.setTimeout(() => {
      gallerySwipePreventClickRef.current = false;
    }, 250);
  };

  const openZoomImage = (src: string, alt: string) => {
    if (gallerySwipePreventClickRef.current) return;
    setZoomScale(1);
    setZoomOffset({ x: 0, y: 0 });
    setZoomImage({ src, alt });
  };

  const closeZoomImage = () => {
    setZoomImage(null);
    setZoomScale(1);
    setZoomOffset({ x: 0, y: 0 });
    setZoomMouseDragging(false);
    zoomMouseRef.current = null;
    zoomTouchRef.current = null;
  };

  const getTouchMidpoint = (firstTouch: React.Touch, secondTouch: React.Touch) => ({
    x: (firstTouch.clientX + secondTouch.clientX) / 2,
    y: (firstTouch.clientY + secondTouch.clientY) / 2
  });

  const getTouchDistance = (firstTouch: React.Touch, secondTouch: React.Touch) => (
    Math.hypot(
      secondTouch.clientX - firstTouch.clientX,
      secondTouch.clientY - firstTouch.clientY
    )
  );

  const handleZoomTouchStart = (event: React.TouchEvent) => {
    if (event.touches.length === 2) {
      const firstTouch = event.touches[0];
      const secondTouch = event.touches[1];
      const midpoint = getTouchMidpoint(firstTouch, secondTouch);
      zoomTouchRef.current = {
        mode: 'pinch',
        distance: getTouchDistance(firstTouch, secondTouch),
        scale: zoomScale,
        x: midpoint.x,
        y: midpoint.y,
        offsetX: zoomOffset.x,
        offsetY: zoomOffset.y
      };
      return;
    }

    const touch = event.touches[0];
    if (touch && zoomScale > 1) {
      zoomTouchRef.current = {
        mode: 'pan',
        scale: zoomScale,
        x: touch.clientX,
        y: touch.clientY,
        offsetX: zoomOffset.x,
        offsetY: zoomOffset.y
      };
    }
  };

  const handleZoomTouchMove = (event: React.TouchEvent) => {
    const zoomTouch = zoomTouchRef.current;
    if (!zoomTouch) return;
    event.preventDefault();

    if (zoomTouch.mode === 'pinch' && event.touches.length === 2 && zoomTouch.distance) {
      const firstTouch = event.touches[0];
      const secondTouch = event.touches[1];
      const midpoint = getTouchMidpoint(firstTouch, secondTouch);
      const nextScale = clampZoomScale(zoomTouch.scale * (getTouchDistance(firstTouch, secondTouch) / zoomTouch.distance));
      setZoomScale(nextScale);
      setZoomOffset({
        x: zoomTouch.offsetX + (midpoint.x - zoomTouch.x),
        y: zoomTouch.offsetY + (midpoint.y - zoomTouch.y)
      });
      return;
    }

    if (zoomTouch.mode === 'pan' && event.touches.length === 1 && zoomScale > 1) {
      const touch = event.touches[0];
      setZoomOffset({
        x: zoomTouch.offsetX + (touch.clientX - zoomTouch.x),
        y: zoomTouch.offsetY + (touch.clientY - zoomTouch.y)
      });
    }
  };

  const handleZoomTouchEnd = () => {
    zoomTouchRef.current = null;
    setZoomScale((current) => {
      if (current <= 1.02) {
        setZoomOffset({ x: 0, y: 0 });
        return 1;
      }
      return current;
    });
  };

  const handleZoomWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const pointX = event.clientX - rect.left - rect.width / 2;
    const pointY = event.clientY - rect.top - rect.height / 2;
    const nextScale = clampZoomScale(zoomScale + (event.deltaY < 0 ? 0.22 : -0.22));

    if (nextScale <= 1.02) {
      setZoomScale(1);
      setZoomOffset({ x: 0, y: 0 });
      return;
    }

    setZoomOffset({
      x: zoomOffset.x + pointX * (zoomScale - nextScale),
      y: zoomOffset.y + pointY * (zoomScale - nextScale)
    });
    setZoomScale(nextScale);
  };

  const handleZoomMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || zoomScale <= 1) return;
    event.preventDefault();
    zoomMouseRef.current = {
      x: event.clientX,
      y: event.clientY,
      offsetX: zoomOffset.x,
      offsetY: zoomOffset.y
    };
    setZoomMouseDragging(true);
  };

  const handleZoomMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    const start = zoomMouseRef.current;
    if (!start) return;
    event.preventDefault();
    setZoomOffset({
      x: start.offsetX + (event.clientX - start.x),
      y: start.offsetY + (event.clientY - start.y)
    });
  };

  const handleZoomMouseEnd = () => {
    zoomMouseRef.current = null;
    setZoomMouseDragging(false);
  };

  const scrollProductRail = (railId: string, direction: -1 | 1) => {
    const rail = document.getElementById(railId);
    if (!rail) return;
    rail.scrollBy({
      left: direction * rail.clientWidth * 0.86,
      behavior: 'smooth'
    });
  };

  const resolveCheckoutCustomer = async () => {
    const [{ onAuthStateChanged }, { getFirebaseAuth: getAuthInstance }] = await Promise.all([
      import('firebase/auth'),
      import('../lib/firebaseAuth')
    ]);
    const auth = getAuthInstance();
    if (auth.currentUser) return auth.currentUser;

    return new Promise<FirebaseUser | null>((resolve) => {
      const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
        unsubscribe();
        resolve(currentUser);
      });
    });
  };

  const requestCheckout = async () => {
    setCheckoutAuthReady(false);
    const currentCustomer = await resolveCheckoutCustomer();
    setCheckoutCustomer(currentCustomer);
    setCheckoutAuthReady(true);

    if (currentCustomer) {
      setCartOpen(false);
      setCheckoutAccountPromptOpen(false);
      setView('checkout');
      return;
    }

    setCartOpen(false);
    setCheckoutAccountPromptOpen(true);
  };

  useEffect(() => {
    if (currentView !== 'checkout' && currentView !== 'order-confirmation') return;
    let active = true;
    setCheckoutAuthReady(false);

    resolveCheckoutCustomer().then((currentCustomer) => {
      if (!active) return;
      setCheckoutCustomer(currentCustomer);
      setCheckoutAuthReady(true);
    }).catch((error) => {
      console.error('Checkout auth check failed:', error);
      if (!active) return;
      setCheckoutCustomer(null);
      setCheckoutAuthReady(true);
    });

    return () => {
      active = false;
    };
  }, [currentView]);

  // Success signals redirect from Stripe
  const [stripeSuccessOrderNum, setStripeSuccessOrderNum] = useState<string | null>(null);
  const [verifyingSession, setVerifyingSession] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [orderConfirmationReady, setOrderConfirmationReady] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentIntentId = params.get('payment_intent');
    const path = window.location.pathname;

    if ((path === '/order-confirmation' || path.startsWith('/order-confirmation/')) && paymentIntentId) {
      if (!checkoutAuthReady) return;
      if (!checkoutCustomer) {
        setVerificationError('Sign in to verify this payment and attach it to your order history.');
        return;
      }

      setVerifyingSession(true);
      setVerificationError(null);

      checkoutCustomer.getIdToken()
        .then(async (idToken) => fetch(getApiUrl('/api/checkout/verify-payment-intent'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`,
            ...(await getAppCheckHeaders())
          },
          body: JSON.stringify({ paymentIntentId })
        }))
        .then(async (res) => {
          const text = await res.text();
          const data = JSON.parse(text);
          if (!res.ok) {
            throw new Error(data.error || 'Failed to verify embedded payment.');
          }
          const verifiedOrderNumber = String(data.order?.orderNumber || '').trim();
          if (!verifiedOrderNumber) {
            throw new Error('Payment was verified, but no order number was returned.');
          }
          setStripeSuccessOrderNum(verifiedOrderNumber);
          setOrderConfirmationReady(true);
          clearCartAfterOrder();
          window.history.replaceState({}, document.title, window.location.pathname);
        })
        .catch((err) => {
          console.error('PaymentIntent verification failed:', err);
          setVerificationError(err.message || 'Payment verification failed.');
        })
        .finally(() => {
          setVerifyingSession(false);
        });
    }
  }, [currentPath, checkoutAuthReady, checkoutCustomer]);

  // Load cart from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('nox_cart_list');
    if (saved) {
      try {
        setCart(JSON.parse(saved));
      } catch (e) {
        console.error('Failed to parse cart storage:', e);
      }
    }

    const savedWishlist = localStorage.getItem('nox_wishlist_ids');
    if (savedWishlist) {
      try {
        setWishlistIds(JSON.parse(savedWishlist));
      } catch (e) {
        console.error('Failed to parse wishlist storage:', e);
      }
    }

    // Check query params for stripe redirects: ?payment_success=true&order_id=...
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment_success') === 'true' && params.get('order_id')) {
      const oid = String(params.get('order_id') || '').trim();
      if (!oid) return;
      if (!consumeRecentOrderConfirmation(oid)) {
        window.history.replaceState({}, document.title, window.location.pathname);
        return;
      }
      setStripeSuccessOrderNum(oid);
      setOrderConfirmationReady(true);
      clearCartAfterOrder();
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  useEffect(() => {
    let unsubscribeAuth: (() => void) | undefined;
    let active = true;
    let timer = 0;

    const startAuthSync = () => {
      Promise.all([
        import('firebase/auth'),
        import('../lib/firebaseAuth')
      ]).then(([{ onAuthStateChanged }, { getFirebaseAuth: getAuthInstance }]) => {
        if (!active) return;
        unsubscribeAuth = onAuthStateChanged(getAuthInstance(), (currentUser) => {
          setCartSyncUser(currentUser);
          if (currentView === 'checkout' || currentView === 'order-confirmation') {
            setCheckoutCustomer(currentUser);
            setCheckoutAuthReady(true);
          }
        });
      }).catch((error) => {
        console.error('Cart sync auth listener failed:', error);
        setCartSyncUser(null);
      });
    };

    if (currentView === 'checkout' || currentView === 'order-confirmation') {
      startAuthSync();
    } else {
      timer = window.setTimeout(startAuthSync, 4000);
    }

    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
      unsubscribeAuth?.();
    };
  }, [currentView]);

  useEffect(() => {
    if (!cartSyncUser) {
      customerCartLoadedRef.current = false;
      lastSavedCartSnapshotRef.current = '';
      return;
    }

    const savedLocalCart = parseSavedCart(localStorage.getItem('nox_cart_list'));
    const savedLocalWishlist = parseSavedWishlist(localStorage.getItem('nox_wishlist_ids'));
    let isFirstSnapshot = true;

    const unsubscribeCustomer = onSnapshot(doc(db, 'customers', cartSyncUser.uid), (customerDoc) => {
      const remoteData = customerDoc.exists() ? customerDoc.data() : {};
      const remoteCart = Array.isArray(remoteData?.savedCart) ? remoteData.savedCart as CartItem[] : [];
      const remoteWishlist = Array.isArray(remoteData?.wishlistIds) ? remoteData.wishlistIds as string[] : [];
      const nextCart = isFirstSnapshot && orderJustPlacedRef.current ? [] : isFirstSnapshot ? mergeCartItems(remoteCart, savedLocalCart, 'max') : remoteCart;
      const nextWishlist = isFirstSnapshot ? Array.from(new Set([...remoteWishlist, ...savedLocalWishlist])) : remoteWishlist;
      const nextSnapshot = getCartSyncSnapshot(nextCart, nextWishlist);
      const remoteSnapshot = getCartSyncSnapshot(remoteCart, remoteWishlist);

      applyingRemoteCartRef.current = true;
      setCart(nextCart);
      setWishlistIds(nextWishlist);
      localStorage.setItem('nox_cart_list', JSON.stringify(nextCart));
      localStorage.setItem('nox_wishlist_ids', JSON.stringify(nextWishlist));
      lastSavedCartSnapshotRef.current = nextSnapshot;
      customerCartLoadedRef.current = true;
      window.setTimeout(() => {
        applyingRemoteCartRef.current = false;
      }, 0);

      if (isFirstSnapshot && nextSnapshot !== remoteSnapshot) {
        saveCustomerCartAndWishlist(cartSyncUser.uid, nextCart, nextWishlist, cartSyncUser.email || '');
      }

      if (isFirstSnapshot && orderJustPlacedRef.current) {
        orderJustPlacedRef.current = false;
      }

      isFirstSnapshot = false;
    }, (error) => {
      console.error('Customer cart/wishlist sync failed:', error);
      customerCartLoadedRef.current = true;
    });

    return () => {
      unsubscribeCustomer();
    };
  }, [cartSyncUser]);

  useEffect(() => {
    if (!cartSyncUser || !customerCartLoadedRef.current || applyingRemoteCartRef.current) return;
    const nextSnapshot = getCartSyncSnapshot(cart, wishlistIds);
    if (nextSnapshot === lastSavedCartSnapshotRef.current) return;
    lastSavedCartSnapshotRef.current = nextSnapshot;
    saveCustomerCartAndWishlist(cartSyncUser.uid, cart, wishlistIds, cartSyncUser.email || '');
  }, [cartSyncUser, cart, wishlistIds]);

  // Real-time catalog subscription from database
  useEffect(() => {
    let unsubProducts: (() => void) | undefined;
    let unsubCategories: (() => void) | undefined;
    let unsubCollections: (() => void) | undefined;
    let unsubFaqs: (() => void) | undefined;

    unsubProducts = onSnapshot(query(collection(db, 'products'), where('status', '==', 'active')), (snap) => {
      const list: Product[] = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() } as Product));
      setProducts(list);
      setLoading(false);
    }, (err) => {
      console.error('Products subscription failure:', err);
      setLoading(false);
    });

    unsubCategories = onSnapshot(query(collection(db, 'categories'), where('status', '==', 'active')), (snap) => {
      const list: Category[] = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() } as Category));
      setCategories(list.length > 0 ? list : BOOTSTRAP_CATEGORIES);
    }, (err) => {
      console.error('Categories subscription failure:', err);
    });

    unsubCollections = onSnapshot(query(collection(db, 'collections'), where('status', '==', 'active')), (snap) => {
      const list: Collection[] = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() } as Collection));
      setCollections(list.length > 0 ? list : BOOTSTRAP_COLLECTIONS);
    }, (err) => {
      console.error('Collections subscription failure:', err);
    });

    unsubFaqs = onSnapshot(collection(db, 'faqs'), (snap) => {
      const list: any[] = [];
      snap.forEach(d => list.push({ id: d.id, ...d.data() }));
      list.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
      setFaqs(list.length > 0 ? list : DEFAULT_FAQS);
    }, (err) => {
      console.error('FAQs subscription failure:', err);
    });

    return () => {
      unsubProducts?.();
      unsubCategories?.();
      unsubCollections?.();
      unsubFaqs?.();
    };
  }, []);

  // Intercept view navigation for categories or drops
  useEffect(() => {
    if (currentView.startsWith('category-')) {
      const slug = currentView.replace('category-', '');
      const match = categories.find(c => c.slug === slug);
      if (match) {
        setFilterCategory(match.id || 'all');
        setFilterDrop('all');
        setFilterStatus('all');
      }
    } else if (currentView.startsWith('drop-')) {
      const slug = currentView.replace('drop-', '');
      const match = collections.find(c => c.slug === slug);
      if (match) {
        setFilterDrop(match.id || 'all');
        setFilterCategory('all');
        setFilterStatus('all');
      }
    } else if (currentView === 'shop-sale') {
      setFilterStatus('sale');
      setFilterCategory('all');
      setFilterDrop('all');
    }
  }, [currentView, categories, collections]);

  const openProduct = (_product: Product) => {
    setActiveImageIndex(0);
    setChosenQuantity(1);
    if (!_product.id) return;
    const now = Date.now();
    const next = [
      { id: _product.id, viewedAt: now },
      ...recentlyViewed.filter(item => item.id !== _product.id && now - Number(item.viewedAt || 0) < 15 * 60 * 1000)
    ].slice(0, 12);
    setRecentlyViewed(next);
    localStorage.setItem('nox_recently_viewed_products', JSON.stringify(next));
  };

  const addToCart = (product: Product, size: string, color: string, quantity = 1) => {
    const stock = getVariantStock(product);
    const isPreorder = isPreorderProduct(product);
    if (!isPreorder && (product.isOutOfStock || stock <= 0)) return;
    const requestedQty = Math.max(1, Math.floor(Number(quantity || 1)));

    const existingId = cart.findIndex(
      item => item.product.id === product.id && item.size === size && item.color === color
    );

    let nextCart = [...cart];
    if (existingId >= 0) {
      const existingQty = Number(nextCart[existingId].quantity || 0);
      const productQtyWithoutLine = nextCart.reduce((total, item, index) => (
        index === existingId || item.product.id !== product.id ? total : total + Number(item.quantity || 0)
      ), 0);
      const maxInv = Math.min(isPreorder ? 10 : stock ?? 99, 10);
      const nextQty = Math.min(existingQty + requestedQty, maxInv, 10 - productQtyWithoutLine);
      if (nextQty > existingQty) {
        nextCart[existingId].quantity = nextQty;
      }
    } else {
      const currentProductQty = nextCart.reduce((total, item) => item.product.id === product.id ? total + Number(item.quantity || 0) : total, 0);
      if (currentProductQty >= 10) return;
      const maxNewQty = Math.min(isPreorder ? 10 : stock ?? 99, 10 - currentProductQty);
      const nextQty = Math.min(requestedQty, maxNewQty);
      if (nextQty <= 0) return;
      nextCart.push({ product, size, color, quantity: nextQty });
    }

    setCart(nextCart);
    localStorage.setItem('nox_cart_list', JSON.stringify(nextCart));
    setCartOpen(true);
  };

  const openQuickView = (product: Product, mode: 'view' | 'add' = 'view') => {
    openProduct(product);
    setQuickViewProduct(product);
    setQuickViewMode(mode);
    setQuickViewSize(product.sizes?.length === 1 ? product.sizes[0] : '');
    setQuickViewColor(product.colors?.length === 1 ? product.colors[0] : '');
    setQuickViewImageIndex(0);
  };

  const quickAddProduct = (product: Product) => {
    openQuickView(product, 'add');
  };

  const isRecentlyViewedProduct = (productId?: string) => {
    if (!productId) return false;
    const now = Date.now();
    return recentlyViewed.some(item => item.id === productId && now - Number(item.viewedAt || 0) < 15 * 60 * 1000);
  };

  const openProductForSelection = (product: Product) => {
    setCartOpen(false);
    setQuickViewProduct(null);
    openProduct(product);
    navigateTo(`/product/${product.slug || product.id}`);
  };

  const toggleWishlist = (product: Product) => {
    if (!product.id) return;
    const next = wishlistIds.includes(product.id)
      ? wishlistIds.filter(id => id !== product.id)
      : [...wishlistIds, product.id];
    setWishlistIds(next);
    localStorage.setItem('nox_wishlist_ids', JSON.stringify(next));
  };

  const requestVariantRestock = async (product: Product, size: string, color: string) => {
    const currentUser = await resolveCheckoutCustomer();
    const email = currentUser?.email;
    if (!email || !product.id) {
      setCheckoutAccountPromptOpen(true);
      return;
    }
    await setDoc(doc(db, 'RestockUsers', `${email.toLowerCase()}_${product.id}_${variantKey(size, color)}`), {
      email: email.toLowerCase(),
      productId: product.id,
      productName: product.name,
      productSlug: product.slug || product.id,
      size: size || 'OS',
      color: color || 'Default',
      variantKey: variantKey(size, color),
      createdAt: serverTimestamp()
    });
  };

  // Cart count utility
  const totalCartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const cartSubtotal = cart.reduce((total, i) => {
    const price = i.product.salePrice > 0 && i.product.salePrice < i.product.price ? i.product.salePrice : i.product.price;
    return total + (price * i.quantity);
  }, 0);
  const wishlistProducts = products.filter(product => product.id && wishlistIds.includes(product.id));

  // Sorting and Filtering logic
  const getFilteredProducts = () => {
    let list = products.filter(p => p.status === 'active');

    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(p => 
        p.name.toLowerCase().includes(q) || 
        (p.description && p.description.toLowerCase().includes(q)) ||
        (p.shortDescription && p.shortDescription.toLowerCase().includes(q)) ||
        (p.categoryName && p.categoryName.toLowerCase().includes(q)) ||
        (p.dropName && p.dropName.toLowerCase().includes(q)) ||
        (p.sku && p.sku.toLowerCase().includes(q))
      );
    }

    // Category filter
    if (currentView.startsWith('category-')) {
      const slug = currentView.replace('category-', '');
      const categoryMatch = categories.find(c => c.slug === slug);
      if (categoryMatch) {
        list = list.filter(p => p.categoryId === categoryMatch.id);
      }
    } else if (filterCategory !== 'all') {
      list = list.filter(p => p.categoryId === filterCategory);
    }

    // Drop filter
    if (currentView.startsWith('drop-')) {
      const slug = currentView.replace('drop-', '');
      const dropMatch = collections.find(c => c.slug === slug);
      if (dropMatch) {
        list = list.filter(p => p.dropId === dropMatch.id);
      }
    } else if (filterDrop !== 'all') {
      list = list.filter(p => p.dropId === filterDrop);
    }

    // Status filter
    if (currentView === 'shop-sale') {
      list = list.filter(p => p.isSale || (p.salePrice > 0 && p.salePrice < p.price));
    } else if (filterStatus === 'featured') {
      list = list.filter(p => p.isFeatured);
    } else if (filterStatus === 'sale') {
      list = list.filter(p => p.isSale || (p.salePrice > 0 && p.salePrice < p.price));
    } else if (filterStatus === 'new') {
      list = list.filter(p => p.isNewArrival);
    }

    // Price range
    list = list.filter(p => {
      const actualPrice = p.salePrice > 0 && p.salePrice < p.price ? p.salePrice : p.price;
      return actualPrice <= filterPriceRange;
    });

    // Sorting
    if (sortBy === 'price-low') {
      list.sort((a, b) => {
        const pA = a.salePrice > 0 ? a.salePrice : a.price;
        const pB = b.salePrice > 0 ? b.salePrice : b.price;
        return pA - pB;
      });
    } else if (sortBy === 'price-high') {
      list.sort((a, b) => {
        const pA = a.salePrice > 0 ? a.salePrice : a.price;
        const pB = b.salePrice > 0 ? b.salePrice : b.price;
        return pB - pA;
      });
    } else if (sortBy === 'best-seller') {
      list.sort((a, b) => (b.inventory_sold ?? 0) - (a.inventory_sold ?? 0));
    } else if (sortBy === 'drop-name') {
      const dropNameById = new Map(collections.map(drop => [drop.id, drop.name]));
      list.sort((a, b) => {
        const dropA = (a.dropName || dropNameById.get(a.dropId || '') || '').toLowerCase();
        const dropB = (b.dropName || dropNameById.get(b.dropId || '') || '').toLowerCase();
        return dropA.localeCompare(dropB) || a.name.localeCompare(b.name);
      });
    } else if (sortBy === 'newest') {
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return list;
  };

  const finalDisplayCatalog = getFilteredProducts();
  const siteBaseUrl = 'https://www.noxafterhours.com';
  const activeCategories = categories.filter(c => c.status === 'active');
  const activeCollections = collections.filter(c => c.status === 'active');
  const activeProducts = products.filter(p => p.status === 'active');
  const fiveStarHomeReviews = homeReviews.filter(review => Number(review.rating) === 5 && review.comment?.trim());
  const overallHomeRating = homeReviews.length > 0
    ? (homeReviews.reduce((total, review) => total + Number(review.rating || 0), 0) / homeReviews.length).toFixed(1)
    : '0.0';
  const homeReviewMarqueeItems = fiveStarHomeReviews.length > 0
    ? [...fiveStarHomeReviews, ...fiveStarHomeReviews]
    : [];
  const pageUrl = (path: string) => `${siteBaseUrl}${path}`;
  const clampDescription = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 158);
  const noxBrandSeoTerms = [
    'NOX Afterhours',
    'NOX. Afterhours',
    'NOX AFTERHOURS',
    'noxafterhours',
    'nox afterhours',
    'NOX After Hours',
    'The NOX Projects',
    'NOX Projects',
    'The NOX Project',
    'NOX Studio',
    'NOX. Studio'
  ];
  const genericSeoTerms = ['Calgary streetwear', 'Alberta streetwear', 'Canadian clothing brand'];
  const seoEntityKeywords = [...noxBrandSeoTerms, ...genericSeoTerms].join(', ');
  const seoEntityDescription = 'NOX. Afterhours is the Calgary streetwear branch of The NOX Projects.';
  const withSeoEntities = (keywords = '') => [keywords, seoEntityKeywords].filter(Boolean).join(', ');
  const withSeoDescription = (description: string) => clampDescription(description);
  const getCategorySeo = (category: Category) => {
    const known = CATEGORY_SEO_COPY[category.slug];
    if (known) return {
      ...known,
      description: withSeoDescription(known.description),
      keywords: withSeoEntities(known.keywords)
    };
    const name = category.name || 'Streetwear';
    return {
      title: `${name} | NOX AFTERHOURS`,
      description: withSeoDescription(`Shop NOX AFTERHOURS ${name}. ${category.description || 'Limited-run premium streetwear and activewear designed in Alberta with per-product CAD shipping.'}`),
      keywords: withSeoEntities(`NOX ${name}, ${name} Canada, Calgary streetwear, Alberta clothing brand, NOX Afterhours`)
    };
  };
  const getProductSeoDescription = (product: Product) => clampDescription(
    `${product.description || product.shortDescription || `Shop ${product.name} by NOX AFTERHOURS. ${product.categoryName || 'Premium streetwear'} designed in Alberta with secure checkout and per-product CAD shipping.`} ${seoEntityDescription}`
  );
  const itemListStructuredData = (name: string, url: string, itemUrls: string[]) => ({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    url,
    itemListElement: itemUrls.slice(0, 50).map((itemUrl, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: itemUrl
    }))
  });
  const brandStructuredData = {
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    name: 'NOX AFTERHOURS',
    alternateName: noxBrandSeoTerms,
    url: pageUrl('/'),
    logo: pageUrl('/favicon-192.png'),
    image: pageUrl('/og-image.jpg'),
    description: 'NOX AFTERHOURS is a limited-run streetwear and activewear brand based in Calgary and Edmonton, Alberta. It operates under The NOX Projects alongside the NOX Studio creative branch.',
    email: 'info@noxafterhours.com',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Calgary',
      addressRegion: 'Alberta',
      addressCountry: 'CA'
    },
    sameAs: ['https://www.instagram.com/noxafterhour/']
  };
  const websiteStructuredData = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'NOX AFTERHOURS',
    url: pageUrl('/'),
    potentialAction: {
      '@type': 'SearchAction',
      target: `${pageUrl('/shop')}?search={search_term_string}`,
      'query-input': 'required name=search_term_string'
    }
  };
  const organizationStructuredData = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'The NOX Projects',
    alternateName: noxBrandSeoTerms,
    url: pageUrl('/'),
    logo: pageUrl('/favicon-192.png'),
    email: 'info@noxafterhours.com',
    brand: [
      { '@type': 'Brand', name: 'NOX. Afterhours', description: 'Alberta clothing, streetwear, activewear, and accessories.' },
      { '@type': 'Brand', name: 'NOX. Studio', description: 'Creative and graphic design branch of The NOX Projects.' }
    ],
    areaServed: ['Calgary', 'Edmonton', 'Alberta', 'Canada']
  };
  const breadcrumbStructuredData = (items: { name: string; url: string }[]) => ({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url
    }))
  });
  const faqStructuredData = (items: { question: string; answer: string }[]) => ({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.slice(0, 20).map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer
      }
    }))
  });
  const collectionPageStructuredData = (name: string, url: string, itemUrls: string[]) => ({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    url,
    hasPart: itemUrls.slice(0, 24).map((itemUrl) => ({
      '@type': 'WebPage',
      url: itemUrl
    }))
  });
  const productStructuredData = (product: Product) => {
    const price = product.salePrice > 0 && product.salePrice < product.price ? product.salePrice : product.price;
    const productPath = `/product/${product.slug || product.id}`;
    const totalStock = getTotalStock(product);
    return {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      description: product.description || product.shortDescription || `Shop ${product.name} from NOX AFTERHOURS.`,
      image: product.images || [],
      sku: product.sku || product.id,
      brand: { '@type': 'Brand', name: 'NOX AFTERHOURS' },
      category: product.categoryName || 'Streetwear',
      url: pageUrl(productPath),
      offers: {
        '@type': 'Offer',
        url: pageUrl(productPath),
        priceCurrency: 'CAD',
        price,
        availability: product.isOutOfStock || totalStock <= 0 ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
        itemCondition: 'https://schema.org/NewCondition',
        seller: { '@type': 'Organization', name: 'NOX AFTERHOURS' }
      }
    };
  };

  const renderDisplayStars = (ratingValue: number, className = 'h-4 w-4') => (
    <div className="flex items-center justify-center gap-1 text-[#d6cbbc]" role="img" aria-label={`${ratingValue.toFixed(1)} out of 5 rating`}>
      {[1, 2, 3, 4, 5].map((star) => {
        const fillPercent = Math.max(0, Math.min(1, ratingValue - star + 1)) * 100;
        return (
          <span key={star} className={`relative ${className}`} aria-hidden="true">
            <Star className={`absolute inset-0 ${className} text-white/45`} />
            <span className="absolute inset-0 overflow-hidden text-[#d6cbbc]" style={{ width: `${fillPercent}%` }}>
              <Star className={`${className} min-w-4 fill-[#d6cbbc]`} />
            </span>
          </span>
        );
      })}
    </div>
  );

  const getPageBreadcrumbItems = () => {
    if (currentView === 'home') return [];

    const staticPages: Record<string, { label: string; path: string; view: string }[]> = {
      shop: [{ label: 'Shop', path: '/shop', view: 'shop' }],
      'shop-sale': [{ label: 'Sale', path: '/sale', view: 'shop-sale' }],
      collections: [{ label: 'Collections', path: '/collections', view: 'collections' }],
      cart: [{ label: 'Cart', path: '/cart', view: 'cart' }],
      wishlist: [{ label: 'Wishlist', path: '/wishlist', view: 'wishlist' }],
      checkout: [{ label: 'Checkout', path: '/checkout', view: 'checkout' }],
      account: [{ label: 'Account', path: '/account', view: 'account' }],
      'order-confirmation': [{ label: 'Order Confirmation', path: '/order-confirmation', view: 'order-confirmation' }],
      contact: [{ label: 'Contact', path: '/contact', view: 'contact' }],
      'gift-cards': [{ label: 'Gift Cards', path: '/gift-cards', view: 'gift-cards' }],
      'gift-card-balance': [{ label: 'Gift Card Balance', path: '/gift-card-balance', view: 'gift-card-balance' }],
      faq: [{ label: 'FAQ', path: '/faq', view: 'faq' }],
      'shipping-policy': [{ label: 'Shipping Policy', path: '/shipping-policy', view: 'shipping-policy' }],
      'refund-policy': [{ label: 'Refund Policy', path: '/refund-policy', view: 'refund-policy' }],
      'privacy-policy': [{ label: 'Privacy Policy', path: '/privacy-policy', view: 'privacy-policy' }],
      'terms-of-service': [{ label: 'Terms of Service', path: '/terms-of-service', view: 'terms-of-service' }],
      'cookie-notice': [{ label: 'Cookie Notice', path: '/cookie-notice', view: 'cookie-notice' }]
    };

    if (currentView === 'product-detail') {
      const pathParts = currentPath.split('/').filter(Boolean);
      const slug = pathParts[1] || '';
      const product = products.find(p => p.slug === slug || p.id === slug);
      const category = product ? categories.find(c => c.id === product.categoryId) : null;
      return [
        { label: 'Shop', path: '/shop', view: 'shop' },
        ...(category ? [{ label: category.name, path: `/category/${category.slug || category.id}`, view: `category-${category.slug || category.id}` }] : []),
        { label: product?.name || 'Product', path: currentPath, view: currentView }
      ];
    }

    if (currentView.startsWith('category-')) {
      const slug = currentView.replace('category-', '');
      const category = categories.find(c => c.slug === slug || c.id === slug);
      return [
        { label: 'Shop', path: '/shop', view: 'shop' },
        { label: category?.name || 'Category', path: `/category/${slug}`, view: currentView }
      ];
    }

    if (currentView.startsWith('drop-')) {
      const slug = currentView.replace('drop-', '');
      const drop = collections.find(c => c.slug === slug || c.id === slug);
      return [
        { label: 'Collections', path: '/collections', view: 'collections' },
        { label: drop?.name || 'Collection', path: `/collections/${slug}`, view: currentView }
      ];
    }

    return staticPages[currentView] || [];
  };

  const breadcrumbItems = getPageBreadcrumbItems();

  return (
    <div id="nox-ecom-platform" className="min-h-screen bg-brand-black text-white font-sans selection:bg-white selection:text-black relative">

      {/* Atmospheric deep glow meshes */}
      <div className="absolute top-10 right-1/4 w-[500px] h-[500px] bg-zinc-900/40 rounded-full blur-[160px] pointer-events-none" />
      <div className="absolute bottom-[20%] left-10 w-[400px] h-[400px] bg-stone-900/30 rounded-full blur-[160px] pointer-events-none" />

      {/* Main Bar Navigation */}
      <Navbar
        currentView={currentView}
        categories={categories}
        collections={collections}
        cartCount={totalCartCount}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
      />

      {/* DYNAMIC PAGES */}
      <main className="relative z-10">

        {/* ── SEO: dynamically updates <title> and <meta> for every page ── */}
        {(() => {
          const shopItemUrls = activeProducts.map(p => pageUrl(`/product/${p.slug || p.id}`));
          const policyDescriptions: Record<string, { title: string; description: string; path: string }> = {
            'shipping-policy': { title: 'Shipping Policy | NOX AFTERHOURS', description: withSeoDescription('NOX AFTERHOURS shipping policy with per-product CAD shipping, fulfillment details, delivery expectations, and clothing order support.'), path: '/shipping-policy' },
            'refund-policy': { title: 'Refund Policy | NOX AFTERHOURS', description: withSeoDescription('NOX AFTERHOURS refund policy covering standard refund eligibility, discretionary store-credit exceptions, return shipping, and post-purchase support.'), path: '/refund-policy' },
            'privacy-policy': { title: 'Privacy Policy | NOX AFTERHOURS', description: withSeoDescription('Read how NOX AFTERHOURS handles customer account, order, checkout, and contact information.'), path: '/privacy-policy' },
            'terms-of-service': { title: 'Terms of Service | NOX AFTERHOURS', description: withSeoDescription('NOX AFTERHOURS terms of service for shopping, product availability, limited drops, accounts, and site use.'), path: '/terms-of-service' },
            'cookie-notice': { title: 'Cookie Notice | NOX AFTERHOURS', description: withSeoDescription('NOX AFTERHOURS cookie notice covering functional checkout cookies, analytics, and advertising pixels.'), path: '/cookie-notice' }
          };

          if (currentView === 'home') return <SEO title="NOX AFTERHOURS | Calgary Streetwear" description="NOX AFTERHOURS is an independent Calgary streetwear and activewear brand from The NOX Projects. Shop limited Alberta clothing drops, hoodies, tees, pants, and accessories." canonical={pageUrl('/')} image={pageUrl('/og-image.jpg')} keywords={withSeoEntities('Calgary streetwear brand, Alberta streetwear, NOX clothing')} structuredData={[brandStructuredData, websiteStructuredData, organizationStructuredData]} />;
          if (currentView === 'shop') return <SEO title="Shop | NOX AFTERHOURS" description="Shop all NOX AFTERHOURS clothing, including limited Calgary streetwear drops, hoodies, T-shirts, pants, activewear, and accessories designed in Alberta." canonical={pageUrl('/shop')} image={pageUrl('/og-image.jpg')} keywords={withSeoEntities('shop Calgary streetwear, Alberta clothing store, Canadian streetwear')} structuredData={[collectionPageStructuredData('Shop NOX AFTERHOURS Clothing', pageUrl('/shop'), shopItemUrls), itemListStructuredData('NOX AFTERHOURS Product Catalog', pageUrl('/shop'), shopItemUrls), breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Shop', url: pageUrl('/shop') }])]} />;
          if (currentView === 'cart') return <SEO title="Cart | NOX AFTERHOURS" description="Review your NOX AFTERHOURS cart, saved wishlist items, shipping details, and checkout options before completing your clothing order." canonical={pageUrl('/cart')} robots="noindex, follow" structuredData={breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Cart', url: pageUrl('/cart') }])} />;
          if (currentView === 'checkout') return <SEO title="Checkout | NOX AFTERHOURS" description="Secure NOX AFTERHOURS checkout with Stripe payments, saved account addresses, customer account verification, and per-product CAD shipping." canonical={pageUrl('/checkout')} robots="noindex, follow" structuredData={breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Checkout', url: pageUrl('/checkout') }])} />;
          if (currentView === 'account') return <SEO title="Customer Account | NOX AFTERHOURS" description="Access your NOX AFTERHOURS customer account, saved address, order history, product images, and checkout profile." canonical={pageUrl('/account')} robots="noindex, follow" structuredData={breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Account', url: pageUrl('/account') }])} />;
          if (currentView === 'contact') return <SEO title="Contact | NOX AFTERHOURS" description="Contact NOX AFTERHOURS in Calgary for order support, product questions, limited-drop information, collaborations, and inquiries about The NOX Projects." canonical={pageUrl('/contact')} keywords={withSeoEntities('contact NOX Afterhours, Calgary clothing support, NOX Projects contact')} structuredData={[brandStructuredData, organizationStructuredData, breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Contact', url: pageUrl('/contact') }])]} />;
          if (currentView === 'gift-cards') return <SEO title="Gift Cards | NOX AFTERHOURS" description="Buy a digital NOX AFTERHOURS gift card for Calgary-designed streetwear, activewear, limited clothing drops, and accessories." canonical={pageUrl('/gift-cards')} keywords={withSeoEntities('NOX gift cards, Alberta clothing gift card, Canadian streetwear gift card')} structuredData={[breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Gift Cards', url: pageUrl('/gift-cards') }]), organizationStructuredData]} />;
          if (currentView === 'gift-card-balance') return <SEO title="Gift Card Balance | NOX AFTERHOURS" description="Check a NOX AFTERHOURS gift card or store-credit balance securely." canonical={pageUrl('/gift-card-balance')} robots="noindex, follow" structuredData={breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Gift Card Balance', url: pageUrl('/gift-card-balance') }])} />;
          if (currentView === 'faq') return <SEO title="FAQ | NOX AFTERHOURS" description="Answers about NOX AFTERHOURS sizing, shipping, Alberta clothing drops, returns, customer accounts, secure checkout, and product availability." canonical={pageUrl('/faq')} keywords={withSeoEntities('NOX Afterhours FAQ, Calgary streetwear shipping, clothing drop questions')} structuredData={[breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'FAQ', url: pageUrl('/faq') }]), faqStructuredData(faqs.length > 0 ? faqs : DEFAULT_FAQS)]} />;
          if (currentView === 'collections') return <SEO title="Collections | NOX AFTERHOURS" description="Explore NOX AFTERHOURS limited clothing collections and Calgary streetwear drops featuring hoodies, tees, pants, activewear, and accessories." canonical={pageUrl('/collections')} image={pageUrl('/og-image.jpg')} keywords={withSeoEntities('Calgary streetwear drops, Alberta clothing collections, limited Canadian streetwear')} structuredData={[collectionPageStructuredData('NOX AFTERHOURS Collections', pageUrl('/collections'), activeCollections.map(c => pageUrl(`/collections/${c.slug || c.id}`))), itemListStructuredData('NOX AFTERHOURS Collections', pageUrl('/collections'), activeCollections.map(c => pageUrl(`/collections/${c.slug || c.id}`))), breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Collections', url: pageUrl('/collections') }])]} />;
          if (currentView === 'shop-sale') return <SEO title="Sale | NOX AFTERHOURS" description="Shop discounted NOX AFTERHOURS Calgary streetwear, hoodies, tees, pants, activewear, and accessories while limited stock lasts." canonical={pageUrl('/sale')} keywords={withSeoEntities('Calgary streetwear sale, Alberta clothing sale, NOX sale')} structuredData={[collectionPageStructuredData('NOX AFTERHOURS Sale', pageUrl('/sale'), activeProducts.filter(p => p.isSale || (p.salePrice > 0 && p.salePrice < p.price)).map(p => pageUrl(`/product/${p.slug || p.id}`))), itemListStructuredData('NOX AFTERHOURS Sale Products', pageUrl('/sale'), activeProducts.filter(p => p.isSale || (p.salePrice > 0 && p.salePrice < p.price)).map(p => pageUrl(`/product/${p.slug || p.id}`))), breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Sale', url: pageUrl('/sale') }])]} />;
          if (currentView === 'wishlist') return <SEO title="Wishlist | NOX AFTERHOURS" description="Review saved NOX AFTERHOURS clothing pieces and move your favorite hoodies, tees, pants, activewear, or accessories into your cart before checkout." canonical={pageUrl('/wishlist')} robots="noindex, follow" structuredData={breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Wishlist', url: pageUrl('/wishlist') }])} />;
          if (currentView === 'order-confirmation') return <SEO title="Order Confirmation | NOX AFTERHOURS" description="NOX AFTERHOURS order confirmation page with purchase status, order details, and next steps after secure checkout." canonical={pageUrl('/order-confirmation')} robots="noindex, follow" structuredData={breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Order Confirmation', url: pageUrl('/order-confirmation') }])} />;
          if (policyDescriptions[currentView]) {
            const page = policyDescriptions[currentView];
            return <SEO title={page.title} description={page.description} canonical={pageUrl(page.path)} keywords={withSeoEntities(`${page.title.replace(' | NOX AFTERHOURS', '')}, NOX Afterhours legal, The NOX Projects policy`)} structuredData={breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: page.title.replace(' | NOX AFTERHOURS', ''), url: pageUrl(page.path) }])} />;
          }
          if (currentView === 'product-detail') {
            const pathParts = currentPath.split('/').filter(Boolean);
            const productId = pathParts[1] || '';
            const p = products.find(x => x.slug === productId || x.id === productId);
            if (p) return <SEO title={`${p.name} | NOX AFTERHOURS`} description={getProductSeoDescription(p)} canonical={pageUrl(`/product/${p.slug || p.id}`)} image={p.images?.[0]} type="product" keywords={withSeoEntities(`${p.name}, NOX Afterhours, ${p.categoryName || 'streetwear'}, Calgary clothing brand, Alberta clothing brand`)} structuredData={[productStructuredData(p), breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Shop', url: pageUrl('/shop') }, { name: p.categoryName || 'Category', url: pageUrl(`/category/${categories.find(c => c.id === p.categoryId)?.slug || p.categoryId}`) }, { name: p.name, url: pageUrl(`/product/${p.slug || p.id}`) }])]} />;
          }
          if (currentView.startsWith('category-')) {
            const slug = currentView.replace('category-', '');
            const cat = categories.find(c => c.slug === slug);
            if (cat) {
              const seo = getCategorySeo(cat);
              const categoryProductUrls = activeProducts.filter(p => p.categoryId === cat.id).map(p => pageUrl(`/product/${p.slug || p.id}`));
              return <SEO title={seo.title} description={seo.description} canonical={pageUrl(`/category/${slug}`)} image={cat.image || pageUrl('/og-image.jpg')} keywords={seo.keywords} structuredData={[collectionPageStructuredData(`NOX AFTERHOURS ${cat.name}`, pageUrl(`/category/${slug}`), categoryProductUrls), itemListStructuredData(`NOX AFTERHOURS ${cat.name}`, pageUrl(`/category/${slug}`), categoryProductUrls), breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Shop', url: pageUrl('/shop') }, { name: cat.name, url: pageUrl(`/category/${slug}`) }])]} />;
            }
          }
          if (currentView.startsWith('drop-')) {
            const slug = currentView.replace('drop-', '');
            const drop = collections.find(c => c.slug === slug);
            const dropName = drop?.name || `${slug.toUpperCase()} Collection`;
            const dropProductUrls = activeProducts.filter(p => p.dropSlug === slug || p.dropId === drop?.id).map(p => pageUrl(`/product/${p.slug || p.id}`));
            return <SEO title={`${dropName} | NOX AFTERHOURS`} description={withSeoDescription(drop?.description || `Shop the ${dropName} drop from NOX AFTERHOURS. Limited-release streetwear, activewear, and accessories designed in Alberta.`)} canonical={pageUrl(`/collections/${slug}`)} image={drop?.image || pageUrl('/og-image.jpg')} keywords={withSeoEntities(`${dropName}, NOX Afterhours drop, limited streetwear, Calgary clothing, Edmonton clothing`)} structuredData={[collectionPageStructuredData(dropName, pageUrl(`/collections/${slug}`), dropProductUrls), itemListStructuredData(dropName, pageUrl(`/collections/${slug}`), dropProductUrls), breadcrumbStructuredData([{ name: 'Home', url: pageUrl('/') }, { name: 'Collections', url: pageUrl('/collections') }, { name: dropName, url: pageUrl(`/collections/${slug}`) }])]} />;
          }
          return <SEO title="NOX AFTERHOURS | Calgary Streetwear" description="NOX AFTERHOURS is an independent Calgary streetwear brand from The NOX Projects, creating limited-run Alberta clothing, activewear, and accessories." canonical={pageUrl('/')} image={pageUrl('/og-image.jpg')} keywords={withSeoEntities('Calgary streetwear, Alberta streetwear, NOX Projects clothing')} structuredData={[brandStructuredData, websiteStructuredData, organizationStructuredData]} />;
        })()}

        {breadcrumbItems.length > 0 && (
          <nav className="max-w-[1700px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-14 pt-5 text-left font-sans" aria-label="Breadcrumb">
            <ol className="flex min-w-0 flex-wrap items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.22em] text-white/60">
              <li>
                <a
                  href="/"
                  onClick={(e) => { e.preventDefault(); setView('home'); }}
                  className="hover:text-white transition"
                >
                  Home
                </a>
              </li>
              {breadcrumbItems.map((item, index) => {
                const isLast = index === breadcrumbItems.length - 1;
                return (
                  <li key={`${item.path}-${index}`} className="flex min-w-0 items-center gap-1.5">
                    <ChevronRight className="h-3 w-3 shrink-0 text-white/45" />
                    {isLast ? (
                      <span className="truncate text-[#d6cbbc]/80" aria-current="page">{item.label}</span>
                    ) : (
                      <a
                        href={item.path}
                        onClick={(e) => { e.preventDefault(); setView(item.view); }}
                        className="truncate hover:text-white transition"
                      >
                        {item.label}
                      </a>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        )}
        
        {loading ? (
          <StorefrontPageSkeleton view={currentView} />
        ) : currentView === 'checkout' ? (
          !checkoutAuthReady ? (
            <div className="max-w-3xl mx-auto px-6 py-14 min-h-[60vh]">
              <div className="rounded border border-white/10 bg-[#080808]/80 p-8 space-y-6">
                <SkeletonBlock className="mx-auto h-12 w-12 rounded-full" />
                <SkeletonBlock className="mx-auto h-3 w-40" />
                <SkeletonBlock className="mx-auto h-8 w-72 max-w-full" />
                <SkeletonBlock className="mx-auto h-10 w-full max-w-md" />
              </div>
            </div>
          ) : checkoutCustomer ? (
            <Suspense fallback={<CheckoutPageSkeleton />}>
              <CheckoutPage
                cart={cart}
                onBack={() => setView('shop')}
                onOrderPlaced={clearCartAfterOrder}
              />
            </Suspense>
          ) : (
          <div className="max-w-xl mx-auto px-6 py-14 min-h-[60vh] text-center font-sans">
              <div className="border border-white/10 bg-[#080808]/80 rounded p-8 space-y-6">
                <div className="h-12 w-12 rounded-full border border-white/10 bg-white/5 flex items-center justify-center mx-auto">
                  <UserIcon className="h-5 w-5 text-white/70" />
                </div>
                <div className="space-y-2">
                  <span className="text-[10px] uppercase tracking-[0.25em] text-[#d6cbbc] font-bold">Account Required</span>
                  <h1 className="text-2xl uppercase tracking-wider text-white font-display">Create an account before checkout</h1>
                  <p className="text-[11px] uppercase tracking-wider text-white/45 leading-relaxed">
                    Checkout is only available to signed-in customers so your order history, saved address, and confirmation details stay attached to your account.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={() => setView('account')}
                    className="flex-1 bg-white hover:bg-neutral-200 text-black py-3 rounded text-[10.5px] uppercase tracking-[0.2em] font-bold cursor-pointer"
                  >
                    Create Account / Sign In
                  </button>
                  <button
                    onClick={() => setView('cart')}
                    className="flex-1 bg-white/5 hover:bg-white/10 border border-white/10 text-white py-3 rounded text-[10.5px] uppercase tracking-[0.2em] font-bold cursor-pointer"
                  >
                    Return to Cart
                  </button>
                </div>
              </div>
            </div>
          )
        ) : currentView === 'account' ? (
          <Suspense fallback={<StorefrontPageSkeleton view="account" />}>
            <CustomerAccount />
          </Suspense>
        ) : currentView === 'home' ? (
          /* HOMEPAGE VIEW DESIGN */
          <div className="space-y-16 lg:space-y-20 2xl:space-y-24">
            
            {/* HERO HERO CONTAINER */}
            <section className="relative min-h-[680px] h-[86vh] 2xl:h-[95vh] w-full flex items-center justify-center overflow-hidden px-4 sm:px-6 text-center border-b border-white/5">
              <motion.div
                style={{ y: heroBackdropY, scale: heroBackdropScale }}
                className="absolute inset-0 z-0 w-full h-full pointer-events-none select-none bg-black will-change-transform"
              >
                <picture className="block h-full w-full">
                  <source media="(min-width: 768px)" srcSet="/backgrounddesktop-optimized.jpg" />
                  <img
                    src="/backgroundmobile-optimized.jpg"
                    alt=""
                    className="w-full h-full object-cover opacity-80"
                    fetchPriority="high"
                    decoding="async"
                  />
                </picture>
                <div className="absolute inset-0 bg-black/40 mix-blend-multiply" />
                <div className="absolute inset-0 bg-gradient-to-t from-brand-black via-brand-black/40 to-transparent" />
              </motion.div>

              <motion.div
                id="home-hero-content"
                style={{ y: heroContentY, opacity: heroContentOpacity }}
                className="relative max-w-3xl space-y-6 will-change-transform"
              >
                <motion.h1
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.2 }}
                  className="font-display font-light text-4xl sm:text-6xl md:text-7xl uppercase tracking-[0.1em] text-white leading-none font-sans"
                >
                  <span className="font-moontime block normal-case tracking-normal text-[1.7em] leading-[0.78] text-white">afterhours</span>
                  <span className="font-medium text-neutral-300">LIMITED DROPS</span>
                </motion.h1>

                <motion.p
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.3 }}
                  className="font-sans text-[11px] md:text-xs text-white/65 max-w-lg mx-auto uppercase tracking-wider leading-relaxed"
                >
                  Limited-run streetwear built for late nights, heavy rotation, and clean everyday silhouettes. Designed in Alberta for the ones who move after hours.
                </motion.p>

                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.4 }}
                  className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4"
                >
                  <button
                    onClick={() => setView('shop')}
                    className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-8 py-4 rounded font-sans text-[11px] uppercase tracking-[0.2em] font-bold flex items-center justify-center gap-2 duration-300 cursor-pointer"
                  >
                    Shop Now
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setView('collections')}
                    className="w-full sm:w-auto bg-transparent hover:bg-white/5 border border-white/20 text-white px-8 py-4 rounded font-sans text-[11px] uppercase tracking-[0.2em] flex items-center justify-center gap-2 duration-300 cursor-pointer"
                  >
                    Collections
                  </button>
                </motion.div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1 }}
                className="absolute bottom-8 sm:bottom-12 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2"
              >
                <span className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.3em] text-white/55">Scroll</span>
                <ChevronDown className="w-4 h-4 text-white/45 animate-bounce" />
              </motion.div>
            </section>

            {/* FEATURED PRODUCTS RAIL */}
            <motion.section
              variants={homeReveal}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.22 }}
              className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 space-y-8 lg:space-y-10 2xl:space-y-12"
            >
              <motion.div variants={homeCardReveal} className="flex flex-col sm:flex-row items-start sm:items-end justify-between border-b border-white/5 pb-4 text-left">
                <div>
                  <span className="font-sans text-[9.5px] tracking-[0.25em] text-white/55 uppercase block font-semibold">Featured Edit</span>
                  <h2 className="font-display font-light text-2xl uppercase tracking-wider text-white/95 mt-1">Featured Items</h2>
                </div>
                <button
                  onClick={() => { setView('shop'); setFilterStatus('featured'); }}
                  className="font-sans text-[11px] uppercase tracking-wider text-white/65 hover:text-white flex items-center gap-1.5 transition cursor-pointer mt-2 sm:mt-0"
                >
                  Shop Featured
                  <ChevronRight className="h-4 w-4" />
                </button>
              </motion.div>

              {products.filter(p => p.status === 'active' && p.isFeatured).length === 0 ? (
                <div className="min-h-[180px] border border-dashed border-white/10 rounded-lg flex flex-col items-center justify-center text-center gap-2">
                  <p className="text-[11px] uppercase text-white/55 tracking-widest font-sans">No featured products available yet.</p>
                </div>
              ) : (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => scrollProductRail('featured-items-grid', -1)}
                    className="absolute left-2 top-[38%] z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/85 text-white/70 shadow-xl transition hover:border-white/30 hover:text-white lg:left-0 lg:h-10 lg:w-10 lg:-translate-x-1/2"
                    aria-label="Scroll featured items left"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <div id="featured-items-grid" className="flex snap-x snap-mandatory gap-4 overflow-x-auto overflow-y-hidden pb-1 sm:gap-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {products
                      .filter(p => p.status === 'active' && p.isFeatured)
                      .map(product => (
                        <div key={product.id} className="w-[calc((100%_-_1rem)/2)] shrink-0 snap-start sm:w-[38vw] md:w-[calc((100%_-_4.5rem)/4)] md:max-w-none">
                          <ProductCard
                            product={product}
                            onClick={() => {
                              openProduct(product);
                              navigateTo(`/product/${product.slug || product.id}`);
                            }}
                            isWishlisted={!!product.id && wishlistIds.includes(product.id)}
                            isRecentlyViewed={isRecentlyViewedProduct(product.id)}
                            onToggleWishlist={toggleWishlist}
                            onQuickAdd={quickAddProduct}
                            onQuickView={(product) => openQuickView(product, 'view')}
                          />
                        </div>
                      ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => scrollProductRail('featured-items-grid', 1)}
                    className="absolute right-2 top-[38%] z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/85 text-white/70 shadow-xl transition hover:border-white/30 hover:text-white lg:right-0 lg:h-10 lg:w-10 lg:translate-x-1/2"
                    aria-label="Scroll featured items right"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </div>
              )}
            </motion.section>

            {/* NEW RELEASES PRODUCTS RAIL */}
            <motion.section
              variants={homeReveal}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.22 }}
              className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 space-y-8 lg:space-y-10 2xl:space-y-12"
            >
              <motion.div variants={homeCardReveal} className="flex flex-col sm:flex-row items-start sm:items-end justify-between border-b border-white/5 pb-4 text-left">
                <div>
                  <span className="font-sans text-[9.5px] tracking-[0.25em] text-white/55 uppercase block font-semibold">Latest Arrivals</span>
                  <h2 className="font-display font-light text-2xl uppercase tracking-wider text-white/95 mt-1">New Releases</h2>
                </div>
                <button
                  onClick={() => { setView('shop'); setFilterStatus('new'); }}
                  className="font-sans text-[11px] uppercase tracking-wider text-white/65 hover:text-white flex items-center gap-1.5 transition cursor-pointer mt-2 sm:mt-0"
                >
                  Shop New Releases
                  <ChevronRight className="h-4 w-4" />
                </button>
              </motion.div>

              {products.filter(p => p.status === 'active' && p.isNewArrival).length === 0 ? (
                <div className="min-h-[180px] border border-dashed border-white/10 rounded-lg flex flex-col items-center justify-center text-center gap-2">
                  <p className="text-[11px] uppercase text-white/55 tracking-widest font-sans">No new releases available yet.</p>
                </div>
              ) : (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => scrollProductRail('new-releases-grid', -1)}
                    className="absolute left-2 top-[38%] z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/85 text-white/70 shadow-xl transition hover:border-white/30 hover:text-white lg:left-0 lg:h-10 lg:w-10 lg:-translate-x-1/2"
                    aria-label="Scroll new releases left"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <div id="new-releases-grid" className="flex snap-x snap-mandatory gap-4 overflow-x-auto overflow-y-hidden pb-1 sm:gap-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {products
                      .filter(p => p.status === 'active' && p.isNewArrival)
                      .map(product => (
                        <div key={product.id} className="w-[calc((100%_-_1rem)/2)] shrink-0 snap-start sm:w-[38vw] md:w-[calc((100%_-_4.5rem)/4)] md:max-w-none">
                          <ProductCard
                            product={product}
                            onClick={() => {
                              openProduct(product);
                              navigateTo(`/product/${product.slug || product.id}`);
                            }}
                            isWishlisted={!!product.id && wishlistIds.includes(product.id)}
                            isRecentlyViewed={isRecentlyViewedProduct(product.id)}
                            onToggleWishlist={toggleWishlist}
                            onQuickAdd={quickAddProduct}
                            onQuickView={(product) => openQuickView(product, 'view')}
                          />
                        </div>
                      ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => scrollProductRail('new-releases-grid', 1)}
                    className="absolute right-2 top-[38%] z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-black/85 text-white/70 shadow-xl transition hover:border-white/30 hover:text-white lg:right-0 lg:h-10 lg:w-10 lg:translate-x-1/2"
                    aria-label="Scroll new releases right"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </div>
              )}
            </motion.section>

            {/* EXPLORE CATEGORIES SECTIONS */}
            <motion.section
              variants={homeReveal}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.18 }}
              className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 space-y-8 lg:space-y-10 2xl:space-y-12"
            >
              <motion.div variants={homeCardReveal} className="border-b border-white/5 pb-4 text-left">
                <span className="font-sans text-[10px] tracking-[0.25em] text-white/55 uppercase block">Shop By Category</span>
                <h2 className="font-display font-light text-2xl uppercase tracking-wider text-white/95 mt-1">Categories</h2>
              </motion.div>

              <motion.div
                id="home-categories-grid"
                variants={homeStagger}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4 lg:gap-5 2xl:gap-6 text-left"
              >
                {categories.map((cat, idx) => (
                  <motion.div
                    key={cat.id || idx}
                    variants={homeCardReveal}
                    whileHover={{ y: -6, scale: 1.015 }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                    onClick={() => setView(`category-${cat.slug}`)}
                    className="group relative h-[260px] xl:h-[300px] 2xl:h-[320px] rounded overflow-hidden cursor-pointer border border-white/5 will-change-transform"
                  >
                    {loadHomeCategoryImages && cat.image ? (
                      <img
                        src={cat.image}
                        alt={cat.name}
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 opacity-40 mix-blend-luminosity"
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[#101010]" aria-hidden="true" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                    
                    <div className="absolute inset-0 p-6 flex flex-col justify-end">
                      <span className="font-sans text-[9px] text-white/65 uppercase tracking-widest block mb-1">Shop 0{idx + 1}</span>
                      <h3 className="font-display text-base font-light tracking-wide uppercase text-white/95 group-hover:underline">{cat.name}</h3>
                      <p className="font-sans text-[10px] text-white/55 mt-1 uppercase tracking-wider group-hover:text-white/60 transition duration-150 line-clamp-1">{cat.description}</p>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            </motion.section>

            {/* BRAND STORY SEC STATEMENT */}
            <motion.section
              variants={homeReveal}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.35 }}
              className="max-w-5xl mx-auto px-4 sm:px-6 text-center py-8 lg:py-10 2xl:py-12 space-y-5 lg:space-y-6"
            >
              <span className="font-sans text-[10px] tracking-[0.3em] text-white/55 uppercase block">OUR STORY</span>
              <p className="font-sans font-extralight text-lg sm:text-2xl 2xl:text-3xl uppercase tracking-wider leading-relaxed text-[#eae5db]/90">
                "Rooted in Alberta, NOX Afterhours crafts timeless, heavier-weight wardrobe essentials for the late-night rhythm, clean silhouettes, purpose-built materials, and small-batch drops made with care."
              </p>
              <div className="h-px w-20 bg-white/20 mx-auto" />
              <span className="font-sans text-[9.5px] tracking-widest text-white/45 uppercase block">Designed in Alberta. Released in small runs.</span>
            </motion.section>

            {/* LIVE CUSTOMER REVIEWS */}
            <motion.section
              variants={homeReveal}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
              className="w-full overflow-hidden border-y border-white/5 bg-[#080808] py-12 sm:py-14"
            >
              <motion.div variants={homeCardReveal} className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 text-center space-y-4">
                <span className="font-sans text-[10px] tracking-[0.3em] text-white/55 uppercase block">Customer Reviews</span>
                <div className="flex flex-col items-center gap-2">
                  {renderDisplayStars(Number(overallHomeRating))}
                  <h2 className="font-display text-3xl sm:text-5xl uppercase tracking-wider text-white">
                    {homeReviews.length > 0 ? `${overallHomeRating} / 5` : 'No ratings yet'}
                  </h2>
                  <p className="font-sans text-[10px] uppercase tracking-[0.24em] text-white/60">
                    {homeReviews.length > 0 ? `Overall rating from ${homeReviews.length} verified product ${homeReviews.length === 1 ? 'review' : 'reviews'}` : 'Verified reviews will appear here after customers post them.'}
                  </p>
                </div>
              </motion.div>

              {homeReviewMarqueeItems.length > 0 ? (
                <div className="relative mt-10 overflow-hidden">
                  <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-20 bg-gradient-to-r from-[#080808] to-transparent sm:w-36" />
                  <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-20 bg-gradient-to-l from-[#080808] to-transparent sm:w-36" />
                  <div className="nox-review-marquee flex w-max gap-4 sm:gap-5">
                    {homeReviewMarqueeItems.map((review, index) => (
                      <button
                        key={`${review.id}-${index}`}
                        type="button"
                        onClick={() => review.productSlug && navigateTo(`/product/${encodeURIComponent(review.productSlug)}`)}
                        className="w-[78vw] max-w-[360px] shrink-0 rounded border border-white/10 bg-black/40 p-5 text-left transition hover:border-white/25 hover:bg-black/55 sm:w-[360px]"
                        aria-label={`Open ${review.productName || 'reviewed product'}`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-1 text-[#d6cbbc]">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star key={star} className="h-3.5 w-3.5 fill-[#d6cbbc]" />
                            ))}
                          </div>
                          {review.verifiedBuyer && (
                            <span className="rounded border border-green-300/20 bg-green-950/20 px-2 py-0.5 font-sans text-[8px] uppercase tracking-widest text-green-200">
                              Verified
                            </span>
                          )}
                        </div>
                        <p className="mt-4 line-clamp-3 font-sans text-[12px] uppercase tracking-wider leading-relaxed text-white/70">
                          "{review.comment}"
                        </p>
                        <div className="mt-5 space-y-1">
                          <span className="block truncate font-sans text-[10px] uppercase tracking-widest text-[#d6cbbc]">{review.productName || 'NOX. Afterhours Piece'}</span>
                          <span className="block truncate font-sans text-[9px] uppercase tracking-widest text-white/60">{review.userName || 'Verified buyer'}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="mx-auto mt-10 max-w-xl px-6 text-center">
                  <div className="rounded border border-dashed border-white/10 bg-black/25 p-6 font-sans text-[11px] uppercase tracking-widest text-white/60">
                    5 star reviews will scroll here once customers add them.
                  </div>
                </div>
              )}
            </motion.section>



            {/* WAITLIST / NEWSLETTER NEWS SUBSCRIPTION */}
            <motion.section
              id="waitlist-join-home"
              variants={homeReveal}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.28 }}
              className="max-w-4xl mx-auto px-4 sm:px-6 py-10 lg:py-12 2xl:py-16"
            >
              <motion.div
                variants={homeCardReveal}
                whileHover={{ y: -4, borderColor: 'rgba(255,255,255,0.16)' }}
                className="bg-[#090909] border border-white/5 p-8 sm:p-12 rounded relative overflow-hidden backdrop-blur-md text-center space-y-6"
              >
                <div className="absolute -top-12 -right-12 w-32 h-32 bg-zinc-900/40 rounded-full blur-3xl pointer-events-none" />
                
                <span className="font-sans text-[10px] tracking-[0.3em] text-[#d6cbbc] uppercase">JOIN OUR NEWSLETTER</span>
                <h3 className="font-display font-light text-2xl uppercase tracking-wider text-white">GET COLLECTION UPDATES</h3>
                <p className="font-sans text-[11px] text-white/65 max-w-md mx-auto leading-relaxed uppercase">
                  Join for drop notes, restock updates, and early looks at pieces before they hit the shop.
                </p>

                <div className="max-w-md mx-auto flex flex-col sm:flex-row gap-3 pt-2">
                  <input
                    type="email"
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder="Email address"
                    className="flex-1 bg-black/60 border border-white/10 rounded px-4 py-3.5 font-sans text-[11px] tracking-widest uppercase focus:outline-none focus:border-white/30 text-white text-center sm:text-left"
                  />
                  <button
                    onClick={handleNewsletterSubmit}
                    disabled={newsletterStatus.type === 'loading'}
                    className="bg-white hover:bg-neutral-200 disabled:bg-white/50 text-black px-6 py-3.5 rounded font-sans text-[11px] uppercase tracking-[0.2em] font-bold duration-300 cursor-pointer text-center"
                  >
                    {newsletterStatus.type === 'loading' ? 'SUBSCRIBING...' : 'SUBSCRIBE'}
                  </button>
                </div>
                {newsletterStatus.message && (
                  <div className={`text-[11px] uppercase tracking-widest mt-4 ${newsletterStatus.type === 'error' ? 'text-red-400' : 'text-green-400'}`}>
                    {newsletterStatus.message}
                  </div>
                )}
                <span className="block text-[9px] text-white/45 uppercase tracking-widest leading-none mt-2">Low-volume updates only. No spam.</span>
              </motion.div>
            </motion.section>

          </div>
        ) : currentView === 'product-detail' ? (
          /* DEDICATED PRODUCT ACCORD SCREEN */
          <div className="max-w-[1650px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-14 pt-6 pb-16 2xl:pb-20 text-left font-sans">
            {(() => {
              // Extract slug from URL path, standard: /product/:slug
              const pathParts = currentPath.split('/').filter(Boolean);
              const slug = pathParts[1] || '';
              const matchedProduct = products.find(p => p.slug === slug || p.id === slug);
              
              const productToRender = matchedProduct;

              if (!productToRender) {
                return (
                  <div className="min-h-[40vh] border border-dashed border-white/10 rounded-lg flex flex-col items-center justify-center text-center gap-4">
                    <p className="text-[12px] uppercase tracking-widest text-white/65">Product not found.</p>
                    <button 
                      onClick={() => setView('shop')}
                      className="px-6 py-3 bg-white text-black text-[11px] uppercase tracking-widest font-bold font-sans rounded duration-150 cursor-pointer hover:bg-zinc-200"
                    >
                      Return to Shop
                    </button>
                  </div>
                );
              }

              const productImages = productToRender.images?.length
                ? productToRender.images
                : [];
              const safeImageIndex = Math.min(activeImageIndex, productImages.length - 1);
              const activeProductImage = productImages[safeImageIndex] || '';
              const sizeOptions = productToRender.sizes || [];
              const colorOptions = productToRender.colors || [];
              const needsSize = sizeOptions.length > 0;
              const needsColor = colorOptions.length > 0;
              const selectedStock = getVariantStock(productToRender);
              const totalStock = getTotalStock(productToRender);
              const isPreorder = isPreorderProduct(productToRender);
              const selectedSizeForCart = chosenSize || 'OS';
              const selectedColorForCart = chosenColor || 'Default';
              const productQtyInCart = cart.reduce((total, item) => item.product.id === productToRender.id ? total + Number(item.quantity || 0) : total, 0);
              const selectedLineQtyInCart = cart.reduce((total, item) => (
                item.product.id === productToRender.id && item.size === selectedSizeForCart && item.color === selectedColorForCart
                  ? total + Number(item.quantity || 0)
                  : total
              ), 0);
              const maxAddQuantity = Math.max(0, Math.min(
                isPreorder ? 10 : selectedStock,
                10 - productQtyInCart,
                (isPreorder ? 10 : selectedStock) - selectedLineQtyInCart
              ));
              const safeChosenQuantity = Math.min(chosenQuantity, Math.max(1, maxAddQuantity || 1));
              const canAddProductToCart =
                (isPreorder || (!productToRender.isOutOfStock && selectedStock > 0)) &&
                (!needsSize || Boolean(chosenSize)) &&
                (!needsColor || Boolean(chosenColor)) &&
                maxAddQuantity > 0;
              const completeTheFitProducts = activeProducts
                .filter(p => p.id !== productToRender.id && p.categoryId !== productToRender.categoryId)
                .slice(0, 4);
              const nextImage = (delta: number) => {
                setActiveImageIndex((current) => (current + delta + productImages.length) % productImages.length);
              };

              return (
                <>
                  <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,0.95fr)_minmax(360px,0.75fr)] 2xl:grid-cols-[minmax(0,0.9fr)_minmax(420px,0.85fr)] gap-8 xl:gap-10 2xl:gap-16 pt-2">
                  
                  {/* Images and back path links */}
                  <div className="space-y-4">
                    <div
                      className="aspect-[4/5] w-full max-w-[520px] 2xl:max-w-[620px] mx-auto rounded-lg overflow-hidden border border-white/5 bg-transparent relative group touch-pan-y"
                      onTouchStart={productImages.length > 1 ? handleGalleryTouchStart : undefined}
                      onTouchEnd={productImages.length > 1 ? (event) => handleGalleryTouchEnd(event, () => nextImage(-1), () => nextImage(1)) : undefined}
                    >
                      {activeProductImage && (
                        <button
                          type="button"
                          onClick={() => openZoomImage(activeProductImage, productToRender.name)}
                          className="absolute inset-0 cursor-zoom-in"
                          aria-label={`Zoom ${productToRender.name} image`}
                        >
                          <img
                            src={activeProductImage}
                            alt={productToRender.name}
                            className="w-full h-full object-contain p-3 sm:p-6 transition-opacity duration-300"
                          />
                        </button>
                      )}
                      {productImages.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() => nextImage(-1)}
                            className="absolute left-3 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-black/70 border border-white/10 text-white/70 hover:text-white hover:border-white/30 flex items-center justify-center cursor-pointer"
                            aria-label="Previous image"
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => nextImage(1)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-black/70 border border-white/10 text-white/70 hover:text-white hover:border-white/30 flex items-center justify-center cursor-pointer"
                            aria-label="Next image"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                    {productImages.length > 1 && (
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {productImages.map((image, index) => (
                          <button
                            key={`${image}-${index}`}
                            type="button"
                            onClick={() => setActiveImageIndex(index)}
                            className={`h-16 w-16 shrink-0 rounded overflow-hidden border cursor-pointer ${
                              safeImageIndex === index ? 'border-white' : 'border-white/10 opacity-60 hover:opacity-100'
                            }`}
                            aria-label={`View image ${index + 1}`}
                          >
                            {image && <img src={image} alt="" className="h-full w-full object-contain p-1" />}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-4">
                      <button 
                        onClick={() => setView('shop')}
                        className="text-[11px] uppercase text-white/65 hover:text-white transition duration-150 cursor-pointer"
                      >
                        ← Back to Apparel Catalog
                      </button>
                    </div>
                  </div>

                  {/* Specific details panel */}
                    <div className="flex flex-col justify-start space-y-5 2xl:space-y-6 text-left">
                    <div className="border-b border-white/5 pb-4 2xl:pb-5 space-y-2">
                      <span className="text-[10px] font-sans tracking-[0.25em] text-[#d6cbbc] uppercase">{productToRender.categoryName || 'GENERAL APPAREL'}</span>
                      <h1 className="font-display font-light text-3xl sm:text-4xl 2xl:text-5xl tracking-normal uppercase text-white leading-tight font-sans">{productToRender.name}</h1>
                    </div>

                    {productToRender.shortDescription && (
                      <p className="text-sm text-white/65 leading-relaxed tracking-wide uppercase">
                        {productToRender.shortDescription}
                      </p>
                    )}

                    <div className="text-2xl font-bold tracking-tight text-white border-t border-white/5 pt-4">
                      {productToRender.salePrice > 0 && productToRender.salePrice < productToRender.price ? (
                        <div className="flex items-baseline gap-2.5">
                          <span className="text-red-400 font-bold text-2xl">{formatCurrency(productToRender.salePrice, { showCadNote: true })}</span>
                          <span className="text-xs text-white/55 line-through">{formatCurrency(productToRender.price)}</span>
                        </div>
                      ) : (
                        <span className="font-bold text-2xl">{formatCurrency(productToRender.price, { showCadNote: true })}</span>
                      )}
                    </div>

                    {sizeOptions.length > 0 && (
                      <div className="space-y-2.5 border-t border-white/5 pt-4">
                        <span className="text-[11px] uppercase tracking-widest text-[#d6cbbc] font-bold block">Size</span>
                        <div className="flex flex-wrap gap-2">
                          {sizeOptions.map(sz => (
                            <button
                              key={sz}
                              onClick={() => setChosenSize(sz)}
                              className={`px-5 py-3 border text-[11px] tracking-widest uppercase font-bold duration-150 cursor-pointer ${
                                chosenSize === sz 
                                  ? 'bg-white border-white text-black' 
                                  : 'bg-transparent border-white/10 text-white hover:border-white/30'
                              }`}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {colorOptions.length > 0 && (
                      <div className="space-y-2.5 border-t border-white/5 pt-4">
                        <span className="text-[11px] uppercase tracking-widest text-[#d6cbbc] font-bold block">Color</span>
                        <div className="flex flex-wrap gap-2">
                          {colorOptions.map(col => (
                            <button
                              key={col}
                              onClick={() => setChosenColor(col)}
                              className={`px-5 py-3 border text-[11px] uppercase tracking-wider font-semibold duration-150 cursor-pointer ${
                                chosenColor === col 
                                  ? 'bg-white border-white text-black' 
                                  : 'bg-transparent border-white/10 text-white/75 hover:border-white/30'
                              }`}
                            >
                              {col}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="text-[9.5px] font-sans tracking-widest text-white/55 uppercase mt-2 space-y-1">
                      <div>Availability: {isPreorder ? 'PREORDER AVAILABLE' : (productToRender.isOutOfStock || totalStock <= 0) ? 'OUT OF STOCK' : selectedStock > 0 ? 'IN STOCK' : 'SELECTED VARIANT SOLD OUT'}</div>
                      {isLowStock(productToRender) && !isPreorder && (
                        <div className="text-[#d6cbbc]">Only {selectedStock} left in this size/color.</div>
                      )}
                      {productToRender.stockLabel && productToRender.stockLabel !== 'permanent' && (
                        <div>Stock type: {String(productToRender.stockLabel).replace(/-/g, ' ')}</div>
                      )}
                    </div>

                    <div className="space-y-3 mt-4">
                      <div className="flex items-center justify-between gap-4 rounded border border-white/10 bg-black/35 px-4 py-3">
                        <div>
                          <span className="block text-[10px] uppercase tracking-widest text-[#d6cbbc] font-bold">Quantity</span>
                          <span className="block text-[9px] uppercase tracking-wider text-white/60 mt-1">
                            {maxAddQuantity > 0 ? `${maxAddQuantity} available to add` : 'Limit reached'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 rounded border border-white/10 bg-black px-2 py-1.5">
                          <button
                            type="button"
                            onClick={() => setChosenQuantity(current => Math.max(1, current - 1))}
                            disabled={safeChosenQuantity <= 1}
                            className="h-8 w-8 rounded text-white/50 hover:not-disabled:text-white disabled:opacity-25 flex items-center justify-center"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-8 text-center text-sm font-semibold text-white">{safeChosenQuantity}</span>
                          <button
                            type="button"
                            onClick={() => setChosenQuantity(current => Math.min(Math.max(1, maxAddQuantity || 1), current + 1))}
                            disabled={safeChosenQuantity >= maxAddQuantity}
                            className="h-8 w-8 rounded text-white/50 hover:not-disabled:text-white disabled:opacity-25 flex items-center justify-center"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-[1fr_auto] gap-3">
                      <button
                        disabled={!canAddProductToCart}
                        onClick={() => {
                          if (!canAddProductToCart) return;
                          addToCart(productToRender, selectedSizeForCart, selectedColorForCart, safeChosenQuantity);
                          setChosenQuantity(1);
                          setCartOpen(true);
                        }}
                        className="w-full bg-white hover:bg-neutral-200 text-black font-sans text-[10.5px] uppercase font-bold tracking-[0.2em] py-4 rounded duration-150 cursor-pointer disabled:bg-white/10 disabled:text-white/20 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        {isPreorder ? 'PREORDER ITEM' : (productToRender.isOutOfStock || totalStock <= 0) ? 'OUT OF STOCK' : selectedStock <= 0 ? 'VARIANT SOLD OUT' : 'ADD TO CART'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleWishlist(productToRender)}
                        className={`h-full aspect-square rounded border flex items-center justify-center transition cursor-pointer ${
                          productToRender.id && wishlistIds.includes(productToRender.id)
                            ? 'bg-white text-black border-white'
                            : 'bg-white/5 text-white/50 border-white/10 hover:text-white hover:border-white/30'
                        }`}
                        aria-label="Toggle wishlist"
                      >
                        <Heart className={`h-4 w-4 ${productToRender.id && wishlistIds.includes(productToRender.id) ? 'fill-current' : ''}`} />
                      </button>
                      </div>
                    </div>
                    {!canAddProductToCart && !isPreorder && !(productToRender.isOutOfStock || totalStock <= 0) && (
                      <p className="text-[11px] uppercase tracking-widest text-white/60">
                        Choose your size and color before adding this piece to your cart.
                      </p>
                    )}
                    {isPreorder && (
                      <p className="rounded border border-[#d6cbbc]/20 bg-[#d6cbbc]/10 p-3 text-[10px] uppercase tracking-wider leading-relaxed text-[#d6cbbc]/80">
                        This item is available for preorder. We'll email you when it's back in stock and being delivered.
                      </p>
                    )}
                    {selectedStock <= 0 && totalStock > 0 && chosenSize && chosenColor && (
                      <button
                        type="button"
                        onClick={() => requestVariantRestock(productToRender, chosenSize, chosenColor)}
                        className="w-full bg-white/5 hover:bg-white/10 text-white border border-white/10 rounded py-3 text-[10.5px] uppercase tracking-[0.18em] font-bold"
                      >
                        Notify me when this size/color restocks
                      </button>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3 gap-3">
                      <div className="rounded border border-[#d6cbbc]/20 bg-[#d6cbbc]/10 p-4 shadow-[0_0_24px_rgba(214,203,188,0.05)]">
                        <ShieldCheck className="h-4 w-4 text-[#d6cbbc] mb-2" />
                        <span className="block text-[10px] uppercase tracking-widest text-white font-bold">Secure Stripe Payment</span>
                        <span className="block text-[9px] uppercase tracking-wider text-white/45 mt-1">Encrypted checkout</span>
                      </div>
                      <div className="rounded border border-[#d6cbbc]/20 bg-[#d6cbbc]/10 p-4 shadow-[0_0_24px_rgba(214,203,188,0.05)]">
                        <Truck className="h-4 w-4 text-[#d6cbbc] mb-2" />
                        <span className="block text-[8px] uppercase tracking-[0.16em] leading-snug text-white font-bold">Shipping: Initial Product Fee + Duplicates</span>
                        <span className="block text-[7.5px] uppercase tracking-[0.12em] leading-snug text-white/45 mt-1">{SHIPPING_RATE_LABEL}</span>
                      </div>
                      <div className="rounded border border-[#d6cbbc]/20 bg-[#d6cbbc]/10 p-4 shadow-[0_0_24px_rgba(214,203,188,0.05)]">
                        <Clock3 className="h-4 w-4 text-[#d6cbbc] mb-2" />
                        <span className="block text-[8px] uppercase tracking-[0.16em] leading-snug text-white font-bold">Business-Day Timing</span>
                        <span className="block text-[7.5px] uppercase tracking-[0.12em] leading-snug text-white/45 mt-1">3-5 processing + 7-14 shipping. Weekends and holidays excluded.</span>
                      </div>
                    </div>
                    {productToRender.description && (
                      <div className="border-t border-white/5 pt-4">
                        <p className="text-base text-white/60 leading-relaxed tracking-wide">
                          {productToRender.description}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
                <Suspense fallback={
                  <div className="mt-16 max-w-5xl mx-auto space-y-6 border-t border-white/5 pt-12">
                    <SkeletonBlock className="h-3 w-48" />
                    <SkeletonBlock className="h-7 w-64" />
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                      <SkeletonBlock className="h-40 w-full" />
                      <SkeletonBlock className="h-40 w-full" />
                    </div>
                  </div>
                }>
                  <ProductReviews productId={productToRender.id} productToRender={productToRender} />
                </Suspense>
                {completeTheFitProducts.length > 0 && (
                  <section className="mt-14 border-t border-white/5 pt-8 space-y-6 text-left">
                    <div>
                      <span className="text-[9.5px] uppercase tracking-[0.25em] text-white/55 font-semibold">Recommended Products</span>
                      <h2 className="font-display font-light text-xl uppercase tracking-wider text-white/95 mt-1">Complete The Fit</h2>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 sm:gap-x-6 gap-y-10">
                      {completeTheFitProducts.map(product => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          onClick={() => {
                            openProduct(product);
                            navigateTo(`/product/${product.slug || product.id}`);
                          }}
                          isWishlisted={!!product.id && wishlistIds.includes(product.id)}
                          isRecentlyViewed={isRecentlyViewedProduct(product.id)}
                          onToggleWishlist={toggleWishlist}
                          onQuickAdd={quickAddProduct}
                          onQuickView={(product) => openQuickView(product, 'view')}
                        />
                      ))}
                    </div>
                  </section>
                )}
                <nav className="mt-14 border-t border-white/5 pt-8 text-left" aria-label="Related NOX Afterhours pages">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-xs uppercase tracking-wider">
                    <div className="space-y-3">
                      <h2 className="text-[10px] tracking-[0.3em] text-white/60 font-bold">Keep Shopping</h2>
                      <a href="/shop" onClick={(e) => { e.preventDefault(); setView('shop'); }} className="block text-white/65 hover:text-white">All Clothing</a>
                      {productToRender.categoryName && (
                        <a
                          href={`/category/${categories.find(c => c.id === productToRender.categoryId)?.slug || productToRender.categoryId}`}
                          onClick={(e) => {
                            e.preventDefault();
                            const categorySlug = categories.find(c => c.id === productToRender.categoryId)?.slug || productToRender.categoryId;
                            setView(`category-${categorySlug}`);
                          }}
                          className="block text-white/65 hover:text-white"
                        >
                          More {productToRender.categoryName}
                        </a>
                      )}
                    </div>
                    <div className="space-y-3">
                      <h2 className="text-[10px] tracking-[0.3em] text-white/60 font-bold">Categories</h2>
                      {activeCategories.slice(0, 6).map(cat => (
                        <a key={cat.id} href={`/category/${cat.slug}`} onClick={(e) => { e.preventDefault(); setView(`category-${cat.slug}`); }} className="block text-white/65 hover:text-white">
                          {cat.name}
                        </a>
                      ))}
                    </div>
                    <div className="space-y-3">
                      <h2 className="text-[10px] tracking-[0.3em] text-white/60 font-bold">Complete The Fit</h2>
                      {completeTheFitProducts
                        .map(product => (
                          <a key={product.id} href={`/product/${product.slug || product.id}`} onClick={(e) => { e.preventDefault(); openProduct(product); navigateTo(`/product/${product.slug || product.id}`); }} className="block text-white/65 hover:text-white">
                            {product.name}
                          </a>
                        ))}
                    </div>
                  </div>
                </nav>
              </>
              );
            })()}
          </div>
        ) : currentView === 'wishlist' ? (
          <div className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 py-10 lg:py-12 2xl:py-14 text-left font-sans">
            <div className="border-b border-white/5 pb-4 mb-10 flex items-end justify-between">
              <div>
                <span className="text-[10px] tracking-[0.3em] text-white/55 uppercase block">Pieces you're thinking about</span>
                <h1 className="font-display font-light text-2xl uppercase tracking-widest text-white/95 mt-1">Wishlist</h1>
              </div>
              <span className="text-[10px] text-[#d6cbbc] uppercase tracking-wider">{wishlistProducts.length} ITEMS</span>
            </div>

            {wishlistProducts.length === 0 ? (
              <div className="min-h-[300px] border border-dashed border-white/10 rounded-lg flex flex-col items-center justify-center text-center gap-4">
                <Heart className="h-8 w-8 text-white/45 stroke-[1]" />
                <p className="text-[11px] uppercase text-white/55 tracking-widest">Your wishlist is empty.</p>
                <button
                  onClick={() => setView('shop')}
                  className="px-6 py-3 bg-white text-black text-[10.5px] font-bold uppercase tracking-widest rounded transition duration-200 cursor-pointer hover:bg-neutral-200"
                >
                  Explore Apparel
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 sm:gap-x-6 2xl:gap-x-8 gap-y-10 sm:gap-y-12">
                {wishlistProducts.map(product => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onClick={() => {
                      openProduct(product);
                      navigateTo(`/product/${product.slug || product.id}`);
                    }}
                    isWishlisted={!!product.id && wishlistIds.includes(product.id)}
                    isRecentlyViewed={isRecentlyViewedProduct(product.id)}
                    onToggleWishlist={toggleWishlist}
                    onQuickAdd={quickAddProduct}
                    onQuickView={(product) => openQuickView(product, 'view')}
                  />
                ))}
              </div>
            )}
          </div>
        ) : currentView === 'cart' ? (
          /* DEDICATED FULL SCREEN CART PAGE */
          <div className="max-w-6xl xl:max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 2xl:px-10 py-10 2xl:py-12 text-left font-sans">
            <div className="border-b border-white/5 pb-4 mb-10 flex items-end justify-between font-sans">
              <div>
                <span className="text-[10px] tracking-[0.3em] text-white/55 uppercase block">Review before checkout</span>
                <h1 className="font-display font-light text-2xl uppercase tracking-widest text-white/95 mt-1">YOUR CART</h1>
              </div>
              <span className="text-[10px] text-[#d6cbbc] uppercase tracking-wider">{cart.length} ITEMS</span>
            </div>

            {cart.length === 0 ? (
              <div className="min-h-[300px] border border-dashed border-white/10 rounded-lg flex flex-col items-center justify-center text-center gap-4">
                <ShoppingBag className="h-8 w-8 text-white/45 stroke-[1]" />
                <p className="text-[11px] uppercase text-white/55 tracking-widest font-sans">Your shopping cart is empty.</p>
                <button 
                  onClick={() => setView('shop')}
                  className="px-6 py-3 bg-white text-black text-[10.5px] font-bold uppercase tracking-widest rounded transition duration-200 cursor-pointer hover:bg-neutral-200"
                >
                  Explore Apparel
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_420px] gap-8 2xl:gap-12">
                <div className="space-y-4 sm:space-y-6">
                  {cart.map((item, idx) => {
                    const isPreorder = isPreorderProduct(item.product);
                    const maxQuantity = Math.min(isPreorder ? 10 : item.product.inventory ?? 99, 10);
                    const productQtyWithoutLine = cart.reduce((total, cartItem, index) => (
                      index === idx || cartItem.product.id !== item.product.id ? total : total + Number(cartItem.quantity || 0)
                    ), 0);
                    const canIncreaseQuantity = item.quantity < maxQuantity && productQtyWithoutLine + item.quantity < 10;

                    return (
                    <div
                      key={`${item.product.id}-${item.size}-${item.color}-${idx}`}
                      className="grid grid-cols-[5.75rem_minmax(0,1fr)] sm:grid-cols-[6.5rem_minmax(0,1fr)_auto] lg:grid-cols-[7.5rem_minmax(0,1fr)_auto] gap-3 sm:gap-4 lg:gap-5 p-3.5 sm:p-4 lg:p-5 border border-white/5 bg-[#080808]/60 rounded-md relative text-left"
                    >
                      <button
                        type="button"
                        onClick={() => openProductForSelection(item.product)}
                        className="h-28 w-full sm:h-28 lg:h-32 rounded bg-transparent border border-white/5 overflow-hidden cursor-pointer hover:border-white/25 transition"
                        aria-label={`Open ${item.product.name}`}
                      >
                        {item.product.images?.[0] && (
                          <img
                            src={item.product.images[0]}
                            alt={item.product.name}
                            className="h-full w-full object-contain p-1"
                          />
                        )}
                      </button>
                      <div className="space-y-1.5 sm:space-y-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => openProductForSelection(item.product)}
                          className="block max-w-full text-left text-[11px] sm:text-[12px] lg:text-[13px] font-bold text-white uppercase break-words hover:text-[#d6cbbc] transition cursor-pointer"
                        >
                          {item.product.name}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 text-[9px] sm:text-[9.5px] text-white/65 uppercase font-medium">
                          <span>Size: <span className="text-white">{item.size}</span></span>
                          <span>•</span>
                          <span>Color: <span className="text-white">{item.color}</span></span>
                        </div>
                        {isPreorder && (
                          <span className="inline-flex rounded border border-[#d6cbbc]/30 bg-[#d6cbbc]/10 px-2 py-1 text-[8.5px] font-bold uppercase tracking-widest text-[#d6cbbc]">
                            Preorder
                          </span>
                        )}
                        <div className="text-[10.5px] sm:text-[11px] font-semibold text-white/85 pt-1">
                          {formatCurrency(((item.product.salePrice > 0 && item.product.salePrice < item.product.price) ? item.product.salePrice : item.product.price), { showCadNote: true })}
                        </div>
                      </div>

                      <div className="col-start-2 sm:col-start-auto flex flex-row sm:flex-col items-center sm:items-end justify-between gap-3 min-h-0 sm:min-h-[88px]">
                        <button 
                          onClick={() => {
                            const nextCart = cart.filter((_, i) => i !== idx);
                            setCart(nextCart);
                            localStorage.setItem('nox_cart_list', JSON.stringify(nextCart));
                          }}
                          className="p-1 text-white/55 hover:text-red-400 transition cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <div className="flex items-center gap-1.5 border border-white/10 rounded bg-black px-1.5 py-1 sm:px-2">
                          <button 
                            onClick={() => {
                              const nextCart = [...cart];
                              if (item.quantity > 1) {
                                nextCart[idx].quantity = item.quantity - 1;
                              } else {
                                nextCart.splice(idx, 1);
                              }
                              setCart(nextCart);
                              localStorage.setItem('nox_cart_list', JSON.stringify(nextCart));
                            }}
                            className="p-1 sm:p-0.5 text-white/65 hover:text-white transition cursor-pointer"
                          >
                            <Minus className="h-2.5 w-2.5" />
                          </button>
                          <span className="text-[10.5px] font-semibold text-white px-1.5">{item.quantity}</span>
                          <button 
                            onClick={() => {
                              if (!canIncreaseQuantity) return;
                              const nextCart = [...cart];
                              nextCart[idx].quantity = item.quantity + 1;
                              setCart(nextCart);
                              localStorage.setItem('nox_cart_list', JSON.stringify(nextCart));
                            }}
                            disabled={!canIncreaseQuantity}
                            className="p-1 sm:p-0.5 text-white/65 hover:not-disabled:text-white disabled:opacity-25 transition cursor-pointer"
                          >
                            <Plus className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>

                <div className="bg-[#070707]/90 border border-white/5 rounded-md p-6 h-fit space-y-6">
                  <h3 className="text-[11px] font-bold text-white uppercase tracking-widest border-b border-white/5 pb-2">Order Summary</h3>
                  
                  <div className="space-y-3 text-[10.5px] uppercase tracking-wider text-white/65">
                    <div className="flex flex-wrap justify-between gap-2 font-sans">
                      <span>Subtotal</span>
                      <span className="text-white font-semibold">{formatCurrency(cartSubtotal, { showCadNote: true })}</span>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2">
                      <span>Shipping</span>
                      <span className="text-white/60 font-semibold">Calculated at checkout</span>
                    </div>
                    <p className="text-[9px] leading-relaxed text-white/50 normal-case">
                      Shipping uses an initial product fee plus a duplicate item fee. Final rates calculate from your shipping address.
                    </p>
                    <div className="flex flex-wrap justify-between gap-2 border-t border-white/5 pt-3 text-white font-bold text-[11.5px]">
                      <span>SUBTOTAL BEFORE SHIPPING</span>
                      <span>{formatCurrency(cartSubtotal, { showCadNote: true })}</span>
                    </div>
                    {currency !== 'CAD' && (
                      <p className="text-[9px] leading-relaxed text-white/50 normal-case">
                        Display prices are estimates. Checkout is charged in CAD.
                      </p>
                    )}
                    {cart.some(item => isPreorderProduct(item.product)) && (
                      <p className="text-[9px] leading-relaxed text-[#d6cbbc]/75 normal-case">
                        Some items are preorder. We'll email you when they're back in stock and being delivered.
                      </p>
                    )}
                  </div>

                  <button
                    onClick={requestCheckout}
                    className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-sans text-[10.5px] uppercase font-bold tracking-[0.2em] transition cursor-pointer text-center block"
                  >
                    PROCEED TO SECURE CHECKOUT
                  </button>
                </div>

                {wishlistProducts.length > 0 && (
                  <div className="xl:col-span-2 border-t border-white/5 pt-8 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
                      <div>
                        <span className="text-[10px] tracking-[0.3em] text-white/55 uppercase block">Wishlist</span>
                        <h2 className="font-display font-light text-lg uppercase tracking-widest text-white/90 mt-1">Saved Items</h2>
                      </div>
                      <button
                        onClick={() => setView('wishlist')}
                        className="text-[9.5px] uppercase tracking-widest text-[#d6cbbc] hover:text-white underline cursor-pointer"
                      >
                        View Wishlist
                      </button>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      {wishlistProducts.slice(0, 4).map((product) => (
                        <div key={product.id} className="border border-white/5 bg-[#080808]/60 rounded p-3 flex gap-3 items-center">
                          <div className="h-[72px] w-14 rounded bg-transparent border border-white/5 overflow-hidden shrink-0">
                            <img src={product.images?.[0]} alt={product.name} className="h-full w-full object-contain p-1" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <span className="block text-[10px] uppercase text-white/80 break-words font-bold">{product.name}</span>
                            <span className="block text-[9px] text-white/60 mt-0.5">{formatCurrency(product.salePrice > 0 && product.salePrice < product.price ? product.salePrice : product.price, { showCadNote: true })}</span>
                            <button
                              type="button"
                              disabled={!isPreorderProduct(product) && (product.isOutOfStock || getTotalStock(product) <= 0)}
                        onClick={() => openProductForSelection(product)}
                        className="mt-2 text-[9px] uppercase tracking-widest text-white hover:text-[#d6cbbc] disabled:text-white/20 cursor-pointer disabled:cursor-not-allowed bg-transparent border-0 p-0"
                      >
                        Select options
                      </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : currentView === 'order-confirmation' ? (
          /* DEDICATED ORDER CONFIRMATION SCREEN */
          <div className="max-w-2xl mx-auto px-6 py-12 text-center font-sans space-y-8 animate-fade-in">
            {verifyingSession ? (
              <div className="space-y-4 py-12">
                <div className="h-8 w-8 border-2 border-white/10 border-t-white rounded-full animate-spin mx-auto" />
                <p className="text-[11px] uppercase text-white/45 tracking-[0.2em]">Verifying payment session...</p>
              </div>
            ) : verificationError ? (
              <div className="space-y-6 py-12">
                <div className="h-16 w-16 bg-red-950/20 border border-red-500/30 rounded-full flex items-center justify-center mx-auto text-red-400">
                  <AlertCircle className="h-8 w-8 stroke-[1.5]" />
                </div>
                <div className="space-y-2">
                  <span className="text-[10px] tracking-[0.25em] text-red-400 uppercase block font-bold">Verification Error</span>
                  <h1 className="font-display font-light text-2xl uppercase tracking-wider text-white mt-1">Payment Unverified</h1>
                  <p className="text-[11px] uppercase text-white/65 tracking-widest max-w-sm mx-auto mt-2">
                    {verificationError}
                  </p>
                </div>
                <div>
                  <button
                    onClick={() => setView('shop')}
                    className="bg-white hover:bg-neutral-200 text-black px-6 py-3 rounded font-sans text-[10.5px] uppercase tracking-[0.2em] font-bold transition cursor-pointer"
                  >
                    Return to Shop
                  </button>
                </div>
              </div>
            ) : !orderConfirmationReady || !stripeSuccessOrderNum ? (
              <div className="space-y-6 py-12">
                <div className="h-16 w-16 bg-white/5 border border-white/10 rounded-full flex items-center justify-center mx-auto text-white/45">
                  <ShoppingBag className="h-8 w-8 stroke-[1.5]" />
                </div>
                <div className="space-y-2">
                  <span className="text-[10px] tracking-[0.25em] text-white/60 uppercase block font-bold">No recent order</span>
                  <h1 className="font-display font-light text-2xl uppercase tracking-wider text-white mt-1">Order confirmation expired</h1>
                  <p className="text-[11px] uppercase text-white/65 tracking-widest max-w-sm mx-auto mt-2">
                    This page only appears right after a successful checkout.
                  </p>
                </div>
                <div>
                  <button
                    onClick={() => setView('shop')}
                    className="bg-white hover:bg-neutral-200 text-black px-6 py-3 rounded font-sans text-[10.5px] uppercase tracking-[0.2em] font-bold transition cursor-pointer"
                  >
                    Return to Shop
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="h-16 w-16 bg-emerald-950/30 border border-emerald-500/30 rounded-full flex items-center justify-center mx-auto text-emerald-400">
                  <Check className="h-8 w-8 stroke-[1.5]" />
                </div>
                <div className="space-y-3">
                  <span className="text-[10px] tracking-[0.25em] text-emerald-400 uppercase block font-bold">Thanks for shopping NOX. Afterhours</span>
                  <h1 className="font-display font-light text-3xl uppercase tracking-wider text-white mt-1">ORDER CONFIRMED</h1>
                  <p className="text-[11px] uppercase text-white/65 tracking-widest font-sans">
                    ORDER ID: {stripeSuccessOrderNum}
                  </p>
                </div>
                <div className="bg-[#090909] border border-white/5 p-6 rounded text-left space-y-4 text-[11px] uppercase tracking-wider text-white/50">
                  <p className="text-white font-bold text-center">What Happens Next</p>
                  <div className="border-t border-white/5 pt-3 space-y-2.5">
                    <p>A confirmation email has been sent to your email address.</p>
                    <p>We'll prepare your order and send tracking as soon as it ships.</p>
                    <p>Your order will also appear in your customer account.</p>
                  </div>
                </div>
                <div>
                  <button
                    onClick={() => setView('home')}
                    className="w-full bg-white hover:bg-neutral-200 text-black py-4 rounded font-sans text-[10.5px] uppercase tracking-[0.2em] font-bold transition cursor-pointer border-0"
                  >
                    Return to Shop
                  </button>
                </div>
              </>
            )}
          </div>
        ) : ['shipping-policy', 'refund-policy', 'privacy-policy', 'terms-of-service', 'cookie-notice', 'faq'].includes(currentView) ? (
          /* DEDICATED INFO/POLICY INLINE ROUTE PAGES */
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 py-8 text-left font-sans animate-fade-in">
            {/* Header section with brand watermark */}
            <div className="border-b border-white/5 pb-6 mb-10">
              <span className="text-[10px] tracking-[0.25em] text-[#d6cbbc]/60 uppercase block font-mono font-semibold">NOX AFTERHOURS CUSTOMER CARE</span>
              <h1 className="font-display font-light text-3xl uppercase tracking-wider text-white mt-1">
                {currentView === 'shipping-policy' ? 'SHIPPING POLICY' :
                 currentView === 'refund-policy' ? 'REFUND POLICY' :
                 currentView === 'privacy-policy' ? 'PRIVACY POLICY' :
                 currentView === 'terms-of-service' ? 'TERMS OF SERVICE' :
                 currentView === 'cookie-notice' ? 'COOKIE NOTICE' : 'FAQ'}
              </h1>
              <p className="text-[11px] uppercase tracking-wider text-white/65 block mt-2 font-mono">
                {currentView === 'shipping-policy' ? 'Clear expectations for shipping, delivery timing, and clothing order support.' :
                 currentView === 'refund-policy' ? 'How eligible refunds, store-credit exceptions, return shipping, and post-purchase review work.' :
                 currentView === 'privacy-policy' ? 'How we collect, use, and protect the information needed to run your order and account.' :
                 currentView === 'terms-of-service' ? 'The terms that keep purchases, accounts, and site use clear for everyone.' :
                 currentView === 'cookie-notice' ? 'How cookies help checkout, analytics, and NOX. Afterhours ads work properly.' : 'Real answers about shipping, accounts, taxes, drops, sizing, and support.'}
              </p>
            </div>

            {/* Grid layout */}
            <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 2xl:gap-8 items-start">
              {/* Left Column: Siderail Navigation Checklist */}
              <div className="xl:col-span-1 space-y-2 xl:sticky xl:top-28">
                <p className="hidden xl:block text-white/45 font-mono text-[9.5px] uppercase tracking-widest pl-3 mb-3">Helpful Pages</p>
                <button
                  type="button"
                  onClick={() => setHelpfulPagesOpen((open) => !open)}
                  className="xl:hidden w-full rounded border border-white/10 bg-white/[0.04] px-4 py-3 text-left text-white flex items-center justify-between gap-3"
                  aria-expanded={helpfulPagesOpen}
                  aria-controls="helpful-pages-list"
                >
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-white/80">Helpful Pages</span>
                  <ChevronDown className={`h-4 w-4 text-white/70 transition-transform ${helpfulPagesOpen ? 'rotate-180' : ''}`} />
                </button>
                <div id="helpful-pages-list" className={`${helpfulPagesOpen ? 'flex' : 'hidden'} xl:flex flex-col gap-1`}>
                  {[
                    { label: 'PRIVACY POLICY', view: 'privacy-policy', desc: 'How customer data is handled' },
                    { label: 'TERMS OF SERVICE', view: 'terms-of-service', desc: 'The rules for shopping with us' },
                    { label: 'SHIPPING POLICY', view: 'shipping-policy', desc: 'Delivery timing and support' },
                    { label: 'REFUND POLICY', view: 'refund-policy', desc: 'Refund review and payment return details' },
                    { label: 'COOKIE NOTICE', view: 'cookie-notice', desc: 'Checkout, analytics, and ads' },
                    { label: 'FAQ', view: 'faq', desc: 'Quick answers before you order' },
                  ].map((item) => {
                    const isActive = currentView === item.view;
                    return (
                      <button
                        key={item.view}
                        onClick={() => {
                          setView(item.view);
                          setHelpfulPagesOpen(false);
                        }}
                        className={`w-full text-left p-3.5 rounded transition duration-200 border cursor-pointer flex flex-col gap-1 relative ${
                          isActive
                            ? 'bg-white/10 border-white/20 text-white shadow-md'
                            : 'bg-transparent border-transparent text-white/65 hover:text-white/80 hover:bg-white/5'
                        }`}
                      >
                        {isActive && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-1/2 bg-white rounded-r" />
                        )}
                        <span className="font-mono text-[11.5px] tracking-wider font-semibold">{item.label}</span>
                        <span className={`text-[9.5px] font-sans ${isActive ? 'text-white/60' : 'text-white/50'}`}>{item.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Complete policy content page */}
              <div className="xl:col-span-3 bg-[#0a0a0a] border border-white/5 p-5 sm:p-6 lg:p-8 2xl:p-10 rounded shadow-2xl text-white">
                {currentView === 'shipping-policy' && (
                  <div className="space-y-6 text-[12px] tracking-wider text-white/65 leading-relaxed font-sans normal-case">
                    <p className="text-[11px] text-white/65 font-mono tracking-widest uppercase mb-4 border-b border-white/5 pb-2">LAST UPDATED: JUNE 2026</p>
                    
                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">1. Order Processing</p>
                      <p className="mt-2 text-neutral-300">
                        All orders are processed within <strong>3 to 5 business days</strong> after payment is received, unless otherwise stated on the product page. Processing times may be longer during high-volume periods, product drops, holidays, promotional events, or unexpected delays. Business days do not include weekends or holidays.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">2. Shipping Times</p>
                      <p className="mt-2 text-neutral-300">
                        After your order has been processed, estimated shipping time is typically <strong>7 to 14 business days</strong> for most common delivery areas. Shipping may take longer for less common, remote, rural, or hard-to-reach areas. Delivery times are estimates only and are not guaranteed.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">3. Shipping Rates</p>
                      <p className="mt-2 text-neutral-300">
                        Shipping is charged at <strong>$15.00 CAD for each new product</strong> in the order, plus <strong>$5.00 CAD for each duplicate item</strong> of that product for Canada and US orders. Orders outside Canada and the US are charged at <strong>$20.00 CAD for each new product</strong>, plus <strong>$7.50 CAD for each duplicate item</strong>.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">4. Tracking Information</p>
                      <p className="mt-2 text-neutral-300">
                        Once your order has been processed and shipped, you will receive a confirmation email with tracking information, if tracking is available. Please allow time for tracking updates to appear after the carrier receives the package.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">5. Shipping Delays</p>
                      <p className="mt-2 text-neutral-300">
                        NOX. Afterhours is not responsible for delays caused by shipping carriers, customs, weather, incorrect addresses, high shipping volume, remote delivery locations, or other events outside of our control. Once your order has been handed over to the shipping carrier, delivery timing is managed by the carrier.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">6. Incorrect Shipping Information</p>
                      <p className="mt-2 text-neutral-300">
                        Customers are responsible for entering the correct shipping address at checkout. If an order is returned due to an incorrect or incomplete address, the customer will be responsible for any additional shipping costs required to resend the order. NOX. Afterhours is not responsible for lost orders caused by incorrect shipping information provided by the customer.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">7. Lost, Stolen, or Delayed Packages</p>
                      <p className="mt-2 text-neutral-300">
                        Once an order has been handed over to the shipping carrier, NOX. Afterhours is not responsible for lost, stolen, or delayed packages. If your package is marked as delivered but you have not received it, please contact the shipping carrier directly.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">8. International Shipping</p>
                      <p className="mt-2 text-neutral-300">
                        International customers are responsible for any customs fees, import duties, taxes, or additional charges required by their country. NOX. Afterhours is not responsible for delays caused by customs processing.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">9. Returns for Clothing Orders</p>
                      <p className="mt-2 text-neutral-300">
                        Return requests must be submitted within <strong>14 days of delivery</strong>. Clothing must be unworn, unwashed, unaltered, free from stains, scents, cosmetics, pet hair, or customer-caused damage, and returned in original packaging where possible. Standard refunds are reviewed only for confirmed defective items, incorrect items, or the wrong size sent by NOX. Afterhours. Change of mind, buyer's remorse, customer-selected wrong size or colour, sale items, promotional purchases, and final-sale items are not standard eligible unless required by law.
                      </p>
                      <p className="mt-2 text-neutral-300">
                        Exceptions may be made at the discretion of NOX. Afterhours. Any discretionary exception outside the standard eligibility rules will be credited as a NOX. Afterhours store gift card or store credit, not refunded to the original payment method, unless required by law.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">10. Return Processing and Consumer Disclosures</p>
                      <p className="mt-2 text-neutral-300">
                        Approved returns are reviewed after the item is received and inspected. If approved under the standard eligibility rules, eligible refunds are issued to the original payment method within <strong>5 to 10 business days</strong>, subject to bank or payment processor timing. Discretionary exception credits are issued as a NOX. Afterhours store gift card or store credit. All prices are shown in Canadian Dollars before checkout, shipping is disclosed before purchase with Canada/US rates at <strong>$15.00 CAD per product plus $5.00 CAD per duplicate item</strong> and other countries at <strong>$20.00 CAD per product plus $7.50 CAD per duplicate item</strong>, and estimated processing and delivery windows are shown before purchase. Nothing in this policy limits non-waivable rights customers may have under applicable Canadian provincial consumer protection laws.
                      </p>
                    </div>

                    <div className="pt-4 border-t border-white/5">
                      <p className="text-white/65 font-mono text-[9.5px] uppercase tracking-widest font-bold">Contact Information</p>
                      <p className="text-neutral-300 mt-2 font-sans normal-case">If you have questions about an order, shipment, or return request, email <span className="text-white select-all">info@noxafterhours.com</span>.</p>
                    </div>
                  </div>
                )}

                {currentView === 'refund-policy' && (
                  <div className="space-y-6 text-[12px] tracking-wider text-white/65 leading-relaxed font-sans normal-case">
                    <p className="text-[11px] text-white/65 font-mono tracking-widest uppercase mb-4 border-b border-white/5 pb-2">LAST UPDATED: JUNE 2026</p>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">1. Refund Window</p>
                      <p className="mt-2 text-neutral-300">
                        Refund requests must be made within <strong>14 days of delivery</strong>. Requests made after 14 days will not be accepted.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">2. Refund Eligibility</p>
                      <p className="mt-2 text-neutral-300">
                        Standard refunds are reviewed only if:
                      </p>
                      <ul className="list-disc pl-5 mt-2 space-y-1.5 text-neutral-300">
                        <li>The item is confirmed defective on arrival.</li>
                        <li>The wrong item was packaged and sent by NOX. Afterhours.</li>
                        <li>The wrong size was sent by NOX. Afterhours.</li>
                      </ul>
                      <p className="text-red-400 font-bold font-mono text-[10.5px] uppercase tracking-wider mt-5">Refunds are not provided for:</p>
                      <ul className="list-disc pl-5 mt-1.5 space-y-1 text-red-300/80">
                        <li>Change of mind, buyer's remorse, or personal styling preference.</li>
                        <li>Customer ordering the wrong size or wrong item at checkout.</li>
                        <li>Carrier shipping delays or customs processing delays.</li>
                        <li>Items purchased on sale, with promotional discount codes, or final sale.</li>
                        <li>Gift cards.</li>
                        <li>Items damaged after delivery, worn, washed, or altered.</li>
                      </ul>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">3. Return Shipping Cost</p>
                      <p className="mt-2 text-neutral-300">
                        Customers are responsible for return shipping costs for discretionary returns, exception returns, size preference issues, customer-selected wrong items, change of mind, or any return not caused by a confirmed NOX. Afterhours error. If an item is confirmed defective on arrival, damaged before delivery, incorrect, or the wrong size due to a NOX. Afterhours error, NOX. Afterhours may provide a prepaid return label or reimburse reasonable standard tracked return shipping after review. Return shipping costs are not refundable unless approved by NOX. Afterhours or required by law. We recommend using a tracked shipping service because NOX. Afterhours is not responsible for return packages lost or damaged in transit.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">4. Refund Process</p>
                      <p className="mt-2 text-neutral-300">
                        Once your returned item is received and inspected, we will notify you whether your request has been approved or rejected. If approved under the standard refund eligibility rules, your refund will be issued to your original payment method. Please allow <strong>5 to 10 business days</strong> for the refund to appear, depending on your bank or payment provider.
                      </p>
                      <p className="mt-2 text-neutral-300">
                        Exceptions may be made at the discretion of NOX. Afterhours. Any discretionary exception outside the standard eligibility rules will be credited as a NOX. Afterhours store gift card or store credit, not refunded to the original payment method, unless required by law.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">5. Original Shipping Fees</p>
                      <p className="mt-2 text-neutral-300">
                        Original shipping fees are non-refundable unless the refund is required by law or the shipping issue was caused by a confirmed NOX. Afterhours error. If your refund is approved, the refund usually applies only to the eligible item cost.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">6. Partial Refunds</p>
                      <p className="mt-2 text-neutral-300">
                        Partial refunds or partial credits may be granted at our discretion in limited situations. This may include items returned with missing packaging, signs of handling, or other issues that affect the condition of the item. If a partial credit is approved as a discretionary exception outside the standard eligibility rules, it will be credited as a NOX. Afterhours store gift card or store credit unless required by law.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">7. Exchanges</p>
                      <p className="mt-2 text-neutral-300">
                        Exchanges may be offered only if the item received was confirmed defective, incorrect, or the wrong size was sent by NOX. Afterhours. Exchanges are subject to product availability. If the original item is no longer available, we may issue a standard eligible refund to the original payment method, or provide a NOX. Afterhours store gift card or store credit where the approval is a discretionary exception.
                      </p>
                    </div>

                    <div className="pt-4 border-t border-white/5">
                      <p className="text-white/65 font-mono text-[9.5px] uppercase tracking-widest font-bold">Contact Information</p>
                      <p className="text-neutral-300 mt-2 font-sans normal-case">If you have questions about refund statuses, reach out to <span className="text-white select-all">info@noxafterhours.com</span>.</p>
                    </div>
                  </div>
                )}

                {currentView === 'privacy-policy' && (
                  <div className="space-y-6 text-[12px] tracking-wider text-white/65 leading-relaxed font-sans normal-case">
                    <p className="text-[11px] text-white/65 font-mono tracking-widest uppercase mb-4 border-b border-white/5 pb-2">LAST UPDATED: JUNE 2026</p>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">1. Information We Collect</p>
                      <p className="mt-2 text-neutral-300">
                        We collect personal details necessary to process secure e-commerce transactions:
                      </p>
                      <ul className="list-disc pl-5 mt-2 space-y-1.5 text-neutral-300">
                        <li><strong>Identity & Location:</strong> Full name, billing address, shipping address, email address, phone number.</li>
                        <li><strong>Transactions:</strong> Order details, transaction totals, and payment status safely processed by Stripe (NOX. Afterhours does not store or see credit card credentials).</li>
                        <li><strong>Usage Data:</strong> Device specifications, browser types, IP addresses, cookie preferences, and interaction history.</li>
                      </ul>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">2. How We Use Your Information</p>
                      <p className="mt-2 text-neutral-300">
                        We use collected data to run the store and support customers:
                      </p>
                      <ul className="list-disc pl-5 mt-2 space-y-1.5 text-neutral-300">
                        <li>To process, fulfill, ship, and trace completed orders.</li>
                        <li>To send transactional updates, e.g., order confirmations and tracking information.</li>
                        <li>To secure transactions, detect anomalies, prevent fraudulent activities, and maintain site integrity.</li>
                        <li>To send voluntary brand newsletters, collections promotions, or exclusive drop invitations if opted-in.</li>
                      </ul>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">3. Marketing Communications</p>
                      <p className="mt-2 text-neutral-300">
                        By subscribing to the NOX email database or opting in during checking out, you authorize receiving digital communication regarding product drops, promotions, restocks, and exclusive announcements. Subscribers can opt out at any point via the unsubscribe link embedded in marketing emails.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">4. Sharing Your Information</p>
                      <p className="mt-2 text-neutral-300">
                        We do not rent, sell, or trade personal data. Information is only shared with accredited operational associates to execute fulfillment, including:
                      </p>
                      <ul className="list-disc pl-5 mt-2 space-y-1.5 text-neutral-300">
                        <li>Payment processors (Stripe) to authenticate transactions.</li>
                        <li>Logistics and shipping carriers (Canada Post, UPS, DHL, FedEx) to achieve physical deliveries.</li>
                        <li>Hosting, database, and marketing service engines ensuring platform continuity.</li>
                        <li>Legal authorities if explicitly mandated by regulatory laws or to defend intellectual integrity.</li>
                      </ul>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">4A. PIPEDA Notice and Service Providers</p>
                      <p className="mt-2 text-neutral-300">
                        The NOX Projects collects, uses, and discloses personal information for purposes a reasonable customer would expect when buying NOX. Afterhours clothing, creating an account, requesting support, or interacting with this website. This includes names, emails, phone numbers, billing and shipping addresses, order history, device information, IP address, browser information, cookie identifiers, fraud-prevention signals, and communication records. We share only what is reasonably necessary with third-party service providers such as Stripe or other payment processors, Firebase and hosting/database providers, shipping carriers, email providers, analytics tools, and advertising platforms.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">4B. International Privacy Rights</p>
                      <p className="mt-2 text-neutral-300">
                        Depending on where you live, including Canada, the European Economic Area, the United Kingdom, California, or other privacy jurisdictions, you may have rights to access, correct, delete, port, restrict, object to, or withdraw consent for certain personal information. You may also opt out of marketing communications and certain advertising tracking where available. Submit privacy requests to <span className="text-white select-all">info@noxafterhours.com</span>. We may verify your identity before processing a request.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">5. Cookies</p>
                      <p className="mt-2 text-neutral-300">
                        Our website implements cookies to track session states (e.g., keeping items in your cart) and analyze general traffic behaviors. Customers can tweak cookie authorizations through browser settings, though doing so might cause checkout or display issues.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">6. Data Security</p>
                      <p className="mt-2 text-neutral-300">
                        We take reasonable security measures to protect customer information. Still, no online system is completely risk-free, so we cannot guarantee perfect security.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">7. Your Rights</p>
                      <p className="mt-2 text-neutral-300">
                        Depending on jurisdiction, customers maintain the right to inspect, correct, delete, or limit personal information stored in our databases. To exercise these privileges, submit a signed request to <span className="text-white select-all">info@noxafterhours.com</span>.
                      </p>
                    </div>
                  </div>
                )}

                {currentView === 'terms-of-service' && (
                  <div className="space-y-6 text-[12px] tracking-wider text-white/65 leading-relaxed font-sans normal-case">
                    <p className="text-[11px] text-white/65 font-mono tracking-widest uppercase mb-4 border-b border-white/5 pb-2">LAST UPDATED: JUNE 2026</p>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">1. General Overview</p>
                      <p className="mt-2 text-neutral-300">
                        This platform is operated by <strong>The NOX Projects</strong>, an Alberta sole proprietorship operating <strong>NOX. Afterhours</strong> for clothing. By accessing our web space, creating an account, or purchasing clothing, you agree to these Terms of Service including our privacy, shipping, return, and refund policies.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">2. Eligibility & Use</p>
                      <p className="mt-2 text-neutral-300">
                        By using this site, you confirm that you are at least the age of majority in your province, state, or country of residence, or that you have permission from a parent or guardian. This site is intended for personal shopping and customer account use.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">3. Products & Availability</p>
                      <p className="mt-2 text-neutral-300">
                        Products may be released in limited quantities and may not restock after selling out. We do our best to show product details, sizing, and colors accurately, but screens can display color differently. Prices, availability, and drop plans may change without notice.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">4. Order Placement & Rules</p>
                      <p className="mt-2 text-neutral-300">
                        We may limit, decline, or cancel orders where reasonably necessary because of suspected fraud, reseller activity, system abuse, incorrect customer addresses, inventory errors, payment issues, or legal restrictions. If an order is cancelled after payment is captured, any eligible refund will be returned to the original payment method.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">5. Pricing & Payments</p>
                      <p className="mt-2 text-neutral-300">
                        All pricing is denoted in <strong>Canadian Dollars (CAD)</strong> unless stated otherwise. Transactions must be concluded successfully at checkout before processing begins.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">6. Shipping & Handover</p>
                      <p className="mt-2 text-neutral-300">
                        Orders require <strong>3 to 5 business days</strong> to process before carrier handoff. Delivery takes approximately <strong>7 to 14 business days</strong> for standard destinations. NOX. Afterhours is not responsible for carrier delays, customs delays, theft after delivery, or tracking delays once the parcel is handed to the carrier, except where applicable law requires otherwise.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">7. User Accounts</p>
                      <p className="mt-2 text-neutral-300">
                        Registered customers are responsible for keeping their passwords and login credentials secure. Contact us immediately if you believe your account has been accessed without permission.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">8. Intellectual Property & Prohibited Activities</p>
                      <p className="mt-2 text-neutral-300">
                        Site content, brand names, product photographs, graphics, layouts, and drop concepts belong to NOX. Afterhours, The NOX Projects, or their licensors. Copying, redistribution, scraping, reverse engineering, or commercial use of site assets without written permission is prohibited.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">9. Limitation of Liability</p>
                      <p className="mt-2 text-neutral-300">
                        To the maximum extent permitted by law, The NOX Projects, its owner, contractors, and NOX. Afterhours are not liable for indirect, incidental, special, punitive, or consequential damages resulting from site downtime, carrier delays, service interruptions, or use of purchased garments. Our total liability for any claim related to a clothing order will not exceed the amount paid by the customer for that specific order, except where applicable consumer law provides a non-waivable remedy.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">10. Governing Law</p>
                      <p className="mt-2 text-neutral-300">
                        All contracts, online clothing sales, account activity, and billing disputes are governed by the laws of the Province of Alberta and the federal laws of Canada applicable in Alberta, without regard to conflict-of-law rules. Any dispute must be handled in Alberta unless applicable consumer law requires otherwise.
                      </p>
                    </div>
                  </div>
                )}

                {currentView === 'cookie-notice' && (
                  <div className="space-y-6 text-[12px] tracking-wider text-white/65 leading-relaxed font-sans normal-case">
                    <p className="text-[11px] text-white/65 font-mono tracking-widest uppercase mb-4 border-b border-white/5 pb-2">LAST UPDATED: JUNE 2026</p>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">1. Functional Cookies</p>
                      <p className="mt-2 text-neutral-300">
                        NOX. Afterhours uses functional cookies and similar technologies to keep the site working. These may remember cart contents, checkout session state, login status, fraud-prevention signals, and selected site preferences. Disabling functional cookies may prevent account, cart, or checkout features from working correctly.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">2. Analytics and Advertising Pixels</p>
                      <p className="mt-2 text-neutral-300">
                        We may use analytics tools and tracking pixels for streetwear advertising, campaign measurement, retargeting, audience analytics, conversion reporting, and performance testing. These tools may collect device data, browser data, IP address, cookie identifiers, page views, referral source, and purchase-event signals. Where required, non-essential advertising cookies are controlled by consent or opt-out tools.
                      </p>
                    </div>

                    <div>
                      <p className="text-white font-semibold border-b border-white/10 pb-1.5 uppercase font-mono text-[11.5px] tracking-widest">3. Your Choices</p>
                      <p className="mt-2 text-neutral-300">
                        You can block or delete cookies through your browser settings. You may also opt out of marketing emails at any time. Some jurisdictions provide additional rights to opt out of sale, sharing, profiling, or targeted advertising. Send privacy or tracking requests to <span className="text-white select-all">info@noxafterhours.com</span>.
                      </p>
                    </div>
                  </div>
                )}

                {currentView === 'faq' && (
                  <div className="space-y-6 text-[12px] tracking-wider text-white/50 leading-relaxed font-sans normal-case">
                    <p className="text-[11px] text-white/65 font-mono tracking-widest uppercase mb-4 border-b border-white/5 pb-2">LAST UPDATED: JUNE 2026</p>
                    {faqs.length > 0 ? (
                      faqs.map((faq) => (
                        <div key={faq.id} className="space-y-2 text-left">
                          <p className="text-white font-semibold border-b border-white/5 pb-1 uppercase font-mono text-[11px] tracking-wider">Q: {faq.question}</p>
                          <p className="text-neutral-300">A: {faq.answer}</p>
                        </div>
                      ))
                    ) : (
                      DEFAULT_FAQS.map((faq) => (
                        <div key={faq.id} className="space-y-2 text-left">
                          <p className="text-white font-semibold border-b border-white/5 pb-1 uppercase font-mono text-[11px] tracking-wider">Q: {faq.question}</p>
                          <p className="text-neutral-300">A: {faq.answer}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}

              </div>
            </div>
            
            <div className="mt-12 flex justify-between items-center border-t border-white/5 pt-6">
              <button 
                onClick={() => setView('shop')}
                className="px-5 py-2.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-sans text-[10.5px] uppercase tracking-widest rounded-md cursor-pointer transition font-mono font-semibold"
              >
                Back to Shop
              </button>
            </div>
          </div>
        ) : currentView === 'collections' ? (
          /* ALL COLLECTIONS OVERVIEW PAGE */
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 py-8 space-y-8 2xl:space-y-10">
            <div className="border-b border-white/5 pb-4 text-left">
              <span className="font-sans text-[10px] tracking-[0.25em] text-white/55 uppercase block font-semibold">Our Collections</span>
              <h2 className="font-display font-light text-2xl uppercase tracking-widest text-white/95 mt-1">Collections</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6 2xl:gap-8 text-left">
              {collections.map((drop) => {
                const dropProds = products.filter(p => p.status === 'active' && (p.dropId === drop.id || p.dropSlug === drop.slug));
                return (
                  <div
                    key={drop.id}
                    onClick={() => setView(`drop-${drop.slug}`)}
                    className="group relative min-h-[300px] xl:min-h-[330px] 2xl:min-h-[360px] overflow-hidden rounded border border-white/5 cursor-pointer bg-[#080808]"
                  >
                    {drop.image ? (
                      <img
                        src={drop.image}
                        alt={drop.name}
                        className="absolute inset-0 h-full w-full object-cover opacity-65 transition-transform duration-700 group-hover:scale-105"
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[#101010]" aria-hidden="true" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/55 to-black/10" />

                    <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-8">
                      <div className="max-w-xl space-y-3">
                        <h3 className="font-display text-2xl sm:text-3xl font-light uppercase tracking-wider text-white group-hover:underline decoration-white/30">
                          {drop.name}
                        </h3>
                        <p className="font-sans text-[11px] sm:text-[12px] uppercase tracking-wider leading-relaxed text-white/65 line-clamp-3">
                          {drop.description}
                        </p>
                        <div className="flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
                          <span className="font-sans text-[10px] font-bold uppercase tracking-[0.22em] text-white/45">
                            {dropProds.length} {dropProds.length === 1 ? 'Item' : 'Items'}
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-sans text-[11px] font-bold uppercase tracking-[0.22em] text-white">
                            Explore Collection
                            <ArrowRight className="h-4 w-4" />
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : currentView === 'gift-cards' ? (
          <Suspense fallback={<StorefrontPageSkeleton view="gift-cards" />}>
            <GiftCardPurchasePage />
          </Suspense>
        ) : currentView === 'gift-card-balance' ? (
          <section className="px-4 sm:px-6 lg:px-10 py-14 min-h-[70vh] max-w-2xl mx-auto">
            <div className="mb-8">
              <span className="text-[10px] tracking-[0.3em] text-white/55 uppercase block">Gift cards</span>
              <h2 className="font-display font-light text-2xl uppercase tracking-widest text-white/95 mt-1">BALANCE CHECKER</h2>
              <p className="text-[11.5px] uppercase tracking-wider text-white/45 mt-3 leading-relaxed">
                Enter the 16-digit card number and 3-digit PIN to view the remaining balance.
              </p>
            </div>
            <form onSubmit={handleGiftCardBalanceCheck} className="bg-[#090909] border border-white/5 p-6 rounded space-y-4">
              <div>
                <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1">Gift Card Number</label>
                <input
                  value={giftCardNumber}
                  onChange={(e) => setGiftCardNumber(e.target.value)}
                  inputMode="numeric"
                  placeholder="16 digit card number"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] uppercase tracking-widest focus:outline-none focus:border-white/30 text-white"
                />
              </div>
              <div>
                <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1">PIN</label>
                <input
                  value={giftCardPin}
                  onChange={(e) => setGiftCardPin(e.target.value)}
                  inputMode="numeric"
                  maxLength={3}
                  placeholder="3 digit PIN"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] uppercase tracking-widest focus:outline-none focus:border-white/30 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={giftCardStatus.type === 'loading'}
                className="w-full bg-white hover:bg-neutral-200 disabled:bg-white/50 disabled:cursor-not-allowed text-black py-3 rounded font-sans text-[10.5px] uppercase tracking-[0.2em] font-bold duration-150 cursor-pointer"
              >
                {giftCardStatus.type === 'loading' ? 'CHECKING...' : 'CHECK BALANCE'}
              </button>
              {giftCardStatus.message && (
                <div className={`text-[11px] uppercase tracking-widest mt-4 text-center leading-relaxed ${giftCardStatus.type === 'error' ? 'text-red-400' : 'text-green-400'}`}>
                  {giftCardStatus.message}
                </div>
              )}
            </form>
          </section>
        ) : currentView === 'contact' ? (
          /* CONTACT PAGE */
          <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-8 text-left font-sans">
            <div className="border-b border-white/5 pb-4">
              <span className="text-[10px] tracking-[0.3em] text-white/55 uppercase block">Need help?</span>
              <h2 className="font-display font-light text-2xl uppercase tracking-widest text-white/95 mt-1">CONTACT SUPPORT</h2>
            </div>

            <div className="bg-[#090909] border border-white/5 p-6 rounded space-y-4 text-[11.5px] uppercase tracking-wider text-white/50">
              <p className="text-white font-bold">Send us the details and we'll get back to you.</p>
              <div className="space-y-2 border-t border-white/5 pt-3">
                <p className="flex items-center gap-2 text-white/90">
                  <Mail className="h-4 w-4 text-white/65" />
                  <span>EMAIL: info@noxafterhours.com</span>
                </p>
                <a
                  href="https://www.instagram.com/noxafterhour/"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 text-white/90 hover:text-white transition"
                  aria-label="Instagram @noxafterhour"
                >
                  <Instagram className="h-4 w-4 text-white/65" />
                  <span>INSTAGRAM: @noxafterhour</span>
                </a>
                <p className="flex items-center gap-2 text-white/90">
                  <ShieldCheck className="h-4 w-4 text-white/65" />
                  <span>RESPONSE TIME: usually 48-72 hours</span>
                </p>
              </div>
            </div>

            <form onSubmit={handleContactSubmit} className="space-y-4">
              <input
                type="text"
                value={contactWebsite}
                onChange={(e) => setContactWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                className="hidden"
                aria-hidden="true"
                name="website"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Full name"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] uppercase tracking-widest focus:outline-none focus:border-white/30 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] uppercase tracking-widest focus:outline-none focus:border-white/30 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1">Reason for Contact</label>
                <textarea
                  required
                  value={contactReason}
                  onChange={(e) => setContactReason(e.target.value)}
                  rows={4}
                  placeholder="Message"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] uppercase tracking-wider focus:outline-none focus:border-white/30 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={contactStatus.type === 'loading'}
                className="w-full bg-white hover:bg-neutral-200 disabled:bg-white/50 disabled:cursor-not-allowed text-black py-3 rounded font-sans text-[10.5px] uppercase tracking-[0.2em] font-bold duration-150 cursor-pointer"
              >
                {contactStatus.type === 'loading' ? 'SENDING...' : 'SEND MESSAGE'}
              </button>
              {contactStatus.message && (
                <div className={`text-[11px] uppercase tracking-widest mt-4 text-center ${contactStatus.type === 'error' ? 'text-red-400' : 'text-green-400'}`}>
                  {contactStatus.message}
                </div>
              )}
            </form>
          </div>
        ) : (
          /* GENERAL SHOP VIEW FOR APPAREL CATALOGS */
          <div className="max-w-[1700px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-14 py-8 lg:py-10 font-sans">
            
            {/* Sector Title header */}
            <div className="flex flex-col gap-1 text-left mb-6 pb-4 border-b border-white/5">
              <h2 className="font-display font-light text-2xl uppercase tracking-widest text-white/95">
                {currentView.startsWith('category-') 
                  ? `${categories.find(c => c.slug === currentView.replace('category-', ''))?.name || 'Category'}`
                  : currentView.startsWith('drop-')
                  ? `${collections.find(d => d.slug === currentView.replace('drop-', ''))?.name || 'Collection'}`
                  : currentView === 'shop-sale'
                  ? 'Sale'
                  : 'All Products'}
              </h2>
            </div>

            {/* FILTERS PANEL */}
            <section className="bg-[#080808] border border-white/5 rounded-lg p-4 sm:p-6 mb-12 text-left text-[11px] space-y-4">
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((open) => !open)}
                className="w-full border border-white/10 bg-white/5 hover:bg-white/10 rounded px-3 py-2.5 text-[10px] uppercase tracking-widest text-white/75 font-bold flex items-center justify-between cursor-pointer"
              >
                <span>{mobileFiltersOpen ? 'Hide Filters' : 'Show Filters'}</span>
                <ChevronRight className={`h-3.5 w-3.5 transition-transform ${mobileFiltersOpen ? 'rotate-90' : ''}`} />
              </button>

              <div className={`${mobileFiltersOpen ? 'grid' : 'hidden'} grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 md:gap-5 2xl:gap-6`}>

              {/* Category selector */}
              <div className="space-y-2">
                <span className="text-[9.5px] uppercase tracking-widest text-[#d6cbbc]/95 font-semibold block">Category</span>
                <select
                  value={filterCategory}
                  onChange={(e) => { setFilterCategory(e.target.value); setView('shop'); }}
                  className="w-full bg-black border border-white/10 rounded px-3 py-2.5 tracking-wider focus:outline-none focus:border-white/30 text-white cursor-pointer"
                >
                  <option value="all">All Categories</option>
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* Collections drop selector */}
              <div className="space-y-2">
                <span className="text-[9.5px] uppercase tracking-widest text-[#d6cbbc]/95 font-semibold block">Drop</span>
                <select
                  value={filterDrop}
                  onChange={(e) => { setFilterDrop(e.target.value); setView('shop'); }}
                  className="w-full bg-black border border-white/10 rounded px-3 py-2.5 tracking-wider focus:outline-none focus:border-white/30 text-white cursor-pointer"
                >
                  <option value="all">All Drops</option>
                  {collections.map(d => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>

              {/* Price filter range */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-[9.5px] uppercase tracking-widest text-[#d6cbbc]/95 font-semibold">
                  <span>Max Price</span>
                  <span className="text-white font-bold">{formatCurrency(filterPriceRange, { showCadNote: true, maximumFractionDigits: 0 })}</span>
                </div>
                <input
                  type="range"
                  min="40"
                  max="300"
                  step="5"
                  value={filterPriceRange}
                  onChange={(e) => setFilterPriceRange(Number(e.target.value))}
                  className="w-full accent-white h-1.5 bg-white/10 rounded-lg cursor-pointer mt-3"
                />
              </div>

              {/* Sort selector dropdown */}
              <div className="space-y-2">
                <span className="text-[9.5px] uppercase tracking-widest text-[#d6cbbc]/95 font-semibold block">Sort By</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full bg-black border border-white/10 rounded px-3 py-2.5 tracking-wider focus:outline-none focus:border-white/30 text-white cursor-pointer"
                >
                  <option value="newest">Newest</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                  <option value="drop-name">Drop Name</option>
                  <option value="best-seller">Best Sellers</option>
                </select>
              </div>

              </div>

            </section>

            {/* Filter tags summary */}
            {(filterCategory !== 'all' || filterDrop !== 'all' || filterStatus !== 'all' || searchQuery.trim() !== '') && (
              <div className="flex flex-wrap items-center gap-2 mb-8">
                <span className="text-[9px] uppercase tracking-widest text-white/55 font-bold">FILTERS ENGAGED:</span>
                
                {searchQuery.trim() !== '' && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="bg-white/5 border border-white/10 rounded-full px-3 py-1 flex items-center gap-1.5 text-[9.5px] uppercase hover:bg-white/10 transition"
                  >
                    Query: "{searchQuery}" <X className="h-2.5 w-2.5 text-white/65" />
                  </button>
                )}
                {filterCategory !== 'all' && (
                  <button
                    onClick={() => setFilterCategory('all')}
                    className="bg-white/5 border border-white/10 rounded-full px-3 py-1 flex items-center gap-1.5 text-[9.5px] uppercase hover:bg-white/10 transition"
                  >
                    Category: {categories.find(c => c.id === filterCategory)?.name} <X className="h-2.5 w-2.5 text-white/65" />
                  </button>
                )}
                {filterDrop !== 'all' && (
                  <button
                    onClick={() => setFilterDrop('all')}
                    className="bg-white/5 border border-white/10 rounded-full px-3 py-1 flex items-center gap-1.5 text-[9.5px] uppercase hover:bg-white/10 transition"
                  >
                    Drop: {collections.find(d => d.id === filterDrop)?.name} <X className="h-2.5 w-2.5 text-white/65" />
                  </button>
                )}
                
                <button
                  onClick={() => { setSearchQuery(''); setFilterCategory('all'); setFilterDrop('all'); setFilterStatus('all'); setView('shop'); }}
                  className="text-[9.5px] hover:text-white uppercase transition text-white/65 underline ml-2 cursor-pointer"
                >
                  CLEAR FILTERS
                </button>
              </div>
            )}

            {/* Empty grid state */}
            {finalDisplayCatalog.length === 0 ? (
              <div className="min-h-[250px] border border-dashed border-white/10 rounded-lg flex flex-col items-center justify-center text-center gap-3">
                <ShoppingBag className="h-8 w-8 text-white/45 stroke-[1]" />
                <p className="text-[11px] uppercase text-white/55 tracking-widest">No products found matching your search.</p>
              </div>
            ) : (
              /* PRODUCTS MAIN GRID */
              <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 sm:gap-x-6 xl:gap-x-8 2xl:gap-x-10 gap-y-10 sm:gap-y-12 2xl:gap-y-16">
                {finalDisplayCatalog.map(product => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onClick={() => {
                      openProduct(product);
                      navigateTo(`/product/${product.slug || product.id}`);
                    }}
                    isWishlisted={!!product.id && wishlistIds.includes(product.id)}
                    isRecentlyViewed={isRecentlyViewedProduct(product.id)}
                    onToggleWishlist={toggleWishlist}
                    onQuickAdd={quickAddProduct}
                    onQuickView={(product) => openQuickView(product, 'view')}
                  />
                ))}
              </div>
              {filterCategory !== 'all' && activeProducts.some(product => product.categoryId !== filterCategory) && (
                <section className="mt-16 border-t border-white/5 pt-8 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 text-left">
                    <div>
                      <span className="text-[9.5px] uppercase tracking-[0.25em] text-white/55 font-semibold">Recommended Products</span>
                      <h2 className="font-display font-light text-xl uppercase tracking-wider text-white/95 mt-1">Complete The Fit</h2>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 sm:gap-x-6 gap-y-10">
                    {activeProducts
                      .filter(product => product.categoryId !== filterCategory)
                      .slice(0, 4)
                      .map(product => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          onClick={() => {
                            openProduct(product);
                            navigateTo(`/product/${product.slug || product.id}`);
                          }}
                          isWishlisted={!!product.id && wishlistIds.includes(product.id)}
                          isRecentlyViewed={isRecentlyViewedProduct(product.id)}
                          onToggleWishlist={toggleWishlist}
                          onQuickAdd={quickAddProduct}
                          onQuickView={(product) => openQuickView(product, 'view')}
                        />
                      ))}
                  </div>
                </section>
              )}
              </>
            )}

          </div>
        )}
      </main>

      <nav aria-label="Explore NOX AFTERHOURS" className="border-t border-white/10 bg-[#050505] px-6 py-8 sm:px-10 lg:px-14">
        <div className="mx-auto grid max-w-[1500px] gap-7 md:grid-cols-3">
          <div className="space-y-3">
            <h2 className="font-mono text-[10px] font-bold uppercase tracking-[0.3em] text-white/45">Explore Streetwear</h2>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/70">
              <a href="/shop" onClick={(e) => { e.preventDefault(); setView('shop'); }} className="hover:text-white">Shop Calgary streetwear</a>
              <a href="/collections" onClick={(e) => { e.preventDefault(); setView('collections'); }} className="hover:text-white">Explore clothing collections</a>
              <a href="/sale" onClick={(e) => { e.preventDefault(); setView('shop-sale'); }} className="hover:text-white">Shop streetwear sale</a>
              <a href="/gift-cards" onClick={(e) => { e.preventDefault(); setView('gift-cards'); }} className="hover:text-white">Buy NOX gift cards</a>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="font-mono text-[10px] font-bold uppercase tracking-[0.3em] text-white/45">Shop Categories</h2>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/70">
              {(activeCategories.length > 0 ? activeCategories : BOOTSTRAP_CATEGORIES).map(category => (
                <a
                  key={`interlink-${category.id || category.slug}`}
                  href={`/category/${category.slug}`}
                  onClick={(e) => { e.preventDefault(); setView(`category-${category.slug}`); }}
                  className="hover:text-white"
                >
                  Shop NOX {category.name}
                </a>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="font-mono text-[10px] font-bold uppercase tracking-[0.3em] text-white/45">Help & Brand</h2>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-white/70">
              <a href="/faq" onClick={(e) => { e.preventDefault(); setView('faq'); }} className="hover:text-white">Streetwear shopping FAQ</a>
              <a href="/shipping-policy" onClick={(e) => { e.preventDefault(); setView('shipping-policy'); }} className="hover:text-white">Canadian shipping information</a>
              <a href="/refund-policy" onClick={(e) => { e.preventDefault(); setView('refund-policy'); }} className="hover:text-white">Returns and refunds</a>
              <a href="/contact" onClick={(e) => { e.preventDefault(); setView('contact'); }} className="hover:text-white">Contact NOX Projects</a>
            </div>
          </div>
        </div>
      </nav>

      {/* FOOTER COVENANT */}
      <footer id="brand-core-footer" className="border-t border-white/10 bg-black relative z-20 text-left font-sans">
        <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] border-b border-white/10">
          <div className="min-h-[150px] px-6 sm:px-10 lg:px-14 py-6 sm:py-8 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl leading-[0.98] font-semibold tracking-normal text-white max-w-xl">
                Build your afterhours uniform.
              </h2>
              <button
                onClick={() => setView('shop')}
                className="group inline-flex items-center gap-5 bg-transparent border-0 pl-0 text-white cursor-pointer"
              >
                <span className="text-[11px] uppercase tracking-[0.22em] font-bold">Shop the latest drop</span>
                <span className="h-px w-10 bg-white/40 group-hover:w-14 group-hover:bg-white transition-all" />
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div>
              <img src="/nox-logo-small.png" alt="NOX" className="h-7 w-auto nox-logo-on-dark" width="420" height="175" loading="lazy" decoding="async" />
            </div>
          </div>

          <div className="border-t lg:border-t-0 lg:border-l border-white/10 px-6 sm:px-10 py-6 sm:py-8 flex items-center">
            <div className="space-y-3">
              <h3 className="text-[10px] uppercase tracking-[0.35em] text-white/45 font-bold">Connect</h3>
              <div className="flex flex-col sm:flex-row lg:flex-col 2xl:flex-row sm:items-center lg:items-start 2xl:items-center gap-3 sm:gap-5 lg:gap-3 2xl:gap-5 text-white/70">
                <a href="mailto:info@noxafterhours.com" className="inline-flex items-center gap-2 hover:text-white transition" aria-label="Email NOX Afterhours">
                  <Mail className="h-4.5 w-4.5" />
                  <span className="text-xs">info@noxafterhours.com</span>
                </a>
                <a
                  href="https://www.instagram.com/noxafterhour/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 hover:text-white transition"
                  aria-label="Instagram @noxafterhour"
                >
                  <Instagram className="h-4.5 w-4.5" />
                  <span className="text-xs">@noxafterhour</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[0.92fr_0.92fr_1.08fr_1.28fr] 2xl:grid-cols-[1fr_1fr_1.25fr_1.45fr] border-b border-white/10">
          <div className="px-6 sm:px-10 lg:px-7 xl:px-9 2xl:px-14 py-5 sm:py-6 lg:py-7 border-b md:border-r lg:border-b-0 border-white/10 space-y-3">
            <h3 className="text-[10px] uppercase tracking-[0.35em] text-white/45 font-bold">Sitemap</h3>
            <div className="grid grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 gap-x-6 gap-y-2.5 text-xs uppercase tracking-wider text-white font-bold">
              <a href="/" onClick={(e) => { e.preventDefault(); setView('home'); }} className="hover:text-[#d6cbbc] cursor-pointer text-left pl-0">Home</a>
              <a href="/shop" onClick={(e) => { e.preventDefault(); setView('shop'); }} className="hover:text-[#d6cbbc] cursor-pointer text-left pl-0">Shop</a>
              <a href="/collections" onClick={(e) => { e.preventDefault(); setView('collections'); }} className="hover:text-[#d6cbbc] cursor-pointer text-left pl-0">Collections</a>
              <a href="/gift-cards" onClick={(e) => { e.preventDefault(); setView('gift-cards'); }} className="hover:text-[#d6cbbc] cursor-pointer text-left pl-0">Gift Cards</a>
              <a href="/wishlist" onClick={(e) => { e.preventDefault(); setView('wishlist'); }} className="hover:text-[#d6cbbc] cursor-pointer text-left pl-0">Wishlist</a>
              <a href="/cart" onClick={(e) => { e.preventDefault(); setView('cart'); }} className="hover:text-[#d6cbbc] cursor-pointer text-left pl-0">Cart</a>
              <a href="/contact" onClick={(e) => { e.preventDefault(); setView('contact'); }} className="hover:text-[#d6cbbc] cursor-pointer text-left pl-0">Contact</a>
            </div>
          </div>

          <div className="px-6 sm:px-10 lg:px-7 xl:px-9 2xl:px-10 py-5 sm:py-6 lg:py-7 border-b lg:border-b-0 lg:border-r border-white/10 space-y-3">
            <h3 className="text-[10px] uppercase tracking-[0.35em] text-white/45 font-bold">Shop By Category</h3>
            <div className="grid grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 gap-x-6 gap-y-2.5 text-xs uppercase tracking-wider text-white/65 font-bold">
              <a href="/sale" onClick={(e) => { e.preventDefault(); setView('shop-sale'); }} className="hover:text-white cursor-pointer text-left pl-0">Sale</a>
              {activeCategories.length === 0 ? (
                <a href="/shop" onClick={(e) => { e.preventDefault(); setView('shop'); }} className="hover:text-white cursor-pointer text-left pl-0">All Categories</a>
              ) : (
                activeCategories.map(cat => (
                  <a key={cat.id} href={`/category/${cat.slug}`} onClick={(e) => { e.preventDefault(); setView(`category-${cat.slug}`); }} className="hover:text-white cursor-pointer text-left pl-0">
                    {cat.name}
                  </a>
                ))
              )}
            </div>
          </div>

          <div className="px-6 sm:px-10 lg:px-7 xl:px-9 2xl:px-10 py-5 sm:py-6 lg:py-7 border-b md:border-r lg:border-b-0 border-white/10 space-y-3">
            <h3 className="text-[10px] uppercase tracking-[0.35em] text-white/45 font-bold">Customer Care</h3>
            <div className="grid grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 gap-x-6 gap-y-2.5 text-xs uppercase tracking-wider text-white/65 font-bold">
              <a href="/account" onClick={(e) => { e.preventDefault(); setView('account'); }} className="hover:text-white cursor-pointer text-left pl-0">Account</a>
              <a href="/privacy-policy" onClick={(e) => { e.preventDefault(); setView('privacy-policy'); }} className="hover:text-white cursor-pointer text-left pl-0">Privacy Policy</a>
              <a href="/terms-of-service" onClick={(e) => { e.preventDefault(); setView('terms-of-service'); }} className="hover:text-white cursor-pointer text-left pl-0">Terms of Service</a>
              <a href="/shipping-policy" onClick={(e) => { e.preventDefault(); setView('shipping-policy'); }} className="hover:text-white cursor-pointer text-left pl-0">Shipping Policy</a>
              <a href="/refund-policy" onClick={(e) => { e.preventDefault(); setView('refund-policy'); }} className="hover:text-white cursor-pointer text-left pl-0">Refund Policy</a>
              <a href="/gift-cards" onClick={(e) => { e.preventDefault(); setView('gift-cards'); }} className="hover:text-white cursor-pointer text-left pl-0">Buy Gift Cards</a>
              <a href="/gift-card-balance" onClick={(e) => { e.preventDefault(); setView('gift-card-balance'); }} className="hover:text-white cursor-pointer text-left pl-0">Gift Card Balance</a>
              <a href="/cookie-notice" onClick={(e) => { e.preventDefault(); setView('cookie-notice'); }} className="hover:text-white cursor-pointer text-left pl-0">Cookie Notice</a>
              <a href="/faq" onClick={(e) => { e.preventDefault(); setView('faq'); }} className="hover:text-white cursor-pointer text-left pl-0">FAQ</a>
            </div>
          </div>

          <div className="px-6 sm:px-10 lg:px-7 xl:px-9 2xl:px-10 py-5 sm:py-6 lg:py-7 space-y-5 flex flex-col justify-between">
            <div className="space-y-3">
              <h3 className="text-[10px] uppercase tracking-[0.35em] text-white/45 font-bold">Brand Statement</h3>
              <p className="text-xs sm:text-sm leading-relaxed text-white font-semibold max-w-xl">
                Limited-run streetwear built for late nights, heavy rotation, and clean everyday silhouettes. Designed in Alberta for the ones who move after hours.
              </p>
            </div>
            <div className="space-y-1.5">
              <a
                href="/terms-of-service"
                onClick={(e) => { e.preventDefault(); setView('terms-of-service'); }}
                className="block text-[10px] uppercase tracking-[0.28em] text-white/60 hover:text-white/55"
              >
                NOX. Afterhours by THE NOX PROJECTS © 2026
              </a>
              <p className="max-w-xl text-[9px] uppercase tracking-[0.18em] leading-relaxed text-white/45">
                NOX. Afterhours is operated by The NOX Projects. All billing, transactions, and corporate liabilities are processed directly under The NOX Projects.
              </p>
              <a
                href="https://www.noxstdio.com/"
                target="_blank"
                rel="noreferrer"
                className="inline-block text-[9px] uppercase tracking-[0.2em] text-white/50 hover:text-white/50"
              >
                Check out NOX. Studio
              </a>
            </div>
          </div>
        </div>
      </footer>

      {!cookieConsent && (
        <div className="fixed bottom-4 left-4 right-4 z-[88] mx-auto max-w-3xl rounded border border-white/10 bg-black/95 p-4 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <p className="flex-1 text-[11px] uppercase tracking-widest leading-relaxed text-white/55">
              NOX. Afterhours uses functional cookies for cart/account checkout and analytics cookies to understand site traffic. You can accept or keep browsing with browser-level controls.
            </p>
            <button
              type="button"
              onClick={() => {
                localStorage.setItem('nox_cookie_consent', 'accepted');
                setCookieConsent(true);
              }}
              className="rounded bg-white px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-black"
            >
              Accept
            </button>
          </div>
        </div>
      )}

      <AnimatePresence>
        {zoomImage && (
          <div
            className="fixed inset-0 z-[96] flex items-center justify-center bg-black/95 p-4 sm:p-8"
            onWheel={(event) => event.preventDefault()}
          >
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeZoomImage}
              className="absolute inset-0 cursor-zoom-out"
              aria-label="Close image zoom"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="relative z-10 h-full w-full max-w-6xl overflow-hidden"
              onTouchStart={handleZoomTouchStart}
              onTouchMove={handleZoomTouchMove}
              onTouchEnd={handleZoomTouchEnd}
              onTouchCancel={handleZoomTouchEnd}
              onWheel={handleZoomWheel}
              onMouseDown={handleZoomMouseDown}
              onMouseMove={handleZoomMouseMove}
              onMouseUp={handleZoomMouseEnd}
              onMouseLeave={handleZoomMouseEnd}
            >
              <img
                src={zoomImage.src}
                alt={zoomImage.alt}
                className={`h-full w-full object-contain select-none [touch-action:none] ${zoomMouseDragging ? 'cursor-grabbing' : zoomScale > 1 ? 'cursor-grab' : 'cursor-zoom-in'}`}
                style={{
                  transform: `translate3d(${zoomOffset.x}px, ${zoomOffset.y}px, 0) scale(${zoomScale})`,
                  transformOrigin: 'center',
                  transition: zoomTouchRef.current || zoomMouseDragging ? 'none' : 'transform 140ms ease-out'
                }}
                draggable={false}
              />
              <button
                type="button"
                onClick={closeZoomImage}
                className="absolute right-0 top-0 h-10 w-10 rounded-full border border-white/10 bg-black/70 text-white/70 hover:text-white hover:border-white/30 flex items-center justify-center"
                aria-label="Close image zoom"
              >
                <X className="h-5 w-5" />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {quickViewProduct && (() => {
          const product = quickViewProduct;
          const productImages = product.images?.length
            ? product.images
            : [];
          const safeImageIndex = Math.min(quickViewImageIndex, productImages.length - 1);
          const activeQuickViewImage = productImages[safeImageIndex] || '';
          const sizeOptions = product.sizes || [];
          const colorOptions = product.colors || [];
          const needsSize = sizeOptions.length > 0;
          const needsColor = colorOptions.length > 0;
          const totalStock = getTotalStock(product);
          const isPreorder = isPreorderProduct(product);
          const canAdd =
            (isPreorder || (!product.isOutOfStock && totalStock > 0)) &&
            (!needsSize || Boolean(quickViewSize)) &&
            (!needsColor || Boolean(quickViewColor));
          const hasSalePrice = product.salePrice > 0 && product.salePrice < product.price;

          return (
            <div className="fixed inset-0 z-[92] flex items-center justify-center p-3 sm:p-6 bg-black/85">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setQuickViewProduct(null)}
                className="absolute inset-0"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 14 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 14 }}
                transition={{ duration: 0.18 }}
                className="relative z-10 w-full max-w-5xl max-h-[92dvh] overflow-y-auto rounded border border-white/10 bg-[#070707] text-white shadow-2xl"
                role="dialog"
                aria-modal="true"
                aria-label={`Quick view ${product.name}`}
              >
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#070707]/95 px-4 sm:px-5 py-3">
                  <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-white/45">
                    {quickViewMode === 'add' ? 'Quick Add' : 'Quick View'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuickViewProduct(null)}
                    className="h-8 w-8 rounded-full border border-white/10 bg-white/5 text-white/60 hover:text-white hover:border-white/30 flex items-center justify-center"
                    aria-label="Close quick view"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[0.9fr_1fr] gap-6 p-4 sm:p-6">
                  <div className="space-y-3">
                    <div
                      className="relative aspect-[4/5] rounded border border-white/5 bg-transparent overflow-hidden touch-pan-y"
                      onTouchStart={productImages.length > 1 ? handleGalleryTouchStart : undefined}
                      onTouchEnd={productImages.length > 1 ? (event) => handleGalleryTouchEnd(
                        event,
                        () => setQuickViewImageIndex((current) => (current - 1 + productImages.length) % productImages.length),
                        () => setQuickViewImageIndex((current) => (current + 1) % productImages.length)
                      ) : undefined}
                    >
                      {activeQuickViewImage && (
                        <button
                          type="button"
                          onClick={() => openZoomImage(activeQuickViewImage, product.name)}
                          className="absolute inset-0 cursor-zoom-in"
                          aria-label={`Zoom ${product.name} image`}
                        >
                          <img src={activeQuickViewImage} alt={product.name} className="h-full w-full object-contain p-3 sm:p-5" />
                        </button>
                      )}
                      {productImages.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() => setQuickViewImageIndex((current) => (current - 1 + productImages.length) % productImages.length)}
                            className="absolute left-3 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full border border-white/10 bg-black/70 text-white/70 hover:text-white"
                            aria-label="Previous image"
                          >
                            <ChevronLeft className="h-4 w-4 mx-auto" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuickViewImageIndex((current) => (current + 1) % productImages.length)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full border border-white/10 bg-black/70 text-white/70 hover:text-white"
                            aria-label="Next image"
                          >
                            <ChevronRight className="h-4 w-4 mx-auto" />
                          </button>
                        </>
                      )}
                    </div>
                    {productImages.length > 1 && (
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {productImages.map((image, index) => (
                          <button
                            key={`${image}-${index}`}
                            type="button"
                            onClick={() => setQuickViewImageIndex(index)}
                            className={`h-14 w-14 shrink-0 rounded border overflow-hidden ${safeImageIndex === index ? 'border-white' : 'border-white/10 opacity-60 hover:opacity-100'}`}
                            aria-label={`View image ${index + 1}`}
                          >
                            {image && <img src={image} alt="" className="h-full w-full object-contain p-1" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-5 text-left">
                    <div className="space-y-2 border-b border-white/5 pb-4">
                      <span className="text-[10px] uppercase tracking-[0.25em] text-[#d6cbbc]">{product.categoryName || 'GENERAL APPAREL'}</span>
                      <h2 className="font-display text-2xl sm:text-3xl font-light uppercase tracking-wide leading-tight">{product.name}</h2>
                    </div>

                    {product.shortDescription && (
                      <p className="text-xs sm:text-sm uppercase tracking-wide leading-relaxed text-white/60">{product.shortDescription}</p>
                    )}

                    <div className="text-xl font-bold text-white">
                      {hasSalePrice ? (
                        <div className="flex items-baseline gap-2.5">
                          <span className="text-red-400">{formatCurrency(product.salePrice, { showCadNote: true })}</span>
                          <span className="text-xs text-white/55 line-through">{formatCurrency(product.price)}</span>
                        </div>
                      ) : (
                        <span>{formatCurrency(product.price, { showCadNote: true })}</span>
                      )}
                    </div>

                    {sizeOptions.length > 0 && (
                      <div className="space-y-2">
                        <span className="block text-[10px] uppercase tracking-widest text-[#d6cbbc] font-bold">Size</span>
                        <div className="flex flex-wrap gap-2">
                          {sizeOptions.map(size => (
                            <button
                              key={size}
                              type="button"
                              onClick={() => setQuickViewSize(size)}
                              className={`px-4 py-2.5 rounded border text-[10px] uppercase tracking-widest font-bold ${quickViewSize === size ? 'bg-white text-black border-white' : 'bg-transparent text-white/75 border-white/10 hover:border-white/30'}`}
                            >
                              {size}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {colorOptions.length > 0 && (
                      <div className="space-y-2">
                        <span className="block text-[10px] uppercase tracking-widest text-[#d6cbbc] font-bold">Color</span>
                        <div className="flex flex-wrap gap-2">
                          {colorOptions.map(color => (
                            <button
                              key={color}
                              type="button"
                              onClick={() => setQuickViewColor(color)}
                              className={`px-4 py-2.5 rounded border text-[10px] uppercase tracking-wider font-semibold ${quickViewColor === color ? 'bg-white text-black border-white' : 'bg-transparent text-white/75 border-white/10 hover:border-white/30'}`}
                            >
                              {color}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1 text-[9.5px] uppercase tracking-widest text-white/60">
                      <div>Availability: {isPreorder ? 'PREORDER AVAILABLE' : (product.isOutOfStock || totalStock <= 0) ? 'OUT OF STOCK' : 'IN STOCK'}</div>
                      {product.stockLabel && product.stockLabel !== 'permanent' && (
                        <div>Stock type: {String(product.stockLabel).replace(/-/g, ' ')}</div>
                      )}
                    </div>

                    {isPreorder && (
                      <p className="rounded border border-[#d6cbbc]/20 bg-[#d6cbbc]/10 p-3 text-[10px] uppercase tracking-wider leading-relaxed text-[#d6cbbc]/80">
                        This item is available for preorder. We'll email you when it's back in stock and being delivered.
                      </p>
                    )}

                    <div className="grid grid-cols-[1fr_auto] gap-3">
                      <button
                        type="button"
                        disabled={!canAdd}
                        onClick={() => {
                          if (!canAdd) return;
                          addToCart(product, quickViewSize || 'OS', quickViewColor || 'Default');
                          setQuickViewProduct(null);
                        }}
                        className="w-full rounded bg-white py-3.5 text-[10.5px] font-bold uppercase tracking-[0.2em] text-black hover:bg-neutral-200 disabled:bg-white/10 disabled:text-white/25 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        {isPreorder ? 'Preorder Item' : (product.isOutOfStock || totalStock <= 0) ? 'Out Of Stock' : 'Add To Cart'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleWishlist(product)}
                        className={`aspect-square rounded border px-4 flex items-center justify-center ${product.id && wishlistIds.includes(product.id) ? 'bg-white text-black border-white' : 'bg-white/5 text-white/60 border-white/10 hover:text-white hover:border-white/30'}`}
                        aria-label="Toggle wishlist"
                      >
                        <Heart className={`h-4 w-4 ${product.id && wishlistIds.includes(product.id) ? 'fill-current' : ''}`} />
                      </button>
                    </div>

                    {!canAdd && !(product.isOutOfStock || totalStock <= 0) && (
                      <p className="text-[10px] uppercase tracking-widest text-white/60">Choose your size and color before adding this piece.</p>
                    )}

                    {product.description && (
                      <div className="border-t border-white/5 pt-4">
                        <p className="text-sm leading-relaxed tracking-wide text-white/60">{product.description}</p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded border border-[#d6cbbc]/20 bg-[#d6cbbc]/10 p-3">
                        <ShieldCheck className="h-4 w-4 text-[#d6cbbc] mb-2" />
                        <span className="block text-[9px] uppercase tracking-widest text-white font-bold">Secure Stripe Payment</span>
                      </div>
                      <div className="rounded border border-[#d6cbbc]/20 bg-[#d6cbbc]/10 p-3">
                        <Truck className="h-4 w-4 text-[#d6cbbc] mb-2" />
                        <span className="block text-[8px] uppercase tracking-[0.16em] leading-snug text-white font-bold">Shipping: Initial Product Fee + Duplicates</span>
                        <span className="block text-[7.5px] uppercase tracking-[0.12em] leading-snug text-white/65 mt-1">{SHIPPING_RATE_LABEL}</span>
                      </div>
                      <div className="rounded border border-[#d6cbbc]/20 bg-[#d6cbbc]/10 p-3">
                        <Clock3 className="h-4 w-4 text-[#d6cbbc] mb-2" />
                        <span className="block text-[9px] uppercase tracking-widest text-white font-bold">Business-Day Timing</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openProductForSelection(product)}
                      className="w-full rounded border border-white/10 bg-white/5 py-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white hover:bg-white/10"
                    >
                      View Full Product Page
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* SECURE CART SYSTEM SLIDEOUT DRAWER */}
      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        setCart={setCart}
        onCheckout={() => {
          requestCheckout();
        }}
        onViewCart={() => {
          setCartOpen(false);
          setView('cart');
        }}
        wishlistProducts={wishlistProducts}
        onAddWishlistItem={openProductForSelection}
        onOpenProduct={openProductForSelection}
      />

      <AnimatePresence>
        {checkoutAccountPromptOpen && (
          <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/85">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCheckoutAccountPromptOpen(false)}
              className="absolute inset-0"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="relative w-full max-w-md bg-[#080808] border border-white/10 rounded p-7 text-center space-y-5 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setCheckoutAccountPromptOpen(false)}
                className="absolute top-4 right-4 h-8 w-8 rounded-full border border-white/10 bg-white/5 text-white/55 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
                aria-label="Close account prompt"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="h-12 w-12 rounded-full border border-white/10 bg-white/5 flex items-center justify-center mx-auto">
                <UserIcon className="h-5 w-5 text-white/70" />
              </div>
              <div className="space-y-2">
                <span className="text-[10px] uppercase tracking-[0.25em] text-[#d6cbbc] font-bold">Account Required</span>
                <h2 className="text-xl uppercase tracking-wider text-white font-display">Create an account before checkout</h2>
                <p className="text-[11px] uppercase tracking-wider text-white/45 leading-relaxed">
                  You need a customer account to continue to payment and save your order history.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCheckoutAccountPromptOpen(false);
                  setView('account');
                }}
                className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded text-[10.5px] uppercase tracking-[0.2em] font-bold cursor-pointer"
              >
                Create Account / Sign In
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}

