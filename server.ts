import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import admin from 'firebase-admin';
import Stripe from 'stripe';
import dotenv from 'dotenv';
import fs from 'fs';
import { onRequest } from 'firebase-functions/v2/https';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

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

function parseFirebaseServiceAccount() {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT;
  const rawBase64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;

  if (!rawJson && !rawBase64) {
    return null;
  }

  const source = rawBase64
    ? Buffer.from(rawBase64, 'base64').toString('utf8')
    : rawJson || '';

  const serviceAccount = JSON.parse(source);

  if (typeof serviceAccount.private_key === 'string') {
    serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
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
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.project_id || firebaseProjectId
      });
      console.log('Firebase Admin initialized with service account.');
    } else {
      admin.initializeApp({
        projectId: firebaseProjectId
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

// Initialize Gemini Client lazily with appropriate developer telemetry headers
let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new Error('GEMINI_API_KEY is missing. Please populate it in the Settings/Secrets panel.');
    }
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

// Auto-indexing and SEO generation for products have been removed.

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
function rateLimit(name: string, max: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${name}:${clientIp(req)}`;
    const now = Date.now();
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

app.use((req, res, next) => {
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
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') {
    return origin && allowedOrigins.has(origin) ? res.sendStatus(204) : res.sendStatus(403);
  }
  next();
});

// URL rewriting middleware to handle Firebase Functions URL routing variations (such as direct function URLs /api/api/...)
app.use((req, res, next) => {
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

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      await finalizePaidOrder(session);
    }

    if (event.type === 'payment_intent.succeeded') {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      await finalizePaidPaymentIntent(paymentIntent);
    }

    res.json({ received: true, verified: true });
  } catch (err: any) {
    console.error('Webhook signature verification failed:', err.message);
    res.status(400).send(`Webhook Signature Error: ${err.message}`);
  }
}

// JSON body parser for normal API endpoints.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true }));

// Keep legacy uploaded files available. New product images use Firebase Storage.
app.use('/uploads', express.static(path.join(process.cwd(), 'public', 'uploads')));
app.use('/uploads', express.static(path.join(process.cwd(), 'dist', 'uploads')));

function getLogoUrl() {
  const siteUrl = (process.env.SITE_URL || 'https://www.noxafterhours.com').replace(/\/$/, '');
  return `${siteUrl}/nox-logo.png`;
}

function getEmailLogoUrl() {
  const siteUrl = (process.env.SITE_URL || 'https://www.noxafterhours.com').replace(/\/$/, '');
  return `${siteUrl}/nox-logo-email.png`;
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
    <div style="border-top:1px solid #222;margin-top:28px;padding-top:22px;text-align:center;">
      <a href="${accountUrl}" style="display:inline-block;background:#fff;color:#000;text-decoration:none;padding:12px 18px;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;">Manage Email Preferences</a>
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
  return `
    <div style="margin:0;padding:0;background:#000;color:#fff;font-family:Arial,Helvetica,sans-serif;">
      <div style="max-width:680px;margin:0 auto;padding:34px 22px;">
        <div style="text-align:center;border-bottom:1px solid #222;padding-bottom:24px;margin-bottom:26px;">
          <img src="${logoUrl}" alt="NOX. Afterhours" style="height:46px;width:auto;display:block;margin:0 auto 12px;" />
          <div style="font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:#9a9a9a;">NOX. Afterhours by The NOX Projects &copy; 2026</div>
        </div>
        <h1 style="font-size:24px;line-height:1.2;margin:0 0 18px;color:#fff;letter-spacing:.04em;">${escapeHtml(title)}</h1>
        ${bodyHtml}
        <div style="border-top:1px solid #222;margin-top:30px;padding-top:18px;color:#777;font-size:12px;line-height:1.6;">
          Questions? Reply to this email or contact <a href="mailto:info@noxafterhours.com" style="color:#fff;">info@noxafterhours.com</a>.
        </div>
        <div style="border-top:1px solid #222;margin-top:18px;padding-top:18px;color:#777;font-size:12px;line-height:1.7;">
          <p style="margin:0 0 10px;">You&apos;ve received this email because ${escapeHtml(reason)}.</p>
          <p style="margin:0;">
            <a href="${termsUrl}" style="color:#fff;text-decoration:underline;">Terms &amp; Conditions</a>
            <span style="color:#555;"> | </span>
            <a href="${privacyUrl}" style="color:#fff;text-decoration:underline;">Privacy Policy</a>
          </p>
        </div>
      </div>
    </div>
  `;
}

async function sendNoxEmail(to: string, subject: string, text: string, html: string) {
  const smtpUser = process.env.SMTP_USER;
  const transporter = await createMailTransporter();
  await transporter.sendMail({
    from: process.env.SMTP_FROM || `"NOX. Afterhours" <${smtpUser}>`,
    to,
    subject,
    text,
    html
  });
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

async function requireAdminUser(req: express.Request, res: express.Response, next: express.NextFunction) {
  await requireFirebaseUser(req, res, async () => {
    const decoded = (req as any).firebaseUser;
    const email = String(decoded.email || '').toLowerCase().trim();
    const uid = String(decoded.uid || '');
    const adminByUid = uid ? await db.collection('adminUsers').doc(uid).get() : null;
    const adminByEmail = email ? await db.collection('adminUsers').where('email', '==', email).limit(1).get() : null;
    if (adminByUid?.exists || (adminByEmail && !adminByEmail.empty)) {
      return next();
    }
    return res.status(403).json({ error: 'Admin access is required.' });
  });
}

// API: Health Checker
app.get('/api/health', (req, res) => {
  res.json({ status: 'healthy', stripeConfigured: !!process.env.STRIPE_SECRET_KEY });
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
    res.status(503).json({ error: error.message || 'Live currency rates are unavailable.' });
  }
});

app.post('/api/contact', rateLimit('contact', 5, 15 * 60 * 1000), async (req, res) => {
  try {
    const accessKey = process.env.WEB3FORMS_ACCESS_KEY;
    if (!accessKey) {
      return res.status(503).json({ error: 'Contact form is not configured yet.' });
    }

    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim();
    const message = String(req.body.message || '').trim();
    const subject = String(req.body.subject || 'New Contact Request: NOX AFTERHOURS').trim();

    if (!name || !email || !message) {
      return res.status(400).json({ error: 'Name, email, and message are required.' });
    }

    const response = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        access_key: accessKey,
        name,
        email,
        message,
        subject,
      }),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      return res.status(502).json({ error: result.message || 'Failed to send message.' });
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Contact form error:', err);
    res.status(500).json({ error: 'A network error occurred. Please try again later.' });
  }
});

// API: Send authentication code for email validation
app.post('/api/auth/send-code', rateLimit('auth-send-code', 5, 15 * 60 * 1000), async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Email address is required.' });
    }
    const cleanEmail = email.toLowerCase().trim();
    const code = Math.floor(100000 + Math.random() * 900000).toString();

    // Store in Firestore
    await db.collection('email_verifications').doc(cleanEmail).set({
      email: cleanEmail,
      code,
      verified: false,
      expiresAt: admin.firestore.Timestamp.fromDate(new Date(Date.now() + 15 * 60 * 1000)), // 15 mins expiration
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    console.log(`[AUTH] Verification code generated for ${cleanEmail}: ${code}`);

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
          `NOX. Afterhours by The NOX Projects\n\nYour one-time verification code is ${code}.\n\nThis code expires in 15 minutes. If you did not request it, you can ignore this email.\n\nYou've received this email because you requested a verification code to create or access a NOX. Afterhours customer account.\nTerms & Conditions: ${getSitePageUrl('/terms-of-service')}\nPrivacy Policy: ${getSitePageUrl('/privacy-policy')}`,
          noxEmailShell('Your verification code', `
            <p style="color:#cfcfcf;font-size:14px;line-height:1.7;margin:0 0 18px;">Use this one-time code to finish creating your NOX. Afterhours customer account.</p>
            <div style="background:#0b0b0b;border:1px solid #252525;text-align:center;padding:24px;margin:24px 0;font-size:34px;font-weight:700;letter-spacing:.28em;color:#fff;">${code}</div>
            <p style="color:#888;font-size:13px;line-height:1.7;margin:0;">This code expires in 15 minutes. If you did not request it, you can safely ignore this email.</p>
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
        error: smtpError
          ? `SMTP failed to send verification email: ${smtpError}`
          : 'SMTP failed to send verification email.'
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
    res.status(500).json({ error: err.message });
  }
});

// API: Verify authentication code
app.post('/api/auth/verify-code', rateLimit('auth-verify-code', 10, 15 * 60 * 1000), async (req, res) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ error: 'Email and verification code are required.' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const docRef = db.collection('email_verifications').doc(cleanEmail);
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return res.status(400).json({ error: 'No active verification request found for this email address.' });
    }

    const data = docSnap.data();
    if (!data) {
      return res.status(400).json({ error: 'Failed to retrieve verification registry.' });
    }

    // Expiry check
    const expiresAt = data.expiresAt;
    if (expiresAt && expiresAt.toDate().getTime() < Date.now()) {
      return res.status(400).json({ error: 'This verification code is expired. Request a new one.' });
    }

    // Checking match
    if (data.code !== code.trim()) {
      return res.status(400).json({ error: 'The verification code entered is incorrect.' });
    }

    // Set verified: true
    await docRef.update({
      verified: true,
      verifiedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    console.log(`[AUTH] Email verification successful for ${cleanEmail}`);
    res.json({ success: true, message: 'Email address successfully verified.' });

  } catch (err: any) {
    console.error('Verify code error:', err);
    res.status(500).json({ error: err.message });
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

const baseSitemapUrls = [
  sitemapUrl('https://www.noxafterhours.com/', 'daily', '1.0'),
  sitemapUrl('https://www.noxafterhours.com/waitlist', 'weekly', '0.7'),
  sitemapUrl('https://www.noxafterhours.com/restock', 'weekly', '0.7'),
  sitemapUrl('https://www.noxafterhours.com/shop', 'daily', '0.9'),
  sitemapUrl('https://www.noxafterhours.com/collections', 'weekly', '0.8'),
  sitemapUrl('https://www.noxafterhours.com/sale', 'daily', '0.8'),
  sitemapUrl('https://www.noxafterhours.com/wishlist', 'monthly', '0.5'),
  sitemapUrl('https://www.noxafterhours.com/cart', 'monthly', '0.5'),
  sitemapUrl('https://www.noxafterhours.com/faq', 'monthly', '0.6'),
  sitemapUrl('https://www.noxafterhours.com/contact', 'monthly', '0.6'),
  sitemapUrl('https://www.noxafterhours.com/account', 'monthly', '0.5'),
  sitemapUrl('https://www.noxafterhours.com/shipping-policy', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/return-policy', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/refund-policy', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/privacy-policy', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/terms-of-service', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/cookie-notice', 'monthly', '0.4'),
  sitemapUrl('https://www.noxafterhours.com/waitlist/privacy-policy', 'monthly', '0.3'),
  sitemapUrl('https://www.noxafterhours.com/waitlist/terms-of-service', 'monthly', '0.3'),
  sitemapUrl('https://www.noxafterhours.com/waitlist/shipping-policy', 'monthly', '0.3'),
  sitemapUrl('https://www.noxafterhours.com/waitlist/cookie-notice', 'monthly', '0.3'),
  sitemapUrl('https://www.noxafterhours.com/restock/privacy-policy', 'monthly', '0.3'),
  sitemapUrl('https://www.noxafterhours.com/restock/terms-of-service', 'monthly', '0.3'),
  sitemapUrl('https://www.noxafterhours.com/restock/shipping-policy', 'monthly', '0.3'),
  sitemapUrl('https://www.noxafterhours.com/restock/cookie-notice', 'monthly', '0.3')
];

const fallbackCategorySlugs = ['hoodies', 't-shirts', 'pants', 'activewear', 'accessories'];

async function buildSitemapXml() {
  const categorySlugs = new Set(fallbackCategorySlugs);
  const collectionUrls: string[] = [];
  const productUrls: string[] = [];

  try {
    const snap = await db.collection('categories').where('status', '==', 'active').get();
    snap.forEach(doc => {
      const category = doc.data();
      if (category.slug) categorySlugs.add(String(category.slug));
    });
  } catch (error) {
    console.warn('Could not load categories for sitemap; using fallback categories.', error);
  }

  try {
    const snap = await db.collection('collections').where('status', '==', 'active').get();
    snap.forEach(doc => {
      const collection = doc.data();
      const slug = String(collection.slug || doc.id);
      collectionUrls.push(sitemapUrl(`https://www.noxafterhours.com/collections/${slug}`, 'weekly', '0.75'));
    });
  } catch (error) {
    console.warn('Could not load collections for sitemap.', error);
  }

  try {
    const snap = await db.collection('products').where('status', '==', 'active').get();
    snap.forEach(doc => {
      const product = doc.data();
      const slug = String(product.slug || doc.id);
      const updatedAt = product.updatedAt?.toDate?.()?.toISOString?.();
      productUrls.push(sitemapUrl(`https://www.noxafterhours.com/product/${slug}`, 'weekly', '0.85', updatedAt));
    });
  } catch (error) {
    console.warn('Could not load products for sitemap.', error);
  }

  const categoryUrls = Array.from(categorySlugs)
    .sort()
    .map(slug => sitemapUrl(`https://www.noxafterhours.com/category/${slug}`, 'weekly', '0.7'));

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...baseSitemapUrls, ...categoryUrls, ...collectionUrls.sort(), ...productUrls.sort()].join('\n')}
</urlset>`;
}

// API: Sitemap Agent
app.get('/sitemap.xml', async (req, res) => {
  try {
    res.header('Content-Type', 'application/xml');
    res.send(await buildSitemapXml());
  } catch (error) {
    console.error('Static sitemap serving error:', error);
    res.status(500).send('Error serving sitemap');
  }
});

// API: Validate coupon code from Firestore
app.post('/api/checkout/validate-discount', rateLimit('checkout-discount', 30, 15 * 60 * 1000), async (req, res) => {
  try {
    const { code, cartSubtotal } = req.body;
    if (!code) {
      return res.status(400).json({ error: 'Promo code is required.' });
    }

    const valResult = await validateDiscountCode(code, cartSubtotal);
    if (!valResult.valid) {
      return res.status(400).json({ error: valResult.reason });
    }

    res.json({
      valid: true,
      discount: valResult.discount,
      type: valResult.type,
      value: valResult.value,
      code: valResult.code
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// API: Create Stripe Checkout Session
app.post('/api/checkout/create-session', rateLimit('checkout-create-session', 15, 15 * 60 * 1000), async (req, res) => {
  try {
    const { items, discountCode } = req.body;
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

    const stripe = getStripe();

    // 1. Validate items and inventory in Firestore
    const validation = await validateCartItems(items);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.reason });
    }

    // 2. Validate discount if coupon entered
    let discountAmount = 0;
    if (discountCode) {
      const discountVal = await validateDiscountCode(discountCode, validation.subtotal);
      if (discountVal.valid && discountVal.discount) {
        discountAmount = discountVal.discount;
      }
    }

    // Helper to calculate dynamic tax on server
    const getTaxRateAndLabel = (stateStr: string, countryStr: string) => {
      const normCountry = (countryStr || '').trim().toLowerCase();
      const normState = (stateStr || '').trim().toUpperCase();

      if (normCountry === 'canada' || normCountry === 'ca' || normCountry === '') {
        switch (normState) {
          case 'AB': case 'ALBERTA':
            return { rate: 0.05, label: 'GST (5%)' };
          case 'BC': case 'BRITISH COLUMBIA':
            return { rate: 0.12, label: 'GST + PST (12%)' };
          case 'MB': case 'MANITOBA':
            return { rate: 0.12, label: 'GST + RST (12%)' };
          case 'NB': case 'NEW BRUNSWICK':
            return { rate: 0.15, label: 'HST (15%)' };
          case 'NL': case 'NEWFOUNDLAND': case 'NEWFOUNDLAND AND LABRADOR':
            return { rate: 0.15, label: 'HST (15%)' };
          case 'NS': case 'NOVA SCOTIA':
            return { rate: 0.15, label: 'HST (15%)' };
          case 'PE': case 'PEI': case 'PRINCE EDWARD ISLAND':
            return { rate: 0.15, label: 'HST (15%)' };
          case 'QC': case 'QUEBEC': case 'QUÉBEC':
            return { rate: 0.14975, label: 'GST + QST (14.975%)' };
          case 'SK': case 'SASKATCHEWAN':
            return { rate: 0.11, label: 'GST + PST (11%)' };
          case 'ON': case 'ONTARIO':
            return { rate: 0.13, label: 'HST (13%)' };
          case 'YT': case 'YUKON':
            return { rate: 0.05, label: 'GST (5%)' };
          case 'NT': case 'NORTHWEST TERRITORIES':
            return { rate: 0.05, label: 'GST (5%)' };
          case 'NU': case 'NUNAVUT':
            return { rate: 0.05, label: 'GST (5%)' };
          default:
            return { rate: 0.13, label: 'Sales Tax (13%)' };
        }
      } else if (normCountry === 'united states' || normCountry === 'usa' || normCountry === 'us') {
        switch (normState) {
          case 'CA': case 'CALIFORNIA': return { rate: 0.0825, label: 'CA Sales Tax (8.25%)' };
          case 'NY': case 'NEW YORK': return { rate: 0.08875, label: 'NY Sales Tax (8.875%)' };
          case 'TX': case 'TEXAS': return { rate: 0.0825, label: 'TX Sales Tax (8.25%)' };
          case 'FL': case 'FLORIDA': return { rate: 0.07, label: 'FL Sales Tax (7.0%)' };
          case 'IL': case 'ILLINOIS': return { rate: 0.0875, label: 'IL Sales Tax (8.75%)' };
          case 'WA': case 'WASHINGTON': return { rate: 0.092, label: 'WA Sales Tax (9.2%)' };
          default: return { rate: 0.07, label: 'Sales Tax (7.0%)' };
        }
      }
      return { rate: 0.10, label: 'VAT / Sales Tax (10%)' };
    };

    const getCanadianClothingTaxRateAndLabel = (stateStr: string, countryStr: string) => {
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
        case 'NS': case 'NOVA SCOTIA':
        case 'PE': case 'PEI': case 'PRINCE EDWARD ISLAND':
          return { rate: 0.15, label: 'HST (15%)' };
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
    };

    // 3. Calculate full totals
    const shippingTotal = 25; // Flat shipping of $25
    const taxInfo = getCanadianClothingTaxRateAndLabel(customerInfo?.state, customerInfo?.country);
    const taxableBase = Math.max(0, validation.subtotal - discountAmount + shippingTotal);
    const taxTotal = Math.round(taxableBase * taxInfo.rate * 100) / 100;
    const finalTotal = Math.round((taxableBase + taxTotal) * 100) / 100;

    const hostUrl = (process.env.SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

    const resolveStripeImageUrl = (imageUrl: string) => {
      if (!imageUrl) return [];
      if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
        return [imageUrl];
      }
      if (imageUrl.startsWith('/')) {
        return [`${hostUrl}${imageUrl}`];
      }
      return [];
    };

    // Prepare line items for Stripe Checkout
    const stripeLineItems: any[] = validation.items.map((item: any) => {
      // Pro rata distribute shipping, taxes, discounts, or just pass line items and charge taxes as automated/custom items.
      // We list the individual custom items at their actual unit prices.
      return {
        price_data: {
          currency: 'cad',
          product_data: {
            name: `${item.name} (${item.color} / ${item.size})`,
            images: resolveStripeImageUrl(item.image),
            metadata: {
              productId: item.productId,
              sku: item.sku || '',
              size: item.size,
              color: item.color
            }
          },
          unit_amount: Math.round(item.price * 100), // Stripe takes amounts in cents
        },
        quantity: item.quantity,
      };
    });

    // Add Shipping and Taxes as explicit checkout line items to make invoice correct
    if (shippingTotal > 0) {
      stripeLineItems.push({
        price_data: {
          currency: 'cad',
          product_data: {
            name: 'Local Shipping (Flat Rate)',
            images: [],
            metadata: {
              productId: 'shipping',
              sku: 'shipping',
              size: 'OS',
              color: 'Default'
            }
          },
          unit_amount: Math.round(shippingTotal * 100),
        },
        quantity: 1,
      });
    }

    if (taxTotal > 0) {
      stripeLineItems.push({
        price_data: {
          currency: 'cad',
          product_data: {
            name: `Sales Tax (${taxInfo.label})`,
            images: [],
            metadata: {
              productId: 'tax',
              sku: 'tax',
              size: 'OS',
              color: 'Default'
            }
          },
          unit_amount: Math.round(taxTotal * 100),
        },
        quantity: 1,
      });
    }

    const checkoutDiscounts: any[] = [];
    if (discountAmount > 0) {
      const coupon = await stripe.coupons.create({
        amount_off: Math.round(discountAmount * 100),
        currency: 'cad',
        duration: 'once',
        name: `NOX discount ${discountCode.toUpperCase().trim()}`
      });
      checkoutDiscounts.push({ coupon: coupon.id });
    }

    const sessionMetadata = {
      customerName: customerInfo?.name || '',
      customerEmail: customerInfo?.email || '',
      customerPhone: customerInfo?.phone || '',
      discountCode: discountCode || '',
      discountTotal: discountAmount.toString(),
      subtotal: validation.subtotal.toString(),
      shippingTotal: shippingTotal.toString(),
      taxTotal: taxTotal.toString(),
      total: finalTotal.toString(),
      cartItemsJson: JSON.stringify(validation.items)
    };

    const sessionParams: any = {
      payment_method_types: ['card'],
      line_items: stripeLineItems,
      mode: 'payment',
      shipping_address_collection: {
        allowed_countries: [
          'AC', 'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AT', 'AU', 'AW', 'AX', 'AZ',
          'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS',
          'BT', 'BV', 'BW', 'BY', 'BZ', 'CA', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO',
          'CR', 'CV', 'CW', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC', 'EE', 'EG', 'EH', 'ER',
          'ES', 'ET', 'FI', 'FJ', 'FK', 'FO', 'FR', 'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL',
          'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY', 'HK', 'HN', 'HR', 'HT', 'HU', 'ID',
          'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IS', 'IT', 'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI',
          'KM', 'KN', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV',
          'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MK', 'ML', 'MM', 'MN', 'MO', 'MQ', 'MR', 'MS', 'MT',
          'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU',
          'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PY', 'QA',
          'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL',
          'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SZ', 'TA', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ',
          'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'US', 'UY', 'UZ', 'VA',
          'VC', 'VE', 'VG', 'VN', 'VU', 'WF', 'WS', 'XK', 'YE', 'YT', 'ZA', 'ZM', 'ZW', 'ZZ'
        ],
      },
      metadata: sessionMetadata,
      success_url: `${hostUrl}/order-confirmation?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${hostUrl}/cart?checkout_cancelled=true`,
    };

    if (checkoutDiscounts.length > 0) {
      sessionParams.discounts = checkoutDiscounts;
    }

    const session = await stripe.checkout.sessions.create(sessionParams);

    res.json({ sessionId: session.id, url: session.url });
  } catch (error: any) {
    console.error('Checkout Session Error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/account/send-delete-code', rateLimit('account-delete-code', 3, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const email = String(decoded.email || '').toLowerCase().trim();
    const uid = String(decoded.uid || '');
    if (!email || !uid) {
      return res.status(400).json({ error: 'A signed-in customer account is required.' });
    }

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    await db.collection('account_delete_codes').doc(uid).set({
      uid,
      email,
      code,
      used: false,
      expiresAt: admin.firestore.Timestamp.fromDate(new Date(Date.now() + 15 * 60 * 1000)),
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    await sendNoxEmail(
      email,
      `${code} is your NOX account deletion code`,
      `NOX. Afterhours by The NOX Projects\n\nYour account deletion verification code is ${code}.\n\nThis code expires in 15 minutes. If you did not request account deletion, contact info@noxafterhours.com immediately.\n\nYou've received this email because you requested to delete your NOX. Afterhours customer account.\nTerms & Conditions: ${getSitePageUrl('/terms-of-service')}\nPrivacy Policy: ${getSitePageUrl('/privacy-policy')}`,
      noxEmailShell('Confirm account deletion', `
        <p style="color:#cfcfcf;font-size:14px;line-height:1.7;margin:0 0 18px;">We received a request to delete your NOX. Afterhours customer account. Enter this code on the account page to confirm the deletion.</p>
        <div style="background:#0b0b0b;border:1px solid #3b1111;text-align:center;padding:24px;margin:24px 0;font-size:34px;font-weight:700;letter-spacing:.28em;color:#fff;">${code}</div>
        <p style="color:#d99;font-size:13px;line-height:1.7;margin:0;">This action deletes your customer profile and login account. Order records may be retained where required for tax, fraud prevention, chargeback, or legal reasons.</p>
      `, 'you requested to delete your NOX. Afterhours customer account')
    );

    res.json({ success: true });
  } catch (err: any) {
    console.error('Account deletion code error:', err);
    res.status(500).json({ error: err.message || 'Failed to send account deletion code.' });
  }
});

