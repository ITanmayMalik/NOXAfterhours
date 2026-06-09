import React, { useState, useEffect } from 'react';
import { db } from '../lib/firebase';
import { getFirebaseAuth } from '../lib/firebaseAuth';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { Star, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { navigateTo } from '../lib/navigation';
import { getApiUrl, getAppCheckHeaders } from '../lib/api';
import { SkeletonBlock } from './SkeletonLoaders';
const auth = getFirebaseAuth();

interface ProductReviewsProps {
  productId: string;
  productToRender: any;
}

export default function ProductReviews({ productId, productToRender }: ProductReviewsProps) {
  const [user, setUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
  const [canReview, setCanReview] = useState(false);
  const [reviewSort, setReviewSort] = useState<'newest' | 'oldest' | 'highest' | 'lowest'>('newest');

  // Review Form state
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      checkReviewEligibility(currentUser);
    });

    fetchReviews();

    return () => {
      unsubAuth();
    };
  }, [productId]);

  const checkReviewEligibility = async (currentUser: User | null) => {
    setCanReview(false);
    setError(null);
    if (!currentUser) return;

    setEligibilityLoading(true);
    try {
      const idToken = await currentUser.getIdToken();
      const response = await fetch(getApiUrl(`/api/reviews/eligibility?productId=${encodeURIComponent(productId)}`), {
        headers: {
          Authorization: `Bearer ${idToken}`,
          ...(await getAppCheckHeaders())
        }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not check review eligibility.');
      setCanReview(data.eligible === true);
    } catch (err) {
      console.error('Review eligibility error:', err);
      setCanReview(false);
    } finally {
      setEligibilityLoading(false);
    }
  };

  const fetchReviews = async () => {
    setLoading(true);
    try {
      const q = query(
        collection(db, 'reviews'),
        where('productId', '==', productId)
      );
      const snap = await getDocs(q);
      const items: any[] = [];
      snap.forEach((doc) => {
        items.push({ id: doc.id, ...doc.data() });
      });
      // Sort reviews locally by timestamp desc
      items.sort((a, b) => {
        const timeA = a.createdAt?.seconds || 0;
        const timeB = b.createdAt?.seconds || 0;
        return timeB - timeA;
      });
      setReviews(items);
    } catch (e) {
      console.error('Error fetching reviews:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!canReview) {
      setError('Only customers who ordered this specific item can leave a review.');
      return;
    }
    if (!comment.trim()) {
      setError('Please provide review comments.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(false);

    try {
      if (editingReviewId) {
        await updateDoc(doc(db, 'reviews', editingReviewId), {
          rating,
          comment: comment.trim(),
          edited: true,
          editedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        setComment('');
        setRating(5);
        setEditingReviewId(null);
        setSuccess(true);
        await fetchReviews();
        return;
      }

      const idToken = await user.getIdToken();
      const response = await fetch(getApiUrl('/api/reviews'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...(await getAppCheckHeaders())
        },
        body: JSON.stringify({
          productId,
          productName: productToRender.name,
          userName: user.displayName || user.email?.split('@')[0] || 'Nox Member',
          rating,
          comment: comment.trim(),
          productImage: productToRender.images?.[0] || '',
          productSlug: productToRender.slug || productToRender.id || productId
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to record review details.');
      }

      setComment('');
      setRating(5);
      setEditingReviewId(null);
      setSuccess(true);
      await fetchReviews();
    } catch (err: any) {
      console.error('Error writing review:', err);
      setError(err.message || 'Failed to record review details.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEditReview = (review: any) => {
    setEditingReviewId(review.id);
    setRating(Number(review.rating || 5));
    setComment(review.comment || '');
    setSuccess(false);
    setError(null);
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
    setError(null);
    setSuccess(false);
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
        setComment('');
        setRating(5);
      }
      await fetchReviews();
    } catch (err: any) {
      console.error('Error deleting review:', err);
      setError(err.message || 'Failed to delete review.');
    } finally {
      setDeletingReviewId(null);
    }
  };

  // Calculate stats
  const averageRating = reviews.length > 0 
    ? (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1)
    : '0.0';
  const getReviewTime = (review: any) => review.createdAt?.seconds || 0;
  const sortedReviews = [...reviews].sort((a, b) => {
    if (reviewSort === 'highest') {
      return Number(b.rating || 0) - Number(a.rating || 0) || getReviewTime(b) - getReviewTime(a);
    }
    if (reviewSort === 'lowest') {
      return Number(a.rating || 0) - Number(b.rating || 0) || getReviewTime(b) - getReviewTime(a);
    }
    if (reviewSort === 'oldest') {
      return getReviewTime(a) - getReviewTime(b);
    }
    return getReviewTime(b) - getReviewTime(a);
  });

  const renderStars = (num: number, interactive = false, onSelect?: (n: number) => void) => {
    const stars = [];
    for (let i = 1; i <= 5; i++) {
      const fillPercent = interactive ? (i <= num ? 100 : 0) : Math.max(0, Math.min(1, num - i + 1)) * 100;
      stars.push(
        <button
          key={i}
          type="button"
          disabled={!interactive}
          onClick={() => onSelect && onSelect(i)}
          className={`relative h-4 w-4 p-0 bg-transparent border-0 cursor-default ${interactive ? 'cursor-pointer' : ''}`}
          aria-label={`${i} star${i === 1 ? '' : 's'}`}
        >
          <Star className="absolute inset-0 h-4 w-4 text-white/45" />
          <span className="absolute inset-0 overflow-hidden text-[#d6cbbc]" style={{ width: `${fillPercent}%` }} aria-hidden="true">
            <Star className="h-4 w-4 min-w-4 fill-[#d6cbbc]" />
          </span>
        </button>
      );
    }
    return <div className="flex items-center gap-1">{stars}</div>;
  };

  return (
    <div className="border-t border-white/5 pt-12 mt-16 space-y-10 font-mono text-left max-w-5xl mx-auto">
      
      {/* Header section */}
      <div className="border-b border-white/5 pb-4">
        <span className="text-[10px] tracking-[0.25em] text-white/55 uppercase block">What customers are saying</span>
        <h2 className="font-display font-light text-xl uppercase tracking-widest text-white mt-1">PRODUCT REVIEWS</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        
        {/* Left column: Summary statistics & Submit review */}
        <div className="lg:col-span-5 space-y-8">
          
          {/* Summary Box */}
          <div className="bg-[#090909]/60 border border-white/10 rounded p-6 space-y-4">
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-display font-bold text-white">{averageRating}</span>
              <span className="text-white/65 text-[10.5px] uppercase tracking-wider">OUT OF 5 STARS</span>
            </div>
            
            <div className="flex items-center gap-3">
              {renderStars(parseFloat(averageRating))}
              <span className="text-[10px] text-[#d6cbbc] uppercase tracking-widest">{reviews.length} customer reviews</span>
            </div>
          </div>

          {/* Form / Log in prompt */}
          <div className="border-t border-white/5 pt-6 space-y-4">
            {user ? eligibilityLoading ? (
              <div className="border border-white/5 bg-[#090909]/40 rounded p-6 text-center space-y-4">
                <Loader2 className="h-4 w-4 animate-spin text-[#d6cbbc] mx-auto" />
                <span className="block text-[10.5px] uppercase tracking-widest text-[#d6cbbc] font-bold">Checking order history</span>
              </div>
            ) : canReview ? (
              <form onSubmit={handleSubmitReview} className="space-y-4">
                <span className="block text-[10.5px] uppercase tracking-widest text-[#d6cbbc] font-bold">{editingReviewId ? 'EDIT YOUR REVIEW' : 'WRITE A REVIEW'}</span>
                
                {success && (
                  <div className="bg-green-950/20 border border-green-500/20 p-4 rounded flex items-start gap-2.5 text-xs text-green-400">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>Review submitted. Thank you for sharing!</span>
                  </div>
                )}

                {error && (
                  <div className="bg-red-950/20 border border-red-500/20 p-4 rounded flex items-start gap-2.5 text-xs text-red-400">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65">Select Rating</label>
                  {renderStars(rating, true, (n) => setRating(n))}
                </div>

                <div className="space-y-2">
                  <label className="block text-[9.5px] uppercase tracking-wider text-white/65">Your Comments</label>
                  <textarea
                    required
                    rows={4}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Write your review"
                    className="w-full bg-black/60 border border-white/10 rounded p-3 text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white font-mono uppercase"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-[10px] uppercase tracking-[0.2em] font-bold cursor-pointer transition border-0"
                >
                  {submitting ? 'SENDING REVIEW...' : editingReviewId ? 'SAVE REVIEW' : 'SUBMIT REVIEW'}
                </button>
                {editingReviewId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingReviewId(null);
                      setComment('');
                      setRating(5);
                    }}
                    className="w-full bg-white/5 hover:bg-white/10 text-white py-2.5 rounded font-mono text-[10px] uppercase tracking-[0.2em] font-bold cursor-pointer transition border border-white/10"
                  >
                    Cancel Edit
                  </button>
                )}
              </form>
            ) : (
              <div className="border border-white/5 bg-[#090909]/40 rounded p-6 text-center space-y-4">
                <span className="block text-[10.5px] uppercase tracking-widest text-[#d6cbbc] font-bold">Verified buyers only</span>
                <p className="text-[11px] text-white/65 uppercase leading-relaxed max-w-xs mx-auto">
                  Reviews are open only to customers who ordered this exact piece.
                </p>
              </div>
            ) : (
              <div className="border border-white/5 bg-[#090909]/40 rounded p-6 text-center space-y-4">
                <span className="block text-[10.5px] uppercase tracking-widest text-[#d6cbbc] font-bold">WANT TO LEAVE FEEDBACK?</span>
                <p className="text-[11px] text-white/65 uppercase leading-relaxed max-w-xs mx-auto">
                  Sign in to leave a verified review for this piece.
                </p>
                <button
                  onClick={() => navigateTo('/account')}
                  className="w-full bg-white hover:bg-neutral-200 text-black py-2.5 rounded font-mono text-[10px] uppercase tracking-[0.2em] font-bold cursor-pointer transition border-0"
                >
                  LOG IN / REGISTER
                </button>
              </div>
            )}
          </div>

        </div>

        {/* Right column: Reviews list - 7 Cols */}
        <div className="lg:col-span-7 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <span className="block text-[10.5px] uppercase tracking-widest text-[#d6cbbc] font-bold">Verified Reviews</span>
            {reviews.length > 1 && (
              <label className="flex items-center gap-2 text-[9px] uppercase tracking-widest text-white/60">
                Sort
                <select
                  value={reviewSort}
                  onChange={(e) => setReviewSort(e.target.value as typeof reviewSort)}
                  className="bg-black/60 border border-white/10 rounded px-3 py-2 text-[10px] uppercase tracking-widest text-white focus:outline-none focus:border-white/30"
                >
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="highest">Highest</option>
                  <option value="lowest">Lowest</option>
                </select>
              </label>
            )}
          </div>

          {loading ? (
            <div className="space-y-4">
              {[0, 1, 2].map((item) => (
                <div key={item} className="border border-white/5 bg-[#090909]/40 rounded p-5 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2">
                      <SkeletonBlock className="h-4 w-32" />
                      <SkeletonBlock className="h-3 w-44" />
                    </div>
                    <SkeletonBlock className="h-4 w-20" />
                  </div>
                  <SkeletonBlock className="h-3 w-full" />
                  <SkeletonBlock className="h-3 w-5/6" />
                  <SkeletonBlock className="h-3 w-2/3" />
                </div>
              ))}
            </div>
          ) : reviews.length === 0 ? (
            <div className="border border-white/5 rounded-lg bg-[#090909]/40 p-8 text-center text-white/55 text-[11px] uppercase tracking-wider">
              No reviews yet for this piece.
            </div>
          ) : (
            <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
              {sortedReviews.map((rev) => {
                const dateStr = rev.createdAt?.seconds 
                  ? new Date(rev.createdAt.seconds * 1000).toLocaleDateString('en-US', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    })
                  : 'Just now';

                return (
                  <div key={rev.id} className="border border-white/5 bg-[#090909]/40 rounded p-5 space-y-3">
                    <div className="flex justify-between items-start">
                      <div className="space-y-1">
                        <span className="text-white font-bold text-xs uppercase">{rev.userName}</span>
                        <div className="flex items-center gap-2">
                          {renderStars(rev.rating)}
                          <span className="text-[9px] text-white/55 uppercase tracking-widest">{dateStr}{rev.edited ? ' / Edited' : ''}</span>
                          {rev.verifiedBuyer && (
                            <span className="rounded border border-green-300/25 bg-green-950/20 px-2 py-0.5 text-[8.5px] text-green-200 uppercase tracking-widest font-bold">
                              Verified buyer
                            </span>
                          )}
                        </div>
                      </div>
                      {isOwnReview(rev) && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => startEditReview(rev)}
                            className="text-[9px] uppercase tracking-widest text-[#d6cbbc] hover:text-white cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={deletingReviewId === rev.id}
                            onClick={() => handleDeleteReview(rev)}
                            className="text-[9px] uppercase tracking-widest text-red-300 hover:text-red-200 cursor-pointer disabled:opacity-50"
                          >
                            {deletingReviewId === rev.id ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] text-white/60 leading-relaxed uppercase tracking-wider whitespace-pre-wrap">
                      {rev.comment}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

        </div>

      </div>
    </div>
  );
}
