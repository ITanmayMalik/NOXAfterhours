import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import admin from 'firebase-admin';
import Stripe from 'stripe';
import dotenv from 'dotenv';
import fs from 'fs';
import crypto from 'crypto';
import { onRequest } from 'firebase-functions/v2/https';
import { onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { Storage } from '@google-cloud/storage';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

function getOtpSecret() {
  const secret = String(process.env.OTP_CODE_SECRET || '').trim();
  if (secret) return secret;
  if (isProduction) {
    throw new Error('OTP_CODE_SECRET must be configured in production.');
  }
  return 'local-development-only-otp-secret';
}

function generateOtpCode() {
  return crypto.randomInt(100000, 1000000).toString();
}

function hashOtpCode(subject: string, purpose: string, code: string) {
  return crypto
    .createHmac('sha256', getOtpSecret())
    .update(`${purpose}:${subject}:${code}`)
    .digest('hex');
}

function otpHashesMatch(expectedHash: string, actualHash: string) {
  const expected = Buffer.from(expectedHash, 'hex');
  const actual = Buffer.from(actualHash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

async function consumeOtp(
  ref: admin.firestore.DocumentReference,
  subject: string,
  purpose: string,
  submittedCode: string
) {
  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.data();
    if (!snapshot.exists || !data || data.purpose !== purpose || typeof data.codeHash !== 'string') {
      return 'invalid' as const;
    }

    const expiresAt = data.expiresAt?.toDate?.().getTime?.() || 0;
    if (!expiresAt || expiresAt <= Date.now()) {
      transaction.delete(ref);
      return 'expired' as const;
    }

    const attempts = Number(data.attemptCount || 0);
    if (attempts >= OTP_MAX_ATTEMPTS) {
      transaction.delete(ref);
      return 'locked' as const;
    }

    const submittedHash = hashOtpCode(subject, purpose, submittedCode);
    if (!otpHashesMatch(data.codeHash, submittedHash)) {
      const nextAttempts = attempts + 1;
      if (nextAttempts >= OTP_MAX_ATTEMPTS) {
        transaction.delete(ref);
        return 'locked' as const;
      }
      transaction.update(ref, {
        attemptCount: nextAttempts,
        lastAttemptAt: admin.firestore.FieldValue.serverTimestamp()
      });
      return 'invalid' as const;
    }

    // Successful codes are deleted atomically, making them truly one-time.
    transaction.delete(ref);
    return 'valid' as const;
  });
}

function publicErrorMessage(error: any, fallback = 'Something went wrong. Please try again.') {
  if (!isProduction) {
    return error?.message || String(error || fallback);
  }
  return fallback;
}

// Load firebase workspace config
const firebaseConfigPath = path.join(process.cwd(), 'firebase-applet-config.json');
let firebaseConfig: any = {};
if (fs.existsSync(firebaseConfigPath)) {
  try {
    firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
  } catch (e) {
    console.error('Failed to parse firebase-applet-config.json:', e);
  }
}

const firebaseProjectId =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  firebaseConfig.projectId ||
  process.env.GCLOUD_PROJECT;

const firebaseFirestoreDatabaseId =
  process.env.FIREBASE_FIRESTORE_DATABASE_ID ||
  process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
  firebaseConfig.firestoreDatabaseId;

const firebaseAuthOrigin = `https://${process.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain || `${firebaseProjectId}.firebaseapp.com`}`;
const firebaseStorageBucket = process.env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket;

function parseFirebaseServiceAccount() {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT;
  const rawBase64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  return parseServiceAccountSource(rawJson, rawBase64);
}

function parseServiceAccountSource(rawJson?: string, rawBase64?: string) {
  const cleanJson = rawJson?.trim().replace(/^['"]|['"]$/g, '');
  const cleanBase64 = rawBase64?.trim().replace(/^['"]|['"]$/g, '').replace(/\s/g, '');

  if (!cleanJson && !cleanBase64) {
    return null;
  }

  const source = cleanBase64
    ? Buffer.from(cleanBase64, 'base64').toString('utf8')
    : cleanJson || '';

  const serviceAccount = JSON.parse(source);
  if (typeof serviceAccount.private_key === 'string') {
    serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n').trim();
  }
  if (typeof serviceAccount.client_email === 'string') {
    serviceAccount.client_email = serviceAccount.client_email.trim();
  }

  return serviceAccount;
}

// Initialize Firebase Admin SDK
// Hostinger needs an explicit service account; Google default credentials only
// work inside Firebase/Google-managed runtimes.
try {
  if (admin.apps.length === 0) {
    const serviceAccount = parseFirebaseServiceAccount();

    if (serviceAccount) {
      if (firebaseProjectId && serviceAccount.project_id && serviceAccount.project_id !== firebaseProjectId) {
        throw new Error('Firebase service-account project does not match the configured Firebase project. Replace the old credentials before starting the server.');
      }
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: firebaseProjectId || serviceAccount.project_id,
        storageBucket: firebaseStorageBucket
      });
      console.log('Firebase Admin initialized with service account.');
    } else {
      admin.initializeApp({
        projectId: firebaseProjectId,
        storageBucket: firebaseStorageBucket
      });
      console.log('Firebase Admin initialized with default credentials.');
    }
  }
} catch (err) {
  console.error('Firebase Admin initialization failed:', err);
  throw err;
}

const db = admin.firestore();
if (firebaseFirestoreDatabaseId) {
  try {
    db.settings({
      databaseId: firebaseFirestoreDatabaseId,
      ignoreUndefinedProperties: true
    });
    console.log('Firestore Database ID configured:', firebaseFirestoreDatabaseId);
  } catch (err) {
    console.error('Failed to configure Firestore databaseId:', err);
  }
}

// Initialize Stripe Client lazily
let stripeClient: Stripe | null = null;
function getStripe(): Stripe {
  if (!stripeClient) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) {
      throw new Error('STRIPE_SECRET_KEY environment variable is missing. Please set it in Settings.');
    }
    stripeClient = new Stripe(key, { apiVersion: '2025-01-27.acacia' as any });
  }
  return stripeClient;
}

const app = express();
const PORT = Number(process.env.PORT || 3000);
app.set('trust proxy', 1);

// Canonicalize at the HTTP layer so crawlers never have to execute JavaScript
// to discover the preferred hostname.
app.use((req, res, next) => {
  const hostname = req.hostname.toLowerCase();
  if (hostname === 'noxafterhours.com') {
    return res.redirect(308, `https://www.noxafterhours.com${req.originalUrl}`);
  }
  if (
    hostname === 'www.noxafterhours.com' &&
    (req.path === '/admin' || req.path.startsWith('/admin/'))
  ) {
    return res.redirect(308, 'https://admin.noxafterhours.com/');
  }
  next();
});

const allowedOrigins = new Set([
  'https://noxafterhours.com',
  'https://www.noxafterhours.com',
  'https://admin.noxafterhours.com',
  'http://localhost:3000',
  'http://localhost:5173'
]);

function clientIp(req: express.Request) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();
let lastRateLimitCleanup = 0;
function shouldUseFirestoreRateLimit() {
  return process.env.NODE_ENV === 'production' || process.env.RATE_LIMIT_BACKEND === 'firestore';
}

async function checkFirestoreRateLimit(key: string, name: string, max: number, windowMs: number) {
  const docId = crypto.createHash('sha256').update(key).digest('hex');
  const ref = db.collection('_rateLimits').doc(docId);
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() || {} : {};
    const resetAt = Number(data.resetAtMillis || 0);
    const count = Number(data.count || 0);

    if (!snap.exists || resetAt <= now) {
      tx.set(ref, {
        name,
        count: 1,
        resetAtMillis: now + windowMs,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      return true;
    }

    if (count >= max) return false;

    tx.update(ref, {
      count: count + 1,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    return true;
  });
}

function rateLimit(name: string, max: number, windowMs: number) {
  return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${name}:${clientIp(req)}`;
    const now = Date.now();

    if (shouldUseFirestoreRateLimit()) {
      try {
        const allowed = await checkFirestoreRateLimit(key, name, max, windowMs);
        return allowed
          ? next()
          : res.status(429).json({ error: 'Too many requests. Please try again later.' });
      } catch (err) {
        console.error('Firestore rate limit check failed:', err);
        return res.status(503).json({ error: 'Rate limit service unavailable. Please try again later.' });
      }
    }

    if (rateBuckets.size > 10000 || now - lastRateLimitCleanup > 5 * 60 * 1000) {
      for (const [bucketKey, bucket] of rateBuckets.entries()) {
        if (bucket.resetAt <= now) rateBuckets.delete(bucketKey);
      }
      lastRateLimitCleanup = now;
    }

    const bucket = rateBuckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (bucket.count >= max) {
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }

    bucket.count += 1;
    return next();
  };
}

app.disable('x-powered-by');

const staticAssetOptions = {
  maxAge: '30d',
  setHeaders: (res: express.Response, filePath: string) => {
    if (filePath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-cache');
      return;
    }

    if (/\.(?:js|css|png|jpe?g|webp|avif|svg|ico|woff2?)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
    }
  }
};

app.use((req, res, next) => {
  // React Refresh injects a startup script in development. Permit it only for
  // direct loopback requests; deployed and remotely accessed pages stay strict.
  const isLocalDevelopment = !isProduction &&
    ['localhost', '127.0.0.1', '[::1]'].includes(req.hostname) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '') &&
    !req.headers['x-forwarded-for'];
  const contentSecurityPolicy = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    `script-src 'self'${isLocalDevelopment ? " 'unsafe-inline'" : ''} https://js.stripe.com https://m.stripe.network https://www.googletagmanager.com https://www.google-analytics.com https://apis.google.com https://www.gstatic.com https://maps.googleapis.com https://maps.gstatic.com https://us.i.posthog.com https://us-assets.i.posthog.com`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://db.onlinewebfonts.com",
    "font-src 'self' https://fonts.gstatic.com https://db.onlinewebfonts.com data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' https:",
    `connect-src 'self'${isLocalDevelopment ? ' ws://127.0.0.1:* ws://localhost:*' : ''} https://noxafterhours.com https://www.noxafterhours.com https://admin.noxafterhours.com https://api.stripe.com https://r.stripe.com https://m.stripe.network https://firestore.googleapis.com https://firebase.googleapis.com https://firebaseinstallations.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://maps.googleapis.com https://firebasestorage.googleapis.com https://us.i.posthog.com https://us-assets.i.posthog.com https://www.google-analytics.com https://region1.google-analytics.com`,
    `frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://m.stripe.network ${firebaseAuthOrigin} https://accounts.google.com`,
    "form-action 'self' https://checkout.stripe.com",
    "frame-ancestors 'none'",
    ...(isLocalDevelopment ? [] : ["upgrade-insecure-requests"])
  ].join('; ');

  res.header('Content-Security-Policy', contentSecurityPolicy);
  res.header('X-Content-Type-Options', 'nosniff');
  res.header('X-Frame-Options', 'DENY');
  res.header('X-XSS-Protection', '0');
  res.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self), payment=(self)');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  next();
});

// Strict CORS for browser API calls.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.header('Access-Control-Allow-Origin', origin);
  }
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Firebase-AppCheck');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') {
    return origin && allowedOrigins.has(origin) ? res.sendStatus(204) : res.sendStatus(403);
  }
  next();
});

// URL rewriting middleware to handle Firebase Functions URL routing variations (such as direct function URLs /api/api/...)
app.use((req, _res, next) => {
  if (req.url && req.url.startsWith('/api/api/')) {
    req.url = req.url.replace('/api/api/', '/api/');
  }
  next();
});

// Express raw body parser for Stripe webhook signature verification.
// Keep both endpoints active so either dashboard URL can finalize orders.
app.post('/api/webhook', express.raw({ type: 'application/json' }), handleStripeWebhook);
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), handleStripeWebhook);

async function handleStripeWebhook(req: express.Request, res: express.Response) {
  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    console.error('STRIPE_WEBHOOK_SECRET environment variable is missing.');
    return res.status(500).send('Webhook Error: STRIPE_WEBHOOK_SECRET environment variable is missing.');
  }

  if (!sig) {
    console.warn('Webhook request received without stripe-signature header.');
    return res.status(400).send('Webhook Error: Missing stripe-signature header.');
  }

  try {
    const stripe = getStripe();
    const event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    console.log('Stripe Webhook Event Verified:', event.type);

    if (event.type === 'payment_intent.succeeded') {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      if (paymentIntent.metadata?.noxCheckoutType === 'gift_card_purchase') {
        await finalizeGiftCardPaymentIntent(paymentIntent);
      } else {
        await finalizePaidPaymentIntent(paymentIntent);
      }
    } else if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      await finalizeDraftCheckoutSession(session);
    }

    res.json({ received: true, verified: true });
  } catch (err: any) {
    console.error('Webhook signature verification failed:', err.message);
    res.status(400).send('Webhook signature verification failed.');
  }
}

// JSON body parser for normal API endpoints.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true }));

// Keep legacy uploaded files available. New product images use Firebase Storage.
app.use('/uploads', express.static(path.join(process.cwd(), 'public', 'uploads'), staticAssetOptions));
app.use('/uploads', express.static(path.join(process.cwd(), 'dist', 'uploads'), staticAssetOptions));

const ORDER_NOTIFICATION_EMAIL = 'thenoxprojects@gmail.com';

function getEmailLogoUrl() {
  const siteUrl = (process.env.SITE_URL || 'https://www.noxafterhours.com').replace(/\/$/, '');
  return `${siteUrl}/nox-logo-email-black.png`;
}

function noxGiftCardEmailShell(title: string, bodyHtml: string) {
  const logoUrl = getEmailLogoUrl();
  return `
    <div style="margin:0;padding:0;background:#d7d7d5;color:#111;font-family:Arial,Helvetica,sans-serif;">
      <div style="max-width:680px;margin:0 auto;padding:30px;">
        <div style="text-align:center;padding-bottom:24px;">
          <img src="${logoUrl}" alt="NOX. Afterhours" style="height:54px;width:auto;display:block;margin:0 auto 12px;object-fit:contain;" />
          <div style="font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:#4c4a48;">NOX. Afterhours by The NOX Projects &copy; 2026</div>
        </div>
        <div style="background:#d7d7d5;border:2px solid #111;border-radius:20px;padding:28px;box-shadow:0 10px 30px rgba(0,0,0,.08);">
          <h1 style="margin:0 0 18px;font-size:26px;line-height:1.1;color:#111;">${escapeHtml(title)}</h1>
          ${bodyHtml}
          <div style="margin-top:24px;border-top:2px solid #111;padding-top:20px;color:#4c4a48;font-size:13px;line-height:1.7;">
            <p style="margin:0;">If you have questions, reply to this email or contact <a href="mailto:info@noxafterhours.com" style="color:#111;text-decoration:underline;">info@noxafterhours.com</a>.</p>
          </div>
        </div>
      </div>
    </div>`;
}

function getAccountUrl() {
  const siteUrl = (process.env.SITE_URL || 'https://www.noxafterhours.com').replace(/\/$/, '');
  return `${siteUrl}/account`;
}

function getSitePageUrl(pathname: string) {
  const siteUrl = (process.env.SITE_URL || 'https://www.noxafterhours.com').replace(/\/$/, '');
  return `${siteUrl}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
}

function emailPreferencesButtonHtml() {
  const accountUrl = getAccountUrl();
  return `
    <div style="border-top:2px solid #111;margin-top:28px;padding-top:22px;text-align:center;">
      <a href="${accountUrl}" style="display:inline-block;background:#b8b8b3;color:#000;text-decoration:none;padding:12px 18px;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;border:2px solid #111;">Manage Email Preferences</a>
    </div>
  `;
}

async function createMailTransporter() {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  if (!smtpUser || !smtpPass) {
    throw new Error('SMTP is not configured. Add SMTP_USER and SMTP_PASS in Hostinger environment variables.');
  }

  const nodemailer = await import('nodemailer');
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });
}

function noxEmailShell(title: string, bodyHtml: string, reason = 'you have a NOX. Afterhours customer account or requested an action on noxafterhours.com') {
  const logoUrl = getEmailLogoUrl();
  const termsUrl = getSitePageUrl('/terms-of-service');
  const privacyUrl = getSitePageUrl('/privacy-policy');
  const lightBodyHtml = normalizeEmailBodyForLightBackground(bodyHtml);
  return `
    <div style="margin:0;padding:0;background:#d7d7d5;color:#111;font-family:Arial,Helvetica,sans-serif;">
      <div style="max-width:680px;margin:0 auto;padding:34px 22px;">
        <div style="text-align:center;border-bottom:2px solid #111;padding-bottom:24px;margin-bottom:26px;">
          <img src="${logoUrl}" alt="NOX. Afterhours" style="height:46px;width:auto;display:block;margin:0 auto 12px;" />
          <div style="font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:#4c4a48;">NOX. Afterhours by The NOX Projects &copy; 2026</div>
        </div>
        <h1 style="font-size:24px;line-height:1.2;margin:0 0 18px;color:#111;letter-spacing:.04em;">${escapeHtml(title)}</h1>
        <div style="background:#d7d7d5;border:2px solid #111;border-radius:18px;padding:24px;box-shadow:0 10px 30px rgba(0,0,0,.08);">
          ${lightBodyHtml}
        </div>
        <div style="border-top:2px solid #111;margin-top:30px;padding-top:18px;color:#444;font-size:12px;line-height:1.6;">
          Questions? Reply to this email or contact <a href="mailto:info@noxafterhours.com" style="color:#111;">info@noxafterhours.com</a>.
        </div>
        <div style="border-top:2px solid #111;margin-top:18px;padding-top:18px;color:#444;font-size:12px;line-height:1.7;">
          <p style="margin:0 0 10px;">You&apos;ve received this email because ${escapeHtml(reason)}.</p>
          <p style="margin:0;">
            <a href="${termsUrl}" style="color:#111;text-decoration:underline;">Terms &amp; Conditions</a>
            <span style="color:#777;"> | </span>
            <a href="${privacyUrl}" style="color:#111;text-decoration:underline;">Privacy Policy</a>
          </p>
        </div>
      </div>
    </div>
  `;
}

function normalizeEmailBodyForLightBackground(bodyHtml: string) {
  return String(bodyHtml || '')
    .replace(/color:\s*#(?:fff|ffffff|f5f5f5|eeeeee|e5e5e5|d7d7d7|cfcfcf|ddd)\b/gi, 'color:#111')
    .replace(/color:\s*#(?:888|777|9a9a9a|aaa|bbb)\b/gi, 'color:#444')
    .replace(/background:\s*#(?:000|050505|080808|090909|0b0b0b|111|151515)\b/gi, 'background:#ececea')
    .replace(/border:\s*1px solid #(?:222|252525|333|b8b6b2|c8c6c2|cdcbca|bbb8b4)\b/gi, 'border:2px solid #111')
    .replace(/border:\s*1px solid rgba\(0,0,0,\.08\)/gi, 'border:2px solid #111')
    .replace(/border-top:\s*1px solid #(?:222|252525|333|b8b6b2|c8c6c2|cdcbca|bbb8b4)\b/gi, 'border-top:2px solid #111')
    .replace(/border-top:\s*1px solid rgba\(0,0,0,\.08\)/gi, 'border-top:2px solid #111');
}

async function sendNoxEmail(
  to: string,
  subject: string,
  text: string,
  html: string,
  options: {
    headers?: Record<string, string>;
    messageId?: string;
  } = {}
) {
  const smtpUser = process.env.SMTP_USER;
  const transporter = await createMailTransporter();
  await transporter.sendMail({
    from: process.env.SMTP_FROM || `"NOX. Afterhours" <${smtpUser}>`,
    to,
    subject,
    text,
    html,
    ...options
  });
}

function customerDeletionNoticeId(uid?: string, email?: string) {
  const basis = String(email || uid || 'unknown').toLowerCase().trim();
  return crypto.createHash('sha256').update(basis).digest('hex');
}

async function sendCustomerDeletedEmailOnce(customer: { uid?: string; email?: string; name?: string }) {
  const email = String(customer.email || '').toLowerCase().trim();
  if (!email) {
    return { emailSent: false, skipped: true, reason: 'missing-email' };
  }

  const uid = String(customer.uid || '').trim();
  const noticeRef = db.collection('customerDeletionNotices').doc(customerDeletionNoticeId(uid, email));
  let shouldSend = false;

  await db.runTransaction(async (tx) => {
    const existingNotice = await tx.get(noticeRef);
    if (existingNotice.exists) return;

    shouldSend = true;
    tx.create(noticeRef, {
      uid,
      email,
      status: 'sending',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
  });

  if (!shouldSend) {
    return { emailSent: false, skipped: true, reason: 'already-sent' };
  }

  try {
    const displayName = String(customer.name || '').trim();
    const greeting = displayName ? `Hi ${displayName},` : 'Hi,';
    await sendNoxEmail(
      email,
      'Your NOX. Afterhours account was deleted',
      `NOX. Afterhours by The NOX Projects\n\n${greeting}\n\nYour NOX. Afterhours customer account has been deleted successfully. You can create a new account anytime if you choose to shop with us again.\n\nOrder records may be retained where required for tax, payment, fraud prevention, or customer support obligations.\n\nIf you did not request this deletion or believe this was a mistake, contact info@noxafterhours.com.\n\nYou've received this email because your NOX. Afterhours customer account was deleted.\nTerms & Conditions: ${getSitePageUrl('/terms-of-service')}\nPrivacy Policy: ${getSitePageUrl('/privacy-policy')}`,
      noxEmailShell('Account deleted successfully', `
        <p style="color:#cfcfcf;font-size:14px;line-height:1.7;margin:0 0 18px;">${escapeHtml(greeting)}</p>
        <p style="color:#cfcfcf;font-size:14px;line-height:1.7;margin:0 0 18px;">Your NOX. Afterhours customer account has been deleted successfully.</p>
        <div style="background:#0b0b0b;border:1px solid #252525;padding:18px;margin:20px 0;">
          <div style="color:#888;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Deleted account</div>
          <div style="color:#fff;font-weight:700;word-break:break-word;">${escapeHtml(email)}</div>
        </div>
        <p style="color:#888;font-size:13px;line-height:1.7;margin:0 0 12px;">You can create a new account anytime if you choose to shop with us again.</p>
        <p style="color:#888;font-size:13px;line-height:1.7;margin:0;">Order records may be retained where required for tax, payment, fraud prevention, or customer support obligations. If you did not request this deletion or believe this was a mistake, reply to this email or contact info@noxafterhours.com.</p>
      `, 'your NOX. Afterhours customer account was deleted')
    );

    await noticeRef.set({
      uid,
      email,
      status: 'sent',
      sentAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    return { emailSent: true, skipped: false };
  } catch (err: any) {
    await noticeRef.set({
      uid,
      email,
      status: 'failed',
      error: err.message || String(err),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    throw err;
  }
}

async function resolveCustomerDeleteTarget(customerId?: string, email?: string, deletedData?: any) {
  const cleanCustomerId = String(customerId || '').trim();
  let cleanEmail = String(email || deletedData?.email || deletedData?.customerEmail || '').toLowerCase().trim();
  let uid = cleanCustomerId && !cleanCustomerId.includes('@') ? cleanCustomerId : '';
  const name = String(deletedData?.name || deletedData?.customerName || '').trim();

  if (uid) {
    try {
      const userRecord = await admin.auth().getUser(uid);
      cleanEmail = cleanEmail || String(userRecord.email || '').toLowerCase().trim();
    } catch {
      // Firestore-only customer records may not have a matching Auth user.
    }
  }

  if (!uid && cleanEmail) {
    try {
      const userRecord = await admin.auth().getUserByEmail(cleanEmail);
      uid = userRecord.uid;
    } catch {
      // Firestore-only customer records may not have a matching Auth user.
    }
  }

  return { uid, email: cleanEmail, name };
}

async function deleteCustomerAccountCompletely(target: { uid?: string; email?: string; name?: string }) {
  const uid = String(target.uid || '').trim();
  const email = String(target.email || '').toLowerCase().trim();
  const cleanupTasks: Promise<unknown>[] = [];

  if (uid) {
    cleanupTasks.push(db.collection('customers').doc(uid).delete().catch(() => {}));
    cleanupTasks.push(admin.auth().deleteUser(uid).catch((err) => {
      if (err?.code !== 'auth/user-not-found') throw err;
    }));
  }

  if (email) {
    cleanupTasks.push(db.collection('customers').doc(email).delete().catch(() => {}));
    cleanupTasks.push(db.collection('email_verifications').doc(email).delete().catch(() => {}));
  }

  await Promise.all(cleanupTasks);
  const emailResult = await sendCustomerDeletedEmailOnce(target);
  return {
    success: true,
    uid,
    email,
    emailSent: emailResult.emailSent,
    emailSkipped: emailResult.skipped === true
  };
}

async function sendGiftCardEmail(card: { customerEmail: string; cardNumber: string; pin: string; expiresAt: string; amount: number; recipientName?: string; purchaserName?: string; gifted?: boolean }) {
  const greeting = card.recipientName ? `Hi ${escapeHtml(card.recipientName)},` : 'Your gift card is ready.';
  const intro = card.gifted && card.purchaserName
    ? `${escapeHtml(card.purchaserName)} sent you a NOX. Afterhours gift card for redemption at <strong>www.noxafterhours.com</strong>.`
    : 'Your gift card is ready for redemption at <strong>www.noxafterhours.com</strong>.';
  const title = card.gifted ? 'A NOX. Afterhours gift card for you' : 'Your NOX. Afterhours gift card';
  const displayCardNumber = formatGiftCardNumberForEmail(card.cardNumber);
  const displayPin = String(card.pin || '').trim();
  const displayValue = formatGiftCardValueForEmail(card.amount);
  const displayExpires = formatGiftCardExpiryForEmail(card.expiresAt);
  const html = noxGiftCardEmailShell(title, `
    <p style="font-size:16px;line-height:1.7;margin:0 0 8px;color:#111;"><strong>${greeting}</strong></p>
    <p style="font-size:16px;line-height:1.7;margin:0 0 20px;color:#111;">${intro}</p>
    <div style="background:#d7d7d5;padding:22px;border-radius:18px;border:2px solid #111;margin-bottom:20px;">
      <p style="margin:0 0 10px;font-size:13px;text-transform:uppercase;letter-spacing:.22em;color:#7e7b77;">Gift card details</p>
      <p style="margin:0 0 8px;font-size:18px;color:#111;"><strong>Card number:</strong> ${escapeHtml(displayCardNumber)}</p>
      <p style="margin:0 0 8px;font-size:18px;color:#111;"><strong>PIN:</strong> ${escapeHtml(displayPin)}</p>
      <p style="margin:0 0 8px;font-size:16px;color:#111;"><strong>Value:</strong> ${escapeHtml(displayValue)}</p>
      <p style="margin:0;font-size:14px;color:#444;"><strong>Expires:</strong> ${escapeHtml(displayExpires)}</p>
    </div>
    <p style="font-size:14px;line-height:1.7;margin:0 0 14px;color:#111;">This card is redeemable for merchandise at <strong><u>www.noxafterhours.com</u></strong>. It is non-refundable, cannot be exchanged for cash, and will not be replaced if lost or stolen.</p>
    <p style="margin:0;font-size:13px;line-height:1.7;color:#444;">Check your balance at <a href="https://www.noxafterhours.com/gift-card-balance" style="color:#111;text-decoration:underline;">www.noxafterhours.com/gift-card-balance</a>.</p>
  `);
  const text = [
    card.gifted && card.purchaserName
      ? `${card.purchaserName} sent you a NOX. Afterhours gift card.`
      : 'Your NOX. Afterhours gift card is ready.',
    '',
    `Card number: ${displayCardNumber}`,
    `PIN: ${displayPin}`,
    `Value: ${displayValue}`,
    `Expires: ${displayExpires}`,
    '',
    'This card is redeemable for merchandise at www.noxafterhours.com. It is non-refundable, cannot be exchanged for cash, and will not be replaced if lost or stolen. Check your balance at www.noxafterhours.com/gift-card-balance.'
  ].filter(Boolean).join('\n');
  await sendNoxEmail(card.customerEmail, title, text, html);
}

async function requireFirebaseUser(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!idToken) {
      return res.status(401).json({ error: 'Authentication is required.' });
    }
    (req as any).firebaseUser = await admin.auth().verifyIdToken(idToken);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired authentication.' });
  }
}

