import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, db } from '../lib/firebase';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  User,
  updateProfile
} from 'firebase/auth';
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp
} from 'firebase/firestore';
import { Loader2, ShoppingBag, MapPin, User as UserIcon, LogOut, Package, AlertCircle } from 'lucide-react';
import { navigateTo } from '../lib/navigation';
import { getApiUrl } from '../lib/api';

async function readJsonResponse(resp: Response) {
  const text = await resp.text();
  console.log('API status:', resp.status);
  console.log('API raw response:', text);

  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      'The account API returned a website page instead of JSON. Check that Hostinger is routing /api requests to your Node.js app.'
    );
  }
}

function getOrderItemImage(item: any) {
  if (typeof item?.image === 'string' && item.image.trim()) return item.image;
  if (Array.isArray(item?.images) && item.images[0]) return item.images[0];
  if (typeof item?.imageUrl === 'string' && item.imageUrl.trim()) return item.imageUrl;
  return '';
}

export default function CustomerAccount() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  
  // Auth Form State
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Email verification passcode registry states
  const [registrationStep, setRegistrationStep] = useState<'form' | 'verify'>('form');
  const [verificationCode, setVerificationCode] = useState('');
  const [serverDevCode, setServerDevCode] = useState<string | null>(null);

  // User Profile / Orders State
  const [orders, setOrders] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [savedAddress, setSavedAddress] = useState<any | null>(null);
  const [editingAddress, setEditingAddress] = useState(false);
  const [addressSubmitting, setAddressSubmitting] = useState(false);

  // Address Form State
  const [addrName, setAddrName] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrPostal, setAddrPostal] = useState('');
  const [addrCountry, setAddrCountry] = useState('Canada');
  const [addrPhone, setAddrPhone] = useState('');
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [editReviewRating, setEditReviewRating] = useState(5);
  const [editReviewComment, setEditReviewComment] = useState('');
  const [deleteAccountStep, setDeleteAccountStep] = useState<'idle' | 'code-sent'>('idle');
  const [deleteAccountCode, setDeleteAccountCode] = useState('');
  const [deleteAccountSubmitting, setDeleteAccountSubmitting] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      setAuthError(null);

      if (currentUser) {
        // Fetch order history
        fetchOrders(currentUser.email || '');
        fetchReviews(currentUser.uid, currentUser.email || '');
        // Fetch profile/saved address
        fetchAddress(currentUser.uid);
      } else {
        setOrders([]);
        setReviews([]);
        setSavedAddress(null);
      }
    });
    return () => unsubscribe();
  }, []);

  const fetchOrders = async (userEmail: string) => {
    if (!userEmail) return;
    setOrdersLoading(true);
    try {
      const q = query(
        collection(db, 'orders'),
        where('customerEmail', '==', userEmail.toLowerCase().trim())
      );
      const snap = await getDocs(q);
      const items: any[] = [];
      snap.forEach((doc) => {
        items.push({ id: doc.id, ...doc.data() });
      });
      // Sort orders locally since composite indexes are not required for this query.
      items.sort((a, b) => {
        const timeA = a.createdAt?.seconds || 0;
        const timeB = b.createdAt?.seconds || 0;
        return timeB - timeA;
      });
      setOrders(items);
    } catch (e) {
      console.error('Error fetching orders:', e);
    } finally {
      setOrdersLoading(false);
    }
  };

  const fetchReviews = async (uid: string, userEmail: string) => {
    try {
      const byUid = query(collection(db, 'reviews'), where('userId', '==', uid));
      const byEmail = query(collection(db, 'reviews'), where('userEmail', '==', userEmail));
      const [uidSnap, emailSnap] = await Promise.all([getDocs(byUid), getDocs(byEmail)]);
      const map = new Map<string, any>();
      uidSnap.forEach(d => map.set(d.id, { id: d.id, ...d.data() }));
      emailSnap.forEach(d => map.set(d.id, { id: d.id, ...d.data() }));
      setReviews(Array.from(map.values()).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
    } catch (err) {
      console.error('Failed to fetch account reviews:', err);
    }
  };

  const fetchAddress = async (uid: string) => {
    try {
      const docRef = doc(db, 'customers', uid);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        setSavedAddress(data.shippingAddress || null);
        if (data.shippingAddress) {
          setAddrName(data.shippingAddress.name || '');
          setAddrStreet(data.shippingAddress.street || '');
          setAddrCity(data.shippingAddress.city || '');
          setAddrState(data.shippingAddress.state || '');
          setAddrPostal(data.shippingAddress.postal || '');
          setAddrCountry(data.shippingAddress.country || 'Canada');
          setAddrPhone(data.shippingAddress.phone || '');
        }
      }
    } catch (e) {
      console.error('Error fetching customer profile:', e);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);

    const cleanEmail = email.toLowerCase().trim();

    try {
      if (mode === 'register') {
        if (password !== confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        
        // Transmit secure verification code
        const targetUrl = getApiUrl('/auth/send-code');
        const resp = await fetch(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail })
        });

        const data = await readJsonResponse(resp);
        if (!resp.ok) {
          throw new Error(data.error || 'Failed to transmit passcode.');
        }
        if (data.code) {
          setServerDevCode(data.code);
        }
        setRegistrationStep('verify');
      } else {
        // Sign in
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (err: any) {
      console.error('Auth error:', err);
      let errMsg = err.message || 'An error occurred during authentication.';
      if (errMsg.includes('auth/invalid-credential') || errMsg.includes('auth/wrong-password') || errMsg.includes('auth/user-not-found')) {
        errMsg = 'Invalid email address or security key credentials.';
      } else if (errMsg.includes('auth/email-already-in-use')) {
        errMsg = 'An account already exists with this email address.';
      }
      setAuthError(errMsg);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleVerifyAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);

    const cleanEmail = email.toLowerCase().trim();

    try {
      if (!verificationCode.trim()) {
        throw new Error('Please enter the verification code.');
      }

      // 1. Verify code on secure server side
      const targetUrl = getApiUrl('/auth/verify-code');
      const verifyResp = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, code: verificationCode.trim() })
      });

      const verifyData = await readJsonResponse(verifyResp);
      if (!verifyResp.ok) {
        throw new Error(verifyData.error || 'The verification code entered is incorrect.');
      }

      // 2. Register real credential
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(userCredential.user, {
        displayName: name || null
      });

      // 3. Document initialization in Firestore
      await setDoc(doc(db, 'customers', userCredential.user.uid), {
        name,
        email: cleanEmail,
        createdAt: new Date().toISOString()
      });

      // Reset flow variables
      setRegistrationStep('form');
      setVerificationCode('');
      setServerDevCode(null);

    } catch (err: any) {
      console.error('Verify and register error:', err);
      let errMsg = err.message || 'Verification process failed.';
      if (errMsg.includes('auth/email-already-in-use')) {
        errMsg = 'An account already exists with this email address.';
      }
      setAuthError(errMsg);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleResendCode = async () => {
    setAuthError(null);
    setAuthSubmitting(true);
    const cleanEmail = email.toLowerCase().trim();

    try {
      const targetUrl = getApiUrl('/auth/send-code');
      const resp = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail })
      });

      const data = await readJsonResponse(resp);
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to transmit passcode.');
      }
      if (data.code) {
        setServerDevCode(data.code);
      }
      setVerificationCode('');
      alert('Verification code resent successfully.');
    } catch (err: any) {
      setAuthError(err.message || 'Resend process failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setAddressSubmitting(true);

    const shippingAddress = {
      name: addrName,
      street: addrStreet,
      city: addrCity,
      state: addrState,
      postal: addrPostal,
      country: addrCountry,
      phone: addrPhone
    };

    try {
      await setDoc(doc(db, 'customers', user.uid), {
        name: user.displayName || addrName,
        email: user.email,
        shippingAddress,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      setSavedAddress(shippingAddress);
      setEditingAddress(false);
    } catch (e) {
      console.error('Error saving address:', e);
      alert('Failed to save address details.');
    } finally {
      setAddressSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      navigateTo('/');
    } catch (e) {
      console.error('Logout error:', e);
    }
  };

  const handleEditReview = (review: any) => {
    setEditingReviewId(review.id);
    setEditReviewRating(Number(review.rating || 5));
    setEditReviewComment(review.comment || '');
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReviewId || !editReviewComment.trim()) return;
    try {
      await updateDoc(doc(db, 'reviews', editingReviewId), {
        rating: editReviewRating,
        comment: editReviewComment.trim(),
        edited: true,
        editedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setEditingReviewId(null);
      setEditReviewComment('');
      if (user?.email) await fetchReviews(user.uid, user.email);
    } catch (err) {
      console.error('Failed to edit review:', err);
      setAuthError('Failed to update review. Please try again.');
    }
  };

  const requestDeleteAccountCode = async () => {
    if (!user) return;
    setDeleteAccountSubmitting(true);
    setAuthError(null);
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch(getApiUrl('/account/send-delete-code'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` }
      });
      const result = await readJsonResponse(resp);
      if (!resp.ok) throw new Error(result.error || 'Failed to send deletion code.');
      setDeleteAccountStep('code-sent');
    } catch (err: any) {
      setAuthError(err.message || 'Failed to send deletion code.');
    } finally {
      setDeleteAccountSubmitting(false);
    }
  };

  const confirmDeleteAccount = async () => {
    if (!user || !deleteAccountCode.trim()) return;
    setDeleteAccountSubmitting(true);
    setAuthError(null);
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch(getApiUrl('/account/delete'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({ code: deleteAccountCode })
      });
      const result = await readJsonResponse(resp);
      if (!resp.ok) throw new Error(result.error || 'Failed to delete account.');
      await signOut(auth);
      window.location.href = '/';
    } catch (err: any) {
      setAuthError(err.message || 'Failed to delete account.');
    } finally {
      setDeleteAccountSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-white font-mono">
        <Loader2 className="h-6 w-6 animate-spin text-white/50" />
        <span className="text-[10px] tracking-widest uppercase text-white/30">Loading your account...</span>
      </div>
    );
  }

  // --- LOGGED OUT FORM VIEWS ---
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-6 py-16 text-white font-mono">
        <div className="border border-white/10 bg-brand-black/60 rounded p-8 text-left space-y-6 shadow-2xl">
          
          <div className="border-b border-white/5 pb-4 text-center">
            <span className="text-[9px] tracking-[0.25em] text-white/30 uppercase block">NOX Customer Access</span>
            <h2 className="font-display font-light text-xl tracking-wide uppercase text-white mt-1">
              {mode === 'login' ? 'CUSTOMER LOG IN' : (registrationStep === 'verify' ? 'EMAIL VERIFICATION' : 'CREATE CUSTOMER ACCOUNT')}
            </h2>
            <p className="text-[8px] text-white/40 uppercase tracking-widest mt-1 text-center">
              {mode === 'login' 
                ? 'Access your orders, saved address, and reviews' 
                : (registrationStep === 'verify' 
                  ? 'Check your inbox for the verification code' 
                  : 'Create an account to checkout and save your address')}
            </p>
          </div>

          {authError && (
            <div className="bg-red-950/20 border border-red-500/20 p-4 rounded flex items-start gap-2.5 text-xs text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          {mode === 'register' && registrationStep === 'verify' ? (
            <form onSubmit={handleVerifyAndRegister} className="space-y-4">
              <div>
                <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1.5 flex justify-between">
                  <span>6-digit verification code</span>
                  <span className="text-[#d6cbbc] lowercase">sent to {email}</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="Verification code"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[14px] text-center tracking-[0.5em] font-mono font-bold focus:outline-none focus:border-white/30 text-white"
                />
              </div>

              {serverDevCode && (
                <div className="bg-orange-500/5 border border-orange-500/25 text-[#e9be81] text-[9px] p-4 rounded space-y-1.5">
                  <span className="font-bold uppercase tracking-wider block text-[8px]">🛠️ SANDBOX ENVIRONMENT NOTICE:</span>
                  <p className="text-[8.5px] leading-relaxed text-[#e9be81]/80">Since you are testing in dev mode, use this passcode directly to bypass real email SMTP:</p>
                  <span className="font-mono text-sm font-bold tracking-[0.25em] bg-black/50 px-3 py-1.5 rounded select-all text-white border border-white/5 inline-block mt-1">{serverDevCode}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-[9.5px] uppercase tracking-[0.2em] font-bold cursor-pointer transition flex items-center justify-center gap-2 mt-6 border-0"
              >
                {authSubmitting ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin text-black" />
                    VERIFYING CODE...
                  </>
                ) : (
                  'VERIFY & REGISTER'
                )}
              </button>

              <div className="flex justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setRegistrationStep('form');
                    setAuthError(null);
                  }}
                  className="text-[8.5px] uppercase tracking-widest text-white/40 hover:text-white cursor-pointer bg-transparent border-0"
                >
                  ← Back
                </button>
                
                <button
                  type="button"
                  onClick={handleResendCode}
                  disabled={authSubmitting}
                  className="text-[8.5px] uppercase tracking-widest text-[#d6cbbc] hover:text-white cursor-pointer bg-transparent border-0 underline"
                >
                  Resend Passcode
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleAuth} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[10px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                  />
                </div>
              )}

              <div>
                <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[10px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                />
              </div>

              <div>
                <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[10px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                />
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1.5">Confirm Password</label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[10px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-[9.5px] uppercase tracking-[0.2em] font-bold cursor-pointer transition flex items-center justify-center gap-2 mt-6 border-0"
              >
                {authSubmitting ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin text-black" />
                    PLEASE WAIT...
                  </>
                ) : (
                  mode === 'login' ? 'SIGN IN' : 'SEND CODE'
                )}
              </button>
            </form>
          )}

          <div className="text-center pt-4 border-t border-white/5">
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setRegistrationStep('form');
                setAuthError(null);
                setServerDevCode(null);
              }}
              className="text-[9px] uppercase tracking-widest text-[#d6cbbc] hover:text-white underline cursor-pointer bg-transparent border-0"
            >
              {mode === 'login' ? "DONT HAVE AN ACCOUNT? REGISTER" : "ALREADY HAVE AN ACCOUNT? LOG IN"}
            </button>
          </div>

        </div>
      </div>
    );
  }

  // --- LOGGED IN ACCOUNT DASHBOARD ---
  return (
    <div className="max-w-[1500px] mx-auto px-6 sm:px-12 py-16 text-white font-mono text-left">
      {/* Header Profile Dashboard */}
      <div className="border-b border-white/5 pb-6 mb-10 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <span className="text-[9px] tracking-[0.3em] text-white/30 uppercase block">Your NOX. Afterhours profile</span>
          <h1 className="font-display font-light text-4xl uppercase tracking-widest text-white mt-1">
            ACCOUNT HUB
          </h1>
          <p className="text-xs text-[#d6cbbc] uppercase tracking-wider mt-2 flex items-center gap-1.5">
            <UserIcon className="h-3 w-3" />
            Signed in as <span className="text-white font-bold">{user.email}</span>
          </p>
        </div>

        <button
          onClick={handleLogout}
          className="flex items-center gap-2 border border-red-500/20 hover:border-red-500/40 hover:bg-red-950/20 text-red-400 hover:text-red-300 px-4 py-2 rounded text-[9.5px] uppercase tracking-widest cursor-pointer transition font-bold self-start md:self-auto bg-transparent"
        >
          <LogOut className="h-3.5 w-3.5" />
          End Session
        </button>
      </div>

      {authError && (
        <div className="mb-8 bg-red-950/20 border border-red-500/20 p-4 rounded flex items-start gap-2.5 text-xs text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{authError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        
        {/* Left Side: Order history list - 8 Cols */}
        <div className="lg:col-span-8 space-y-7">
          <div className="border-b border-white/5 pb-2">
            <h3 className="text-[11px] font-bold uppercase tracking-widest text-white">ORDER HISTORY</h3>
          </div>

          {ordersLoading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-white/30 text-[10px] uppercase">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading your order history...
            </div>
          ) : orders.length === 0 ? (
            <div className="border border-dashed border-white/10 rounded p-8 text-center space-y-3">
              <Package className="h-6 w-6 text-white/20 mx-auto" />
              <p className="text-[10px] uppercase text-white/40 tracking-wider">No orders are linked to this account yet.</p>
              <button
                onClick={() => navigateTo('/shop')}
                className="px-5 py-2 bg-white text-black text-[9px] font-bold uppercase tracking-widest rounded hover:bg-neutral-200 cursor-pointer border-0"
              >
                Go to Shop
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {orders.map((order) => {
                const dateStr = order.createdAt?.seconds 
                  ? new Date(order.createdAt.seconds * 1000).toLocaleDateString('en-US', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    })
                  : 'Processing';

                return (
                  <div key={order.id} className="border border-white/10 bg-[#090909]/60 rounded p-7 space-y-5">
                    
                    {/* Order summary header */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-b border-white/5 pb-4 text-xs uppercase tracking-wider text-white/45">
                      <div className="space-y-1 min-w-0">
                        <span>ORDER NO: </span>
                        <span className="text-white font-bold break-words">{order.orderNumber}</span>
                      </div>
                      <div className="space-y-1 sm:text-right min-w-0">
                        <span>DATE PLACED: </span>
                        <span className="text-white font-bold break-words">{dateStr}</span>
                      </div>
                      <div className="space-y-1 sm:text-right min-w-0">
                        <span>TOTAL AMOUNT: </span>
                        <span className="text-[#d6cbbc] font-bold break-words">${order.total?.toFixed(2)} CAD</span>
                      </div>
                    </div>

                    {/* Order items */}
                    <div className="space-y-3">
                      {order.items?.map((item: any, itemIdx: number) => {
                        const itemImage = getOrderItemImage(item);
                        const itemPrice = Number(item.price || (order.subtotal / (order.items?.length || 1)) || 0);

                        return (
                        <div key={itemIdx} className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 sm:gap-5 text-sm">
                          <div className="flex items-center gap-4 min-w-0">
                            <div className="h-20 w-16 sm:h-24 sm:w-20 shrink-0 overflow-hidden rounded border border-white/10 bg-transparent flex items-center justify-center">
                              {itemImage ? (
                                <img
                                  src={itemImage}
                                  alt={item.name || 'Ordered product'}
                                  className="h-full w-full object-contain p-1.5"
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                />
                              ) : (
                                <ShoppingBag className="h-5 w-5 text-white/20" />
                              )}
                            </div>
                            <div className="space-y-0.5 min-w-0">
                              <span className="text-white uppercase font-medium block break-words">{item.name}</span>
                              <span className="block text-[11px] text-white/45 uppercase break-words">
                                SIZE: {item.size || 'OS'} | COLOR: {item.color || 'Default'} | QTY: {item.quantity || 1}
                              </span>
                            </div>
                          </div>
                          <span className="text-white/65 text-sm font-mono shrink-0 sm:text-right">
                            ${itemPrice.toFixed(2)}
                          </span>
                        </div>
                        );
                      })}
                    </div>

                    {/* Order statuses */}
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-2 pt-4 border-t border-white/5 text-xs uppercase tracking-widest text-white/35">
                      <div>
                        STATUS: <span className="text-green-400 font-bold">{order.paymentStatus}</span>
                      </div>
                      <div>
                        DELIVERY: <span className={`${order.fulfillmentStatus === 'shipped' || order.fulfillmentStatus === 'delivered' ? 'text-green-400' : 'text-[#d6cbbc]'} font-bold`}>{order.fulfillmentStatus}</span>
                      </div>
                    </div>

                  </div>
                );
              })}
            </div>
          )}

          <div className="border-t border-white/5 pt-7 space-y-4">
            <div className="border-b border-white/5 pb-2">
              <h3 className="text-[11px] font-bold uppercase tracking-widest text-white">YOUR REVIEWS</h3>
            </div>
            {reviews.length === 0 ? (
              <div className="border border-dashed border-white/10 rounded p-6 text-center text-[10px] uppercase text-white/35 tracking-wider">
                You have not reviewed any pieces yet.
              </div>
            ) : (
              <div className="space-y-4">
                {reviews.map((review) => (
                  <div key={review.id} className="border border-white/10 bg-[#090909]/60 rounded p-5 space-y-3">
                    {editingReviewId === review.id ? (
                      <form onSubmit={handleSaveReview} className="space-y-3">
                        <div className="grid grid-cols-5 gap-2">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setEditReviewRating(star)}
                              className={`border rounded py-2 text-[10px] uppercase tracking-widest cursor-pointer ${editReviewRating === star ? 'bg-white text-black border-white' : 'bg-black/40 text-white/50 border-white/10'}`}
                            >
                              {star}
                            </button>
                          ))}
                        </div>
                        <textarea
                          value={editReviewComment}
                          onChange={(e) => setEditReviewComment(e.target.value)}
                          rows={4}
                          className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[10px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                        />
                        <div className="flex gap-2">
                          <button type="submit" className="flex-1 bg-white text-black rounded py-2.5 text-[9px] uppercase tracking-widest font-bold cursor-pointer">Save Review</button>
                          <button type="button" onClick={() => setEditingReviewId(null)} className="px-4 bg-white/5 text-white rounded py-2.5 text-[9px] uppercase tracking-widest font-bold cursor-pointer border border-white/10">Cancel</button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                          <div>
                            <p className="text-white font-bold uppercase tracking-wider text-xs">{review.productName || 'NOX. Afterhours Piece'}</p>
                            <p className="text-[10px] uppercase tracking-widest text-white/40 mt-1">{Number(review.rating || 0)} / 5 stars {review.edited ? '/ Edited' : ''}</p>
                          </div>
                          <button onClick={() => handleEditReview(review)} className="text-[9px] uppercase tracking-widest text-[#d6cbbc] hover:text-white cursor-pointer">Edit</button>
                        </div>
                        <p className="text-white/65 text-xs leading-relaxed uppercase tracking-wider whitespace-pre-wrap">{review.comment}</p>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Shipping default settings - 4 Cols */}
        <div className="lg:col-span-4 space-y-6">
          <div className="border-b border-white/5 pb-2">
            <h3 className="text-[11px] font-bold uppercase tracking-widest text-white">DEFAULT SHIPPING INFO</h3>
          </div>

          <AnimatePresence mode="wait">
            {editingAddress ? (
              <motion.form
                key="edit-addr"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                onSubmit={handleSaveAddress}
                className="border border-white/10 bg-[#090909]/60 rounded p-6 space-y-4 text-left"
              >
                <div>
                  <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1">Recipient Name</label>
                  <input
                    type="text"
                    required
                    value={addrName}
                    onChange={(e) => setAddrName(e.target.value)}
                    className="w-full bg-black/60 border border-white/10 rounded px-2.5 py-2 text-[10px] focus:outline-none focus:border-white/30 text-white"
                  />
                </div>

                <div>
                  <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1">Street Address</label>
                  <input
                    type="text"
                    required
                    value={addrStreet}
                    onChange={(e) => setAddrStreet(e.target.value)}
                    className="w-full bg-black/60 border border-white/10 rounded px-2.5 py-2 text-[10px] focus:outline-none focus:border-white/30 text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1">City</label>
                    <input
                      type="text"
                      required
                      value={addrCity}
                      onChange={(e) => setAddrCity(e.target.value)}
                      className="w-full bg-black/60 border border-white/10 rounded px-2.5 py-2 text-[10px] focus:outline-none focus:border-white/30 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1">Province/State</label>
                    <input
                      type="text"
                      required
                      value={addrState}
                      onChange={(e) => setAddrState(e.target.value)}
                      className="w-full bg-black/60 border border-white/10 rounded px-2.5 py-2 text-[10px] focus:outline-none focus:border-white/30 text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1">Postal/ZIP Code</label>
                    <input
                      type="text"
                      required
                      value={addrPostal}
                      onChange={(e) => setAddrPostal(e.target.value)}
                      className="w-full bg-black/60 border border-white/10 rounded px-2.5 py-2 text-[10px] focus:outline-none focus:border-white/30 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1">Country</label>
                    <input
                      type="text"
                      required
                      value={addrCountry}
                      onChange={(e) => setAddrCountry(e.target.value)}
                      className="w-full bg-black/60 border border-white/10 rounded px-2.5 py-2 text-[10px] focus:outline-none focus:border-white/30 text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={addrPhone}
                    onChange={(e) => setAddrPhone(e.target.value)}
                    className="w-full bg-black/60 border border-white/10 rounded px-2.5 py-2 text-[10px] focus:outline-none focus:border-white/30 text-white"
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={addressSubmitting}
                    className="flex-1 bg-white hover:bg-neutral-200 text-black py-2.5 rounded font-mono text-[9px] uppercase tracking-widest font-bold cursor-pointer transition border-0"
                  >
                    {addressSubmitting ? 'SAVING...' : 'SAVE DETAILS'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingAddress(false)}
                    className="px-4 py-2.5 bg-white/5 hover:bg-white/10 text-white rounded font-mono text-[9px] uppercase tracking-widest font-bold cursor-pointer transition border border-white/10"
                  >
                    CANCEL
                  </button>
                </div>
              </motion.form>
            ) : (
              <motion.div
                key="view-addr"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="border border-white/10 bg-[#090909]/60 rounded p-6 space-y-4 text-left"
              >
                {savedAddress ? (
                  <div className="space-y-2 text-[10.5px] uppercase tracking-wider text-white/60 font-sans">
                    <p className="text-white font-bold font-mono">{savedAddress.name}</p>
                    <p>{savedAddress.street}</p>
                    <p>{savedAddress.city}, {savedAddress.state} {savedAddress.postal}</p>
                    <p>{savedAddress.country}</p>
                    {savedAddress.phone && <p className="mt-2 text-white/40">PHONE: {savedAddress.phone}</p>}
                  </div>
                ) : (
                  <p className="text-[10px] text-white/30 uppercase tracking-wider">No default shipping address saved yet.</p>
                )}

                <button
                  onClick={() => setEditingAddress(true)}
                  className="w-full py-2.5 border border-white/10 hover:border-white/30 hover:bg-white/5 text-white/80 hover:text-white rounded font-mono text-[9px] uppercase tracking-widest font-bold cursor-pointer transition bg-transparent"
                >
                  {savedAddress ? 'EDIT SHIPPING INFO' : 'ADD SHIPPING INFO'}
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="border border-red-500/20 bg-red-950/10 rounded p-6 space-y-4">
            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-widest text-red-300">Delete Account</h3>
              <p className="text-[10px] text-white/40 uppercase tracking-wider mt-2 leading-relaxed">
                This deletes your customer login and saved profile. We may keep order records where required for tax, chargeback, or legal reasons.
              </p>
            </div>
            {deleteAccountStep === 'code-sent' && (
              <input
                value={deleteAccountCode}
                onChange={(e) => setDeleteAccountCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6 digit code"
                className="w-full bg-black/60 border border-red-500/20 rounded px-3 py-2.5 text-[12px] text-center tracking-[0.35em] font-bold focus:outline-none focus:border-red-400 text-white"
              />
            )}
            <button
              type="button"
              disabled={deleteAccountSubmitting}
              onClick={deleteAccountStep === 'code-sent' ? confirmDeleteAccount : requestDeleteAccountCode}
              className="w-full py-2.5 border border-red-500/30 hover:border-red-500/60 hover:bg-red-950/30 text-red-300 rounded font-mono text-[9px] uppercase tracking-widest font-bold cursor-pointer transition bg-transparent disabled:opacity-50"
            >
              {deleteAccountSubmitting ? 'Please wait...' : deleteAccountStep === 'code-sent' ? 'Confirm Delete Account' : 'Send Delete Code'}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
