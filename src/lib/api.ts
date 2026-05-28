/**
 * Resolves the correct API path depending on whether the app is running in
 * development, preview, or live on Hostinger.
 */
export function getApiUrl(subpath: string): string {
  const hostname = window.location.hostname;
  const env = (import.meta as any).env || {};
  const configuredApiBase = env.VITE_API_BASE_URL?.replace(/\/$/, '');
  
  // Detect local environment configurations
  const isLocalDev = hostname === 'localhost' || 
                     hostname === '127.0.0.1' || 
                     hostname.includes('ais-dev-') || 
                     hostname.includes('ais-pre-');

  let cleanSubpath = subpath.startsWith('/') ? subpath : `/${subpath}`;

  // Callers sometimes pass "/api/..." already. Normalize it here so the
  // production URL never becomes "/api/api/...", which can make Hostinger
  // return the app HTML instead of the JSON API response.
  if (cleanSubpath.startsWith('/api/')) {
    cleanSubpath = cleanSubpath.slice(4);
  }

  if (configuredApiBase) {
    return `${configuredApiBase}/api${cleanSubpath}`;
  }

  if (isLocalDev) {
    return `/api${cleanSubpath}`;
  }

  // PRODUCTION (Hostinger Integration Setup):
  // Uses a relative path so both noxafterhours.com and subdomains automatically 
  // utilize the main server origin and bypass CORS roadblocks completely.
  if (hostname.includes('admin.')) {
    return `https://noxafterhours.com/api${cleanSubpath}`;
  }

  return `/api${cleanSubpath}`;
}

export async function getAppCheckHeaders(): Promise<Record<string, string>> {
  const { getFirebaseAppCheck } = await import('./firebase');
  const firebaseAppCheck = await getFirebaseAppCheck();
  if (!firebaseAppCheck) return {};

  try {
    const { getToken } = await import('firebase/app-check');
    const token = await getToken(firebaseAppCheck, false);
    return token?.token ? { 'X-Firebase-AppCheck': token.token } : {};
  } catch {
    return {};
  }
}