function getRootAdminEmails() {
  const configured = String(process.env.ADMIN_ROOT_EMAILS || process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(email => email.toLowerCase().trim())
    .filter(Boolean);

  if (configured.length) {
    return new Set(configured);
  }

  if (process.env.NODE_ENV === 'production') {
    console.error('ADMIN_ROOT_EMAILS is not configured. Root admin bootstrap is disabled.');
    return new Set<string>();
  }

  return new Set([
    'thenoxprojects@gmail.com',
    'tanmaymalik.ml@gmail.com'
  ]);
}

async function syncAdminClaims(uid: string, role: 'admin' | 'root') {
  try {
    const userRecord = await admin.auth().getUser(uid);
    const existingClaims = userRecord.customClaims || {};
    const nextClaims = {
      ...existingClaims,
      admin: true,
      rootAdmin: role === 'root'
    };

    if (existingClaims.admin !== nextClaims.admin || existingClaims.rootAdmin !== nextClaims.rootAdmin) {
      await admin.auth().setCustomUserClaims(uid, nextClaims);
    }
  } catch (err) {
    console.error('Failed to sync admin custom claims:', err);
  }
}

async function clearAdminClaims(uid: string) {
  try {
    const userRecord = await admin.auth().getUser(uid);
    const existingClaims = userRecord.customClaims || {};
    const { admin: _adminClaim, rootAdmin: _rootAdminClaim, ...nextClaims } = existingClaims;
    await admin.auth().setCustomUserClaims(uid, nextClaims);
  } catch (err) {
    console.error('Failed to clear admin custom claims:', err);
  }
}

async function resolveAdminSession(decoded: admin.auth.DecodedIdToken) {
  const email = String(decoded.email || '').toLowerCase().trim();
  const uid = String(decoded.uid || '');
  if (!email || !uid) return null;

  const isRoot = getRootAdminEmails().has(email);
  if (isRoot) {
    const adminRef = db.collection('adminUsers').doc(uid);
    const adminSnap = await adminRef.get();
    await db.collection('adminUsers').doc(uid).set({
      email,
      role: 'root',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      ...(adminSnap.exists ? {} : { createdAt: admin.firestore.FieldValue.serverTimestamp() })
    }, { merge: true });
    await syncAdminClaims(uid, 'root');
    return { uid, email, role: 'root' as const };
  }

  const adminByUid = await db.collection('adminUsers').doc(uid).get();
  if (adminByUid.exists) {
    const role = adminByUid.data()?.role === 'root' ? 'root' : 'admin';
    await syncAdminClaims(uid, role);
    return { uid, email, role };
  }

  const adminByEmail = await db.collection('adminUsers').where('email', '==', email).limit(1).get();
  if (!adminByEmail.empty) {
    const data = adminByEmail.docs[0].data();
    const role = data?.role === 'root' ? 'root' : 'admin';
    await db.collection('adminUsers').doc(uid).set({
      ...data,
      email,
      role,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    await syncAdminClaims(uid, role);
    return { uid, email, role };
  }

  return null;
}

async function requireAppCheck(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const token = String(req.headers['x-firebase-appcheck'] || '').trim();
    const appCheckConfigured = process.env.NODE_ENV === 'production' ||
      process.env.FIREBASE_APPCHECK_REQUIRED === 'true' ||
      Boolean(process.env.VITE_FIREBASE_APPCHECK_SITE_KEY);

    if (!appCheckConfigured) {
      return next();
    }

    if (!token) {
      return res.status(401).json({ error: 'App Check token is required.' });
    }

    await admin.appCheck().verifyToken(token);
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid App Check token.' });
  }
}

async function requireAdminUser(req: express.Request, res: express.Response, next: express.NextFunction) {
  await requireAppCheck(req, res, async () => {
    await requireFirebaseUser(req, res, async () => {
      const decoded = (req as any).firebaseUser;
      const session = await resolveAdminSession(decoded);
      if (session) {
        (req as any).adminSession = session;
        return next();
      }
      return res.status(403).json({ error: 'Admin access is required.' });
    });
  });
}

app.get('/api/admin/session', requireAdminUser, async (req, res) => {
  const session = (req as any).adminSession;
  res.json({
    admin: true,
    uid: session.uid,
    email: session.email,
    role: session.role
  });
});

app.post('/api/admin/site-mode', requireAdminUser, async (req, res) => {
  const session = (req as any).adminSession;
  const mode = String(req.body?.mode || '').trim();
  const allowedModes = new Set(['waitlist', 'restocking', 'ecommerce', 'issue']);

  if (!allowedModes.has(mode)) {
    return res.status(400).json({ error: 'Choose Waitlist, Restocking, Ecommerce, or Issue mode.' });
  }

  await db.collection('siteSettings').doc('main').set({
    waitlistMode: mode === 'waitlist',
    restockingMode: mode === 'restocking',
    ecommerceMode: mode === 'ecommerce',
    issueMode: mode === 'issue',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedBy: session.email
  }, { merge: true });

  return res.json({ success: true, mode });
});

app.post('/api/admin/gift-card-testing', requireAdminUser, async (req, res) => {
  const session = (req as any).adminSession;
  const enabled = req.body?.allowOneDollarGiftCard === true;

  await db.collection('siteSettings').doc('main').set({
    allowOneDollarGiftCard: enabled,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedBy: session.email
  }, { merge: true });

  return res.json({ success: true, allowOneDollarGiftCard: enabled });
});

app.post('/api/admin/users/:uid/revoke', requireAdminUser, async (req, res) => {
  const session = (req as any).adminSession;
  if (session.role !== 'root') {
    return res.status(403).json({ error: 'Root administrator access is required.' });
  }

  const uid = String(req.params.uid || '').trim();
  if (!uid) {
    return res.status(400).json({ error: 'Admin user id is required.' });
  }
  if (uid === session.uid) {
    return res.status(400).json({ error: 'Root administrators cannot revoke their own access.' });
  }

  const targetRef = db.collection('adminUsers').doc(uid);
  const targetSnap = await targetRef.get();
  if (targetSnap.data()?.role === 'root') {
    return res.status(400).json({ error: 'Root administrator access cannot be revoked here.' });
  }

  await targetRef.delete();
  await clearAdminClaims(uid);
  return res.json({ success: true });
});

function getPostHogApiHost() {
  const configured = String(process.env.POSTHOG_API_HOST || process.env.POSTHOG_HOST || process.env.VITE_POSTHOG_HOST || 'https://us.posthog.com').replace(/\/$/, '');
  return configured
    .replace('https://us.i.posthog.com', 'https://us.posthog.com')
    .replace('https://eu.i.posthog.com', 'https://eu.posthog.com');
}

function normalizePostHogDate(input: any, fallback: string) {
  const value = String(input || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
}

function formatSqlDateTime(date: string, endOfDay = false) {
  return `${date} ${endOfDay ? '23:59:59' : '00:00:00'}`;
}

async function runPostHogQuery(projectId: string, personalApiKey: string, query: string) {
  const response = await fetch(`${getPostHogApiHost()}/api/projects/${encodeURIComponent(projectId)}/query/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${personalApiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      query: {
        kind: 'HogQLQuery',
        query
      }
    })
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.detail || data?.error || data?.message || 'PostHog query failed.');
  }
  return data;
}

app.get('/api/admin/posthog/stats', requireAdminUser, async (req, res) => {
  try {
    const personalApiKey = String(process.env.POSTHOG_PERSONAL_API_KEY || process.env.POSTHOG_API_KEY || '').trim();
    const projectId = String(process.env.POSTHOG_PROJECT_ID || '').trim();
    if (!personalApiKey || !projectId) {
      return res.status(501).json({
        configured: false,
        error: 'POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID are required on the server.'
      });
    }

    const now = new Date();
    const defaultEnd = now.toISOString().slice(0, 10);
    const defaultStartDate = new Date(now);
    defaultStartDate.setDate(now.getDate() - 30);
    const defaultStart = defaultStartDate.toISOString().slice(0, 10);
    const startDate = normalizePostHogDate(req.query.startDate, defaultStart);
    const endDate = normalizePostHogDate(req.query.endDate, defaultEnd);
    const startSql = formatSqlDateTime(startDate);
    const endSql = formatSqlDateTime(endDate, true);
    const whereRange = `timestamp >= toDateTime('${startSql}') AND timestamp <= toDateTime('${endSql}')`;

    const [summary, daily, pages, cities, realtime] = await Promise.all([
      runPostHogQuery(projectId, personalApiKey, `
        SELECT
          countIf(event = '$pageview') AS pageviews,
          uniqIf(distinct_id, event = '$pageview') AS visitors,
          count() AS total_events,
          uniq(distinct_id) AS unique_users
        FROM events
        WHERE ${whereRange}
      `),
      runPostHogQuery(projectId, personalApiKey, `
        SELECT
          formatDateTime(timestamp, '%Y-%m-%d') AS date,
          countIf(event = '$pageview') AS pageviews,
          uniqIf(distinct_id, event = '$pageview') AS visitors,
          count() AS events
        FROM events
        WHERE ${whereRange}
        GROUP BY date
        ORDER BY date ASC
      `),
      runPostHogQuery(projectId, personalApiKey, `
        SELECT
          coalesce(nullIf(properties.$pathname, ''), nullIf(properties.$current_url, ''), 'Unknown') AS path,
          countIf(event = '$pageview') AS pageviews,
          uniqIf(distinct_id, event = '$pageview') AS visitors
        FROM events
        WHERE ${whereRange} AND event = '$pageview'
        GROUP BY path
        ORDER BY pageviews DESC
        LIMIT 10
      `),
      runPostHogQuery(projectId, personalApiKey, `
        SELECT
          coalesce(nullIf(properties.$geoip_city_name, ''), 'Unknown') AS city,
          coalesce(nullIf(properties.$geoip_country_name, ''), 'Unknown') AS country,
          countIf(event = '$pageview') AS pageviews,
          uniq(distinct_id) AS visitors
        FROM events
        WHERE ${whereRange} AND event = '$pageview'
        GROUP BY city, country
        ORDER BY visitors DESC, pageviews DESC
        LIMIT 100
      `),
      runPostHogQuery(projectId, personalApiKey, `
        SELECT
          uniq(distinct_id) AS active_users,
          countIf(event = '$pageview') AS pageviews,
          count() AS events
        FROM events
        WHERE timestamp >= now() - INTERVAL 30 MINUTE
      `)
    ]);

    const firstRow = (data: any) => data?.results?.[0] || [];
    const rows = (data: any) => data?.results || [];
    const summaryRow = firstRow(summary);
    const realtimeRow = firstRow(realtime);

    res.json({
      configured: true,
      startDate,
      endDate,
      fetchedAt: new Date().toISOString(),
      totals: {
        pageviews: Number(summaryRow[0] || 0),
        visitors: Number(summaryRow[1] || 0),
        events: Number(summaryRow[2] || 0),
        uniqueUsers: Number(summaryRow[3] || 0)
      },
      realtime: {
        activeUsers: Number(realtimeRow[0] || 0),
        pageviews: Number(realtimeRow[1] || 0),
        events: Number(realtimeRow[2] || 0)
      },
      daily: rows(daily).map((row: any[]) => ({
        date: String(row[0] || ''),
        pageviews: Number(row[1] || 0),
        visitors: Number(row[2] || 0),
        events: Number(row[3] || 0)
      })),
      pages: rows(pages).map((row: any[]) => ({
        path: String(row[0] || 'Unknown'),
        pageviews: Number(row[1] || 0),
        visitors: Number(row[2] || 0)
      })),
      cities: rows(cities).map((row: any[]) => ({
        city: String(row[0] || 'Unknown'),
        country: String(row[1] || 'Unknown'),
        pageviews: Number(row[2] || 0),
        visitors: Number(row[3] || 0)
      }))
    });
  } catch (err: any) {
    console.error('PostHog stats endpoint failed:', err);
    res.status(500).json({ configured: false, error: err.message || 'Failed to load PostHog stats.' });
  }
});

// API: Health Checker
app.get('/api/health', (_req, res) => {
  res.json({ status: 'healthy' });
});

const displayCurrencyCodes = ['USD', 'EUR', 'GBP', 'AUD', 'JPY', 'INR', 'MXN', 'BRL'];
let currencyRateCache: { expiresAt: number; payload: any } | null = null;

app.get('/api/currency/rates', rateLimit('currency-rates', 120, 15 * 60 * 1000), async (_req, res) => {
  try {
    const now = Date.now();
    if (currencyRateCache && currencyRateCache.expiresAt > now) {
      return res.json(currencyRateCache.payload);
    }

    const response = await fetch(`https://api.frankfurter.app/latest?from=CAD&to=${displayCurrencyCodes.join(',')}`, {
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) {
      throw new Error(`Currency rate provider returned ${response.status}`);
    }

    const data = await response.json();
    const rates = displayCurrencyCodes.reduce<Record<string, number>>((acc, code) => {
      const rate = Number(data?.rates?.[code]);
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error(`Missing ${code} exchange rate`);
      }
      acc[code] = rate;
      return acc;
    }, { CAD: 1 });

    const payload = {
      base: 'CAD',
      rates,
      date: data?.date || new Date().toISOString().slice(0, 10),
      provider: 'Frankfurter',
      cachedForSeconds: 600
    };

    currencyRateCache = {
      expiresAt: now + 10 * 60 * 1000,
      payload
    };

    res.json(payload);
  } catch (error: any) {
    console.error('Currency rates error:', error);
    res.status(503).json({ error: publicErrorMessage(error, 'Live currency rates are unavailable.') });
  }
});



// API: Send authentication code for email validation
app.post('/api/auth/send-code', requireAppCheck, rateLimit('auth-send-code', 5, 15 * 60 * 1000), async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Email address is required.' });
    }
    const cleanEmail = email.toLowerCase().trim();
    const code = generateOtpCode();

    // Store only a keyed digest. A Firestore read cannot reveal a usable code.
    await db.collection('email_verifications').doc(cleanEmail).set({
      email: cleanEmail,
      purpose: 'email_verification',
      codeHash: hashOtpCode(cleanEmail, 'email_verification', code),
      attemptCount: 0,
      expiresAt: admin.firestore.Timestamp.fromDate(new Date(Date.now() + OTP_TTL_MS)),
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    if (process.env.NODE_ENV !== 'production') {
      console.log(`[AUTH] Verification code generated for ${cleanEmail}: ${code}`);
    } else {
      console.log(`[AUTH] Verification code generated for ${cleanEmail}`);
    }

    // If SMTP credentials exist, send real email
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    let emailSent = false;
    let smtpError = null;

    if (smtpUser && smtpPass) {
      try {
        await sendNoxEmail(
          cleanEmail,
          `${code} is your NOX verification code`,
          `NOX. Afterhours by The NOX Projects\n\nYour one-time verification code is ${code}.\n\nThis code expires in 5 minutes. If you did not request it, you can ignore this email.\n\nYou've received this email because you requested a verification code to create or access a NOX. Afterhours customer account.\nTerms & Conditions: ${getSitePageUrl('/terms-of-service')}\nPrivacy Policy: ${getSitePageUrl('/privacy-policy')}`,
          noxEmailShell('Your verification code', `
            <p style="color:#cfcfcf;font-size:14px;line-height:1.7;margin:0 0 18px;">Use this one-time code to finish creating your NOX. Afterhours customer account.</p>
            <div style="background:#0b0b0b;border:1px solid #252525;text-align:center;padding:24px;margin:24px 0;font-size:34px;font-weight:700;letter-spacing:.28em;color:#fff;">${code}</div>
            <p style="color:#888;font-size:13px;line-height:1.7;margin:0;">This code expires in 5 minutes. If you did not request it, you can safely ignore this email.</p>
          `, 'you requested a verification code to create or access a NOX. Afterhours customer account')
        );
        emailSent = true;
        console.log(`[AUTH] Real email successfully delivered to ${cleanEmail}`);
      } catch (err: any) {
        console.error('[AUTH] Failed to send real email via SMTP:', err);
        smtpError = err.message;
      }
    }

    // In development mode or when SMTP is not configured, we return the code to simplify building/previewing.
    const isDev = process.env.NODE_ENV !== 'production';

    if (!isDev && (!smtpUser || !smtpPass)) {
      return res.status(500).json({
        error: 'SMTP is not configured. Add SMTP_USER and SMTP_PASS in Hostinger environment variables.'
      });
    }

    if (!isDev && !emailSent) {
      return res.status(500).json({
        error: 'SMTP failed to send verification email.'
      });
    }

    res.json({
      success: true,
      emailSent,
      smtpError,
      devMode: isDev,
      code: isDev ? code : undefined,
      message: emailSent 
        ? 'Verification email transmitted successfully.' 
        : 'Verification code generated.'
    });

  } catch (err: any) {
    console.error('Send code error:', err);
    res.status(500).json({ error: publicErrorMessage(err) });
  }
});

// API: Verify authentication code
app.post('/api/auth/verify-code', requireAppCheck, rateLimit('auth-verify-code', 10, 15 * 60 * 1000), async (req, res) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ error: 'Email and verification code are required.' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const docRef = db.collection('email_verifications').doc(cleanEmail);
    const result = await consumeOtp(docRef, cleanEmail, 'email_verification', code.trim());
    if (result === 'expired') {
      return res.status(400).json({ error: 'This verification code is expired. Request a new one.' });
    }
    if (result === 'locked') {
      return res.status(429).json({ error: 'Too many incorrect attempts. Request a new code.' });
    }
    if (result !== 'valid') {
      return res.status(400).json({ error: 'The verification code entered is incorrect.' });
    }

    console.log(`[AUTH] Email verification successful for ${cleanEmail}`);
    res.json({ success: true, message: 'Email address successfully verified.' });

  } catch (err: any) {
    console.error('Verify code error:', err);
    res.status(500).json({ error: publicErrorMessage(err) });
  }
});

const xmlEscape = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

const sitemapUrl = (loc: string, changefreq: string, priority: string, lastmod?: string) => `  <url>
    <loc>${xmlEscape(loc)}</loc>
    ${lastmod ? `<lastmod>${xmlEscape(lastmod)}</lastmod>` : ''}
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`;

