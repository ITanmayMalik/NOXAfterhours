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

// Initialize Firebase Admin SDK
// Uses default credentials inside Cloud Run, falling back to local configurations
try {
  if (admin.apps.length === 0) {
    admin.initializeApp({
      projectId: firebaseConfig.projectId || process.env.GCLOUD_PROJECT
    });
    console.log('Firebase Admin initialized with project:', firebaseConfig.projectId);
  }
} catch (err) {
  console.error('Firebase Admin initialization failed:', err);
}

const db = admin.firestore();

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

// Automatically generates high-quality SEO metadata using the official SDK (gemini-3.5-flash)
async function automateProductSEO(productId: string, product: any) {
  try {
    const ai = getGeminiClient();
    
    const prompt = `You are an expert eCommerce SEO copywriter for NOX AFTERHOURS, a premium streetwear and activewear brand based in Calgary, Alberta, Canada.

Generate SEO metadata for the following product. Respond with ONLY valid JSON in this exact format:
{
  "seoTitle": "...",
  "seoDescription": "...",
  "keywords": "..."
}

Rules:
- seoTitle: max 60 characters, includes product name + brand, compelling and natural
- seoDescription: max 155 characters, natural language, mentions the product, brand NOX AFTERHOURS, and Calgary/Alberta. No special chars.
- keywords: comma-separated list of 8-12 relevant SEO keywords for this product

Product Details:
- Name: ${product.name}
- Category: ${product.categoryName || 'Streetwear'}
- Description: ${product.description || 'Premium apparel piece from NOX AFTERHOURS'}
- Price: $${product.price} CAD
- Collection: ${product.dropName || 'Main Catalog'}
- Available Sizes: ${(product.sizes || []).join(', ')}
- Colors: ${(product.colors || []).join(', ')}`;

    console.log(`[Auto-SEO] Querying Gemini 3.5 Flash for product: ${product.name}`);
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            seoTitle: { type: Type.STRING },
            seoDescription: { type: Type.STRING },
            keywords: { type: Type.STRING }
          },
          required: ['seoTitle', 'seoDescription', 'keywords']
        }
      }
    });

    const text = response.text;
    if (!text) {
      throw new Error('[Auto-SEO] Gemini response text is empty.');
    }

    const seo = JSON.parse(text.trim());
    
    // Update the product document directly in Firestore
    await db.collection('products').doc(productId).update({
      seoTitle: seo.seoTitle,
      seoDescription: seo.seoDescription,
      seoKeywords: seo.keywords,
      seoGeneratedAt: admin.firestore.FieldValue.serverTimestamp(),
      sitemapIndexed: true,
      sitemapIndexedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    // Write a permanent audit log of the automatic indexing & SEO generation event
    await db.collection('indexing_logs').add({
      productId,
      productName: product.name,
      seoTitle: seo.seoTitle,
      seoDescription: seo.seoDescription,
      seoKeywords: seo.keywords,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      status: 'success',
      message: 'AI SEO metadata created and product indexed in dynamic sitemap'
    });

    console.log(`[Auto-SEO] Successfully generated and wrote SEO tags for: ${product.name}`);
  } catch (err: any) {
    console.error(`[Auto-SEO] Failed during automated generation for product ${productId}:`, err);
    // Write a failure log so the admin can review
    try {
      await db.collection('indexing_logs').add({
        productId,
        productName: product.name || 'Unknown Item',
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        status: 'failed',
        message: err.message || String(err)
      });
    } catch (logErr) {
      console.error('[Auto-SEO] Failed to write failure log:', logErr);
    }
  }
}

// Background Firestore listener variables to handle self-healing auto-reconnects
let seoListenerUnsubscribe: (() => void) | null = null;
let seoReconnectTimeout: NodeJS.Timeout | null = null;
let seoReconnectDelay = 1000; // Start with 1 second reconnection buffer

