import React, { Suspense, lazy, useState, useEffect } from 'react';
import { SiteSettings } from './types';
import type { AdminSession } from './lib/adminAuth';
import type { PolicyKey } from './components/ModePolicyPage';

// Custom core layouts
import { CurrencyProvider } from './lib/currency';
import {
  AdminDashboardSkeleton,
  ModeLandingSkeleton,
  StorefrontRouteSkeleton,
  SkeletonBlock
} from './components/SkeletonLoaders';

const Waitlist = lazy(() => import('./components/Waitlist'));
const Restocking = lazy(() => import('./components/Restocking'));
const Storefront = lazy(() => import('./components/Storefront'));
const IssueMode = lazy(() => import('./components/IssueMode'));
const ModePolicyPage = lazy(() => import('./components/ModePolicyPage'));
const AdminLogin = lazy(() => import('./components/AdminLogin'));
const AdminPanel = lazy(() => import('./components/AdminPanel'));

const defaultSiteSettings: SiteSettings = {
  waitlistMode: false,
  restockingMode: false,
  ecommerceMode: true,
  issueMode: false,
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
    const startSettingsSubscription = async () => {
      try {
        const [{ db }, { doc, onSnapshot, setDoc, serverTimestamp }] = await Promise.all([
          import('./lib/firebase'),
          import('firebase/firestore')
        ]);

        unsubSettings = onSnapshot(doc(db, 'siteSettings', 'main'), (dSnap) => {
          if (dSnap.exists()) {
            setSiteSettings(dSnap.data() as SiteSettings);
          } else {
            // Safe bootstrapping if database was freshly provisioned and empty
            const defaultSettings: SiteSettings = {
              waitlistMode: true,
              restockingMode: false,
              ecommerceMode: false,
              issueMode: false,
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
      } catch (err) {
        console.warn("Settings listener failed to initialize:", err);
        setSiteSettings(defaultSiteSettings);
        setLoading(false);
        setSettingsReady(true);
      }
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
    const legalPaths = ['/privacy-policy', '/terms-of-service', '/shipping-policy', '/refund-policy', '/cookie-notice', '/faq'];
    const waitlistLegalPaths = legalPaths.map(path => `/waitlist${path}`);
    const restockLegalPaths = legalPaths.map(path => `/restock${path}`);
    const issueLegalPaths = legalPaths.map(path => `/issue${path}`);

    // Do not redirect important search engine files, APIs, dynamic sitemaps, or static resource assets
    const isExcluded = 
      pathname === '/sitemap.xml' ||
      pathname === '/robots.txt' ||
      pathname === '/llms.txt' ||
      pathname === '/llm-full.txt' ||
      pathname === '/markdown.md' ||
      pathname === '/admin' ||
      pathname.startsWith('/admin/') ||
      legalPaths.includes(pathname) ||
      waitlistLegalPaths.includes(pathname) ||
      restockLegalPaths.includes(pathname) ||
      issueLegalPaths.includes(pathname) ||
      pathname.startsWith('/api/') ||
      pathname.startsWith('/uploads/') ||
      /\.(png|jpg|jpeg|gif|svg|webp|ico|css|js|json|xml|txt|md)$/i.test(pathname);

    if (isExcluded) return;

    // 1. Issue Mode Active
    if (siteSettings?.issueMode) {
      if (pathname !== '/issue') {
        console.log('[Routing] Issue mode is active. Redirecting to /issue...');
        window.location.href = '/issue';
      }
    }
    // 2. Waitlist Mode Active
    else if (siteSettings?.waitlistMode) {
      if (pathname !== '/waitlist') {
        console.log('[Routing] Waitlist mode is active. Redirecting to /waitlist...');
        window.location.href = '/waitlist';
      }
    } 
    // 3. Restocking Mode Active
    else if (siteSettings?.restockingMode) {
      if (pathname !== '/restock') {
        console.log('[Routing] Restocking mode is active. Redirecting to /restock...');
        window.location.href = '/restock';
      }
    } 
    // 4. Ecommerce Mode Active
    else if (siteSettings?.ecommerceMode) {
      if (pathname === '/waitlist' || pathname === '/restock' || pathname === '/issue') {
        console.log('[Routing] Ecommerce mode is active. Redirecting legacy mode page to home...');
        window.location.href = '/';
      }
    }
  }, [siteSettings, settingsReady, isAdminRoute]);

  if (loading || (isAdminRoute && isAuthChecking)) {
    return (
      <div id="loading" className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center font-mono text-xs gap-5 px-6">
        <div className="grain pointer-events-none" />
        <img src="/nox-logo-small.png" alt="NOX." className="h-10 w-auto nox-logo-on-dark animate-pulse object-contain" width="420" height="175" decoding="async" />
        <div className="w-full max-w-sm space-y-3">
          <SkeletonBlock className="mx-auto h-3 w-48" />
          <SkeletonBlock className="h-2 w-full" />
          <SkeletonBlock className="mx-auto h-2 w-2/3" />
        </div>
      </div>
    );
  }

  // --- RENDER PATHWAY A: ADMIN ACCESS ---
  if (isAdminRoute) {
    return (
      <div className="min-h-screen bg-brand-black text-white selection:bg-white selection:text-black relative">
        {adminUser ? (
          <Suspense fallback={<AdminDashboardSkeleton />}>
            <AdminPanel adminEmail={adminUser.email} adminRole={adminUser.role} />
          </Suspense>
        ) : (
          <Suspense fallback={
            <div className="max-w-md mx-auto px-6 py-16">
              <div className="rounded border border-white/10 bg-brand-black/60 p-8 space-y-6">
                <SkeletonBlock className="mx-auto h-10 w-20" />
                <SkeletonBlock className="mx-auto h-4 w-48" />
                <SkeletonBlock className="h-11 w-full" />
                <SkeletonBlock className="h-11 w-full" />
                <SkeletonBlock className="h-12 w-full" />
              </div>
            </div>
          }>
            <AdminLogin onSuccess={(email) => setAdminUser(email)} />
          </Suspense>
        )}
      </div>
    );
  }

  // --- RENDER PATHWAY B: CUSTOMER FRONTEND ACCESS ---
  // The layout matches the active URL pathname or fallback site layout configuration mode
  let activeLayoutComponent = <Waitlist />;
  let navigationKey = 'wait';

  const currentPathname = window.location.pathname;
  const legalPaths = ['/privacy-policy', '/terms-of-service', '/shipping-policy', '/refund-policy', '/cookie-notice', '/faq'];
  const waitlistPolicy = currentPathname.match(/^\/waitlist\/(privacy-policy|terms-of-service|shipping-policy|refund-policy|cookie-notice|faq)$/);
  const restockPolicy = currentPathname.match(/^\/restock\/(privacy-policy|terms-of-service|shipping-policy|refund-policy|cookie-notice|faq)$/);
  const issuePolicy = currentPathname.match(/^\/issue\/(privacy-policy|terms-of-service|shipping-policy|refund-policy|cookie-notice|faq)$/);

  if (currentPathname === '/issue' && siteSettings?.issueMode) {
    activeLayoutComponent = <IssueMode />;
    navigationKey = 'issue-page';
  } else if (waitlistPolicy) {
    activeLayoutComponent = <ModePolicyPage mode="waitlist" policy={waitlistPolicy[1] as PolicyKey} />;
    navigationKey = `waitlist-policy-${waitlistPolicy[1]}`;
  } else if (restockPolicy) {
    activeLayoutComponent = <ModePolicyPage mode="restock" policy={restockPolicy[1] as PolicyKey} />;
    navigationKey = `restock-policy-${restockPolicy[1]}`;
  } else if (issuePolicy) {
    activeLayoutComponent = <ModePolicyPage mode="issue" policy={issuePolicy[1] as PolicyKey} />;
    navigationKey = `issue-policy-${issuePolicy[1]}`;
  } else if (legalPaths.includes(currentPathname) && siteSettings?.waitlistMode) {
    activeLayoutComponent = <ModePolicyPage mode="waitlist" policy={currentPathname.slice(1) as PolicyKey} />;
    navigationKey = `waitlist-policy-${currentPathname}`;
  } else if (legalPaths.includes(currentPathname) && siteSettings?.restockingMode) {
    activeLayoutComponent = <ModePolicyPage mode="restock" policy={currentPathname.slice(1) as PolicyKey} />;
    navigationKey = `restock-policy-${currentPathname}`;
  } else if (legalPaths.includes(currentPathname) && siteSettings?.issueMode) {
    activeLayoutComponent = <ModePolicyPage mode="issue" policy={currentPathname.slice(1) as PolicyKey} />;
    navigationKey = `issue-policy-${currentPathname}`;
  } else if (legalPaths.includes(currentPathname)) {
    activeLayoutComponent = <Storefront />;
    navigationKey = `legal-${currentPathname}`;
  } else if (currentPathname === '/waitlist') {
    activeLayoutComponent = <Waitlist />;
    navigationKey = 'waitlist-page';
  } else if (currentPathname === '/restock') {
    activeLayoutComponent = <Restocking />;
    navigationKey = 'restock-page';
  } else if (siteSettings?.issueMode) {
    activeLayoutComponent = <IssueMode />;
    navigationKey = 'issue';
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
      <div key={navigationKey}>
        <Suspense fallback={
          siteSettings?.ecommerceMode || legalPaths.includes(currentPathname)
            ? <StorefrontRouteSkeleton pathname={currentPathname} />
            : <ModeLandingSkeleton />
        }>
          <CurrencyProvider>
            {activeLayoutComponent}
          </CurrencyProvider>
        </Suspense>
      </div>
    </div>
  );
}