const ecommerceSitemapUrls = [
  sitemapUrl('https://www.noxafterhours.com/', 'daily', '1.0'),
  sitemapUrl('https://www.noxafterhours.com/shop', 'daily', '0.9'),
  sitemapUrl('https://www.noxafterhours.com/collections', 'weekly', '0.8'),
  sitemapUrl('https://www.noxafterhours.com/sale', 'daily', '0.8'),
  sitemapUrl('https://www.noxafterhours.com/faq', 'monthly', '0.6'),
  sitemapUrl('https://www.noxafterhours.com/contact', 'monthly', '0.6'),
  sitemapUrl('https://www.noxafterhours.com/gift-cards', 'monthly', '0.6'),
  sitemapUrl('https://www.noxafterhours.com/shipping-policy', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/refund-policy', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/privacy-policy', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/terms-of-service', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/cookie-notice', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/llms.txt', 'monthly', '0.3'),
  sitemapUrl('https://www.noxafterhours.com/llm-full.txt', 'monthly', '0.3'),
  sitemapUrl('https://www.noxafterhours.com/markdown.md', 'monthly', '0.3')
];

const fallbackCategorySlugs = ['hoodies', 't-shirts', 'pants', 'activewear', 'accessories'];
async function buildSitemapXml() {
  const categorySlugs = new Set(fallbackCategorySlugs);
  const collectionUrls = new Map<string, string>();
  const productUrls = new Map<string, string>();
  let activeMode: 'waitlist' | 'restock' | 'issue' | null = null;

  try {
    const settingsSnap = await db.collection('siteSettings').doc('main').get();
    const settings = settingsSnap.data() || {};
    activeMode = settings.ecommerceMode
      ? null
      : settings.issueMode
      ? 'issue'
      : settings.restockingMode
        ? 'restock'
        : settings.waitlistMode
          ? 'waitlist'
          : null;
  } catch (error) {
    console.warn('Could not load site mode for sitemap; using ecommerce routes.', error);
  }

  if (activeMode) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
</urlset>`;
  }

  try {
    const snap = await db.collection('categories').get();
    snap.forEach(doc => {
      const category = doc.data();
      if (category.status !== 'inactive' && category.slug) categorySlugs.add(String(category.slug));
    });
  } catch (error) {
    console.warn('Could not load categories for sitemap; using fallback categories.', error);
  }

  try {
    const snap = await db.collection('collections').get();
    snap.forEach(doc => {
      const collection = doc.data();
      if (collection.status === 'inactive') return;
      const slug = String(collection.slug || doc.id);
      const loc = `https://www.noxafterhours.com/collections/${encodeURIComponent(slug)}`;
      collectionUrls.set(loc, sitemapUrl(loc, 'weekly', '0.75'));
    });
  } catch (error) {
    console.warn('Could not load collections for sitemap.', error);
  }

  try {
    const snap = await db.collection('products').get();
    snap.forEach(doc => {
      const product = doc.data();
      if (product.status === 'inactive') return;
      const slug = String(product.slug || doc.id);
      const updatedAt = product.updatedAt?.toDate?.()?.toISOString?.();
      const loc = `https://www.noxafterhours.com/product/${encodeURIComponent(slug)}`;
      const entry = sitemapUrl(loc, 'weekly', '0.85', updatedAt);
      const existing = productUrls.get(loc);
      if (!existing || (updatedAt && !existing.includes('<lastmod>'))) productUrls.set(loc, entry);
    });
  } catch (error) {
    console.warn('Could not load products for sitemap.', error);
  }

  const categoryUrls = Array.from(categorySlugs)
    .sort()
    .map(slug => sitemapUrl(`https://www.noxafterhours.com/category/${slug}`, 'weekly', '0.7'));

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...ecommerceSitemapUrls, ...categoryUrls, ...Array.from(collectionUrls.values()).sort(), ...Array.from(productUrls.values()).sort()].join('\n')}
</urlset>`;
}

// API: Sitemap Agent
app.get('/sitemap.xml', async (_req, res) => {
  try {
    res.header('Content-Type', 'application/xml');
    res.header('Cache-Control', 'no-store, max-age=0');
    res.send(await buildSitemapXml());
  } catch (error) {
    console.error('Static sitemap serving error:', error);
    res.status(500).send('Error serving sitemap');
  }
});

// API: Validate coupon code from Firestore
app.post('/api/checkout/validate-discount', requireAppCheck, rateLimit('checkout-discount', 30, 15 * 60 * 1000), async (req, res) => {
  try {
    const { code, items, promoCode, customerInfo = {} } = req.body;
    if (!code) {
      return res.status(400).json({ error: 'Promo code is required.' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty. Add an item before applying a code.' });
    }

    const validation = await validateCartItems(items);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.reason });
    }
    let promoDiscount = 0;
    const cleanPromoCode = String(promoCode || '').trim();
    if (cleanPromoCode) {
      const promoResult = await validateDiscountCode(cleanPromoCode, validation.subtotal);
      if (!promoResult.valid || promoResult.codeType === 'gift_credit') {
        return res.status(400).json({ error: promoResult.reason || 'Promo code is invalid.' });
      }
      promoDiscount = Number(promoResult.discount || 0);
    }

    const shippingTotal = calculateShippingTotal(validation.items, String(customerInfo?.country || ''));
    const taxInfo = getCanadianClothingTaxRateAndLabel(
      String(customerInfo?.state || ''),
      String(customerInfo?.country || '')
    );
    const taxTotal = customerInfo?.state && customerInfo?.country
      ? Math.round(Math.max(0, validation.subtotal - promoDiscount + shippingTotal) * taxInfo.rate * 100) / 100
      : 0;
    const totalBeforeGift = Math.round(Math.max(0, validation.subtotal - promoDiscount + shippingTotal + taxTotal) * 100) / 100;
    const valResult = await validateDiscountCode(code, validation.subtotal, totalBeforeGift);
    if (!valResult.valid) {
      return res.status(400).json({ error: valResult.reason });
    }

    res.json({
      valid: true,
      discount: valResult.discount,
      type: valResult.type,
      value: valResult.value,
      code: valResult.code,
      codeType: valResult.codeType
    });
  } catch (error: any) {
    res.status(500).json({ error: publicErrorMessage(error) });
  }
});

app.post('/api/account/return-request', requireAppCheck, rateLimit('account-return-request', 10, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const uid = String(decoded.uid || '');
    const email = String(decoded.email || '').toLowerCase().trim();
    const orderId = String(req.body?.orderId || '').trim();
    const itemIndex = Number(req.body?.itemIndex);
    const requestType = String(req.body?.requestType || 'return').trim();
    const reason = String(req.body?.reason || '').trim();

    if (!uid || !email) {
      return res.status(401).json({ error: 'A signed-in customer account is required.' });
    }
    if (!orderId || !Number.isInteger(itemIndex) || itemIndex < 0) {
      return res.status(400).json({ error: 'Select the item you want help with.' });
    }
    if (!['return', 'exchange'].includes(requestType)) {
      return res.status(400).json({ error: 'Choose return or exchange.' });
    }
    if (!reason || reason.length > 2000) {
      return res.status(400).json({ error: 'Add a reason under 2000 characters.' });
    }

    const orderSnap = await db.collection('orders').doc(orderId).get();
    const order = orderSnap.data() || {};
    if (!orderSnap.exists || order.customerId !== uid) {
      return res.status(404).json({ error: 'Order was not found for this account.' });
    }

    const orderItems = Array.isArray(order.items) ? order.items : [];
    const selectedItem = orderItems[itemIndex];
    if (!selectedItem) {
      return res.status(400).json({ error: 'Selected item is no longer available on this order.' });
    }

    const requestRef = await db.collection('returnRequests').add({
      orderId,
      orderNumber: String(order.orderNumber || ''),
      customerId: uid,
      customerEmail: email,
      requestType,
      reason,
      itemIndex,
      productId: String(selectedItem.productId || selectedItem.id || selectedItem.product?.id || ''),
      productName: String(selectedItem.name || 'NOX. Afterhours Piece').slice(0, 200),
      size: String(selectedItem.size || 'OS').slice(0, 64),
      color: String(selectedItem.color || 'Default').slice(0, 64),
      quantity: Math.max(1, Number(selectedItem.quantity || 1)),
      image: String(selectedItem.image || selectedItem.imageUrl || selectedItem.images?.[0] || '').slice(0, 2000),
      status: 'requested',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({ success: true, requestId: requestRef.id });
  } catch (err: any) {
    console.error('Return request error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Could not submit the request. Please try again.') });
  }
});

app.post('/api/account/send-delete-code', requireAppCheck, rateLimit('account-delete-code', 3, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const email = String(decoded.email || '').toLowerCase().trim();
    const uid = String(decoded.uid || '');
    if (!email || !uid) {
      return res.status(400).json({ error: 'A signed-in customer account is required.' });
    }

    const code = generateOtpCode();
    await db.collection('account_delete_codes').doc(uid).set({
      uid,
      email,
      purpose: 'account_deletion',
      codeHash: hashOtpCode(uid, 'account_deletion', code),
      attemptCount: 0,
      expiresAt: admin.firestore.Timestamp.fromDate(new Date(Date.now() + OTP_TTL_MS)),
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    await sendNoxEmail(
      email,
      `${code} is your NOX account deletion code`,
      `NOX. Afterhours by The NOX Projects\n\nYour account deletion verification code is ${code}.\n\nThis code expires in 5 minutes. If you did not request account deletion, contact info@noxafterhours.com immediately.\n\nYou've received this email because you requested to delete your NOX. Afterhours customer account.\nTerms & Conditions: ${getSitePageUrl('/terms-of-service')}\nPrivacy Policy: ${getSitePageUrl('/privacy-policy')}`,
      noxEmailShell('Confirm account deletion', `
        <p style="color:#cfcfcf;font-size:14px;line-height:1.7;margin:0 0 18px;">We received a request to delete your NOX. Afterhours customer account. Enter this code on the account page to confirm the deletion.</p>
        <div style="background:#0b0b0b;border:1px solid #3b1111;text-align:center;padding:24px;margin:24px 0;font-size:34px;font-weight:700;letter-spacing:.28em;color:#fff;">${code}</div>
        <p style="color:#aaa;font-size:13px;line-height:1.7;margin:0 0 10px;">This one-time code expires in 5 minutes.</p>
        <p style="color:#d99;font-size:13px;line-height:1.7;margin:0;">This action deletes your customer profile and login account. Order records may be retained where required for tax, fraud prevention, chargeback, or legal reasons.</p>
      `, 'you requested to delete your NOX. Afterhours customer account')
    );

    res.json({ success: true });
  } catch (err: any) {
    console.error('Account deletion code error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to send account deletion code.') });
  }
});

app.post('/api/account/delete', requireAppCheck, rateLimit('account-delete', 5, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const uid = String(decoded.uid || '');
    const email = String(decoded.email || '').toLowerCase().trim();
    const code = String(req.body?.code || '').trim();
    if (!uid || !email || !code) {
      return res.status(400).json({ error: 'Verification code is required.' });
    }

    const codeRef = db.collection('account_delete_codes').doc(uid);
    const result = await consumeOtp(codeRef, uid, 'account_deletion', code);
    if (result === 'expired') {
      return res.status(400).json({ error: 'This account deletion code is expired. Request a new one.' });
    }
    if (result === 'locked') {
      return res.status(429).json({ error: 'Too many incorrect attempts. Request a new code.' });
    }
    if (result !== 'valid') {
      return res.status(400).json({ error: 'Invalid account deletion code.' });
    }
    await db.collection('customers').doc(uid).delete().catch(() => {});
    await db.collection('customers').doc(email).delete().catch(() => {});
    await admin.auth().deleteUser(uid);

    res.json({ success: true });
  } catch (err: any) {
    console.error('Account deletion error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to delete account.') });
  }
});

app.post('/api/gift-card/balance', requireAppCheck, rateLimit('gift-card-balance', 10, 15 * 60 * 1000), async (req, res) => {
  try {
    const cardNumber = normalizeGiftCardNumber(req.body?.cardNumber || req.body?.code || '');
    const pin = normalizeGiftCardPin(req.body?.pin || '');
    if (!cardNumber || !pin) {
      return res.status(400).json({ error: 'Gift card number and PIN are required.' });
    }

    const snap = await db.collection('giftCredits').doc(cardNumber).get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Gift card was not found.' });
    }

    const card = snap.data() || {};
    if (!verifyGiftCardPin(pin, String(card.pinHash || ''))) {
      return res.status(403).json({ error: 'Gift card PIN is incorrect.' });
    }

    const status = getGiftCardRuntimeStatus(card);
    res.json({
      success: true,
      cardLast4: String(card.cardLast4 || cardNumber.slice(-4)),
      balance: Number(card.balance || 0),
      initialValue: Number(card.initialValue || 0),
      status,
      expiresAt: card.expiresAt || ''
    });
  } catch (err: any) {
    console.error('Gift card balance error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to check gift card balance.') });
  }
});

app.post('/api/gift-card/create-payment-intent', requireAppCheck, rateLimit('gift-card-create-payment-intent', 10, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const amount = Math.round(Number(req.body?.amount || 0) * 100) / 100;
    const buyerName = String(req.body?.buyerName || '').trim();
    const buyerEmail = String(decoded.email || '').toLowerCase().trim();
    const deliveryMode = String(req.body?.deliveryMode || 'self') === 'gift' ? 'gift' : 'self';
    const recipientName = String(req.body?.recipientName || buyerName).trim();
    const recipientEmail = String(req.body?.recipientEmail || buyerEmail).toLowerCase().trim();
    const settingsSnap = await db.collection('siteSettings').doc('main').get();
    const allowOneDollarGiftCard = settingsSnap.data()?.allowOneDollarGiftCard === true;
    const minimumGiftCardAmount = allowOneDollarGiftCard ? 1 : 25;

    if (!Number.isFinite(amount) || amount < minimumGiftCardAmount || amount > 1000) {
      return res.status(400).json({ error: `Gift card amount must be between $${minimumGiftCardAmount} and $1,000 CAD.` });
    }
    if (!decoded.uid || !isValidEmail(buyerEmail)) {
      return res.status(401).json({ error: 'Please create an account or sign in before buying a gift card.' });
    }
    if (!buyerName) {
      return res.status(400).json({ error: 'Buyer name is required.' });
    }
    if (deliveryMode === 'gift' && (!recipientName || !isValidEmail(recipientEmail))) {
      return res.status(400).json({ error: 'Recipient name and a valid recipient email are required.' });
    }

    const stripe = getStripe();
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amount * 100),
      currency: 'cad',
      automatic_payment_methods: { enabled: true },
      receipt_email: buyerEmail,
      description: 'NOX. Afterhours digital gift card',
      metadata: {
        noxCheckoutType: 'gift_card_purchase',
        customerId: decoded.uid,
        amount: amount.toString(),
        buyerName,
        buyerEmail,
        deliveryMode,
        recipientName,
        recipientEmail
      }
    });

    await db.collection('pendingGiftCardPurchases').doc(paymentIntent.id).set({
      paymentIntentId: paymentIntent.id,
      customerId: decoded.uid,
      amount,
      buyerName,
      buyerEmail,
      deliveryMode,
      recipientName,
      recipientEmail,
      status: 'pending',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({
      success: true,
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id
    });
  } catch (err: any) {
    console.error('Gift card PaymentIntent creation error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to start gift card checkout.') });
  }
});

app.post('/api/gift-card/verify-payment-intent', requireAppCheck, rateLimit('gift-card-verify-payment-intent', 15, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const paymentIntentId = String(req.body?.paymentIntentId || '').trim();
    if (!paymentIntentId) {
      return res.status(400).json({ error: 'Payment reference is required.' });
    }

    const stripe = getStripe();
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
    const pendingSnap = await db.collection('pendingGiftCardPurchases').doc(paymentIntentId).get();
    const pending = pendingSnap.data() || {};
    const paymentCustomerId = String(paymentIntent.metadata?.customerId || pending.customerId || '');
    if (!pendingSnap.exists || (paymentCustomerId && paymentCustomerId !== decoded.uid)) {
      return res.status(403).json({ error: 'This gift card payment does not belong to the signed-in account.' });
    }
    if (paymentIntent.status !== 'succeeded') {
      return res.status(400).json({ error: `Payment is not completed. Payment status: ${paymentIntent.status}` });
    }

    const card = await finalizeGiftCardPaymentIntent(paymentIntent);
    res.json({
      success: true,
      sentToOther: card.deliveryMode === 'gift',
      recipientEmail: card.recipientEmail,
      cardLast4: card.cardLast4
    });
  } catch (err: any) {
    console.error('Gift card PaymentIntent verification error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to finalize gift card purchase.') });
  }
});

app.post('/api/checkout/create-payment-intent', requireAppCheck, rateLimit('checkout-create-payment-intent', 15, 15 * 60 * 1000), async (req, res) => {
  try {
    const { items, promoCode, giftCardCode, discountCode } = req.body;
    const customerInfo = { ...(req.body.customerInfo || {}) };
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';

    if (!idToken) {
      return res.status(401).json({ error: 'Please create an account or sign in before checkout.' });
    }

    const decodedToken = await admin.auth().verifyIdToken(idToken);
    if (!decodedToken.uid || !decodedToken.email) {
      return res.status(401).json({ error: 'A verified customer account is required before checkout.' });
    }

    customerInfo.email = String(decodedToken.email).toLowerCase().trim();

    if (customerInfo.legalAccepted !== true) {
      return res.status(400).json({ error: 'Checkout requires agreement to the Terms of Service and Privacy Policy of The NOX Projects.' });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty. Checkout requires items.' });
    }

    const validation = await validateCartItems(items);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.reason });
    }
    const hasPreorderItems = validation.items.some(item => item.preorder === true);

    const activePromoCode = String(promoCode || discountCode || '').trim() || null;
    const activeGiftCardCode = String(giftCardCode || '').trim() || null;

    let promoDiscount = 0;
    let giftCardDiscount = 0;
    let discountCodeType = '';

    const shippingTotal = calculateShippingTotal(validation.items, String(customerInfo?.country || ''));
    if (activePromoCode) {
      const discountVal = await validateDiscountCode(activePromoCode, validation.subtotal);
      if (!discountVal.valid) {
        return res.status(400).json({ error: discountVal.reason });
      }
      if (discountVal.codeType === 'gift_credit') {
        return res.status(400).json({ error: 'Enter gift cards in the gift card payment section, not the promo field.' });
      }
      promoDiscount = discountVal.discount || 0;
      discountCodeType = String(discountVal.codeType || 'discount');
    }

    const taxInfo = getCanadianClothingTaxRateAndLabel(customerInfo?.state, customerInfo?.country);
    const taxableBase = Math.max(0, validation.subtotal - promoDiscount + shippingTotal);
    const taxTotal = Math.round(taxableBase * taxInfo.rate * 100) / 100;
    const totalAfterPromo = Math.round((taxableBase + taxTotal) * 100) / 100;

    if (activeGiftCardCode) {
      const giftResult = await validateDiscountCode(activeGiftCardCode, validation.subtotal, totalAfterPromo);
      if (!giftResult.valid) {
        return res.status(400).json({ error: giftResult.reason });
      }
      giftCardDiscount = giftResult.discount || 0;
      discountCodeType = String(giftResult.codeType || 'gift_credit');
    }

    const amountDue = Math.round(Math.max(0, totalAfterPromo - giftCardDiscount) * 100) / 100;

    if (amountDue <= 0) {
      return res.status(400).json({ error: 'Gift card covers the full order total. Complete checkout using gift card payment only.' });
    }

    const stripe = getStripe();
    const shippingAddress = {
      addressLine1: customerInfo?.addressLine1 || '',
      addressLine2: customerInfo?.addressLine2 || '',
      city: customerInfo?.city || '',
      state: customerInfo?.state || '',
      postalCode: customerInfo?.postalCode || '',
      country: customerInfo?.country || ''
    };

    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amountDue * 100),
      currency: 'cad',
      automatic_payment_methods: { enabled: true },
      receipt_email: customerInfo.email,
      description: 'NOX. Afterhours clothing order',
      metadata: {
        noxCheckoutType: 'payment_element',
        customerEmail: customerInfo.email,
        subtotal: validation.subtotal.toString(),
        discountTotal: String((promoDiscount || 0) + (giftCardDiscount || 0)),
        shippingTotal: shippingTotal.toString(),
        taxTotal: taxTotal.toString(),
        total: amountDue.toString(),
        hasPreorderItems: String(hasPreorderItems),
        promoCode: activePromoCode || '',
        giftCardCode: activeGiftCardCode || ''
      },
      shipping: {
        name: customerInfo?.name || 'NOX Customer',
        phone: customerInfo?.phone || undefined,
        address: {
          line1: shippingAddress.addressLine1,
          line2: shippingAddress.addressLine2 || undefined,
          city: shippingAddress.city,
          state: shippingAddress.state,
          postal_code: shippingAddress.postalCode,
          country: normalizeStripeCountryCode(shippingAddress.country)
        }
      }
    });

    await db.collection('pendingCheckouts').doc(paymentIntent.id).set({
      paymentIntentId: paymentIntent.id,
      customerId: decodedToken.uid,
      customerName: customerInfo?.name || 'NOX Customer',
      customerEmail: customerInfo.email,
      customerPhone: customerInfo?.phone || '',
      shippingAddress,
      billingAddress: shippingAddress,
      items: validation.items,
      hasPreorderItems,
      subtotal: validation.subtotal,
      discountCode: activeGiftCardCode || activePromoCode || '',
      discountCodeType,
      discountTotal: (promoDiscount || 0) + (giftCardDiscount || 0),
      promoDiscount,
      giftCardDiscount,
      shippingTotal,
      taxTotal,
      taxLabel: taxInfo.label,
      promoCode: activePromoCode || '',
      giftCardCode: activeGiftCardCode || '',
      emailConsent: customerInfo.emailConsent === true,
      total: amountDue,
      currency: 'CAD',
      status: 'pending',
      expiresAt: admin.firestore.Timestamp.fromDate(new Date(Date.now() + CHECKOUT_PENDING_MAX_AGE_MS)),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      totals: {
        subtotal: validation.subtotal,
        discountTotal: (promoDiscount || 0) + (giftCardDiscount || 0),
        promoDiscount,
        giftCardDiscount,
        shippingTotal,
        taxTotal,
        taxLabel: taxInfo.label,
        total: amountDue
      }
    });
  } catch (error: any) {
    console.error('PaymentIntent creation error:', error);
    res.status(500).json({ error: publicErrorMessage(error, 'Failed to initialize embedded payment.') });
  }
});

app.post('/api/checkout/redeem-gift-card', requireAppCheck, rateLimit('checkout-redeem-gift-card', 15, 15 * 60 * 1000), async (req, res) => {
  try {
    const { items, giftCardCode, promoCode, discountCode, customerInfo } = req.body;
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';

    if (!idToken) {
      return res.status(401).json({ error: 'Please create an account or sign in before checkout.' });
    }

    const decodedToken = await admin.auth().verifyIdToken(idToken);
    if (!decodedToken.uid || !decodedToken.email) {
      return res.status(401).json({ error: 'A verified customer account is required before checkout.' });
    }

    const info = { ...(customerInfo || {}) };
    info.email = String(decodedToken.email).toLowerCase().trim();

    if (info.legalAccepted !== true) {
      return res.status(400).json({ error: 'Checkout requires agreement to the Terms of Service and Privacy Policy of The NOX Projects.' });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty. Checkout requires items.' });
    }

    const validation = await validateCartItems(items);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.reason });
    }
    const hasPreorderItems = validation.items.some(item => item.preorder === true);

    const activePromoCode = String(promoCode || discountCode || '').trim() || null;
    let promoDiscount = 0;
    if (activePromoCode) {
      const discountVal = await validateDiscountCode(activePromoCode, validation.subtotal);
      if (!discountVal.valid) {
        return res.status(400).json({ error: discountVal.reason });
      }
      if (discountVal.codeType === 'gift_credit') {
        return res.status(400).json({ error: 'Enter gift cards in the gift card payment section, not the promo field.' });
      }
      promoDiscount = discountVal.discount || 0;
    }

    const shippingTotal = calculateShippingTotal(validation.items, String(info?.country || ''));
    const taxInfo = getCanadianClothingTaxRateAndLabel(info?.state, info?.country);
    const taxableBase = Math.max(0, validation.subtotal - promoDiscount + shippingTotal);
    const taxTotal = Math.round(taxableBase * taxInfo.rate * 100) / 100;
    const totalBeforeGift = Math.round((taxableBase + taxTotal) * 100) / 100;

    const giftResult = await validateDiscountCode(String(giftCardCode || ''), validation.subtotal, totalBeforeGift);
    if (!giftResult.valid || giftResult.codeType !== 'gift_credit') {
      return res.status(400).json({ error: giftResult.reason || 'Gift card checkout could not be completed.' });
    }

    const giftCardDiscount = giftResult.discount || 0;
    if (giftCardDiscount < totalBeforeGift) {
      return res.status(400).json({ error: 'Gift card balance is not sufficient to cover the full order total. Use Stripe plus gift card payment instead.' });
    }

    const orderNumber = await generateUniqueOrderNumber();
    const orderRef = db.collection('orders').doc();
    const promoUsageSnap = activePromoCode ? await getDiscountSnapshotByCode(activePromoCode) : null;
    if (activePromoCode && !promoUsageSnap?.exists) {
      return res.status(400).json({ error: 'Promo code is invalid.' });
    }
    const promoUsageRef = promoUsageSnap?.exists ? promoUsageSnap.ref : null;

    const orderData = {
      orderNumber,
      stripeSessionId: '',
      stripePaymentIntentId: '',
      paymentMethod: 'gift_card',
      customerId: decodedToken.uid,
      customerName: info.name || 'NOX Customer',
      customerEmail: info.email,
      customerPhone: info.phone || '',
      shippingAddress: {
        addressLine1: info.addressLine1 || '',
        addressLine2: info.addressLine2 || '',
        city: info.city || '',
        state: info.state || '',
        postalCode: info.postalCode || '',
        country: info.country || ''
      },
      billingAddress: {
        addressLine1: info.addressLine1 || '',
        addressLine2: info.addressLine2 || '',
        city: info.city || '',
        state: info.state || '',
        postalCode: info.postalCode || '',
        country: info.country || ''
      },
      items: validation.items,
      hasPreorderItems,
      subtotal: validation.subtotal,
      discountCode: String(giftCardCode || ''),
      discountCodeType: 'gift_credit',
      discountTotal: promoDiscount + giftCardDiscount,
      promoCode: activePromoCode || '',
      promoDiscount,
      giftCardCode: String(giftCardCode || ''),
      giftCardDiscount,
      shippingTotal,
      taxTotal,
      total: 0,
      currency: 'CAD',
      paymentStatus: 'paid',
      fulfillmentStatus: 'unfulfilled',
      amountRefunded: 0,
      refundableAmount: 0,
      statusTimeline: [
        { status: 'placed', label: 'Order placed', at: admin.firestore.Timestamp.now() },
        { status: 'paid', label: 'Gift card payment confirmed', at: admin.firestore.Timestamp.now() }
      ],
      emailConsent: info.emailConsent === true,
      confirmationEmailSent: false,
      confirmationEmailError: '',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    await db.runTransaction(async (tx) => {
      const currentSubtotal = await validateCheckoutItemsForFulfillment(tx, validation.items);
      assertMoneyClose(currentSubtotal, validation.subtotal, 'Cart subtotal');
      const giftRedemption = await getGiftCardRedemptionInTransaction(tx, giftCardCode, giftCardDiscount);
      if (promoUsageRef) {
        await assertDiscountUsableInTransaction(tx, promoUsageRef);
      }

      for (const item of validation.items) {
        if (item.preorder === true) continue;
        const productRef = db.collection('products').doc(item.productId);
        tx.update(productRef, {
          inventory: admin.firestore.FieldValue.increment(-item.quantity),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
      }

      tx.update(giftRedemption.creditRef, {
        balance: giftRedemption.nextBalance,
        lastUsedOrderNumber: orderNumber,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      if (promoUsageRef) {
        tx.update(promoUsageRef, {
          usageCount: admin.firestore.FieldValue.increment(1),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
      }
      tx.set(orderRef, orderData);
    });

    await syncCustomerAfterOrder(orderData).catch((err) => console.error('Customer profile synchronization failed:', err));

    await sendOrderConfirmationEmail(orderData);

    res.json({ success: true, orderNumber });
  } catch (error: any) {
    console.error('Gift card checkout error:', error);
    res.status(500).json({ error: publicErrorMessage(error, 'Gift card checkout failed.') });
  }
});

app.post('/api/account/password-changed', requireAppCheck, rateLimit('account-password-changed', 5, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const email = String(decoded.email || '').toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ error: 'A signed-in customer account is required.' });
    }

    await sendNoxEmail(
      email,
      'Your NOX. Afterhours password was changed',
      `NOX. Afterhours by The NOX Projects\n\nYour customer account password was changed successfully.\n\nIf you made this change, no action is needed. If this was not you, contact info@noxafterhours.com immediately.\n\nYou've received this email because the password on your NOX. Afterhours customer account was changed.\nTerms & Conditions: ${getSitePageUrl('/terms-of-service')}\nPrivacy Policy: ${getSitePageUrl('/privacy-policy')}`,
      noxEmailShell('Password changed', `
        <p style="color:#cfcfcf;font-size:14px;line-height:1.7;margin:0 0 18px;">Your NOX. Afterhours customer account password was changed successfully.</p>
        <div style="background:#0b0b0b;border:1px solid #252525;padding:18px;margin:20px 0;">
          <div style="color:#888;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Account</div>
          <div style="color:#fff;font-weight:700;word-break:break-word;">${escapeHtml(email)}</div>
        </div>
        <p style="color:#888;font-size:13px;line-height:1.7;margin:0;">If you made this change, no action is needed. If this was not you, reply to this email or contact info@noxafterhours.com immediately.</p>
      `, 'the password on your NOX. Afterhours customer account was changed')
    );

    res.json({ success: true });
  } catch (err: any) {
    console.error('Password changed email error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to send password change confirmation.') });
  }
});

