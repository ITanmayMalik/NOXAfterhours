import type { User } from 'firebase/auth';
import { getApiUrl, getAppCheckHeaders } from './api';

export interface AdminSession {
  uid: string;
  email: string;
  role: 'admin' | 'root';
}

export function normalizeAdminEmail(email: string | null | undefined) {
  return String(email || '').toLowerCase().trim();
}

export async function ensureAuthorizedAdmin(user: User): Promise<AdminSession | null> {
  try {
    const idToken = await user.getIdToken();
    const appCheckHeaders = await getAppCheckHeaders();
    const response = await fetch(getApiUrl('/admin/session'), {
      headers: {
        Authorization: `Bearer ${idToken}`,
        ...appCheckHeaders
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.admin) return null;

    await user.getIdToken(true);
    return {
      uid: String(data.uid || user.uid),
      email: normalizeAdminEmail(data.email || user.email),
      role: data.role === 'root' ? 'root' : 'admin'
    };
  } catch (err) {
    console.error('Admin authorization check failed:', err);
    return null;
  }
}
