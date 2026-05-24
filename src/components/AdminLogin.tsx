import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Shield, AlertTriangle, ArrowRight } from 'lucide-react';
import { db } from '../lib/firebase';
import { getFirebaseAuth } from '../lib/firebaseAuth';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  signOut 
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';

interface AdminLoginProps {
  onSuccess: (email: string) => void;
}

export default function AdminLogin({ onSuccess }: AdminLoginProps) {
  const auth = getFirebaseAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkAdminAuthorized = async (userEmail: string, uid: string): Promise<boolean> => {
    const cleanEmail = userEmail.toLowerCase().trim();
    
    // Default master admin
    if (cleanEmail === 'thenoxprojects@gmail.com') {
      try {
        // Automatically check/bootstrap their admin record in DB
        const adminRef = doc(db, 'adminUsers', uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            email: cleanEmail,
            role: 'admin',
            createdAt: serverTimestamp()
          });
        }
      } catch (e) {
        console.warn('Bootstrapping admin record failed or rules restricted creation:', e);
      }
      return true;
    }

    // Check custom admins from database
    try {
      const adminRef = doc(db, 'adminUsers', uid);
      const adminSnap = await getDoc(adminRef);
      if (adminSnap.exists() && adminSnap.data()?.role === 'admin') {
        return true;
      }
    } catch (e) {
      console.error('Error fetching admin record:', e);
    }

    return false;
  };

  const handleAuthResult = async (user: any) => {
    if (!user.email) {
      throw new Error('Email is missing from authentication provider metadata.');
    }

    const cleanEmail = user.email.toLowerCase().trim();
    const isAuthorized = await checkAdminAuthorized(cleanEmail, user.uid);

    if (isAuthorized) {
      onSuccess(cleanEmail);
    } else {
      // Evict unauthorized account immediately
      await signOut(auth);
      throw new Error('Access denied. This account is not authorized.');
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      await handleAuthResult(result.user);
    } catch (e: any) {
      console.error(e);
      setError(e.message || 'Login failed. Security threshold blocked entry.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please provide both credentials.');
      return;
    }

    setLoading(true);
    setError(null);

    const cleanEmail = email.toLowerCase().trim();

    // Prevent open registration for anything other than primary admin
    if (isSignUp && cleanEmail !== 'thenoxprojects@gmail.com') {
      setError('Registration is restricted. Admins are configured manually by the root administrator.');
      setLoading(false);
      return;
    }

    try {
      if (isSignUp) {
        const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await handleAuthResult(result.user);
      } else {
        const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
        await handleAuthResult(result.user);
      }
    } catch (e: any) {
      console.error(e);
      let errMsg = 'Auth failed. Please verify credentials.';
      if (e.message?.includes('auth/invalid-credential') || e.message?.includes('auth/wrong-password')) {
        errMsg = 'Invalid email or password.';
      } else if (e.message?.includes('Access denied')) {
        errMsg = e.message;
      } else if (e.message?.includes('weak-password')) {
        errMsg = 'Password must exceed 6 symbols.';
      } else if (e.message?.includes('email-already-in-use')) {
        errMsg = 'Email already registered. Please sign in.';
      }
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div id="admin-login-screen" className="min-h-screen bg-brand-black flex items-center justify-center p-4 relative overflow-hidden font-sans select-none text-white">
      {/* Absolute ambient lights */}
      <div className="absolute inset-x-0 top-0 h-1/2 bg-radial from-white/5 to-transparent pointer-events-none" />
      
      <motion.div 
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md relative z-10"
      >
        {/* Crest */}
        <div className="flex flex-col items-center mb-8 text-center">
          <img 
            src="/nox-logo-small.png" 
            alt="NOX." 
            className="h-10 sm:h-12 w-auto nox-logo-on-dark mb-6 object-contain" 
            width="420"
            height="175"
            decoding="async"
            id="login-logo"
          />
          <h2 className="text-xs uppercase tracking-[0.3em] font-display font-light text-white/50">
            AFTERHOURS ADMINISTRATIVE HUB
          </h2>
        </div>

        {/* Card backdrop */}
        <div className="bg-brand-gray/40 border border-white/10 backdrop-blur-md p-6 sm:p-8 rounded-lg shadow-2xl relative">
          <div className="flex items-center gap-3 border-b border-white/5 pb-4 mb-6">
            <Shield className="h-4 w-4 text-white/60" />
            <span className="text-xs font-mono uppercase tracking-widest text-white/80">Authorized Admin Gate</span>
          </div>

          {error && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="mb-5 p-4 bg-red-950/40 border border-red-500/20 rounded text-xs text-red-200 flex items-start gap-2.5"
            >
              <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </motion.div>
          )}

          <form onSubmit={handleEmailAuth} className="space-y-4">
            <div>
              <label className="block text-[10px] uppercase tracking-widest text-white/40 mb-1.5 font-mono">
                Administrator Email
              </label>
              <input
                id="login-email-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Admin email"
                className="w-full bg-brand-black/80 border border-white/10 rounded px-4 py-3 text-xs placeholder:white/20 text-white focus:outline-none focus:border-white/30 font-mono transition"
                required
              />
            </div>

            <div>
              <label className="block text-[10px] uppercase tracking-widest text-white/40 mb-1.5 font-mono">
                Security Passcode
              </label>
              <input
                id="login-password-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full bg-brand-black/80 border border-white/10 rounded px-4 py-3 text-xs placeholder:white/20 text-white focus:outline-none focus:border-white/30 font-mono transition"
                required
              />
            </div>

            <button
              id="submit-auth-btn"
              type="submit"
              disabled={loading}
              className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded text-xs font-mono uppercase tracking-[0.2em] transition-all hover:gap-3 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <div className="h-4 w-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
              ) : (
                <>
                  {isSignUp ? 'Create Admin Account' : 'Authenticate Credentials'}
                  <ArrowRight className="h-3 w-3" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between text-[10px] font-mono tracking-wider">
            <button
              id="toggle-auth-mode-btn"
              onClick={() => {
                setIsSignUp(!isSignUp);
                setError(null);
              }}
              className="text-white/40 hover:text-white uppercase transition"
            >
              {isSignUp ? 'Already registered? Sign In' : 'Need root signup page? Sign Up'}
            </button>
          </div>

          {/* Social division line */}
          <div className="relative my-7 flex items-center justify-center">
            <div className="absolute inset-x-0 h-px bg-white/5" />
            <span className="relative bg-brand-black inline-block px-3 text-[9px] font-mono tracking-widest uppercase text-white/30">
              OR PREFER GOOGLE CORE
            </span>
          </div>

          <button
            id="google-login-btn"
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full bg-brand-black hover:bg-neutral-900 border border-white/10 hover:border-white/30 text-white/95 py-3 rounded text-xs font-mono uppercase tracking-widest transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
              <path
                fill="currentColor"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="currentColor"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="currentColor"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="currentColor"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            Google Identity Gateway
          </button>
        </div>

        <div className="text-center mt-6 text-[10px] tracking-widest font-mono text-white/20 select-none">
          Admin access is restricted to approved NOX. Afterhours accounts
        </div>
      </motion.div>
    </div>
  );
}