app.post('/api/admin/customers/delete', requireAdminUser, async (req, res) => {
  try {
    const customerId = String(req.body?.customerId || '').trim();
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!customerId && !email) {
      return res.status(400).json({ error: 'Customer id or email is required.' });
    }

    let existingCustomerData: any = null;
    if (customerId) {
      const snap = await db.collection('customers').doc(customerId).get().catch(() => null);
      existingCustomerData = snap?.exists ? snap.data() : existingCustomerData;
    }
    if (!existingCustomerData && email) {
      const snap = await db.collection('customers').doc(email).get().catch(() => null);
      existingCustomerData = snap?.exists ? snap.data() : existingCustomerData;
    }

    const target = await resolveCustomerDeleteTarget(customerId, email, existingCustomerData);
    const result = await deleteCustomerAccountCompletely(target);

    res.json(result);
  } catch (err: any) {
    console.error('Admin customer deletion error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to delete customer account.') });
  }
});

app.post('/api/admin/reviews/delete', requireAdminUser, async (req, res) => {
  try {
    const reviewId = String(req.body?.reviewId || '').trim();
    if (!reviewId) {
      return res.status(400).json({ error: 'Review id is required.' });
    }
    await db.collection('reviews').doc(reviewId).delete();
    res.json({ success: true });
  } catch (err: any) {
    console.error('Admin review deletion error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to delete review.') });
  }
});

app.post('/api/admin/email-lists/send', rateLimit('admin-mass-email', 10, 60 * 60 * 1000), requireAdminUser, async (req, res) => {
  try {
    const list = String(req.body?.list || '').trim();
    const subject = String(req.body?.subject || '').trim();
    const body = String(req.body?.body || '').trim();
    const allowedLists: Record<string, string> = {
      waitlist: 'WaitlistUsers',
      restock: 'RestockUsers',
      newsletter: 'Newsletter'
    };

    if (!allowedLists[list]) {
      return res.status(400).json({ error: 'Choose Waitlist, Restock, or Newsletter.' });
    }
    if (!subject || !body) {
      return res.status(400).json({ error: 'Subject and body are required.' });
    }

    const snap = await db.collection(allowedLists[list]).get();
    const recipients = Array.from(new Set(snap.docs.map(docSnap => String(docSnap.data().email || docSnap.id || '').toLowerCase().trim()).filter(Boolean)));
    if (recipients.length === 0) {
      return res.status(400).json({ error: 'Selected email list has no recipients.' });
    }

    const htmlBody = `
      <div style="color:#d7d7d7;font-size:14px;line-height:1.75;white-space:pre-wrap;">${escapeHtml(body).replace(/\n/g, '<br />')}</div>
      ${emailPreferencesButtonHtml()}
    `;
    const listReasons: Record<string, string> = {
      newsletter: 'you are signed up to receive NOX. Afterhours newsletter emails',
      waitlist: 'you joined the NOX. Afterhours waitlist email list',
      restock: 'you signed up to receive NOX. Afterhours restock alert emails'
    };
    const reason = listReasons[list] || 'you are signed up to receive NOX. Afterhours email updates';
    const html = noxEmailShell(subject, htmlBody, reason);
    const text = `NOX. Afterhours by The NOX Projects\n\n${body}\n\nManage email preferences: ${getAccountUrl()}\n\nYou've received this email because ${reason}.\nTerms & Conditions: ${getSitePageUrl('/terms-of-service')}\nPrivacy Policy: ${getSitePageUrl('/privacy-policy')}\n\ninfo@noxafterhours.com`;

    let sent = 0;
    const failures: string[] = [];
    for (const recipient of recipients) {
      try {
        await sendNoxEmail(recipient, subject, text, html);
        sent += 1;
      } catch (err: any) {
        failures.push(`${recipient}: ${err.message || 'failed'}`);
      }
    }

    res.json({ success: true, sent, failed: failures.length, failures: failures.slice(0, 10) });
  } catch (err: any) {
    console.error('Mass email error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to send mass email.') });
  }
});

app.post('/api/admin/emails/send-manual', rateLimit('admin-manual-email', 30, 60 * 60 * 1000), requireAdminUser, async (req, res) => {
  try {
    const recipients = parseEmailRecipients(req.body?.recipients);
    const template = String(req.body?.template || 'custom').trim();
    const subjectOverride = String(req.body?.subject || '').trim();
    const body = String(req.body?.body || '').trim();
    const orderLookup = String(req.body?.orderLookup || '').trim();
    const invoiceUrl = String(req.body?.invoiceUrl || '').trim();
    const carrier = String(req.body?.carrier || '').trim();
    const trackingNumber = String(req.body?.trackingNumber || '').trim();

    if (recipients.length === 0) {
      return res.status(400).json({ error: 'Enter at least one recipient email.' });
    }

    const orderData = orderLookup ? await findOrderForManualEmail(orderLookup) : null;
    if ((template === 'order-confirmation' || template === 'draft-invoice' || template === 'tracking-update') && !orderData) {
      return res.status(400).json({ error: 'Enter a valid order number or order document id for this template.' });
    }
    if (template === 'tracking-update' && !trackingNumber) {
      return res.status(400).json({ error: 'Tracking number is required for tracking update emails.' });
    }

    let sent = 0;
    const failures: string[] = [];

    for (const recipient of recipients) {
      try {
        const customerData = await findCustomerForManualEmail(recipient);
        if (template === 'order-confirmation' && orderData) {
          await sendOrderConfirmationEmail({ ...orderData, customerEmail: recipient }, { notifyAdmin: false });
        } else if (template === 'tracking-update' && orderData) {
          await sendTrackingEmail({ ...orderData, customerEmail: recipient }, carrier, trackingNumber);
        } else {
          const content = buildManualEmailContent(template, subjectOverride, body, {
            orderData,
            customerData,
            recipient,
            invoiceUrl,
            carrier,
            trackingNumber
          });
          await sendNoxEmail(recipient, content.subject, content.text, content.html);
        }
        sent += 1;
      } catch (err: any) {
        failures.push(`${recipient}: ${err.message || 'failed'}`);
      }
    }

    res.json({ success: true, sent, failed: failures.length, failures: failures.slice(0, 10) });
  } catch (err: any) {
    console.error('Manual email error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to send manual email.') });
  }
});

app.get('/api/account/email-preferences', requireAppCheck, rateLimit('account-email-preferences-get', 60, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const email = String(decoded.email || '').toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ error: 'Account email is required.' });
    }

    const [newsletterSnap, waitlistSnap, restockSnap] = await Promise.all([
      db.collection('Newsletter').doc(email).get(),
      db.collection('WaitlistUsers').doc(email).get(),
      db.collection('RestockUsers').doc(email).get()
    ]);

    res.json({
      newsletter: newsletterSnap.exists,
      waitlist: waitlistSnap.exists,
      restock: restockSnap.exists
    });
  } catch (err: any) {
    console.error('Email preferences get error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to load email preferences.') });
  }
});

app.post('/api/account/email-preferences', requireAppCheck, rateLimit('account-email-preferences-update', 30, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const email = String(decoded.email || '').toLowerCase().trim();
    const list = String(req.body?.list || '').toLowerCase().trim();
    const subscribed = Boolean(req.body?.subscribed);
    const collections: Record<string, string> = {
      newsletter: 'Newsletter',
      waitlist: 'WaitlistUsers',
      restock: 'RestockUsers'
    };

    if (!email) {
      return res.status(400).json({ error: 'Account email is required.' });
    }
    if (!collections[list]) {
      return res.status(400).json({ error: 'Choose newsletter, waitlist, or restock.' });
    }

    const ref = db.collection(collections[list]).doc(email);
    if (subscribed) {
      await ref.set({
        email,
        source: 'account-preferences',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    } else {
      await ref.delete();
    }

    res.json({ success: true, list, subscribed });
  } catch (err: any) {
    console.error('Email preferences update error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to update email preferences.') });
  }
});

async function hasCustomerOrderedProduct(uid: string, email: string, productId: string) {
  const cleanUid = String(uid || '').trim();
  const cleanEmail = String(email || '').toLowerCase().trim();
  const cleanProductId = String(productId || '').trim();
  if (!cleanProductId || (!cleanUid && !cleanEmail)) return false;

  const orderDocs = new Map<string, any>();
  if (cleanUid) {
    const snap = await db.collection('orders').where('customerId', '==', cleanUid).limit(100).get();
    snap.docs.forEach(docSnap => orderDocs.set(docSnap.id, docSnap));
  }
  if (cleanEmail) {
    const snap = await db.collection('orders').where('customerEmail', '==', cleanEmail).limit(100).get();
    snap.docs.forEach(docSnap => orderDocs.set(docSnap.id, docSnap));
  }

  return Array.from(orderDocs.values()).some((docSnap) => {
    const order = docSnap.data();
    const paymentStatus = String(order.paymentStatus || '').toLowerCase();
    if (!['paid', 'partially_refunded', 'refunded'].includes(paymentStatus)) return false;
    const items = Array.isArray(order.items) ? order.items : [];
    return items.some((item: any) => String(item.productId || item.product?.id || '').trim() === cleanProductId);
  });
}

app.get('/api/reviews/eligibility', requireAppCheck, rateLimit('review-eligibility', 120, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const productId = String(req.query?.productId || '').trim();
    if (!productId) {
      return res.status(400).json({ error: 'Product id is required.' });
    }

    const eligible = await hasCustomerOrderedProduct(decoded.uid, decoded.email || '', productId);
    res.json({ eligible });
  } catch (err: any) {
    console.error('Review eligibility error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to check review eligibility.') });
  }
});

app.post('/api/reviews', requireAppCheck, rateLimit('review-submit', 20, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const productId = String(req.body?.productId || '').trim();
    const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating || 5))));
    const comment = String(req.body?.comment || '').trim();
    if (!productId) {
      return res.status(400).json({ error: 'Product id is required.' });
    }
    if (!comment) {
      return res.status(400).json({ error: 'Review comment is required.' });
    }

    const eligible = await hasCustomerOrderedProduct(decoded.uid, decoded.email || '', productId);
    if (!eligible) {
      return res.status(403).json({ error: 'Only customers who ordered this specific item can leave a review.' });
    }

    const reviewRef = db.collection('reviews').doc();
    const email = String(decoded.email || '').toLowerCase().trim();
    const displayName = String(req.body?.userName || decoded.name || email.split('@')[0] || 'NOX Member').trim();

    await reviewRef.set({
      productId,
      productName: String(req.body?.productName || 'NOX. Afterhours Piece').trim(),
      productImage: String(req.body?.productImage || '').trim(),
      productSlug: String(req.body?.productSlug || productId).trim(),
      userId: decoded.uid,
      customerId: decoded.uid,
      userName: displayName,
      userEmail: email,
      rating,
      comment,
      verifiedBuyer: true,
      edited: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({ success: true, verifiedBuyer: true, reviewId: reviewRef.id });
  } catch (err: any) {
    console.error('Review submit error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to submit review.') });
  }
});

app.post('/api/reviews/delete', requireAppCheck, rateLimit('review-delete', 20, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const reviewId = String(req.body?.reviewId || '').trim();
    if (!reviewId) {
      return res.status(400).json({ error: 'Review id is required.' });
    }

    const reviewRef = db.collection('reviews').doc(reviewId);
    const reviewSnap = await reviewRef.get();
    if (!reviewSnap.exists) {
      return res.status(404).json({ error: 'Review not found.' });
    }

    const review = reviewSnap.data() || {};
    const userEmail = String(decoded.email || '').toLowerCase().trim();
    const reviewEmail = String(review.userEmail || review.customerEmail || '').toLowerCase().trim();
    const ownsReview =
      String(review.userId || '') === decoded.uid ||
      String(review.customerId || '') === decoded.uid ||
      Boolean(userEmail && reviewEmail && userEmail === reviewEmail);

    if (!ownsReview) {
      return res.status(403).json({ error: 'You can only delete your own reviews.' });
    }

    await reviewRef.delete();
    res.json({ success: true });
  } catch (err: any) {
    console.error('Customer review deletion error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to delete review.') });
  }
});

async function sendOrderStatusUpdateEmail(orderData: any, nextFulfillmentStatus: string) {
  const statusLabel = String(nextFulfillmentStatus || '').replace(/-/g, ' ');
  const subject = `Shipping update for order ${orderData.orderNumber} - NOX. Afterhours`;
  const shippingAddress = formatAddress(orderData.shippingAddress);
  const text = [
    `NOX. Afterhours by The NOX Projects`,
    ``,
    `Shipping update for ${orderData.orderNumber}`,
    `Status: ${statusLabel.toUpperCase()}`,
    ``,
    `Hi ${orderData.customerName || 'NOX Customer'},`,
    `Your order shipping status has been updated to ${statusLabel}.`,
    ``,
    orderData.trackingNumber ? `Tracking number: ${orderData.trackingNumber}` : '',
    orderData.carrier ? `Carrier: ${orderData.carrier}` : '',
    ``,
    `Shipping to: ${shippingAddress}`,
    ``,
    `You've received this email because your NOX. Afterhours order shipping status changed.`,
    `Terms & Conditions: ${getSitePageUrl('/terms-of-service')}`,
    `Privacy Policy: ${getSitePageUrl('/privacy-policy')}`
  ].filter(Boolean).join('\n');

  const html = noxEmailShell('Shipping Status Updated', `
    <p style="color:#444;font-size:14px;line-height:1.7;margin:0 0 18px;">Hi ${escapeHtml(orderData.customerName || 'NOX Customer')}, your order shipping status has changed.</p>
    <div style="background:#ececea;border:2px solid #111;border-radius:12px;padding:18px;margin:20px 0;">
      <div style="color:#444;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Order</div>
      <div style="color:#111;font-weight:700;">${escapeHtml(orderData.orderNumber)}</div>
    </div>
    <div style="background:#ececea;border:2px solid #111;border-radius:12px;padding:18px;margin:20px 0;">
      <div style="color:#444;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">New shipping status</div>
      <div style="color:#111;font-weight:700;text-transform:uppercase;">${escapeHtml(statusLabel)}</div>
    </div>
    ${orderData.trackingNumber ? `
      <div style="background:#ececea;border:2px solid #111;border-radius:12px;padding:18px;margin:20px 0;">
        <div style="color:#444;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Tracking</div>
        <div style="color:#111;font-weight:700;word-break:break-word;">${escapeHtml(orderData.carrier || 'Carrier')}: ${escapeHtml(orderData.trackingNumber)}</div>
      </div>
    ` : ''}
    <div style="border-top:2px solid #111;padding-top:18px;margin-top:22px;">
      <div style="font-size:11px;letter-spacing:.2em;color:#444;text-transform:uppercase;margin-bottom:8px;">Shipping Address</div>
      <div style="color:#111;line-height:1.6;">${escapeHtml(shippingAddress)}</div>
    </div>
  `, 'your NOX. Afterhours order shipping status changed');

  await sendNoxEmail(orderData.customerEmail, subject, text, html);
}

app.post('/api/admin/orders/:orderId/status', requireAdminUser, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const fulfillmentStatus = String(req.body?.fulfillmentStatus || '').trim();
    const paymentStatus = String(req.body?.paymentStatus || '').trim();
    const allowedFulfillment = new Set(['draft', 'unfulfilled', 'on_hold', 'processing', 'shipped', 'delivered', 'cancelled']);
    const allowedPayment = new Set(['pending', 'paid', 'failed', 'partially_refunded', 'refunded']);

    if (!orderId || !allowedFulfillment.has(fulfillmentStatus) || !allowedPayment.has(paymentStatus)) {
      return res.status(400).json({ error: 'Valid order id, fulfillment status, and payment status are required.' });
    }

    const orderRef = db.collection('orders').doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const orderData = { id: orderSnap.id, ...orderSnap.data() };
    const previousFulfillment = String((orderData as any).fulfillmentStatus || '');
    const fulfillmentChanged = previousFulfillment !== fulfillmentStatus;

    await orderRef.update({
      fulfillmentStatus,
      paymentStatus,
      statusTimeline: admin.firestore.FieldValue.arrayUnion({
        status: paymentStatus === 'refunded' ? 'refunded' : fulfillmentStatus,
        label: paymentStatus === 'refunded' ? 'Refund marked' : `Order marked ${fulfillmentStatus.replace(/-/g, ' ')}`,
        at: admin.firestore.Timestamp.now()
      }),
      shippingStatusEmailSent: false,
      shippingStatusEmailError: admin.firestore.FieldValue.delete(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    if (!fulfillmentChanged || !String((orderData as any).customerEmail || '').trim()) {
      return res.json({ success: true, emailSent: false, skipped: fulfillmentChanged ? 'missing-email' : 'unchanged' });
    }

    try {
      await sendOrderStatusUpdateEmail({ ...orderData, fulfillmentStatus }, fulfillmentStatus);
      await orderRef.update({
        shippingStatusEmailSent: true,
        shippingStatusEmailSentAt: admin.firestore.FieldValue.serverTimestamp(),
        shippingStatusEmailError: admin.firestore.FieldValue.delete()
      });
      res.json({ success: true, emailSent: true });
    } catch (emailErr: any) {
      await orderRef.update({
        shippingStatusEmailSent: false,
        shippingStatusEmailError: emailErr.message || String(emailErr)
      });
      res.json({ success: true, emailSent: false, emailError: emailErr.message || String(emailErr) });
    }
  } catch (err: any) {
    console.error('Order status update error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to update order status.') });
  }
});

app.post('/api/admin/orders/:orderId/tracking', requireAdminUser, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const carrier = String(req.body?.carrier || '').trim();
    const trackingNumber = String(req.body?.trackingNumber || '').trim();
    const itemIndexRaw = req.body?.itemIndex;
    const itemIndex = itemIndexRaw === undefined || itemIndexRaw === null || itemIndexRaw === ''
      ? null
      : Number(itemIndexRaw);
    if (!orderId || !trackingNumber) {
      return res.status(400).json({ error: 'Order id and tracking number are required.' });
    }
    if (itemIndex !== null && (!Number.isInteger(itemIndex) || itemIndex < 0)) {
      return res.status(400).json({ error: 'Valid item index is required for item tracking.' });
    }

    const orderRef = db.collection('orders').doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const orderData = { id: orderSnap.id, ...orderSnap.data() };
    const updateData: Record<string, any> = {
      fulfillmentStatus: 'shipped',
      trackingEmailSent: false,
      trackingEmailError: admin.firestore.FieldValue.delete(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    let trackedItemName = '';
    if (itemIndex !== null) {
      const items = Array.isArray((orderData as any).items) ? [...(orderData as any).items] : [];
      if (!items[itemIndex]) {
        return res.status(400).json({ error: 'Order item was not found.' });
      }
      trackedItemName = String(items[itemIndex].name || '').trim();
      items[itemIndex] = {
        ...items[itemIndex],
        carrier,
        trackingNumber,
        fulfillmentStatus: 'shipped',
        trackingUpdatedAt: admin.firestore.Timestamp.now()
      };
      updateData.items = items;
    } else {
      updateData.trackingNumber = trackingNumber;
      updateData.carrier = carrier;
    }

    await orderRef.update(updateData);

    try {
      await sendTrackingEmail({ ...orderData, trackedItemName }, carrier, trackingNumber);
      await orderRef.update({
        trackingEmailSent: true,
        trackingEmailSentAt: admin.firestore.FieldValue.serverTimestamp(),
        trackingEmailError: admin.firestore.FieldValue.delete()
      });
      res.json({ success: true, emailSent: true });
    } catch (emailErr: any) {
      await orderRef.update({
        trackingEmailSent: false,
        trackingEmailError: emailErr.message || String(emailErr)
      });
      res.json({ success: true, emailSent: false, emailError: emailErr.message || String(emailErr) });
    }
  } catch (err: any) {
    console.error('Tracking update error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to update tracking.') });
  }
});

app.post('/api/checkout/verify-payment-intent', requireAppCheck, rateLimit('checkout-verify-payment-intent', 30, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const paymentIntentId = String(req.body?.paymentIntentId || '').trim();
    if (!paymentIntentId) {
      return res.status(400).json({ error: 'PaymentIntent ID is required.' });
    }

    const stripe = getStripe();
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (paymentIntent.status !== 'succeeded') {
      return res.status(400).json({ error: `Payment is not completed. Payment status: ${paymentIntent.status}` });
    }

    const paymentCustomerId = String(paymentIntent.metadata?.customerId || '').trim();
    if (paymentCustomerId && paymentCustomerId !== decoded.uid) {
      return res.status(403).json({ error: 'Payment does not belong to this customer account.' });
    }

    const orderRecord = await finalizePaidPaymentIntent(paymentIntent);
    if (String((orderRecord as any).customerId || '') !== decoded.uid) {
      return res.status(403).json({ error: 'Order does not belong to this customer account.' });
    }

    res.json({
      success: true,
      order: {
        orderNumber: (orderRecord as any).orderNumber
      }
    });
  } catch (error: any) {
    console.error('Verify PaymentIntent error:', error);
    res.status(500).json({ error: publicErrorMessage(error, 'Failed to verify embedded payment.') });
  }
});

app.post('/api/admin/orders/:orderId/risk-refresh', requireAdminUser, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const orderRef = db.collection('orders').doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) return res.status(404).json({ error: 'Order not found.' });

    const orderData = orderSnap.data() || {};
    const risk = await getStripePaymentRisk(String(orderData.stripePaymentIntentId || ''));
    await orderRef.update({
      ...risk,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    res.json({ success: true, risk });
  } catch (err: any) {
    console.error('Stripe risk refresh error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to refresh Stripe risk details.') });
  }
});

app.post('/api/admin/draft-orders', requireAdminUser, async (req, res) => {
  try {
    const customerName = String(req.body?.customerName || '').trim() || 'NOX Customer';
    const customerEmail = String(req.body?.customerEmail || '').toLowerCase().trim();
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const shippingAddress = req.body?.shippingAddress || {};
    const addressLine1 = String(shippingAddress?.addressLine1 || '').trim();
    const city = String(shippingAddress?.city || '').trim();
    const state = String(shippingAddress?.state || '').trim();
    const postalCode = String(shippingAddress?.postalCode || '').trim();
    const country = String(shippingAddress?.country || '').trim();

    if (!customerEmail) return res.status(400).json({ error: 'Customer email is required.' });
    if (rawItems.length === 0) return res.status(400).json({ error: 'At least one draft order item is required.' });
    if (!addressLine1 || !city || !state || !postalCode || !country) {
      return res.status(400).json({ error: 'Shipping address is required for draft invoices.' });
    }

    const items = rawItems.map((item: any) => ({
      productId: String(item.productId || 'manual-item'),
      name: String(item.name || 'Manual item'),
      slug: String(item.slug || ''),
      price: Math.max(0, Number(item.price || 0)),
      quantity: Math.max(1, Number(item.quantity || 1)),
      size: String(item.size || ''),
      color: String(item.color || ''),
      image: String(item.image || '')
    }));
    const subtotal = Math.round(items.reduce((sum: number, item: any) => sum + item.price * item.quantity, 0) * 100) / 100;
    const discountTotal = Math.max(0, Number(req.body?.discountTotal || 0));
    const shippingTotal = Math.max(0, Number(req.body?.shippingTotal || 0));
    const taxInfo = getCanadianClothingTaxRateAndLabel(state, country);
    const taxTotal = Math.round(Math.max(0, subtotal - discountTotal + shippingTotal) * taxInfo.rate * 100) / 100;
    const total = Math.max(0, Math.round((subtotal - discountTotal + shippingTotal + taxTotal) * 100) / 100);
    const orderNumber = await generateUniqueOrderNumber();
    const orderData = {
      orderNumber,
      orderType: 'draft',
      invoiceStatus: 'draft',
      customerName,
      customerEmail,
      shippingAddress: {
        addressLine1,
        addressLine2: String(shippingAddress?.addressLine2 || '').trim(),
        city,
        state,
        postalCode,
        country
      },
      billingAddress: {
        addressLine1,
        addressLine2: String(shippingAddress?.addressLine2 || '').trim(),
        city,
        state,
        postalCode,
        country
      },
      items,
      subtotal,
      discountTotal,
      shippingTotal,
      taxTotal,
      total,
      currency: 'CAD',
      paymentStatus: 'pending',
      fulfillmentStatus: 'draft',
      adminNotes: String(req.body?.adminNotes || '').trim(),
      statusTimeline: [{ status: 'draft', label: 'Draft order created', at: admin.firestore.Timestamp.now() }],
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    const orderRef = await db.collection('orders').add(orderData);
    res.json({ success: true, orderId: orderRef.id, orderNumber });
  } catch (err: any) {
    console.error('Draft order create error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to create draft order.') });
  }
});