app.post('/api/account/delete', rateLimit('account-delete', 5, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const decoded = (req as any).firebaseUser;
    const uid = String(decoded.uid || '');
    const email = String(decoded.email || '').toLowerCase().trim();
    const code = String(req.body?.code || '').trim();
    if (!uid || !email || !code) {
      return res.status(400).json({ error: 'Verification code is required.' });
    }

    const codeRef = db.collection('account_delete_codes').doc(uid);
    const codeSnap = await codeRef.get();
    const data = codeSnap.data();
    if (!codeSnap.exists || !data || data.used || data.code !== code) {
      return res.status(400).json({ error: 'Invalid account deletion code.' });
    }
    if (data.expiresAt?.toDate && data.expiresAt.toDate().getTime() < Date.now()) {
      return res.status(400).json({ error: 'This account deletion code is expired. Request a new one.' });
    }

    await codeRef.update({
      used: true,
      usedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    await db.collection('customers').doc(uid).delete().catch(() => {});
    await db.collection('customers').doc(email).delete().catch(() => {});
    await admin.auth().deleteUser(uid);

    res.json({ success: true });
  } catch (err: any) {
    console.error('Account deletion error:', err);
    res.status(500).json({ error: err.message || 'Failed to delete account.' });
  }
});

app.post('/api/checkout/create-payment-intent', rateLimit('checkout-create-payment-intent', 15, 15 * 60 * 1000), async (req, res) => {
  try {
    const { items, discountCode } = req.body;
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

    let discountAmount = 0;
    if (discountCode) {
      const discountVal = await validateDiscountCode(discountCode, validation.subtotal);
      if (discountVal.valid && discountVal.discount) {
        discountAmount = discountVal.discount;
      }
    }

    const shippingTotal = 25;
    const taxInfo = getCanadianClothingTaxRateAndLabel(customerInfo?.state, customerInfo?.country);
    const taxableBase = Math.max(0, validation.subtotal - discountAmount + shippingTotal);
    const taxTotal = Math.round(taxableBase * taxInfo.rate * 100) / 100;
    const finalTotal = Math.round((taxableBase + taxTotal) * 100) / 100;

    const stripe = getStripe();
    const shippingAddress = {
      addressLine1: customerInfo?.addressLine1 || '',
      addressLine2: customerInfo?.addressLine2 || '',
      city: customerInfo?.city || '',
      state: customerInfo?.state || '',
      postalCode: customerInfo?.postalCode || '',
      country: customerInfo?.country || 'Canada'
    };

    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(finalTotal * 100),
      currency: 'cad',
      automatic_payment_methods: { enabled: true },
      receipt_email: customerInfo.email,
      description: 'NOX. Afterhours clothing order',
      metadata: {
        noxCheckoutType: 'payment_element',
        customerEmail: customerInfo.email,
        subtotal: validation.subtotal.toString(),
        discountTotal: discountAmount.toString(),
        shippingTotal: shippingTotal.toString(),
        taxTotal: taxTotal.toString(),
        total: finalTotal.toString()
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
      customerName: customerInfo?.name || 'NOX Customer',
      customerEmail: customerInfo.email,
      customerPhone: customerInfo?.phone || '',
      shippingAddress,
      billingAddress: shippingAddress,
      items: validation.items,
      subtotal: validation.subtotal,
      discountCode: discountCode || '',
      discountTotal: discountAmount,
      shippingTotal,
      taxTotal,
      taxLabel: taxInfo.label,
      total: finalTotal,
      currency: 'CAD',
      status: 'pending',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      totals: {
        subtotal: validation.subtotal,
        discountTotal: discountAmount,
        shippingTotal,
        taxTotal,
        taxLabel: taxInfo.label,
        total: finalTotal
      }
    });
  } catch (error: any) {
    console.error('PaymentIntent creation error:', error);
    res.status(500).json({ error: error.message || 'Failed to initialize embedded payment.' });
  }
});