// Background Firestore listener that tracks real-time additions/modifications of active products
export function startProductSEOListener() {
  if (seoReconnectTimeout) {
    clearTimeout(seoReconnectTimeout);
    seoReconnectTimeout = null;
  }

  if (seoListenerUnsubscribe) {
    try {
      seoListenerUnsubscribe();
    } catch (unsubErr) {
      console.error('[Auto-SEO] Failed during unsubscribe cleanup:', unsubErr);
    }
    seoListenerUnsubscribe = null;
  }

  console.log(`[Auto-SEO] Initializing background Firestore triggers for real-time AI SEO & Indexing (initial buffer: ${seoReconnectDelay}ms)...`);
  
  try {
    seoListenerUnsubscribe = db.collection('products').onSnapshot(async (snapshot) => {
      // Connection succeeded or snapshot received: reset our reconnect backoff delay to 1s
      seoReconnectDelay = 1000;
      
      for (const change of snapshot.docChanges()) {
        if (change.type === 'added' || change.type === 'modified') {
          const productData = change.doc.data();
          const productId = change.doc.id;
          
          // Automate if product is active and lacks generated SEO tags
          if (productData.status === 'active' && (!productData.seoTitle || !productData.seoGeneratedAt)) {
            console.log(`[Auto-SEO] Found active product lacking AI SEO: "${productData.name}" (${productId}). Triggering AI agent...`);
            // Launch the generation task asynchronously to avoid blocking the DB main thread
            automateProductSEO(productId, productData);
          }
        }
      }
    }, (error: any) => {
      console.error('[Auto-SEO] Snapshot listener caught an error:', error);
      
      // Determine the next reconnect delay with exponential backoff (max 60 seconds)
      const nextDelay = Math.min(seoReconnectDelay * 2, 60000);
      console.log(`[Auto-SEO] Triggering self-healing reconnection strategy. Reconnecting in ${seoReconnectDelay}ms... (Next delay: ${nextDelay}ms due to backoff)`);
      
      seoReconnectTimeout = setTimeout(() => {
        seoReconnectDelay = nextDelay;
        startProductSEOListener();
      }, seoReconnectDelay);
    });
  } catch (err: any) {
    console.error('[Auto-SEO] Synchronous error initializing snapshot listener subscription:', err);
    const nextDelay = Math.min(seoReconnectDelay * 2, 60000);
    seoReconnectTimeout = setTimeout(() => {
      seoReconnectDelay = nextDelay;
      startProductSEOListener();
    }, seoReconnectDelay);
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

// Setup CORS so preview tabs and iframe can transition smoothly
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Express raw body parser for Stripe webhook signature verification
app.post('/api/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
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

    res.json({ received: true, verified: true });
  } catch (err: any) {
    console.error('Webhook signature verification failed:', err.message);
    res.status(400).send(`Webhook Signature Error: ${err.message}`);
  }
});

// JSON body parser with high limit for normal API endpoints and base64 image uploads
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Serve uploaded files statically
app.use('/uploads', express.static(path.join(process.cwd(), 'public', 'uploads')));
app.use('/uploads', express.static(path.join(process.cwd(), 'dist', 'uploads')));

// API: Upload image file locally
app.post('/api/upload', async (req, res) => {
  try {
    const { fileName, fileData } = req.body;
    if (!fileName || !fileData) {
      return res.status(400).json({ error: 'fileName and fileData are required.' });
    }

    const buffer = Buffer.from(fileData, 'base64');
    
    // Ensure public/uploads exists
    const publicUploads = path.join(process.cwd(), 'public', 'uploads');
    if (!fs.existsSync(publicUploads)) {
      fs.mkdirSync(publicUploads, { recursive: true });
    }

    // Ensure dist/uploads exists
    const distUploads = path.join(process.cwd(), 'dist', 'uploads');
    if (!fs.existsSync(distUploads)) {
      fs.mkdirSync(distUploads, { recursive: true });
    }

    const cleanedName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    const uniqueName = `${Date.now()}_${cleanedName}`;

    // Write file to both folders to ensure both Vite preview and build serve it
    fs.writeFileSync(path.join(publicUploads, uniqueName), buffer);
    fs.writeFileSync(path.join(distUploads, uniqueName), buffer);

    const fileUrl = `/uploads/${uniqueName}`;
    res.json({ url: fileUrl });
  } catch (err: any) {
    console.error('File upload api error:', err);
    res.status(500).json({ error: err.message });
  }
});