app.post('/api/admin/orders/:orderId/send-invoice', requireAdminUser, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const orderRef = db.collection('orders').doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) return res.status(404).json({ error: 'Order not found.' });
    const orderData = { id: orderSnap.id, ...orderSnap.data() } as any;
    const email = String(orderData.customerEmail || '').toLowerCase().trim();
    if (!email) return res.status(400).json({ error: 'Order is missing customer email.' });
    if (Number(orderData.total || 0) <= 0) return res.status(400).json({ error: 'Order total must be greater than zero.' });

    const siteUrl = (process.env.SITE_URL || 'https://www.noxafterhours.com').replace(/\/$/, '');
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: email,
      payment_method_types: ['card'],
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'cad',
          unit_amount: Math.round(Number(orderData.total || 0) * 100),
          product_data: {
            name: `NOX. Afterhours invoice ${orderData.orderNumber}`,
            description: `${(orderData.items || []).length} item(s), shipping and taxes included`
          }
        }
      }],
      success_url: `${siteUrl}/account?invoice=${encodeURIComponent(orderData.orderNumber)}&status=paid`,
      cancel_url: `${siteUrl}/account?invoice=${encodeURIComponent(orderData.orderNumber)}&status=cancelled`,
      metadata: {
        noxCheckoutType: 'draft_invoice',
        orderId,
        orderNumber: String(orderData.orderNumber || '')
      },
      payment_intent_data: {
        metadata: {
          noxCheckoutType: 'draft_invoice',
          orderId,
          orderNumber: String(orderData.orderNumber || '')
        }
      }
    });

    await orderRef.update({
      invoiceStatus: 'sent',
      invoiceUrl: session.url,
      stripeCheckoutSessionId: session.id,
      statusTimeline: admin.firestore.FieldValue.arrayUnion({
        status: 'invoice_sent',
        label: 'Stripe invoice checkout link sent',
        at: admin.firestore.Timestamp.now()
      }),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    const html = noxEmailShell('Your NOX. Afterhours invoice is ready', `
      <p style="color:#d7d7d7;font-size:14px;line-height:1.7;margin:0 0 16px;">Hi ${escapeHtml(orderData.customerName || 'NOX Customer')},</p>
      <p style="color:#d7d7d7;font-size:14px;line-height:1.7;margin:0 0 16px;">Your manual order invoice <strong>${escapeHtml(orderData.orderNumber)}</strong> is ready for secure payment.</p>
      ${emailButtonHtml('Pay secure invoice', session.url || siteUrl)}
      <p style="color:#888;font-size:12px;line-height:1.6;margin-top:20px;">Total due: ${formatMoney(orderData.total)} CAD.</p>
    `, 'a NOX. Afterhours manual invoice was created for your order');
    const text = `Hi ${orderData.customerName || 'NOX Customer'},\n\nYour NOX. Afterhours invoice ${orderData.orderNumber} is ready.\nPay securely: ${session.url}\n\nTotal due: ${formatMoney(orderData.total)} CAD.`;
    await sendNoxEmail(email, `Invoice ${orderData.orderNumber} from NOX. Afterhours`, text, html);
    res.json({ success: true, invoiceUrl: session.url });
  } catch (err: any) {
    console.error('Send invoice error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to send invoice.') });
  }
});

app.post('/api/admin/gift-credits', requireAdminUser, async (req, res) => {
  try {
    const amount = Math.max(0, Number(req.body?.amount || 0));
    const customerEmail = String(req.body?.customerEmail || '').toLowerCase().trim();
    const note = String(req.body?.note || '').trim();
    if (amount <= 0) return res.status(400).json({ error: 'Gift card/store credit amount must be greater than zero.' });
    const { cardNumber, pin, expiresAt } = await generateUniqueGiftCardCredential();
    await db.collection('giftCredits').doc(cardNumber).create({
      code: cardNumber,
      cardNumber,
      cardLast4: cardNumber.slice(-4),
      pinHash: hashGiftCardPin(pin),
      pinEncrypted: encryptGiftCardPin(pin),
      expiresAt,
      customerEmail,
      initialValue: amount,
      balance: amount,
      status: 'active',
      note,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    let emailSent = false;
    let emailError = '';
    if (customerEmail) {
      try {
        await sendGiftCardEmail({ customerEmail, cardNumber, pin, expiresAt, amount });
        emailSent = true;
      } catch (err: any) {
        emailError = err.message || String(err);
        await db.collection('giftCredits').doc(cardNumber).update({
          emailError,
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
      }
    }
    res.json({ success: true, code: cardNumber, cardNumber, pin, expiresAt, emailSent, emailError });
  } catch (err: any) {
    console.error('Gift credit error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to create gift card/store credit.') });
  }
});

app.get('/api/admin/gift-credits', requireAdminUser, async (_req, res) => {
  try {
    const snap = await db.collection('giftCredits').orderBy('createdAt', 'desc').get();
    const cards = snap.docs
      .map(docSnap => {
        const data = docSnap.data() || {};
        return {
          id: docSnap.id,
          code: data.code || docSnap.id,
          cardNumber: data.cardNumber || docSnap.id,
          cardLast4: data.cardLast4 || String(docSnap.id).slice(-4),
          pin: '',
          pinRecoverable: false,
          customerEmail: data.customerEmail || '',
          initialValue: Number(data.initialValue || 0),
          balance: Number(data.balance || 0),
          status: getGiftCardRuntimeStatus(data),
          expiresAt: data.expiresAt || '',
          note: data.note || ''
        };
      })
      .filter(card => card.status === 'active');
    res.json({ success: true, cards });
  } catch (err: any) {
    console.error('Admin gift cards list error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to load gift cards.') });
  }
});

async function updateAdminGiftCredit(req: express.Request, res: express.Response) {
  try {
    const cardNumber = String(req.params.cardNumber || '').replace(/\D/g, '').slice(0, 16);
    if (!cardNumber) {
      return res.status(400).json({ error: 'Gift card number is required.' });
    }

    const cardRef = db.collection('giftCredits').doc(cardNumber);
    const cardSnap = await cardRef.get();
    if (!cardSnap.exists) {
      return res.status(404).json({ error: 'Gift card not found.' });
    }

    const cardData = cardSnap.data() || {};
    const currentBalance = Number(cardData.balance || 0);
    const newBalance = req.body.balance !== undefined ? Math.max(0, Number(req.body.balance || 0)) : currentBalance;
    const status = req.body.status !== undefined ? String(req.body.status || cardData.status || 'active') : cardData.status || 'active';
    const note = String(req.body.note || cardData.note || '');
    const email = String(req.body.customerEmail || cardData.customerEmail || '').toLowerCase().trim();
    const emailCustomer = req.body.emailCustomer === true;

    await cardRef.update({
      balance: newBalance,
      status,
      note,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    if (emailCustomer && email) {
      const pin = cardData.pinEncrypted ? decryptGiftCardPin(String(cardData.pinEncrypted || '')) : '';
      const delta = Math.round((newBalance - currentBalance) * 100) / 100;
      const direction = delta >= 0 ? 'credited' : 'debited';
      const amountText = formatMoney(Math.abs(delta));
      const changeColor = delta >= 0 ? '#1b7f2a' : '#b70f1b';
      const changePrefix = delta >= 0 ? '+' : '-';
      const expiresAt = String(cardData.expiresAt || '');
      const html = noxGiftCardEmailShell('Your NOX. Afterhours gift card was updated', `
        <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#111;">Your gift card ending ${escapeHtml(String(cardNumber).slice(-4))} was ${direction}.</p>
        <div style="font-size:36px;line-height:1;font-weight:800;color:${changeColor};margin:0 0 18px;">${changePrefix}${escapeHtml(amountText)}</div>
        <div style="background:#d7d7d5;padding:18px;border-radius:16px;border:2px solid #111;margin-bottom:20px;">
          <p style="margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.2em;color:#7e7b77;">Gift card details</p>
          <p style="margin:0 0 8px;font-size:16px;color:#111;"><strong>Card number:</strong> ${escapeHtml(formatGiftCardNumberForDisplay(cardNumber))}</p>
          <p style="margin:0 0 8px;font-size:16px;color:#111;"><strong>PIN:</strong> ${escapeHtml(pin || 'Contact support')}</p>
          <p style="margin:0 0 8px;font-size:16px;color:#111;"><strong>Expires:</strong> ${escapeHtml(expiresAt || 'N/A')}</p>
          <p style="margin:0;font-size:16px;color:#111;"><strong>New balance:</strong> ${escapeHtml(formatMoney(newBalance))}</p>
        </div>
        <p style="font-size:14px;line-height:1.7;margin:0 0 16px;color:#111;">${escapeHtml(note || 'A change was made to your gift card balance. Please reply to this email if you have questions.')}</p>
        <p style="margin:0;font-size:13px;line-height:1.7;color:#444;">Redeem this gift card at <a href="https://www.noxafterhours.com" style="color:#111;text-decoration:underline;">www.noxafterhours.com</a>.</p>
      `);
      const text = `Your NOX. Afterhours gift card ending ${String(cardNumber).slice(-4)} was ${direction}.

Change: ${changePrefix}${amountText}

Card number: ${formatGiftCardNumberForDisplay(cardNumber)}
PIN: ${pin || 'Contact support'}
Expires: ${expiresAt || 'N/A'}
New balance: ${formatMoney(newBalance)}

${note || 'A change was made to your gift card balance. Please contact info@noxafterhours.com if you have any questions.'}`;
      await sendNoxEmail(email, 'Your NOX. Afterhours gift card was updated', text, html);
    }

    res.json({ success: true, cardNumber, balance: newBalance });
  } catch (err: any) {
    console.error('Admin gift card update error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to update gift card.') });
  }
}

app.post('/api/admin/gift-credits/:cardNumber', requireAdminUser, updateAdminGiftCredit);
app.patch('/api/admin/gift-credits/:cardNumber', requireAdminUser, updateAdminGiftCredit);

async function deleteAdminGiftCredit(req: express.Request, res: express.Response) {
  try {
    const cardNumber = String(req.params.cardNumber || '').replace(/\D/g, '').slice(0, 16);
    if (!cardNumber) {
      return res.status(400).json({ error: 'Gift card number is required.' });
    }

    const cardRef = db.collection('giftCredits').doc(cardNumber);
    const cardSnap = await cardRef.get();
    if (!cardSnap.exists) {
      return res.status(404).json({ error: 'Gift card not found.' });
    }

    await cardRef.delete();
    res.json({ success: true, cardNumber });
  } catch (err: any) {
    console.error('Admin gift card delete error:', err);
    res.status(500).json({ error: publicErrorMessage(err, 'Failed to delete gift card.') });
  }
}

app.post('/api/admin/gift-credits/:cardNumber/delete', requireAdminUser, deleteAdminGiftCredit);
app.delete('/api/admin/gift-credits/:cardNumber', requireAdminUser, deleteAdminGiftCredit);

// --- HELPER DATABASE UTILITIES ---

interface CartValidation {
  valid: boolean;
  reason?: string;
  subtotal: number;
  items: any[];
}

const CHECKOUT_PENDING_MAX_AGE_MS = 30 * 60 * 1000;

function isCanadaOrUsShippingCountry(country?: string) {
  const normalized = String(country || '').trim().toLowerCase();
  return !normalized || ['canada', 'ca', 'united states', 'united states of america', 'usa', 'us', 'u.s.', 'u.s.a.'].includes(normalized);
}

function getShippingRateForCountry(country?: string) {
  return isCanadaOrUsShippingCountry(country)
    ? { firstProduct: 15, duplicateItem: 5 }
    : { firstProduct: 20, duplicateItem: 7.5 };
}

function calculateShippingTotal(items: any[], country?: string) {
  const byProduct = new Map<string, number>();
  const rate = getShippingRateForCountry(country);
  for (const item of items || []) {
    const productId = String(item.productId || item.product?.id || '').trim();
    const quantity = Math.max(0, Number(item.quantity || 0));
    if (!productId || quantity <= 0) continue;
    byProduct.set(productId, (byProduct.get(productId) || 0) + quantity);
  }

  let total = 0;
  byProduct.forEach((quantity) => {
    total += rate.firstProduct;
    total += Math.max(0, quantity - 1) * rate.duplicateItem;
  });
  return total;
}

function assertPendingCheckoutFresh(pending: any) {
  const createdAt = pending?.createdAt;
  const createdTime = createdAt?.toDate ? createdAt.toDate().getTime() : 0;
  if (!createdTime || Date.now() - createdTime > CHECKOUT_PENDING_MAX_AGE_MS) {
    throw new Error('Checkout session expired. Please review your cart and start checkout again.');
  }
}

function assertMoneyClose(actual: number, expected: number, label: string) {
  if (Math.abs(Number(actual || 0) - Number(expected || 0)) > 0.01) {
    throw new Error(`${label} changed. Please review your cart and start checkout again.`);
  }
}

async function validateCheckoutItemsForFulfillment(
  tx: admin.firestore.Transaction,
  items: any[]
) {
  let subtotal = 0;
  const quantitiesByProduct = new Map<string, number>();

  for (const item of items || []) {
    const productId = String(item.productId || '').trim();
    const quantity = Number(item.quantity || 0);
    if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      throw new Error('Checkout contains an invalid item.');
    }
    quantitiesByProduct.set(productId, (quantitiesByProduct.get(productId) || 0) + quantity);
    if ((quantitiesByProduct.get(productId) || 0) > 10) {
      throw new Error('Maximum quantity is 10 per product.');
    }

    const productRef = db.collection('products').doc(productId);
    const productSnap = await tx.get(productRef);
    if (!productSnap.exists) {
      throw new Error(`Product ${item.name || productId} is no longer available.`);
    }

    const product = productSnap.data() || {};
    if (product.status !== 'active') {
      throw new Error(`Product ${product.name || item.name || productId} is no longer active.`);
    }

    const size = item.size || 'OS';
    const color = item.color || 'Default';
    const allowedSizes = Array.isArray(product.sizes) ? product.sizes.map((value: any) => String(value)) : [];
    const allowedColors = Array.isArray(product.colors) ? product.colors.map((value: any) => String(value)) : [];
    if ((allowedSizes.length > 0 && !allowedSizes.includes(size)) || (allowedSizes.length === 0 && size !== 'OS')) {
      throw new Error(`Selected size is no longer available for ${product.name || item.name}.`);
    }
    if ((allowedColors.length > 0 && !allowedColors.includes(color)) || (allowedColors.length === 0 && color !== 'Default')) {
      throw new Error(`Selected color is no longer available for ${product.name || item.name}.`);
    }

    const realPrice = product.salePrice > 0 && product.salePrice < product.price ? product.salePrice : product.price;
    assertMoneyClose(realPrice, Number(item.price || 0), `Price for ${product.name || item.name}`);
    subtotal += realPrice * quantity;

    const availableInventory = Number(product.inventory || 0);
    const isPreorder = product.status === 'active' && (product.isOutOfStock === true || availableInventory <= 0);
    if (!isPreorder && (quantitiesByProduct.get(productId) || quantity) > availableInventory) {
      throw new Error(`Insufficient inventory for ${product.name || item.name}.`);
    }
  }

  return Math.round(subtotal * 100) / 100;
}

async function redeemGiftCardInTransaction(
  tx: admin.firestore.Transaction,
  rawGiftCardCode: any,
  amount: number,
  orderNumber: string
) {
  const redemption = await getGiftCardRedemptionInTransaction(tx, rawGiftCardCode, amount);
  tx.update(redemption.creditRef, {
    balance: redemption.nextBalance,
    lastUsedOrderNumber: orderNumber,
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  });
}

async function getGiftCardRedemptionInTransaction(
  tx: admin.firestore.Transaction,
  rawGiftCardCode: any,
  amount: number
) {
  const giftCredential = parseGiftCardCredential(rawGiftCardCode);
  const creditRef = db.collection('giftCredits').doc(giftCredential.cardNumber);
  const creditSnap = await tx.get(creditRef);
  if (!creditSnap.exists) {
    throw new Error('Gift card could not be found.');
  }

  const credit = creditSnap.data() || {};
  if (credit.pinHash && !verifyGiftCardPin(giftCredential.pin, String(credit.pinHash || ''))) {
    throw new Error('Gift card PIN is required or incorrect.');
  }
  const cardStatus = getGiftCardRuntimeStatus(credit);
  const currentBalance = Number(credit.balance || 0);
  if (cardStatus !== 'active' || currentBalance < amount) {
    throw new Error('Gift card balance changed. Please review checkout and try again.');
  }

  return {
    creditRef,
    nextBalance: Math.round((currentBalance - amount) * 100) / 100
  };
}

function getCanadianClothingTaxRateAndLabel(stateStr: string, countryStr: string) {
  const normCountry = (countryStr || '').trim().toLowerCase();
  const normState = (stateStr || '').trim().toUpperCase();
  const isCanada = normCountry === 'canada' || normCountry === 'ca' || normCountry === '';

  if (!isCanada) {
    return { rate: 0, label: 'Export zero-rated (0%)' };
  }

  switch (normState) {
    case 'ON': case 'ONTARIO':
      return { rate: 0.13, label: 'HST (13%)' };
    case 'NB': case 'NEW BRUNSWICK':
    case 'NL': case 'NEWFOUNDLAND': case 'NEWFOUNDLAND AND LABRADOR':
    case 'PE': case 'PEI': case 'PRINCE EDWARD ISLAND':
      return { rate: 0.15, label: 'HST (15%)' };
    case 'NS': case 'NOVA SCOTIA':
      return { rate: 0.14, label: 'HST (14%)' };
    case 'AB': case 'ALBERTA':
    case 'BC': case 'BRITISH COLUMBIA':
    case 'SK': case 'SASKATCHEWAN':
    case 'MB': case 'MANITOBA':
    case 'QC': case 'QUEBEC': case 'QUÉBEC':
    case 'YT': case 'YUKON':
    case 'NT': case 'NORTHWEST TERRITORIES':
    case 'NU': case 'NUNAVUT':
    default:
      return { rate: 0.05, label: 'GST (5%)' };
  }
}

function normalizeStripeCountryCode(country: string) {
  const normalized = (country || '').trim().toLowerCase();
  const countryMap: Record<string, string> = {
    canada: 'CA',
    ca: 'CA',
    'united states': 'US',
    usa: 'US',
    us: 'US',
    'united kingdom': 'GB',
    uk: 'GB',
    gb: 'GB',
    france: 'FR',
    fr: 'FR',
    germany: 'DE',
    de: 'DE'
  };
  return countryMap[normalized] || (normalized.length === 2 ? normalized.toUpperCase() : undefined);
}

async function validateCartItems(items: any[]): Promise<CartValidation> {
  let subtotal = 0;
  const validatedItems: any[] = [];
  const productQuantities: Record<string, number> = {};

  for (const item of items) {
    if (!item.productId) {
      return { valid: false, reason: 'Invalid product specifications in cart.', subtotal: 0, items: [] };
    }
    const quantity = Number(item.quantity || 0);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      return { valid: false, reason: 'Invalid item quantity in cart.', subtotal: 0, items: [] };
    }
    productQuantities[item.productId] = (productQuantities[item.productId] || 0) + quantity;
    if (productQuantities[item.productId] > 10) {
      return { valid: false, reason: `Maximum quantity is 10 per product.`, subtotal: 0, items: [] };
    }

    const pSnap = await db.collection('products').doc(item.productId).get();
    if (!pSnap.exists) {
      return { valid: false, reason: `Product ${item.name} not found.`, subtotal: 0, items: [] };
    }

    const product = pSnap.data();
    if (!product || product.status !== 'active') {
      return { valid: false, reason: `Product ${item.name} is currently out of stock or inactive.`, subtotal: 0, items: [] };
    }

    const size = item.size || 'OS';
    const color = item.color || 'Default';
    const allowedSizes = Array.isArray(product.sizes) ? product.sizes.map((value: any) => String(value)) : [];
    const allowedColors = Array.isArray(product.colors) ? product.colors.map((value: any) => String(value)) : [];
    const availableInventory = Number(product.inventory || 0);
    const isPreorder = product.status === 'active' && (product.isOutOfStock === true || availableInventory <= 0);

    if ((allowedSizes.length > 0 && !allowedSizes.includes(size)) || (allowedSizes.length === 0 && size !== 'OS')) {
      return { valid: false, reason: `Invalid size selected for ${item.name}.`, subtotal: 0, items: [] };
    }

    if ((allowedColors.length > 0 && !allowedColors.includes(color)) || (allowedColors.length === 0 && color !== 'Default')) {
      return { valid: false, reason: `Invalid color selected for ${item.name}.`, subtotal: 0, items: [] };
    }

    if (!isPreorder && product.isOutOfStock) {
      return { valid: false, reason: `Product ${item.name} is currently out of stock or inactive.`, subtotal: 0, items: [] };
    }

    if (!isPreorder && quantity > availableInventory) {
      return {
        valid: false,
        reason: `Insufficient inventory for ${item.name}. Only ${availableInventory} items remaining for ${size} / ${color}.`,
        subtotal: 0,
        items: []
      };
    }

    // Determine the real, secure price (protects against client modifications)
    const realPrice = product.salePrice > 0 && product.salePrice < product.price ? product.salePrice : product.price;
    subtotal += realPrice * quantity;

    validatedItems.push({
      productId: item.productId,
      name: product.name,
      slug: product.slug,
      price: realPrice,
      quantity,
      size,
      color,
      image: product.images?.[0] || '',
      sku: product.sku || '',
      preorder: isPreorder,
      fulfillmentType: isPreorder ? 'preorder' : 'standard'
    });
  }

  return {
    valid: true,
    subtotal,
    items: validatedItems
  };
}

async function validateDiscountCode(code: string, subtotal: number, totalBeforeGift?: number) {
  const normCode = code.toUpperCase().trim();
  const dSnap = await getDiscountSnapshotByCode(normCode);

  if (!dSnap.exists) {
    const giftCredential = parseGiftCardCredential(code);
    const giftSnap = await db.collection('giftCredits').doc(giftCredential.cardNumber).get();
    if (!giftSnap.exists) {
      return { valid: false, reason: 'Discount coupon code is invalid.' };
    }
    const credit = giftSnap.data() || {};
    if (credit.pinHash && !verifyGiftCardPin(giftCredential.pin, String(credit.pinHash || ''))) {
      return { valid: false, reason: 'Gift card PIN is required or incorrect.' };
    }
    const cardStatus = getGiftCardRuntimeStatus(credit);
    if (cardStatus !== 'active' || Number(credit.balance || 0) <= 0) {
      return { valid: false, reason: 'Gift card or store credit is not active.' };
    }
    const eligibleAmount = totalBeforeGift !== undefined ? totalBeforeGift : subtotal;
    const creditAmount = Math.min(Number(credit.balance || 0), eligibleAmount);
    return {
      valid: true,
      discount: Math.round(creditAmount * 100) / 100,
      type: 'store_credit',
      value: Number(credit.balance || 0),
      code: giftCredential.cardNumber,
      codeType: 'gift_credit'
    };
  }

  const discount = dSnap.data();
  if (!discount || !discount.active) {
    return { valid: false, reason: 'This promotional code has been deactivated.' };
  }

  if (discount.usageLimit > 0 && discount.usageCount >= discount.usageLimit) {
    return { valid: false, reason: 'Promo code usage limit has been exceeded.' };
  }

  if (discount.expiresAt) {
    const expires = new Date(discount.expiresAt);
    if (expires.getTime() < Date.now()) {
      return { valid: false, reason: 'This promotional opportunity has expired.' };
    }
  }

  const eligibleAmount = ['fixed', 'percentage'].includes(String(discount.type))
    ? subtotal
    : (totalBeforeGift !== undefined ? totalBeforeGift : subtotal);
  let discountAmount = 0;
  if (discount.type === 'percentage') {
    discountAmount = Math.round((eligibleAmount * (discount.value / 100)) * 100) / 100;
  } else {
    discountAmount = Math.min(discount.value, eligibleAmount);
  }

  return {
    valid: true,
    discount: discountAmount,
    type: discount.type,
    value: discount.value,
    code: discount.code || normCode,
    codeType: 'discount',
    discountId: dSnap.id
  };
}

async function getDiscountSnapshotByCode(code: string) {
  const normCode = String(code || '').toUpperCase().trim();
  const directSnap = await db.collection('discounts').doc(normCode).get();
  if (directSnap.exists) return directSnap;
  const codeQuery = await db.collection('discounts').where('code', '==', normCode).limit(1).get();
  return codeQuery.empty ? directSnap : codeQuery.docs[0];
}

async function incrementDiscountUsage(code: string) {
  const normCode = String(code || '').toUpperCase().trim();
  if (!normCode) return;
  const discountSnap = await getDiscountSnapshotByCode(normCode);
  if (!discountSnap.exists) return;
  await db.runTransaction(async (tx) => {
    await incrementDiscountUsageInTransaction(tx, discountSnap.ref);
  });
}

async function incrementDiscountUsageInTransaction(
  tx: admin.firestore.Transaction,
  discountRef: admin.firestore.DocumentReference
) {
  await assertDiscountUsableInTransaction(tx, discountRef);
  tx.update(discountRef, {
    usageCount: admin.firestore.FieldValue.increment(1),
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  });
}

