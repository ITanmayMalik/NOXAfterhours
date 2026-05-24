import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {PostHogProvider} from '@posthog/react';
import App from './App.tsx';
import './index.css';
import {startLivePresence} from './lib/livePresence';

const env = ((import.meta as any).env || {}) as Record<string, string | undefined>;

const posthogOptions = {
  api_host: env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com',
  defaults: '2026-01-30',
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
if (!checkIsAdminPath()) {
  startLivePresence();
}

const app = posthogToken && !checkIsAdminPath()
  ? (
    <PostHogProvider apiKey={posthogToken} options={posthogOptions}>
      <App />
    </PostHogProvider>
  )
  : <App />;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {app}
  </StrictMode>,
);
