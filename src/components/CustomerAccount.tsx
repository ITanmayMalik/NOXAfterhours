import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { db } from '../lib/firebase';
import { getFirebaseAuth } from '../lib/firebaseAuth';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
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
import { Loader2, ShoppingBag, User as UserIcon, LogOut, Package, AlertCircle, Settings, ChevronDown, X } from 'lucide-react';
import { navigateTo } from '../lib/navigation';
import { getApiUrl, getAppCheckHeaders } from '../lib/api';
import { SkeletonBlock } from './SkeletonLoaders';
const auth = getFirebaseAuth();

async function readJsonResponse(resp: Response) {
  const text = await resp.text();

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

function getOrderItemProductPath(item: any) {
  const productKey = String(item?.slug || item?.productSlug || item?.productId || '').trim();
  return productKey ? `/product/${encodeURIComponent(productKey)}` : '';
}

function getProductImage(product: any) {
  if (typeof product?.image === 'string' && product.image.trim()) return product.image;
  if (Array.isArray(product?.images) && product.images[0]) return product.images[0];
  if (typeof product?.imageUrl === 'string' && product.imageUrl.trim()) return product.imageUrl;
  return '';
}

function formatOrderStatusLabel(value?: string) {
  return String(value || 'pending').replace(/_/g, ' ');
}

function getOrderTrackingDetails(order: any) {
  const orderTrackingNumber = String(order?.trackingNumber || '').trim();
  const details = orderTrackingNumber
    ? [{
        key: 'order',
        label: 'Order shipment',
        carrier: String(order?.carrier || 'Carrier').trim(),
        trackingNumber: orderTrackingNumber
      }]
    : [];

  (order?.items || []).forEach((item: any, index: number) => {
    const itemTrackingNumber = String(item?.trackingNumber || '').trim();
    if (!itemTrackingNumber) return;
    details.push({
      key: `${index}-${itemTrackingNumber}`,
      label: item?.name || `Item ${index + 1}`,
      carrier: String(item?.carrier || order?.carrier || 'Carrier').trim(),
      trackingNumber: itemTrackingNumber
    });
  });

  return details;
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
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const [currentAccountPath, setCurrentAccountPath] = useState(window.location.pathname);

  // Email verification passcode registry states
  const [registrationStep, setRegistrationStep] = useState<'form' | 'verify'>('form');
  const [verificationCode, setVerificationCode] = useState('');
  const [serverDevCode, setServerDevCode] = useState<string | null>(null);

  // User Profile / Orders State
  const [orders, setOrders] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [addressSubmitting, setAddressSubmitting] = useState(false);
  const [returnReasonByOrder, setReturnReasonByOrder] = useState<Record<string, string>>({});
  const [returnTypeByOrder, setReturnTypeByOrder] = useState<Record<string, 'return' | 'exchange'>>({});
  const [returnSubmittingOrder, setReturnSubmittingOrder] = useState<string | null>(null);
  const [returnRequestOrder, setReturnRequestOrder] = useState<any | null>(null);
  const [returnSelectedItemIndex, setReturnSelectedItemIndex] = useState('');
  const [expandedOrderIds, setExpandedOrderIds] = useState<string[]>([]);

  // Address Form State
  const [addrName, setAddrName] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrStreet2, setAddrStreet2] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrPostal, setAddrPostal] = useState('');
  const [addrCountry, setAddrCountry] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addressAutocompleteStatus, setAddressAutocompleteStatus] = useState('');
  const accountStreetInputRef = useRef<HTMLInputElement | null>(null);
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [editReviewRating, setEditReviewRating] = useState(5);
  const [editReviewComment, setEditReviewComment] = useState('');
  const [deleteAccountStep, setDeleteAccountStep] = useState<'idle' | 'code-sent'>('idle');
  const [deleteAccountCode, setDeleteAccountCode] = useState('');
  const [deleteAccountSubmitting, setDeleteAccountSubmitting] = useState(false);
  const [emailPreferences, setEmailPreferences] = useState({ newsletter: false, waitlist: false, restock: false });
  const [emailPreferencesLoading, setEmailPreferencesLoading] = useState(false);
  const [emailPreferenceUpdating, setEmailPreferenceUpdating] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setLoading(false);
      setAuthError(null);
      setAuthSuccess(null);

      if (currentUser) {
        // Fetch order history
        fetchOrders(currentUser.uid);
        fetchReviews(currentUser.uid, currentUser.email || '');
        // Fetch profile/saved address
        fetchAddress(currentUser.uid);
        fetchEmailPreferences(currentUser);
      } else {
        setOrders([]);
        setReviews([]);
        setEmailPreferences({ newsletter: false, waitlist: false, restock: false });
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const handlePopState = () => setCurrentAccountPath(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (!returnRequestOrder) return;
    const scrollY = window.scrollY;
    const previousBodyOverflow = document.body.style.overflow;
    const previousBodyPosition = document.body.style.position;
    const previousBodyTop = document.body.style.top;
    const previousBodyWidth = document.body.style.width;
    const previousHtmlOverflow = document.documentElement.style.overflow;

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';

    return () => {
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
      document.body.style.position = previousBodyPosition;
      document.body.style.top = previousBodyTop;
      document.body.style.width = previousBodyWidth;
      window.scrollTo(0, scrollY);
    };
  }, [returnRequestOrder]);

  const fetchOrders = async (uid: string) => {
    if (!uid) return;
    setOrdersLoading(true);
    try {
      const q = query(
        collection(db, 'orders'),
        where('customerId', '==', uid)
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
      const reviewList = Array.from(map.values());
      const productIds = Array.from(new Set(reviewList.map(review => review.productId).filter(Boolean)));
      const productEntries = await Promise.all(productIds.map(async (productId) => {
        try {
          const productSnap = await getDoc(doc(db, 'products', productId));
          if (!productSnap.exists()) return [productId, null] as const;
          return [productId, { id: productSnap.id, ...productSnap.data() }] as const;
        } catch {
          return [productId, null] as const;
        }
      }));
      const productMap = new Map<string, any>(productEntries);
      const enrichedReviews = reviewList.map((review) => {
        const product = productMap.get(review.productId) as any;
        return {
          ...review,
          productName: review.productName || product?.name || 'NOX. Afterhours Piece',
          productImage: review.productImage || getProductImage(product),
          productSlug: review.productSlug || product?.slug || product?.id || review.productId
        };
      });
      setReviews(enrichedReviews.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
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
        if (data.shippingAddress) {
          setAddrName(data.shippingAddress.name || '');
          setAddrStreet(data.shippingAddress.street || data.shippingAddress.addressLine1 || '');
          setAddrStreet2(data.shippingAddress.addressLine2 || data.shippingAddress.unit || data.shippingAddress.apartment || data.shippingAddress.room || data.shippingAddress.houseNumber || '');
          setAddrCity(data.shippingAddress.city || '');
          setAddrState(data.shippingAddress.state || '');
          setAddrPostal(data.shippingAddress.postal || '');
          setAddrCountry(data.shippingAddress.country || '');
          setAddrPhone(data.shippingAddress.phone || '');
        }
      }
    } catch (e) {
      console.error('Error fetching customer profile:', e);
    }
  };

  const fetchEmailPreferences = async (currentUser: User) => {
    setEmailPreferencesLoading(true);
    try {
      const idToken = await currentUser.getIdToken();
      const appCheckHeaders = await getAppCheckHeaders();
      const resp = await fetch(getApiUrl('/account/email-preferences'), {
        headers: { Authorization: `Bearer ${idToken}`, ...appCheckHeaders }
      });
      const result = await readJsonResponse(resp);
      if (!resp.ok) throw new Error(result.error || 'Failed to load email preferences.');
      setEmailPreferences({
        newsletter: Boolean(result.newsletter),
        waitlist: Boolean(result.waitlist),
        restock: Boolean(result.restock)
      });
    } catch (err) {
      console.error('Failed to load email preferences:', err);
    } finally {
      setEmailPreferencesLoading(false);
    }
  };

  useEffect(() => {
    const googleMapsApiKey = ((import.meta as any).env || {}).VITE_GOOGLE_MAPS_API_KEY || '';
    if (!googleMapsApiKey || !accountStreetInputRef.current) {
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
      if (!google?.maps?.places || !accountStreetInputRef.current) return;

      autocomplete = new google.maps.places.Autocomplete(accountStreetInputRef.current, {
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

        setAddrStreet([streetNumber, route].filter(Boolean).join(' ') || place.formatted_address || addrStreet);
        setAddrCity(locality);
        setAddrState(adminArea);
        setAddrPostal(postalCode);
        setAddrCountry(selectedCountry);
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
  }, [currentAccountPath]);

  const updateEmailPreference = async (list: 'newsletter' | 'waitlist' | 'restock', subscribed: boolean) => {
    if (!user) return;
    setEmailPreferenceUpdating(list);
    setAuthError(null);
    try {
      const idToken = await user.getIdToken();
      const appCheckHeaders = await getAppCheckHeaders();
      const resp = await fetch(getApiUrl('/account/email-preferences'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...appCheckHeaders
        },
        body: JSON.stringify({ list, subscribed })
      });
      const result = await readJsonResponse(resp);
      if (!resp.ok) throw new Error(result.error || 'Failed to update email preferences.');
      setEmailPreferences((current) => ({ ...current, [list]: subscribed }));
    } catch (err: any) {
      setAuthError(err.message || 'Failed to update email preferences.');
    } finally {
      setEmailPreferenceUpdating(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.email) return;
    setAuthError(null);
    setAuthSuccess(null);

    if (newPassword.length < 6) {
      setAuthError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setAuthError('New password confirmation does not match.');
      return;
    }

    setPasswordSubmitting(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPassword);

      const idToken = await user.getIdToken(true);
      const appCheckHeaders = await getAppCheckHeaders();
      const resp = await fetch(getApiUrl('/account/password-changed'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, ...appCheckHeaders }
      });
      const result = await readJsonResponse(resp);
      if (!resp.ok) throw new Error(result.error || 'Password changed, but confirmation email failed.');

      setCurrentPassword('');
      setNewPassword('');
      setNewPasswordConfirm('');
      setAuthSuccess('Password changed successfully. A confirmation email has been sent.');
    } catch (err: any) {
      console.error('Password change error:', err);
      let errMsg = err.message || 'Failed to change password.';
      if (errMsg.includes('auth/invalid-credential') || errMsg.includes('auth/wrong-password')) {
        errMsg = 'Current password is incorrect.';
      } else if (errMsg.includes('auth/requires-recent-login')) {
        errMsg = 'Please sign out, sign back in, then try changing your password again.';
      } else if (errMsg.includes('auth/weak-password')) {
        errMsg = 'New password must be at least 6 characters.';
      }
      setAuthError(errMsg);
    } finally {
      setPasswordSubmitting(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);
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
        const appCheckHeaders = await getAppCheckHeaders();
        const resp = await fetch(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...appCheckHeaders },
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
      const appCheckHeaders = await getAppCheckHeaders();
      const verifyResp = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...appCheckHeaders },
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
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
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
      const appCheckHeaders = await getAppCheckHeaders();
      const resp = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...appCheckHeaders },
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
      addressLine1: addrStreet,
      addressLine2: addrStreet2,
      city: addrCity,
      state: addrState,
      province: addrState,
      region: addrState,
      postal: addrPostal,
      postalCode: addrPostal,
      zip: addrPostal,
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

  const handleForgotPassword = async () => {
    const cleanEmail = email.toLowerCase().trim();
    setAuthError(null);
    setAuthSuccess(null);

    if (!cleanEmail) {
      setAuthError('Enter your email address first, then request a reset link.');
      return;
    }

    setAuthSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail, {
        url: `${window.location.origin}/account`,
        handleCodeInApp: false
      });
      setAuthSuccess('Password reset link sent. Check your inbox for the temporary reset link.');
      setForgotPasswordOpen(false);
    } catch (err: any) {
      console.error('Password reset error:', err);
      let errMsg = err.message || 'Failed to send password reset link.';
      if (errMsg.includes('auth/user-not-found')) {
        errMsg = 'No customer account exists for that email address.';
      } else if (errMsg.includes('auth/invalid-email')) {
        errMsg = 'Enter a valid email address before requesting a reset link.';
      }
      setAuthError(errMsg);
    } finally {
      setAuthSubmitting(false);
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

  const openReturnRequestModal = (order: any) => {
    const orderId = order?.id || order?.orderNumber;
    setAuthError(null);
    setAuthSuccess(null);
    setReturnRequestOrder(order);
    setReturnSelectedItemIndex((order?.items || []).length === 1 ? '0' : '');
    if (orderId && !returnTypeByOrder[orderId]) {
      setReturnTypeByOrder((current) => ({ ...current, [orderId]: 'return' }));
    }
  };

  const isOwnReview = (review: any) => {
    if (!user) return false;
    const userEmail = String(user.email || '').toLowerCase().trim();
    return (
      review.userId === user.uid ||
      review.customerId === user.uid ||
      (userEmail && String(review.userEmail || review.customerEmail || '').toLowerCase().trim() === userEmail)
    );
  };

  const handleDeleteReview = async (review: any) => {
    if (!user || !review?.id || !isOwnReview(review)) return;
    const confirmed = window.confirm('Delete this review? This cannot be undone.');
    if (!confirmed) return;

    setDeletingReviewId(review.id);
    setAuthError(null);
    setAuthSuccess(null);
    try {
      const idToken = await user.getIdToken();
      const response = await fetch(getApiUrl('/api/reviews/delete'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...(await getAppCheckHeaders())
        },
        body: JSON.stringify({ reviewId: review.id })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete review.');
      }
      if (editingReviewId === review.id) {
        setEditingReviewId(null);
        setEditReviewComment('');
        setEditReviewRating(5);
      }
      await fetchReviews(user.uid, user.email || '');
      setAuthSuccess('Review deleted.');
    } catch (err: any) {
      console.error('Failed to delete review:', err);
      setAuthError(err.message || 'Failed to delete review. Please try again.');
    } finally {
      setDeletingReviewId(null);
    }
  };

  const closeReturnRequestModal = () => {
    if (returnSubmittingOrder) return;
    setReturnRequestOrder(null);
    setReturnSelectedItemIndex('');
    setAuthError(null);
  };

  const handleReturnRequest = async (order: any) => {
    if (!user || !order?.id) return;
    const reason = (returnReasonByOrder[order.id] || '').trim();
    if (!reason) {
      setAuthError('Add a short reason before sending the return or exchange request.');
      return;
    }
    const itemIndex = Number(returnSelectedItemIndex);
    const selectedItem = Number.isInteger(itemIndex) ? order.items?.[itemIndex] : null;
    if (!selectedItem) {
      setAuthError('Select the item you want help with before sending the request.');
      return;
    }

    setReturnSubmittingOrder(order.id);
    setAuthError(null);
    setAuthSuccess(null);
    try {
      const idToken = await user.getIdToken();
      const response = await fetch(getApiUrl('/api/account/return-request'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...(await getAppCheckHeaders())
        },
        body: JSON.stringify({
          orderId: order.id,
          requestType: returnTypeByOrder[order.id] || 'return',
          reason,
          itemIndex
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Could not submit the request. Please try again.');
      }
      setReturnReasonByOrder((current) => ({ ...current, [order.id]: '' }));
      setReturnRequestOrder(null);
      setReturnSelectedItemIndex('');
      setAuthSuccess('Request sent. NOX. Afterhours will review it and follow up by email.');
    } catch (err: any) {
      console.error('Return request failed:', err);
      setAuthError(err.message || 'Could not submit the request. Please try again.');
    } finally {
      setReturnSubmittingOrder(null);
    }
  };

  const toggleOrderExpanded = (orderId: string) => {
    setExpandedOrderIds((current) =>
      current.includes(orderId)
        ? current.filter((id) => id !== orderId)
        : [...current, orderId]
    );
  };

  const requestDeleteAccountCode = async () => {
    if (!user) return;
    setDeleteAccountSubmitting(true);
    setAuthError(null);
    try {
      const idToken = await user.getIdToken();
      const appCheckHeaders = await getAppCheckHeaders();
      const resp = await fetch(getApiUrl('/account/send-delete-code'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, ...appCheckHeaders }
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
      const appCheckHeaders = await getAppCheckHeaders();
      const resp = await fetch(getApiUrl('/account/delete'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...appCheckHeaders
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
      <div className="max-w-5xl mx-auto px-6 py-16 text-white font-mono">
        <div className="rounded border border-white/10 bg-brand-black/60 p-8 space-y-8">
          <div className="space-y-3 border-b border-white/5 pb-5">
            <SkeletonBlock className="mx-auto h-3 w-44" />
            <SkeletonBlock className="mx-auto h-8 w-64 max-w-full" />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-24 w-full" />
          </div>
          <SkeletonBlock className="h-44 w-full" />
        </div>
      </div>
    );
  }

  const isSettingsPage = currentAccountPath.startsWith('/account/settings');

  // --- LOGGED OUT FORM VIEWS ---
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-6 py-16 text-white font-mono">
        <div className="border border-white/10 bg-brand-black/60 rounded p-8 text-left space-y-6 shadow-2xl">
          
          <div className="border-b border-white/5 pb-4 text-center">
            <span className="text-[10px] tracking-[0.25em] text-white/55 uppercase block">NOX Customer Access</span>
            <h2 className="font-display font-light text-xl tracking-wide uppercase text-white mt-1">
              {mode === 'login' ? 'CUSTOMER LOG IN' : (registrationStep === 'verify' ? 'EMAIL VERIFICATION' : 'CREATE CUSTOMER ACCOUNT')}
            </h2>
            <p className="text-[9px] text-white/65 uppercase tracking-widest mt-1 text-center">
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

          {authSuccess && (
            <div className="bg-green-950/20 border border-green-500/20 p-4 rounded flex items-start gap-2.5 text-xs text-green-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{authSuccess}</span>
            </div>
          )}

          {mode === 'register' && registrationStep === 'verify' ? (
            <form onSubmit={handleVerifyAndRegister} className="space-y-4">
              <div>
                <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5 flex justify-between">
                  <span>6-digit verification code</span>
                  <span className="text-[#d6cbbc] lowercase">sent to {email}</span>
                </label>
                <p className="mb-2 text-[9px] uppercase tracking-widest text-white/45">
                  One-time code expires in 5 minutes
                </p>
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
                <div className="bg-orange-500/5 border border-orange-500/25 text-[#e9be81] text-[10px] p-4 rounded space-y-1.5">
                  <span className="font-bold uppercase tracking-wider block text-[9px]">🛠️ SANDBOX ENVIRONMENT NOTICE:</span>
                  <p className="text-[9.5px] leading-relaxed text-[#e9be81]/80">Since you are testing in dev mode, use this passcode directly to bypass real email SMTP:</p>
                  <span className="font-mono text-sm font-bold tracking-[0.25em] bg-black/50 px-3 py-1.5 rounded select-all text-white border border-white/5 inline-block mt-1">{serverDevCode}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-[10.5px] uppercase tracking-[0.2em] font-bold cursor-pointer transition flex items-center justify-center gap-2 mt-6 border-0"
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
                  className="text-[9.5px] uppercase tracking-widest text-white/65 hover:text-white cursor-pointer bg-transparent border-0"
                >
                  ← Back
                </button>
                
                <button
                  type="button"
                  onClick={handleResendCode}
                  disabled={authSubmitting}
                  className="text-[9.5px] uppercase tracking-widest text-[#d6cbbc] hover:text-white cursor-pointer bg-transparent border-0 underline"
                >
                  Resend Passcode
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleAuth} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                  />
                </div>
              )}

              <div>
                <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Email Address</label>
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
                <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                />
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Confirm Password</label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-[10.5px] uppercase tracking-[0.2em] font-bold cursor-pointer transition flex items-center justify-center gap-2 mt-6 border-0"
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

              {mode === 'login' && (
                <div className="pt-1 text-center space-y-3">
                  <button
                    type="button"
                    onClick={() => setForgotPasswordOpen(!forgotPasswordOpen)}
                    className="text-[9.5px] uppercase tracking-widest text-white/45 hover:text-[#d6cbbc] cursor-pointer bg-transparent border-0 underline"
                  >
                    Forgot password?
                  </button>

                  <AnimatePresence>
                    {forgotPasswordOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className="border border-white/10 bg-black/30 rounded p-4 space-y-3 text-left"
                      >
                        <p className="text-[10px] uppercase tracking-wider text-white/65 leading-relaxed">
                          Enter your account email above and we will send a temporary password reset link.
                        </p>
                        <button
                          type="button"
                          onClick={handleForgotPassword}
                          disabled={authSubmitting}
                          className="w-full bg-white/5 hover:bg-white/10 border border-white/10 text-white py-2.5 rounded font-mono text-[9.5px] uppercase tracking-widest font-bold cursor-pointer transition disabled:opacity-50"
                        >
                          {authSubmitting ? 'Sending...' : 'Send Reset Link'}
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </form>
          )}

          <div className="text-center pt-4 border-t border-white/5">
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setRegistrationStep('form');
                setAuthError(null);
                setAuthSuccess(null);
                setForgotPasswordOpen(false);
                setServerDevCode(null);
              }}
              className="text-[10px] uppercase tracking-widest text-[#d6cbbc] hover:text-white underline cursor-pointer bg-transparent border-0"
            >
              {mode === 'login' ? "DONT HAVE AN ACCOUNT? REGISTER" : "ALREADY HAVE AN ACCOUNT? LOG IN"}
            </button>
          </div>

        </div>
      </div>
    );
  }

  if (isSettingsPage) {
    return (
      <div className="max-w-5xl mx-auto px-6 sm:px-12 py-16 text-white font-mono text-left">
        <div className="border-b border-white/5 pb-6 mb-8 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <span className="text-[10px] tracking-[0.3em] text-[#d6cbbc] uppercase block font-bold">Account Settings</span>
            <h1 className="font-display font-light text-4xl uppercase tracking-widest text-white mt-1">
              PROFILE CONTROLS
            </h1>
            <p className="text-xs text-white/45 uppercase tracking-wider mt-2 break-all">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('/account')}
            className="px-4 py-2.5 rounded border border-white/10 hover:border-white/30 hover:bg-white/5 text-white/70 hover:text-white font-mono text-[10px] uppercase tracking-widest font-bold cursor-pointer bg-transparent"
          >
            Back to Account
          </button>
        </div>

        {authError && (
          <div className="mb-8 bg-red-950/20 border border-red-500/20 p-4 rounded flex items-start gap-2.5 text-xs text-red-400">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {authSuccess && (
          <div className="mb-8 bg-green-950/20 border border-green-500/20 p-4 rounded flex items-start gap-2.5 text-xs text-green-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{authSuccess}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="border border-white/10 bg-[#090909]/60 rounded p-6 space-y-4">
            <div>
              <h3 className="text-[12px] font-bold uppercase tracking-widest text-white">Email Preferences</h3>
              <p className="text-[11px] text-white/65 uppercase tracking-wider mt-2 leading-relaxed">
                Choose which NOX. Afterhours updates arrive in your inbox.
              </p>
            </div>
            {emailPreferencesLoading ? (
              <div className="py-4 flex items-center gap-2 text-white/60 text-[11px] uppercase tracking-widest">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading preferences...
              </div>
            ) : (
              <div className="space-y-3">
                {([
                  ['newsletter', 'Newsletter', 'Drop notes, shop updates, and brand announcements.'],
                  ['waitlist', 'Waitlist', 'Early notices tied to waitlist mode and upcoming access.'],
                  ['restock', 'Restock Alerts', 'Back-in-stock style alerts and restock reminders.']
                ] as const).map(([key, label, description]) => (
                  <div key={key} className="flex items-center justify-between gap-4 border border-white/5 rounded p-3 bg-black/30">
                    <div>
                      <p className="text-[11px] uppercase tracking-widest text-white font-bold">{label}</p>
                      <p className="text-[10px] uppercase tracking-wider text-white/60 mt-1 leading-relaxed">{description}</p>
                    </div>
                    <button
                      type="button"
                      disabled={emailPreferenceUpdating === key}
                      onClick={() => updateEmailPreference(key, !emailPreferences[key])}
                      className={`shrink-0 px-3 py-2 rounded border font-mono text-[9.5px] uppercase tracking-widest font-bold cursor-pointer transition disabled:opacity-50 ${
                        emailPreferences[key]
                          ? 'border-red-500/30 text-red-300 hover:bg-red-950/20'
                          : 'border-white/20 text-white hover:bg-white/10'
                      }`}
                    >
                      {emailPreferenceUpdating === key ? 'Saving...' : emailPreferences[key] ? 'Remove' : 'Join'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleChangePassword} className="border border-white/10 bg-[#090909]/60 rounded p-6 space-y-4">
            <div>
              <h3 className="text-[12px] font-bold uppercase tracking-widest text-white">Password & Security</h3>
              <p className="text-[11px] text-white/65 uppercase tracking-wider mt-2 leading-relaxed">
                Change your password with your current password. We will email you when the change is complete.
              </p>
            </div>
            <div className="space-y-3">
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                required
                className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password"
                required
                minLength={6}
                className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
              />
              <input
                type="password"
                value={newPasswordConfirm}
                onChange={(e) => setNewPasswordConfirm(e.target.value)}
                placeholder="Confirm new password"
                required
                minLength={6}
                className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
              />
            </div>
            <button
              type="submit"
              disabled={passwordSubmitting}
              className="w-full py-2.5 bg-white hover:bg-neutral-200 text-black rounded font-mono text-[10px] uppercase tracking-widest font-bold cursor-pointer transition border-0 disabled:opacity-50"
            >
              {passwordSubmitting ? 'Changing password...' : 'Change Password'}
            </button>
          </form>

          <form onSubmit={handleSaveAddress} className="lg:col-span-2 border border-white/10 bg-[#090909]/60 rounded p-6 space-y-4">
            <div>
              <h3 className="text-[12px] font-bold uppercase tracking-widest text-white">Default Shipping Address</h3>
              <p className="text-[11px] text-white/65 uppercase tracking-wider mt-2 leading-relaxed">
                Save the delivery details checkout can fill in for future orders.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Recipient Full Name *</label>
                <input
                  type="text"
                  required
                  value={addrName}
                  onChange={(e) => setAddrName(e.target.value)}
                  placeholder="Full name"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                />
              </div>

              <div>
                <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Phone Number</label>
                <input
                  type="tel"
                  value={addrPhone}
                  onChange={(e) => setAddrPhone(e.target.value)}
                  placeholder="Phone number"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Street Address *</label>
              <input
                ref={accountStreetInputRef}
                type="text"
                required
                value={addrStreet}
                onChange={(e) => setAddrStreet(e.target.value)}
                placeholder="Street address"
                className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
              />
              {addressAutocompleteStatus && (
                <span className="block mt-1 text-[9px] uppercase tracking-wider text-white/55">
                  {addressAutocompleteStatus}
                </span>
              )}
            </div>

            <div>
              <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Apt / Room / House No. (Optional)</label>
              <input
                type="text"
                value={addrStreet2}
                onChange={(e) => setAddrStreet2(e.target.value)}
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
                  value={addrCity}
                  onChange={(e) => setAddrCity(e.target.value)}
                  placeholder="City"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                />
              </div>
              <div>
                <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Province / State *</label>
                <input
                  type="text"
                  required
                  value={addrState}
                  onChange={(e) => setAddrState(e.target.value)}
                  placeholder="Province or state"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                />
              </div>
              <div>
                <label className="block text-[9.5px] uppercase tracking-wider text-white/65 mb-1.5">Postal / ZIP Code *</label>
                <input
                  type="text"
                  required
                  value={addrPostal}
                  onChange={(e) => setAddrPostal(e.target.value)}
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
                value={addrCountry}
                onChange={(e) => setAddrCountry(e.target.value)}
                placeholder="Country"
                className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
              />
            </div>

            <button
              type="submit"
              disabled={addressSubmitting}
              className="w-full py-2.5 bg-white hover:bg-neutral-200 text-black rounded font-mono text-[10px] uppercase tracking-widest font-bold cursor-pointer transition border-0 disabled:opacity-50"
            >
              {addressSubmitting ? 'Saving address...' : 'Save Default Shipping Address'}
            </button>
          </form>

          <div className="lg:col-span-2 border border-red-500/20 bg-red-950/10 rounded p-6 space-y-4">
            <div>
              <h3 className="text-[12px] font-bold uppercase tracking-widest text-red-300">Delete Account</h3>
              <p className="text-[11px] text-white/65 uppercase tracking-wider mt-2 leading-relaxed">
                This deletes your customer login and saved profile. We may keep order records where required for tax, chargeback, or legal reasons.
              </p>
            </div>
            {deleteAccountStep === 'code-sent' && (
              <div>
                <p className="mb-2 text-[9px] uppercase tracking-widest text-red-200/60">
                  One-time code expires in 5 minutes
                </p>
                <input
                  value={deleteAccountCode}
                  onChange={(e) => setDeleteAccountCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6 digit code"
                  className="w-full bg-black/60 border border-red-500/20 rounded px-3 py-2.5 text-[12px] text-center tracking-[0.35em] font-bold focus:outline-none focus:border-red-400 text-white"
                />
              </div>
            )}
            <button
              type="button"
              disabled={deleteAccountSubmitting}
              onClick={deleteAccountStep === 'code-sent' ? confirmDeleteAccount : requestDeleteAccountCode}
              className="w-full py-2.5 border border-red-500/30 hover:border-red-500/60 hover:bg-red-950/30 text-red-300 rounded font-mono text-[10px] uppercase tracking-widest font-bold cursor-pointer transition bg-transparent disabled:opacity-50"
            >
              {deleteAccountSubmitting ? 'Please wait...' : deleteAccountStep === 'code-sent' ? 'Confirm Delete Account' : 'Send Delete Code'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- LOGGED IN ACCOUNT DASHBOARD ---
  return (
    <div className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-8 2xl:px-12 py-10 lg:py-12 2xl:py-16 text-white font-mono text-left">
      {/* Header Profile Dashboard */}
      <div className="border-b border-white/5 pb-6 mb-10 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <span className="text-[10px] tracking-[0.3em] text-white/55 uppercase block">Your NOX. Afterhours profile</span>
          <h1 className="font-display font-light text-3xl sm:text-4xl uppercase tracking-widest text-white mt-1">
            ACCOUNT HUB
          </h1>
          <p className="text-xs text-[#d6cbbc] uppercase tracking-wider mt-2 flex items-center gap-1.5">
            <UserIcon className="h-3 w-3" />
            Signed in as <span className="text-white font-bold">{user.email}</span>
          </p>
        </div>

        <button
          onClick={handleLogout}
          className="flex items-center gap-2 border border-red-500/20 hover:border-red-500/40 hover:bg-red-950/20 text-red-400 hover:text-red-300 px-4 py-2 rounded text-[10.5px] uppercase tracking-widest cursor-pointer transition font-bold self-start md:self-auto bg-transparent"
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

      {authSuccess && (
        <div className="mb-8 bg-green-950/20 border border-green-500/20 p-4 rounded flex items-start gap-2.5 text-xs text-green-300">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{authSuccess}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 2xl:gap-10">
        
        {/* Left Side: Order history list - 8 Cols */}
        <div className="xl:col-span-8 space-y-7">
          <div className="border-b border-white/5 pb-2">
            <h3 className="text-[12px] font-bold uppercase tracking-widest text-white">ORDER HISTORY</h3>
          </div>

          {ordersLoading ? (
            <div className="space-y-4 py-2">
              {[0, 1, 2].map((item) => (
                <div key={item} className="rounded border border-white/5 bg-[#090909]/50 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <SkeletonBlock className="h-4 w-36" />
                    <SkeletonBlock className="h-5 w-20" />
                  </div>
                  <div className="grid grid-cols-[4rem_1fr] gap-4">
                    <SkeletonBlock className="aspect-square w-full" />
                    <div className="space-y-2">
                      <SkeletonBlock className="h-4 w-3/4" />
                      <SkeletonBlock className="h-3 w-1/2" />
                      <SkeletonBlock className="h-3 w-2/3" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="border border-dashed border-white/10 rounded p-8 text-center space-y-3">
              <Package className="h-6 w-6 text-white/45 mx-auto" />
              <p className="text-[11px] uppercase text-white/65 tracking-wider">No orders are linked to this account yet.</p>
              <button
                onClick={() => navigateTo('/shop')}
                className="px-5 py-2 bg-white text-black text-[10px] font-bold uppercase tracking-widest rounded hover:bg-neutral-200 cursor-pointer border-0"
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
                const orderKey = order.id || order.orderNumber;
                const orderExpanded = expandedOrderIds.includes(orderKey);
                const trackingDetails = getOrderTrackingDetails(order);
                const hasTracking = trackingDetails.length > 0;

                return (
                  <div key={orderKey} className="border border-white/10 bg-[#090909]/60 rounded p-4 sm:p-5 space-y-4">
                    
                    {/* Order summary header */}
                    <button
                      type="button"
                      onClick={() => toggleOrderExpanded(orderKey)}
                      aria-expanded={orderExpanded}
                      className="w-full grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_1fr_1fr_auto] gap-3 border-b border-white/5 pb-3 text-[12px] uppercase tracking-wider text-white/45 text-left cursor-pointer bg-transparent"
                    >
                      <div className="space-y-1 min-w-0">
                        <span className="block">ORDER NO</span>
                        <span className="text-white font-bold break-words">{order.orderNumber}</span>
                      </div>
                      <div className="space-y-1 sm:text-right min-w-0 col-start-1 sm:col-start-auto">
                        <span className="block">DATE PLACED</span>
                        <span className="text-white font-bold break-words">{dateStr}</span>
                      </div>
                      <div className="space-y-2 sm:text-right min-w-0 col-start-1 sm:col-start-auto">
                        <span className="block">ORDER UPDATE</span>
                        <div className="flex flex-wrap gap-1.5 sm:justify-end">
                          <span className="rounded border border-green-300/20 bg-green-950/20 px-2 py-1 text-[8.5px] uppercase tracking-widest text-green-200">
                            Payment: {formatOrderStatusLabel(order.paymentStatus)}
                          </span>
                          <span className="rounded border border-[#d6cbbc]/20 bg-[#d6cbbc]/10 px-2 py-1 text-[8.5px] uppercase tracking-widest text-[#d6cbbc]">
                            Shipping: {formatOrderStatusLabel(order.fulfillmentStatus)}
                          </span>
                          {hasTracking && (
                            <span className="rounded border border-white/15 bg-white/5 px-2 py-1 text-[8.5px] uppercase tracking-widest text-white/65">
                              Tracking: {trackingDetails[0].trackingNumber}
                            </span>
                          )}
                        </div>
                        <span className="block text-[#d6cbbc] font-bold break-words">${order.total?.toFixed(2)} CAD</span>
                      </div>
                      <span
                        className="row-start-1 col-start-2 sm:row-start-auto sm:col-start-auto flex items-start justify-end text-white/45"
                        aria-label={orderExpanded ? 'Hide order details' : 'Show order details'}
                        title={orderExpanded ? 'Hide order details' : 'Show order details'}
                      >
                        <ChevronDown className={`h-4 w-4 transition-transform ${orderExpanded ? 'rotate-180 text-[#d6cbbc]' : ''}`} />
                      </span>
                    </button>

                    <AnimatePresence initial={false}>
                      {orderExpanded && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.22 }}
                          className="overflow-hidden space-y-4"
                        >
                          {/* Order items */}
                          <div className="space-y-2">
                            {order.items?.map((item: any, itemIdx: number) => {
                              const itemImage = getOrderItemImage(item);
                              const itemPrice = Number(item.price || (order.subtotal / (order.items?.length || 1)) || 0);
                              const productPath = getOrderItemProductPath(item);

                              return (
                              <div key={itemIdx} className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 sm:gap-4 text-sm rounded border border-white/5 bg-black/20 p-2">
                                <button
                                  type="button"
                                  disabled={!productPath}
                                  onClick={() => productPath && navigateTo(productPath)}
                                  className="flex items-center gap-3 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer disabled:cursor-default group"
                                  title={productPath ? `Open ${item.name || 'product'}` : undefined}
                                >
                                  <div className="h-14 w-12 sm:h-16 sm:w-14 shrink-0 overflow-hidden rounded border border-white/10 bg-transparent flex items-center justify-center">
                                    {itemImage ? (
                                      <img
                                        src={itemImage}
                                        alt={item.name || 'Ordered product'}
                                        className="h-full w-full object-contain p-1.5"
                                        referrerPolicy="no-referrer"
                                        loading="lazy"
                                      />
                                    ) : (
                                      <ShoppingBag className="h-5 w-5 text-white/45" />
                                    )}
                                  </div>
                                  <div className="space-y-0.5 min-w-0">
                                    <span className={`text-white uppercase font-medium block break-words text-[12px] ${productPath ? 'group-hover:underline decoration-white/35 underline-offset-4' : ''}`}>{item.name}</span>
                                    <span className="block text-[12px] text-white/45 uppercase break-words">
                                      SIZE: {item.size || 'OS'} | COLOR: {item.color || 'Default'} | QTY: {item.quantity || 1}
                                    </span>
                                    <div className="flex flex-wrap gap-1 pt-1">
                                      {(item.preorder || item.fulfillmentType === 'preorder') && (
                                        <span className="rounded border border-amber-300/25 bg-amber-950/20 px-1.5 py-0.5 text-[8px] uppercase tracking-widest text-amber-200">Preorder</span>
                                      )}
                                      {(item.trackingNumber || order.trackingNumber) && (
                                        <span className="rounded border border-green-300/20 bg-green-950/20 px-1.5 py-0.5 text-[8px] uppercase tracking-widest text-green-200">
                                          {item.trackingNumber ? `${item.carrier || order.carrier || 'Carrier'} ${item.trackingNumber}` : 'Tracking added'}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </button>
                                <span className="text-white/65 text-sm font-mono shrink-0 sm:text-right">
                                  ${itemPrice.toFixed(2)}
                                </span>
                              </div>
                              );
                            })}
                          </div>

                          {/* Order statuses */}
                          <div className="flex flex-col sm:flex-row sm:justify-between gap-2 pt-4 border-t border-white/5 text-xs uppercase tracking-widest text-white/60">
                            <div>
                              PAYMENT: <span className="text-green-400 font-bold">{formatOrderStatusLabel(order.paymentStatus)}</span>
                            </div>
                            <div>
                              SHIPPING: <span className={`${order.fulfillmentStatus === 'shipped' || order.fulfillmentStatus === 'delivered' ? 'text-green-400' : 'text-[#d6cbbc]'} font-bold`}>{formatOrderStatusLabel(order.fulfillmentStatus)}</span>
                            </div>
                          </div>

                          {hasTracking && (
                            <div className="border-t border-white/5 pt-4">
                              <span className="block text-[11px] uppercase tracking-widest text-white font-bold mb-3">Tracking Details</span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {trackingDetails.map((tracking: any) => (
                                  <div key={tracking.key} className="rounded border border-green-300/15 bg-green-950/10 px-3 py-2.5">
                                    <span className="block text-[9px] uppercase tracking-widest text-white/60 truncate">{tracking.label}</span>
                                    <span className="mt-1 block text-[11px] uppercase tracking-widest text-green-200 break-words">
                                      {tracking.carrier}: {tracking.trackingNumber}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="border-t border-white/5 pt-4">
                            <span className="block text-[11px] uppercase tracking-widest text-white font-bold mb-3">Order Timeline</span>
                            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                              {['placed', 'paid', 'processing', 'shipped', 'delivered'].map((status) => {
                                const timelineHit = (order.statusTimeline || []).find((entry: any) => entry.status === status);
                                const active =
                                  Boolean(timelineHit) ||
                                  (status === 'placed' && order.createdAt) ||
                                  (status === 'paid' && order.paymentStatus === 'paid') ||
                                  (status === 'processing' && ['processing', 'shipped', 'delivered'].includes(order.fulfillmentStatus)) ||
                                  (status === 'shipped' && ['shipped', 'delivered'].includes(order.fulfillmentStatus)) ||
                                  (status === 'delivered' && order.fulfillmentStatus === 'delivered');
                                return (
                                  <div key={status} className={`rounded border px-3 py-2 text-[9px] uppercase tracking-widest ${active ? 'border-[#d6cbbc]/35 bg-[#d6cbbc]/10 text-[#d6cbbc]' : 'border-white/10 bg-black/30 text-white/50'}`}>
                                    {status}
                                  </div>
                                );
                              })}
                              {order.paymentStatus === 'refunded' && (
                                <div className="rounded border border-amber-400/30 bg-amber-950/20 px-3 py-2 text-[9px] uppercase tracking-widest text-amber-200">
                                  refunded
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="border-t border-white/5 pt-4 space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                              <div>
                                <span className="block text-[11px] uppercase tracking-widest text-white font-bold">Return / Exchange Request</span>
                                <span className="block text-[10px] uppercase tracking-wider text-white/60 mt-1">Send a request for this order. Final sale items may be denied after review.</span>
                              </div>
                              <button
                                type="button"
                                disabled={returnSubmittingOrder === order.id}
                                onClick={() => openReturnRequestModal(order)}
                                className="w-full sm:w-auto px-5 py-2.5 bg-white hover:bg-neutral-200 text-black rounded font-mono text-[10px] uppercase tracking-widest font-bold cursor-pointer transition border-0 disabled:opacity-50"
                              >
                                {returnSubmittingOrder === order.id ? 'Sending request...' : 'Start Request'}
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                  </div>
                );
              })}
            </div>
          )}

          <div className="border-t border-white/5 pt-7 space-y-4">
            <div className="border-b border-white/5 pb-2">
              <h3 className="text-[12px] font-bold uppercase tracking-widest text-white">YOUR REVIEWS</h3>
            </div>
            {reviews.length === 0 ? (
              <div className="border border-dashed border-white/10 rounded p-6 text-center text-[11px] uppercase text-white/60 tracking-wider">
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
                              className={`border rounded py-2 text-[11px] uppercase tracking-widest cursor-pointer ${editReviewRating === star ? 'bg-white text-black border-white' : 'bg-black/40 text-white/50 border-white/10'}`}
                            >
                              {star}
                            </button>
                          ))}
                        </div>
                        <textarea
                          value={editReviewComment}
                          onChange={(e) => setEditReviewComment(e.target.value)}
                          rows={4}
                          className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                        />
                        <div className="flex gap-2">
                          <button type="submit" className="flex-1 bg-white text-black rounded py-2.5 text-[10px] uppercase tracking-widest font-bold cursor-pointer">Save Review</button>
                          <button type="button" onClick={() => setEditingReviewId(null)} className="px-4 bg-white/5 text-white rounded py-2.5 text-[10px] uppercase tracking-widest font-bold cursor-pointer border border-white/10">Cancel</button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                          <div className="flex items-start gap-4 min-w-0">
                            <button
                              type="button"
                              onClick={() => review.productSlug && navigateTo(`/product/${review.productSlug}`)}
                              className="h-20 w-16 shrink-0 overflow-hidden rounded border border-white/10 bg-black/50 cursor-pointer"
                              aria-label={`Open ${review.productName || 'reviewed product'}`}
                            >
                              {review.productImage ? (
                                <img
                                  src={review.productImage}
                                  alt={review.productName || 'Reviewed product'}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-[9px] uppercase tracking-widest text-white/55">
                                  NOX
                                </div>
                              )}
                            </button>
                            <div className="min-w-0 pt-0.5">
                              <button
                                type="button"
                                onClick={() => review.productSlug && navigateTo(`/product/${review.productSlug}`)}
                                className="text-left text-white hover:text-[#d6cbbc] font-bold uppercase tracking-wider text-xs cursor-pointer bg-transparent border-0 p-0"
                              >
                                {review.productName || 'NOX. Afterhours Piece'}
                              </button>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-widest text-white/65">
                                <span>{Number(review.rating || 0)} / 5 stars</span>
                                {review.verifiedBuyer && <span className="rounded border border-green-300/20 bg-green-950/20 px-2 py-0.5 text-[8.5px] text-green-200">Verified buyer</span>}
                                {review.edited && <span>/ Edited</span>}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <button onClick={() => handleEditReview(review)} className="text-[10px] uppercase tracking-widest text-[#d6cbbc] hover:text-white cursor-pointer">Edit</button>
                            <button
                              type="button"
                              disabled={deletingReviewId === review.id}
                              onClick={() => handleDeleteReview(review)}
                              className="text-[10px] uppercase tracking-widest text-red-300 hover:text-red-200 cursor-pointer disabled:opacity-50"
                            >
                              {deletingReviewId === review.id ? 'Deleting...' : 'Delete'}
                            </button>
                          </div>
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

        <AnimatePresence>
          {returnRequestOrder && (
            <motion.div
              className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black/75 px-3 py-3 sm:p-6"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) closeReturnRequestModal();
              }}
              onWheel={(event) => event.preventDefault()}
              onTouchMove={(event) => event.preventDefault()}
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="Return or exchange request"
                className="flex h-[min(92svh,720px)] w-full max-w-2xl flex-col overflow-hidden rounded border border-white/10 bg-[#090909] shadow-2xl"
                initial={{ y: 18, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 18, opacity: 0 }}
                transition={{ duration: 0.18 }}
                onMouseDown={(event) => event.stopPropagation()}
                onWheel={(event) => event.stopPropagation()}
                onTouchMove={(event) => event.stopPropagation()}
              >
                <div className="shrink-0 flex items-start justify-between gap-4 border-b border-white/5 p-4 sm:p-5">
                  <div>
                    <span className="block text-[11px] uppercase tracking-widest text-white font-bold">Return / Exchange Request</span>
                    <span className="mt-1 block text-[10px] uppercase tracking-wider text-white/60">
                      Select the item from {returnRequestOrder.orderNumber} that you would like reviewed.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={closeReturnRequestModal}
                    className="h-9 w-9 shrink-0 rounded border border-white/10 bg-white/5 text-white/60 hover:text-white hover:border-white/25 flex items-center justify-center cursor-pointer"
                    aria-label="Close return request"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 sm:p-5">
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-3">
                    <label className="space-y-1">
                      <span className="block text-[9px] uppercase tracking-widest text-white/60">Request Type</span>
                      <select
                        value={returnTypeByOrder[returnRequestOrder.id] || 'return'}
                        onChange={(e) => setReturnTypeByOrder((current) => ({ ...current, [returnRequestOrder.id]: e.target.value as 'return' | 'exchange' }))}
                        className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[10px] uppercase tracking-widest text-white focus:outline-none focus:border-white/30"
                      >
                        <option value="return">Return</option>
                        <option value="exchange">Exchange</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[9px] uppercase tracking-widest text-white/60">Reason</span>
                      <textarea
                        value={returnReasonByOrder[returnRequestOrder.id] || ''}
                        onChange={(e) => setReturnReasonByOrder((current) => ({ ...current, [returnRequestOrder.id]: e.target.value }))}
                        rows={3}
                        placeholder="Tell us what happened"
                        className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white resize-none"
                      />
                    </label>
                  </div>

                  {authError && (
                    <div className="rounded border border-red-500/20 bg-red-950/20 px-3 py-2 text-[10px] uppercase tracking-wider text-red-300">
                      {authError}
                    </div>
                  )}

                  <div className="flex min-h-0 flex-1 flex-col gap-2">
                    <span className="block text-[9px] uppercase tracking-widest text-white/60">Select Item</span>
                    <div
                      className="min-h-0 flex-1 overflow-y-auto pr-1 space-y-2 overscroll-contain"
                      onWheel={(event) => event.stopPropagation()}
                      onTouchMove={(event) => event.stopPropagation()}
                    >
                      {(returnRequestOrder.items || []).map((item: any, itemIdx: number) => {
                        const itemImage = getOrderItemImage(item);
                        const selected = returnSelectedItemIndex === String(itemIdx);
                        return (
                          <button
                            key={`${item.productId || item.name || 'item'}-${itemIdx}`}
                            type="button"
                            onClick={() => setReturnSelectedItemIndex(String(itemIdx))}
                            className={`w-full rounded border p-3 text-left transition cursor-pointer ${selected ? 'border-[#d6cbbc]/50 bg-[#d6cbbc]/10' : 'border-white/10 bg-black/35 hover:border-white/25'}`}
                          >
                            <div className="flex items-center gap-3">
                              <div className="h-16 w-14 shrink-0 overflow-hidden rounded border border-white/10 bg-black/50 flex items-center justify-center">
                                {itemImage ? (
                                  <img src={itemImage} alt={item.name || 'Ordered product'} className="h-full w-full object-contain p-1.5" loading="lazy" referrerPolicy="no-referrer" />
                                ) : (
                                  <ShoppingBag className="h-5 w-5 text-white/45" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <span className="block text-[12px] uppercase tracking-wider text-white font-bold break-words">{item.name || 'NOX. Afterhours Piece'}</span>
                                <span className="mt-1 block text-[10px] uppercase tracking-widest text-white/65 break-words">
                                  Size: {item.size || 'OS'} | Color: {item.color || 'Default'} | Qty: {item.quantity || 1}
                                </span>
                              </div>
                              <span className={`h-4 w-4 rounded-full border ${selected ? 'border-[#d6cbbc] bg-[#d6cbbc]' : 'border-white/20'}`} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-white/5 pt-4">
                    <p className="text-[10px] uppercase tracking-wider text-white/60 leading-relaxed">
                      Final sale items may be denied after review.
                    </p>
                    <button
                      type="button"
                      disabled={
                        returnSubmittingOrder === returnRequestOrder.id ||
                        returnSelectedItemIndex === '' ||
                        !(returnReasonByOrder[returnRequestOrder.id] || '').trim()
                      }
                      onClick={() => handleReturnRequest(returnRequestOrder)}
                      className="w-full sm:w-auto px-5 py-2.5 bg-white hover:bg-neutral-200 text-black rounded font-mono text-[10px] uppercase tracking-widest font-bold cursor-pointer transition border-0 disabled:opacity-50"
                    >
                      {returnSubmittingOrder === returnRequestOrder.id ? 'Sending request...' : 'Send Request'}
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Right Side: Account settings - 4 Cols */}
        <div className="xl:col-span-4 space-y-6">
          <div className="border border-white/10 bg-[#090909]/70 rounded p-5 flex items-center justify-between gap-4">
            <div>
              <span className="text-[10px] uppercase tracking-[0.28em] text-[#d6cbbc] font-bold">Profile Settings</span>
              <p className="text-[11px] uppercase tracking-wider text-white/65 mt-1">Manage your address, email preferences, password, and account controls.</p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('/account/settings')}
              className="h-11 w-11 rounded-full border border-white/10 hover:border-white/30 hover:bg-white/5 flex items-center justify-center text-white/60 hover:text-white cursor-pointer transition shrink-0"
              aria-label="Open account settings"
              title="Account settings"
            >
              <Settings className="h-4.5 w-4.5" />
            </button>
          </div>

        </div>

      </div>
    </div>
  );
}