async function assertDiscountUsableInTransaction(
  tx: admin.firestore.Transaction,
  discountRef: admin.firestore.DocumentReference
) {
  const freshSnap = await tx.get(discountRef);
  if (!freshSnap.exists) return;
  const discount = freshSnap.data() || {};
  const usageLimit = Number(discount.usageLimit || 0);
  const usageCount = Number(discount.usageCount || 0);
  if (!discount.active) {
    throw new Error('This promotional code has been deactivated.');
  }
  if (discount.expiresAt) {
    const expires = new Date(discount.expiresAt);
    if (expires.getTime() < Date.now()) {
      throw new Error('This promotional opportunity has expired.');
    }
  }
  if (usageLimit > 0 && usageCount >= usageLimit) {
    throw new Error('Promo code usage limit has been exceeded.');
  }
}

async function syncCustomerAfterOrder(orderData: any) {
  const email = String(orderData.customerEmail || '').toLowerCase().trim();
  if (!email) return;
  const customerId = orderData.customerId ? String(orderData.customerId) : '';
  const payload = {
    name: orderData.customerName || 'NOX Customer',
    email,
    phone: orderData.customerPhone || '',
    defaultShippingAddress: orderData.shippingAddress || {},
    emailConsent: orderData.emailConsent === true,
    lastOrderNumber: orderData.orderNumber || '',
    lastOrderAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  };
  const customers = db.collection('customers');
  const existingByEmail = await customers.where('email', '==', email).get().catch(() => null);
  const uidRef = customerId ? customers.doc(customerId) : null;
  const emailRef = customers.doc(email);
  const uidSnap = uidRef ? await uidRef.get().catch(() => null) : null;
  let previousOrderCount = 0;
  let previousTotalSpent = 0;
  if (existingByEmail) {
    existingByEmail.docs.forEach(docSnap => {
      const data = docSnap.data() || {};
      previousOrderCount = Math.max(previousOrderCount, Number(data.orderCount || 0));
      previousTotalSpent = Math.max(previousTotalSpent, Number(data.totalSpent || 0));
    });
  }
  if (uidSnap?.exists) {
    const data = uidSnap.data() || {};
    previousOrderCount = Math.max(previousOrderCount, Number(data.orderCount || 0));
    previousTotalSpent = Math.max(previousTotalSpent, Number(data.totalSpent || 0));
  }

  let customerRef = uidRef || emailRef;
  if (!customerId && existingByEmail && !existingByEmail.empty) {
    customerRef = existingByEmail.docs[0].ref;
  }

  const snap = await customerRef.get();
  if (!snap.exists) {
    await customerRef.set({
      ...payload,
      orderCount: previousOrderCount + 1,
      totalSpent: previousTotalSpent + Number(orderData.total || 0),
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
  } else {
    await customerRef.set({
      ...payload,
      orderCount: Math.max(previousOrderCount, Number(snap.data()?.orderCount || 0)) + 1,
      totalSpent: Math.max(previousTotalSpent, Number(snap.data()?.totalSpent || 0)) + Number(orderData.total || 0)
    }, { merge: true });
  }

  const duplicateRefs = new Map<string, FirebaseFirestore.DocumentReference>();
  if (uidSnap?.exists && uidRef && uidRef.path !== customerRef.path) duplicateRefs.set(uidRef.path, uidRef);
  if (emailRef.path !== customerRef.path) {
    const emailSnap = await emailRef.get().catch(() => null);
    if (emailSnap?.exists) duplicateRefs.set(emailRef.path, emailRef);
  }
  if (existingByEmail) {
    existingByEmail.docs.forEach(docSnap => {
      if (docSnap.ref.path !== customerRef.path) duplicateRefs.set(docSnap.ref.path, docSnap.ref);
    });
  }

  for (const duplicateRef of duplicateRefs.values()) {
    await duplicateRef.delete().catch((err) => {
      console.warn('Failed to remove duplicate customer record:', duplicateRef.path, err?.message || err);
    });
  }
}

function escapeHtml(value: any) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatMoney(value: any) {
  const amount = Number(value || 0);
  return `$${amount.toFixed(2)} CAD`;
}

function isValidEmail(value: any) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function normalizeGiftCardNumber(value: any) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 16 ? digits : '';
}

function normalizeGiftCardPin(value: any) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 3 ? digits : '';
}

function parseGiftCardCredential(value: any) {
  const raw = String(value || '').trim();
  const digits = raw.replace(/\D/g, '');
  return {
    cardNumber: digits.slice(0, 16),
    pin: digits.length >= 19 ? digits.slice(16, 19) : normalizeGiftCardPin(raw.split(/[-:\s|/]+/).pop() || '')
  };
}

function getGiftCardPinSecret() {
  const secret = process.env.GIFT_CARD_PIN_SECRET || process.env.STRIPE_SECRET_KEY;
  if (!secret) {
    throw new Error('GIFT_CARD_PIN_SECRET or STRIPE_SECRET_KEY must be configured before issuing gift cards.');
  }
  return secret;
}

function getGiftCardEncryptionKey() {
  return crypto.createHash('sha256').update(getGiftCardPinSecret()).digest();
}

function hashGiftCardPin(pin: string) {
  return crypto
    .createHmac('sha256', getGiftCardPinSecret())
    .update(pin)
    .digest('hex');
}

function encryptGiftCardPin(pin: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getGiftCardEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(pin, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

function decryptGiftCardPin(value: string) {
  try {
    const [ivRaw, tagRaw, encryptedRaw] = value.split('.');
    if (!ivRaw || !tagRaw || !encryptedRaw) return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', getGiftCardEncryptionKey(), Buffer.from(ivRaw, 'base64'));
    decipher.setAuthTag(Buffer.from(tagRaw, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(encryptedRaw, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

function formatGiftCardNumberForDisplay(cardNumber: string) {
  return String(cardNumber || '').replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1 ').trim();
}

function formatGiftCardNumberForEmail(cardNumber: string) {
  return String(cardNumber || '').replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1-').trim();
}

function formatGiftCardValueForEmail(value: any) {
  const amount = Number(value || 0);
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function formatGiftCardExpiryForEmail(value: string) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(raw);

  if (Number.isNaN(date.getTime())) return raw || 'N/A';

  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: '2-digit',
    year: 'numeric'
  });
}

function verifyGiftCardPin(pin: string, pinHash: string) {
  if (!pin || !pinHash) return false;
  const expected = hashGiftCardPin(pin);
  if (expected.length !== pinHash.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(pinHash));
}

function getGiftCardRuntimeStatus(card: any) {
  if (card.status !== 'active') return card.status || 'disabled';
  if (Number(card.balance || 0) <= 0) return 'redeemed';
  if (card.expiresAt && new Date(`${card.expiresAt}T23:59:59.999`).getTime() < Date.now()) return 'expired';
  return 'active';
}

async function generateUniqueGiftCardCredential() {
  const expires = new Date();
  expires.setFullYear(expires.getFullYear() + 5);
  const expiresAt = `${expires.getFullYear()}-${String(expires.getMonth() + 1).padStart(2, '0')}-${String(expires.getDate()).padStart(2, '0')}`;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const first = crypto.randomInt(1, 10).toString();
    let rest = '';
    for (let i = 0; i < 15; i += 1) rest += crypto.randomInt(0, 10).toString();
    const cardNumber = `${first}${rest}`;
    const exists = await db.collection('giftCredits').doc(cardNumber).get();
    if (!exists.exists) {
      return {
        cardNumber,
        pin: String(crypto.randomInt(0, 1000)).padStart(3, '0'),
        expiresAt
      };
    }
  }
  throw new Error('Could not generate a unique gift card number. Try again.');
}

function emailButtonHtml(label: string, href: string) {
  return `<div style="margin:22px 0;"><a href="${escapeHtml(href)}" style="display:inline-block;background:#b8b8b3;color:#000;text-decoration:none;padding:12px 18px;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;border:2px solid #111;">${escapeHtml(label)}</a></div>`;
}

async function getStripePaymentRisk(paymentIntentId: string) {
  if (!paymentIntentId) {
    return {
      stripeRiskLevel: 'not_available',
      stripeRiskReason: 'No Stripe PaymentIntent is attached to this order.'
    };
  }

  const stripe = getStripe();
  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ['latest_charge'] });
  const charge = (paymentIntent.latest_charge || null) as any;
  const outcome = charge?.outcome || {};
  return {
    stripeChargeId: charge?.id || '',
    stripeRiskLevel: outcome.risk_level || 'normal',
    stripeRiskScore: typeof outcome.risk_score === 'number' ? outcome.risk_score : null,
    stripeRiskReason: outcome.seller_message || outcome.network_status || paymentIntent.status || 'Stripe risk detail unavailable.'
  };
}

function formatAddress(address: any) {
  const parts = [
    address?.addressLine1,
    address?.addressLine2,
    address?.city,
    address?.state,
    address?.postalCode,
    address?.country
  ].filter(Boolean);

  return parts.join(', ');
}

function parseEmailRecipients(value: any) {
  return Array.from(new Set(String(value || '')
    .split(/[\s,;]+/)
    .map(email => email.toLowerCase().trim())
    .filter(email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))));
}

async function findOrderForManualEmail(orderLookup: string) {
  const cleanLookup = orderLookup.trim();
  if (!cleanLookup) return null;

  const directSnap = await db.collection('orders').doc(cleanLookup).get();
  if (directSnap.exists) {
    return { id: directSnap.id, ...directSnap.data() };
  }

  const orderSnap = await db.collection('orders')
    .where('orderNumber', '==', cleanLookup.toUpperCase())
    .limit(1)
    .get();

  if (orderSnap.empty) return null;
  return { id: orderSnap.docs[0].id, ...orderSnap.docs[0].data() };
}

async function findCustomerForManualEmail(email: string) {
  const cleanEmail = String(email || '').toLowerCase().trim();
  if (!cleanEmail) return null;

  const customerSnap = await db.collection('customers')
    .where('email', '==', cleanEmail)
    .limit(1)
    .get();

  if (!customerSnap.empty) {
    return { id: customerSnap.docs[0].id, ...customerSnap.docs[0].data() };
  }

  const orderSnap = await db.collection('orders')
    .where('customerEmail', '==', cleanEmail)
    .limit(1)
    .get()
    .catch(() => null);

  if (orderSnap && !orderSnap.empty) {
    const orderData = orderSnap.docs[0].data();
    return {
      email: cleanEmail,
      name: orderData.customerName || ''
    };
  }

  return null;
}

function buildManualEmailContent(template: string, subjectOverride: string, body: string, context: any) {
  const orderData = context?.orderData;
  const customerData = context?.customerData;
  const recipient = String(context?.recipient || '').toLowerCase().trim();
  const fallbackName = recipient ? recipient.split('@')[0].replace(/[._-]+/g, ' ') : '';
  const customerName = orderData?.customerName || customerData?.name || customerData?.displayName || fallbackName || 'NOX Customer';
  const orderNumber = orderData?.orderNumber || 'your order';
  const trackingNumber = context?.trackingNumber || orderData?.trackingNumber || '';
  const invoiceUrl = context?.invoiceUrl || orderData?.invoiceUrl || '';
  const carrier = context?.carrier || orderData?.carrier || 'the carrier';
  const tokenValues: Record<string, string> = {
    orderNumber: orderData?.orderNumber || '',
    customerName,
    customerEmail: orderData?.customerEmail || customerData?.email || recipient,
    total: orderData?.total != null ? formatMoney(orderData.total) : '',
    subtotal: orderData?.subtotal != null ? formatMoney(orderData.subtotal) : '',
    shippingTotal: orderData?.shippingTotal != null ? formatMoney(orderData.shippingTotal) : '',
    taxTotal: orderData?.taxTotal != null ? formatMoney(orderData.taxTotal) : '',
    invoiceUrl,
    trackingNumber,
    carrier,
    shippingAddress: formatAddress(orderData?.shippingAddress),
    siteUrl: (process.env.SITE_URL || 'https://www.noxafterhours.com').replace(/\/$/, ''),
    supportEmail: 'info@noxafterhours.com'
  };

  const presets: Record<string, { title: string; subject: string; body: string }> = {
    custom: {
      title: subjectOverride || 'A note from NOX. Afterhours',
      subject: subjectOverride || 'A note from NOX. Afterhours',
      body: body || 'Hi {customerName},\n\nThanks for being part of NOX. Afterhours.'
    },
    'auth-code': {
      title: 'Your verification code',
      subject: subjectOverride || 'Your NOX. Afterhours verification code',
      body: body || 'Hi {customerName},\n\nYour one-time verification code is:\n\n# {verificationCode}\n\nThis code expires shortly. If you did not request it, you can ignore this email.'
    },
    'order-confirmation': {
      title: 'Order Confirmed',
      subject: subjectOverride || `Order ${orderNumber} confirmed - NOX. Afterhours`,
      body: body || 'Hi {customerName},\n\n# Order {orderNumber} is confirmed\n\nYour total was **{total}**.\n\nShipping to: {shippingAddress}\n\nWe will email tracking as soon as the package is ready.'
    },
    'draft-invoice': {
      title: 'Your invoice is ready',
      subject: subjectOverride || `Invoice ${orderNumber} from NOX. Afterhours`,
      body: body || 'Hi {customerName},\n\n# Invoice {orderNumber} is ready\n\nYour draft order total is **{total}**.\n\nShipping to: {shippingAddress}\n\n[button:Pay secure invoice|{invoiceUrl}]\n\nThis invoice includes applicable shipping and tax based on the delivery address. If anything looks off, reply to this email before paying.'
    },
    'tracking-update': {
      title: 'Your order tracking is ready',
      subject: subjectOverride || `Tracking added for order ${orderNumber} - NOX. Afterhours`,
      body: body || 'Hi {customerName},\n\n# Tracking is ready for {orderNumber}\n\nCarrier: **{carrier}**\nTracking number: **{trackingNumber}**\n\nTracking updates can take a little time to appear after the carrier receives the package.'
    },
    waitlist: {
      title: 'Waitlist Update',
      subject: subjectOverride || 'NOX. Afterhours waitlist update',
      body: body || '# Waitlist update\n\nA new NOX. Afterhours update is ready. Thanks for waiting with us.\n\n[button:Shop NOX. Afterhours|{siteUrl}/shop]'
    },
    restock: {
      title: 'Restock Alert',
      subject: subjectOverride || 'NOX. Afterhours restock alert',
      body: body || '# Restock alert\n\nA piece you were watching has new stock available. Quantities may be limited.\n\n[button:View the shop|{siteUrl}/shop]'
    },
    newsletter: {
      title: 'NOX. Afterhours Update',
      subject: subjectOverride || 'NOX. Afterhours update',
      body: body || '# NOX. Afterhours update\n\nHere is the latest from NOX. Afterhours.'
    },
    'abandoned-cart': {
      title: 'Your cart is still saved',
      subject: subjectOverride || 'Your NOX. Afterhours cart is still saved',
      body: body || 'Hi {customerName},\n\nYou left a few pieces in your cart. If you still want them, your saved cart is waiting in your account.\n\n[button:Return to cart|{siteUrl}/cart]'
    },
    'post-purchase': {
      title: 'Thanks for your order',
      subject: subjectOverride || 'How did your NOX. Afterhours order feel?',
      body: body || 'Hi {customerName},\n\nThanks again for ordering from NOX. Afterhours. Once you have had a chance to wear your piece, we would love your feedback.\n\n[button:Review your pieces|{siteUrl}/account]'
    }
  };

  const preset = presets[template] || presets.custom;
  const manualReasons: Record<string, string> = {
    custom: 'NOX. Afterhours sent you a direct customer communication',
    'auth-code': 'you requested a verification code for a NOX. Afterhours customer account',
    'order-confirmation': 'you placed an order with NOX. Afterhours',
    'draft-invoice': 'a NOX. Afterhours draft invoice was prepared for you',
    'tracking-update': 'tracking information was added to your NOX. Afterhours order',
    'abandoned-cart': 'you created a NOX. Afterhours account and left items saved in your cart',
    'post-purchase': 'you placed an order with NOX. Afterhours',
    waitlist: 'you joined the NOX. Afterhours waitlist email list',
    restock: 'you signed up to receive NOX. Afterhours restock alert emails',
    newsletter: 'you are signed up to receive NOX. Afterhours newsletter emails'
  };
  const reason = manualReasons[template] || manualReasons.custom;
  const renderedBody = stripDuplicateLeadingEmailHeading(replaceManualEmailTokens(body || preset.body, tokenValues), preset.title, subjectOverride || preset.subject);
  const renderedSubject = replaceManualEmailTokens(subjectOverride || preset.subject, tokenValues);
  const html = noxEmailShell(preset.title, `
    <div style="color:#d7d7d7;font-size:14px;line-height:1.75;">${renderManualEmailBody(renderedBody)}</div>
    ${['waitlist', 'restock', 'newsletter', 'abandoned-cart', 'post-purchase'].includes(template) ? emailPreferencesButtonHtml() : ''}
  `, reason);
  const text = `NOX. Afterhours by The NOX Projects\n\n${stripManualEmailMarkup(renderedBody)}${['waitlist', 'restock', 'newsletter', 'abandoned-cart', 'post-purchase'].includes(template) ? `\n\nManage email preferences: ${getAccountUrl()}` : ''}\n\nYou've received this email because ${reason}.\nTerms & Conditions: ${getSitePageUrl('/terms-of-service')}\nPrivacy Policy: ${getSitePageUrl('/privacy-policy')}\n\ninfo@noxafterhours.com`;

  return {
    subject: renderedSubject,
    text,
    html
  };
}

function stripDuplicateLeadingEmailHeading(value: string, title: string, subject: string) {
  const normalize = (input: string) => String(input || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const titleNorm = normalize(title);
  const subjectNorm = normalize(subject);
  const lines = String(value || '').split(/\r?\n/);
  while (lines.length && !lines[0].trim()) lines.shift();
  if (!lines.length) return value;
  const first = lines[0].trim();
  const heading = first.match(/^#{1,3}\s+(.+)$/);
  if (!heading) return value;
  const headingNorm = normalize(heading[1]);
  if (headingNorm && (headingNorm === titleNorm || headingNorm === subjectNorm)) {
    lines.shift();
    while (lines.length && !lines[0].trim()) lines.shift();
    return lines.join('\n');
  }
  return value;
}

function replaceManualEmailTokens(value: string, tokens: Record<string, string>) {
  return String(value || '').replace(/\{([a-zA-Z0-9_]+)\}/g, (match, tokenName) => {
    const replacement = tokens[tokenName];
    return replacement ? replacement : match;
  });
}

function renderManualEmailBody(value: string) {
  const lines = String(value || '').split(/\r?\n/);
  return lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return '<div style="height:12px;line-height:12px;">&nbsp;</div>';

    const imageMatch = trimmed.match(/^\[image:([^|\]]+)(?:\|([^\]]+))?\]$/i);
    if (imageMatch) {
      return `<div style="margin:18px 0;"><img src="${escapeHtml(imageMatch[1].trim())}" alt="${escapeHtml(imageMatch[2] || 'NOX. Afterhours')}" style="max-width:100%;height:auto;border:2px solid #111;display:block;" /></div>`;
    }

    const buttonMatch = trimmed.match(/^\[button:([^|\]]+)\|([^\]]+)\]$/i);
    if (buttonMatch) {
      return `<div style="margin:22px 0;"><a href="${escapeHtml(buttonMatch[2].trim())}" style="display:inline-block;background:#b8b8b3;color:#000;text-decoration:none;padding:12px 18px;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;border:2px solid #111;">${escapeInlineManualEmailMarkup(buttonMatch[1].trim())}</a></div>`;
    }

    if (trimmed.startsWith('### ')) {
      return `<h3 style="font-size:16px;line-height:1.35;margin:16px 0 8px;color:#111;">${escapeInlineManualEmailMarkup(trimmed.slice(4))}</h3>`;
    }

    if (trimmed.startsWith('## ')) {
      return `<h2 style="font-size:20px;line-height:1.25;margin:18px 0 10px;color:#111;">${escapeInlineManualEmailMarkup(trimmed.slice(3))}</h2>`;
    }

    if (trimmed.startsWith('# ')) {
      return `<h1 style="font-size:26px;line-height:1.2;margin:20px 0 12px;color:#111;">${escapeInlineManualEmailMarkup(trimmed.slice(2))}</h1>`;
    }

    return `<p style="margin:0 0 10px;color:#d7d7d7;font-size:14px;line-height:1.75;">${escapeInlineManualEmailMarkup(line)}</p>`;
  }).join('');
}

function escapeInlineManualEmailMarkup(value: string) {
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, '<strong style="color:#fff;font-weight:700;">$1</strong>')
    .replace(/\*(.+?)\*/g, '<em style="color:#f1f1f1;">$1</em>');
}

function stripManualEmailMarkup(value: string) {
  return String(value || '')
    .replace(/^\[image:[^\]]+\]$/gmi, '[image]')
    .replace(/^\[button:([^|\]]+)\|([^\]]+)\]$/gmi, '$1: $2')
    .replace(/(^|\n)#{1,3}\s/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1');
}

async function sendOrderConfirmationEmail(orderData: any, options: { notifyAdmin?: boolean } = {}) {
  const siteUrl = (process.env.SITE_URL || 'https://www.noxafterhours.com').replace(/\/$/, '');
  const itemRows = (orderData.items || []).map((item: any) => {
    const unitPrice = Number(item.price || 0);
    const lineTotal = unitPrice * Number(item.quantity || 1);
    const imageUrl = String(item.image || item.imageUrl || (Array.isArray(item.images) ? item.images[0] : '') || '').trim();
    const productKey = String(item.slug || item.productSlug || item.productId || '').trim();
    const productUrl = productKey ? `${siteUrl}/product/${encodeURIComponent(productKey)}` : siteUrl;
    const preorderLabel = item.preorder === true ? '<div style="color:#8a6b36;font-size:10px;letter-spacing:.16em;text-transform:uppercase;margin-top:6px;">Preorder item</div>' : '';
    return `
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #222;">
          <table role="presentation" style="width:100%;border-collapse:collapse;">
            <tr>
              <td style="width:64px;vertical-align:top;padding-right:14px;">
                <a href="${escapeHtml(productUrl)}" style="display:block;text-decoration:none;">
                  ${imageUrl ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(item.name)}" style="width:56px;height:70px;object-fit:contain;border:2px solid #111;border-radius:10px;background:#d7d7d5;display:block;" />` : `<div style="width:56px;height:70px;border:2px solid #111;border-radius:10px;background:#ececea;"></div>`}
                </a>
              </td>
              <td style="vertical-align:middle;">
                <a href="${escapeHtml(productUrl)}" style="color:#111;text-decoration:underline;font-weight:700;">${escapeHtml(item.name)}</a>
                <div style="color: #777; font-size: 11px; margin-top: 4px;">Size: ${escapeHtml(item.size)} / Color: ${escapeHtml(item.color)} / Qty: ${escapeHtml(item.quantity)}</div>
                ${preorderLabel}
              </td>
            </tr>
          </table>
        </td>
        <td style="padding: 12px 0; border-bottom: 1px solid #222; color: #ddd; text-align: right;">${formatMoney(lineTotal)}</td>
      </tr>
    `;
  }).join('');

  const promoDiscount = Number(orderData.promoDiscount || 0);
  const giftCardDiscount = Number(orderData.giftCardDiscount || 0);
  const fallbackDiscount = Math.max(0, Number(orderData.discountTotal || 0) - promoDiscount - giftCardDiscount);
  const discountLines = [
    promoDiscount > 0 ? `<tr><td style="padding: 4px 0; color: #888;">Discount code${orderData.promoCode || orderData.discountCode ? ` (${escapeHtml(orderData.promoCode || orderData.discountCode)})` : ''}</td><td style="padding: 4px 0; text-align: right; color: #ddd;">-${formatMoney(promoDiscount)}</td></tr>` : '',
    giftCardDiscount > 0 ? `<tr><td style="padding: 4px 0; color: #888;">Gift card${orderData.giftCardCode ? ` (ending ${escapeHtml(String(orderData.giftCardCode).replace(/\D/g, '').slice(-4))})` : ''}</td><td style="padding: 4px 0; text-align: right; color: #ddd;">-${formatMoney(giftCardDiscount)}</td></tr>` : '',
    fallbackDiscount > 0 ? `<tr><td style="padding: 4px 0; color: #888;">Discount</td><td style="padding: 4px 0; text-align: right; color: #ddd;">-${formatMoney(fallbackDiscount)}</td></tr>` : ''
  ].join('');

  const shippingAddress = formatAddress(orderData.shippingAddress);
  const customerPhone = String(orderData.customerPhone || orderData.shippingAddress?.phone || '').trim();
  const customerPhoneLine = customerPhone ? `Phone: ${customerPhone}` : '';
  const customerPhoneHtml = customerPhone
    ? `<div style="color:#ddd;line-height:1.6;margin-top:4px;">Phone: ${escapeHtml(customerPhone)}</div>`
    : '';
  const hasPreorderItems = orderData.hasPreorderItems === true || (orderData.items || []).some((item: any) => item.preorder === true);
  const subject = `Order ${orderData.orderNumber} confirmed - NOX. Afterhours`;
  const text = [
    `NOX. Afterhours by The NOX Projects`,
    ``,
    `Order confirmed: ${orderData.orderNumber}`,
    `Customer: ${orderData.customerName}`,
    `Email: ${orderData.customerEmail}`,
    customerPhoneLine,
    ``,
    `Items:`,
    ...(orderData.items || []).map((item: any) => `- ${item.name} | Size: ${item.size} | Color: ${item.color} | Qty: ${item.quantity} | ${formatMoney(Number(item.price || 0) * Number(item.quantity || 1))}`),
    ``,
    `Subtotal: ${formatMoney(orderData.subtotal)}`,
    promoDiscount > 0 ? `Discount code: -${formatMoney(promoDiscount)}` : '',
    giftCardDiscount > 0 ? `Gift card: -${formatMoney(giftCardDiscount)}` : '',
    fallbackDiscount > 0 ? `Discount: -${formatMoney(fallbackDiscount)}` : '',
    `Shipping: ${formatMoney(orderData.shippingTotal)}`,
    `Tax: ${formatMoney(orderData.taxTotal)}`,
    `Total: ${formatMoney(orderData.total)}`,
    ``,
    `Ship to: ${shippingAddress}`,
    ``,
    hasPreorderItems ? `Preorder note: Some items in this order are preorder. We'll email you when they're back in stock and being delivered.` : '',
    hasPreorderItems ? `` : '',
    `Processing usually takes 3-5 business days. Shipping usually takes 7-14 business days after processing, excluding weekends and holidays.`,
    ``,
    `You've received this email because you placed an order with NOX. Afterhours.`,
    `Terms & Conditions: ${getSitePageUrl('/terms-of-service')}`,
    `Privacy Policy: ${getSitePageUrl('/privacy-policy')}`
  ].filter(Boolean).join('\n');

  const orderDetailsHtml = `
      <p style="color: #aaa; margin: 0 0 24px;">Order <strong style="color: #fff;">${escapeHtml(orderData.orderNumber)}</strong> has been paid successfully.</p>

      <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
        ${itemRows}
      </table>

      <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 13px;">
        <tr><td style="padding: 4px 0; color: #888;">Subtotal</td><td style="padding: 4px 0; text-align: right; color: #ddd;">${formatMoney(orderData.subtotal)}</td></tr>
        ${discountLines}
        <tr><td style="padding: 4px 0; color: #888;">Shipping</td><td style="padding: 4px 0; text-align: right; color: #ddd;">${formatMoney(orderData.shippingTotal)}</td></tr>
        <tr><td style="padding: 4px 0; color: #888;">Tax</td><td style="padding: 4px 0; text-align: right; color: #ddd;">${formatMoney(orderData.taxTotal)}</td></tr>
        <tr><td style="padding: 12px 0 0; color: #fff; font-weight: 700; border-top: 1px solid #222;">Total</td><td style="padding: 12px 0 0; text-align: right; color: #fff; font-weight: 700; border-top: 1px solid #222;">${formatMoney(orderData.total)}</td></tr>
      </table>

      <div style="border-top: 1px solid #222; padding-top: 18px; margin-top: 22px;">
        <div style="font-size: 11px; letter-spacing: 0.2em; color: #888; text-transform: uppercase; margin-bottom: 8px;">Shipping Address</div>
        <div style="color: #ddd; line-height: 1.6;">${escapeHtml(orderData.customerName)}<br />${escapeHtml(shippingAddress)}</div>
        ${customerPhoneHtml}
      </div>

      ${hasPreorderItems ? '<p style="color:#8a6b36;background:#f5ead8;border:1px solid #d7c39f;border-radius:10px;padding:12px;font-size:12px;line-height:1.6;margin-top:20px;">Some items in this order are preorder. We will email you when they are back in stock and being delivered.</p>' : ''}
      <p style="color: #777; font-size: 12px; line-height: 1.6; margin-top: 24px;">Processing usually takes 3-5 business days. Shipping usually takes 7-14 business days after processing, excluding weekends and holidays. Tracking will be emailed when your order ships.</p>
    `;
  const html = noxEmailShell('Order Confirmed', orderDetailsHtml, 'you placed an order with NOX. Afterhours');

  await sendNoxEmail(orderData.customerEmail, subject, text, html);

  if (options.notifyAdmin !== false) {
    try {
      const adminOrderSubject = `NOX: NEW ORDER ${orderData.orderNumber}`;
      const adminMessageId = `<nox-new-order-${String(orderData.orderNumber || '').replace(/[^a-z0-9]/gi, '')}-${Date.now()}@noxafterhours.com>`;
      await sendNoxEmail(
        ORDER_NOTIFICATION_EMAIL,
        adminOrderSubject,
        text,
        noxEmailShell(adminOrderSubject, orderDetailsHtml, 'a new order was placed with NOX. Afterhours'),
        {
          messageId: adminMessageId,
          headers: {
            'X-Entity-Ref-ID': adminMessageId,
            'X-NOX-Order-Number': String(orderData.orderNumber || ''),
            'X-NOX-Notification-Type': 'new-order'
          }
        }
      );
    } catch (err) {
      console.error('Admin new order notification email failed:', err);
    }
  }
}

