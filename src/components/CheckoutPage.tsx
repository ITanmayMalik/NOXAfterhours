import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CreditCard, CheckCircle2, Ticket, Loader2, AlertCircle, ShieldCheck, Truck, Clock3 } from 'lucide-react';
import { loadStripe, type StripePaymentElementOptions } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { CartItem } from './CartDrawer';
import { getApiUrl, getAppCheckHeaders } from '../lib/api';
import { db } from '../lib/firebase';
import { getFirebaseAuth } from '../lib/firebaseAuth';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { navigateTo } from '../lib/navigation';
import { useCurrency } from '../lib/currency';
import { isPreorderProduct } from '../lib/productVariants';
import { getShippingTotalForCountry, SHIPPING_RATE_LABEL } from '../lib/shipping';

interface CheckoutPageProps {
  cart: CartItem[];
  onBack: () => void;
  onOrderPlaced?: () => void;
}

const stripePublishableKey = ((import.meta as any).env || {}).VITE_STRIPE_PUBLISHABLE_KEY || '';
const stripePromise = stripePublishableKey ? loadStripe(stripePublishableKey) : null;
const auth = getFirebaseAuth();

function EmbeddedPaymentForm({
  paymentIntentId,
  onPaid,
  onError
}: {
  paymentIntentId: string;
  onPaid: (paymentIntentId: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [paying, setPaying] = useState(false);
  const paymentElementOptions: StripePaymentElementOptions = {
    layout: 'tabs'
  };

  const handlePaymentSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!stripe || !elements) return;

    setPaying(true);
    onError('');

    const result = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
      confirmParams: {
        return_url: `${window.location.origin}/order-confirmation`
      }
    });

    if (result.error) {
      onError(result.error.message || 'Payment could not be completed.');
      setPaying(false);
      return;
    }

    const paidIntentId = result.paymentIntent?.id || paymentIntentId;
    if (result.paymentIntent?.status === 'succeeded') {
      try {
        await onPaid(paidIntentId);
      } catch (err: any) {
        onError(err.message || 'Payment succeeded, but order verification failed. Contact support with your payment reference.');
        setPaying(false);
      }
    } else {
      onError(`Payment status: ${result.paymentIntent?.status || 'pending'}.`);
      setPaying(false);
    }
  };

  return (
    <form onSubmit={handlePaymentSubmit} className="space-y-5">
      <PaymentElement options={paymentElementOptions} />
      <button
        type="submit"
        disabled={!stripe || !elements || paying}
        className="w-full bg-white hover:bg-neutral-200 disabled:bg-white/10 text-black disabled:text-white/30 py-4 rounded font-mono text-[11.5px] uppercase tracking-[0.2em] flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed font-bold transition duration-200"
      >
        {paying ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            PROCESSING PAYMENT...
          </>
        ) : (
          <>
            <CreditCard className="h-4 w-4" />
            PAY SECURELY
          </>
        )}
      </button>
    </form>
  );
}