app.post('/api/account/password-changed', rateLimit('account-password-changed', 5, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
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
    res.status(500).json({ error: err.message || 'Failed to send password change confirmation.' });
  }
});

app.post('/api/admin/customers/delete', requireAdminUser, async (req, res) => {
  try {
    const customerId = String(req.body?.customerId || '').trim();
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!customerId && !email) {
      return res.status(400).json({ error: 'Customer id or email is required.' });
    }

    let uid = customerId;
    if (email) {
      try {
        const userRecord = await admin.auth().getUserByEmail(email);
        uid = userRecord.uid;
      } catch {
        // Firestore-only customer records may not have a matching Auth user.
      }
    }

    if (uid) {
      await db.collection('customers').doc(uid).delete().catch(() => {});
      await admin.auth().deleteUser(uid).catch(() => {});
    }
    if (email) {
      await db.collection('customers').doc(email).delete().catch(() => {});
    }

    res.json({ success: true });
  } catch (err: any) {
    console.error('Admin customer deletion error:', err);
    res.status(500).json({ error: err.message || 'Failed to delete customer account.' });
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
    res.status(500).json({ error: err.message || 'Failed to delete review.' });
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
    res.status(500).json({ error: err.message || 'Failed to send mass email.' });
  }
});

app.post('/api/admin/emails/send-manual', rateLimit('admin-manual-email', 30, 60 * 60 * 1000), requireAdminUser, async (req, res) => {
  try {
    const recipients = parseEmailRecipients(req.body?.recipients);
    const template = String(req.body?.template || 'custom').trim();
    const subjectOverride = String(req.body?.subject || '').trim();
    const body = String(req.body?.body || '').trim();
    const orderLookup = String(req.body?.orderLookup || '').trim();
    const carrier = String(req.body?.carrier || '').trim();
    const trackingNumber = String(req.body?.trackingNumber || '').trim();

    if (recipients.length === 0) {
      return res.status(400).json({ error: 'Enter at least one recipient email.' });
    }

    const orderData = orderLookup ? await findOrderForManualEmail(orderLookup) : null;
    if ((template === 'order-confirmation' || template === 'tracking-update') && !orderData) {
      return res.status(400).json({ error: 'Enter a valid order number or order document id for this template.' });
    }
    if (template === 'tracking-update' && !trackingNumber) {
      return res.status(400).json({ error: 'Tracking number is required for tracking update emails.' });
    }

    let sent = 0;
    const failures: string[] = [];

    for (const recipient of recipients) {
      try {
        if (template === 'order-confirmation' && orderData) {
          await sendOrderConfirmationEmail({ ...orderData, customerEmail: recipient });
        } else if (template === 'tracking-update' && orderData) {
          await sendTrackingEmail({ ...orderData, customerEmail: recipient }, carrier, trackingNumber);
        } else {
          const content = buildManualEmailContent(template, subjectOverride, body, {
            orderData,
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
    res.status(500).json({ error: err.message || 'Failed to send manual email.' });
  }
});

app.get('/api/account/email-preferences', rateLimit('account-email-preferences-get', 60, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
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
    res.status(500).json({ error: err.message || 'Failed to load email preferences.' });
  }
});

app.post('/api/account/email-preferences', rateLimit('account-email-preferences-update', 30, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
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
    res.status(500).json({ error: err.message || 'Failed to update email preferences.' });
  }
});

app.post('/api/admin/orders/:orderId/tracking', requireAdminUser, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    const carrier = String(req.body?.carrier || '').trim();
    const trackingNumber = String(req.body?.trackingNumber || '').trim();
    if (!orderId || !trackingNumber) {
      return res.status(400).json({ error: 'Order id and tracking number are required.' });
    }

    const orderRef = db.collection('orders').doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const orderData = { id: orderSnap.id, ...orderSnap.data() };
    await orderRef.update({
      trackingNumber,
      carrier,
      fulfillmentStatus: 'shipped',
      trackingEmailSent: false,
      trackingEmailError: admin.firestore.FieldValue.delete(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    try {
      await sendTrackingEmail(orderData, carrier, trackingNumber);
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
    res.status(500).json({ error: err.message || 'Failed to update tracking.' });
  }
});

// API: Verify and process checkout session (Dual Webhook/Client protection)
app.post('/api/checkout/verify-session', rateLimit('checkout-verify-session', 30, 15 * 60 * 1000), async (req, res) => {
  try {
    const { sessionId } = req.body;
    if (!sessionId) {
      return res.status(400).json({ error: 'Session ID is required.' });
    }

    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status === 'paid') {
      const orderRecord = await finalizePaidOrder(session);
      return res.json({
        success: true,
        order: {
          orderNumber: (orderRecord as any).orderNumber
        }
      });
    } else {
      return res.status(400).json({ error: 'Payment is not completed. Session status: ' + session.payment_status });
    }
  } catch (error: any) {
    console.error('Verify checkout error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/checkout/verify-payment-intent', rateLimit('checkout-verify-payment-intent', 30, 15 * 60 * 1000), requireFirebaseUser, async (req, res) => {
  try {
    const paymentIntentId = String(req.body?.paymentIntentId || '').trim();
    if (!paymentIntentId) {
      return res.status(400).json({ error: 'PaymentIntent ID is required.' });
    }

    const stripe = getStripe();
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (paymentIntent.status !== 'succeeded') {
      return res.status(400).json({ error: `Payment is not completed. Payment status: ${paymentIntent.status}` });
    }

    const orderRecord = await finalizePaidPaymentIntent(paymentIntent);
    res.json({
      success: true,
      order: {
        orderNumber: (orderRecord as any).orderNumber
      }
    });
  } catch (error: any) {
    console.error('Verify PaymentIntent error:', error);
    res.status(500).json({ error: error.message || 'Failed to verify embedded payment.' });
  }
});

// --- HELPER DATABASE UTILITIES ---

interface CartValidation {
  valid: boolean;
  reason?: string;
  subtotal: number;
  items: any[];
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
    case 'NS': case 'NOVA SCOTIA':
    case 'PE': case 'PEI': case 'PRINCE EDWARD ISLAND':
      return { rate: 0.15, label: 'HST (15%)' };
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

  for (const item of items) {
    if (!item.productId) {
      return { valid: false, reason: 'Invalid product specifications in cart.', subtotal: 0, items: [] };
    }

    const pSnap = await db.collection('products').doc(item.productId).get();
    if (!pSnap.exists) {
      return { valid: false, reason: `Product ${item.name} not found.`, subtotal: 0, items: [] };
    }

    const product = pSnap.data();
    if (!product || product.status !== 'active' || product.isOutOfStock) {
      return { valid: false, reason: `Product ${item.name} is currently out of stock or inactive.`, subtotal: 0, items: [] };
    }

    if (item.quantity > product.inventory) {
      return {
        valid: false,
        reason: `Insufficient inventory for ${item.name}. Only ${product.inventory} items remaining.`,
        subtotal: 0,
        items: []
      };
    }

    // Determine the real, secure price (protects against client modifications)
    const realPrice = product.salePrice > 0 && product.salePrice < product.price ? product.salePrice : product.price;
    subtotal += realPrice * item.quantity;

    validatedItems.push({
      productId: item.productId,
      name: product.name,
      slug: product.slug,
      price: realPrice,
      quantity: item.quantity,
      size: item.size || 'M',
      color: item.color || 'Black',
      image: product.images?.[0] || '',
      sku: product.sku || ''
    });
  }

  return {
    valid: true,
    subtotal,
    items: validatedItems
  };
}

async function validateDiscountCode(code: string, subtotal: number) {
  const normCode = code.toUpperCase().trim();
  let dSnap = await db.collection('discounts').doc(normCode).get();

  if (!dSnap.exists) {
    const codeQuery = await db.collection('discounts').where('code', '==', normCode).limit(1).get();
    if (codeQuery.empty) {
      return { valid: false, reason: 'Discount coupon code is invalid.' };
    }
    dSnap = codeQuery.docs[0];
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

  let discountAmount = 0;
  if (discount.type === 'percentage') {
    discountAmount = Math.round((subtotal * (discount.value / 100)) * 100) / 100;
  } else {
    discountAmount = Math.min(discount.value, subtotal);
  }

  return {
    valid: true,
    discount: discountAmount,
    type: discount.type,
    value: discount.value,
    code: normCode
  };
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

function buildManualEmailContent(template: string, subjectOverride: string, body: string, context: any) {
  const orderData = context?.orderData;
  const orderNumber = orderData?.orderNumber || 'your order';
  const trackingNumber = context?.trackingNumber || orderData?.trackingNumber || '';
  const carrier = context?.carrier || orderData?.carrier || 'the carrier';
  const tokenValues: Record<string, string> = {
    orderNumber: orderData?.orderNumber || '',
    customerName: orderData?.customerName || '',
    customerEmail: orderData?.customerEmail || '',
    total: orderData?.total != null ? formatMoney(orderData.total) : '',
    subtotal: orderData?.subtotal != null ? formatMoney(orderData.subtotal) : '',
    shippingTotal: orderData?.shippingTotal != null ? formatMoney(orderData.shippingTotal) : '',
    taxTotal: orderData?.taxTotal != null ? formatMoney(orderData.taxTotal) : '',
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
    }
  };

  const preset = presets[template] || presets.custom;
  const manualReasons: Record<string, string> = {
    custom: 'NOX. Afterhours sent you a direct customer communication',
    'auth-code': 'you requested a verification code for a NOX. Afterhours customer account',
    'order-confirmation': 'you placed an order with NOX. Afterhours',
    'tracking-update': 'tracking information was added to your NOX. Afterhours order',
    waitlist: 'you joined the NOX. Afterhours waitlist email list',
    restock: 'you signed up to receive NOX. Afterhours restock alert emails',
    newsletter: 'you are signed up to receive NOX. Afterhours newsletter emails'
  };
  const reason = manualReasons[template] || manualReasons.custom;
  const renderedBody = replaceManualEmailTokens(body || preset.body, tokenValues);
  const renderedSubject = replaceManualEmailTokens(subjectOverride || preset.subject, tokenValues);
  const html = noxEmailShell(preset.title, `
    <div style="color:#d7d7d7;font-size:14px;line-height:1.75;">${renderManualEmailBody(renderedBody)}</div>
    ${['waitlist', 'restock', 'newsletter'].includes(template) ? emailPreferencesButtonHtml() : ''}
  `, reason);
  const text = `NOX. Afterhours by The NOX Projects\n\n${stripManualEmailMarkup(renderedBody)}${['waitlist', 'restock', 'newsletter'].includes(template) ? `\n\nManage email preferences: ${getAccountUrl()}` : ''}\n\nYou've received this email because ${reason}.\nTerms & Conditions: ${getSitePageUrl('/terms-of-service')}\nPrivacy Policy: ${getSitePageUrl('/privacy-policy')}\n\ninfo@noxafterhours.com`;

  return {
    subject: renderedSubject,
    text,
    html
  };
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
      return `<div style="margin:18px 0;"><img src="${escapeHtml(imageMatch[1].trim())}" alt="${escapeHtml(imageMatch[2] || 'NOX. Afterhours')}" style="max-width:100%;height:auto;border:1px solid #222;display:block;" /></div>`;
    }

    const buttonMatch = trimmed.match(/^\[button:([^|\]]+)\|([^\]]+)\]$/i);
    if (buttonMatch) {
      return `<div style="margin:22px 0;"><a href="${escapeHtml(buttonMatch[2].trim())}" style="display:inline-block;background:#fff;color:#000;text-decoration:none;padding:12px 18px;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;">${escapeInlineManualEmailMarkup(buttonMatch[1].trim())}</a></div>`;
    }

    if (trimmed.startsWith('### ')) {
      return `<h3 style="font-size:16px;line-height:1.35;margin:16px 0 8px;color:#fff;">${escapeInlineManualEmailMarkup(trimmed.slice(4))}</h3>`;
    }

    if (trimmed.startsWith('## ')) {
      return `<h2 style="font-size:20px;line-height:1.25;margin:18px 0 10px;color:#fff;">${escapeInlineManualEmailMarkup(trimmed.slice(3))}</h2>`;
    }

    if (trimmed.startsWith('# ')) {
      return `<h1 style="font-size:26px;line-height:1.2;margin:20px 0 12px;color:#fff;">${escapeInlineManualEmailMarkup(trimmed.slice(2))}</h1>`;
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

async function sendOrderConfirmationEmail(orderData: any) {
  const itemRows = (orderData.items || []).map((item: any) => {
    const unitPrice = Number(item.price || 0);
    const lineTotal = unitPrice * Number(item.quantity || 1);
    return `
      <tr>
        <td style="padding: 12px 0; border-bottom: 1px solid #222;">
          <strong style="color: #fff;">${escapeHtml(item.name)}</strong>
          <div style="color: #777; font-size: 11px; margin-top: 4px;">Size: ${escapeHtml(item.size)} / Color: ${escapeHtml(item.color)} / Qty: ${escapeHtml(item.quantity)}</div>
        </td>
        <td style="padding: 12px 0; border-bottom: 1px solid #222; color: #ddd; text-align: right;">${formatMoney(lineTotal)}</td>
      </tr>
    `;
  }).join('');

  const discountLine = Number(orderData.discountTotal || 0) > 0
    ? `<tr><td style="padding: 4px 0; color: #888;">Discount${orderData.discountCode ? ` (${escapeHtml(orderData.discountCode)})` : ''}</td><td style="padding: 4px 0; text-align: right; color: #ddd;">-${formatMoney(orderData.discountTotal)}</td></tr>`
    : '';

  const shippingAddress = formatAddress(orderData.shippingAddress);
  const subject = `Order ${orderData.orderNumber} confirmed - NOX. Afterhours`;
  const text = [
    `NOX. Afterhours by The NOX Projects`,
    ``,
    `Order confirmed: ${orderData.orderNumber}`,
    `Customer: ${orderData.customerName}`,
    `Email: ${orderData.customerEmail}`,
    ``,
    `Items:`,
    ...(orderData.items || []).map((item: any) => `- ${item.name} | Size: ${item.size} | Color: ${item.color} | Qty: ${item.quantity} | ${formatMoney(Number(item.price || 0) * Number(item.quantity || 1))}`),
    ``,
    `Subtotal: ${formatMoney(orderData.subtotal)}`,
    Number(orderData.discountTotal || 0) > 0 ? `Discount: -${formatMoney(orderData.discountTotal)}` : '',
    `Shipping: ${formatMoney(orderData.shippingTotal)}`,
    `Tax: ${formatMoney(orderData.taxTotal)}`,
    `Total: ${formatMoney(orderData.total)}`,
    ``,
    `Ship to: ${shippingAddress}`,
    ``,
    `We will package and ship your order within 2-4 business days.`,
    ``,
    `You've received this email because you placed an order with NOX. Afterhours.`,
    `Terms & Conditions: ${getSitePageUrl('/terms-of-service')}`,
    `Privacy Policy: ${getSitePageUrl('/privacy-policy')}`
  ].filter(Boolean).join('\n');

  const html = `
    ${noxEmailShell('Order Confirmed', `
      <p style="color: #aaa; margin: 0 0 24px;">Order <strong style="color: #fff;">${escapeHtml(orderData.orderNumber)}</strong> has been paid successfully.</p>

      <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
        ${itemRows}
      </table>

      <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 13px;">
        <tr><td style="padding: 4px 0; color: #888;">Subtotal</td><td style="padding: 4px 0; text-align: right; color: #ddd;">${formatMoney(orderData.subtotal)}</td></tr>
        ${discountLine}
        <tr><td style="padding: 4px 0; color: #888;">Shipping</td><td style="padding: 4px 0; text-align: right; color: #ddd;">${formatMoney(orderData.shippingTotal)}</td></tr>
        <tr><td style="padding: 4px 0; color: #888;">Tax</td><td style="padding: 4px 0; text-align: right; color: #ddd;">${formatMoney(orderData.taxTotal)}</td></tr>
        <tr><td style="padding: 12px 0 0; color: #fff; font-weight: 700; border-top: 1px solid #222;">Total</td><td style="padding: 12px 0 0; text-align: right; color: #fff; font-weight: 700; border-top: 1px solid #222;">${formatMoney(orderData.total)}</td></tr>
      </table>

      <div style="border-top: 1px solid #222; padding-top: 18px; margin-top: 22px;">
        <div style="font-size: 11px; letter-spacing: 0.2em; color: #888; text-transform: uppercase; margin-bottom: 8px;">Shipping Address</div>
        <div style="color: #ddd; line-height: 1.6;">${escapeHtml(orderData.customerName)}<br />${escapeHtml(shippingAddress)}</div>
      </div>

      <p style="color: #777; font-size: 12px; line-height: 1.6; margin-top: 24px;">We will package and ship your order within 2-4 business days. A tracking number will be emailed when your order ships.</p>
    `, 'you placed an order with NOX. Afterhours')}
  `;

  await sendNoxEmail(orderData.customerEmail, subject, text, html);
}

async function sendTrackingEmail(orderData: any, carrier: string, trackingNumber: string) {
  const shippingAddress = formatAddress(orderData.shippingAddress);
  const subject = `Tracking added for order ${orderData.orderNumber} - NOX. Afterhours`;
  const text = [
    'NOX. Afterhours by The NOX Projects',
    '',
    `Tracking has been added to order ${orderData.orderNumber}.`,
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
  ].join('\n');
  const html = noxEmailShell('Your order tracking is ready', `
    <p style="color:#cfcfcf;font-size:14px;line-height:1.7;margin:0 0 18px;">Tracking information has been added to your NOX. Afterhours order.</p>
    <div style="background:#0b0b0b;border:1px solid #252525;padding:18px;margin:20px 0;">
      <div style="color:#888;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Order</div>
      <div style="color:#fff;font-weight:700;margin-bottom:14px;">${escapeHtml(orderData.orderNumber)}</div>
      <div style="color:#888;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Carrier</div>
      <div style="color:#fff;font-weight:700;margin-bottom:14px;">${escapeHtml(carrier || 'Carrier not specified')}</div>
      <div style="color:#888;font-size:11px;letter-spacing:.18em;text-transform:uppercase;margin-bottom:6px;">Tracking Number</div>
      <div style="color:#fff;font-weight:700;word-break:break-word;">${escapeHtml(trackingNumber)}</div>
    </div>
    <p style="color:#888;font-size:13px;line-height:1.7;margin:0;">Tracking updates may take time to appear after the carrier receives the package.</p>
  `, 'tracking information was added to your NOX. Afterhours order');

  await sendNoxEmail(orderData.customerEmail, subject, text, html);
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

// Finalizes a successful transactions, creates order in Firebase securely
async function finalizePaidOrder(session: Stripe.Checkout.Session) {
  const meta = session.metadata;
  if (!meta) {
    console.error('Stripe invoice lacks order metadata payload.');
    throw new Error('Missing transaction metadata.');
  }

  // 1. Check if order document with Stripe Session ID already exists
  const oQuery = await db.collection('orders').where('stripeSessionId', '==', session.id).get();
  if (!oQuery.empty) {
    console.log('Order already written for Stripe session:', session.id);
    const existingRef = oQuery.docs[0].ref;
    const existingOrder = { id: existingRef.id, ...oQuery.docs[0].data() };

    if (!(existingOrder as any).confirmationEmailSent) {
      try {
        await sendOrderConfirmationEmail(existingOrder);
        await existingRef.update({
          confirmationEmailSent: true,
          confirmationEmailSentAt: admin.firestore.FieldValue.serverTimestamp(),
          confirmationEmailError: admin.firestore.FieldValue.delete(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`Order confirmation email sent for existing order ${(existingOrder as any).orderNumber}.`);
      } catch (err: any) {
        await existingRef.update({
          confirmationEmailSent: false,
          confirmationEmailError: err.message || String(err),
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.error('Order confirmation email failed for existing order:', err);
      }
    }

    return existingOrder;
  }

  const items = JSON.parse(meta.cartItemsJson || '[]');
  const orderNumber = await generateUniqueOrderNumber();

  // Retrieve shipping information from Stripe session
  const stripeShipping = (session as any).shipping_details;
  const shippingAddress = {
    addressLine1: stripeShipping?.address?.line1 || '',
    addressLine2: stripeShipping?.address?.line2 || '',
    city: stripeShipping?.address?.city || '',
    state: stripeShipping?.address?.state || '',
    postalCode: stripeShipping?.address?.postal_code || '',
    country: stripeShipping?.address?.country || 'CA'
  };

  const customerName = stripeShipping?.name || meta.customerName || 'Nox Shopper';
  const customerEmail = ((session as any).customer_details?.email || meta.customerEmail || 'unknown@noxafterhours.com').toLowerCase().trim();
  const customerPhone = (session as any).customer_details?.phone || meta.customerPhone || '';

  const subtotal = parseFloat(meta.subtotal);
  const discountTotal = parseFloat(meta.discountTotal);
  const shippingTotal = parseFloat(meta.shippingTotal);
  const taxTotal = parseFloat(meta.taxTotal);
  const total = parseFloat(meta.total);

  const orderData = {
    orderNumber,
    stripeSessionId: session.id,
    stripePaymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : '',
    customerName,
    customerEmail,
    shippingAddress,
    billingAddress: shippingAddress,
    items,
    subtotal,
    discountCode: meta.discountCode || '',
    discountTotal,
    shippingTotal,
    taxTotal,
    total,
    currency: 'CAD',
    paymentStatus: 'paid',
    fulfillmentStatus: 'unfulfilled',
    confirmationEmailSent: false,
    confirmationEmailError: '',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  };

  // Perform transaction-style atomic batch updates to finalize order details safely
  const batch = db.batch();

  // Create order doc
  const orderRef = db.collection('orders').doc();
  batch.set(orderRef, orderData);

  // Decrement product stock levels
  for (const item of items) {
    const productRef = db.collection('products').doc(item.productId);
    batch.update(productRef, {
      inventory: admin.firestore.FieldValue.increment(-item.quantity),
      // Automatically toggle out of stock status if inventory hits 0
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
  }

  // Increment discount usage if applicable
  if (meta.discountCode) {
    const discountRef = db.collection('discounts').doc(meta.discountCode.toUpperCase().trim());
    batch.update(discountRef, {
      usageCount: admin.firestore.FieldValue.increment(1),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
  }

  await batch.commit();
  console.log(`Order ${orderNumber} securely persisted inside Firebase DB.`);

  // Update Customer Profile Synthesized count
  try {
    const customerRef = db.collection('customers').doc(customerEmail.toLowerCase().trim());
    const cSnap = await customerRef.get();

    if (!cSnap.exists) {
      await customerRef.set({
        name: customerName,
        email: customerEmail.toLowerCase().trim(),
        phone: customerPhone,
        orderCount: 1,
        totalSpent: total,
        lastOrderAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });
    } else {
      await customerRef.update({
        orderCount: admin.firestore.FieldValue.increment(1),
        totalSpent: admin.firestore.FieldValue.increment(total),
        lastOrderAt: admin.firestore.FieldValue.serverTimestamp(),
        phone: customerPhone || cSnap.data()?.phone || ''
      });
    }
    console.log(`Customer profile synced for: ${customerEmail}`);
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
    console.log(`Order confirmation email sent to ${customerEmail} for ${orderNumber}.`);
  } catch (err: any) {
    await orderRef.update({
      confirmationEmailSent: false,
      confirmationEmailError: err.message || String(err),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    console.error('Order confirmation email failed:', err);
  }

  // Return generated order representation
  return { id: orderRef.id, ...orderData };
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

  const orderNumber = await generateUniqueOrderNumber();
  const orderData = {
    orderNumber,
    stripeSessionId: '',
    stripePaymentIntentId: paymentIntent.id,
    customerName: pending.customerName || paymentIntent.shipping?.name || 'NOX Customer',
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
    subtotal: Number(pending.subtotal || 0),
    discountCode: pending.discountCode || '',
    discountTotal: Number(pending.discountTotal || 0),
    shippingTotal: Number(pending.shippingTotal || 0),
    taxTotal: Number(pending.taxTotal || 0),
    total: Number(pending.total || (paymentIntent.amount_received / 100)),
    currency: 'CAD',
    paymentStatus: 'paid',
    fulfillmentStatus: 'unfulfilled',
    confirmationEmailSent: false,
    confirmationEmailError: '',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  };

  if (!orderData.customerEmail) {
    throw new Error('Paid checkout is missing customer email.');
  }

  const batch = db.batch();
  const orderRef = db.collection('orders').doc();
  batch.set(orderRef, orderData);

  for (const item of items) {
    const productRef = db.collection('products').doc(item.productId);
    batch.update(productRef, {
      inventory: admin.firestore.FieldValue.increment(-item.quantity),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
  }

  if (pending.discountCode) {
    const discountRef = db.collection('discounts').doc(String(pending.discountCode).toUpperCase().trim());
    batch.update(discountRef, {
      usageCount: admin.firestore.FieldValue.increment(1),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
  }

  batch.update(pendingRef, {
    status: 'paid',
    orderNumber,
    orderId: orderRef.id,
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  });

  await batch.commit();
  console.log(`Embedded payment order ${orderNumber} securely persisted inside Firebase DB.`);

  try {
    const customerRef = db.collection('customers').doc(orderData.customerEmail);
    const cSnap = await customerRef.get();
    if (!cSnap.exists) {
      await customerRef.set({
        name: orderData.customerName,
        email: orderData.customerEmail,
        phone: orderData.customerPhone,
        orderCount: 1,
        totalSpent: orderData.total,
        lastOrderAt: admin.firestore.FieldValue.serverTimestamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });
    } else {
      await customerRef.update({
        orderCount: admin.firestore.FieldValue.increment(1),
        totalSpent: admin.firestore.FieldValue.increment(orderData.total),
        lastOrderAt: admin.firestore.FieldValue.serverTimestamp(),
        phone: orderData.customerPhone || cSnap.data()?.phone || ''
      });
    }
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
        image: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600&auto=format&fit=crop&q=80',
        sortOrder: 1
      },
      {
        id: 't-shirts',
        name: 'T-Shirts',
        slug: 't-shirts',
        description: 'Everyday NOX Afterhours graphic and essential tees.',
        image: 'https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?w=600&auto=format&fit=crop&q=80',
        sortOrder: 2
      },
      {
        id: 'pants',
        name: 'Pants',
        slug: 'pants',
        description: 'Streetwear pants, sweats, and bottoms.',
        image: 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=600&auto=format&fit=crop&q=80',
        sortOrder: 3
      },
      {
        id: 'activewear',
        name: 'Activewear',
        slug: 'activewear',
        description: 'Performance-inspired activewear and training pieces.',
        image: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=600&auto=format&fit=crop&q=80',
        sortOrder: 4
      },
      {
        id: 'accessories',
        name: 'Accessories',
        slug: 'accessories',
        description: 'Finishing pieces, hats, bags, and NOX Afterhours essentials.',
        image: 'https://images.unsplash.com/photo-1523779105320-d1cd346ff52b?w=600&auto=format&fit=crop&q=80',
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
        answer: 'NOX. Afterhours uses a $25.00 CAD flat shipping rate for all orders.',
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
        answer: 'Return requests must be made within 14 days of delivery and are reviewed for defective items, wrong items, or the wrong size sent by NOX. Afterhours. Items must be unworn, unwashed, unaltered, and approved before being sent back.',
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
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
    console.log('Production static delivery configured at path:', distPath);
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

// Only skip the HTTP listener inside managed Firebase/Cloud Run functions.
// Hostinger may have FIREBASE_CONFIG set as a normal env var, so do not use
// that as a reason to suppress app.listen().
if (!process.env.FUNCTION_NAME && !process.env.FUNCTION_TARGET && !process.env.K_SERVICE) {
  startServer();
}

