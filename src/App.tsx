import React, { Suspense, lazy, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { db } from './lib/firebase';
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { SiteSettings } from './types';
import type { AdminSession } from './lib/adminAuth';

// Custom core layouts
import Waitlist from './components/Waitlist';
import Restocking from './components/Restocking';
import Storefront from './components/Storefront';
import ModePolicyPage, { type PolicyKey } from './components/ModePolicyPage';
import { CurrencyProvider } from './lib/currency';
import ThemeToggle from './components/ThemeToggle';

const AdminLogin = lazy(() => import('./components/AdminLogin'));
const AdminPanel = lazy(() => import('./components/AdminPanel'));

const defaultSiteSettings: SiteSettings = {
  waitlistMode: false,
  restockingMode: false,
  ecommerceMode: true,
  updatedAt: null,
  updatedBy: ''
};

const checkIsAdminPath = () => {
  const hostname = window.location.hostname;
  const pathname = window.location.pathname;
  const hash = window.location.hash;

  const isMainProdDomain = hostname === 'noxafterhours.com' || hostname === 'www.noxafterhours.com';

  if (isMainProdDomain) {
    // Main site should only redirect, never build/render admin module inside main route
    return false;
  }

  return (
    hostname === 'admin.noxafterhours.com' ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    hash === '#admin'
  );
};

export default function App() {
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(defaultSiteSettings);
  const [loading, setLoading] = useState(false);
  const [settingsReady, setSettingsReady] = useState(false);
  
  // Authentication states
  const [adminUser, setAdminUser] = useState<AdminSession | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(() => checkIsAdminPath());
  const isAdminRoute = checkIsAdminPath();

  useEffect(() => {
    // Keep the public storefront paint fast, then let Firebase override the default mode.
    let unsubSettings: (() => void) | undefined;
    const startSettingsSubscription = () => {
    unsubSettings = onSnapshot(doc(db, 'siteSettings', 'main'), (dSnap) => {
      if (dSnap.exists()) {
        setSiteSettings(dSnap.data() as SiteSettings);
      } else {
        // Safe bootstrapping if database was freshly provisioned and empty
        const defaultSettings: SiteSettings = {
          waitlistMode: true,
          restockingMode: false,
          ecommerceMode: false,
          updatedAt: serverTimestamp(),
          updatedBy: 'System Bootstrap'
        };
        setDoc(doc(db, 'siteSettings', 'main'), defaultSettings).catch(err => {
          console.warn("Bootstrap write bypassed:", err);
        });
        setSiteSettings(defaultSettings);
      }
      setLoading(false);
      setSettingsReady(true);
    }, (err) => {
      console.warn("Settings listener restriction (using local state count fallbacks):", err);
      setSiteSettings(defaultSiteSettings);
      setLoading(false);
      setSettingsReady(true);
    });
    };

    const timer = window.setTimeout(startSettingsSubscription, isAdminRoute ? 0 : 1200);

    return () => {
      window.clearTimeout(timer);
      unsubSettings?.();
    };
  }, []);

  useEffect(() => {
    if (!isAdminRoute) {
      setAdminUser(null);
      setIsAuthChecking(false);
      return;
    }

    let unsubAuth: (() => void) | undefined;
    let active = true;
    setIsAuthChecking(true);
    Promise.all([
      import('firebase/auth'),
      import('./lib/firebaseAuth'),
      import('./lib/adminAuth')
    ]).then(([{ onAuthStateChanged, signOut }, { getFirebaseAuth }, { ensureAuthorizedAdmin }]) => {
      if (!active) return;
      const auth = getFirebaseAuth();
      unsubAuth = onAuthStateChanged(auth, async (user) => {
        if (!active) return;
        if (user) {
          const cleanEmail = await ensureAuthorizedAdmin(user);
          if (!active) return;
          if (cleanEmail) {
            setAdminUser(cleanEmail);
          } else {
            setAdminUser(null);
            await signOut(auth).catch(() => {});
          }
        } else {
          setAdminUser(null);
        }
        setIsAuthChecking(false);
      });
    }).catch(() => {
      if (!active) return;
      setAdminUser(null);
      setIsAuthChecking(false);
    });

    return () => {
      active = false;
      unsubAuth?.();
    };
  }, [isAdminRoute]);

  useEffect(() => {
    if (isAdminRoute) {
      document.title = 'ADMIN | NOX. Afterhours';
      const description = document.querySelector('meta[name="description"]');
      description?.setAttribute('content', 'ADMIN');
    }
  }, [isAdminRoute]);

  useEffect(() => {
    const handleRedirect = () => {
      const hostname = window.location.hostname;
      const pathname = window.location.pathname;
      const hash = window.location.hash;

      // 1. Force redirection from non-www to www for all pages
      if (hostname === 'noxafterhours.com') {
        console.log('Redirecting non-www domain to primary www domain...');
        window.location.href = 'https://www.noxafterhours.com' + pathname + window.location.search + hash;
        return;
      }

      // 2. Redirect admin routes on main domain to dedicated admin subdomain
      if (hostname === 'www.noxafterhours.com') {
        if (pathname === '/admin' || pathname.startsWith('/admin/') || hash === '#admin') {
          console.log('Redirecting to secure admin subdomain...');
          window.location.href = 'https://admin.noxafterhours.com';
        }
      }
    };

    handleRedirect();
    
    window.addEventListener('hashchange', handleRedirect);
    window.addEventListener('popstate', handleRedirect);
    
    return () => {
      window.removeEventListener('hashchange', handleRedirect);
      window.removeEventListener('popstate', handleRedirect);
    };
  }, []);

  // Redirect logic based on active layout modes (Waitlist, Restock, Ecommerce)
  useEffect(() => {
    if (!settingsReady) return;
    if (isAdminRoute) return;

    const pathname = window.location.pathname;
    const legalPaths = ['/privacy-policy', '/terms-of-service', '/shipping-policy', '/cookie-notice'];
    const waitlistLegalPaths = legalPaths.map(path => `/waitlist${path}`);
    const restockLegalPaths = legalPaths.map(path => `/restock${path}`);

    // Do not redirect important search engine files, APIs, dynamic sitemaps, or static resource assets
    const isExcluded = 
      pathname === '/sitemap.xml' ||
      pathname === '/robots.txt' ||
      pathname === '/llms.txt' ||
      pathname === '/llm-full.txt' ||
      pathname === '/markdown.md' ||
      legalPaths.includes(pathname) ||
      waitlistLegalPaths.includes(pathname) ||
      restockLegalPaths.includes(pathname) ||
      pathname.startsWith('/api/') ||
      pathname.startsWith('/uploads/') ||
      /\.(png|jpg|jpeg|gif|svg|webp|ico|css|js|json|xml|txt|md)$/i.test(pathname);

    if (isExcluded) return;

    // 1. Waitlist Mode Active
    if (siteSettings?.waitlistMode) {
      if (pathname !== '/waitlist') {
        console.log('[Routing] Waitlist mode is active. Redirecting to /waitlist...');
        window.location.href = '/waitlist';
      }
    } 
    // 2. Restocking Mode Active
    else if (siteSettings?.restockingMode) {
      if (pathname !== '/restock') {
        console.log('[Routing] Restocking mode is active. Redirecting to /restock...');
        window.location.href = '/restock';
      }
    } 
    // 3. Ecommerce Mode Active
    else if (siteSettings?.ecommerceMode) {
      if (pathname === '/waitlist' || pathname === '/restock') {
        console.log('[Routing] Ecommerce mode is active. Redirecting legacy /waitlist or /restock to home...');
        window.location.href = '/';
      }
    }
  }, [siteSettings, settingsReady, isAdminRoute]);

  if (loading || (isAdminRoute && isAuthChecking)) {
    return (
      <div id="loading" className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center font-mono text-xs gap-3">
        <div className="grain pointer-events-none" />
        <img src="/nox-logo-small.png" alt="NOX." className="h-10 w-auto nox-logo-on-dark animate-pulse object-contain" width="420" height="175" decoding="async" />
        <span className="uppercase tracking-[0.2em] text-white/30 text-[10px]">SYNCHRONIZING SECURE NODE...</span>
      </div>
    );
  }

  // --- RENDER PATHWAY A: ADMIN ACCESS ---
  if (isAdminRoute) {
    return (
      <div className="min-h-screen bg-brand-black text-white selection:bg-white selection:text-black relative">
        <div className="fixed right-4 top-4 z-[70]">
          <ThemeToggle />
        </div>
        <AnimatePresence mode="wait">
          {adminUser ? (
            <motion.div key="panel" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-white/40 text-[10px] uppercase tracking-widest">Loading admin panel...</div>}>
                <AdminPanel adminEmail={adminUser.email} adminRole={adminUser.role} />
              </Suspense>
            </motion.div>
          ) : (
            <motion.div key="login" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-white/40 text-[10px] uppercase tracking-widest">Loading secure login...</div>}>
                <AdminLogin onSuccess={(email) => setAdminUser(email)} />
              </Suspense>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // --- RENDER PATHWAY B: CUSTOMER FRONTEND ACCESS ---
  // The layout matches the active URL pathname or fallback site layout configuration mode
  let activeLayoutComponent = <Waitlist />;
  let navigationKey = 'wait';

  const currentPathname = window.location.pathname;
  const legalPaths = ['/privacy-policy', '/terms-of-service', '/shipping-policy', '/cookie-notice'];
  const waitlistPolicy = currentPathname.match(/^\/waitlist\/(privacy-policy|terms-of-service|shipping-policy|cookie-notice)$/);
  const restockPolicy = currentPathname.match(/^\/restock\/(privacy-policy|terms-of-service|shipping-policy|cookie-notice)$/);

  if (waitlistPolicy) {
    activeLayoutComponent = <ModePolicyPage mode="waitlist" policy={waitlistPolicy[1] as PolicyKey} />;
    navigationKey = `waitlist-policy-${waitlistPolicy[1]}`;
  } else if (restockPolicy) {
    activeLayoutComponent = <ModePolicyPage mode="restock" policy={restockPolicy[1] as PolicyKey} />;
    navigationKey = `restock-policy-${restockPolicy[1]}`;
  } else if (legalPaths.includes(currentPathname) && siteSettings?.waitlistMode) {
    activeLayoutComponent = <ModePolicyPage mode="waitlist" policy={currentPathname.slice(1) as PolicyKey} />;
    navigationKey = `waitlist-policy-${currentPathname}`;
  } else if (legalPaths.includes(currentPathname) && siteSettings?.restockingMode) {
    activeLayoutComponent = <ModePolicyPage mode="restock" policy={currentPathname.slice(1) as PolicyKey} />;
    navigationKey = `restock-policy-${currentPathname}`;
  } else if (legalPaths.includes(currentPathname)) {
    activeLayoutComponent = <Storefront />;
    navigationKey = `legal-${currentPathname}`;
  } else if (currentPathname === '/waitlist') {
    activeLayoutComponent = <Waitlist />;
    navigationKey = 'waitlist-page';
  } else if (currentPathname === '/restock') {
    activeLayoutComponent = <Restocking />;
    navigationKey = 'restock-page';
  } else if (siteSettings?.restockingMode) {
    activeLayoutComponent = <Restocking />;
    navigationKey = 'restock';
  } else if (siteSettings?.ecommerceMode) {
    activeLayoutComponent = <Storefront />;
    navigationKey = 'shop';
  } else {
    activeLayoutComponent = <Waitlist />;
    navigationKey = 'wait';
  }

  return (
    <div className="min-h-screen bg-brand-black relative overflow-x-clip max-w-full">
      <AnimatePresence mode="wait">
        <motion.div
          key={navigationKey}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
        >
          <CurrencyProvider>
            {activeLayoutComponent}
          </CurrencyProvider>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
