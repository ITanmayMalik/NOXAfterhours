import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const env = ((import.meta as any).env || {}) as Record<string, string | undefined>;

const posthogOptions = {
  api_host: env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com',
  defaults: '2026-01-30',
  capture_pageview: true,
  autocapture: false,
  disable_session_recording: true,
  disable_surveys: true,
  advanced_disable_decide: true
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
if (posthogToken && !isAdminPath) {
  window.setTimeout(async () => {
    try {
      const { default: posthog } = await import('posthog-js');
      posthog.init(posthogToken, posthogOptions);
    } catch (error) {
      console.warn('PostHog analytics failed to initialize:', error);
    }
  }, 3000);
}

if (!isAdminPath) {
  window.setTimeout(async () => {
    try {
      const { startLivePresence } = await import('./lib/livePresence');
      startLivePresence();
    } catch (error) {
      console.warn('Live presence failed to initialize:', error);
    }
  }, 12000);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