async function sendTrackingEmail(orderData: any, carrier: string, trackingNumber: string) {
  const shippingAddress = formatAddress(orderData.shippingAddress);
  const subject = `Tracking added for order ${orderData.orderNumber} - NOX. Afterhours`;
  const itemLine = orderData.trackedItemName ? `Item: ${orderData.trackedItemName}` : '';
  const text = [
    'NOX. Afterhours by The NOX Projects',
    '',
    `Tracking has been added to order ${orderData.orderNumber}.`,
    itemLine,
    `Carrier: ${carrier || 'Carrier not specified'}`,
    `Tracking number: ${trackingNumber}`,
    '',
    `Ship to: ${shippingAddress}`,
    '',
    'Tracking updates may take time to appear after the carrier receives the package.',
    '',
    `You've received this email because tracking information was added to your NOX. Afterhours order.`,
    `Terms & Conditions: ${getSitePageUrl('/terms-of-service')}`,
    `Privacy Policy: ${getSitePageUrl('/privacy-policy')}`
  ].filter(Boolean).join('\n');
  const html = noxEmailShell('Your order tracking is ready', `
    <p style="color:#cfcfcf;font-size:14px;line-height:1.7;margin:0 0 18px;">Tracking information has been added to your NOX. Afterhours order.</p>
    <div style="background:#0b0b0b;border:1px solid #252525;padding:18px;margin:20px 0;">
      <div style="color:#888;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Order</div>
      <div style="color:#fff;font-weight:700;margin-bottom:14px;">${escapeHtml(orderData.orderNumber)}</div>
      ${orderData.trackedItemName ? `<div style="color:#888;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Item</div><div style="color:#fff;font-weight:700;margin-bottom:14px;">${escapeHtml(orderData.trackedItemName)}</div>` : ''}
      <div style="color:#888;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Carrier</div>
      <div style="color:#fff;font-weight:700;margin-bottom:14px;">${escapeHtml(carrier || 'Carrier not specified')}</div>
      <div style="color:#888;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Tracking Number</div>
      <div style="color:#fff;font-weight:700;word-break:break-word;">${escapeHtml(trackingNumber)}</div>
    </div>
    <p style="color:#888;font-size:13px;line-height:1.7;margin:0;">Tracking updates may take time to appear after the carrier receives the package.</p>
  `, 'tracking information was added to your NOX. Afterhours order');

  await sendNoxEmail(orderData.customerEmail, subject, text, html);
}

async function sendGiftCardBuyerConfirmationEmail(details: { buyerEmail: string; buyerName: string; recipientName: string; recipientEmail: string; amount: number }) {
  const html = noxEmailShell('Gift Card Sent', `
    <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#111;">Hi ${escapeHtml(details.buyerName || 'NOX Customer')},</p>
    <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#111;">Your ${escapeHtml(formatMoney(details.amount))} NOX. Afterhours gift card has been sent to ${escapeHtml(details.recipientName)} at ${escapeHtml(details.recipientEmail)}.</p>
    <div style="border:2px solid #111;border-radius:14px;padding:16px;background:#ececea;margin:18px 0;">
      <p style="margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.18em;color:#444;">Delivery details</p>
      <p style="margin:0;color:#111;font-size:14px;line-height:1.7;"><strong>Recipient:</strong> ${escapeHtml(details.recipientName)}</p>
      <p style="margin:0;color:#111;font-size:14px;line-height:1.7;"><strong>Email:</strong> ${escapeHtml(details.recipientEmail)}</p>
      <p style="margin:0;color:#111;font-size:14px;line-height:1.7;"><strong>Value:</strong> ${escapeHtml(formatMoney(details.amount))}</p>
    </div>
    <p style="font-size:13px;line-height:1.7;margin:0;color:#444;">For privacy and security, the card number and PIN were only sent to the recipient.</p>
  `, 'you purchased a NOX. Afterhours gift card');
  const text = [
    `Hi ${details.buyerName || 'NOX Customer'},`,
    '',
    `Your ${formatMoney(details.amount)} NOX. Afterhours gift card has been sent to ${details.recipientName} at ${details.recipientEmail}.`,
    'For privacy and security, the card number and PIN were only sent to the recipient.'
  ].join('\n');
  await sendNoxEmail(details.buyerEmail, 'Your NOX. Afterhours gift card was sent', text, html);
}

async function finalizeGiftCardPaymentIntent(paymentIntent: Stripe.PaymentIntent) {
  if (paymentIntent.metadata?.noxCheckoutType !== 'gift_card_purchase') {
    throw new Error('PaymentIntent is not a gift card purchase.');
  }

  const pendingRef = db.collection('pendingGiftCardPurchases').doc(paymentIntent.id);
  const existingCard = await db.collection('giftCredits').where('stripePaymentIntentId', '==', paymentIntent.id).limit(1).get();
  if (!existingCard.empty) {
    const pendingSnap = await pendingRef.get();
    const pending = pendingSnap.exists ? pendingSnap.data() || {} : {};
    const existingData = existingCard.docs[0].data() || {};
    return {
      deliveryMode: pending.deliveryMode || paymentIntent.metadata?.deliveryMode || 'self',
      recipientEmail: existingData.recipientEmail || existingData.customerEmail || pending.recipientEmail || '',
      cardLast4: existingData.cardLast4 || String(existingCard.docs[0].id).slice(-4)
    };
  }

  const { cardNumber, pin, expiresAt } = await generateUniqueGiftCardCredential();
  const issued = await db.runTransaction(async (tx) => {
    const pendingSnap = await tx.get(pendingRef);
    const pending = pendingSnap.exists ? pendingSnap.data() || {} : {};

    if (pending.status === 'paid' && pending.cardNumber) {
      return {
        alreadyIssued: true,
        deliveryMode: pending.deliveryMode || 'self',
        recipientEmail: pending.recipientEmail || pending.buyerEmail || '',
        cardLast4: String(pending.cardNumber).slice(-4),
        cardNumber: String(pending.cardNumber),
        pin: '',
        expiresAt: String(pending.expiresAt || ''),
        amount: Number(pending.amount || 0),
        buyerName: String(pending.buyerName || 'NOX Customer'),
        buyerEmail: String(pending.buyerEmail || ''),
        recipientName: String(pending.recipientName || pending.buyerName || 'NOX Customer')
      };
    }

    const amount = Math.round(Number(pending.amount || paymentIntent.metadata?.amount || (paymentIntent.amount_received / 100)) * 100) / 100;
    const paidAmount = Math.round(Number(paymentIntent.amount_received || 0));
    const expectedAmount = Math.round(amount * 100);
    const buyerName = String(pending.buyerName || paymentIntent.metadata?.buyerName || 'NOX Customer').trim();
    const buyerEmail = String(pending.buyerEmail || paymentIntent.metadata?.buyerEmail || paymentIntent.receipt_email || '').toLowerCase().trim();
    const deliveryMode = String(pending.deliveryMode || paymentIntent.metadata?.deliveryMode || 'self') === 'gift' ? 'gift' : 'self';
    const recipientName = String(pending.recipientName || paymentIntent.metadata?.recipientName || buyerName).trim();
    const recipientEmail = String(pending.recipientEmail || paymentIntent.metadata?.recipientEmail || buyerEmail).toLowerCase().trim();

    if (!amount || amount <= 0 || paidAmount !== expectedAmount || !isValidEmail(buyerEmail) || !isValidEmail(recipientEmail)) {
      throw new Error('Gift card purchase data is incomplete or payment amount changed.');
    }

    const giftRef = db.collection('giftCredits').doc(cardNumber);
    tx.create(giftRef, {
      code: cardNumber,
      cardNumber,
      cardLast4: cardNumber.slice(-4),
      pinHash: hashGiftCardPin(pin),
      pinEncrypted: encryptGiftCardPin(pin),
      expiresAt,
      customerEmail: recipientEmail,
      purchaserEmail: buyerEmail,
      purchaserName: buyerName,
      recipientName,
      recipientEmail,
      initialValue: amount,
      balance: amount,
      status: 'active',
      source: 'customer_purchase',
      stripePaymentIntentId: paymentIntent.id,
      note: deliveryMode === 'gift' ? `Gift purchased by ${buyerName} for ${recipientName}` : 'Customer purchased digital gift card',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    tx.set(pendingRef, {
      paymentIntentId: paymentIntent.id,
      amount,
      buyerName,
      buyerEmail,
      deliveryMode,
      recipientName,
      recipientEmail,
      status: 'paid',
      cardNumber,
      cardLast4: cardNumber.slice(-4),
      expiresAt,
      paidAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    return {
      alreadyIssued: false,
      deliveryMode,
      recipientEmail,
      cardLast4: cardNumber.slice(-4),
      cardNumber,
      pin,
      expiresAt,
      amount,
      buyerName,
      buyerEmail,
      recipientName
    };
  });

  if (!issued.alreadyIssued) {
    await sendGiftCardEmail({
      customerEmail: issued.recipientEmail,
      cardNumber: issued.cardNumber,
      pin: issued.pin,
      expiresAt: issued.expiresAt,
      amount: issued.amount,
      recipientName: issued.recipientName,
      purchaserName: issued.buyerName,
      gifted: issued.deliveryMode === 'gift'
    });

    if (issued.deliveryMode === 'gift' && issued.buyerEmail !== issued.recipientEmail) {
      await sendGiftCardBuyerConfirmationEmail({
        buyerEmail: issued.buyerEmail,
        buyerName: issued.buyerName,
        recipientName: issued.recipientName,
        recipientEmail: issued.recipientEmail,
        amount: issued.amount
      });
    }
  }

  return {
    deliveryMode: issued.deliveryMode,
    recipientEmail: issued.recipientEmail,
    cardLast4: issued.cardLast4
  };
}

async function generateUniqueOrderNumber() {
  const counterRef = db.collection('counters').doc('orders');

  return db.runTransaction(async (transaction) => {
    const counterSnap = await transaction.get(counterRef);
    const current = counterSnap.exists ? Number(counterSnap.data()?.nextOrderNumber || 30121) : 30121;
    const next = current + 1;

    transaction.set(counterRef, {
      nextOrderNumber: next,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    return `NOX-${String(current).padStart(6, '0')}`;
  });
}

async function finalizePaidPaymentIntent(paymentIntent: Stripe.PaymentIntent) {
  const existing = await db.collection('orders').where('stripePaymentIntentId', '==', paymentIntent.id).get();
  if (!existing.empty) {
    console.log('Order already written for PaymentIntent:', paymentIntent.id);
    const existingRef = existing.docs[0].ref;
    const existingOrder = { id: existingRef.id, ...existing.docs[0].data() };

    if (!(existingOrder as any).confirmationEmailSent) {
      try {
        await sendOrderConfirmationEmail(existingOrder);
        await existingRef.update({
          confirmationEmailSent: true,
          confirmationEmailSentAt: admin.firestore.FieldValue.serverTimestamp(),
          confirmationEmailError: admin.firestore.FieldValue.delete(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
      } catch (err: any) {
        await existingRef.update({
          confirmationEmailSent: false,
          confirmationEmailError: err.message || String(err),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
      }
    }

    return existingOrder;
  }

  const pendingRef = db.collection('pendingCheckouts').doc(paymentIntent.id);
  const pendingSnap = await pendingRef.get();
  if (!pendingSnap.exists) {
    console.error('PaymentIntent lacks pending checkout payload:', paymentIntent.id);
    throw new Error('Missing pending checkout payload.');
  }

  const pending = pendingSnap.data() || {};
  const items = Array.isArray(pending.items) ? pending.items : [];
  if (items.length === 0) {
    throw new Error('Pending checkout is missing order items.');
  }
  assertPendingCheckoutFresh(pending);
  const stripeAmountReceived = Math.round(Number(paymentIntent.amount_received || 0));
  const pendingAmount = Math.round(Number(pending.total || 0) * 100);
  if (stripeAmountReceived !== pendingAmount) {
    throw new Error('Paid amount does not match the trusted checkout total.');
  }

  const orderNumber = await generateUniqueOrderNumber();
  const stripeRisk = await getStripePaymentRisk(paymentIntent.id).catch((err) => {
    console.warn('Stripe risk lookup failed:', err.message || err);
    return {};
  });

  const orderData = {
    orderNumber,
    stripeSessionId: '',
    stripePaymentIntentId: paymentIntent.id,
    customerName: pending.customerName || paymentIntent.shipping?.name || 'NOX Customer',
    customerId: String(pending.customerId || ''),
    customerEmail: String(pending.customerEmail || paymentIntent.receipt_email || '').toLowerCase().trim(),
    customerPhone: pending.customerPhone || paymentIntent.shipping?.phone || '',
    shippingAddress: pending.shippingAddress || {
      addressLine1: paymentIntent.shipping?.address?.line1 || '',
      addressLine2: paymentIntent.shipping?.address?.line2 || '',
      city: paymentIntent.shipping?.address?.city || '',
      state: paymentIntent.shipping?.address?.state || '',
      postalCode: paymentIntent.shipping?.address?.postal_code || '',
      country: paymentIntent.shipping?.address?.country || ''
    },
    billingAddress: pending.billingAddress || pending.shippingAddress || {},
    items,
    hasPreorderItems: pending.hasPreorderItems === true || items.some((item: any) => item.preorder === true),
    subtotal: Number(pending.subtotal || 0),
    discountCode: pending.discountCode || '',
    discountCodeType: pending.discountCodeType || '',
    discountTotal: Number(pending.discountTotal || 0),
    promoCode: pending.promoCode || '',
    promoDiscount: Number(pending.promoDiscount || 0),
    giftCardCode: pending.giftCardCode || '',
    giftCardDiscount: Number(pending.giftCardDiscount || 0),
    shippingTotal: Number(pending.shippingTotal || 0),
    taxTotal: Number(pending.taxTotal || 0),
    total: Number(pending.total || (paymentIntent.amount_received / 100)),
    currency: 'CAD',
    paymentStatus: 'paid',
    fulfillmentStatus: 'unfulfilled',
    amountRefunded: 0,
    refundableAmount: Number(pending.total || (paymentIntent.amount_received / 100)),
    ...stripeRisk,
    statusTimeline: [
      { status: 'placed', label: 'Order placed', at: admin.firestore.Timestamp.now() },
      { status: 'paid', label: 'Payment confirmed', at: admin.firestore.Timestamp.now() }
    ],
    emailConsent: pending.emailConsent === true,
    confirmationEmailSent: false,
    confirmationEmailError: '',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  };

  if (!orderData.customerEmail) {
    throw new Error('Paid checkout is missing customer email.');
  }

  const orderRef = db.collection('orders').doc();
  const promoUsageCode = pending.promoCode || (pending.discountCode && pending.discountCodeType !== 'gift_credit' ? pending.discountCode : '');
  const promoUsageSnap = promoUsageCode ? await getDiscountSnapshotByCode(promoUsageCode) : null;
  if (promoUsageCode && !promoUsageSnap?.exists) {
    throw new Error('Promo code is no longer valid.');
  }
  const promoUsageRef = promoUsageSnap?.exists ? promoUsageSnap.ref : null;
  await db.runTransaction(async (tx) => {
    const freshPendingSnap = await tx.get(pendingRef);
    if (!freshPendingSnap.exists) {
      throw new Error('Missing pending checkout payload.');
    }
    const freshPending = freshPendingSnap.data() || {};
    if (freshPending.status === 'paid') {
      throw new Error('Checkout has already been finalized.');
    }
    assertPendingCheckoutFresh(freshPending);

    const currentSubtotal = await validateCheckoutItemsForFulfillment(tx, items);
    assertMoneyClose(currentSubtotal, Number(pending.subtotal || 0), 'Cart subtotal');
    assertMoneyClose(calculateShippingTotal(items, pending.shippingAddress?.country), Number(pending.shippingTotal || 0), 'Shipping total');
    const giftRedemption = pending.discountCode && pending.discountCodeType === 'gift_credit'
      ? await getGiftCardRedemptionInTransaction(tx, pending.giftCardCode || pending.discountCode, Number(pending.giftCardDiscount || 0))
      : null;
    if (promoUsageRef) {
      await assertDiscountUsableInTransaction(tx, promoUsageRef);
    }

    for (const item of items) {
      if (item.preorder === true) continue;
      const productRef = db.collection('products').doc(item.productId);
      tx.update(productRef, {
        inventory: admin.firestore.FieldValue.increment(-item.quantity),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    }

    if (giftRedemption) {
      tx.update(giftRedemption.creditRef, {
        balance: giftRedemption.nextBalance,
        lastUsedOrderNumber: orderNumber,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    }
    if (promoUsageRef) {
      tx.update(promoUsageRef, {
        usageCount: admin.firestore.FieldValue.increment(1),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    }

    tx.set(orderRef, orderData);
    tx.update(pendingRef, {
      status: 'paid',
      orderNumber,
      orderId: orderRef.id,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
  });
  console.log(`Embedded payment order ${orderNumber} securely persisted inside Firebase DB.`);

  try {
    await syncCustomerAfterOrder({ ...orderData, customerId: pending.customerId || '' });
  } catch (err) {
    console.error('Customer profile synchronization failed:', err);
  }

  try {
    await sendOrderConfirmationEmail(orderData);
    await orderRef.update({
      confirmationEmailSent: true,
      confirmationEmailSentAt: admin.firestore.FieldValue.serverTimestamp(),
      confirmationEmailError: admin.firestore.FieldValue.delete(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
  } catch (err: any) {
    await orderRef.update({
      confirmationEmailSent: false,
      confirmationEmailError: err.message || String(err),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    console.error('Order confirmation email failed:', err);
  }

  return { id: orderRef.id, ...orderData };
}

async function finalizeDraftCheckoutSession(session: Stripe.Checkout.Session) {
  const orderId = String(session.metadata?.orderId || '').trim();
  if (!orderId) return;

  const orderRef = db.collection('orders').doc(orderId);
  const orderSnap = await orderRef.get();
  if (!orderSnap.exists) return;

  const paymentIntentId = typeof session.payment_intent === 'string'
    ? session.payment_intent
    : (session.payment_intent as any)?.id || '';
  const risk = paymentIntentId
    ? await getStripePaymentRisk(paymentIntentId).catch(() => ({}))
    : {};

  await orderRef.update({
    stripeCheckoutSessionId: session.id,
    stripePaymentIntentId: paymentIntentId,
    paymentStatus: 'paid',
    invoiceStatus: 'paid',
    fulfillmentStatus: 'unfulfilled',
    amountRefunded: 0,
    refundableAmount: Number((orderSnap.data() || {}).total || 0),
    ...risk,
    statusTimeline: admin.firestore.FieldValue.arrayUnion({
      status: 'paid',
      label: 'Draft invoice paid through Stripe',
      at: admin.firestore.Timestamp.now()
    }),
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  });
}

// Seeding and Data Cleanup Script on startup
async function bootstrapDatabase() {
  console.log('Running database seeding and cleanup checks...');
  try {
    // 1. Purge all default/demo products
    const productsSnapshot = await db.collection('products').get();
    for (const docSnap of productsSnapshot.docs) {
      const data = docSnap.data();
      const id = docSnap.id;
      const slug = data.slug || '';
      
      const isDemo = id.startsWith('prod-') || 
                     ['vortex-heavyweight-hoodie', 'chrono-deconstructed-tee', 'terrain-technical-cargos', 'element-strapback-cap'].includes(slug);
      
      if (isDemo) {
        console.log(`Deleting demo product from Firebase: ${id} (${slug})`);
        await db.collection('products').doc(id).delete();
      }
    }

    // 2. Seed any missing default core categories without overwriting existing category edits.
    const categoryCollection = db.collection('categories');
    const categoriesSnapshot = await categoryCollection.get();
    const existingCategoryIds = new Set(categoriesSnapshot.docs.map(docSnap => docSnap.id));
    const existingCategorySlugs = new Set(categoriesSnapshot.docs.map(docSnap => String(docSnap.data().slug || '').toLowerCase()).filter(Boolean));
    const defaultCats = [
      {
        id: 'hoodies',
        name: 'Hoodies',
        slug: 'hoodies',
        description: 'Premium NOX Afterhours hoodies and heavyweight layers.',
        image: '',
        sortOrder: 1
      },
      {
        id: 't-shirts',
        name: 'T-Shirts',
        slug: 't-shirts',
        description: 'Everyday NOX Afterhours graphic and essential tees.',
        image: '',
        sortOrder: 2
      },
      {
        id: 'pants',
        name: 'Pants',
        slug: 'pants',
        description: 'Streetwear pants, sweats, and bottoms.',
        image: '',
        sortOrder: 3
      },
      {
        id: 'activewear',
        name: 'Activewear',
        slug: 'activewear',
        description: 'Performance-inspired activewear and training pieces.',
        image: '',
        sortOrder: 4
      },
      {
        id: 'accessories',
        name: 'Accessories',
        slug: 'accessories',
        description: 'Finishing pieces, hats, bags, and NOX Afterhours essentials.',
        image: '',
        sortOrder: 5
      }
    ];

    for (const cat of defaultCats) {
      if (!existingCategoryIds.has(cat.id) && !existingCategorySlugs.has(cat.slug)) {
        await categoryCollection.doc(cat.id).set({
          name: cat.name,
          slug: cat.slug,
          description: cat.description,
          image: cat.image,
          status: 'active',
          sortOrder: cat.sortOrder,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`Successfully seeded category: ${cat.name}`);
      }
    }

    // 3. Seed practical customer-facing FAQs without overwriting admin edits.
    const faqCollection = db.collection('faqs');
    const faqsSnapshot = await faqCollection.get();
    const existingFaqIds = new Set(faqsSnapshot.docs.map(docSnap => docSnap.id));
    const defaultFaqs = [
      {
        id: 'faq-shipping-time',
        question: 'When will my order ship?',
        answer: 'Orders usually process within 3 to 5 business days after payment is received. Delivery timing depends on the carrier, destination, customs, weather, and high-volume periods. Tracking is emailed when it is available.',
        sortOrder: 1
      },
      {
        id: 'faq-shipping-cost',
        question: 'How much is shipping?',
        answer: 'Canada and US orders ship at $15.00 CAD for each new product, plus $5.00 CAD for each duplicate item of that product. Orders outside Canada and the US ship at $20.00 CAD for each new product, plus $7.50 CAD for each duplicate item.',
        sortOrder: 2
      },
      {
        id: 'faq-account-checkout',
        question: 'Do I need an account to checkout?',
        answer: 'Yes. Customers must create or sign in to an account before checkout so order history, saved address details, and checkout updates can be connected to the right customer profile.',
        sortOrder: 3
      },
      {
        id: 'faq-size-color',
        question: 'Do I need to choose a size and color before adding to cart?',
        answer: 'Yes. If a product has size or color options, you must select the available size and color before adding it to your cart. If an option is unavailable, it may be sold out or not offered for that item.',
        sortOrder: 4
      },
      {
        id: 'faq-returns',
        question: 'Can I return or exchange an item?',
        answer: 'Return requests must be submitted within 14 days of delivery. Standard refunds are reviewed only for confirmed defective items, incorrect items, or the wrong size sent by NOX. Afterhours. Customer-choice returns are not standard eligible unless required by law. Discretionary exceptions may be credited as a NOX. Afterhours store gift card or store credit, not refunded to the original payment method unless required by law.',
        sortOrder: 5
      },
      {
        id: 'faq-restocks',
        question: 'Will sold-out products restock?',
        answer: 'Many NOX. Afterhours pieces are limited drops and may not restock after they sell out. If a restock alert or waitlist is available, use it to register interest.',
        sortOrder: 6
      },
      {
        id: 'faq-taxes',
        question: 'How are taxes and duties calculated?',
        answer: 'Canadian sales tax is calculated from the shipping address when it is provided. International orders may be zero-rated for Canadian sales tax, but customs duties, import fees, or local taxes may be charged by the destination country.',
        sortOrder: 7
      },
      {
        id: 'faq-address',
        question: 'Can I change my shipping address after ordering?',
        answer: 'Contact info@noxafterhours.com as soon as possible. Address changes are not guaranteed once an order has entered processing or has been handed to the carrier.',
        sortOrder: 8
      },
      {
        id: 'faq-secure-checkout',
        question: 'Is checkout secure?',
        answer: 'Yes. Payments are processed through Stripe. NOX. Afterhours does not store or see full credit card numbers.',
        sortOrder: 9
      },
      {
        id: 'faq-contact',
        question: 'Who do I contact for order help?',
        answer: 'Email info@noxafterhours.com with your order number, account email, and a short description of the issue so support can review it faster.',
        sortOrder: 10
      }
    ];

    for (const faq of defaultFaqs) {
      if (!existingFaqIds.has(faq.id)) {
        await faqCollection.doc(faq.id).set({
          question: faq.question,
          answer: faq.answer,
          sortOrder: faq.sortOrder,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`Successfully seeded FAQ: ${faq.question}`);
      }
    }
  } catch (err) {
    console.error('Database pre-flight bootstrap failed:', err);
  }
}

// Any unmatched API request should return JSON, not the React app HTML.
// This prevents frontend response.json()/JSON.parse errors that start with
// "Unexpected token '<'" when a route path is wrong or Hostinger forwards a
// request to the Node app but no API handler matches it.
app.use('/api', (req, res) => {
  res.status(404).json({
    error: `API route not found: ${req.method} ${req.originalUrl}`
  });
});

type SeoPage = {
  title: string;
  description: string;
  canonicalPath: string;
  heading?: string;
  body?: string;
  image?: string;
  robots?: string;
  type?: 'website' | 'product';
  status?: number;
  structuredData?: Record<string, unknown>;
  keywords?: string;
};

const SITE_ORIGIN = 'https://www.noxafterhours.com';
const DEFAULT_IMAGE = `${SITE_ORIGIN}/nox-logo.png`;
const PRIVATE_ROUTES = new Set([
  '/account', '/cart', '/checkout', '/wishlist', '/order-confirmation',
  '/gift-card-balance'
]);
const STATIC_SEO_PAGES: Record<string, Omit<SeoPage, 'canonicalPath'>> = {
  '/': {
    title: 'NOX AFTERHOURS | Calgary Streetwear',
    description: 'NOX AFTERHOURS is an independent Calgary streetwear and activewear brand from The NOX Projects. Shop limited Alberta clothing drops, hoodies, tees, pants, and accessories.',
    heading: 'NOX AFTERHOURS Calgary Streetwear',
    body: 'Independent Calgary streetwear, activewear, hoodies, tees, pants, and accessories from The NOX Projects.'
  },
  '/shop': {
    title: 'Shop | NOX AFTERHOURS',
    description: 'Shop all NOX AFTERHOURS clothing, including limited Calgary streetwear drops, hoodies, T-shirts, pants, activewear, and accessories designed in Alberta.',
    heading: 'Shop NOX AFTERHOURS Clothing',
    body: 'Browse the complete NOX AFTERHOURS apparel catalogue.'
  },
  '/collections': {
    title: 'Collections | NOX AFTERHOURS',
    description: 'Explore NOX AFTERHOURS limited clothing collections and Calgary streetwear drops featuring hoodies, tees, pants, activewear, and accessories.',
    heading: 'NOX AFTERHOURS Collections',
    body: 'Explore limited clothing collections and new releases.'
  },
  '/sale': {
    title: 'Sale | NOX AFTERHOURS',
    description: 'Shop discounted NOX AFTERHOURS Calgary streetwear, hoodies, tees, pants, activewear, and accessories while limited stock lasts.',
    heading: 'NOX AFTERHOURS Sale',
    body: 'Shop limited-stock sale clothing and accessories.'
  },
  '/gift-cards': {
    title: 'Gift Cards | NOX AFTERHOURS',
    description: 'Buy a digital NOX AFTERHOURS gift card for Calgary-designed streetwear, activewear, limited clothing drops, and accessories.',
    heading: 'NOX AFTERHOURS Gift Cards'
  },
  '/faq': {
    title: 'FAQ | NOX AFTERHOURS',
    description: 'Answers about NOX AFTERHOURS sizing, shipping, Alberta clothing drops, returns, customer accounts, secure checkout, and product availability.',
    heading: 'Frequently Asked Questions'
  },
  '/contact': {
    title: 'Contact | NOX AFTERHOURS',
    description: 'Contact NOX AFTERHOURS in Calgary for order support, product questions, limited-drop information, collaborations, and inquiries about The NOX Projects.',
    heading: 'Contact NOX AFTERHOURS',
    body: 'For order support and product questions, email info@noxafterhours.com.'
  },
  '/waitlist': {
    title: 'Join the Waitlist | NOX AFTERHOURS',
    description: 'Join the NOX AFTERHOURS waitlist for Canadian streetwear and activewear launch updates, limited drops, and early access.',
    heading: 'Join the NOX AFTERHOURS Waitlist',
    robots: 'noindex, follow'
  },
  '/restock': {
    title: 'Restocking Soon | NOX AFTERHOURS',
    description: 'NOX AFTERHOURS Canadian streetwear and activewear is restocking soon. Get updates on returning clothing and accessories.',
    heading: 'NOX AFTERHOURS Is Restocking',
    robots: 'noindex, follow'
  },
  '/issue': {
    title: 'Service Update | NOX AFTERHOURS',
    description: 'Current NOX AFTERHOURS store service information and support contact details.',
    heading: 'NOX AFTERHOURS Service Update',
    robots: 'noindex, follow'
  },
  '/shipping-policy': {
    title: 'Shipping Policy | NOX AFTERHOURS',
    description: 'NOX AFTERHOURS shipping times, rates, tracking, delivery, customs, and Canadian order information.',
    heading: 'Shipping Policy'
  },
  '/refund-policy': {
    title: 'Refund Policy | NOX AFTERHOURS',
    description: 'NOX AFTERHOURS return, refund, exchange, damaged item, and final-sale terms.',
    heading: 'Refund Policy'
  },
  '/privacy-policy': {
    title: 'Privacy Policy | NOX AFTERHOURS',
    description: 'How NOX AFTERHOURS collects, uses, stores, and protects customer information.',
    heading: 'Privacy Policy'
  },
  '/terms-of-service': {
    title: 'Terms of Service | NOX AFTERHOURS',
    description: 'Terms governing use of the NOX AFTERHOURS website, customer accounts, purchases, and services.',
    heading: 'Terms of Service'
  },
  '/cookie-notice': {
    title: 'Cookie Notice | NOX AFTERHOURS',
    description: 'How NOX AFTERHOURS uses essential, analytics, and preference cookies.',
    heading: 'Cookie Notice'
  }
};

const htmlEscape = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const plainText = (value: unknown) => String(value ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

async function findPublicDocument(collectionName: 'products' | 'collections' | 'categories', slug: string) {
  const decodedSlug = decodeURIComponent(slug).trim();
  if (!decodedSlug) return null;
  const bySlug = await db.collection(collectionName).where('slug', '==', decodedSlug).limit(1).get();
  const snapshot = bySlug.empty ? await db.collection(collectionName).doc(decodedSlug).get() : bySlug.docs[0];
  if (!snapshot.exists) return null;
  const data = snapshot.data() || {};
  if (data.status === 'inactive') return null;
  return { id: snapshot.id, ...data } as Record<string, any>;
}

async function resolveSeoPage(pathname: string): Promise<SeoPage | null> {
  const cleanPath = pathname !== '/' ? pathname.replace(/\/+$/, '') : '/';
  const staticPage = STATIC_SEO_PAGES[cleanPath];
  if (staticPage) return { ...staticPage, canonicalPath: cleanPath };

  if (PRIVATE_ROUTES.has(cleanPath) || cleanPath.startsWith('/account/')) {
    const label = cleanPath.split('/')[1].replace(/-/g, ' ');
    return {
      title: `${label.replace(/\b\w/g, c => c.toUpperCase())} | NOX AFTERHOURS`,
      description: 'Secure NOX AFTERHOURS customer page.',
      canonicalPath: cleanPath,
      heading: 'NOX AFTERHOURS',
      robots: 'noindex, follow'
    };
  }

  const modePolicy = cleanPath.match(/^\/(waitlist|restock|issue)\/(privacy-policy|terms-of-service|shipping-policy|refund-policy|cookie-notice|faq)$/);
  if (modePolicy) {
    const policyPath = `/${modePolicy[2]}`;
    const policy = STATIC_SEO_PAGES[policyPath] || STATIC_SEO_PAGES['/faq'];
    return { ...policy, canonicalPath: cleanPath, robots: 'noindex, follow' };
  }

  const productMatch = cleanPath.match(/^\/product\/([^/]+)$/);
  if (productMatch) {
    const product = await findPublicDocument('products', productMatch[1]);
    if (!product) return null;
    const name = plainText(product.name) || 'NOX AFTERHOURS Product';
    const description = plainText(product.shortDescription || product.description) ||
      `Shop ${name} from NOX AFTERHOURS Canadian streetwear and activewear.`;
    const canonicalSlug = plainText(product.slug || product.id);
    const canonicalPath = `/product/${encodeURIComponent(canonicalSlug)}`;
    const price = Number(product.salePrice > 0 ? product.salePrice : product.price);
    return {
      title: `${name} | NOX AFTERHOURS`,
      description: description.slice(0, 300),
      canonicalPath,
      heading: name,
      body: description,
      image: product.images?.[0] || DEFAULT_IMAGE,
      type: 'product',
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name,
        description,
        image: product.images || [],
        sku: product.sku || product.id,
        brand: { '@type': 'Brand', name: 'NOX AFTERHOURS' },
        offers: Number.isFinite(price) ? {
          '@type': 'Offer',
          url: `${SITE_ORIGIN}${canonicalPath}`,
          priceCurrency: 'CAD',
          price,
          availability: product.isOutOfStock
            ? 'https://schema.org/OutOfStock'
            : 'https://schema.org/InStock'
        } : undefined
      },
      keywords: `${name}, NOX clothing, Calgary streetwear, Alberta streetwear`
    };
  }

  const categoryMatch = cleanPath.match(/^\/category\/([^/]+)$/);
  if (categoryMatch) {
    const fallbackNames: Record<string, string> = {
      hoodies: 'Hoodies', 't-shirts': 'T-Shirts', pants: 'Pants',
      activewear: 'Activewear', accessories: 'Accessories'
    };
    const slug = decodeURIComponent(categoryMatch[1]);
    const category = await findPublicDocument('categories', slug).catch(() => null);
    const name = plainText(category?.name || fallbackNames[slug]);
    if (!name) return null;
    return {
      title: `${name} | NOX AFTERHOURS`,
      description: plainText(category?.description) || `Shop NOX AFTERHOURS ${name.toLowerCase()}, Calgary streetwear designed in Alberta, Canada.`,
      canonicalPath: `/category/${encodeURIComponent(plainText(category?.slug || slug))}`,
      heading: `NOX AFTERHOURS ${name}`,
      body: plainText(category?.description),
      keywords: `NOX ${name}, Calgary streetwear, Alberta streetwear, ${name} Canada`
    };
  }

  const collectionMatch = cleanPath.match(/^\/collections\/([^/]+)$/);
  if (collectionMatch) {
    const collection = await findPublicDocument('collections', collectionMatch[1]);
    if (!collection) return null;
    const name = plainText(collection.name) || 'NOX AFTERHOURS Collection';
    return {
      title: `${name} | NOX AFTERHOURS`,
      description: plainText(collection.description) || `Shop the ${name} limited Calgary streetwear collection from NOX AFTERHOURS.`,
      canonicalPath: `/collections/${encodeURIComponent(plainText(collection.slug || collection.id))}`,
      heading: name,
      body: plainText(collection.description),
      image: collection.image || DEFAULT_IMAGE,
      keywords: `${name}, NOX collections, Calgary streetwear drops, Alberta clothing`
    };
  }

  return null;
}

function renderSeoHtml(template: string, page: SeoPage): string {
  const canonical = `${SITE_ORIGIN}${page.canonicalPath === '/' ? '/' : page.canonicalPath}`;
  const robots = page.robots || 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';
  const image = page.image || DEFAULT_IMAGE;
  const keywords = page.keywords || `${page.heading || page.title}, NOX Afterhours, Calgary streetwear, Edmonton streetwear, Alberta streetwear, The NOX Projects, Tanmay Malik, NOX Studio, NOX Archive`;
  const seoHead = [
    `<link rel="canonical" href="${htmlEscape(canonical)}" />`,
    `<meta property="og:type" content="${page.type || 'website'}" />`,
    `<meta property="og:url" content="${htmlEscape(canonical)}" />`,
    `<meta property="og:title" content="${htmlEscape(page.title)}" />`,
    `<meta property="og:description" content="${htmlEscape(page.description)}" />`,
    `<meta property="og:image" content="${htmlEscape(image)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${htmlEscape(page.title)}" />`,
    `<meta name="twitter:description" content="${htmlEscape(page.description)}" />`,
    `<meta name="twitter:image" content="${htmlEscape(image)}" />`,
    page.structuredData
      ? `<script type="application/ld+json">${JSON.stringify(page.structuredData).replace(/</g, '\\u003c')}</script>`
      : ''
  ].join('\n    ');
  const crawlableContent = `<main data-server-rendered-seo="true"><h1>${htmlEscape(page.heading || page.title)}</h1>${page.body ? `<p>${htmlEscape(page.body)}</p>` : ''}<p><a href="/shop">Shop NOX AFTERHOURS</a> · <a href="/collections">Collections</a> · <a href="/contact">Contact</a></p></main>`;

  return template
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${htmlEscape(page.title)}</title>`)
    .replace(/<meta name="title"[^>]*>/i, `<meta name="title" content="${htmlEscape(page.title)}" />`)
    .replace(/<meta name="description"[^>]*>/i, `<meta name="description" content="${htmlEscape(page.description)}" />`)
    .replace(/<meta name="keywords"[^>]*>/i, `<meta name="keywords" content="${htmlEscape(keywords)}" />`)
    .replace(/<meta name="robots"[^>]*>/i, `<meta name="robots" content="${htmlEscape(robots)}" />`)
    .replace(/<meta name="googlebot"[^>]*>/i, `<meta name="googlebot" content="${htmlEscape(robots)}" />`)
    .replace(/<meta name="bingbot"[^>]*>/i, `<meta name="bingbot" content="${htmlEscape(robots)}" />`)
    .replace(/<meta property="og:[^>]*>\s*/gi, '')
    .replace(/<meta property="twitter:[^>]*>\s*/gi, '')
    .replace('</head>', `    ${seoHead}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root">${crawlableContent}</div>`);
}

function configureProductionFrontend() {
  const distPath = path.join(process.cwd(), 'dist');
  app.use(express.static(distPath, { ...staticAssetOptions, index: false }));
  app.get('*', async (req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method)) return next();
    try {
      const template = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');
      const page = await resolveSeoPage(req.path);
      if (!page) {
        const notFound: SeoPage = {
          title: 'Page Not Found | NOX AFTERHOURS',
          description: 'The requested NOX AFTERHOURS page could not be found.',
          canonicalPath: req.path,
          heading: 'Page Not Found',
          body: 'The page you requested does not exist.',
          robots: 'noindex, follow',
          status: 404
        };
        return res.status(404).type('html').send(renderSeoHtml(template, notFound));
      }
      res.setHeader('Cache-Control', page.type === 'product' ? 'public, max-age=300' : 'public, max-age=900');
      return res.status(page.status || 200).type('html').send(renderSeoHtml(template, page));
    } catch (error) {
      next(error);
    }
  });
}

