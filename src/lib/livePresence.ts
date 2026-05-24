import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';

const PRESENCE_ID_KEY = 'nox_presence_id';
const HEARTBEAT_MS = 15000;

function getPresenceId() {
  let id = localStorage.getItem(PRESENCE_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(PRESENCE_ID_KEY, id);
  }
  return id;
}

function getPathLabel() {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

export function startLivePresence() {
  const hostname = window.location.hostname;
  const pathname = window.location.pathname;
  const hash = window.location.hash;
  const isAdminRoute =
    hostname === 'admin.noxafterhours.com' ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    hash === '#admin';

  if (isAdminRoute) return () => {};

  const id = getPresenceId();
  const presenceRef = doc(db, 'livePresence', id);

  const heartbeat = () => {
    setDoc(presenceRef, {
      id,
      path: getPathLabel(),
      title: document.title,
      hostname,
      userAgent: navigator.userAgent.slice(0, 240),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    }, { merge: true }).catch(() => {
      // Presence should never interrupt storefront browsing.
    });
  };

  heartbeat();
  const intervalId = window.setInterval(heartbeat, HEARTBEAT_MS);
  window.addEventListener('focus', heartbeat);
  window.addEventListener('visibilitychange', heartbeat);
  window.addEventListener('popstate', heartbeat);
  window.addEventListener('hashchange', heartbeat);

  return () => {
    window.clearInterval(intervalId);
    window.removeEventListener('focus', heartbeat);
    window.removeEventListener('visibilitychange', heartbeat);
    window.removeEventListener('popstate', heartbeat);
    window.removeEventListener('hashchange', heartbeat);
  };
}
