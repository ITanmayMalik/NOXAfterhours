import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const env = ((import.meta as any).env || {}) as Record<string, string | undefined>;

const posthogOptions = {
  api_host: env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com',
  defaults: '2026-01-30',
  capture_pageview: true,
  capture_pageleave: false,
  autocapture: false,
  capture_exceptions: false,
  capture_heatmaps: false,
  person_profiles: 'identified_only',
  disable_session_recording: true,
  disable_surveys: true,
  advanced_disable_flags: true
} as const;

const checkIsAdminPath = () => {
  const hostname = window.location.hostname;
  const pathname = window.location.pathname;
  const hash = window.location.hash;
  const isMainProdDomain = hostname === 'noxafterhours.com' || hostname === 'www.noxafterhours.com';

  if (isMainProdDomain) return false;

  return (
    hostname === 'admin.noxafterhours.com' ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    hash === '#admin'
  );
};

const posthogToken = env.VITE_POSTHOG_TOKEN || '';
const isAdminPath = checkIsAdminPath();
let posthogClient: typeof import('posthog-js').default | null = null;
let analyticsInitializing = false;

const runAfterPageStart = (callback: () => void, delay: number) => {
  const schedule = () => window.setTimeout(callback, delay);

  if (document.readyState === 'complete') {
    schedule();
  } else {
    window.addEventListener('load', schedule, { once: true });
  }
};

const syncAnalyticsConsent = async () => {
  const consentGranted = localStorage.getItem('nox_cookie_consent') === 'accepted';
  if (!consentGranted) {
    posthogClient?.opt_out_capturing();
    return;
  }
  if (posthogClient) {
    posthogClient.opt_in_capturing();
    return;
  }
  if (analyticsInitializing) return;

  analyticsInitializing = true;
  try {
    const { default: posthog } = await import('posthog-js');
    posthog.init(posthogToken, posthogOptions);
    posthogClient = posthog;
  } catch (error) {
    console.warn('PostHog analytics failed to initialize:', error);
  } finally {
    analyticsInitializing = false;
  }
};

if (posthogToken && !isAdminPath) {
  runAfterPageStart(() => {
    void syncAnalyticsConsent();
  }, 3000);
  window.addEventListener('nox-cookie-consent-changed', () => {
    void syncAnalyticsConsent();
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