if (isProduction) {
  configureProductionFrontend();
}

const backupStorage = new Storage();

async function getGoogleAccessToken() {
  const credential = admin.app().options.credential;
  if (!credential) throw new Error('Firebase Admin credentials are unavailable.');
  const token = await credential.getAccessToken();
  return token.access_token;
}

async function googleApiRequest(url: string, accessToken: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {})
    }
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Google API request failed (${response.status}).`);
  }
  return payload;
}

async function waitForGoogleOperation(operationName: string, accessToken: string, timeoutMs = 8 * 60 * 1000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const operation = await googleApiRequest(
      `https://firestore.googleapis.com/v1/${operationName}`,
      accessToken
    );
    if (operation.done) {
      if (operation.error) throw new Error(operation.error.message || 'Firestore export failed.');
      return operation;
    }
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  throw new Error('Firestore export did not complete before the backup timeout.');
}

async function copyStorageBackup(sourceBucketName: string, backupBucketName: string, prefix: string) {
  const sourceBucket = backupStorage.bucket(sourceBucketName);
  const destinationBucket = backupStorage.bucket(backupBucketName);
  const [files] = await sourceBucket.getFiles();
  let copied = 0;

  for (let index = 0; index < files.length; index += 20) {
    const batch = files.slice(index, index + 20);
    await Promise.all(batch.map(async (file) => {
      await file.copy(destinationBucket.file(`${prefix}/${file.name}`));
      copied += 1;
    }));
  }
  return copied;
}

async function pruneExpiredBackups(backupBucketName: string, retentionDays: number) {
  const bucket = backupStorage.bucket(backupBucketName);
  const [manifestFiles] = await bucket.getFiles({ prefix: 'manifests/' });
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

  for (const manifestFile of manifestFiles) {
    const timestamp = manifestFile.name.replace(/^manifests\//, '').replace(/\.json$/, '');
    const createdAt = Date.parse(timestamp.replace(
      /^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/,
      '$1:$2:$3.$4Z'
    ));
    if (!Number.isFinite(createdAt) || createdAt >= cutoff) continue;

    const [contents] = await manifestFile.download();
    const manifest = JSON.parse(contents.toString('utf8'));
    const prefixes = [
      String(manifest?.storage?.prefix || ''),
      String(manifest?.firestore?.objectPrefix || '')
    ].filter(Boolean);
    for (const prefix of prefixes) {
      await bucket.deleteFiles({ prefix, force: true });
    }
    await manifestFile.delete({ ignoreNotFound: true });
  }
}

async function runFirebaseBackup() {
  const projectId = String(firebaseProjectId || '').trim();
  const databaseId = String(firebaseFirestoreDatabaseId || '(default)').trim();
  const sourceBucketName = String(
    process.env.FIREBASE_STORAGE_SOURCE_BUCKET || admin.app().options.storageBucket || ''
  ).replace(/^gs:\/\//, '').trim();
  const backupBucketName = String(process.env.FIREBASE_BACKUP_BUCKET || '').replace(/^gs:\/\//, '').trim();
  const retentionDays = Math.max(1, Number(process.env.FIREBASE_BACKUP_RETENTION_DAYS || 30));

  if (!projectId || !sourceBucketName || !backupBucketName) {
    throw new Error('FIREBASE_PROJECT_ID, FIREBASE_STORAGE_SOURCE_BUCKET, and FIREBASE_BACKUP_BUCKET are required.');
  }
  if (sourceBucketName === backupBucketName) {
    throw new Error('The backup bucket must be different from the production Storage bucket.');
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const firestoreObjectPrefix = `firestore/${timestamp}`;
  const storagePrefix = `storage/${timestamp}`;
  const accessToken = await getGoogleAccessToken();
  const exportOperation = await googleApiRequest(
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}:exportDocuments`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ outputUriPrefix: `gs://${backupBucketName}/${firestoreObjectPrefix}` })
    }
  );

  const [, storageObjectCount] = await Promise.all([
    waitForGoogleOperation(exportOperation.name, accessToken),
    copyStorageBackup(sourceBucketName, backupBucketName, storagePrefix)
  ]);

  const manifest = {
    version: 1,
    createdAt: new Date().toISOString(),
    projectId,
    databaseId,
    firestore: {
      outputUriPrefix: `gs://${backupBucketName}/${firestoreObjectPrefix}`,
      objectPrefix: firestoreObjectPrefix,
      operationName: exportOperation.name,
      completed: true
    },
    storage: {
      sourceBucket: sourceBucketName,
      prefix: storagePrefix,
      objectCount: storageObjectCount
    }
  };
  await backupStorage
    .bucket(backupBucketName)
    .file(`manifests/${timestamp}.json`)
    .save(JSON.stringify(manifest, null, 2), { contentType: 'application/json' });
  await pruneExpiredBackups(backupBucketName, retentionDays);
  console.log('Firebase backup completed.', { timestamp, storageObjectCount });
}

// Start core fullstack engine
async function startServer() {
  // Vite Integration for Hot Middleware support during development mode
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    console.log('Vite middleware coupled successfully for hot reloading.');
  } else {
    console.log('Production crawlable frontend delivery configured.');
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server launched successfully. Listening at PORT: ${PORT}`);
  });

  // Run database seeding after the HTTP server is already listening. Hostinger
  // marks apps unhealthy if startup waits too long on external services.
  bootstrapDatabase().catch((err) => {
    console.error('Database pre-flight bootstrap failed:', err);
  });
}

// Export as Firebase Cloud Function v2
export const api = onRequest({
  cors: true,
  maxInstances: 10,
  timeoutSeconds: 60,
  memory: '256MiB'
}, app);

export const onCustomerDeleted = onDocumentDeleted({
  document: 'customers/{customerId}',
  ...(firebaseFirestoreDatabaseId ? { database: firebaseFirestoreDatabaseId } : {}),
  maxInstances: 10,
  timeoutSeconds: 60,
  memory: '256MiB'
}, async (event) => {
  const deletedData = event.data?.data() || {};
  const customerId = String(event.params.customerId || '').trim();
  const target = await resolveCustomerDeleteTarget(customerId, undefined, deletedData);

  if (!target.uid && !target.email) {
    console.warn('Customer delete trigger skipped because no Auth uid or email could be resolved.', { customerId });
    return;
  }

  await deleteCustomerAccountCompletely(target);
});

export const scheduledFirebaseBackup = onSchedule({
  schedule: 'every day 03:00',
  timeZone: 'America/Edmonton',
  timeoutSeconds: 540,
  memory: '512MiB',
  maxInstances: 1
}, async () => {
  await runFirebaseBackup();
});

// Only skip the HTTP listener inside managed Firebase/Cloud Run functions.
// Hostinger may have FIREBASE_CONFIG set as a normal env var, so do not use
// that as a reason to suppress app.listen().
if (!process.env.FUNCTION_NAME && !process.env.FUNCTION_TARGET && !process.env.K_SERVICE) {
  startServer();
}
