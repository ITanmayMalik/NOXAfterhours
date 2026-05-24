declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const loadedMeasurementIds = new Set<string>();

const isTrackingDisabled = () => {
  const nav = navigator as Navigator & { msDoNotTrack?: string };
  return navigator.doNotTrack === '1' || nav.msDoNotTrack === '1';
};

export function getAnalyticsMeasurementId(isAdminRoute: boolean) {
  const env = ((import.meta as any).env || {}) as Record<string, string | undefined>;
  const websiteId = env.VITE_GA_MEASUREMENT_ID || env.VITE_GOOGLE_ANALYTICS_ID || 'G-7C21BPLZXD';
  const adminId = env.VITE_GA_ADMIN_MEASUREMENT_ID || '';
  return isAdminRoute ? adminId : websiteId;
}

export function initializeAnalytics(measurementId: string) {
  if (!measurementId || isTrackingDisabled()) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function gtagFallback(...args: unknown[]) {
    window.dataLayer?.push(args);
  };

  if (!loadedMeasurementIds.has(measurementId)) {
    loadedMeasurementIds.add(measurementId);
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    document.head.appendChild(script);
    window.gtag('js', new Date());
    window.gtag('config', measurementId, { send_page_view: false });
  }
}

export function trackPageView(measurementId: string, path = window.location.pathname + window.location.search) {
  if (!measurementId || isTrackingDisabled()) return;
  initializeAnalytics(measurementId);
  window.gtag?.('event', 'page_view', {
    page_title: document.title,
    page_location: window.location.href,
    page_path: path
  });
}

export {};