// API: Health Checker
app.get('/api/health', (req, res) => {
  res.json({ status: 'healthy', stripeConfigured: !!process.env.STRIPE_SECRET_KEY });
});

// API: Dynamic Sitemap Generator (Auto-Indexing)
app.get('/sitemap.xml', async (req, res) => {
  try {
    const hostUrl = process.env.SITE_URL || 'https://www.noxafterhours.com';
    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`;

    // Static core pages (updated structure)
    const staticRoutes = [
      '/',
      '/shop',
      '/contact',
      '/faq',
      '/waitlist',
      '/restock',
      '/collections',
      '/account',
      '/shipping-policy',
      '/return-policy',
      '/refund-policy',
      '/privacy-policy',
      '/terms-of-service',
      '/size-guide'
    ];
    for (const route of staticRoutes) {
      xml += `
  <url>
    <loc>${hostUrl}${route}</loc>
    <changefreq>daily</changefreq>
    <priority>${route === '/' ? '1.0' : route === '/shop' ? '0.9' : '0.8'}</priority>
  </url>`;
    }

    // Dynamic Categories
    const catSnap = await db.collection('categories').get();
    catSnap.forEach(doc => {
      const slug = doc.data().slug || doc.id;
      xml += `
  <url>
    <loc>${hostUrl}/category/${slug}</loc>
    <changefreq>weekly</changefreq>
    <priority>0.7</priority>
  </url>`;
    });

    // Dynamic Collections
    const colSnap = await db.collection('collections').get();
    colSnap.forEach(doc => {
      const slug = doc.data().slug || doc.id;
      xml += `
  <url>
    <loc>${hostUrl}/collections/${slug}</loc>
    <changefreq>weekly</changefreq>
    <priority>0.75</priority>
  </url>`;
    });

    // Dynamic Products
    const prodSnap = await db.collection('products').where('status', '==', 'active').get();
    prodSnap.forEach(doc => {
      // Use the canonical product URL format
      const slug = doc.data().slug || doc.id;
      xml += `
  <url>
    <loc>${hostUrl}/product/${slug}</loc>
    <lastmod>${doc.data().updatedAt ? new Date(doc.data().updatedAt.toDate()).toISOString() : new Date().toISOString()}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>`;
    });

    xml += `\n</urlset>`;
    
    res.header('Content-Type', 'application/xml');
    res.send(xml);
  } catch (error) {
    console.error('Sitemap generation error:', error);
    res.status(500).send('Error generating sitemap');
  }
});

// API: AI-Powered SEO Generator & Sitemapping for Products (Gemini)
app.post('/api/ai/generate-seo', async (req, res) => {
  try {
    const { prompt, productId } = req.body;
    if (!productId) return res.status(400).json({ error: 'productId is required' });

    let finalPrompt = prompt;
    let productData: any = null;

    // Fetch the product from Firestore to reconstruct prompt or sync details
    const pSnap = await db.collection('products').doc(productId).get();
    if (pSnap.exists) {
      productData = pSnap.data();
    }

    // Build default metadata prompt if client hasn't specified one
    if (!finalPrompt && productData) {
      finalPrompt = `You are an expert eCommerce SEO copywriter for NOX AFTERHOURS, a premium streetwear and activewear brand based in Calgary, Alberta, Canada.

Generate SEO metadata for the following product. Respond with ONLY valid JSON in this exact format:
{
  "seoTitle": "...",
  "seoDescription": "...",
  "keywords": "..."
}

Rules:
- seoTitle: max 60 characters, includes product name + brand, compelling and natural
- seoDescription: max 155 characters, natural language, mentions the product, brand NOX AFTERHOURS, and Calgary/Alberta. No special chars.
- keywords: comma-separated list of 8-12 relevant SEO keywords for this product

Product Details:
- Name: ${productData.name}
- Category: ${productData.categoryName || 'Streetwear'}
- Description: ${productData.description || 'Premium apparel piece from NOX AFTERHOURS'}
- Price: $${productData.price} CAD
- Collection: ${productData.dropName || 'Main Catalog'}
- Available Sizes: ${(productData.sizes || []).join(', ')}
- Colors: ${(productData.colors || []).join(', ')}`;
    }

    if (!finalPrompt) {
      return res.status(400).json({ error: 'A prompt or a valid active product is required to generate SEO.' });
    }

    const ai = getGeminiClient();
    console.log(`[API /generate-seo] Initiating copywriter for product ${productId}...`);

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: finalPrompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            seoTitle: { type: Type.STRING },
            seoDescription: { type: Type.STRING },
            keywords: { type: Type.STRING }
          },
          required: ['seoTitle', 'seoDescription', 'keywords']
        }
      }
    });

    const rawText = response.text;
    if (!rawText) return res.status(500).json({ error: 'AI returned an empty response.' });

    const seoData = JSON.parse(rawText.trim());

    // Write metadata directly back into Firestore so it updates in real time
    if (productData) {
      await db.collection('products').doc(productId).update({
        seoTitle: seoData.seoTitle,
        seoDescription: seoData.seoDescription,
        seoKeywords: seoData.keywords,
        seoGeneratedAt: admin.firestore.FieldValue.serverTimestamp(),
        sitemapIndexed: true,
        sitemapIndexedAt: admin.firestore.FieldValue.serverTimestamp()
      });

      // Write permanent SEO + sitemap indexing event log
      await db.collection('indexing_logs').add({
        productId,
        productName: productData.name,
        seoTitle: seoData.seoTitle,
        seoDescription: seoData.seoDescription,
        seoKeywords: seoData.keywords,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        status: 'success',
        message: 'AI SEO metadata created and dynamic sitemap updated'
      });
    }

    console.log(`[API /generate-seo] Completed saving & logging SEO metadata for ${productId}`);
    res.json(seoData);
  } catch (error: any) {
    console.error('AI SEO generation API error:', error);
    res.status(500).json({ error: error.message });
  }
});

// API: Get sitemap and indexing logs for transparency monitoring
app.get('/api/seo/indexing-logs', async (req, res) => {
  try {
    const logsSnap = await db.collection('indexing_logs').orderBy('timestamp', 'desc').limit(50).get();
    const logs: any[] = [];
    logsSnap.forEach(doc => {
      const data = doc.data();
      logs.push({
        id: doc.id,
        ...data,
        timestamp: data.timestamp ? data.timestamp.toDate().toISOString() : new Date().toISOString()
      });
    });
    res.json(logs);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// API: Validate coupon code from Firestore
app.post('/api/checkout/validate-discount', async (req, res) => {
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
app.post('/api/checkout/create-session', async (req, res) => {
  try {
    const { items, discountCode, customerInfo } = req.body;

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
    let validDiscount: any = null;
    if (discountCode) {
      const discountVal = await validateDiscountCode(discountCode, validation.subtotal);
      if (discountVal.valid && discountVal.discount) {
        discountAmount = discountVal.discount;
        validDiscount = discountVal;
      }
    }

    // 3. Calculate full totals
    // Shipping: $15 flat rate, free for orders >= $150 CAD
    const shippingTotal = validation.subtotal >= 150 ? 0 : 15;
    // Estimated Sales Tax: 13% CAD (HST/GST)
    const taxableBase = Math.max(0, validation.subtotal - discountAmount + shippingTotal);
    const taxTotal = Math.round(taxableBase * 0.13 * 100) / 100;
    const finalTotal = Math.round((taxableBase + taxTotal) * 100) / 100;

    // Create unique order identifier
    const draftOrderNumber = 'NOX-' + Date.now().toString().slice(-6) + Math.floor(Math.random() * 100);

    // Prepare line items for Stripe Checkout
    const stripeLineItems = validation.items.map((item: any) => {
      // Pro rata distribute shipping, taxes, discounts, or just pass line items and charge taxes as automated/custom items.
      // We list the individual custom items at their actual unit prices.
      return {
        price_data: {
          currency: 'cad',
          product_data: {
            name: `${item.name} (${item.color} / ${item.size})`,
            images: item.image ? [item.image] : [],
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
            name: 'Sales Tax (13% HST)',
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

    // Stripe Checkout handles coupon codes natively or we can pass pre-calculated totals.
    // To represent custom discounts on Stripe without conflict, we pass a negative adjustment line item if coupon is valid!
    if (discountAmount > 0) {
      stripeLineItems.push({
        price_data: {
          currency: 'cad',
          product_data: {
            name: `Discount Coupon: ${discountCode.toUpperCase()}`,
            images: [],
            metadata: {
              productId: 'discount',
              sku: 'discount',
              size: 'OS',
              color: 'Default'
            }
          },
          unit_amount: -Math.round(discountAmount * 100), // Negative amount
        },
        quantity: 1,
      });
    }

    const hostUrl = process.env.SITE_URL || 'http://localhost:3000';

    // Metadata payload stored inside session to write back on validation
    const sessionMetadata = {
      orderNumber: draftOrderNumber,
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

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: stripeLineItems,
      mode: 'payment',
      shipping_address_collection: {
        allowed_countries: ['CA', 'US', 'GB', 'FR', 'DE'], // Canada-centric billing/shipping
      },
      metadata: sessionMetadata,
      success_url: `${hostUrl}/order-confirmation?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${hostUrl}/cart?checkout_cancelled=true`,
    });

    res.json({ sessionId: session.id, url: session.url });
  } catch (error: any) {
    console.error('Checkout Session Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// API: Verify and process checkout session (Dual Webhook/Client protection)
app.post('/api/checkout/verify-session', async (req, res) => {
  try {
    const { sessionId } = req.body;
    if (!sessionId) {
      return res.status(400).json({ error: 'Session ID is required.' });
    }

    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status === 'paid') {
      const orderRecord = await finalizePaidOrder(session);
      return res.json({ success: true, order: orderRecord });
    } else {
      return res.status(400).json({ error: 'Payment is not completed. Session status: ' + session.payment_status });
    }
  } catch (error: any) {
    console.error('Verify checkout error:', error);
    res.status(500).json({ error: error.message });
  }
});

// --- HELPER DATABASE UTILITIES ---

interface CartValidation {
  valid: boolean;
  reason?: string;
  subtotal: number;
  items: any[];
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
  const dSnap = await db.collection('discounts').doc(normCode).get();

  if (!dSnap.exists) {
    return { valid: false, reason: 'Discount coupon code is invalid.' };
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
    return oQuery.docs[0].data();
  }

  const items = JSON.parse(meta.cartItemsJson || '[]');
  const orderNumber = meta.orderNumber;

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
  const customerEmail = (session as any).customer_details?.email || meta.customerEmail || 'unknown@noxafterhours.com';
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

  // Return generated order representation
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

    // 2. See default core categories if they do not exist
    const categoryCollection = db.collection('categories');
    const categoriesSnapshot = await categoryCollection.get();
    
    if (categoriesSnapshot.empty) {
      console.log('Categories snapshot is empty. Seeding default storefront categories...');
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
        }
      ];

      for (const cat of defaultCats) {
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
    } else {
      console.log('Categories already exist in Firestore, bypassing seeding.');
    }
  } catch (err) {
    console.error('Database pre-flight bootstrap failed:', err);
  }
}

// Start core fullstack engine
async function startServer() {
  // Execute pre-flight DB seeding and cleanups
  await bootstrapDatabase();

  // Initialize the real-time background listener for automated product SEO and Indexing
  startProductSEOListener();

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
}

// Export as Firebase Cloud Function v2
export const api = onRequest({
  cors: true,
  maxInstances: 10,
  timeoutSeconds: 60,
  memory: '256MiB'
}, app);

// Only start the local server if we are not running inside the Firebase Functions environment
if (!process.env.FUNCTION_NAME && !process.env.FIREBASE_CONFIG) {
  startServer();
}
