import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LayoutDashboard, ToggleLeft, Shirt, FolderOpen, Tag, 
  ShoppingBag, BarChart3, Users, Settings2, LogOut, 
  Plus, Search, Edit2, Trash2, CheckCircle, AlertCircle, 
  User, Mail, Phone, Calendar, ArrowUpRight, DollarSign,
  Briefcase, Star, Eye, Truck, Check, RefreshCw, X
} from 'lucide-react';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { 
  collection, doc, getDoc, getDocs, setDoc, 
  addDoc, deleteDoc, updateDoc, serverTimestamp, 
  onSnapshot, query, orderBy, limit 
} from 'firebase/firestore';
import { 
  BarChart, Bar, XAxis, YAxis, Tooltip, 
  ResponsiveContainer, LineChart, Line, AreaChart, Area 
} from 'recharts';
import { 
  Product, Category, Discount, Order, 
  Customer, SiteSettings, AdminUser, Collection, FAQ 
} from '../types';

interface AdminPanelProps {
  adminEmail: string;
}

export default function AdminPanel({ adminEmail }: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'modes' | 'products' | 'categories' | 'drops' | 'faq' | 'discounts' | 'orders' | 'revenue' | 'customers' | 'settings'>('dashboard');
  
  // Real time & CRUD states
  const [siteSettings, setSiteSettings] = useState<SiteSettings>({
    waitlistMode: true,
    restockingMode: false,
    ecommerceMode: false,
    updatedAt: null,
    updatedBy: ''
  });
  
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [faqs, setFaqs] = useState<FAQ[]>([]);
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [admins, setAdmins] = useState<any[]>([]);

  // Search/Filters states
  const [prodSearch, setProdSearch] = useState('');
  const [prodCatFilter, setProdCatFilter] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [custSearch, setCustSearch] = useState('');

  // Drop creation helper states
  const [showQuickAddDrop, setShowQuickAddDrop] = useState(false);
  const [quickDropName, setQuickDropName] = useState('');
  const [quickDropDesc, setQuickDropDesc] = useState('');

  // Drop main management form states
  const [dropFormOpen, setDropFormOpen] = useState(false);
  const [editingDrop, setEditingDrop] = useState<Collection | null>(null);

  // FAQ management form states
  const [faqFormOpen, setFaqFormOpen] = useState(false);
  const [editingFaq, setEditingFaq] = useState<FAQ | null>(null);

  // Modals & form submissions
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  const [discountFormOpen, setDiscountFormOpen] = useState(false);
  const [editingDiscount, setEditingDiscount] = useState<Discount | null>(null);

  const [viewingOrder, setViewingOrder] = useState<Order | null>(null);
  const [trackingNumberForm, setTrackingNumberForm] = useState({ number: '', carrier: '' });

  // Notifications
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const triggerToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ message: msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Confirmation Modal state
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    actionLabel?: string;
    onConfirm: () => void | Promise<void>;
  } | null>(null);

  const showConfirm = (
    title: string,
    message: string,
    onConfirm: () => void | Promise<void>,
    actionLabel = 'Confirm'
  ) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      actionLabel,
      onConfirm
    });
  };

  // Listeners Setup (Real-time synced databases)
  useEffect(() => {
    // 1. Site modes Settings listener
    const settingsPath = 'siteSettings/main';
    const unsubSettings = onSnapshot(doc(db, 'siteSettings', 'main'), (dSnap) => {
      if (dSnap.exists()) {
        setSiteSettings(dSnap.data() as SiteSettings);
      } else {
        // Initial setup default
        try {
          setDoc(doc(db, 'siteSettings', 'main'), {
            waitlistMode: true,
            restockingMode: false,
            ecommerceMode: false,
            updatedAt: serverTimestamp(),
            updatedBy: adminEmail
          });
        } catch (e) {
          console.error("Auto initialized site settings writing fail:", e);
        }
      }
    }, (err) => handleFirestoreError(err, OperationType.GET, settingsPath));

    // 2. Products listener
    const pPath = 'products';
    const unsubProducts = onSnapshot(query(collection(db, pPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: Product[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Product));
      setProducts(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, pPath));

    // 3. Categories listener
    const cPath = 'categories';
    const unsubCats = onSnapshot(query(collection(db, cPath), orderBy('sortOrder', 'asc')), (snap) => {
      const items: Category[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Category));
      setCategories(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, cPath));

    // 4. Discounts listener
    const dPath = 'discounts';
    const unsubDiscounts = onSnapshot(query(collection(db, dPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: Discount[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Discount));
      setDiscounts(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, dPath));

    // 5. Orders listener
    const oPath = 'orders';
    const unsubOrders = onSnapshot(query(collection(db, oPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: Order[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Order));
      setOrders(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, oPath));

    // 6. Customers list listener
    const cuPath = 'customers';
    const unsubCustomers = onSnapshot(query(collection(db, cuPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: Customer[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Customer));
      setCustomers(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, cuPath));

    // 7. Admin users listener
    const adPath = 'adminUsers';
    const unsubAdmins = onSnapshot(query(collection(db, adPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: any[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() }));
      setAdmins(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, adPath));

    // 8. Collections / Drops listener
    const colPath = 'collections';
    const unsubColls = onSnapshot(query(collection(db, colPath), orderBy('createdAt', 'desc')), (snap) => {
      const items: Collection[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as Collection));
      setCollections(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, colPath));

    // 9. FAQs listener
    const faqPath = 'faqs';
    const unsubFaqs = onSnapshot(query(collection(db, faqPath), orderBy('sortOrder', 'asc')), (snap) => {
      const items: FAQ[] = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() } as FAQ));
      setFaqs(items);
    }, (err) => handleFirestoreError(err, OperationType.LIST, faqPath));

    return () => {
      unsubSettings();
      unsubProducts();
      unsubCats();
      unsubDiscounts();
      unsubOrders();
      unsubCustomers();
      unsubAdmins();
      unsubColls();
      unsubFaqs();
    };
  }, [adminEmail]);

  // TOGGLING MODES EXCLUSIVELY
  const updateSiteMode = async (mode: 'waitlist' | 'restocking' | 'ecommerce') => {
    const nextSettings = {
      waitlistMode: mode === 'waitlist',
      restockingMode: mode === 'restocking',
      ecommerceMode: mode === 'ecommerce',
      updatedAt: serverTimestamp(),
      updatedBy: adminEmail
    };

    const path = 'siteSettings/main';
    try {
      await setDoc(doc(db, 'siteSettings', 'main'), nextSettings);
      triggerToast(`Exclusive site mode changed layout to: ${mode.toUpperCase()} MODE`);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, path);
    }
  };

  // PRODUCTS CRUD
  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const formValues = new FormData(f);

    const imagesInput = formValues.get('images') as string;
    const imagesArray = imagesInput ? imagesInput.split(',').map(u => u.trim()) : [];
    
    const sizesInput = formValues.get('sizes') as string;
    const sizesArray = sizesInput ? sizesInput.split(',').map(s => s.trim()) : ['S', 'M', 'L', 'XL'];

    const colorsInput = formValues.get('colors') as string;
    const colorsArray = colorsInput ? colorsInput.split(',').map(c => c.trim()) : ['Default'];

    const dropId = formValues.get('dropId') as string || '';
    const selectedDrop = collections.find(d => d.id === dropId);

    const priceNum = parseFloat(formValues.get('price') as string);
    const salePriceNum = parseFloat(formValues.get('salePrice') as string) || 0;
    const inventoryNum = parseInt(formValues.get('inventory') as string) || 0;
    const isFeaturedVal = formValues.get('featured') === 'true';

    const pData: Partial<Product> = {
      name: formValues.get('name') as string,
      slug: (formValues.get('slug') as string).toLowerCase().replace(/[^a-z0-9-_]/g, ''),
      description: formValues.get('description') as string,
      shortDescription: formValues.get('shortDescription') as string,
      price: priceNum,
      salePrice: salePriceNum,
      categoryId: formValues.get('categoryId') as string,
      categoryName: categories.find(c => c.id === formValues.get('categoryId'))?.name || 'STREETWEAR',
      images: imagesArray.length ? imagesArray : ['https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600&auto=format&fit=crop&q=80'],
      sizes: sizesArray,
      colors: colorsArray,
      inventory: inventoryNum,
      sku: formValues.get('sku') as string,
      status: formValues.get('status') as 'active' | 'inactive',
      featured: isFeaturedVal,
      isFeatured: isFeaturedVal,
      isSale: salePriceNum > 0 && salePriceNum < priceNum,
      isFinalSale: salePriceNum > 0 && salePriceNum < priceNum,
      isOutOfStock: inventoryNum <= 0,
      isNewArrival: true,
      dropId: dropId,
      dropName: selectedDrop ? selectedDrop.name : '',
      dropSlug: selectedDrop ? selectedDrop.slug : '',
      updatedAt: serverTimestamp()
    };

    try {
      if (editingProduct?.id) {
        await updateDoc(doc(db, 'products', editingProduct.id), pData);
        triggerToast('Product details refreshed successfully.');
      } else {
        pData.createdAt = serverTimestamp();
        await addDoc(collection(db, 'products'), pData);
        triggerToast('Premium product registered.');
      }
      setProductFormOpen(false);
      setEditingProduct(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
  };

  const handleQuickAddDrop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickDropName.trim()) {
      triggerToast('Drop name is required', 'error');
      return;
    }
    const slug = quickDropName.toLowerCase().replace(/[^a-z0-9-_]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    try {
      const dropData = {
        name: quickDropName,
        slug,
        description: quickDropDesc,
        image: 'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=600&auto=format&fit=crop&q=80',
        status: 'active' as const,
        featured: false,
        productIds: [],
        launchDate: new Date().toISOString().split('T')[0],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      await addDoc(collection(db, 'collections'), dropData);
      triggerToast(`Collection drop "${quickDropName}" registered successfully.`);
      setQuickDropName('');
      setQuickDropDesc('');
      setShowQuickAddDrop(false);
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, 'collections');
    }
  };

  const deleteProductDoc = (id: string) => {
    showConfirm(
      'Delete Product',
      'This product deletion is irreversible. Do you wish to proceed?',
      async () => {
        try {
          await deleteDoc(doc(db, 'products', id));
          triggerToast('Product deleted from inventory catalog.', 'success');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
        }
      },
      'Delete'
    );
  };

  // CATEGORIES CRUD
  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const formValues = new FormData(f);

    const cData = {
      name: formValues.get('name') as string,
      slug: (formValues.get('slug') as string).toLowerCase().replace(/[^a-z0-9-_]/g, ''),
      description: formValues.get('description') as string,
      image: formValues.get('image') as string || 'https://images.unsplash.com/photo-1551028719-00167b16eac5?w=600&auto=format&fit=crop&q=80',
      status: formValues.get('status') as 'active' | 'inactive',
      sortOrder: parseInt(formValues.get('sortOrder') as string) || 0,
      updatedAt: serverTimestamp()
    };

    try {
      if (editingCategory?.id) {
        await updateDoc(doc(db, 'categories', editingCategory.id), cData);
        triggerToast('Category details revised.');
      } else {
        const payload = { ...cData, createdAt: serverTimestamp() };
        await addDoc(collection(db, 'categories'), payload);
        triggerToast('E-commerce collection created successfully.');
      }
      setCategoryFormOpen(false);
      setEditingCategory(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'categories');
    }
  };

  const deleteCategoryDoc = (id: string) => {
    showConfirm(
      'Delete Category',
      'Warning: Deleting this category may orphan products. Continue?',
      async () => {
        try {
          await deleteDoc(doc(db, 'categories', id));
          triggerToast('Category destroyed.', 'success');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `categories/${id}`);
        }
      },
      'Delete'
    );
  };

  // DROPS/COLLECTIONS CRUD
  const saveDrop = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const formValues = new FormData(f);

    const dData = {
      name: formValues.get('name') as string,
      slug: (formValues.get('slug') as string).toLowerCase().replace(/[^a-z0-9-_]/g, ''),
      description: formValues.get('description') as string,
      image: formValues.get('image') as string || 'https://images.unsplash.com/photo-1549298916-b41d501d3772?w=600&auto=format&fit=crop&q=80',
      status: formValues.get('status') as 'active' | 'inactive',
      featured: formValues.get('featured') === 'true',
      productIds: editingDrop ? editingDrop.productIds : [],
      launchDate: formValues.get('launchDate') as string || new Date().toISOString().split('T')[0],
      updatedAt: serverTimestamp()
    };

    try {
      if (editingDrop?.id) {
        await updateDoc(doc(db, 'collections', editingDrop.id), dData);
        triggerToast('Drop collection details updated successfully.');
      } else {
        const payload = { ...dData, createdAt: serverTimestamp() };
        await addDoc(collection(db, 'collections'), payload);
        triggerToast('Premium product collection drop launched successfully.');
      }
      setDropFormOpen(false);
      setEditingDrop(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'collections');
    }
  };

  const deleteDropDoc = (id: string) => {
    showConfirm(
      'Delete Drop Collection',
      'This will delete the selected Drop/Collection list forever. Do you wish to proceed?',
      async () => {
        try {
          await deleteDoc(doc(db, 'collections', id));
          triggerToast('Drop collection destroyed successfully.', 'success');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `collections/${id}`);
        }
      },
      'Delete'
    );
  };

  // FAQS CRUD
  const saveFAQ = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const formValues = new FormData(f);

    const faqData = {
      question: formValues.get('question') as string,
      answer: formValues.get('answer') as string,
      sortOrder: parseInt(formValues.get('sortOrder') as string) || 0,
      updatedAt: serverTimestamp()
    };

    try {
      if (editingFaq?.id) {
        await updateDoc(doc(db, 'faqs', editingFaq.id), faqData);
        triggerToast('FAQ entry updated.');
      } else {
        const payload = { ...faqData, createdAt: serverTimestamp() };
        await addDoc(collection(db, 'faqs'), payload);
        triggerToast('Interactive FAQ entry added successfully.');
      }
      setFaqFormOpen(false);
      setEditingFaq(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'faqs');
    }
  };

  const deleteFAQDoc = (id: string) => {
    showConfirm(
      'Delete FAQ Entry',
      'Are you sure you want to delete this FAQ question and answer?',
      async () => {
        try {
          await deleteDoc(doc(db, 'faqs', id));
          triggerToast('FAQ entry removed successfully.', 'success');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `faqs/${id}`);
        }
      },
      'Delete'
    );
  };

  // DISCOUNTS CRUD
  const saveDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const formValues = new FormData(f);

    const dData = {
      code: (formValues.get('code') as string).toUpperCase().replace(/[^A-Z0-9]/g, ''),
      type: formValues.get('type') as 'percentage' | 'fixed',
      value: parseFloat(formValues.get('value') as string),
      active: formValues.get('active') === 'true',
      expiresAt: formValues.get('expiresAt') as string || null,
      usageLimit: parseInt(formValues.get('usageLimit') as string) || 9999,
      usageCount: editingDiscount ? editingDiscount.usageCount : 0,
      updatedAt: serverTimestamp()
    };

    try {
      if (editingDiscount?.id) {
        await updateDoc(doc(db, 'discounts', editingDiscount.id), dData);
        triggerToast('Coupon modified on checkout gates.');
      } else {
        const payload = { ...dData, createdAt: serverTimestamp() };
        await addDoc(collection(db, 'discounts'), payload);
        triggerToast('Active store discount code generated.');
      }
      setDiscountFormOpen(false);
      setEditingDiscount(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'discounts');
    }
  };

  const deleteDiscountDoc = (id: string) => {
    showConfirm(
      'Delete Coupon',
      'Permadelete this discount coupon?',
      async () => {
        try {
          await deleteDoc(doc(db, 'discounts', id));
          triggerToast('Coupon deleted.', 'success');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `discounts/${id}`);
        }
      },
      'Delete'
    );
  };

  // ORDERS MANAGEMENT
  const updateOrderStatus = async (orderId: string, fStatus: any, pStatus: any) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        fulfillmentStatus: fStatus,
        paymentStatus: pStatus,
        updatedAt: serverTimestamp()
      });
      triggerToast('Fulfillment & payment status synchronized.');
      if (viewingOrder && viewingOrder.id === orderId) {
        setViewingOrder(prev => prev ? { ...prev, fulfillmentStatus: fStatus, paymentStatus: pStatus } : null);
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const saveTrackingInfo = async (e: React.FormEvent, orderId: string) => {
    e.preventDefault();
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        trackingNumber: trackingNumberForm.number,
        carrier: trackingNumberForm.carrier,
        fulfillmentStatus: 'shipped',
        updatedAt: serverTimestamp()
      });
      triggerToast('Tracking credentials filed. Transit status changed to SHIPPED.');
      setTrackingNumberForm({ number: '', carrier: '' });
      if (viewingOrder && viewingOrder.id === orderId) {
        setViewingOrder(prev => prev ? { ...prev, trackingNumber: trackingNumberForm.number, carrier: trackingNumberForm.carrier, fulfillmentStatus: 'shipped' } : null);
      }
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const addManualAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = e.currentTarget as HTMLFormElement;
    const emailInput = new FormData(f).get('adminEmail') as string;
    if (!emailInput) return;

    try {
      // Build dummy UID mapping based on string hash for placeholder config mapping
      const cleanEmail = emailInput.toLowerCase().trim();
      const mockUid = `admin_gen_${Math.floor(1000 + Math.random() * 9000)}`;
      await setDoc(doc(db, 'adminUsers', mockUid), {
        email: cleanEmail,
        role: 'admin',
        createdAt: serverTimestamp()
      });
      triggerToast(`Authorized admin registered: ${cleanEmail}`);
      f.reset();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'adminUsers');
    }
  };

  const removeAdmin = (uid: string, email: string) => {
    if (email === 'thenoxprojects@gmail.com') {
      triggerToast('Root administrator cannot be disconnected.', 'error');
      return;
    }
    showConfirm(
      'Revoke clearance',
      `Revoke admin clearance for ${email}?`,
      async () => {
        try {
          await deleteDoc(doc(db, 'adminUsers', uid));
          triggerToast('Administrative clearance revoked.');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `adminUsers/${uid}`);
        }
      },
      'Revoke'
    );
  };

  const handleLogout = () => {
    showConfirm(
      'Disconnect Console',
      'Acknowledge administrative disconnect request?',
      async () => {
        await signOut(auth);
        window.location.reload();
      },
      'Disconnect'
    );
  };

  // --- ANALYTICS CALCULATIONS ---
  const getRevenueAnalytics = () => {
    const totalRev = orders.reduce((sum, o) => sum + (o.total || 0), 0);
    const totalOrdersCount = orders.length;
    const avgOrderVal = totalOrdersCount > 0 ? (totalRev / totalOrdersCount) : 0;
    
    // Revenue categories
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

    const oneMonthAgo = new Date();
    oneMonthAgo.setDate(oneMonthAgo.getDate() - 30);

    let revToday = 0;
    let revWeek = 0;
    let revMonth = 0;
    let ordersToday = 0;
    let ordersWeek = 0;
    let ordersMonth = 0;

    orders.forEach(o => {
      const oDate = o.createdAt?.seconds ? new Date(o.createdAt.seconds * 1000) : new Date(o.createdAt);
      if (isNaN(oDate.getTime())) return;

      if (oDate >= today) {
        revToday += o.total;
        ordersToday += 1;
      }
      if (oDate >= oneWeekAgo) {
        revWeek += o.total;
        ordersWeek += 1;
      }
      if (oDate >= oneMonthAgo) {
        revMonth += o.total;
        ordersMonth += 1;
      }
    });

    // Chart datasets aggregation (last 7 days split)
    const dailyMap: { [key: string]: { date: string; revenue: number; orders: number } } = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      dailyMap[label] = { date: label, revenue: 0, orders: 0 };
    }

    orders.forEach(o => {
      const oDate = o.createdAt?.seconds ? new Date(o.createdAt.seconds * 1000) : new Date(o.createdAt);
      if (isNaN(oDate.getTime())) return;
      
      const label = oDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      if (dailyMap[label]) {
        dailyMap[label].revenue += o.total;
        dailyMap[label].orders += 1;
      }
    });

    const chartData = Object.values(dailyMap);

    // Bootstrapped chart data if database is empty so graphics render stunningly
    const fallbackChartData = [
      { date: 'May 13', revenue: 475, orders: 3 },
      { date: 'May 14', revenue: 850, orders: 5 },
      { date: 'May 15', revenue: 540, orders: 3 },
      { date: 'May 16', revenue: 1290, orders: 7 },
      { date: 'May 17', revenue: 350, orders: 2 },
      { date: 'May 18', revenue: 1650, orders: 10 },
      { date: 'May 19', revenue: 2150, orders: 12 },
    ];

    const chartToRender = totalOrdersCount > 0 ? chartData : fallbackChartData;

    // Hot Selling products
    const prodCounts: { [name: string]: { name: string; sold: number; revenue: number } } = {};
    orders.forEach(o => {
      o.items.forEach(it => {
        if (!prodCounts[it.name]) {
          prodCounts[it.name] = { name: it.name, sold: 0, revenue: 0 };
        }
        prodCounts[it.name].sold += it.quantity;
        prodCounts[it.name].revenue += (it.price * it.quantity);
      });
    });

    const topSelling = Object.values(prodCounts).sort((a, b) => b.sold - a.sold).slice(0, 5);

    return {
      totalRev,
      avgOrderVal,
      revToday,
      revWeek,
      revMonth,
      ordersToday,
      ordersWeek,
      ordersMonth,
      chartToRender,
      topSelling
    };
  };

  const analytics = getRevenueAnalytics();

  return (
    <div id="admin-dashboard-layout" className="min-h-screen bg-brand-black text-white flex flex-col md:flex-row relative font-sans">
      <div className="grain pointer-events-none" />

      {/* TOAST NOTIFIER */}
      <AnimatePresence>
        {toast && (
          <motion.div
            id="admin-notification-toast"
            initial={{ opacity: 0, y: -40, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`fixed top-6 right-6 z-50 flex items-center gap-3 px-5 py-4 border rounded-md shadow-2xl backdrop-blur-md max-w-sm ${toast.type === 'success' ? 'bg-zinc-950/90 border-zinc-500/20 text-white' : 'bg-red-950/95 border-red-500/30 text-red-200'}`}
          >
            {toast.type === 'success' ? (
              <CheckCircle className="h-5 w-5 text-white animate-pulse" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-400" />
            )}
            <span className="font-mono text-xs uppercase tracking-wider leading-relaxed">{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SIDEBAR NAVIGATION */}
      <aside className="w-full md:w-64 bg-brand-gray border-b md:border-b-0 md:border-r border-white/5 flex flex-col justify-between shrink-0 relative z-20">
        <div>
          {/* Logo Identity */}
          <div className="px-6 py-8 border-b border-white/5 flex flex-col gap-1.5">
            <img src="/nox-logo.png" alt="NOX." className="h-6 w-auto invert brightness-200 object-contain self-start" />
            <span className="font-mono text-[8px] uppercase tracking-[0.3em] text-white/30 block mt-2">PROJECTS CONTROL v1.2</span>
          </div>

          {/* Links list */}
          <nav className="p-4 space-y-1">
            {[
              { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
              { id: 'modes', label: 'Site Modes', Icon: ToggleLeft },
              { id: 'products', label: 'Products', Icon: Shirt },
              { id: 'categories', label: 'Categories', Icon: FolderOpen },
              { id: 'drops', label: 'Drops (Collections)', Icon: Calendar },
              { id: 'faq', label: 'FAQ Panel', Icon: Star },
              { id: 'discounts', label: 'Discounts', Icon: Tag },
              { id: 'orders', label: 'Orders', Icon: ShoppingBag },
              { id: 'revenue', label: 'Revenue', Icon: BarChart3 },
              { id: 'customers', label: 'Customers', Icon: Users },
              { id: 'settings', label: 'Settings', Icon: Settings2 }
            ].map(nav => {
              const ActiveIcon = nav.Icon;
              return (
                <button
                  id={`nav-tab-${nav.id}`}
                  key={nav.id}
                  onClick={() => setActiveTab(nav.id as any)}
                  className={`w-full flex items-center gap-3.5 px-4 py-3 rounded text-xs font-mono uppercase tracking-widest transition cursor-pointer ${activeTab === nav.id ? 'bg-white text-black font-semibold' : 'text-white/40 hover:text-white/80 hover:bg-white/5'}`}
                >
                  <ActiveIcon className="h-4 w-4" />
                  {nav.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* User Badge / Logout */}
        <div className="p-4 border-t border-white/5 space-y-3">
          <div className="flex items-center gap-3 px-2">
            <div className="h-8 w-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
              <User className="h-4 w-4 text-white/60" />
            </div>
            <div className="overflow-hidden">
              <span className="font-mono text-[9px] uppercase tracking-wider text-white/40 block">Authenticated</span>
              <span className="font-mono text-[10px] text-white/80 truncate block">{adminEmail}</span>
            </div>
          </div>

          <button
            id="admin-logout-btn"
            onClick={handleLogout}
            className="w-full bg-brand-black hover:bg-neutral-900 border border-white/10 hover:border-white/30 text-white/50 hover:text-white py-2.5 rounded text-[10px] font-mono uppercase tracking-[0.15em] flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            DISCONNECT CONSOLE
          </button>
        </div>
      </aside>

      {/* PRIMARY VIEWS CONTAINER */}
      <main className="flex-1 p-6 sm:p-10 overflow-y-auto max-h-screen">
        <div className="max-w-7xl mx-auto space-y-10">
          
          {/* HEADER BAR */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/5 pb-6">
            <div>
              <h1 className="font-display font-light text-2xl uppercase tracking-[0.15em] text-white">
                {activeTab.toUpperCase()}
              </h1>
              <p className="font-mono text-[9.5px] uppercase tracking-widest text-white/30 mt-1">
                Real-time admin control interface / {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>

            {/* QUICK INDICATOR OF ACTIVE MODE */}
            <div className="bg-brand-gray border border-white/5 py-2.5 px-4 rounded flex items-center gap-3 font-mono text-[10px] tracking-widest uppercase">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
              </span>
              <span className="text-white/40">Active Layout:</span>
              <span className="text-white font-semibold">
                {siteSettings.waitlistMode && 'WAITLIST'}
                {siteSettings.restockingMode && 'RESTOCKING'}
                {siteSettings.ecommerceMode && 'ECOMMERCE SHOP'}
              </span>
            </div>
          </div>

          {/* TAB 1: DASHBOARD OVERVIEW */}
          {activeTab === 'dashboard' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
              {/* Core stat cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                
                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">Total Revenue</span>
                    <DollarSign className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">${analytics.totalRev.toLocaleString()}</p>
                  <span className="font-mono text-[9px] uppercase tracking-widest text-white/20 block mt-2">Active Shopify-level sync</span>
                </div>

                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">Orders Received</span>
                    <ShoppingBag className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">{orders.length}</p>
                  <span className="font-mono text-[9px] uppercase tracking-widest text-white/20 block mt-2">Total fulfillment cycles</span>
                </div>

                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">Total Customers</span>
                    <Users className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">{customers.length}</p>
                  <span className="font-mono text-[9px] uppercase tracking-widest text-white/20 block mt-2">Unique shoppers mapped</span>
                </div>

                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">Active Products</span>
                    <Shirt className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">{products.length}</p>
                  <span className="font-mono text-[9px] uppercase tracking-widest text-white/20 block mt-2">{categories.length} core collections</span>
                </div>

              </div>

              {/* QUICK INSTANT LAYOUT TOGGLES */}
              <div className="bg-brand-gray/40 border border-white/5 rounded p-6 space-y-4">
                <h3 className="font-mono text-[11px] uppercase tracking-widest text-white/70">Exclusive Layout Deployment Switch</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  
                  <button
                    onClick={() => updateSiteMode('waitlist')}
                    className={`p-4 rounded border text-left flex flex-col justify-between h-28 cursor-pointer transition ${siteSettings.waitlistMode ? 'bg-white text-black border-white' : 'bg-[#0b0b0b] border-white/5 text-white/50 hover:bg-[#111]'}`}
                  >
                    <span className="font-mono text-[9px] uppercase tracking-widest font-semibold">Option A</span>
                    <div>
                      <h4 className="font-display uppercase tracking-widest text-sm font-semibold">Waitlist Page</h4>
                      <p className="font-mono text-[8px] uppercase tracking-wider opacity-60 mt-1">Shows beautiful newsletter form + target timer</p>
                    </div>
                  </button>

                  <button
                    onClick={() => updateSiteMode('restocking')}
                    className={`p-4 rounded border text-left flex flex-col justify-between h-28 cursor-pointer transition ${siteSettings.restockingMode ? 'bg-white text-black border-white' : 'bg-[#0b0b0b] border-white/5 text-white/50 hover:bg-[#111]'}`}
                  >
                    <span className="font-mono text-[9px] uppercase tracking-widest font-semibold">Option B</span>
                    <div>
                      <h4 className="font-display uppercase tracking-widest text-sm font-semibold">Restocking Page</h4>
                      <p className="font-mono text-[8px] uppercase tracking-wider opacity-60 mt-1">Notifies users archive is locked / empty</p>
                    </div>
                  </button>

                  <button
                    onClick={() => updateSiteMode('ecommerce')}
                    className={`p-4 rounded border text-left flex flex-col justify-between h-28 cursor-pointer transition ${siteSettings.ecommerceMode ? 'bg-white text-black border-white' : 'bg-[#0b0b0b] border-white/5 text-white/50 hover:bg-[#111]'}`}
                  >
                    <span className="font-mono text-[9px] uppercase tracking-widest font-semibold">Option C</span>
                    <div>
                      <h4 className="font-display uppercase tracking-widest text-sm font-semibold">E-Commerce Shop</h4>
                      <p className="font-mono text-[8px] uppercase tracking-wider opacity-60 mt-1">Launches the active collection catalog</p>
                    </div>
                  </button>

                </div>
              </div>

              {/* RECENT ORDERS CAROUSEL GRID */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                
                {/* Orders Log */}
                <div className="bg-brand-gray border border-white/5 rounded p-6 space-y-4">
                  <header className="flex justify-between items-center border-b border-white/5 pb-3">
                    <h3 className="font-mono text-[11px] uppercase tracking-widest text-white/80">RECENT ORDERS LOG</h3>
                    <button onClick={() => setActiveTab('orders')} className="text-white/40 hover:text-white uppercase font-mono text-[9px] tracking-wider transition">View All</button>
                  </header>
                  
                  {orders.length === 0 ? (
                    <p className="font-mono text-[10px] text-white/30 uppercase tracking-widest py-8 text-center">No orders filed.</p>
                  ) : (
                    <div className="space-y-3.5">
                      {orders.slice(0, 4).map(o => (
                        <div key={o.id} className="flex justify-between items-center p-3 rounded bg-black/40 border border-white/5 text-xs">
                          <div>
                            <span className="font-mono text-white/80 font-bold block">{o.orderNumber}</span>
                            <span className="font-mono text-[9px] text-white/40 block mt-0.5">{o.customerName} &bull; {o.items.length} items</span>
                          </div>
                          <div className="text-right">
                            <span className="font-mono font-medium block">${o.total}</span>
                            <span className={`text-[9px] uppercase tracking-[0.15em] font-mono font-medium ${o.fulfillmentStatus === 'delivered' ? 'text-green-400' : 'text-zinc-400'}`}>{o.fulfillmentStatus}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Hot Products log */}
                <div className="bg-brand-gray border border-white/5 rounded p-6 space-y-4">
                  <h3 className="font-mono text-[11px] uppercase tracking-widest text-white/80 border-b border-white/5 pb-3">TOP SELLING PRODUCTS</h3>
                  {orders.length === 0 ? (
                    <p className="font-mono text-[10px] text-white/30 uppercase tracking-widest py-8 text-center">Simulation waiting for Checkout actions.</p>
                  ) : (
                    <div className="space-y-3.5">
                      {analytics.topSelling.map((p, idx) => (
                        <div key={idx} className="flex justify-between items-center p-3 rounded bg-black/40 border border-white/5 text-xs">
                          <span className="font-display uppercase tracking-wider text-white/80 max-w-xs truncate">{p.name}</span>
                          <span className="font-mono text-[11px] text-white/40 font-medium">{p.sold} x sold &bull; <span className="text-white font-semibold">${p.revenue}</span></span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </div>
            </motion.div>
          )}

          {/* TAB 2: EXCLUSIVE MODE SWITCH CONTROLS */}
          {activeTab === 'modes' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8 max-w-xl">
              <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-6">
                <div>
                  <h2 className="font-mono text-xs uppercase tracking-widest text-white/60 mb-2">Configure Target Main Domain View</h2>
                  <p className="font-mono text-[10.5px] leading-relaxed text-white/30 tracking-wider">
                    Selecting any option immediately changes the layout configuration for www.noxafterhours.com. The security layout prevents confusing multi-state deployments. Saved in real time to Firebase database references.
                  </p>
                </div>

                <div className="space-y-4 pt-4 border-t border-white/5">
                  <div className="flex items-center justify-between p-4 bg-brand-black border border-white/10 rounded">
                    <div>
                      <span className="block font-display text-sm tracking-wider uppercase font-semibold">1. WAITLIST COMING SOON</span>
                      <span className="font-mono text-[8px] text-white/30 tracking-widest uppercase">Displays original count timer to September 30, 2026.</span>
                    </div>
                    <button
                      id="mode-set-waitlist-btn"
                      onClick={() => updateSiteMode('waitlist')}
                      className={`px-4 py-2 font-mono text-[9px] uppercase tracking-widest rounded transition ${siteSettings.waitlistMode ? 'bg-white text-black font-semibold' : 'bg-white/5 text-white hover:bg-white/10'}`}
                    >
                      {siteSettings.waitlistMode ? 'ACTIVE' : 'ACTIVATE'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-4 bg-brand-black border border-white/10 rounded">
                    <div>
                      <span className="block font-display text-sm tracking-wider uppercase font-semibold">2. ARCHIVE RESTOCKING</span>
                      <span className="font-mono text-[8px] text-white/30 tracking-widest uppercase">Displays locked stockpile message + priority sign-up form.</span>
                    </div>
                    <button
                      id="mode-set-restock-btn"
                      onClick={() => updateSiteMode('restocking')}
                      className={`px-4 py-2 font-mono text-[9px] uppercase tracking-widest rounded transition ${siteSettings.restockingMode ? 'bg-white text-black font-semibold' : 'bg-white/5 text-white hover:bg-white/10'}`}
                    >
                      {siteSettings.restockingMode ? 'ACTIVE' : 'ACTIVATE'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-4 bg-brand-black border border-white/10 rounded">
                    <div>
                      <span className="block font-display text-sm tracking-wider uppercase font-semibold">3. CAMPAIGN E-COMMERCE</span>
                      <span className="font-mono text-[8px] text-white/30 tracking-widest uppercase">Activates the full clothing catalog and checkout pipeline.</span>
                    </div>
                    <button
                      id="mode-set-ecommerce-btn"
                      onClick={() => updateSiteMode('ecommerce')}
                      className={`px-4 py-2 font-mono text-[9px] uppercase tracking-widest rounded transition ${siteSettings.ecommerceMode ? 'bg-white text-black font-semibold' : 'bg-white/5 text-white hover:bg-white/10'}`}
                    >
                      {siteSettings.ecommerceMode ? 'ACTIVE' : 'ACTIVATE'}
                    </button>
                  </div>
                </div>

                <div className="bg-brand-black p-4 rounded text-[9.5px] font-mono tracking-widest text-white/30 border border-white/5 space-y-1 block uppercase">
                  <span>LAST REVISION FILED BY: {siteSettings.updatedBy || 'System Root'}</span>
                  <span>RECORD TIMESTAMP: {siteSettings.updatedAt?.seconds ? new Date(siteSettings.updatedAt.seconds * 1000).toLocaleString() : 'N/A'}</span>
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 3: PRODUCT CATALOG CRUD */}
          {activeTab === 'products' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
                  
                  {/* Search Bar */}
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-3 top-3.5 h-3.5 w-3.5 text-white/30" />
                    <input
                      id="prod-search-input"
                      type="text"
                      placeholder="SEARCH PRODUCT CATALOG..."
                      value={prodSearch}
                      onChange={(e) => setProdSearch(e.target.value)}
                      className="w-full bg-brand-gray border border-white/5 rounded pl-9 pr-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20 uppercase"
                    />
                  </div>

                  {/* Cat Selection Grid */}
                  <select
                    id="prod-cat-select"
                    value={prodCatFilter}
                    onChange={(e) => setProdCatFilter(e.target.value)}
                    className="w-full sm:w-48 bg-brand-gray border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/25 uppercase cursor-pointer"
                  >
                    <option value="">ALL COLLECTIONS</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>

                </div>

                <button
                  id="add-product-btn"
                  onClick={() => {
                    setEditingProduct(null);
                    setProductFormOpen(true);
                  }}
                  className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  ADD PRODUCT GEAR
                </button>
              </div>

              {/* PRODUCTS CATALOG TABLE */}
              <div className="bg-brand-gray border border-white/5 rounded overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs font-mono text-white/50" id="products-crud-table">
                    <thead>
                      <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[10px]">
                        <th className="py-4 px-6 font-semibold">SKU / Item Details</th>
                        <th className="py-4 px-6 font-semibold">Collection Group</th>
                        <th className="py-4 px-6 font-semibold text-right">Price</th>
                        <th className="py-4 px-6 font-semibold text-center">In Stock</th>
                        <th className="py-4 px-6 font-semibold text-center">Status</th>
                        <th className="py-4 px-6 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {products
                        .filter(p => !prodSearch || p.name.toLowerCase().includes(prodSearch.toLowerCase()) || p.sku.toLowerCase().includes(prodSearch.toLowerCase()))
                        .filter(p => !prodCatFilter || p.categoryId === prodCatFilter)
                        .map(p => (
                          <tr key={p.id} className="hover:bg-white/5 transition-colors">
                            <td className="py-4 px-6">
                              <div className="flex items-center gap-3">
                                <img src={p.images[0]} alt="" className="h-12 w-10 object-cover bg-black rounded" />
                                <div>
                                  <span className="text-white font-medium block uppercase text-[12.5px]">{p.name}</span>
                                  <span className="text-white/30 text-[9px] tracking-widest block uppercase mt-0.5">SKU: {p.sku || 'N/A'}</span>
                                </div>
                              </div>
                            </td>
                            <td className="py-4 px-6 text-white/70 uppercase tracking-wider">{p.categoryName}</td>
                            <td className="py-4 px-6 text-right font-medium text-white">
                              {p.salePrice > 0 ? (
                                <div className="space-y-0.5">
                                  <span>${p.salePrice}</span>
                                  <span className="text-[10px] text-white/20 line-through block">${p.price}</span>
                                </div>
                              ) : (
                                <span>${p.price}</span>
                              )}
                            </td>
                            <td className="py-4 px-6 text-center text-white">{p.inventory} units</td>
                            <td className="py-4 px-6 text-center">
                              <span className={`px-2 py-1 rounded-full text-[9px] uppercase tracking-wider font-semibold ${p.status === 'active' ? 'bg-white/10 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                                {p.status}
                              </span>
                            </td>
                            <td className="py-4 px-6 text-right">
                              <div className="flex items-center justify-end gap-3 font-medium">
                                <button
                                  id={`edit-item-${p.sku}`}
                                  onClick={() => {
                                    setEditingProduct(p);
                                    setProductFormOpen(true);
                                  }}
                                  className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                                >
                                  <Edit2 className="h-4 w-4" />
                                </button>
                                <button
                                  id={`delete-item-${p.sku}`}
                                  onClick={() => deleteProductDoc(p.id!)}
                                  className="p-1 text-red-500/50 hover:text-red-400 transition cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 4: CATEGORY CRUD */}
          {activeTab === 'categories' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex justify-between items-center sm:flex-row flex-col gap-4">
                <span className="font-mono text-[10px] uppercase tracking-widest text-white/30">Total active categories: {categories.length}</span>
                <button
                  id="add-category-btn"
                  onClick={() => {
                    setEditingCategory(null);
                    setCategoryFormOpen(true);
                  }}
                  className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  CREATE COLLECTION
                </button>
              </div>

              {/* TABLE LIST */}
              <div className="bg-brand-gray border border-white/5 rounded overflow-hidden">
                <table className="w-full text-left font-mono text-xs text-white/50" id="category-crud-table">
                  <thead>
                    <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[10px]">
                      <th className="py-4 px-6 font-semibold">Crest Image / Category Title</th>
                      <th className="py-4 px-6 font-semibold">Slug Identifier</th>
                      <th className="py-4 px-6 font-semibold text-center">Priority Sort</th>
                      <th className="py-4 px-6 font-semibold text-center">Status</th>
                      <th className="py-4 px-6 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {categories.map(c => (
                      <tr key={c.id} className="hover:bg-white/5 transition-colors">
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-3">
                            <img src={c.image} alt="" className="h-10 w-12 object-cover bg-black rounded" />
                            <span className="text-white text-[12px] font-medium uppercase">{c.name}</span>
                          </div>
                        </td>
                        <td className="py-4 px-6 uppercase tracking-wider text-white/70">{c.slug}</td>
                        <td className="py-4 px-6 text-center text-white font-medium">{c.sortOrder} Order</td>
                        <td className="py-4 px-6 text-center">
                          <span className={`px-2 py-1 rounded-full text-[9px] uppercase tracking-wider font-semibold ${c.status === 'active' ? 'bg-white/10 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                            {c.status}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-3 font-medium">
                            <button
                              id={`edit-cat-${c.slug}`}
                              onClick={() => {
                                setEditingCategory(c);
                                setCategoryFormOpen(true);
                              }}
                              className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            <button
                              id={`delete-cat-${c.slug}`}
                              onClick={() => deleteCategoryDoc(c.id!)}
                              className="p-1 text-red-500/50 hover:text-red-400 transition cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {/* TAB: DROPS / COLLECTIONS CRUD */}
          {activeTab === 'drops' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex justify-between items-center sm:flex-row flex-col gap-4">
                <span className="font-mono text-[10px] uppercase tracking-widest text-white/30 font-semibold">Total active drops: {collections.length}</span>
                <button
                  id="add-drop-tab-btn"
                  onClick={() => {
                    setEditingDrop(null);
                    setDropFormOpen(true);
                  }}
                  className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  CREATE DROP
                </button>
              </div>

              <div className="bg-brand-gray border border-white/5 rounded overflow-hidden">
                <table className="w-full text-left font-mono text-xs text-white/50" id="drops-crud-table">
                  <thead>
                    <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[10px]">
                      <th className="py-4 px-6 font-semibold">Drop Identity</th>
                      <th className="py-4 px-6 font-semibold">Slug Identifier</th>
                      <th className="py-4 px-6 font-semibold">Target Launch</th>
                      <th className="py-4 px-4 font-semibold uppercase">Status</th>
                      <th className="py-4 px-6 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {collections.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-white/20 uppercase tracking-wider text-[10px]">No Drops registered. Create one to begin.</td>
                      </tr>
                    ) : (
                      collections.map(coll => (
                        <tr key={coll.id} className="border-b border-white/5 hover:bg-white/[0.01] transition text-[11px]">
                          <td className="py-4 px-6 font-mono text-white select-none">
                            <div className="flex items-center gap-3">
                              <img src={coll.image} alt="" className="h-7 w-7 rounded object-cover border border-white/10 shrink-0 bg-black" />
                              <div>
                                <span className="font-medium text-white uppercase block">{coll.name}</span>
                                <span className="text-[9px] text-white/30 truncate max-w-sm block uppercase font-mono tracking-wide">{coll.description || 'No descriptor defined.'}</span>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-6 tracking-wider font-semibold text-white/70 uppercase select-all">{coll.slug}</td>
                          <td className="py-4 px-6 uppercase text-white/40">{coll.launchDate}</td>
                          <td className="py-4 px-4 select-none">
                            <span className={`px-2 py-0.5 rounded text-[8px] uppercase tracking-wider font-semibold ${coll.status === 'active' ? 'bg-white/10 text-[#d6cbbc] border border-white/10' : 'bg-[#1a0a0a]/40 text-red-400 border border-red-500/10'}`}>
                              {coll.status}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right">
                            <div className="flex items-center justify-end gap-3 font-medium">
                              <button
                                id={`edit-drop-${coll.slug}`}
                                onClick={() => {
                                  setEditingDrop(coll);
                                  setDropFormOpen(true);
                                }}
                                className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                id={`delete-drop-${coll.id}`}
                                onClick={() => deleteDropDoc(coll.id!)}
                                className="p-1 text-red-500/50 hover:text-red-400 transition cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {/* TAB: FAQ CRUD PANEL */}
          {activeTab === 'faq' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex justify-between items-center sm:flex-row flex-col gap-4">
                <span className="font-mono text-[10px] uppercase tracking-widest text-white/30 font-semibold">Interactive custom FAQs count: {faqs.length}</span>
                <button
                  id="add-faq-btn"
                  onClick={() => {
                    setEditingFaq(null);
                    setFaqFormOpen(true);
                  }}
                  className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  ADD FAQ ENTRY
                </button>
              </div>

              <div className="bg-brand-gray border border-white/5 rounded overflow-hidden">
                <table className="w-full text-left font-mono text-xs text-white/50" id="faq-crud-table">
                  <thead>
                    <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[10px]">
                      <th className="py-4 px-6 font-semibold w-12 font-mono text-[10px]">Order</th>
                      <th className="py-4 px-6 font-semibold">Question Topic</th>
                      <th className="py-4 px-6 font-semibold">Detailed Answer Solution</th>
                      <th className="py-4 px-6 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {faqs.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-12 text-center text-white/20 uppercase tracking-wider text-[10px]">No FAQ entries defined. Create one to begin.</td>
                      </tr>
                    ) : (
                      faqs.map(faq => (
                        <tr key={faq.id} className="border-b border-white/5 hover:bg-white/[0.01] transition text-[11px]">
                          <td className="py-4 px-6 text-white font-mono">{faq.sortOrder}</td>
                          <td className="py-4 px-6 font-semibold text-white/90 uppercase">{faq.question}</td>
                          <td className="py-4 px-6 text-white/40 truncate max-w-xs">{faq.answer}</td>
                          <td className="py-4 px-6 text-right">
                            <div className="flex items-center justify-end gap-3 font-medium">
                              <button
                                id={`edit-faq-${faq.id}`}
                                onClick={() => {
                                  setEditingFaq(faq);
                                  setFaqFormOpen(true);
                                }}
                                className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                id={`delete-faq-${faq.id}`}
                                onClick={() => deleteFAQDoc(faq.id!)}
                                className="p-1 text-red-500/50 hover:text-red-400 transition cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {/* TAB 5: DISCOUNTS CRUD */}
          {activeTab === 'discounts' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex justify-between items-center sm:flex-row flex-col gap-4">
                <span className="font-mono text-[10px] uppercase tracking-widest text-white/30">Active promotional coupons: {discounts.length}</span>
                <button
                  id="add-discount-btn"
                  onClick={() => {
                    setEditingDiscount(null);
                    setDiscountFormOpen(true);
                  }}
                  className="w-full sm:w-auto bg-white hover:bg-neutral-200 text-black px-4 py-3 rounded text-xs font-mono uppercase tracking-[0.2em] font-semibold flex items-center justify-center gap-2 cursor-pointer transition shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  CREATE DISCOUNT CODE
                </button>
              </div>

              {/* COU PON CODES TABLE */}
              <div className="bg-brand-gray border border-white/5 rounded overflow-hidden">
                <table className="w-full text-left font-mono text-xs text-white/50" id="discount-crud-table">
                  <thead>
                    <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[10px]">
                      <th className="py-4 px-6 font-semibold">Promo Code</th>
                      <th className="py-4 px-6 font-semibold">Value Formula</th>
                      <th className="py-4 px-6 font-semibold text-center">Usage Limits / Count</th>
                      <th className="py-4 px-6 font-semibold text-center">Status</th>
                      <th className="py-4 px-6 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {discounts.map(d => (
                      <tr key={d.id} className="hover:bg-white/5 transition-colors">
                        <td className="py-4 px-6">
                          <span className="block font-display text-white text-[13px] font-semibold tracking-widest">{d.code}</span>
                        </td>
                        <td className="py-4 px-6 uppercase tracking-wider text-white">
                          {d.type === 'percentage' ? `${d.value}% Off Basket` : `$${d.value} Flat Off Basket`}
                        </td>
                        <td className="py-4 px-6 text-center text-white/70">
                          {d.usageCount} / {d.usageLimit} claims
                        </td>
                        <td className="py-4 px-6 text-center">
                          <span className={`px-2 py-1 rounded-full text-[9px] uppercase tracking-wider font-semibold ${d.active ? 'bg-white/10 text-white' : 'bg-red-950/20 text-red-400 border border-red-500/10'}`}>
                            {d.active ? 'active' : 'disabled'}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-3 font-medium">
                            <button
                              id={`edit-disc-${d.code}`}
                              onClick={() => {
                                setEditingDiscount(d);
                                setDiscountFormOpen(true);
                              }}
                              className="p-1 text-white/40 hover:text-white transition cursor-pointer"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            <button
                              id={`delete-disc-${d.code}`}
                              onClick={() => deleteDiscountDoc(d.id!)}
                              className="p-1 text-red-500/50 hover:text-red-400 transition cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {/* TAB 6: ORDER TRACKING LOGS */}
          {activeTab === 'orders' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              <div className="flex flex-col sm:flex-row items-center gap-3 w-full">
                {/* Search orders */}
                <div className="relative w-full sm:w-80">
                  <Search className="absolute left-3 top-3.5 h-3.5 w-3.5 text-white/30" />
                  <input
                    id="order-search-input"
                    type="text"
                    placeholder="SEARCH COURIER OR ORDER CODE..."
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    className="w-full bg-brand-gray border border-white/5 rounded pl-9 pr-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20 uppercase"
                  />
                </div>

                <select
                  id="order-status-filter"
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value)}
                  className="w-full sm:w-48 bg-brand-gray border border-white/5 rounded px-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none"
                >
                  <option value="">ALL FULFILLMENT STATUS</option>
                  <option value="unfulfilled">Unfulfilled</option>
                  <option value="processing">Processing</option>
                  <option value="shipped">Shipped</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              {/* ORDERS TABLE */}
              <div className="bg-brand-gray border border-white/5 rounded overflow-hidden" id="orders-list-table">
                <table className="w-full text-left font-mono text-xs text-white/50 border-collapse">
                  <thead>
                    <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[10px]">
                      <th className="py-4 px-6 font-semibold">Order Token</th>
                      <th className="py-4 px-6 font-semibold">Shipped Customer</th>
                      <th className="py-4 px-6 font-semibold">Total Price</th>
                      <th className="py-4 px-6 font-semibold text-center">Payment Status</th>
                      <th className="py-4 px-6 font-semibold text-center">Fulfillment Status</th>
                      <th className="py-4 px-6 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {orders
                      .filter(o => !orderSearch || o.orderNumber.toLowerCase().includes(orderSearch.toLowerCase()) || o.customerName.toLowerCase().includes(orderSearch.toLowerCase()))
                      .filter(o => !orderStatusFilter || o.fulfillmentStatus === orderStatusFilter)
                      .map(o => (
                        <tr key={o.id} className="hover:bg-white/5 transition-colors">
                          <td className="py-4 px-6">
                            <span className="text-white font-bold block">{o.orderNumber}</span>
                          </td>
                          <td className="py-4 px-6">
                            <span className="text-white font-medium block uppercase text-[12px]">{o.customerName}</span>
                            <span className="text-white/30 text-[9px] block uppercase mt-0.5">{o.customerEmail}</span>
                          </td>
                          <td className="py-4 px-6 font-medium text-white text-right">${o.total} CAD</td>
                          <td className="py-4 px-6 text-center">
                            <span className={`px-2 py-1 rounded-full text-[9px] uppercase tracking-wider font-semibold ${o.paymentStatus === 'paid' ? 'bg-green-950/30 text-green-400' : 'bg-zinc-800 text-zinc-400'}`}>
                              {o.paymentStatus}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-center">
                            <span className={`px-2 py-1 rounded-full text-[9px] uppercase tracking-widest font-semibold ${o.fulfillmentStatus === 'delivered' ? 'bg-white/10 text-white' : 'bg-brand-black text-white/50 border border-white/10'}`}>
                              {o.fulfillmentStatus}
                            </span>
                          </td>
                          <td className="py-4 px-6 text-right font-medium">
                            <button
                              id={`view-order-btn-${o.orderNumber}`}
                              onClick={() => {
                                setViewingOrder(o);
                                setTrackingNumberForm({ number: o.trackingNumber || '', carrier: o.carrier || '' });
                              }}
                              className="bg-white/5 border border-white/10 hover:bg-white/15 px-3 py-1.5 rounded text-[10px] uppercase tracking-[0.15em] text-white/80 transition cursor-pointer"
                            >
                              Details
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {/* TAB 7: REVENUE ANALYTICS CHARTS */}
          {activeTab === 'revenue' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
              {/* Analytics headers */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                
                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">Total Sales Volume</span>
                    <DollarSign className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">${analytics.totalRev.toLocaleString()}</p>
                  <span className="font-mono text-[9px] uppercase tracking-widest text-white/20 block mt-2">Aggregated active checkout orders</span>
                </div>

                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">Average Transaction Ticket</span>
                    <ArrowUpRight className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">${analytics.avgOrderVal.toFixed(2)}</p>
                  <span className="font-mono text-[9px] uppercase tracking-widest text-white/20 block mt-2">Calculated order ticket value</span>
                </div>

                <div className="bg-brand-gray border border-white/5 p-6 rounded relative">
                  <header className="flex justify-between items-center pb-2">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">Sales Active This Week</span>
                    <Calendar className="h-4 w-4 text-white/30" />
                  </header>
                  <p className="font-display font-light text-3xl tracking-wide">${analytics.revWeek.toLocaleString()}</p>
                  <span className="font-mono text-[9px] uppercase tracking-widest text-white/25 block mt-2">{analytics.ordersWeek} total orders placed</span>
                </div>

              </div>

              {/* GRAPH PLOT */}
              <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-4">
                <div>
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">REVENUE TRANSITION GRAPH (CAD $)</h3>
                  <p className="font-mono text-[9px] text-white/30 uppercase tracking-widest">Aggregate totals representing last 7 days of shop checkout signals</p>
                </div>

                <div className="h-80 w-full pt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={analytics.chartToRender} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#ffffff" stopOpacity={0.15}/>
                          <stop offset="95%" stopColor="#ffffff" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="date" stroke="#ffffff" strokeOpacity={0.15} fontSize={10} fontFamily="monospace" />
                      <YAxis stroke="#ffffff" strokeOpacity={0.15} fontSize={10} fontFamily="monospace" />
                      <Tooltip contentStyle={{ backgroundColor: '#151515', borderColor: '#333', borderRadius: '4px', fontFamily: 'monospace', fontSize: '11px' }} />
                      <Area type="monotone" dataKey="revenue" stroke="#ffffff" strokeWidth={1} fillOpacity={1} fill="url(#colorRevenue)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-4">
                <header>
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">ORDERS FREQUENCY FREQ</h3>
                  <p className="font-mono text-[9px] text-white/30 uppercase tracking-widest">Basket checkouts filed sequentially by date</p>
                </header>

                <div className="h-64 w-full pt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.chartToRender}>
                      <XAxis dataKey="date" stroke="#ffffff" strokeOpacity={0.15} fontSize={10} fontFamily="monospace" />
                      <YAxis stroke="#ffffff" strokeOpacity={0.15} fontSize={10} fontFamily="monospace" />
                      <Tooltip contentStyle={{ backgroundColor: '#151515', borderColor: '#333', borderRadius: '4px', fontFamily: 'monospace', fontSize: '11px' }} />
                      <Bar dataKey="orders" fill="#ffffff" radius={[2, 2, 0, 0]} barSize={25} fillOpacity={0.2} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

            </motion.div>
          )}

          {/* TAB 8: CUSTOMERS LIST */}
          {activeTab === 'customers' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
              {/* Search customer */}
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-3.5 h-3.5 w-3.5 text-white/30" />
                <input
                  id="customer-search-input"
                  type="text"
                  placeholder="SEARCH SHOPPER RECOREDS BY NAME/EMAIL..."
                  value={custSearch}
                  onChange={(e) => setCustSearch(e.target.value)}
                  className="w-full bg-brand-gray border border-white/5 rounded pl-9 pr-4 py-3 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-white/20 uppercase"
                />
              </div>

              {/* CUSTOMERS TABLE */}
              <div className="bg-brand-gray border border-white/5 rounded overflow-hidden">
                <table className="w-full text-left font-mono text-xs text-white/50 border-collapse">
                  <thead>
                    <tr className="border-b border-white/5 bg-brand-black/60 text-white/40 uppercase tracking-widest select-none text-[10px]">
                      <th className="py-4 px-6 font-semibold">User shopper</th>
                      <th className="py-4 px-6 font-semibold">Email</th>
                      <th className="py-4 px-6 font-semibold text-center font-medium">Baskets Checked Out</th>
                      <th className="py-4 px-6 font-semibold text-right">Sum Expenditures</th>
                      <th className="py-4 px-6 font-semibold text-right">Last Purchase Token</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {customers
                      .filter(c => !custSearch || c.name.toLowerCase().includes(custSearch.toLowerCase()) || c.email.toLowerCase().includes(custSearch.toLowerCase()))
                      .map(c => (
                        <tr key={c.id} className="hover:bg-white/5 transition-colors">
                          <td className="py-4 px-6">
                            <span className="text-white font-[12.5px] font-medium block uppercase">{c.name}</span>
                          </td>
                          <td className="py-4 px-6 text-white/70">{c.email}</td>
                          <td className="py-4 px-6 text-center text-white font-medium">{c.orderCount} checkouts</td>
                          <td className="py-4 px-6 text-white font-medium text-right">${c.totalSpent.toFixed(2)} CAD</td>
                          <td className="py-4 px-6 text-right text-white/30">
                            {c.lastOrderAt?.seconds ? new Date(c.lastOrderAt.seconds * 1000).toLocaleDateString() : 'Simulated Checkout'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {/* TAB 9: SETTINGS PANEL */}
          {activeTab === 'settings' && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8 max-w-xl">
              
              {/* Manual admins assign */}
              <div className="bg-brand-gray border border-white/5 p-6 rounded space-y-6">
                <div>
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/70">DEPUTISE SUB-ADMINISTRATORS</h3>
                  <p className="font-mono text-[10px] text-white/30 tracking-widest uppercase mt-1">Configure security credentials</p>
                </div>

                <form onSubmit={addManualAdmin} className="space-y-4">
                  <div>
                    <label className="block text-[9.5px] uppercase tracking-widest text-white/40 font-mono mb-1.5">Administrator Email Address</label>
                    <div className="flex gap-3">
                      <input
                        id="admin-deputize-email"
                        type="email"
                        required
                        name="adminEmail"
                        placeholder="example@gmail.com"
                        className="flex-1 bg-black/60 border border-white/10 rounded px-3 py-2.5 font-mono text-[11px] tracking-wider focus:outline-none focus:border-white/30 text-white"
                      />
                      <button
                        id="add-admin-submit-btn"
                        type="submit"
                        className="bg-white hover:bg-neutral-200 text-black px-4 py-2 rounded text-xs font-mono uppercase tracking-[0.15em] font-semibold cursor-pointer shrink-0"
                      >
                        DEPUTISE
                      </button>
                    </div>
                  </div>
                </form>

                <div className="space-y-2 pt-4 border-t border-white/5">
                  <span className="block text-[9px] font-mono uppercase tracking-widest text-white/40">Registered Administrators Team</span>
                  {admins.map(a => (
                    <div key={a.id} className="flex justify-between items-center p-3 rounded bg-black/40 border border-white/5 text-xs font-mono">
                      <span>{a.email}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-[9px] uppercase tracking-widest text-white/30 font-semibold">{a.role}</span>
                        {a.email !== 'thenoxprojects@gmail.com' && (
                          <button
                            onClick={() => removeAdmin(a.id, a.email)}
                            className="text-red-500/60 hover:text-red-400 transition cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </motion.div>
          )}

        </div>
      </main>

      {/* MODAL WINDOW 1: ADD/EDIT PRODUCT */}
      <AnimatePresence>
        {productFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setProductFormOpen(false)} className="absolute inset-0 bg-black/90" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-xl bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-6 space-y-6 max-h-[90svh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">{editingProduct ? 'EDIT PRODUCT DETAILS' : 'CREATE CORE PRODUCT'}</h3>
                <button onClick={() => setProductFormOpen(false)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <form onSubmit={saveProduct} className="space-y-4 font-mono text-xs text-white/50">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Product Catalog Name</label>
                    <input
                      id="p-form-name"
                      type="text"
                      required
                      name="name"
                      defaultValue={editingProduct?.name || ''}
                      placeholder='NOX "AERIAL" WIND BREAKER'
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Unique slug (Hyphenated)</label>
                    <input
                      id="p-form-slug"
                      type="text"
                      required
                      name="slug"
                      defaultValue={editingProduct?.slug || ''}
                      placeholder="aerial-wind-breaker"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Standard Price ($ CAD)</label>
                    <input
                      id="p-form-price"
                      type="number"
                      required
                      step="0.01"
                      name="price"
                      defaultValue={editingProduct?.price || ''}
                      placeholder="185.00"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Sale Price ($ CAD - Optional)</label>
                    <input
                      id="p-form-saleprice"
                      type="number"
                      step="0.01"
                      name="salePrice"
                      defaultValue={editingProduct?.salePrice || ''}
                      placeholder="0.00"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Collection Category</label>
                    <select
                      id="p-form-catId"
                      name="categoryId"
                      defaultValue={editingProduct?.categoryId || ''}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                      required
                    >
                      <option value="">Select Category</option>
                      {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[9px] uppercase tracking-wider text-white/40">Drop Selection</label>
                      <button
                        type="button"
                        onClick={() => setShowQuickAddDrop(true)}
                        className="text-[8px] uppercase tracking-[0.2em] text-[#d6cbbc] hover:text-white underline cursor-pointer duration-200"
                      >
                        + Quick Add Drop
                      </button>
                    </div>
                    <select
                      id="p-form-dropId"
                      name="dropId"
                      defaultValue={editingProduct?.dropId || ''}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                    >
                      <option value="">No Active Drop (Standard Piece)</option>
                      {collections.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">SKU / Warehouse ID</label>
                    <input
                      id="p-form-sku"
                      type="text"
                      required
                      name="sku"
                      defaultValue={editingProduct?.sku || ''}
                      placeholder="NOX-AR-WND-BLK"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Inventory stock quantity</label>
                    <input
                      id="p-form-inventory"
                      type="number"
                      required
                      name="inventory"
                      defaultValue={editingProduct?.inventory ?? 20}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Display Status</label>
                    <select
                      id="p-form-status"
                      name="status"
                      defaultValue={editingProduct?.status || 'active'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="active">Active (Visible)</option>
                      <option value="inactive">Inactive (Hidden)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Product Cover Image URLs (Comma separated)</label>
                  <input
                    id="p-form-images"
                    type="text"
                    name="images"
                    defaultValue={editingProduct?.images?.join(', ') || ''}
                    placeholder="https://image-u1.com, https://image-u2.com"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Available Sizes (Comma separated)</label>
                    <input
                      id="p-form-sizes"
                      type="text"
                      name="sizes"
                      defaultValue={editingProduct?.sizes?.join(', ') || 'S, M, L, XL'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Available Colors (Comma separated)</label>
                    <input
                      id="p-form-colors"
                      type="text"
                      name="colors"
                      defaultValue={editingProduct?.colors?.join(', ') || 'Core Onyx'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Short Preview Descriptor</label>
                    <input
                      id="p-form-shortDesc"
                      type="text"
                      name="shortDescription"
                      defaultValue={editingProduct?.shortDescription || ''}
                      placeholder="Heavyweight cotton with raw cut hems"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Featured status</label>
                    <select
                      id="p-form-featured"
                      name="featured"
                      defaultValue={editingProduct?.featured ? 'true' : 'false'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="false">Standard Item</option>
                      <option value="true">Featured (Prominent Display)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Full Broad Markdown Description</label>
                  <textarea
                    id="p-form-desc"
                    name="description"
                    rows={4}
                    defaultValue={editingProduct?.description || ''}
                    placeholder="Milled fleece construction engineered for street warmth..."
                    className="w-full bg-black/60 border border-white/10 rounded p-3 text-white font-mono focus:border-white/30 focus:outline-none resize-none"
                    required
                  />
                </div>

                <button
                  id="p-form-submit"
                  type="submit"
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-xs uppercase tracking-[0.2em] font-semibold cursor-pointer duration-200"
                >
                  TRANSMIT TO CATALOGUE
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL WINDOW 2: ADD/EDIT CATEGORIES */}
      <AnimatePresence>
        {categoryFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setCategoryFormOpen(false)} className="absolute inset-0 bg-black/95" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-6 space-y-6"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">{editingCategory ? 'EDIT CATEGORY INFO' : 'CREATE CORE CATEGORY'}</h3>
                <button onClick={() => setCategoryFormOpen(false)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <form onSubmit={saveCategory} className="space-y-4 font-mono text-xs text-white/50">
                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Category Title</label>
                  <input
                    id="cat-form-name"
                    type="text"
                    required
                    name="name"
                    defaultValue={editingCategory?.name || ''}
                    placeholder="ACTIVEWEAR"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                  />
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Category Slug (Hyphenated)</label>
                  <input
                    id="cat-form-slug"
                    type="text"
                    required
                    name="slug"
                    defaultValue={editingCategory?.slug || ''}
                    placeholder="activewear"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Sort Priority Order</label>
                    <input
                      id="cat-form-order"
                      type="number"
                      required
                      name="sortOrder"
                      defaultValue={editingCategory?.sortOrder ?? 1}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Display Status</label>
                    <select
                      id="cat-form-status"
                      name="status"
                      defaultValue={editingCategory?.status || 'active'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="active">Active (Visible)</option>
                      <option value="inactive">Inactive (Hidden)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Collection Banner Image URL</label>
                  <input
                    id="cat-form-image"
                    type="text"
                    name="image"
                    defaultValue={editingCategory?.image || ''}
                    placeholder="https://imageurl-address.com/img.jpg"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Collection Core Description Statement</label>
                  <textarea
                    id="cat-form-desc"
                    name="description"
                    rows={3}
                    defaultValue={editingCategory?.description || ''}
                    placeholder="High intensity activewear designs..."
                    className="w-full bg-black/60 border border-white/10 rounded p-3 text-white font-mono focus:border-white/30 focus:outline-none resize-none"
                  />
                </div>

                <button
                  id="cat-form-submit"
                  type="submit"
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-xs uppercase tracking-[0.2em] font-semibold cursor-pointer duration-200"
                >
                  TRANSMIT ACTION
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL WINDOW: ADD/EDIT DROPS */}
      <AnimatePresence>
        {dropFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setDropFormOpen(false)} className="absolute inset-0 bg-black/95" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-6 space-y-6"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3 font-mono">
                <h3 className="text-xs uppercase tracking-widest text-white/80">{editingDrop ? 'EDIT DROP DETAILS' : 'CREATE PHYSICAL DROP'}</h3>
                <button onClick={() => setDropFormOpen(false)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <form onSubmit={saveDrop} className="space-y-4 font-mono text-xs text-white/50">
                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Drop Name</label>
                  <input
                    id="drop-form-name"
                    type="text"
                    required
                    name="name"
                    defaultValue={editingDrop?.name || ''}
                    placeholder="WIND & FIRE COLLECTION"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                  />
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Unique Slug (Hyphenated)</label>
                  <input
                    id="drop-form-slug"
                    type="text"
                    required
                    name="slug"
                    defaultValue={editingDrop?.slug || ''}
                    placeholder="wind-and-fire-collection"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Launch Date</label>
                    <input
                      id="drop-form-launchDate"
                      type="date"
                      required
                      name="launchDate"
                      defaultValue={editingDrop?.launchDate || new Date().toISOString().split('T')[0]}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Drop Status</label>
                    <select
                      id="drop-form-status"
                      name="status"
                      defaultValue={editingDrop?.status || 'active'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="active">Active (Visible)</option>
                      <option value="inactive">Inactive (Hidden)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Is Featured Drop?</label>
                  <select
                    id="drop-form-featured"
                    name="featured"
                    defaultValue={editingDrop?.featured ? 'true' : 'false'}
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  >
                    <option value="false">Standard Drop</option>
                    <option value="true">Featured Drop (Top of Catalog)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Crest Banner Image Address</label>
                  <input
                    id="drop-form-image"
                    type="text"
                    name="image"
                    defaultValue={editingDrop?.image || ''}
                    placeholder="https://imageurl-address.com/img.jpg"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Broad Description Statement</label>
                  <textarea
                    id="drop-form-desc"
                    name="description"
                    rows={3}
                    defaultValue={editingDrop?.description || ''}
                    placeholder="Milled fleece heavyweight activewear drop designed for street warmth..."
                    className="w-full bg-black/60 border border-white/10 rounded p-3 text-white font-mono focus:border-white/30 focus:outline-none resize-none"
                  />
                </div>

                <button
                  id="drop-form-submit"
                  type="submit"
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-xs uppercase tracking-[0.2em] font-semibold cursor-pointer duration-200"
                >
                  TRANSMIT DROP ACTION
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL WINDOW: ADD/EDIT FAQS */}
      <AnimatePresence>
        {faqFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setFaqFormOpen(false)} className="absolute inset-0 bg-black/95" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-6 space-y-6"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3 font-mono">
                <h3 className="text-xs uppercase tracking-widest text-white/80">{editingFaq ? 'EDIT FAQ ENTRY' : 'CREATE FAQ ENTRY'}</h3>
                <button onClick={() => setFaqFormOpen(false)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <form onSubmit={saveFAQ} className="space-y-4 font-mono text-xs text-white/50">
                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Question / Topic</label>
                  <input
                    id="faq-form-question"
                    type="text"
                    required
                    name="question"
                    defaultValue={editingFaq?.question || ''}
                    placeholder="WHAT IS THE EXCLUSIVE WAITLIST SYSTEM?"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                  />
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Sort Order Index Priority</label>
                  <input
                    id="faq-form-sortOrder"
                    type="number"
                    required
                    name="sortOrder"
                    defaultValue={editingFaq?.sortOrder ?? 1}
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Detailed Answer Statement</label>
                  <textarea
                    id="faq-form-answer"
                    required
                    name="answer"
                    rows={5}
                    defaultValue={editingFaq?.answer || ''}
                    placeholder="Detailed response explaining shipping, drop dates, waitlists..."
                    className="w-full bg-black/60 border border-white/10 rounded p-3 text-white font-mono focus:border-white/30 focus:outline-none resize-none"
                  />
                </div>

                <button
                  id="faq-form-submit"
                  type="submit"
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-xs uppercase tracking-[0.2em] font-semibold cursor-pointer duration-200"
                >
                  TRANSMIT FAQ ACTION
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL WINDOW 3: ADD/EDIT DISCOUNTS */}
      <AnimatePresence>
        {discountFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setDiscountFormOpen(false)} className="absolute inset-0 bg-black/95" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-6 space-y-6"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <h3 className="font-mono text-xs uppercase tracking-widest text-white/80">{editingDiscount ? 'REVISE COUPON RULES' : 'CREATE BASKET COUPON'}</h3>
                <button onClick={() => setDiscountFormOpen(false)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <form onSubmit={saveDiscount} className="space-y-4 font-mono text-xs text-white/50">
                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Coupon Core Code</label>
                  <input
                    id="disc-form-code"
                    type="text"
                    required
                    name="code"
                    defaultValue={editingDiscount?.code || ''}
                    placeholder="NOX30"
                    className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none uppercase"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Coupon Formula Type</label>
                    <select
                      id="disc-form-type"
                      name="type"
                      defaultValue={editingDiscount?.type || 'percentage'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="percentage">Percentage Off</option>
                      <option value="fixed">Fixed Dollar Off</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Discount Factor value</label>
                    <input
                      id="disc-form-value"
                      type="number"
                      required
                      name="value"
                      defaultValue={editingDiscount?.value || ''}
                      placeholder="30.00"
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Active Status</label>
                    <select
                      id="disc-form-active"
                      name="active"
                      defaultValue={editingDiscount?.active ? 'true' : 'false'}
                      className="w-full bg-black/60 border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    >
                      <option value="true">Active (Use Allowed)</option>
                      <option value="false">Disabled (Blocked Gates)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Max Coupon Claims (Limits)</label>
                    <input
                      id="disc-form-limit"
                      type="number"
                      required
                      name="usageLimit"
                      defaultValue={editingDiscount?.usageLimit ?? 100}
                      className="w-full bg-[#0d0d0d] border border-white/10 rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[9px] uppercase tracking-wider mb-1 text-white/40">Expiry deadline date (YYYY-MM-DD)</label>
                  <input
                    id="disc-form-expires"
                    type="date"
                    name="expiresAt"
                    defaultValue={editingDiscount?.expiresAt || ''}
                    className="w-full bg-black/60 border border-[#222] rounded px-3 py-2.5 text-white font-mono focus:border-white/30 focus:outline-none"
                  />
                </div>

                <button
                  id="disc-form-submit"
                  type="submit"
                  className="w-full bg-white hover:bg-neutral-200 text-black py-3 rounded font-mono text-xs uppercase tracking-[0.2em] font-semibold cursor-pointer duration-200 animate-fade-in"
                >
                  TRANSMIT TO VAULT
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL WINDOW 4: ORDER DETAILS VIEW & UPDATE */}
      <AnimatePresence>
        {viewingOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.8 }} exit={{ opacity: 0 }} onClick={() => setViewingOrder(null)} className="absolute inset-0 bg-black/95" />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-2xl bg-brand-gray border border-white/10 rounded overflow-hidden relative z-10 p-6 space-y-6 max-h-[90svh] overflow-y-auto text-white"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <div>
                  <h3 className="font-mono text-xs uppercase tracking-widest text-white/40">Order tracking detail panel</h3>
                  <span className="font-display text-base font-semibold uppercase tracking-wider block mt-0.5">{viewingOrder.orderNumber}</span>
                </div>
                <button onClick={() => setViewingOrder(null)} className="text-white/40 hover:text-white transition cursor-pointer"><X className="h-4 w-4" /></button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                
                {/* Shopper / Customer Delivery */}
                <div className="space-y-4">
                  <div>
                    <span className="font-mono text-[9px] uppercase tracking-widest text-white/40 block">SHOPPER</span>
                    <span className="text-sm font-semibold block uppercase mt-1">{viewingOrder.customerName}</span>
                    <span className="font-mono text-[11px] text-white/50 block mt-0.5">{viewingOrder.customerEmail}</span>
                  </div>

                  <div>
                    <span className="font-mono text-[9px] uppercase tracking-widest text-white/40 block">DELIVERY ADDRESS</span>
                    <p className="font-mono text-[11px] leading-relaxed text-white/70 block mt-1 uppercase">
                      {viewingOrder.shippingAddress.addressLine1} <br />
                      {viewingOrder.shippingAddress.addressLine2 && <>{viewingOrder.shippingAddress.addressLine2} <br /></>}
                      {viewingOrder.shippingAddress.city}, {viewingOrder.shippingAddress.state} <br />
                      {viewingOrder.shippingAddress.postalCode} | {viewingOrder.shippingAddress.country}
                    </p>
                  </div>

                  {/* Status updates buttons */}
                  <div className="space-y-2 pt-2 border-t border-white/5">
                    <span className="font-mono text-[9px] uppercase tracking-widest text-white/40 block">Quick transit synchronization</span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => updateOrderStatus(viewingOrder.id!, 'processing', viewingOrder.paymentStatus)}
                        className={`px-3 py-1 bg-black rounded font-mono text-[9px] uppercase tracking-wider border hover:text-white transition cursor-pointer ${viewingOrder.fulfillmentStatus === 'processing' ? 'border-white text-white' : 'border-white/10 text-white/40'}`}
                      >
                        Process
                      </button>
                      <button
                        onClick={() => updateOrderStatus(viewingOrder.id!, 'shipped', viewingOrder.paymentStatus)}
                        className={`px-3 py-1 bg-black rounded font-mono text-[9px] uppercase tracking-wider border hover:text-white transition cursor-pointer ${viewingOrder.fulfillmentStatus === 'shipped' ? 'border-white text-white' : 'border-white/10 text-white/40'}`}
                      >
                        Ship
                      </button>
                      <button
                        onClick={() => updateOrderStatus(viewingOrder.id!, 'delivered', 'paid')}
                        className={`px-3 py-1 bg-black rounded font-mono text-[9px] uppercase tracking-wider border hover:text-white transition cursor-pointer ${viewingOrder.fulfillmentStatus === 'delivered' ? 'border-white text-white font-bold' : 'border-white/10 text-white/40'}`}
                      >
                        Deliver
                      </button>
                      <button
                        onClick={() => updateOrderStatus(viewingOrder.id!, 'cancelled', viewingOrder.paymentStatus)}
                        className={`px-3 py-1 bg-red-950/20 text-red-400 rounded font-mono text-[9px] uppercase tracking-wider border border-red-500/10 hover:border-red-500/20 transition cursor-pointer`}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>

                {/* Items loop */}
                <div className="space-y-4">
                  <span className="font-mono text-[9px] uppercase tracking-widest text-white/40 block">ORDER BASKET</span>
                  <div className="space-y-3 max-h-48 overflow-y-auto pr-2">
                    {viewingOrder.items.map((it, i) => (
                      <div key={i} className="flex gap-3 justify-between items-center bg-black/30 border border-white/5 p-2 rounded">
                        <img src={it.image} alt="" className="h-10 w-8 object-cover rounded bg-black shrink-0" />
                        <div className="flex-1 overflow-hidden ml-1">
                          <span className="text-white block uppercase truncate font-medium">{it.name}</span>
                          <span className="text-white/40 text-[9px] font-mono tracking-widest block uppercase">Qty: {it.quantity} &bull; Size: {it.size}</span>
                        </div>
                        <span className="font-mono text-[11px] text-white shrink-0 font-medium">${it.price * it.quantity}</span>
                      </div>
                    ))}
                  </div>

                  {/* Pricing summaries */}
                  <div className="border-t border-white/5 pt-3 space-y-1.5 font-mono text-[10px] uppercase tracking-wider text-white/40">
                    <div className="flex justify-between">
                      <span>Gear Basket subtotal</span>
                      <span className="text-white/80">${viewingOrder.subtotal}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Shipping premium</span>
                      <span className="text-white/80">${viewingOrder.shippingTotal}</span>
                    </div>
                    <div className="flex justify-between font-display text-white text-xs tracking-wider border-t border-white/5 pt-1.5 font-bold">
                      <span>Total Invoice sum</span>
                      <span className="text-sm font-semibold">${viewingOrder.total} CAD</span>
                    </div>
                  </div>
                </div>

              </div>

              {/* COURIER ATTACH FORM */}
              <div className="border-t border-white/5 pt-4 space-y-3">
                <span className="font-mono text-[9px] uppercase tracking-widest text-white/40 block">AFFIX COURIER TRACKING DATA</span>
                
                <form onSubmit={(e) => saveTrackingInfo(e, viewingOrder.id!)} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    id="tracking-carrier-input"
                    type="text"
                    required
                    placeholder="CARRIER (E.G. CANADA POST)"
                    value={trackingNumberForm.carrier}
                    onChange={(e) => setTrackingNumberForm(prev => ({ ...prev, carrier: e.target.value }))}
                    className="bg-black/80 border border-white/10 rounded px-3 py-2 text-xs font-mono uppercase text-white focus:outline-none focus:border-white/30"
                  />
                  <input
                    id="tracking-number-input"
                    type="text"
                    required
                    placeholder="TRACKING ID/NUMBER"
                    value={trackingNumberForm.number}
                    onChange={(e) => setTrackingNumberForm(prev => ({ ...prev, number: e.target.value }))}
                    className="bg-black/80 border border-white/10 rounded px-3 py-2 text-xs font-mono uppercase text-white focus:outline-none focus:border-white/30"
                  />
                  <button
                    id="tracking-submit-btn"
                    type="submit"
                    className="bg-white hover:bg-neutral-200 text-black rounded px-4 py-2 text-xs font-mono uppercase tracking-widest font-semibold cursor-pointer duration-200"
                  >
                    DISPATCH SIGNAL
                  </button>
                </form>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SYSTEM CONFIRMATION OVERLAY (SANDBOX COMPATIBLE) */}
      <AnimatePresence>
        {confirmModal?.isOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 0.8 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setConfirmModal(prev => prev ? { ...prev, isOpen: false } : null)} 
              className="absolute inset-0 bg-black/90 pointer-events-auto" 
            />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="bg-[#0c0c0c] border border-white/10 w-full max-w-sm rounded overflow-hidden shadow-2xl z-50 p-6 flex flex-col gap-4 font-mono relative"
            >
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded bg-red-500/10 flex items-center justify-center text-red-500 border border-red-500/20">
                  <AlertCircle className="h-4 w-4" />
                </div>
                <h3 className="text-xs uppercase tracking-[0.2em] font-bold text-white">
                  {confirmModal.title}
                </h3>
              </div>

              <p className="text-[10px] text-white/50 leading-relaxed uppercase tracking-wider">
                {confirmModal.message}
              </p>

              <div className="flex items-center justify-end gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setConfirmModal(prev => prev ? { ...prev, isOpen: false } : null)}
                  className="px-4 py-2 rounded text-[9px] uppercase tracking-widest text-white/40 hover:text-white bg-white/5 hover:bg-white/10 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const action = confirmModal.onConfirm;
                    setConfirmModal(null);
                    await action();
                  }}
                  className="px-4 py-2 rounded text-[9px] uppercase tracking-widest bg-red-600 hover:bg-red-500 text-white transition cursor-pointer font-bold"
                >
                  {confirmModal.actionLabel}
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* QUICK ADD DROP OVERLAY DIALOG */}
        {showQuickAddDrop && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[#0b0b0b] border border-white/10 w-full max-w-sm rounded overflow-hidden shadow-2xl p-6 flex flex-col gap-4 font-mono relative"
            >
              <button 
                type="button"
                onClick={() => setShowQuickAddDrop(false)}
                className="absolute top-4 right-4 text-white/40 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="space-y-1">
                <span className="font-mono text-[8px] tracking-[0.3em] text-[#d6cbbc] block uppercase">QUICK LAUNCH</span>
                <h3 className="text-[11px] uppercase tracking-[0.2em] font-bold text-white">
                  Add Drop / Collection
                </h3>
              </div>

              <form onSubmit={handleQuickAddDrop} className="space-y-3">
                <div>
                  <label className="block text-[8px] uppercase tracking-wider mb-1 text-white/40">Drop Name</label>
                  <input
                    type="text"
                    required
                    value={quickDropName}
                    onChange={(e) => setQuickDropName(e.target.value)}
                    placeholder="E.G. FALL 2026 DROP"
                    className="w-full bg-black/60 border border-white/10 rounded p-2 text-white font-mono focus:border-white/30 focus:outline-none uppercase text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[8px] uppercase tracking-wider mb-1 text-white/40">Drop Description</label>
                  <textarea
                    value={quickDropDesc}
                    onChange={(e) => setQuickDropDesc(e.target.value)}
                    placeholder="Milled fleece heavyweight activewear drop..."
                    rows={2}
                    className="w-full bg-black/60 border border-white/10 rounded p-2 text-white font-mono focus:border-white/30 focus:outline-none text-xs resize-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickAddDrop(false)}
                    className="px-4 py-2 rounded text-[9px] uppercase tracking-widest text-white/40 hover:text-white bg-white/5 hover:bg-white/10 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded text-[9px] uppercase tracking-widest bg-white hover:bg-neutral-200 text-black transition cursor-pointer font-bold"
                  >
                    Launch
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
