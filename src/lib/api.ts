import firebaseConfig from '../../firebase-applet-config.json';

/**
 * Resolves the correct API path depending on whether the app is running in
 * development, preview, or live on Hostinger.
 */
export function getApiUrl(subpath: string): string {
  const hostname = window.location.hostname;
  const protocol = window.location.protocol; // Detects http: or https: dynamically
  
  // Detect local environment configurations
  const isLocalDev = hostname === 'localhost' || 
                     hostname === '127.0.0.1' || 
                     hostname.includes('ais-dev-') || 
                     hostname.includes('ais-pre-');

  const cleanSubpath = subpath.startsWith('/') ? subpath : `/${subpath}`;

  if (isLocalDev) {
    return cleanSubpath;
  }

  // PRODUCTION (Hostinger Integration Setup):
  // If the admin panel is requested from admin.noxafterhours.com, it forwards cross-origin requests
  // directly to the main domain backend. If requested from the main store domain, it uses a standard 
  // secure relative path string to ensure SSL/TLS certificates and proxies are preserved seamlessly.
  if (hostname.includes('admin.')) {
    return `${protocol}//noxafterhours.com/api${cleanSubpath}`;
  }

  return `/api${cleanSubpath}`;
}