export default function CheckoutPage({ cart, onBack, onOrderPlaced }: CheckoutPageProps) {
  const { currency, formatCurrency } = useCurrency();
  // Customer shipping info
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [street1, setStreet1] = useState('');
  const [street2, setStreet2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [postal, setPostal] = useState('');
  const [country, setCountry] = useState('');
  const [savedAddress, setSavedAddress] = useState<any | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [addressAutocompleteStatus, setAddressAutocompleteStatus] = useState('');
  const streetInputRef = useRef<HTMLInputElement | null>(null);

  // Coupons
  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<any | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [validatingPromo, setValidatingPromo] = useState(false);

  // General checkout load states
  const [submittingCheckout, setSubmittingCheckout] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [acceptedLegalTerms, setAcceptedLegalTerms] = useState(false);
  const [emailConsent, setEmailConsent] = useState(false);
  const [clientSecret, setClientSecret] = useState('');
  const [paymentIntentId, setPaymentIntentId] = useState('');
  const [giftCardNumber, setGiftCardNumber] = useState('');
  const [giftCardPin, setGiftCardPin] = useState('');
  const [giftCardStatus, setGiftCardStatus] = useState<{ type: 'success' | 'error' | null; message: string } | null>(null);
  const [appliedGiftCard, setAppliedGiftCard] = useState<{ code: string; cardLast4: string; balance: number; discount: number; status: string; expiresAt: string } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'stripe' | 'giftcard'>('stripe');

  const getSubtotal = () => {
    return cart.reduce((acc, item) => {
      const price = item.product.salePrice > 0 && item.product.salePrice < item.product.price
        ? item.product.salePrice
        : item.product.price;
      return acc + price * item.quantity;
    }, 0);
  };

  const subtotal = getSubtotal();
  const hasPreorderItems = cart.some(item => isPreorderProduct(item.product));
  const googleMapsApiKey = ((import.meta as any).env || {}).VITE_GOOGLE_MAPS_API_KEY || '';
  const getCheckoutItemsPayload = () => cart.map(item => ({
    productId: item.product.id || '',
    quantity: item.quantity,
    size: item.size,
    color: item.color,
    name: item.product.name,
    sku: item.product.sku || ''
  }));
  const getCheckoutLocationPayload = () => ({
    state,
    country
  });

  const applyAddress = (address: any) => {
    setName(address?.name || name);
    setStreet1(address?.street || address?.addressLine1 || '');
    setStreet2(address?.addressLine2 || address?.unit || address?.apartment || address?.room || address?.houseNumber || '');
    setCity(address?.city || '');
    setState(address?.state || address?.province || address?.region || '');
    setPostal(address?.postal || address?.postalCode || address?.zip || '');
    setCountry(address?.country || '');
    setPhone(address?.phone || phone);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setCurrentUser(currentUser);
      if (!currentUser) return;
      setEmail(currentUser.email || '');
      setName(currentUser.displayName || '');

      try {
        const snap = await getDoc(doc(db, 'customers', currentUser.uid));
        if (snap.exists()) {
          const data = snap.data();
          if (data.shippingAddress) {
            setSavedAddress(data.shippingAddress);
          }
          setName(data.name || currentUser.displayName || '');
          setPhone(data.phone || data.shippingAddress?.phone || '');
        }
      } catch (err) {
        console.error('Failed to load saved checkout address:', err);
      }
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (!googleMapsApiKey || !streetInputRef.current) {
      setAddressAutocompleteStatus(googleMapsApiKey ? '' : 'Address autocomplete activates when VITE_GOOGLE_MAPS_API_KEY is configured.');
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
      if (!google?.maps?.places || !streetInputRef.current) return;

      autocomplete = new google.maps.places.Autocomplete(streetInputRef.current, {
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

        setStreet1([streetNumber, route].filter(Boolean).join(' ') || place.formatted_address || street1);
        setCity(locality);
        setState(adminArea);
        setPostal(postalCode);
        setCountry(selectedCountry);
      });

      setAddressAutocompleteStatus('');
    };

    const existingScript = document.querySelector<HTMLScriptElement>('script[data-google-maps-places="true"]');
    if ((window as any).google?.maps?.places) {
      initAutocomplete();
    } else if (existingScript) {
      existingScript.addEventListener('load', initAutocomplete, { once: true });
      existingScript.addEventListener('error', () => {
        setAddressAutocompleteStatus('Google address autocomplete failed to load. Check your API key, allowed domains, billing, and enabled Maps JavaScript + Places APIs.');
      }, { once: true });
    } else {
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(googleMapsApiKey)}&libraries=places&loading=async`;
      script.async = true;
      script.defer = true;
      script.dataset.googleMapsPlaces = 'true';
      script.addEventListener('load', initAutocomplete, { once: true });
      script.addEventListener('error', () => {
        setAddressAutocompleteStatus('Google address autocomplete failed to load. Check your API key, allowed domains, billing, and enabled Maps JavaScript + Places APIs.');
      });
      document.head.appendChild(script);
    }

    return () => {
      if (listener?.remove) listener.remove();
    };
  }, [googleMapsApiKey]);

  // Validate coupon against Firebase backend `/api/checkout/validate-discount`
  const handleValidatePromo = async () => {
    if (!promoCode.trim()) return;
    setPromoError(null);
    setValidatingPromo(true);

    try {
      const targetUrl = getApiUrl('/api/checkout/validate-discount');
      const appCheckHeaders = await getAppCheckHeaders();
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...appCheckHeaders
        },
        body: JSON.stringify({
          code: promoCode,
          items: getCheckoutItemsPayload(),
          customerInfo: getCheckoutLocationPayload()
        })
      });

      const text = await res.text();
      console.log("Promo discount status:", res.status);
      console.log("Promo discount raw response:", text);

      const data = JSON.parse(text);
      if (!res.ok) {
        throw new Error(data.error || 'Promotion code rejection.');
      }
      if (data.codeType === 'gift_credit' || data.type === 'store_credit') {
        throw new Error('Gift cards go in the gift card payment section, not the promo field.');
      }

      setAppliedPromo(data);
      setPromoCode('');
      if (appliedGiftCard) {
        handleRemoveGiftCard();
        setGiftCardStatus({ type: 'success', message: 'Gift card removed. Re-apply it after the promo code so the final total is correct.' });
      }
    } catch (err: any) {
      setPromoError(err.message);
      setAppliedPromo(null);
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoError(null);
  };

  const hasCompleteShippingAddress = !!street1.trim() && !!city.trim() && !!state.trim() && !!postal.trim() && !!country.trim();

  const handleApplyGiftCard = async () => {
    setGiftCardStatus(null);
    setCheckoutError(null);

    if (!hasCompleteShippingAddress) {
      setGiftCardStatus({ type: 'error', message: 'Enter your full shipping address before applying a gift card so shipping and tax can be calculated.' });
      return;
    }

    const trimmedNumber = String(giftCardNumber || '').trim();
    const validCardPattern = /^\d{16}$|^\d{4}([ -]\d{4}){3}$/;
    const normalizedNumber = trimmedNumber.replace(/\D/g, '');
    const normalizedPin = String(giftCardPin || '').replace(/\D/g, '');
    if (!validCardPattern.test(trimmedNumber) || normalizedNumber.length !== 16) {
      setGiftCardStatus({ type: 'error', message: 'Enter the card as 16 digits, xxxx xxxx xxxx xxxx, or xxxx-xxxx-xxxx-xxxx.' });
      return;
    }
    if (!normalizedPin || normalizedPin.length !== 3) {
      setGiftCardStatus({ type: 'error', message: 'Enter a valid 3-digit gift card PIN.' });
      return;
    }

    const cardCode = `${normalizedNumber}-${normalizedPin}`;
    try {
      const targetUrl = getApiUrl('/api/checkout/validate-discount');
      const appCheckHeaders = await getAppCheckHeaders();
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...appCheckHeaders
        },
        body: JSON.stringify({
          code: cardCode,
          items: getCheckoutItemsPayload(),
          customerInfo: getCheckoutLocationPayload(),
          promoCode: appliedPromo?.code || null
        })
      });

      const text = await res.text();
      const data = JSON.parse(text);
      if (!res.ok) {
        throw new Error(data.error || 'Gift card validation failed.');
      }
      if (data.codeType !== 'gift_credit' && data.type !== 'store_credit') {
        throw new Error('This code is not a gift card. Use the promo field instead.');
      }

      setAppliedGiftCard({
        code: cardCode,
        cardLast4: String(normalizedNumber).slice(-4),
        balance: Number(data.value || 0),
        discount: Number(data.discount || 0),
        status: String(data.status || 'active'),
        expiresAt: String(data.expiresAt || 'N/A')
      });
      setGiftCardStatus({ type: 'success', message: `Gift card ending ${normalizedNumber.slice(-4)} is ready to apply. ${formatCurrency(Number(data.discount || 0), { showCadNote: true })} will be applied to the final order total.` });
      setPaymentMethod(Number(data.discount || 0) >= finalTotal ? 'giftcard' : 'stripe');
    } catch (err: any) {
      setGiftCardStatus({ type: 'error', message: err.message || 'Gift card could not be applied.' });
      setAppliedGiftCard(null);
    }
  };

  const handleRemoveGiftCard = () => {
    setAppliedGiftCard(null);
    setGiftCardNumber('');
    setGiftCardPin('');
    setGiftCardStatus(null);
  };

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

  // Calculations
  const discountAmount = appliedPromo?.discount || 0;
  const giftCardDiscount = appliedGiftCard?.discount || 0;
  const shippingTotal = hasCompleteShippingAddress ? getShippingTotalForCountry(cart, country) : 0;
  const taxInfo = hasCompleteShippingAddress ? getCanadianClothingTaxRateAndLabel(state, country) : null;
  const taxableBase = Math.max(0, subtotal - discountAmount + shippingTotal);
  const taxTotal = taxInfo ? Math.round(taxableBase * taxInfo.rate * 100) / 100 : 0;
  const finalTotal = Math.round((taxableBase + taxTotal) * 100) / 100;
  const giftTotalDue = Math.max(0, finalTotal - giftCardDiscount);
  const addBusinessDays = (date: Date, days: number) => {
    const next = new Date(date);
    let added = 0;
    while (added < days) {
      next.setDate(next.getDate() + 1);
      const day = next.getDay();
      if (day !== 0 && day !== 6) {
        added += 1;
      }
    }
    return next;
  };
  const estimatedDelivery = (() => {
    const now = new Date();
    const start = addBusinessDays(now, 10);
    const end = addBusinessDays(now, 19);
    return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  })();
  const rememberRecentOrder = (orderNumber: string) => {
    window.sessionStorage.setItem('nox_recent_order_confirmation', JSON.stringify({
      orderNumber,
      createdAt: Date.now()
    }));
  };

  useEffect(() => {
    if (clientSecret) {
      setClientSecret('');
      setPaymentIntentId('');
    }
  }, [name, email, phone, street1, street2, city, state, postal, country, acceptedLegalTerms, appliedPromo, appliedGiftCard, cart.length]);

  // Submit checkout creates a Stripe PaymentIntent and renders the secure Payment Element on this page.
  const handleStripeCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (giftTotalDue > 0 && !stripePromise) {
      setCheckoutError('Stripe publishable key is missing. Add VITE_STRIPE_PUBLISHABLE_KEY in your hosting environment.');
      return;
    }

    if (!currentUser) {
      setCheckoutError('Please create an account or sign in before checkout.');
      return;
    }

    if (cart.length === 0 || !email || !name || !street1 || !city || !state || !postal || !country) {
      setCheckoutError('Please populate all required shipping fields.');
      return;
    }

    if (!acceptedLegalTerms) {
      setCheckoutError('Please agree to the Terms of Service and Privacy Policy of The NOX Projects before checkout.');
      return;
    }

    setCheckoutError(null);
    setSubmittingCheckout(true);

    try {
      const payload = {
        items: getCheckoutItemsPayload(),
        promoCode: appliedPromo?.code || null,
        giftCardCode: appliedGiftCard?.code || null,
        customerInfo: {
          name,
          email,
          phone,
          addressLine1: street1,
          addressLine2: street2,
          city,
          state,
          postalCode: postal,
          country,
          legalAccepted: acceptedLegalTerms,
          emailConsent
        }
      };

      const idToken = await currentUser.getIdToken();
      const endpoint = giftTotalDue <= 0 ? '/api/checkout/redeem-gift-card' : '/api/checkout/create-payment-intent';
      const targetUrl = getApiUrl(endpoint);
      const appCheckHeaders = await getAppCheckHeaders();
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
          ...appCheckHeaders
        },
        body: JSON.stringify(payload)
      });

      const text = await res.text();
      console.log('Checkout status:', res.status);
      console.log('Checkout raw response:', text);

      const data = JSON.parse(text);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to initialize checkout.');
      }

      if (endpoint === '/api/checkout/create-payment-intent') {
        if (data.clientSecret && data.paymentIntentId) {
          setClientSecret(data.clientSecret);
          setPaymentIntentId(data.paymentIntentId);
          setSubmittingCheckout(false);
        } else {
          throw new Error('No embedded payment details received from server.');
        }
      } else {
        const orderNumber = String(data.orderNumber || '').trim();
        if (!orderNumber) {
          throw new Error('Order was placed, but no order number was returned.');
        }
        rememberRecentOrder(orderNumber);
        onOrderPlaced?.();
        window.location.href = `/order-confirmation?payment_success=true&order_id=${encodeURIComponent(orderNumber)}`;
      }
    } catch (err: any) {
      console.error('Checkout request failure:', err);
      setCheckoutError(err.message);
      setSubmittingCheckout(false);
    }
  };

  const verifyEmbeddedPayment = async (paidPaymentIntentId: string) => {
    if (!currentUser) throw new Error('Customer session expired. Sign in again to verify the order.');
    const idToken = await currentUser.getIdToken();
    const appCheckHeaders = await getAppCheckHeaders();
    const res = await fetch(getApiUrl('/api/checkout/verify-payment-intent'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`,
        ...appCheckHeaders
      },
      body: JSON.stringify({ paymentIntentId: paidPaymentIntentId })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Payment succeeded, but order verification failed.');
    }
    const orderNumber = String(data.order?.orderNumber || '').trim();
    if (!orderNumber) {
      throw new Error('Payment succeeded, but no order number was returned.');
    }
    rememberRecentOrder(orderNumber);
    onOrderPlaced?.();
    window.location.href = `/order-confirmation?payment_success=true&order_id=${encodeURIComponent(orderNumber)}`;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 py-8 lg:py-10 min-h-[80vh] text-white">
      {/* Return tag */}
      <button
        onClick={onBack}
        className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-white/50 hover:text-white transition group mb-8 cursor-pointer pl-0 bg-transparent border-0"
      >
        <ArrowLeft className="h-3.5 w-3.5 group-hover:-translate-x-1 duration-150" />
        Return to Shop
      </button>

      {/* Main Container */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 2xl:gap-12 font-mono">
        
        {/* Left Form blocks - 7 Cols */}
        <div className="xl:col-span-7 space-y-6 2xl:space-y-8 text-left">
          
          <div className="border-b border-white/5 pb-4">
            <h2 className="font-display font-light text-xl tracking-wide uppercase text-white/95">SHIPPING DETAILS</h2>
            <p className="text-[10px] text-white/55 tracking-widest uppercase mt-0.5">Calculating...</p>
          </div>

          {checkoutError && (
            <div className="bg-red-950/20 border border-red-500/20 p-4 rounded flex items-start gap-2.5 text-xs text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{checkoutError}</span>
            </div>
          )}

          <form onSubmit={handleStripeCheckout} className="space-y-6">
            {/* Contact Group */}
            <div className="space-y-4">
              <h4 className="text-[11px] text-white/65 uppercase tracking-[0.25em] font-semibold border-b border-white/5 pb-1.5">1. CONTACT INFO</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div> 
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Contact Email *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Phone (Optional)</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone number"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                  />
                </div>
              </div>
            </div>

            {/* Address Group */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-white/5 pb-1.5">
                <h4 className="text-[11px] text-white/65 uppercase tracking-[0.25em] font-semibold break-words">2. SHIPPING ADDRESS</h4>
                <button
                  type="button"
                  onClick={() => savedAddress && applyAddress(savedAddress)}
                  disabled={!savedAddress}
                  className="rounded border border-white/10 bg-white/5 px-3 py-2 text-[9.5px] uppercase tracking-widest text-[#d6cbbc] hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
                >
                  Use Default Shipping Address
                </button>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Recipient Full Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                  />
                </div>

                <div className="relative">
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Street Address *</label>
                  <input
                    ref={streetInputRef}
                    type="text"
                    required
                    value={street1}
                    onChange={(e) => setStreet1(e.target.value)}
                    placeholder="Street address"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                  />
                  {addressAutocompleteStatus && (
                    <span className="block mt-1 text-[9px] uppercase tracking-wider text-white/45">
                      {addressAutocompleteStatus}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Apt / Room / House No. (Optional)</label>
                  <input
                    type="text"
                    value={street2}
                    onChange={(e) => setStreet2(e.target.value)}
                    placeholder="Apartment, room, suite, or house number"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">City *</label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="City"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Province / State *</label>
                    <input
                      type="text"
                      required
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                      placeholder="Province or state"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Postal / ZIP Code *</label>
                    <input
                      type="text"
                      required
                      value={postal}
                      onChange={(e) => setPostal(e.target.value)}
                      placeholder="Postal or ZIP code"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Country *</label>
                  <input
                    type="text"
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Country"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                  />
                </div>
              </div>
            </div>

            {/* Gateway redirect button */}
            <div className="pt-6 border-t border-white/5">
              <label className="mb-4 flex items-start gap-3 rounded border border-white/10 bg-white/[0.03] p-4 text-[11px] leading-relaxed tracking-wider text-white/60">
                <input
                  type="checkbox"
                  checked={acceptedLegalTerms}
                  onChange={(e) => setAcceptedLegalTerms(e.target.checked)}
                  required
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border border-white/25 bg-black/50 text-[11px] font-bold leading-none text-transparent transition peer-checked:border-white peer-checked:bg-white peer-checked:text-black"
                >
                  ✓
                </span>
                <span>
                  I agree to the{' '}
                  <button
                    type="button"
                    onClick={() => navigateTo('/terms-of-service')}
                    className="bg-transparent border-0 p-0 text-white underline underline-offset-4 hover:text-[#d6cbbc]"
                  >
                    Terms of Service
                  </button>{' '}
                  and{' '}
                  <button
                    type="button"
                    onClick={() => navigateTo('/privacy-policy')}
                    className="bg-transparent border-0 p-0 text-white underline underline-offset-4 hover:text-[#d6cbbc]"
                  >
                    Privacy Policy
                  </button>{' '}
                  of The NOX Projects.
                </span>
              </label>
              <label className="mb-4 flex items-start gap-3 rounded border border-white/10 bg-white/[0.03] p-4 text-[11px] leading-relaxed tracking-wider text-white/60">
                <input
                  type="checkbox"
                  checked={emailConsent}
                  onChange={(e) => setEmailConsent(e.target.checked)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border border-white/25 bg-black/50 text-[11px] font-bold leading-none text-transparent transition peer-checked:border-white peer-checked:bg-white peer-checked:text-black"
                >
                  ✓
                </span>
                <span>
                  Send me NOX. Afterhours drop notes, early access links, restock alerts, and post-purchase updates. I can unsubscribe anytime.
                </span>
              </label>
              <div className="mb-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded border border-[#d6cbbc]/25 bg-[#d6cbbc]/10 p-4 text-left shadow-[0_0_24px_rgba(214,203,188,0.06)]">
                  <ShieldCheck className="h-4 w-4 text-[#d6cbbc] mb-2" />
                  <span className="block text-[10px] uppercase tracking-widest text-white font-bold">Secure Payment</span>
                  <span className="block text-[9px] uppercase tracking-wider text-white/45 mt-1">Protected by Stripe</span>
                </div>
                <div className="rounded border border-[#d6cbbc]/25 bg-[#d6cbbc]/10 p-4 text-left shadow-[0_0_24px_rgba(214,203,188,0.06)]">
                  <Truck className="h-4 w-4 text-[#d6cbbc] mb-2" />
                  <span className="block text-[8px] uppercase tracking-[0.16em] leading-snug text-white font-bold">Shipping: Initial Product Fee + Duplicates</span>
                  <span className="block text-[7.5px] uppercase tracking-[0.12em] leading-snug text-white/45 mt-1">{SHIPPING_RATE_LABEL}</span>
                </div>
                <div className="rounded border border-[#d6cbbc]/25 bg-[#d6cbbc]/10 p-4 text-left shadow-[0_0_24px_rgba(214,203,188,0.06)]">
                  <Clock3 className="h-4 w-4 text-[#d6cbbc] mb-2" />
                  <span className="block text-[8px] uppercase tracking-[0.16em] leading-snug text-white font-bold">
                    {hasPreorderItems ? `Est. Delivery after restock ${estimatedDelivery}` : `Est. Delivery ${estimatedDelivery}`}
                  </span>
                  <span className="block text-[7.5px] uppercase tracking-[0.12em] leading-snug text-white/45 mt-1">
                    {hasPreorderItems
                      ? "Some items are preorder. We'll email you when they're back in stock and being delivered."
                      : '3-5 processing + 7-14 shipping business days. Weekends and holidays excluded.'}
                  </span>
                </div>
              </div>
              <div className="space-y-3">
                <h4 className="text-[11px] text-white/65 uppercase tracking-[0.25em] font-semibold">3. PAYMENT METHOD</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('stripe')}
                    className={`rounded border p-4 text-left transition cursor-pointer ${paymentMethod === 'stripe' ? 'border-white bg-white text-black' : 'border-white/10 bg-white/[0.03] text-white hover:border-white/25'}`}
                  >
                    <CreditCard className="h-4 w-4 mb-3" />
                    <span className="block text-[11px] uppercase tracking-widest font-bold">Pay with Stripe</span>
                    <span className={`block text-[9px] uppercase tracking-wider mt-1 ${paymentMethod === 'stripe' ? 'text-black/60' : 'text-white/65'}`}>
                      {appliedGiftCard && giftTotalDue > 0 ? `Remaining due: ${formatCurrency(giftTotalDue, { showCadNote: true })}` : 'Secure card payment'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('giftcard')}
                    className={`rounded border p-4 text-left transition cursor-pointer ${paymentMethod === 'giftcard' ? 'border-white bg-white text-black' : 'border-white/10 bg-white/[0.03] text-white hover:border-white/25'}`}
                  >
                    <Ticket className="h-4 w-4 mb-3" />
                    <span className="block text-[11px] uppercase tracking-widest font-bold">Pay with Gift Card</span>
                    <span className={`block text-[9px] uppercase tracking-wider mt-1 ${paymentMethod === 'giftcard' ? 'text-black/60' : 'text-white/65'}`}>
                      Applies after tax and shipping
                    </span>
                  </button>
                </div>

                {paymentMethod === 'giftcard' && (
                  <div className="rounded border border-white/10 bg-[#090909] p-4 space-y-3">
                    {appliedGiftCard ? (
                      <div className="bg-green-950/20 border border-green-500/20 p-3 rounded space-y-3">
                        <div className="flex items-center gap-2 text-[11px] text-green-400 font-bold uppercase tracking-wider">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Gift card ending {appliedGiftCard.cardLast4} applied</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-white/70">
                          <div>Balance: {formatCurrency(appliedGiftCard.balance, { showCadNote: true })}</div>
                          <div>Applied: {formatCurrency(appliedGiftCard.discount, { showCadNote: true })}</div>
                          <div>Card left: {formatCurrency(Math.max(0, appliedGiftCard.balance - appliedGiftCard.discount), { showCadNote: true })}</div>
                        </div>
                        <button type="button" onClick={handleRemoveGiftCard} className="text-[9.5px] uppercase text-white/65 hover:text-white underline cursor-pointer">
                          Remove gift card
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-[1.8fr_0.8fr_auto] gap-2">
                        <input
                          type="text"
                          value={giftCardNumber}
                          onChange={(e) => setGiftCardNumber(e.target.value)}
                          placeholder="xxxx-xxxx-xxxx-xxxx"
                          className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                        />
                        <input
                          type="text"
                          value={giftCardPin}
                          onChange={(e) => setGiftCardPin(e.target.value.replace(/\D/g, '').slice(0, 3))}
                          placeholder="PIN"
                          inputMode="numeric"
                          maxLength={3}
                          className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                        />
                        <button type="button" onClick={handleApplyGiftCard} className="bg-white/5 hover:bg-white/10 text-white px-4 py-2 border border-white/10 text-[10px] uppercase tracking-widest font-bold rounded flex items-center justify-center gap-1 cursor-pointer transition">
                          <Ticket className="h-3.5 w-3.5" />
                          Apply
                        </button>
                      </div>
                    )}
                    {giftCardStatus && (
                      <p className={`text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 ${giftCardStatus.type === 'error' ? 'text-red-400' : 'text-green-400'}`}>
                        {giftCardStatus.type === 'error' ? <AlertCircle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                        {giftCardStatus.message}
                      </p>
                    )}
                    {appliedGiftCard && giftTotalDue > 0 && (
                      <button type="button" onClick={() => setPaymentMethod('stripe')} className="w-full rounded border border-white/10 bg-white/5 px-4 py-3 text-[10px] uppercase tracking-widest text-white hover:bg-white/10">
                        Pay remaining with Stripe
                      </button>
                    )}
                  </div>
                )}

                {paymentMethod === 'stripe' && (
                  <button
                    type="submit"
                    disabled={submittingCheckout || !acceptedLegalTerms}
                    className="w-full bg-white hover:bg-neutral-200 disabled:bg-white/10 text-black py-4 rounded font-mono text-[11.5px] uppercase tracking-[0.2em] flex items-center justify-center gap-2 cursor-pointer font-bold transition duration-200"
                  >
                    {submittingCheckout ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        PREPARING PAYMENT...
                      </>
                    ) : (
                      <>
                        <CreditCard className="h-4 w-4" />
                        {clientSecret ? 'UPDATE SECURE PAYMENT' : appliedGiftCard && giftTotalDue > 0 ? 'PAY REMAINING WITH STRIPE' : 'CONTINUE TO SECURE PAYMENT'}
                      </>
                    )}
                  </button>
                )}

                {paymentMethod === 'giftcard' && appliedGiftCard && giftTotalDue <= 0 && (
                  <button
                    type="submit"
                    disabled={submittingCheckout || !acceptedLegalTerms}
                    className="w-full bg-white hover:bg-neutral-200 disabled:bg-white/10 text-black py-4 rounded font-mono text-[11.5px] uppercase tracking-[0.2em] flex items-center justify-center gap-2 cursor-pointer font-bold transition duration-200"
                  >
                    {submittingCheckout ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ticket className="h-4 w-4" />}
                    PAY WITH GIFT CARD
                  </button>
                )}
                <span className="block text-[9px] text-white/45 uppercase tracking-widest text-center mt-3">
                  Stripe card details are processed by Stripe. Gift cards apply to the final total after tax and shipping.
                </span>
              </div>
            </div>

          </form>

          {paymentMethod === 'stripe' && clientSecret && stripePromise && (
            <div className="border border-white/10 bg-[#090909] rounded p-5 sm:p-6 space-y-4">
              <div>
                <h4 className="font-display font-light text-lg tracking-wide uppercase text-white/95">PAYMENT DETAILS</h4>
                <p className="text-[10px] text-white/60 tracking-widest uppercase mt-1">
                  Enter payment details here. Card information is sent directly to Stripe, not stored by NOX.
                </p>
              </div>
              <Elements
                stripe={stripePromise}
                options={{
                  clientSecret,
                  appearance: {
                    theme: 'night',
                    variables: {
                      colorPrimary: '#ffffff',
                      colorBackground: '#090909',
                      colorText: '#ffffff',
                      colorDanger: '#f87171',
                      borderRadius: '6px',
                      fontFamily: 'Inter, system-ui, sans-serif'
                    }
                  }
                }}
              >
                <EmbeddedPaymentForm
                  paymentIntentId={paymentIntentId}
                  onPaid={verifyEmbeddedPayment}
                  onError={(message) => setCheckoutError(message || null)}
                />
              </Elements>
            </div>
          )}

        </div>

        {/* Right Cart Summary & Coupon - 5 Cols */}
        <div className="xl:col-span-5 space-y-6 text-left bg-zinc-950/20 p-4 sm:p-5 2xl:p-6 rounded border border-white/5 h-fit">
          
          <div className="border-b border-white/5 pb-3">
            <h3 className="text-[11px] font-semibold tracking-[0.2em] text-white/80">ORDER SUMMARY</h3>
          </div>

          {/* Cart products */}
          <div className="space-y-4 max-h-[300px] overflow-y-auto pr-2">
            {cart.map((item, id) => {
              const isPreorder = isPreorderProduct(item.product);
              const price = item.product.salePrice > 0 && item.product.salePrice < item.product.price
                ? item.product.salePrice
                : item.product.price;
              return (
                <div key={id} className="flex gap-4 border-b border-white/5 pb-3 last:border-0 last:pb-0">
                  <div className="h-16 w-12 bg-transparent shrink-0 overflow-hidden rounded border border-white/10">
                    <img src={item.product.images?.[0]} alt={item.product.name} className="h-full w-full object-contain p-1" />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-2 py-0.5 text-xs">
                    <div>
                      <h4 className="font-medium uppercase text-white/90 break-words">{item.product.name}</h4>
                      <p className="text-[10px] text-white/65 tracking-wider uppercase mt-0.5 break-words">SIZE: {item.size} | COLOR: {item.color}</p>
                      {isPreorder && (
                        <span className="mt-1 inline-flex rounded border border-[#d6cbbc]/30 bg-[#d6cbbc]/10 px-2 py-1 text-[8.5px] font-bold uppercase tracking-widest text-[#d6cbbc]">
                          Preorder
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="text-white/65">QTY: {item.quantity}</span>
                      <span className="text-white font-medium">{formatCurrency(price * item.quantity, { showCadNote: true })}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Coupon Code Input */}
          <div className="pt-4 border-t border-white/5 space-y-3">
            <span className="block text-[9.5px] uppercase tracking-wider text-white/65 font-semibold">APPLY PROMO</span>
            {appliedPromo ? (
              <div className="bg-green-950/20 border border-green-500/20 p-3 rounded flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[11px] text-green-400 font-bold uppercase tracking-wider min-w-0">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{appliedPromo.code} RECEIVED (-{formatCurrency(discountAmount, { showCadNote: true })})</span>
                </div>
                <button
                  type="button"
                  onClick={handleRemovePromo}
                  className="text-[9.5px] uppercase text-white/65 hover:text-white underline cursor-pointer"
                >
                  REMOVE
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="Promo code"
                  className="flex-1 min-w-0 bg-black/60 border border-white/10 rounded px-3 py-2 text-[11px] uppercase tracking-widest focus:outline-none focus:border-white/30 text-white"
                />
                <button
                  type="button"
                  onClick={handleValidatePromo}
                  disabled={validatingPromo}
                  className="bg-white/5 hover:bg-white/10 text-white px-4 py-2 border border-white/10 text-[10px] uppercase tracking-widest font-bold rounded flex items-center justify-center gap-1 cursor-pointer transition"
                >
                  {validatingPromo ? <Loader2 className="h-3 w-3 animate-spin" /> : <Ticket className="h-3.5 w-3.5" />}
                  APPLY
                </button>
              </div>
            )}

            {promoError && (
              <p className="text-[10px] text-red-400 font-semibold uppercase tracking-wider flex items-center gap-1">
                <AlertCircle className="h-3 w-3" />
                {promoError}
              </p>
            )}

            <p className="text-[9px] text-white/55 leading-relaxed">
              Promo codes apply to the subtotal before shipping and tax. Gift cards are entered in payment and apply to the final total.
            </p>
          </div>

          {/* Totals Summary */}
          <div className="pt-4 border-t border-white/5 space-y-2.5 font-mono text-[10.5px] uppercase tracking-widest text-white/65">
            <div className="flex flex-wrap justify-between gap-2">
              <span>SUBTOTAL</span>
              <span className="text-white/95">{formatCurrency(subtotal, { showCadNote: true })}</span>
            </div>
            
            {discountAmount > 0 && (
              <div className="flex flex-wrap justify-between gap-2 text-green-400">
                <span>DISCOUNT</span>
                <span>-{formatCurrency(discountAmount, { showCadNote: true })}</span>
              </div>
            )}

            <div className="flex flex-wrap justify-between gap-2">
              <span>SHIPPING</span>
              <span className={hasCompleteShippingAddress ? 'text-white/95' : 'text-white/60'}>
                {hasCompleteShippingAddress ? formatCurrency(shippingTotal, { showCadNote: true }) : 'CALCULATING'}
              </span>
            </div>
            <p className="text-[9px] leading-relaxed text-white/50">
              Shipping uses an initial product fee plus a duplicate item fee. Final rates calculate from your shipping address.
            </p>

            {taxInfo ? (
              <div className="flex flex-wrap justify-between gap-2">
                <span>{taxInfo.label.toUpperCase()}</span>
                <span className="text-white/95">{formatCurrency(taxTotal, { showCadNote: true })}</span>
              </div>
            ) : (
              <div className="flex flex-wrap justify-between gap-2 text-white/50">
                <span>TAX</span>
                <span>CALCULATING</span>
              </div>
            )}

            {giftCardDiscount > 0 && (
              <div className="flex flex-wrap justify-between gap-2 text-green-400">
                <span>GIFT CARD</span>
                <span>-{formatCurrency(giftCardDiscount, { showCadNote: true })}</span>
              </div>
            )}

            <div className="flex flex-wrap justify-between gap-2 text-xs text-white border-t border-white/5 pt-3 font-semibold tracking-widest">
              <span>{giftCardDiscount > 0 ? 'TOTAL DUE' : 'TOTAL'}</span>
              <span className={`font-display font-bold text-sm ${hasCompleteShippingAddress ? 'text-white' : 'text-white/60'}`}>
                {hasCompleteShippingAddress ? formatCurrency(giftTotalDue, { showCadNote: true }) : 'CALCULATING'}
              </span>
            </div>
            {giftCardDiscount > 0 && giftTotalDue <= 0 && (
              <p className="text-[10px] text-green-400 uppercase tracking-wider">Gift card covers the full order total.</p>
            )}
            {currency !== 'CAD' && (
              <p className="text-[9px] leading-relaxed text-white/50">
                Display currency is estimated. Your card is charged in CAD by Stripe.
              </p>
            )}
            {hasPreorderItems && (
              <p className="text-[9px] leading-relaxed text-[#d6cbbc]/75">
                Some items are preorder. Normal delivery timing starts after restock; we'll email you when they're back in stock and being delivered.
              </p>
            )}
          </div>

        </div>

      </div>
    </div>
  );
}
