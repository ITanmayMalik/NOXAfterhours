import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, CreditCard, Gift, Loader2, Mail, ShieldCheck, Ticket } from 'lucide-react';
import { loadStripe, type StripePaymentElementOptions } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { getApiUrl, getAppCheckHeaders } from '../lib/api';
import { db } from '../lib/firebase';
import { getFirebaseAuth } from '../lib/firebaseAuth';
import { navigateTo } from '../lib/navigation';
import { useCurrency } from '../lib/currency';
import { SkeletonBlock } from './SkeletonLoaders';

const stripePublishableKey = ((import.meta as any).env || {}).VITE_STRIPE_PUBLISHABLE_KEY || '';
const stripePromise = stripePublishableKey ? loadStripe(stripePublishableKey) : null;
const STANDARD_MIN_GIFT_CARD_AMOUNT = 25;
const TEST_MIN_GIFT_CARD_AMOUNT = 1;
const standardPresetAmounts = [25, 50, 75, 100];

type DeliveryMode = 'self' | 'gift';

function GiftCardPaymentForm({
  paymentIntentId,
  deliveryMode,
  recipientEmail,
  currentUser,
  onSuccess,
  onError
}: {
  paymentIntentId: string;
  deliveryMode: DeliveryMode;
  recipientEmail: string;
  currentUser: User;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [paying, setPaying] = useState(false);
  const paymentElementOptions: StripePaymentElementOptions = { layout: 'tabs' };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!stripe || !elements) return;

    setPaying(true);
    onError('');

    const result = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
      confirmParams: {
        return_url: `${window.location.origin}/gift-cards`
      }
    });

    if (result.error) {
      onError(result.error.message || 'Payment could not be completed.');
      setPaying(false);
      return;
    }

    const paidIntentId = result.paymentIntent?.id || paymentIntentId;
    if (result.paymentIntent?.status !== 'succeeded') {
      onError(`Payment status: ${result.paymentIntent?.status || 'pending'}.`);
      setPaying(false);
      return;
    }

    try {
      const idToken = await currentUser.getIdToken();
      const appCheckHeaders = await getAppCheckHeaders();
      const response = await fetch(getApiUrl('/gift-card/verify-payment-intent'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...appCheckHeaders
        },
        body: JSON.stringify({ paymentIntentId: paidIntentId })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Gift card payment was received, but the card email could not be finalized.');

      onSuccess(
        deliveryMode === 'gift'
          ? `Gift card sent to ${recipientEmail}. We also emailed you a confirmation without the private card details.`
          : 'Gift card created. Check your email for the card number and PIN.'
      );
    } catch (error: any) {
      onError(error.message || 'Gift card payment was received, but verification failed. Contact support with your payment reference.');
      setPaying(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <PaymentElement options={paymentElementOptions} />
      <button
        type="submit"
        disabled={!stripe || !elements || paying}
        className="w-full rounded bg-white px-5 py-4 text-[11px] font-bold uppercase tracking-[0.2em] text-black transition hover:bg-neutral-200 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/30 flex items-center justify-center gap-2"
      >
        {paying ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Creating gift card...
          </>
        ) : (
          <>
            <CreditCard className="h-4 w-4" />
            Pay securely
          </>
        )}
      </button>
    </form>
  );
}

