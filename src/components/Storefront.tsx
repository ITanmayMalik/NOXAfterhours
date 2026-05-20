import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShoppingBag, ChevronRight, X, Plus, Minus, Check, ArrowRight, Star, HelpCircle, Mail, Instagram, ShieldCheck, MapPin } from 'lucide-react';
import { db } from '../lib/firebase';
import { collection, getDocs } from 'firebase/firestore';
import { Product, Category, Collection } from '../types';

// Import our custom modular sub-components
import Navbar from './Navbar';
import ProductCard from './ProductCard';
import CartDrawer, { CartItem } from './CartDrawer';
import PolicyDialog from './PolicyDialog';
import CheckoutPage from './CheckoutPage';

// Default dynamic categories when database is empty so there's instant premium catalog to play with!
const BOOTSTRAP_CATEGORIES: Category[] = [
  { id: 'cat-1', name: 'Hoodies', slug: 'hoodies', description: 'Heavyweight loopback fleece hoodies.', image: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600&auto=format&fit=crop&q=80', status: 'active', sortOrder: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'cat-2', name: 'T-Shirts', slug: 't-shirts', description: 'Deconstructed mid-heavy cotton statement garments.', image: 'https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?w=600&auto=format&fit=crop&q=80', status: 'active', sortOrder: 2, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'cat-3', name: 'Pants', slug: 'pants', description: 'Technical multi-pocket cargo pants and heavy utility denim.', image: 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=600&auto=format&fit=crop&q=80', status: 'active', sortOrder: 3, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'cat-4', name: 'Activewear', slug: 'activewear', description: 'High-performance stretch shells tuned for action.', image: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=600&auto=format&fit=crop&q=80', status: 'active', sortOrder: 4, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
];

const BOOTSTRAP_COLLECTIONS: Collection[] = [
  { id: 'drop-1', name: 'VORTEX NOISE', slug: 'vortex-noise', description: 'Heavy French-terry knits and reflective graphic prints.', image: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600&auto=format&fit=crop&q=80', status: 'active', featured: true, productIds: [], launchDate: new Date().toISOString(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'drop-2', name: 'TERRAIN TACTICAL', slug: 'terrain-tactical', description: 'Water-resistant micro ripstocks and nylon storage layers.', image: 'https://images.unsplash.com/photo-1542272604-787c3835535d?w=600&auto=format&fit=crop&q=80', status: 'active', featured: true, productIds: [], launchDate: new Date().toISOString(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
];

const BOOTSTRAP_PRODUCTS: Product[] = [
  {
    id: 'prod-1',
    name: 'NOX "VORTEX" HEAVYWEIGHT FLEECE HOODIE',
    slug: 'vortex-heavyweight-hoodie',
    description: 'A heavyweight, highly structured fleece sweatshirt. 550 GSM French Terry, featuring custom embroidered vortex chest detailing, double-lined drop shoulder hood, and tight ribbed knit hems. Handcrafted in Canada.',
    shortDescription: 'Heavy-duty 550 GSM French Terry streetwear hoodie.',
    price: 180,
    salePrice: 165,
    categoryId: 'cat-1',
    categoryName: 'Hoodies',
    dropId: 'drop-1',
    dropName: 'VORTEX NOISE',
    images: [
      'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600&auto=format&fit=crop&q=80'
    ],
    sizes: ['S', 'M', 'L', 'XL'],
    colors: ['Onyx Black', 'Ash Greige'],
    inventory: 45,
    sku: 'NOX-VTX-HD-BLK',
    status: 'active',
    featured: true,
    isFeatured: true,
    isNewArrival: true,
    isSale: true,
    isFinalSale: false,
    isOutOfStock: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-2',
    name: 'NOX PROJECT "CHRONO" DECONSTRUCTED TEE',
    slug: 'chrono-deconstructed-tee',
    description: 'Constructed from premium 280 GSM single jersey cotton. Features custom raw-edge split seams, double-layered neck band, and back industrial schematic printing.',
    shortDescription: 'Premium deconstructed 280 GSM heavyweight cotton tee.',
    price: 85,
    salePrice: 0,
    categoryId: 'cat-2',
    categoryName: 'T-Shirts',
    dropId: 'drop-1',
    dropName: 'VORTEX NOISE',
    images: [
      'https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?w=600&auto=format&fit=crop&q=80'
    ],
    sizes: ['S', 'M', 'L', 'XL'],
    colors: ['Chalk White', 'Core Onyx'],
    inventory: 60,
    sku: 'NOX-CHRN-TE-WHT',
    status: 'active',
    featured: true,
    isFeatured: true,
    isNewArrival: false,
    isSale: false,
    isFinalSale: false,
    isOutOfStock: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-3',
    name: 'NOX ACTIVE "TERRAIN" TECHNICAL STRETCH CARGOS',
    slug: 'terrain-technical-cargos',
    description: 'Engineered with double-woven windproof nylon. Includes deep utility multi-pockets, articulated knees for enhanced extension range, water-resistant zippers, and toggled cuff cords.',
    shortDescription: 'Water-resistant technical stretch cargos.',
    price: 155,
    salePrice: 139,
    categoryId: 'cat-3',
    categoryName: 'Pants',
    dropId: 'drop-2',
    dropName: 'TERRAIN TACTICAL',
    images: [
      'https://images.unsplash.com/photo-1542272604-787c3835535d?w=600&auto=format&fit=crop&q=80'
    ],
    sizes: ['30', '32', '34', '36'],
    colors: ['Steel Olive', 'Onyx Black'],
    inventory: 12,
    sku: 'NOX-TER-CG-OLV',
    status: 'active',
    featured: true,
    isFeatured: true,
    isNewArrival: true,
    isSale: true,
    isFinalSale: false,
    isOutOfStock: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-4',
    name: 'NOX AFTERHOURS "ELEMENT" STRAPBACK CAP',
    slug: 'element-strapback-cap',
    description: 'Completed in a six-panel structured design using heavy carbon twill fabric. Highlighted by high-density 3D rubber emblem at front panel and buckle strapback adjuster.',
    shortDescription: 'Heavy carbon twill structured 6-panel cap.',
    price: 55,
    salePrice: 0,
    categoryId: 'cat-4',
    categoryName: 'Activewear',
    dropId: 'drop-2',
    dropName: 'TERRAIN TACTICAL',
    images: [
      'https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=600&auto=format&fit=crop&q=80'
    ],
    sizes: ['OS'],
    colors: ['Core Onyx'],
    inventory: 0,
    sku: 'NOX-ELM-CP-BLK',
    status: 'active',
    featured: false,
    isFeatured: false,
    isNewArrival: false,
    isSale: false,
    isFinalSale: true,
    isOutOfStock: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

export default function Storefront() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(true);

  // View state: 'home', 'shop', 'collections', 'about', 'contact', 'checkout', 'category-{slug}', 'drop-{slug}', 'shop-sale'
  const [currentView, setView] = useState('home');

  // Filters for Shop Page
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterDrop, setFilterDrop] = useState<string>('all');
  const [filterPriceRange, setFilterPriceRange] = useState<number>(300);
  const [filterStatus, setFilterStatus] = useState<string>('all'); // 'all', 'featured', 'sale', 'new'
  const [sortBy, setSortBy] = useState<string>('newest'); // 'newest', 'price-low', 'price-high', 'best-seller'

  // Cart operations
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  // Dialog / Modal details
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [chosenSize, setChosenSize] = useState('');
  const [chosenColor, setChosenColor] = useState('');

  // Policy View Dialogue State
  const [policyOpen, setPolicyOpen] = useState(false);
  const [activePolicyKey, setActivePolicyKey] = useState<string | null>(null);

  // Success signals redirect from Stripe
  const [stripeSuccessOrderNum, setStripeSuccessOrderNum] = useState<string | null>(null);

  // Load cart from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('nox_cart_list');
    if (saved) {
      try {
        setCart(JSON.parse(saved));
      } catch (e) {
        console.error('Failed to parse cart storage:', e);
      }
    }

    // Check query params for stripe redirects: ?payment_success=true&order_id=...
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment_success') === 'true' && params.get('order_id')) {
      const oid = params.get('order_id') || 'NX-STRIPE';
      setStripeSuccessOrderNum(oid);
      // Clean query parameters from URL to keep window clean
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // Sync / fetch catalog from database
  useEffect(() => {
    async function fetchCatalog() {
      try {
        const prodSnap = await getDocs(collection(db, 'products'));
        const catSnap = await getDocs(collection(db, 'categories'));
        const collSnap = await getDocs(collection(db, 'collections'));

        let finalProds: Product[] = [];
        let finalCats: Category[] = [];
        let finalColls: Collection[] = [];

        prodSnap.forEach(docSnap => {
          finalProds.push({ id: docSnap.id, ...docSnap.data() } as Product);
        });

        catSnap.forEach(docSnap => {
          finalCats.push({ id: docSnap.id, ...docSnap.data() } as Category);
        });

        collSnap.forEach(docSnap => {
          finalColls.push({ id: docSnap.id, ...docSnap.data() } as Collection);
        });

        // Use high-end bootstrapps on locked empty datasets
        if (finalProds.length === 0) finalProds = BOOTSTRAP_PRODUCTS;
        if (finalCats.length === 0) finalCats = BOOTSTRAP_CATEGORIES;
        if (finalColls.length === 0) finalColls = BOOTSTRAP_ITEMS();

        // Make sure all active flag parameters are modeled correct
        setProducts(finalProds);
        setCategories(finalCats);
        setCollections(finalColls.length > 0 ? finalColls : BOOTSTRAP_COLLECTIONS);
      } catch (err) {
        console.error('Core catalog sync failure, adopting fallback boots:', err);
        setProducts(BOOTSTRAP_PRODUCTS);
        setCategories(BOOTSTRAP_CATEGORIES);
        setCollections(BOOTSTRAP_COLLECTIONS);
      } finally {
        setLoading(false);
      }
    }

    function BOOTSTRAP_ITEMS() {
      return [];
    }

    fetchCatalog();
  }, []);

  // Intercept view navigation for categories or drops
  useEffect(() => {
    if (currentView.startsWith('category-')) {
      const slug = currentView.replace('category-', '');
      const match = categories.find(c => c.slug === slug);
      if (match) {
        setFilterCategory(match.id || 'all');
        setFilterDrop('all');
        setFilterStatus('all');
      }
    } else if (currentView.startsWith('drop-')) {
      const slug = currentView.replace('drop-', '');
      const match = collections.find(c => c.slug === slug);
      if (match) {
        setFilterDrop(match.id || 'all');
        setFilterCategory('all');
        setFilterStatus('all');
      }
    } else if (currentView === 'shop-sale') {
      setFilterStatus('sale');
      setFilterCategory('all');
      setFilterDrop('all');
    }
  }, [currentView, categories, collections]);

  const handleOpenPolicy = (key: string) => {
    setActivePolicyKey(key);
    setPolicyOpen(true);
  };

  const addToCart = (product: Product, size: string, color: string) => {
    if (product.isOutOfStock || product.inventory <= 0) return;

    const existingId = cart.findIndex(
      item => item.product.id === product.id && item.size === size && item.color === color
    );

    let nextCart = [...cart];
    if (existingId >= 0) {
      const nextQty = nextCart[existingId].quantity + 1;
      const maxInv = product.inventory ?? 99;
      if (nextQty <= maxInv) {
        nextCart[existingId].quantity = nextQty;
      }
    } else {
      nextCart.push({ product, size, color, quantity: 1 });
    }

    setCart(nextCart);
    localStorage.setItem('nox_cart_list', JSON.stringify(nextCart));
    setCartOpen(true);
    setSelectedProduct(null);
  };

  // Cart count utility
  const totalCartCount = cart.reduce((total, item) => total + item.quantity, 0);

  // Sorting and Filtering logic
  const getFilteredProducts = () => {
    let list = products.filter(p => p.status === 'active');

    // Category filter
    if (currentView.startsWith('category-')) {
      const slug = currentView.replace('category-', '');
      const categoryMatch = categories.find(c => c.slug === slug);
      if (categoryMatch) {
        list = list.filter(p => p.categoryId === categoryMatch.id);
      }
    } else if (filterCategory !== 'all') {
      list = list.filter(p => p.categoryId === filterCategory);
    }

    // Drop filter
    if (currentView.startsWith('drop-')) {
      const slug = currentView.replace('drop-', '');
      const dropMatch = collections.find(c => c.slug === slug);
      if (dropMatch) {
        list = list.filter(p => p.dropId === dropMatch.id);
      }
    } else if (filterDrop !== 'all') {
      list = list.filter(p => p.dropId === filterDrop);
    }

    // Status filter
    if (currentView === 'shop-sale') {
      list = list.filter(p => p.isSale || (p.salePrice > 0 && p.salePrice < p.price));
    } else if (filterStatus === 'featured') {
      list = list.filter(p => p.isFeatured);
    } else if (filterStatus === 'sale') {
      list = list.filter(p => p.isSale || (p.salePrice > 0 && p.salePrice < p.price));
    } else if (filterStatus === 'new') {
      list = list.filter(p => p.isNewArrival);
    }

    // Price range
    list = list.filter(p => {
      const actualPrice = p.salePrice > 0 && p.salePrice < p.price ? p.salePrice : p.price;
      return actualPrice <= filterPriceRange;
    });

    // Sorting
    if (sortBy === 'price-low') {
      list.sort((a, b) => {
        const pA = a.salePrice > 0 ? a.salePrice : a.price;
        const pB = b.salePrice > 0 ? b.salePrice : b.price;
        return pA - pB;
      });
    } else if (sortBy === 'price-high') {
      list.sort((a, b) => {
        const pA = a.salePrice > 0 ? a.salePrice : a.price;
        const pB = b.salePrice > 0 ? b.salePrice : b.price;
        return pB - pA;
      });
    } else if (sortBy === 'best-seller') {
      list.sort((a, b) => (b.inventory_sold ?? 0) - (a.inventory_sold ?? 0));
    } else if (sortBy === 'newest') {
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    return list;
  };

  const finalDisplayCatalog = getFilteredProducts();

  return (
    <div id="nox-ecom-platform" className="min-h-screen bg-brand-black text-white font-sans selection:bg-white selection:text-black pb-20 relative">
      <div className="grain pointer-events-none" />

      {/* Atmospheric deep glow meshes */}
      <div className="absolute top-10 right-1/4 w-[500px] h-[500px] bg-zinc-900/40 rounded-full blur-[160px] pointer-events-none" />
      <div className="absolute bottom-[20%] left-10 w-[400px] h-[400px] bg-stone-900/30 rounded-full blur-[160px] pointer-events-none" />

      {/* Main Bar Navigation */}
      <Navbar
        currentView={currentView}
        setView={setView}
        categories={categories}
        collections={collections}
        cartCount={totalCartCount}
        setCartOpen={setCartOpen}
      />

      {/* DYNAMIC PAGES */}
      <main className="relative z-10">
        
        {loading ? (
          <div className="h-[75vh] flex flex-col items-center justify-center font-mono text-white/30 text-[10px] uppercase gap-3">
            <div className="h-6 w-6 border-2 border-white/10 border-t-white rounded-full animate-spin" />
            <span>Verifying active catalogue secure assets...</span>
          </div>
        ) : currentView === 'checkout' ? (
          <CheckoutPage
            cart={cart}
            onBack={() => setView('shop')}
            onSuccess={(orderId) => {
              setStripeSuccessOrderNum(orderId);
              setCart([]);
              localStorage.removeItem('nox_cart_list');
              setView('home');
            }}
          />
        ) : currentView === 'home' ? (
          /* HOMEPAGE VIEW DESIGN */
          <div className="space-y-24">
            
            {/* HERO HERO CONTAINER */}
            <section className="relative h-[90vh] md:h-[95vh] w-full flex items-center justify-center overflow-hidden px-6 text-center border-b border-white/5">
              <div className="absolute inset-0 bg-black">
                <img
                  src="/public/backgrounddesktop.png"
                  alt="NOX BACKGROUND"
                  className="w-full h-full object-cover opacity-60 mix-blend-luminosity brightness-50"
                  onError={(e) => {
                    // Fallback to high-quality unsplash street image if background image does not exist
                    (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1512436991641-6745cdb1723f?w=1600&auto=format&fit=crop&q=80";
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-brand-black via-brand-black/40 to-transparent" />
              </div>

              <div id="home-hero-content" className="relative max-w-3xl space-y-6">
                <motion.span
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 }}
                  className="font-mono text-[9px] uppercase tracking-[0.3em] text-[#d6cbbc]/90 border border-[#d6cbbc]/20 rounded-full px-4 py-1.5"
                >
                  PREMIUM CANADIAN CLOTHING SYNTHESIS
                </motion.span>

                <motion.h1
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.2 }}
                  className="font-display font-light text-4xl sm:text-6xl md:text-7xl uppercase tracking-[0.1em] text-white leading-none font-sans"
                >
                  AFTERHOURS <br/>
                  <span className="font-medium text-neutral-300">CORE SERIES</span>
                </motion.h1>

                <motion.p
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.3 }}
                  className="font-mono text-[10px] md:text-xs text-white/40 max-w-lg mx-auto uppercase tracking-wider leading-relaxed"
                >
                  Heavyweight French Terrys, raw deconstructive seams, and custom technical garments engineered in limits for those who work the nocturnal gradient.
                </motion.p>

                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.4 }}
                  className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4"
                >
                  <button
                    onClick={() => setView('shop')}
                    className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-8 py-4 rounded font-mono text-[10px] uppercase tracking-[0.2em] font-bold flex items-center justify-center gap-2 duration-300 cursor-pointer"
                  >
                    Acquire Apparatus
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setView('collections')}
                    className="w-full sm:w-auto bg-transparent hover:bg-white/5 border border-white/20 text-white px-8 py-4 rounded font-mono text-[10px] uppercase tracking-[0.2em] flex items-center justify-center gap-2 duration-300 cursor-pointer"
                  >
                    Discover Drops
                  </button>
                </motion.div>
              </div>

              {/* Bottom detail badge */}
              <div className="absolute bottom-10 left-6 sm:left-12 flex items-center gap-3 font-mono text-[9px] text-white/20 uppercase tracking-widest hidden sm:flex">
                <MapPin className="h-3.5 w-3.5" />
                <span>Calgary Hub, Alberta</span>
              </div>
            </section>

            {/* FEATURED / NEW ARRIVALS GRID */}
            <section className="max-w-7xl mx-auto px-6 sm:px-12 space-y-12">
              <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between border-b border-white/5 pb-4 text-left">
                <div>
                  <span className="font-mono text-[8.5px] tracking-[0.25em] text-white/30 uppercase block">DYNAMIC INVENTORY FOCUS</span>
                  <h2 className="font-display font-light text-2xl uppercase tracking-wider text-white/95 mt-1">FEATURED ARRIVALS</h2>
                </div>
                <button
                  onClick={() => { setView('shop'); setFilterStatus('all'); }}
                  className="font-mono text-[10px] uppercase tracking-wider text-white/40 hover:text-white flex items-center gap-1.5 transition cursor-pointer mt-2 sm:mt-0"
                >
                  Explore All Core Pieces
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div id="featured-items-grid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
                {products
                  .filter(p => p.status === 'active' && (p.isFeatured || p.isNewArrival))
                  .slice(0, 3)
                  .map(product => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onClick={() => {
                        setSelectedProduct(product);
                        setChosenSize(product.sizes[0] || 'S');
                        setChosenColor(product.colors[0] || 'Core Onyx');
                      }}
                    />
                  ))}
              </div>
            </section>

            {/* FEATURED COLLECTIONS / DROPS FOCUSBANNER */}
            <section className="bg-zinc-950/40 border-t border-b border-white/5 py-20 px-6 sm:px-12">
              <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                <div className="lg:col-span-4 space-y-4 text-left">
                  <span className="font-mono text-[9px] tracking-[0.3em] text-[#d6cbbc]/90 font-semibold block uppercase">CURRENT DROPS</span>
                  <h2 className="font-display font-light text-3xl uppercase tracking-widest leading-tight text-white/95">THE NOCTURNAL GRADIENT SERIES</h2>
                  <p className="font-mono text-[10px] text-white/35 leading-relaxed tracking-wider uppercase">
                    Each launch documents a distinctive exploration of form. Strictly curated runs, no recurring assemblies. Track active collections below.
                  </p>
                  <button
                    onClick={() => setView('collections')}
                    className="bg-white hover:bg-neutral-200 text-black px-6 py-3.5 rounded font-mono text-[9.5px] uppercase tracking-[0.2em] font-bold duration-300 w-full sm:w-auto inline-flex items-center justify-center gap-1.5 cursor-pointer mt-3"
                  >
                    DISCOVER ACTIVE SERIATION
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>

                <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-6 text-left">
                  {collections.slice(0, 2).map((drop) => {
                    const linkedProducts = products.filter(p => p.dropId === drop.id && p.status === 'active');
                    return (
                      <div
                        key={drop.id}
                        onClick={() => setView(`drop-${drop.slug}`)}
                        className="bg-[#0a0a0a] border border-white/5 p-6 rounded hover:border-white/20 transition cursor-pointer flex flex-col justify-between h-[200px]"
                      >
                        <div className="space-y-2">
                          <span className="font-mono text-[8px] uppercase tracking-[0.2em] text-[#d6cbbc]">CURIOUS ASSEMBLY</span>
                          <h4 className="font-display font-medium text-sm text-white uppercase tracking-wider">{drop.name}</h4>
                          <p className="font-mono text-[10px] text-white/40 line-clamp-2 leading-relaxed uppercase">{drop.description}</p>
                        </div>
                        <div className="flex justify-between items-center font-mono text-[9px] text-white/30 border-t border-white/5 pt-3">
                          <span>{linkedProducts.length} ACTIVE ASSETS</span>
                          <span className="text-white flex items-center gap-1">GO TO DROP <ChevronRight className="h-3 w-3" /></span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* EXPLORE CATEGORIES SECTIONS */}
            <section className="max-w-7xl mx-auto px-6 sm:px-12 space-y-12">
              <div className="border-b border-white/5 pb-4 text-left">
                <span className="font-mono text-[9px] tracking-[0.25em] text-white/30 uppercase block">STRUCTURAL SPLIT</span>
                <h2 className="font-display font-light text-2xl uppercase tracking-wider text-white/95 mt-1">APPAREL SECTORS</h2>
              </div>

              <div id="home-categories-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-left">
                {categories.map((cat, idx) => (
                  <div
                    key={cat.id || idx}
                    onClick={() => setView(`category-${cat.slug}`)}
                    className="group relative h-[320px] rounded overflow-hidden cursor-pointer border border-white/5"
                  >
                    <img
                      src={cat.image || 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600&auto=format&fit=crop&q=80'}
                      alt={cat.name}
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 opacity-40 mix-blend-luminosity"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                    
                    <div className="absolute inset-0 p-6 flex flex-col justify-end">
                      <span className="font-mono text-[8px] text-white/40 uppercase tracking-widest block mb-1">Sector 0{idx + 1}</span>
                      <h4 className="font-display text-base font-light tracking-wide uppercase text-white/95 group-hover:underline">{cat.name}</h4>
                      <p className="font-mono text-[9px] text-white/30 mt-1 uppercase tracking-wider group-hover:text-white/60 transition duration-150 line-clamp-1">{cat.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* BRAND STORY SEC STATEMENT */}
            <section className="max-w-5xl mx-auto px-6 text-center py-12 space-y-6">
              <span className="font-mono text-[9px] tracking-[0.3em] text-white/30 uppercase block">THE BRAND REVELATION</span>
              <p className="font-sans font-extralight text-xl sm:text-2xl lg:text-3xl uppercase tracking-wider leading-relaxed text-[#eae5db]/90">
                "NOX Afterhours operates on a silent oath. We reject standard fast fashion telemetry in pursuit of tactile longevity. Every fabric thread is milled under North American guidelines to sustain complete kinetic performance across cold midnight boundaries."
              </p>
              <div className="h-px w-20 bg-white/20 mx-auto" />
              <span className="font-mono text-[8.5px] tracking-widest text-white/20 uppercase block">Calgary, Alberta • Canadian Crafted Series</span>
            </section>

            {/* WAITLIST / NEWSLETTER NEWS SUBSCRIPTION */}
            <section id="waitlist-join-home" className="max-w-4xl mx-auto px-6 py-16">
              <div className="bg-[#090909] border border-white/5 p-8 sm:p-12 rounded relative overflow-hidden backdrop-blur-md text-center space-y-6">
                <div className="absolute -top-12 -right-12 w-32 h-32 bg-zinc-900/40 rounded-full blur-3xl pointer-events-none" />
                
                <span className="font-mono text-[9px] tracking-[0.3em] text-[#d6cbbc] uppercase">WAITLIST INITIAL SIGNAL</span>
                <h3 className="font-display font-light text-2xl uppercase tracking-wider text-white">JOIN STRATEGIC COVENANT</h3>
                <p className="font-mono text-[10px] text-white/40 max-w-md mx-auto leading-relaxed uppercase">
                  Transmit your email grid parameters below to receive zero-latency signals on subsequent drops, private password allocations, and limited archives access.
                </p>

                <div className="max-w-md mx-auto flex flex-col sm:flex-row gap-3 pt-2">
                  <input
                    type="email"
                    placeholder="shopper@domain.com"
                    className="flex-1 bg-black/60 border border-white/10 rounded px-4 py-3.5 font-mono text-[10px] tracking-widest uppercase focus:outline-none focus:border-white/30 text-white text-center sm:text-left"
                  />
                  <button
                    onClick={() => alert("Subscription Signal Synchronized.")}
                    className="bg-white hover:bg-neutral-200 text-black px-6 py-3.5 rounded font-mono text-[10px] uppercase tracking-[0.2em] font-bold duration-300 cursor-pointer text-center"
                  >
                    TRANSMIT EMAIL
                  </button>
                </div>
                <span className="block text-[8px] text-white/20 uppercase tracking-widest leading-none mt-2">WE DISPATCH ZERO TELEMETRY BLUNDER OR COMMERCIAL STATIC.</span>
              </div>
            </section>

          </div>
        ) : currentView === 'collections' ? (
          /* ALL COLLECTIONS OVERVIEW PAGE */
          <div className="max-w-7xl mx-auto px-6 sm:px-12 py-12 space-y-12">
            <div className="border-b border-white/5 pb-4 text-left">
              <span className="font-mono text-[9px] tracking-[0.25em] text-white/30 uppercase block">SERIATION INDEX</span>
              <h2 className="font-display font-light text-2xl uppercase tracking-widest text-white/95 mt-1">NOX DESIGNS FILINGS</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-left">
              {collections.map((drop) => {
                const dropProds = products.filter(p => p.dropId === drop.id && p.status === 'active');
                return (
                  <div
                    key={drop.id}
                    onClick={() => setView(`drop-${drop.slug}`)}
                    className="bg-zinc-950/20 hover:bg-zinc-950/40 border border-white/5 hover:border-white/15 p-8 rounded transition cursor-pointer flex flex-col justify-between min-h-[250px] relative overflow-hidden group"
                  >
                    <div className="space-y-3">
                      <span className="font-mono text-[8px] uppercase tracking-[0.2em] text-[#d6cbbc] px-2.5 py-1 bg-white/5 rounded border border-white/5 w-fit block">
                        DROP APPARATUS
                      </span>
                      <h3 className="font-display font-light text-2xl tracking-normal text-white uppercase group-hover:underline decoration-white/30">{drop.name}</h3>
                      <p className="font-mono text-[10.5px] text-white/45 leading-relaxed tracking-wider uppercase">{drop.description}</p>
                    </div>

                    <div className="flex justify-between items-center pt-6 border-t border-white/5 font-mono text-xs text-white/30">
                      <span>{dropProds.length} DISTINCT APPARELS</span>
                      <span className="text-white flex items-center gap-1.5 hover:text-white/80 transition uppercase text-[10px] tracking-widest font-bold">
                        EXPLORE LINEUP
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : currentView === 'about' ? (
          /* ABOUT PAGE */
          <div className="max-w-4xl mx-auto px-6 py-16 space-y-12 text-left font-mono">
            <div className="border-b border-white/5 pb-4">
              <span className="text-[9px] tracking-[0.3em] text-white/30 uppercase block">CHRONICLES ARCHIVE</span>
              <h2 className="font-display font-light text-2xl uppercase tracking-widest text-white/95 mt-1">THE NOX MANIFESTO</h2>
            </div>

            <div className="space-y-6 text-[10.5px] leading-relaxed uppercase tracking-wider text-white/50">
              <p className="text-white font-semibold">1. MOTIVATION BOUNDARIES</p>
              <p>
                Established in Calgary, Alberta, NOX Afterhours was born to design premium architectural streetwear for developers, creators, and night-shift kinetic scholars. We believe that garments are functional shielding, meant to withstand cold temperatures while maintaining deep posture confidence.
              </p>
              <p className="text-white font-semibold">2. CALGARY TEXTILE MILLS</p>
              <p>
                Contrary to cheap synthetic fast-fashion imports, we partner directly with custom Canadian loopback cotton knit mills. We source certified organic heavy yarn weights ranging from 300 to 550 GSM, resulting in boxy heavy fabrics with permanent structural recovery.
              </p>
              <p className="text-white font-semibold">3. FINITE RUNS FOREVER</p>
              <p>
                To offset high production footprints, we work strictly in micro batch drops. We prioritize absolute detail quality over shipping volume.
              </p>
            </div>
          </div>
        ) : currentView === 'contact' ? (
          /* CONTACT PAGE */
          <div className="max-w-2xl mx-auto px-6 py-16 space-y-8 text-left font-mono">
            <div className="border-b border-white/5 pb-4">
              <span className="text-[9px] tracking-[0.3em] text-white/30 uppercase block">SIGNAL CHANNELS</span>
              <h2 className="font-display font-light text-2xl uppercase tracking-widest text-white/95 mt-1">CONTACT SUPPORT</h2>
            </div>

            <div className="bg-[#090909] border border-white/5 p-6 rounded space-y-4 text-[10.5px] uppercase tracking-wider text-white/50">
              <p className="text-white font-bold">REACH OUR CREATIVE HUB DIRECTLY:</p>
              <div className="space-y-2 border-t border-white/5 pt-3">
                <p className="flex items-center gap-2 text-white/90">
                  <Mail className="h-4 w-4 text-white/40" />
                  <span>SUPPORT EMAIL: support@noxafterhours.com</span>
                </p>
                <p className="flex items-center gap-2 text-white/90">
                  <Instagram className="h-4 w-4 text-white/40" />
                  <span>INSTAGRAM FEED: @noxafterhours</span>
                </p>
                <p className="flex items-center gap-2 text-white/90">
                  <ShieldCheck className="h-4 w-4 text-white/40" />
                  <span>TRANSMITTED LATENCY: 12-24 HOURS RESPONSE TIME</span>
                </p>
              </div>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); alert("Contact memo transmitted."); }} className="space-y-4">
              <div>
                <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1">Subject Matter</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. ORDER STATUS DISCREPANCY"
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[10px] uppercase tracking-widest focus:outline-none focus:border-white/30"
                />
              </div>
              <div>
                <label className="block text-[8.5px] uppercase tracking-wider text-white/40 mb-1">Message Memo</label>
                <textarea
                  required
                  rows={4}
                  placeholder="State your guidelines message here..."
                  className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-[10px] uppercase tracking-wider focus:outline-none focus:border-white/30"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-[9.5px] uppercase tracking-[0.2em] font-bold duration-150 cursor-pointer"
              >
                TRANSMIT SECURE MEMO
              </button>
            </form>
          </div>
        ) : (
          /* GENERAL SHOP VIEW FOR APPAREL CATALOGS */
          <div className="max-w-7xl mx-auto px-6 sm:px-12 py-10 font-mono">
            
            {/* Sector Title header */}
            <div className="flex flex-col gap-2 text-left mb-10 pb-4 border-b border-white/5">
              <span className="text-[9px] tracking-[0.2em] text-white/30 uppercase block">CORE APPAREL LISTINGS</span>
              <h2 className="font-display font-light text-2xl uppercase tracking-widest text-white/90">
                {currentView.startsWith('category-') 
                  ? `${categories.find(c => c.slug === currentView.replace('category-', ''))?.name || 'CATEGORY SECTOR'}`
                  : currentView.startsWith('drop-')
                  ? `${collections.find(d => d.slug === currentView.replace('drop-', ''))?.name || 'COLLECTION DROP'}`
                  : currentView === 'shop-sale'
                  ? 'EXCLUSIVE PROMOTIONS'
                  : 'ALL SYSTEMS ARCHIVE'}
              </h2>
              <p className="text-[10px] text-white/40 uppercase max-w-2xl leading-relaxed tracking-wider mt-1">
                {currentView.startsWith('category-')
                  ? categories.find(c => c.slug === currentView.replace('category-', ''))?.description
                  : currentView.startsWith('drop-')
                  ? collections.find(d => d.slug === currentView.replace('drop-', ''))?.description
                  : 'Raw cut edges, heavy GSM fleece formulations, tactical utility trousers, and accessories filtered dynamically.'}
              </p>
            </div>

            {/* FILTERS PANEL */}
            <section className="bg-[#080808] border border-white/5 rounded-lg p-6 mb-12 grid grid-cols-1 md:grid-cols-4 gap-6 text-left text-[10px]">
              
              {/* Category selector */}
              <div className="space-y-2">
                <span className="text-[8.5px] uppercase tracking-widest text-[#d6cbbc]/95 font-semibold block">CATEGORY FILTER</span>
                <select
                  value={filterCategory}
                  onChange={(e) => { setFilterCategory(e.target.value); setView('shop'); }}
                  className="w-full bg-black border border-white/10 rounded px-3 py-2.5 uppercase tracking-wider focus:outline-none focus:border-white/30 text-white cursor-pointer"
                >
                  <option value="all">ALL PIECES</option>
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* Collections drop selector */}
              <div className="space-y-2">
                <span className="text-[8.5px] uppercase tracking-widest text-[#d6cbbc]/95 font-semibold block">SERIES LAUNCH</span>
                <select
                  value={filterDrop}
                  onChange={(e) => { setFilterDrop(e.target.value); setView('shop'); }}
                  className="w-full bg-black border border-white/10 rounded px-3 py-2.5 uppercase tracking-wider focus:outline-none focus:border-white/30 text-white cursor-pointer"
                >
                  <option value="all">ALL LAUNCHES</option>
                  {collections.map(d => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>

              {/* Price filter range */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-[8.5px] uppercase tracking-widest text-[#d6cbbc]/95 font-semibold">
                  <span>MAX PRICE FRAME</span>
                  <span className="text-white font-bold">${filterPriceRange} CAD</span>
                </div>
                <input
                  type="range"
                  min="40"
                  max="300"
                  step="5"
                  value={filterPriceRange}
                  onChange={(e) => setFilterPriceRange(Number(e.target.value))}
                  className="w-full accent-white h-1.5 bg-white/10 rounded-lg cursor-pointer mt-3"
                />
              </div>

              {/* Sort selector dropdown */}
              <div className="space-y-2">
                <span className="text-[8.5px] uppercase tracking-widest text-[#d6cbbc]/95 font-semibold block">METRICS SEQUENCE</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full bg-black border border-white/10 rounded px-3 py-2.5 uppercase tracking-wider focus:outline-none focus:border-white/30 text-white cursor-pointer"
                >
                  <option value="newest">NEWEST ARRIVALS</option>
                  <option value="price-low">PRICE: MIN TO MAX</option>
                  <option value="price-high">PRICE: MAX TO MIN</option>
                  <option value="best-seller">BEST SELLING PIECES</option>
                </select>
              </div>

            </section>

            {/* Filter tags summary */}
            {(filterCategory !== 'all' || filterDrop !== 'all' || filterStatus !== 'all') && (
              <div className="flex flex-wrap items-center gap-2 mb-8">
                <span className="text-[8px] uppercase tracking-widest text-white/30 font-bold">FILTERS ENGAGED:</span>
                
                {filterCategory !== 'all' && (
                  <button
                    onClick={() => setFilterCategory('all')}
                    className="bg-white/5 border border-white/10 rounded-full px-3 py-1 flex items-center gap-1.5 text-[8.5px] uppercase hover:bg-white/10 transition"
                  >
                    Category: {categories.find(c => c.id === filterCategory)?.name} <X className="h-2.5 w-2.5 text-white/40" />
                  </button>
                )}
                {filterDrop !== 'all' && (
                  <button
                    onClick={() => setFilterDrop('all')}
                    className="bg-white/5 border border-white/10 rounded-full px-3 py-1 flex items-center gap-1.5 text-[8.5px] uppercase hover:bg-white/10 transition"
                  >
                    Drop: {collections.find(d => d.id === filterDrop)?.name} <X className="h-2.5 w-2.5 text-white/40" />
                  </button>
                )}
                
                <button
                  onClick={() => { setFilterCategory('all'); setFilterDrop('all'); setFilterStatus('all'); setView('shop'); }}
                  className="text-[8.5px] hover:text-white uppercase transition text-white/40 underline ml-2 cursor-pointer"
                >
                  CLEAR FILTERS
                </button>
              </div>
            )}

            {/* Empty grid state */}
            {finalDisplayCatalog.length === 0 ? (
              <div className="min-h-[250px] border border-dashed border-white/10 rounded-lg flex flex-col items-center justify-center text-center gap-3">
                <ShoppingBag className="h-8 w-8 text-white/20 stroke-[1]" />
                <p className="text-[10px] uppercase text-white/30 tracking-widest">No matching apparel filings found within this criteria frame.</p>
              </div>
            ) : (
              /* PRODUCTS MAIN GRID SYSTEM */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
                {finalDisplayCatalog.map(product => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onClick={() => {
                      setSelectedProduct(product);
                      setChosenSize(product.sizes[0] || 'S');
                      setChosenColor(product.colors[0] || 'Core Onyx');
                    }}
                  />
                ))}
              </div>
            )}

          </div>
        )}
      </main>

      {/* FOOTER COVENANT */}
      <footer id="brand-core-footer" className="border-t border-white/5 bg-[#050505] py-16 px-6 sm:px-12 relative z-20">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-10 font-mono text-left">
          
          <div className="space-y-4">
            <img src="/nox-logo.png" alt="NOX" className="h-6 w-auto invert brightness-200" />
            <p className="text-[9px] uppercase tracking-wider text-white/30 leading-relaxed">
              Nocturnal streetwear synthesis milled in high organic weights under strict Canadian ecological directives.
            </p>
            <p className="text-[8.5px] uppercase tracking-widest text-[#d6cbbc]">© 2026 NOX PROJECTS INC. CALGARY, AB.</p>
          </div>

          {/* Core navigation */}
          <div className="space-y-3">
            <h4 className="text-[10.5px] uppercase tracking-widest font-semibold text-[#d6cbbc]/95">SITEMAP DIRECTIVES</h4>
            <div className="flex flex-col gap-2 text-[9px] uppercase tracking-wider text-white/40 font-medium">
              <button onClick={() => setView('home')} className="hover:text-white cursor-pointer text-left pl-0">Home</button>
              <button onClick={() => setView('shop')} className="hover:text-white cursor-pointer text-left pl-0">Shop Apparel</button>
              <button onClick={() => setView('collections')} className="hover:text-white cursor-pointer text-left pl-0">Drops Archives</button>
              <button onClick={() => setView('about')} className="hover:text-white cursor-pointer text-left pl-0">Manifesto Story</button>
            </div>
          </div>

          {/* Policy Links Dialog Triggers */}
          <div className="space-y-3">
            <h4 className="text-[10.5px] uppercase tracking-widest font-semibold text-[#d6cbbc]/95">LEGAL FILINGS</h4>
            <div className="flex flex-col gap-2 text-[9px] uppercase tracking-wider text-white/40 font-medium">
              <button onClick={() => handleOpenPolicy('shipping')} className="hover:text-white cursor-pointer text-left pl-0">Shipping Policy</button>
              <button onClick={() => handleOpenPolicy('return')} className="hover:text-white cursor-pointer text-left pl-0">Return Policy</button>
              <button onClick={() => handleOpenPolicy('refund')} className="hover:text-white cursor-pointer text-left pl-0">Refund Policy</button>
              <button onClick={() => handleOpenPolicy('privacy')} className="hover:text-white cursor-pointer text-left pl-0">Privacy Covenant</button>
              <button onClick={() => handleOpenPolicy('terms')} className="hover:text-white cursor-pointer text-left pl-0">Terms of Service</button>
            </div>
          </div>

          {/* Interactive Utility support links */}
          <div className="space-y-3">
            <h4 className="text-[10.5px] uppercase tracking-widest font-semibold text-[#d6cbbc]/95">UTILITY COMPASS</h4>
            <div className="flex flex-col gap-2 text-[9px] uppercase tracking-wider text-white/40 font-medium">
              <button onClick={() => handleOpenPolicy('faq')} className="hover:text-white cursor-pointer text-left pl-0">FAQ & Diagnostics</button>
              <button onClick={() => handleOpenPolicy('size-guide')} className="hover:text-white cursor-pointer text-left pl-0">Size Weight Matrix</button>
              <button onClick={() => setView('contact')} className="hover:text-white cursor-pointer text-left pl-0">Submit Help Request</button>
            </div>
          </div>

        </div>
      </footer>

      {/* SINGLE APPAREL SPECIFICATIONS DETAIL DIALOG */}
      <AnimatePresence>
        {selectedProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.85 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedProduct(null)}
              className="absolute inset-0 bg-black/95"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="w-full max-w-3xl bg-brand-gray/95 border border-white/10 backdrop-blur-xl rounded overflow-hidden shadow-2xl relative z-10 grid grid-cols-1 md:grid-cols-2 text-white"
            >
              {/* Close Button float */}
              <button
                onClick={() => setSelectedProduct(null)}
                className="absolute top-5 right-5 h-8 w-8 rounded-full bg-black/50 hover:bg-black/80 border border-white/10 flex items-center justify-center cursor-pointer text-white/70"
              >
                <X className="h-4 w-4" />
              </button>

              {/* Graphic aspect frame */}
              <div className="aspect-[3/4] md:aspect-auto w-full md:h-full bg-black">
                <img
                  src={selectedProduct.images?.[0] || 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600&auto=format&fit=crop&q=80'}
                  alt={selectedProduct.name}
                  className="h-full w-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>

              {/* Setup Controls description */}
              <div className="p-6 sm:p-8 flex flex-col justify-between max-h-[80svh] md:max-h-none overflow-y-auto font-mono text-left">
                <div className="space-y-6">
                  <div>
                    <span className="text-[8.5px] font-mono tracking-[0.2em] text-[#d6cbbc] uppercase">{selectedProduct.categoryName}</span>
                    <h2 className="font-display font-light text-xl tracking-normal uppercase text-white mt-1 leading-tight">{selectedProduct.name}</h2>
                    
                    {selectedProduct.dropName && (
                      <span className="inline-block mt-1 font-mono text-[8px] uppercase bg-white/5 border border-white/10 px-2 py-0.5 rounded text-white/50">
                        Drop Collection: {selectedProduct.dropName}
                      </span>
                    )}

                    <div className="font-mono text-xs text-white mt-3">
                      {selectedProduct.salePrice > 0 && selectedProduct.salePrice < selectedProduct.price ? (
                        <div className="flex gap-2.5 items-center">
                          <span className="text-red-400 font-bold text-sm">${selectedProduct.salePrice} CAD</span>
                          <span className="text-[10px] text-white/30 line-through">${selectedProduct.price}</span>
                        </div>
                      ) : (
                        <span className="font-bold text-sm">${selectedProduct.price} CAD</span>
                      )}
                    </div>
                  </div>

                  <p className="text-[10px] leading-relaxed tracking-wider text-white/45 border-t border-b border-white/5 py-4">
                    {selectedProduct.description}
                  </p>

                  {/* Size Weight selections */}
                  {selectedProduct.sizes?.length > 0 && selectedProduct.sizes[0] !== 'OS' && (
                    <div>
                      <span className="block text-[8px] uppercase tracking-widest text-white/40 mb-2 font-semibold">CHOOSE GEOMETRIC SIZE</span>
                      <div className="flex flex-wrap gap-2">
                        {selectedProduct.sizes.map(sz => (
                          <button
                            key={sz}
                            onClick={() => setChosenSize(sz)}
                            className={`px-3 py-1.5 rounded font-mono text-[9px] tracking-wider font-semibold transition cursor-pointer ${chosenSize === sz ? 'bg-white text-black' : 'bg-white/5 border border-white/10 hover:border-white/20 text-white/50'}`}
                          >
                            {sz}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Colors selectors */}
                  {selectedProduct.colors?.length > 0 && (
                    <div>
                      <span className="block text-[8px] uppercase tracking-widest text-white/40 mb-2 font-semibold">SELECT COLORWAY</span>
                      <div className="flex flex-wrap gap-2">
                        {selectedProduct.colors.map(col => (
                          <button
                            key={col}
                            onClick={() => setChosenColor(col)}
                            className={`px-3 py-1.5 rounded font-mono text-[9px] tracking-wider font-semibold transition cursor-pointer ${chosenColor === col ? 'bg-white text-black' : 'bg-white/5 border border-white/10 hover:border-white/20 text-white/50'}`}
                          >
                            {col}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Real Remaining Holdings Indicator */}
                  <div className="flex items-center gap-2 text-[9px] text-white/35">
                    <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
                    <span>SECURE LOGISTICS ACCORD: {(selectedProduct.isOutOfStock || selectedProduct.inventory <= 0) ? '0 PIECES REMAINING' : `${selectedProduct.inventory} UNITS RETAINED IN STOCK`}</span>
                  </div>
                </div>

                <div className="mt-8 pt-4 border-t border-white/5">
                  <button
                    disabled={selectedProduct.isOutOfStock || selectedProduct.inventory <= 0}
                    onClick={() => addToCart(selectedProduct, chosenSize || 'OS', chosenColor || 'Default')}
                    className="w-full bg-white hover:bg-neutral-200 disabled:bg-white/5 disabled:hover:bg-white/5 text-black disabled:text-white/20 font-mono text-[9.5px] uppercase tracking-[0.2em] py-4 rounded flex items-center justify-center gap-2 transition cursor-pointer font-bold disabled:cursor-not-allowed"
                  >
                    {(selectedProduct.isOutOfStock || selectedProduct.inventory <= 0) ? 'OUT OF STOCK' : 'ADD TO ACTIVE GEAR BAG'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SECURE CART SYSTEM SLIDEOUT DRAWER */}
      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        setCart={setCart}
        onCheckout={() => {
          setCartOpen(false);
          setView('checkout');
        }}
      />

      {/* POLICY TEXT VIEW LIGHTBOX */}
      <PolicyDialog
        isOpen={policyOpen}
        policyKey={activePolicyKey}
        onClose={() => setPolicyOpen(false)}
      />

      {/* STRIPE SECURE PAYMENT APPROVED OVERLAYS */}
      <AnimatePresence>
        {stripeSuccessOrderNum && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-brand-black/95">
            <div className="grain pointer-events-none" />
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9 }}
              className="text-center max-w-md bg-brand-gray/60 border border-white/10 backdrop-blur-md p-8 rounded shadow-2xl relative space-y-6"
            >
              <div className="h-16 w-16 bg-white text-black rounded-full flex items-center justify-center mx-auto border-4 border-black box-content">
                <Check className="h-7 w-7 stroke-[2.5]" />
              </div>

              <div className="space-y-2">
                <span className="font-mono text-[8.5px] uppercase tracking-[0.25em] text-green-400 block font-bold">TRANSACTION SIGNAL APPROVED</span>
                <h3 className="font-display font-light text-xl uppercase tracking-wider text-white">ORDER TRANSMISSION RECEIVED</h3>
                <p className="font-mono text-[10px] text-white/50 tracking-wider">SECURE DIGIT TOKEN: <span className="text-white font-bold">{stripeSuccessOrderNum}</span></p>
              </div>

              <p className="font-mono text-[9.5px] leading-relaxed tracking-wider text-white/40 max-w-xs mx-auto uppercase">
                Your payment was successfully approved and authorized on Stripe secure grids. Items reserved and shipped from Calgary facility. Sync administrative telemetry panel to view metrics.
              </p>

              <button
                onClick={() => setStripeSuccessOrderNum(null)}
                className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded.5 font-mono text-[9px] uppercase tracking-[0.2em] cursor-pointer transition font-bold"
              >
                RETURN TO STATIONS
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
