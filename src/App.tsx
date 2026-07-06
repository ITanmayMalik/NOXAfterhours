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
  const [currentPathname, setCurrentPathname] = useState(() => window.location.pathname);
  
  // Authentication states
  const [adminUser, setAdminUser] = useState<AdminSession | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(() => checkIsAdminPath());
  const isAdminRoute = checkIsAdminPath();

  useEffect(() => {
    const syncPathname = () => setCurrentPathname(window.location.pathname);

    window.addEventListener('popstate', syncPathname);
    window.addEventListener('hashchange', syncPathname);

    return () => {
      window.removeEventListener('popstate', syncPathname);
      window.removeEventListener('hashchange', syncPathname);
    };
  }, []);

  useEffect(() => {
    // Start the settings listener immediately so mode-specific skeletons clear quickly.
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

    startSettingsSubscription();

    return () => {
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
    if (isAdminRoute || !settingsReady) return;

    const modePath = siteSettings?.ecommerceMode
      ? ''
      : siteSettings?.issueMode
      ? '/issue'
      : siteSettings?.restockingMode
        ? '/restock'
        : siteSettings?.waitlistMode
          ? '/waitlist'
          : '';

    const modePaths = ['/waitlist', '/restock', '/issue'];
    const modePolicyPattern = /^\/(waitlist|restock|issue)\/(privacy-policy|terms-of-service|shipping-policy|refund-policy|cookie-notice|faq)$/;
    const isModeRoute = modePaths.includes(currentPathname) || modePolicyPattern.test(currentPathname);

    let nextPath = '';
    if (modePath && currentPathname !== modePath) {
      nextPath = modePath;
    } else if (!modePath && isModeRoute) {
      nextPath = '/';
    }

    if (!nextPath || nextPath === currentPathname) return;

    window.history.replaceState({}, '', nextPath);
    setCurrentPathname(nextPath);
    window.dispatchEvent(new Event('popstate'));
  }, [currentPathname, isAdminRoute, settingsReady, siteSettings]);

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

  if (loading || (isAdminRoute && isAuthChecking)) {
    return (
      <div id="loading" className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center font-mono text-xs gap-5 px-6">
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

  const legalPaths = ['/privacy-policy', '/terms-of-service', '/shipping-policy', '/refund-policy', '/cookie-notice', '/faq'];
  const waitlistPolicy = currentPathname.match(/^\/waitlist\/(privacy-policy|terms-of-service|shipping-policy|refund-policy|cookie-notice|faq)$/);
  const restockPolicy = currentPathname.match(/^\/restock\/(privacy-policy|terms-of-service|shipping-policy|refund-policy|cookie-notice|faq)$/);
  const issuePolicy = currentPathname.match(/^\/issue\/(privacy-policy|terms-of-service|shipping-policy|refund-policy|cookie-notice|faq)$/);

  if (currentPathname === '/issue') {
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
  } else if (legalPaths.includes(currentPathname) && !siteSettings?.ecommerceMode && siteSettings?.waitlistMode) {
    activeLayoutComponent = <ModePolicyPage mode="waitlist" policy={currentPathname.slice(1) as PolicyKey} />;
    navigationKey = `waitlist-policy-${currentPathname}`;
  } else if (legalPaths.includes(currentPathname) && !siteSettings?.ecommerceMode && siteSettings?.restockingMode) {
    activeLayoutComponent = <ModePolicyPage mode="restock" policy={currentPathname.slice(1) as PolicyKey} />;
    navigationKey = `restock-policy-${currentPathname}`;
  } else if (legalPaths.includes(currentPathname) && !siteSettings?.ecommerceMode && siteSettings?.issueMode) {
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
  } else if (currentPathname === '/') {
    if (siteSettings?.ecommerceMode) {
      activeLayoutComponent = <Storefront />;
      navigationKey = 'shop';
    } else if (siteSettings?.issueMode) {
      activeLayoutComponent = <IssueMode />;
      navigationKey = 'issue';
    } else if (siteSettings?.restockingMode) {
      activeLayoutComponent = <Restocking />;
      navigationKey = 'restock';
    } else {
      activeLayoutComponent = <Waitlist />;
      navigationKey = 'wait';
    }
  } else {
    activeLayoutComponent = <Storefront />;
    navigationKey = `storefront-${currentPathname}`;
  }

  const shouldUseStorefrontSkeleton =
    navigationKey === 'shop' ||
    navigationKey.startsWith('storefront-') ||
    navigationKey.startsWith('legal-');

  return (
    <div className="min-h-screen bg-brand-black relative overflow-x-clip max-w-full">
      <div key={navigationKey}>
        <Suspense fallback={
          shouldUseStorefrontSkeleton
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
