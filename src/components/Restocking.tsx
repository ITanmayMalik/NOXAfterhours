import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Instagram, Mail, ArrowRight } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import SEO from './SEO';

export default function Restocking() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error'; message: string }>({ type: 'idle', message: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setStatus({ type: 'loading', message: '' });

    const subscriberEmail = email.toLowerCase().trim();
    const docPath = `RestockUsers/${subscriberEmail}`;

    try {
      const docRef = doc(db, 'RestockUsers', subscriberEmail);
      await setDoc(docRef, {
        email: subscriberEmail,
        restockAlert: true,
        createdAt: serverTimestamp(),
      });
      setStatus({ type: 'success', message: "You're on the restock list. We'll email you when pieces come back." });
      setEmail('');
    } catch (error) {
      if (String((error as any)?.code || '').includes('permission-denied')) {
        setStatus({ type: 'success', message: "If this email is already saved, you're still on the restock list." });
        setEmail('');
        return;
      }
      handleFirestoreError(error, OperationType.CREATE, docPath);
    } finally {
      setTimeout(() => setStatus(prev => prev.type === 'loading' ? prev : { ...prev, type: 'idle' }), 5000);
    }
  };

  return (
    <main className="relative overflow-x-hidden selection:bg-white selection:text-black min-h-screen bg-brand-black text-white">
      <SEO
        title="Restock Alerts | NOX AFTERHOURS"
        description="Sign up for NOX AFTERHOURS restock alerts and get notified when limited clothing pieces, streetwear essentials, and accessories return. NOX. Afterhours is the Alberta clothing branch of The NOX Projects, connected to NOX. Studio."
        canonical="https://www.noxafterhours.com/restock"
        robots="noindex, follow"
        image="https://www.noxafterhours.com/og-image.jpg"
        keywords="NOX Afterhours restock, NOX. Afterhours, The NOX Projects, NOX Studio, streetwear restock alerts, Calgary clothing restock, Edmonton clothing brand, Alberta clothing brand, limited clothing Canada"
      />
      
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-blue-900/10 blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-indigo-900/5 blur-[120px]" />
      </div>

      {/* Header */}
      <nav className="absolute top-0 left-0 w-full z-50 px-4 py-[clamp(1.75rem,5svh,3rem)] sm:px-8 flex justify-center items-center mix-blend-difference">
        <motion.div 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center"
        >
          <img 
            src="/nox-logo-small.png" 
            alt="NOX." 
            className="h-[clamp(2rem,7svh,4rem)] w-auto nox-logo-on-dark object-contain animate-pulse" 
            width="420"
            height="175"
            fetchPriority="high"
            decoding="async"
            id="restock-logo"
          />
        </motion.div>
      </nav>

      {/* Hero Section */}
      <section className="h-[100svh] w-full flex flex-col items-center justify-center overflow-hidden px-4 py-[clamp(4.75rem,13svh,7rem)] sm:px-6 md:px-8 relative">
        <div className="absolute inset-0 z-0 w-full h-full pointer-events-none select-none bg-black">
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
          <div className="absolute inset-0 bg-gradient-to-b from-black via-transparent to-black" />
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
          className="text-center z-10 flex h-full max-h-full w-full max-w-5xl flex-col items-center justify-center gap-y-[clamp(1.5rem,6svh,4rem)] px-4 animate-fade-in"
        >

          <div className="space-y-[clamp(0.75rem,2.5svh,1rem)]">
            <motion.h1 
              initial={{ letterSpacing: "clamp(0.28em, 5vw, 1.2em)", opacity: 0 }}
              animate={{ letterSpacing: "clamp(0.1em, 1.6vw, 0.3em)", opacity: 1 }}
              transition={{ duration: 2, ease: "easeOut" }}
              className="font-display font-light text-[clamp(1.55rem,7vw,4.5rem)] uppercase text-white/90 drop-shadow-2xl"
            >
              Restocking List
            </motion.h1>
            <motion.p 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="font-mono text-[clamp(0.62rem,2.5vw,0.75rem)] leading-[1.8] text-white/65 tracking-[0.08em] sm:tracking-[0.15em] max-w-md mx-auto uppercase"
            >
              Some pieces move fast. Leave your email and we'll let you know when restocks, small runs, or returning sizes are ready.
            </motion.p>
          </div>

          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5, duration: 1 }}
            className="w-full max-w-md px-4"
          >
            <form onSubmit={handleSubmit} className="relative">
              <div className="relative group">
                <input
                  id="restock-email-input"
                  type="email"
                  placeholder="Email for restock updates"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-white/5 backdrop-blur-md border-b border-white/40 py-[clamp(0.75rem,2.4svh,1rem)] px-4 font-mono text-[10px] sm:text-xs tracking-[0.16em] sm:tracking-[0.2em] focus:outline-none focus:border-white transition-colors uppercase placeholder:text-white/65 pr-12 text-white"
                  required
                />
                <button 
                  id="restock-submit-btn"
                  type="submit"
                  disabled={status.type === 'loading'}
                  className="absolute right-4 bottom-[clamp(0.75rem,2.4svh,1rem)] hover:translate-x-1 transition-transform disabled:opacity-50 cursor-pointer text-white"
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
                    className={`absolute left-0 top-full mt-4 font-mono text-[9px] sm:text-[11px] tracking-[0.1em] text-center w-full ${status.type === 'success' ? 'text-green-500' : 'text-red-400'}`}
                  >
                    {status.message}
                  </motion.p>
                )}
              </AnimatePresence>
            </form>
          </motion.div>
        </motion.div>
      </section>

      {/* Footer / Socials */}
      <footer className="py-20 px-8 border-t border-white/5 flex flex-col items-center gap-12 bg-black">
        <div className="flex gap-12 animate-fade-in">
          {[
            { Icon: Instagram, href: "https://www.instagram.com/noxafterhour/", label: "@noxafterhour" },
            { Icon: Mail, href: "mailto:info@noxafterhours.com", label: "Contact" }
          ].map((social, i) => (
            <motion.a
              key={i}
              href={social.href}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
              viewport={{ once: true }}
              className="group flex flex-col items-center gap-3"
            >
              <div className="w-12 h-12 rounded-full border border-white/10 flex items-center justify-center group-hover:bg-white group-hover:text-black transition-all duration-500">
                <social.Icon className="w-5 h-5" />
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.3em] opacity-40 group-hover:opacity-100 transition-opacity">
                {social.label}
              </span>
            </motion.a>
          ))}
        </div>

        <nav className="flex flex-wrap justify-center gap-x-6 gap-y-3 font-mono text-[10px] uppercase tracking-[0.22em] text-white/60">
          <a href="/restock/privacy-policy" className="hover:text-white transition-colors">Privacy Policy</a>
          <a href="/restock/terms-of-service" className="hover:text-white transition-colors">Terms of Service</a>
          <a href="/restock/shipping-policy" className="hover:text-white transition-colors">Shipping Policy</a>
          <a href="/restock/refund-policy" className="hover:text-white transition-colors">Refund Policy</a>
          <a href="/restock/cookie-notice" className="hover:text-white transition-colors">Cookie Notice</a>
          <a href="/restock/faq" className="hover:text-white transition-colors">FAQ</a>
        </nav>

        <div className="text-center space-y-4 max-w-3xl">
          <p className="font-mono text-[11px] tracking-[0.3em] text-white/50">
            NOX. Afterhours by THE NOX PROJECTS © 2026
          </p>
          <p className="font-mono text-[9px] uppercase tracking-[0.18em] leading-relaxed text-white/45">
            NOX. Afterhours is operated by The NOX Projects. All billing, transactions, and corporate liabilities are processed directly under The NOX Projects.
          </p>
          <a
            href="https://www.noxstdio.com/"
            target="_blank"
            rel="noreferrer"
            className="inline-block font-mono text-[9px] uppercase tracking-[0.18em] text-white/45 hover:text-white/45 transition-colors"
          >
            Check out NOX. Studio
          </a>
          <div className="h-20 w-[1px] bg-gradient-to-b from-white/20 to-transparent mx-auto" />
        </div>
      </footer>
    </main>
  );
}
