import React, { useState, useEffect } from 'react';
import { db } from '../lib/firebase';
import { getFirebaseAuth } from '../lib/firebaseAuth';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  doc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { Star, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { navigateTo } from '../lib/navigation';
const auth = getFirebaseAuth();

interface ProductReviewsProps {
  productId: string;
  productToRender: any;
}

export default function ProductReviews({ productId, productToRender }: ProductReviewsProps) {
  const [user, setUser] = useState<User | null>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Review Form state
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });

    fetchReviews();

    return () => {
      unsubAuth();
    };
  }, [productId]);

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
    if (!comment.trim()) {
      setError('Please provide review comments.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(false);

    try {
      let verifiedBuyer = false;
      if (user.email) {
        const orderSnap = await getDocs(query(collection(db, 'orders'), where('customerEmail', '==', user.email.toLowerCase().trim())));
        verifiedBuyer = orderSnap.docs.some(orderDoc => {
          const order = orderDoc.data();
          return (order.items || []).some((item: any) => item.productId === productId);
        });
      }

      if (editingReviewId) {
        await updateDoc(doc(db, 'reviews', editingReviewId), {
          rating,
          comment: comment.trim(),
          imageUrl: photoUrl.trim(),
          edited: true,
          editedAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      } else {
        await addDoc(collection(db, 'reviews'), {
          productId,
          productName: productToRender.name,
          userId: user.uid,
          customerId: user.uid,
          userName: user.displayName || user.email?.split('@')[0] || 'Nox Member',
          userEmail: user.email,
          rating,
          comment: comment.trim(),
          imageUrl: photoUrl.trim(),
          productImage: productToRender.images?.[0] || '',
          productSlug: productToRender.slug || productToRender.id || productId,
          verifiedBuyer,
          edited: false,
          createdAt: serverTimestamp()
        });
      }

      setComment('');
      setPhotoUrl('');
      setRating(5);
      setEditingReviewId(null);
      setSuccess(true);
      await fetchReviews();
    } catch (err: any) {
      console.error('Error writing review:', err);
      setError('Failed to record review details.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEditReview = (review: any) => {
    setEditingReviewId(review.id);
    setRating(Number(review.rating || 5));
    setComment(review.comment || '');
    setPhotoUrl(review.imageUrl || '');
    setSuccess(false);
    setError(null);
  };

  // Calculate stats
  const averageRating = reviews.length > 0 
    ? (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1)
    : '0.0';

  const renderStars = (num: number, interactive = false, onSelect?: (n: number) => void) => {
    const stars = [];
    for (let i = 1; i <= 5; i++) {
      const fill = i <= num;
      stars.push(
        <button
          key={i}
          type={interactive ? 'button' : 'submit'}
          disabled={!interactive}
          onClick={() => onSelect && onSelect(i)}
          className={`p-0 bg-transparent border-0 cursor-default ${interactive ? 'cursor-pointer' : ''}`}
        >
          <Star 
            className={`h-4 w-4 ${fill ? 'text-[#d6cbbc] fill-[#d6cbbc]' : 'text-white/20'}`} 
          />
        </button>
      );
    }
    return <div className="flex items-center gap-1">{stars}</div>;
  };

  return (
    <div className="border-t border-white/5 pt-12 mt-16 space-y-10 font-mono text-left max-w-5xl mx-auto">
      
      {/* Header section */}
      <div className="border-b border-white/5 pb-4">
        <span className="text-[9px] tracking-[0.25em] text-white/30 uppercase block">What customers are saying</span>
        <h2 className="font-display font-light text-xl uppercase tracking-widest text-white mt-1">PRODUCT REVIEWS</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        
        {/* Left column: Summary statistics & Submit review */}
        <div className="lg:col-span-5 space-y-8">
          
          {/* Summary Box */}
          <div className="bg-[#090909]/60 border border-white/10 rounded p-6 space-y-4">
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-display font-bold text-white">{averageRating}</span>
              <span className="text-white/40 text-[9.5px] uppercase tracking-wider">OUT OF 5 STARS</span>
            </div>
            
            <div className="flex items-center gap-3">
              {renderStars(Math.round(parseFloat(averageRating)))}
              <span className="text-[9px] text-[#d6cbbc] uppercase tracking-widest">{reviews.length} customer reviews</span>
            </div>
          </div>

          {/* Form / Log in prompt */}
          <div className="border-t border-white/5 pt-6 space-y-4">
            {user ? (
              <form onSubmit={handleSubmitReview} className="space-y-4">
                <span className="block text-[9.5px] uppercase tracking-widest text-[#d6cbbc] font-bold">{editingReviewId ? 'EDIT YOUR REVIEW' : 'WRITE A REVIEW'}</span>
                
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
                  <label className="block text-[8.5px] uppercase tracking-wider text-white/40">Select Rating</label>
                  {renderStars(rating, true, (n) => setRating(n))}
                </div>

                <div className="space-y-2">
                  <label className="block text-[8.5px] uppercase tracking-wider text-white/40">Your Comments</label>
                  <textarea
                    required
                    rows={4}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Write your review"
                    className="w-full bg-black/60 border border-white/10 rounded p-3 text-[10px] tracking-wider focus:outline-none focus:border-white/30 text-white font-mono uppercase"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-[8.5px] uppercase tracking-wider text-white/40">Review Photo URL</label>
                  <input
                    type="url"
                    value={photoUrl}
                    onChange={(e) => setPhotoUrl(e.target.value)}
                    placeholder="Optional photo URL"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[10px] tracking-wider focus:outline-none focus:border-white/30 text-white font-mono"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-[9px] uppercase tracking-[0.2em] font-bold cursor-pointer transition border-0"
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
                    className="w-full bg-white/5 hover:bg-white/10 text-white py-2.5 rounded font-mono text-[9px] uppercase tracking-[0.2em] font-bold cursor-pointer transition border border-white/10"
                  >
                    Cancel Edit
                  </button>
                )}
              </form>
            ) : (
              <div className="border border-white/5 bg-[#090909]/40 rounded p-6 text-center space-y-4">
                <span className="block text-[9.5px] uppercase tracking-widest text-[#d6cbbc] font-bold">WANT TO LEAVE FEEDBACK?</span>
                <p className="text-[10px] text-white/40 uppercase leading-relaxed max-w-xs mx-auto">
                  Sign in to leave a verified review for this piece.
                </p>
                <button
                  onClick={() => navigateTo('/account')}
                  className="w-full bg-white hover:bg-neutral-200 text-black py-2.5 rounded font-mono text-[9px] uppercase tracking-[0.2em] font-bold cursor-pointer transition border-0"
                >
                  LOG IN / REGISTER
                </button>
              </div>
            )}
          </div>

        </div>

        {/* Right column: Reviews list - 7 Cols */}
        <div className="lg:col-span-7 space-y-6">
          <span className="block text-[9.5px] uppercase tracking-widest text-[#d6cbbc] font-bold mb-2">Verified Reviews</span>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-white/30 text-[9.5px] uppercase">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading customer reviews...
            </div>
          ) : reviews.length === 0 ? (
            <div className="border border-white/5 rounded-lg bg-[#090909]/40 p-8 text-center text-white/30 text-[10px] uppercase tracking-wider">
              No reviews yet for this piece.
            </div>
          ) : (
            <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
              {reviews.map((rev) => {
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
                          <span className="text-[8px] text-white/30 uppercase tracking-widest">{dateStr}{rev.edited ? ' / Edited' : ''}</span>
                          {rev.verifiedBuyer && <span className="text-[8px] text-green-300 uppercase tracking-widest">Verified buyer</span>}
                        </div>
                      </div>
                      {user?.uid === rev.userId && (
                        <button
                          type="button"
                          onClick={() => startEditReview(rev)}
                          className="text-[8px] uppercase tracking-widest text-[#d6cbbc] hover:text-white cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                    </div>
                    <p className="text-[10px] text-white/60 leading-relaxed uppercase tracking-wider whitespace-pre-wrap">
                      {rev.comment}
                    </p>
                    {rev.imageUrl && (
                      <img
                        src={rev.imageUrl}
                        alt="Customer review"
                        className="max-h-48 max-w-full rounded border border-white/10 object-contain bg-black/30"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    )}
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
