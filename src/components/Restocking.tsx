import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Instagram, Mail, ArrowRight, Sparkles } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';

export default function Restocking() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error'; message: string }>({ type: 'idle', message: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setStatus({ type: 'loading', message: '' });

    const subscriberEmail = email.toLowerCase().trim();
    const docPath = `subscribers/${subscriberEmail}`;

    try {
      let docSnap;
      try {
        const docRef = doc(db, 'subscribers', subscriberEmail);
        docSnap = await getDoc(docRef);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, docPath);
        return;
      }

      if (docSnap.exists()) {
        setStatus({ type: 'error', message: 'Email already on the notify list' });
      } else {
        try {
          const docRef = doc(db, 'subscribers', subscriberEmail);
          await setDoc(docRef, {
            email: subscriberEmail,
            restockAlert: true,
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, docPath);
          return;
        }
        setStatus({ type: 'success', message: "NOTIFIED. WE'LL SIGNAL WHEN THE RACKS DROP." });
        setEmail('');
      }
    } catch (error) {
      console.error("Firebase Error:", error);
      setStatus({ type: 'error', message: 'Something went wrong. Please try again.' });
    } finally {
      setTimeout(() => setStatus(prev => prev.type === 'loading' ? prev : { ...prev, type: 'idle' }), 5000);
    }
  };

  return (
    <main className="relative overflow-x-hidden selection:bg-white selection:text-black min-h-screen bg-[#050505] text-white flex flex-col justify-between">
      <div className="grain" />
      
      {/* Background visual graphics */}
      <div className="absolute inset-0 z-0 bg-black overflow-hidden">
        <img 
          src="/backgrounddesktop.png" 
          alt="" 
          className="w-full h-full object-cover opacity-30 scale-105 filter grayscale contrast-125"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/80 to-black" />
        <div className="absolute top-[20%] left-[10%] w-[300px] h-[300px] bg-white/5 rounded-full blur-[100px]" />
      </div>

      {/* Header */}
      <nav className="relative z-10 px-8 py-10 flex justify-center items-center">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-col items-center"
        >
          <img 
            src="/nox-logo.png" 
            alt="NOX." 
            className="h-8 sm:h-10 w-auto invert brightness-200 object-contain" 
            id="restock-logo"
          />
        </motion.div>
      </nav>

      {/* Middle main message */}
      <div className="relative z-10 flex flex-col items-center justify-center p-6 text-center max-w-2xl mx-auto my-auto gap-8">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8 }}
          className="bg-brand-gray/30 border border-white/5 backdrop-blur-md px-6 py-2.5 rounded-full flex items-center gap-2"
        >
          <Sparkles className="h-3 w-3 text-white/50 animate-bounce" />
          <span className="font-mono text-[9px] uppercase tracking-[0.25em] text-white/70">ARCHIVE EMPTY / RETOOLING RACKS</span>
        </motion.div>

        <div className="space-y-4">
          <motion.h1 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="font-display font-light text-4xl sm:text-6xl uppercase tracking-[0.1em] text-white"
          >
            RESTOCKING LIST
          </motion.h1>
          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="font-mono text-[10px] sm:text-xs leading-relaxed text-white/40 tracking-[0.15em] max-w-md mx-auto"
          >
            We're replenishing our limited catalog. Enter details below to receive priority access tokens, private links, and physical drop schedules.
          </motion.p>
        </div>

        <motion.div 
          initial={{ opacity: 0, y: 25 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="w-full max-w-sm mt-4 px-2"
        >
          <form onSubmit={handleSubmit} className="relative">
            <div className="relative group">
              <input
                id="restock-email-input"
                type="email"
                placeholder="EMAIL ADDRESS FOR SIGNAL ACCESS"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-white/5 backdrop-blur-md border border-white/10 rounded-lg py-3.5 pl-4 pr-12 font-mono text-[10px] tracking-[0.15em] focus:outline-none focus:border-white/30 text-white transition placeholder:text-white/20 uppercase"
                required
              />
              <button 
                id="restock-submit-btn"
                type="submit"
                disabled={status.type === 'loading'}
                className="absolute right-3.5 top-3 hover:translate-x-1 transition-transform disabled:opacity-50 cursor-pointer text-white"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
            
            <AnimatePresence>
              {status.type !== 'idle' && status.type !== 'loading' && (
                <motion.p
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className={`mt-4 font-mono text-[9px] tracking-[0.1em] text-center w-full ${status.type === 'success' ? 'text-white' : 'text-red-400'}`}
                >
                  {status.message}
                </motion.p>
              )}
            </AnimatePresence>
          </form>
        </motion.div>
      </div>

      {/* Footer / Socials */}
      <footer className="relative z-10 py-12 border-t border-white/5 flex flex-col sm:flex-row items-center justify-between px-8 bg-black gap-6">
        <p className="font-mono text-[9px] tracking-[0.3em] text-white/30 uppercase">
          &copy; {new Date().getFullYear()} NOX. AFTERHOURS
        </p>

        <div className="flex gap-8">
          <a href="https://www.instagram.com/noxafterhour/" target="_blank" rel="noreferrer" className="font-mono text-[9px] tracking-[0.2em] text-white/50 hover:text-white uppercase transition">
            INSTAGRAM
          </a>
          <a href="mailto:info@noxafterhours.com" className="font-mono text-[9px] tracking-[0.2em] text-white/50 hover:text-white uppercase transition">
            CONTACT
          </a>
        </div>
      </footer>
    </main>
  );
}
