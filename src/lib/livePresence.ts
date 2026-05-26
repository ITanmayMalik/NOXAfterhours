import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { db } from './firebase';
import { getFirebaseAuth } from './firebaseAuth';

const HEARTBEAT_MS = 15000;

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

  let currentUser: User | null = null;
  let intervalId = 0;

  const heartbeat = () => {
    if (!currentUser) return;
    const id = currentUser.uid;
    const presenceRef = doc(db, 'livePresence', id);
    setDoc(presenceRef, {
      id,
      path: getPathLabel(),
      title: document.title,
      hostname,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    }, { merge: true }).catch(() => {
      // Presence should never interrupt storefront browsing.
    });
  };

  const unsubscribeAuth = onAuthStateChanged(getFirebaseAuth(), (user) => {
    currentUser = user;
    if (intervalId) window.clearInterval(intervalId);
    if (user) {
      heartbeat();
      intervalId = window.setInterval(heartbeat, HEARTBEAT_MS);
    }
  });

  window.addEventListener('focus', heartbeat);
  window.addEventListener('popstate', heartbeat);
  window.addEventListener('hashchange', heartbeat);

  return () => {
    unsubscribeAuth();
    if (intervalId) window.clearInterval(intervalId);
    window.removeEventListener('focus', heartbeat);
    window.removeEventListener('popstate', heartbeat);
    window.removeEventListener('hashchange', heartbeat);
  };
}