export default function GiftCardPurchasePage() {
  const { formatCurrency } = useCurrency();
  const auth = getFirebaseAuth();
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const [authLoading, setAuthLoading] = useState(true);
  const [amountMode, setAmountMode] = useState<number | 'custom'>(50);
  const [customAmount, setCustomAmount] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('self');
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [paymentIntentId, setPaymentIntentId] = useState('');
  const [creatingIntent, setCreatingIntent] = useState(false);
  const [allowOneDollarGiftCard, setAllowOneDollarGiftCard] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const minimumGiftCardAmount = allowOneDollarGiftCard ? TEST_MIN_GIFT_CARD_AMOUNT : STANDARD_MIN_GIFT_CARD_AMOUNT;
  const presetAmounts = useMemo(() => allowOneDollarGiftCard ? [TEST_MIN_GIFT_CARD_AMOUNT, ...standardPresetAmounts] : standardPresetAmounts, [allowOneDollarGiftCard]);

  const amount = useMemo(() => {
    if (amountMode === 'custom') return Math.round(Number(customAmount || 0) * 100) / 100;
    return amountMode;
  }, [amountMode, customAmount]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthLoading(false);
      if (user) {
        setBuyerEmail(user.email || '');
        setBuyerName(prev => prev || user.displayName || '');
      }
    });
    return unsubscribe;
  }, [auth]);

  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, 'siteSettings', 'main'), (snap) => {
      const enabled = snap.exists() && snap.data()?.allowOneDollarGiftCard === true;
      setAllowOneDollarGiftCard(enabled);
      if (!enabled && amountMode === TEST_MIN_GIFT_CARD_AMOUNT) {
        setAmountMode(50);
        resetPayment();
      }
    }, () => {
      setAllowOneDollarGiftCard(false);
      if (amountMode === TEST_MIN_GIFT_CARD_AMOUNT) {
        setAmountMode(50);
        resetPayment();
      }
    });

    return unsubscribe;
  }, [amountMode]);

  const resetPayment = () => {
    setClientSecret('');
    setPaymentIntentId('');
    setSuccess('');
  };

  const handleCreatePayment = async () => {
    setError('');
    setSuccess('');

    if (!stripePromise) {
      setError('Stripe is not configured. Add VITE_STRIPE_PUBLISHABLE_KEY before selling gift cards.');
      return;
    }
    if (!currentUser) {
      setError('Please create an account or sign in before buying a gift card.');
      return;
    }
    if (!Number.isFinite(amount) || amount < minimumGiftCardAmount || amount > 1000) {
      setError(`Gift card amount must be between $${minimumGiftCardAmount} and $1,000 CAD.`);
      return;
    }
    if (!buyerName.trim()) {
      setError('Buyer name is required.');
      return;
    }
    if (deliveryMode === 'gift' && (!recipientName.trim() || !recipientEmail.trim())) {
      setError('Recipient name and email are required when sending a gift card to someone else.');
      return;
    }

    setCreatingIntent(true);
    try {
      const idToken = await currentUser.getIdToken();
      const appCheckHeaders = await getAppCheckHeaders();
      const response = await fetch(getApiUrl('/gift-card/create-payment-intent'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...appCheckHeaders
        },
        body: JSON.stringify({
          amount,
          buyerName,
          buyerEmail,
          deliveryMode,
          recipientName: deliveryMode === 'gift' ? recipientName : buyerName,
          recipientEmail: deliveryMode === 'gift' ? recipientEmail : buyerEmail
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Gift card checkout could not be started.');
      setClientSecret(payload.clientSecret || '');
      setPaymentIntentId(payload.paymentIntentId || '');
    } catch (err: any) {
      setError(err.message || 'Gift card checkout could not be started.');
    } finally {
      setCreatingIntent(false);
    }
  };

  const canStartPayment = !creatingIntent && !clientSecret;

  if (authLoading) {
    return (
      <section className="max-w-[1320px] mx-auto px-5 sm:px-10 py-20 sm:py-28 text-white font-sans">
        <div className="rounded border border-white/10 bg-[#090909] p-8 space-y-6">
          <SkeletonBlock className="h-3 w-40" />
          <SkeletonBlock className="h-10 w-80 max-w-full" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SkeletonBlock className="h-56 w-full" />
            <SkeletonBlock className="h-56 w-full" />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1320px] mx-auto px-5 sm:px-10 py-20 sm:py-28 text-white font-sans">
      <div className="grid grid-cols-1 lg:grid-cols-[0.9fr_1.1fr] gap-8 lg:gap-12 items-start">
        <div className="space-y-8">
          <div className="space-y-4">
            <span className="text-[10px] uppercase tracking-[0.3em] text-[#d6cbbc] font-bold">Digital gift cards</span>
            <h1 className="font-display text-4xl sm:text-5xl uppercase tracking-wide text-white">Give NOX. Afterhours</h1>
            <p className="max-w-xl text-sm leading-relaxed text-white/55 uppercase tracking-wider">
              Buy a digital gift card for yourself or send one straight to someone else. Gift cards are delivered by email and can be checked online any time.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded border border-[#d6cbbc]/25 bg-[#d6cbbc]/10 p-4">
              <Mail className="h-4 w-4 text-[#d6cbbc] mb-2" />
              <span className="block text-[10px] uppercase tracking-widest font-bold">Email delivery</span>
              <span className="block text-[9px] uppercase tracking-wider text-white/45 mt-1">No shipping needed</span>
            </div>
            <div className="rounded border border-[#d6cbbc]/25 bg-[#d6cbbc]/10 p-4">
              <ShieldCheck className="h-4 w-4 text-[#d6cbbc] mb-2" />
              <span className="block text-[10px] uppercase tracking-widest font-bold">Secure payment</span>
              <span className="block text-[9px] uppercase tracking-wider text-white/45 mt-1">Processed by Stripe</span>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('/gift-card-balance')}
              className="rounded border border-[#d6cbbc]/45 bg-[#d6cbbc] p-4 text-left text-black shadow-[0_0_24px_rgba(214,203,188,0.16)] transition hover:border-white hover:bg-white cursor-pointer"
            >
              <Ticket className="h-4 w-4 text-black mb-2" />
              <span className="block text-[10px] uppercase tracking-widest font-bold">Check balance</span>
              <span className="block text-[9px] uppercase tracking-wider text-black/65 mt-1">Open balance checker</span>
            </button>
          </div>
        </div>

        <div className="rounded border border-white/10 bg-[#090909] p-5 sm:p-7 space-y-6">
          {success ? (
            <div className="rounded border border-green-400/25 bg-green-950/20 p-6 text-center space-y-4">
              <CheckCircle2 className="h-10 w-10 text-green-300 mx-auto" />
              <div className="space-y-2">
                <h2 className="text-lg uppercase tracking-widest text-white">Gift card sent</h2>
                <p className="text-[11px] uppercase tracking-wider leading-relaxed text-green-200">{success}</p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <button type="button" onClick={() => navigateTo('/shop')} className="rounded bg-white px-5 py-3 text-[10px] font-bold uppercase tracking-[0.2em] text-black hover:bg-neutral-200">
                  Shop now
                </button>
                <button type="button" onClick={() => { resetPayment(); setAmountMode(50); }} className="rounded border border-white/15 px-5 py-3 text-[10px] font-bold uppercase tracking-[0.2em] text-white/70 hover:text-white hover:border-white/30">
                  Buy another
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-4 border-b border-white/5 pb-4">
                <div>
                  <span className="block text-[10px] uppercase tracking-[0.25em] text-white/60">Gift card amount</span>
                  <span className="block text-2xl font-bold text-white mt-1">{formatCurrency(amount || 0, { showCadNote: true })}</span>
                </div>
                <Gift className="h-8 w-8 text-[#d6cbbc]" />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {presetAmounts.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => { setAmountMode(preset); resetPayment(); }}
                    className={`rounded border px-3 py-3 text-[11px] uppercase tracking-widest font-bold transition ${amountMode === preset ? 'bg-white text-black border-white' : 'bg-black/30 text-white/60 border-white/10 hover:border-white/30 hover:text-white'}`}
                  >
                    ${preset}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => { setAmountMode('custom'); resetPayment(); }}
                  className={`rounded border px-3 py-3 text-[11px] uppercase tracking-widest font-bold transition ${amountMode === 'custom' ? 'bg-white text-black border-white' : 'bg-black/30 text-white/60 border-white/10 hover:border-white/30 hover:text-white'}`}
                >
                  Custom
                </button>
              </div>

              {amountMode === 'custom' && (
                <label className="block space-y-1">
                  <span className="text-[9.5px] uppercase tracking-wider text-white/65">Custom amount in CAD</span>
                  <input
                    value={customAmount}
                    onChange={(e) => { setCustomAmount(e.target.value); resetPayment(); }}
                    inputMode="decimal"
                    placeholder="Enter amount"
                    className="w-full rounded border border-white/10 bg-black/60 px-3 py-3 text-sm text-white placeholder:text-white/50 focus:border-white/30 focus:outline-none"
                  />
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button type="button" onClick={() => { setDeliveryMode('self'); resetPayment(); }} className={`rounded border p-4 text-left transition ${deliveryMode === 'self' ? 'border-white bg-white text-black' : 'border-white/10 bg-black/30 text-white/65 hover:border-white/30'}`}>
                  <span className="block text-[11px] uppercase tracking-widest font-bold">For myself</span>
                  <span className="block text-[9px] uppercase tracking-wider mt-1 opacity-70">Card details go to you</span>
                </button>
                <button type="button" onClick={() => { setDeliveryMode('gift'); resetPayment(); }} className={`rounded border p-4 text-left transition ${deliveryMode === 'gift' ? 'border-white bg-white text-black' : 'border-white/10 bg-black/30 text-white/65 hover:border-white/30'}`}>
                  <span className="block text-[11px] uppercase tracking-widest font-bold">Send as gift</span>
                  <span className="block text-[9px] uppercase tracking-wider mt-1 opacity-70">Private card details go to them</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[9.5px] uppercase tracking-wider text-white/65">Your name</span>
                  <input value={buyerName} onChange={(e) => { setBuyerName(e.target.value); resetPayment(); }} className="w-full rounded border border-white/10 bg-black/60 px-3 py-3 text-sm text-white focus:border-white/30 focus:outline-none" />
                </label>
                <label className="space-y-1">
                  <span className="text-[9.5px] uppercase tracking-wider text-white/65">Your email</span>
                  <input value={buyerEmail} readOnly type="email" className="w-full rounded border border-white/10 bg-black/40 px-3 py-3 text-sm text-white/70 focus:border-white/30 focus:outline-none" />
                </label>
              </div>

              {deliveryMode === 'gift' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded border border-white/10 bg-white/[0.03] p-4">
                  <label className="space-y-1">
                    <span className="text-[9.5px] uppercase tracking-wider text-white/65">Recipient name</span>
                    <input value={recipientName} onChange={(e) => { setRecipientName(e.target.value); resetPayment(); }} className="w-full rounded border border-white/10 bg-black/60 px-3 py-3 text-sm text-white focus:border-white/30 focus:outline-none" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[9.5px] uppercase tracking-wider text-white/65">Recipient email</span>
                    <input value={recipientEmail} onChange={(e) => { setRecipientEmail(e.target.value); resetPayment(); }} type="email" className="w-full rounded border border-white/10 bg-black/60 px-3 py-3 text-sm text-white focus:border-white/30 focus:outline-none" />
                  </label>
                </div>
              )}

              <div className="rounded border border-white/10 bg-black/30 p-4 text-[10px] uppercase tracking-wider leading-relaxed text-white/65">
                Gift cards are digital. A customer account is required. Shipping, discount codes, and gift-card payments do not apply when buying gift cards.
              </div>

              {!currentUser && (
                <div className="rounded border border-amber-300/25 bg-amber-950/20 p-4 text-[11px] uppercase tracking-wider text-amber-100">
                  Sign in or create an account before buying a gift card.
                  <button type="button" onClick={() => navigateTo('/account')} className="block mt-3 rounded bg-white px-4 py-3 text-[10px] font-bold uppercase tracking-[0.2em] text-black hover:bg-neutral-200">
                    Open account
                  </button>
                </div>
              )}

              {error && (
                <div className="rounded border border-red-500/25 bg-red-950/20 p-3 text-[11px] uppercase tracking-wider text-red-300">
                  {error}
                </div>
              )}

              {clientSecret && stripePromise && currentUser ? (
                <Elements stripe={stripePromise} options={{ clientSecret }}>
                  <GiftCardPaymentForm
                    paymentIntentId={paymentIntentId}
                    deliveryMode={deliveryMode}
                    recipientEmail={deliveryMode === 'gift' ? recipientEmail : buyerEmail}
                    currentUser={currentUser}
                    onError={setError}
                    onSuccess={setSuccess}
                  />
                </Elements>
              ) : (
                <button
                  type="button"
                  onClick={handleCreatePayment}
                  disabled={!canStartPayment || !currentUser}
                  className="w-full rounded bg-white px-5 py-4 text-[11px] font-bold uppercase tracking-[0.2em] text-black transition hover:bg-neutral-200 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/30 flex items-center justify-center gap-2"
                >
                  {creatingIntent ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                  Continue to payment
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
