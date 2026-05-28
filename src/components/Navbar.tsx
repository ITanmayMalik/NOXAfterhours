import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Menu, X, ShoppingBag, ChevronDown, User, Search, Heart } from 'lucide-react';
import { Category, Collection } from '../types';
import { navigateTo } from '../lib/navigation';
import { SUPPORTED_CURRENCIES, useCurrency, type DisplayCurrency } from '../lib/currency';

interface NavbarProps {
  currentView: string;
  categories: Category[];
  collections: Collection[];
  cartCount: number;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
}

export default function Navbar({
  currentView,
  categories,
  collections,
  cartCount,
  searchQuery,
  setSearchQuery
}: NavbarProps) {
  const headerRef = useRef<HTMLElement | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileShopOpen, setMobileShopOpen] = useState(false);
  const [mobileDropsOpen, setMobileDropsOpen] = useState(false);
  const [hoveredMenu, setHoveredMenu] = useState<'shop' | 'drops' | null>(null);
  const [openDesktopMenu, setOpenDesktopMenu] = useState<'shop' | 'drops' | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const { currency, setCurrency, rates, ratesLoading } = useCurrency();

  const getPrioritySortValue = (item: { sortOrder?: number; priority?: number; displayOrder?: number; createdAt?: any }) => {
    const value = item.sortOrder ?? item.priority ?? item.displayOrder;
    return Number.isFinite(Number(value)) ? Number(value) : Number.MAX_SAFE_INTEGER;
  };

  const sortByPriority = <T extends { name?: string; sortOrder?: number; priority?: number; displayOrder?: number; createdAt?: any }>(items: T[]) =>
    [...items].sort((a, b) => {
      const priorityDiff = getPrioritySortValue(a) - getPrioritySortValue(b);
      if (priorityDiff !== 0) return priorityDiff;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

  const activeCategories = sortByPriority(categories.filter(c => c.status === 'active'));
  const activeDrops = sortByPriority(collections.filter(d => d.status === 'active'));

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && headerRef.current && !headerRef.current.contains(target)) {
        setMobileMenuOpen(false);
        setMobileShopOpen(false);
        setMobileDropsOpen(false);
      }
    };

    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.removeEventListener('pointerdown', closeOnOutsideClick);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!openDesktopMenu) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && headerRef.current && !headerRef.current.contains(target)) {
        setOpenDesktopMenu(null);
      }
    };

    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [openDesktopMenu]);

  interface NavLink {
    label: string;
    view: string;
    hasDropdown?: boolean;
    dropdownType?: 'shop' | 'drops';
    isSale?: boolean;
  }

  const navLinks: NavLink[] = [
    { label: 'Home', view: 'home' },
    { label: 'Shop', view: 'shop', hasDropdown: true, dropdownType: 'shop' },
    { label: 'Drops', view: 'collections', hasDropdown: true, dropdownType: 'drops' },
    { label: 'Gift Cards', view: 'gift-cards' },
    { label: 'Sale', view: 'shop-sale', isSale: true },
    { label: 'Contact', view: 'contact' }
  ];

  const handleLinkClick = (view: string) => {
    if (view === 'home') navigateTo('/');
    else if (view === 'shop') navigateTo('/shop');
    else if (view === 'collections') navigateTo('/collections');
    else if (view === 'gift-cards') navigateTo('/gift-cards');
    else if (view === 'contact') navigateTo('/contact');
    else if (view === 'shop-sale') navigateTo('/sale');
    else if (view === 'account') navigateTo('/account');
    else if (view === 'cart') navigateTo('/cart');
    else if (view === 'wishlist') navigateTo('/wishlist');
    else if (view.startsWith('category-')) {
      navigateTo(`/category/${view.replace('category-', '')}`);
    } else if (view.startsWith('drop-')) {
      navigateTo(`/collections/${view.replace('drop-', '')}`);
    } else {
      navigateTo('/');
    }
    setMobileMenuOpen(false);
    setMobileShopOpen(false);
    setMobileDropsOpen(false);
    setHoveredMenu(null);
    setOpenDesktopMenu(null);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (value.trim() && currentView !== 'shop') {
      navigateTo('/shop');
    }
  };

  return (
    <header ref={headerRef} className="sticky top-0 bg-brand-black border-b border-white/5 z-40 px-6 sm:px-12 py-4 sm:py-5 lg:py-5 transition-all duration-300 relative">
      <div className="relative z-20 max-w-[1500px] mx-auto flex items-center justify-between">
        
        {/* Brand Logo */}
        <button 
          onClick={() => handleLinkClick('home')} 
          className="flex items-center gap-1 cursor-pointer bg-transparent border-0 animate-fade-in"
        >
          <img src="/nox-logo-small.png" alt="NOX AFTERHOURS." className="h-12 lg:h-14 w-auto nox-logo-on-dark" width="420" height="175" fetchPriority="high" decoding="async" />
        </button>

        {/* Desktop Nav Items */}
        <nav className="hidden xl:flex items-center gap-5 relative translate-x-16">
          {navLinks.map((link) => {
            const isActive = currentView === link.view;
            const tightenAfterDrops = ['gift-cards', 'shop-sale', 'contact'].includes(link.view);
            if (link.hasDropdown) {
              const isMenuOpen = hoveredMenu === link.dropdownType || openDesktopMenu === link.dropdownType;
              const isShopDropdownActive = link.dropdownType === 'shop' && (currentView === 'shop' || currentView.startsWith('category-'));
              const isDropsDropdownActive = link.dropdownType === 'drops' && (currentView === 'collections' || currentView.startsWith('drop-'));

              return (
                <div 
                  key={link.label}
                  className="relative group py-2"
                  onMouseEnter={() => setHoveredMenu(link.dropdownType)}
                  onMouseLeave={() => setHoveredMenu(null)}
                >
                  <button
                    type="button"
                    onClick={() => setOpenDesktopMenu((current) => current === link.dropdownType ? null : link.dropdownType || null)}
                    aria-expanded={isMenuOpen}
                    className={`font-mono text-sm uppercase tracking-[0.18em] flex items-center gap-1.5 cursor-pointer bg-transparent border-0 ${
                      isShopDropdownActive || isDropsDropdownActive ? 'text-white font-medium' : 'text-white/40 group-hover:text-white/80'
                    }`}
                  >
                    {link.label}
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${isMenuOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {/* Dropdown Menu */}
                  <AnimatePresence>
                    {isMenuOpen && (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 10 }}
                        transition={{ duration: 0.15 }}
                        className="absolute left-1/2 -translate-x-1/2 top-full pt-2 w-[280px] pointer-events-auto"
                      >
                        <div className="bg-[#0b0b0b] border border-white/10 p-4 rounded shadow-2xl font-mono text-left flex flex-col gap-3">
                          {link.dropdownType === 'shop' ? (
                            <>
                              <span className="text-xs text-white/30 uppercase tracking-[0.18em] font-bold border-b border-white/5 pb-2 block">Categories</span>
                              {activeCategories.map((cat) => (
                                <button
                                  key={cat.id}
                                  onClick={() => handleLinkClick(`category-${cat.slug}`)}
                                  className="text-sm uppercase tracking-[0.18em] text-white/50 hover:text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0 bg-transparent border-0"
                                >
                                  {cat.name}
                                </button>
                              ))}
                              <div className="border-t border-white/5 mt-1 pt-2">
                                <button
                                  onClick={() => handleLinkClick('shop')}
                                  className="text-sm uppercase tracking-[0.18em] text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0 bg-transparent border-0 font-semibold"
                                >
                                  ALL APPAREL
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              <span className="text-xs text-white/30 uppercase tracking-[0.18em] font-bold border-b border-white/5 pb-2 block">Active Drops</span>
                              {activeDrops.map((drop) => (
                                <button
                                  key={drop.id}
                                  onClick={() => handleLinkClick(`drop-${drop.slug}`)}
                                  className="text-sm uppercase tracking-[0.18em] text-white/50 hover:text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0 bg-transparent border-0"
                                >
                                    {drop.name}
                                </button>
                              ))}
                              <div className="border-t border-white/5 mt-1 pt-2">
                                <button
                                  onClick={() => handleLinkClick('collections')}
                                  className="text-sm uppercase tracking-[0.18em] text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0 bg-transparent border-0 font-semibold"
                                >
                                  ALL DROPS
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            }

            return (
              <button
                key={link.label}
                onClick={() => handleLinkClick(link.view)}
              className={`font-mono text-sm uppercase tracking-[0.18em] transition-colors relative cursor-pointer pt-1 pb-1 bg-transparent border-0 ${tightenAfterDrops ? '-ml-2 xl:-ml-3' : ''} ${
                  isActive 
                    ? 'text-white border-b-2 border-white font-semibold' 
                    : link.isSale 
                    ? 'text-red-500 hover:text-red-400 font-semibold animate-pulse' 
                    : 'text-white/40 hover:text-white'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Action Controls */}
        <div className="flex items-center gap-3 sm:gap-4">
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as DisplayCurrency)}
            className="hidden xl:block h-12 rounded-full bg-black/50 border border-white/10 px-3 text-[11px] font-mono uppercase tracking-[0.16em] text-white/75 cursor-pointer focus:outline-none focus:border-white/30"
            aria-label="Display currency"
            title={ratesLoading ? 'Loading live currency rates' : 'Display currency'}
          >
            {SUPPORTED_CURRENCIES.map((code) => (
              <option key={code} value={code} disabled={code !== 'CAD' && !rates[code]}>{code}</option>
            ))}
          </select>

          <div className={`relative flex items-center transition-all ${searchOpen ? 'w-[150px] sm:w-[240px]' : 'w-10 sm:w-12 xl:w-auto'}`}>
            {searchOpen ? (
              <div className="relative w-full">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-white/45">
                  <Search className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  autoFocus
                  placeholder="Search"
                  className="w-full h-10 sm:h-12 rounded-full bg-black/70 border border-white/15 pl-9 pr-9 text-xs uppercase tracking-wider text-white placeholder-white/35 focus:outline-none focus:border-white/35"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (searchQuery) setSearchQuery('');
                    else setSearchOpen(false);
                  }}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-white/45 hover:text-white cursor-pointer bg-transparent border-0"
                  aria-label={searchQuery ? 'Clear search' : 'Close search'}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="h-10 w-10 sm:h-12 sm:w-12 border border-white/10 hover:border-white/30 hover:bg-white/5 rounded-full flex items-center justify-center cursor-pointer bg-transparent text-white/75 hover:text-white transition"
                aria-label="Open product search"
                title="Search"
              >
                <Search className="h-4.5 w-4.5" />
              </button>
            )}
          </div>

          {/* Wishlist button */}
          <button
            onClick={() => handleLinkClick('wishlist')}
            className={`h-12 w-12 items-center justify-center border rounded-full transition cursor-pointer bg-transparent hidden xl:flex ${
              currentView === 'wishlist'
                ? 'border-white bg-white/15 text-white'
                : 'border-white/10 hover:border-white/30 hover:bg-white/5 text-white/45 hover:text-white'
            }`}
            aria-label="Wishlist"
            title="Wishlist"
          >
            <Heart className={`h-4 w-4 ${currentView === 'wishlist' ? 'fill-current' : ''}`} />
          </button>

          {/* Account button */}
          <button
            onClick={() => handleLinkClick('account')}
            className={`h-12 w-12 items-center justify-center border rounded-full transition cursor-pointer bg-transparent hidden xl:flex ${
              currentView === 'account'
                ? 'border-white bg-white/15 text-white'
                : 'border-white/10 hover:border-white/30 hover:bg-white/5 text-white/45 hover:text-white'
            }`}
            aria-label="Account"
            title="Account"
          >
            <User className="h-4 w-4" />
          </button>

          {/* Cart button */}
          <button
            onClick={() => handleLinkClick('cart')}
            className="group relative h-10 w-10 sm:h-12 sm:w-12 flex items-center justify-center border border-white/10 hover:border-white/30 hover:bg-white/5 rounded-full transition cursor-pointer bg-transparent text-white"
            aria-label={`Cart with ${cartCount} item${cartCount === 1 ? '' : 's'}`}
            title="Cart"
          >
            <ShoppingBag className="h-5 w-5 group-hover:scale-110 duration-200" />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-white text-black font-mono text-[11px] leading-5 text-center font-bold">
                {cartCount}
              </span>
            )}
          </button>

          {/* Mobile Hamburguer Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="xl:hidden h-14 w-14 border border-white/20 rounded-full flex items-center justify-center cursor-pointer hover:bg-white/10 text-white"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

      </div>

      {/* Mobile Drawer menu */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <>
            <motion.button
              type="button"
              aria-label="Close mobile navigation"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => {
                setMobileMenuOpen(false);
                setMobileShopOpen(false);
                setMobileDropsOpen(false);
              }}
              className="fixed inset-0 z-40 cursor-default bg-black/70 backdrop-blur-sm border-0 xl:hidden"
            />
          <motion.div 
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-y-0 right-0 z-50 flex w-[min(88vw,390px)] max-w-full flex-col border-l border-white/10 bg-brand-black shadow-2xl xl:hidden"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
              <button
                type="button"
                onClick={() => handleLinkClick('home')}
                className="bg-transparent border-0 p-0 cursor-pointer"
              >
                <img src="/nox-logo-small.png" alt="NOX AFTERHOURS." className="h-10 w-auto nox-logo-on-dark" width="420" height="175" decoding="async" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setMobileShopOpen(false);
                  setMobileDropsOpen(false);
                }}
                className="h-11 w-11 rounded-full border border-white/15 bg-white/5 text-white/80 flex items-center justify-center cursor-pointer"
                aria-label="Close mobile navigation"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5 font-mono text-left">
              <div className="flex flex-col gap-2.5">
              {navLinks.map((link) => {
                if (link.dropdownType === 'shop') {
                  return (
                    <div key={link.label} className="flex flex-col">
                      <div className="flex items-center justify-between py-2.5 hover:bg-white/5 rounded pr-2">
                      <button
                        onClick={() => handleLinkClick(link.view)}
                        className={`text-sm uppercase tracking-wider cursor-pointer pl-2 text-left flex-1 bg-transparent border-0 ${
                          currentView === link.view ? 'text-white font-bold' : 'text-white/50'
                        }`}
                      >
                        {link.label}
                      </button>
                      <button 
                        onClick={() => setMobileShopOpen(!mobileShopOpen)}
                        className="h-9 w-9 rounded border border-white/15 flex items-center justify-center text-white/70 cursor-pointer bg-transparent"
                      >
                        <ChevronDown className={`h-4 w-4 duration-200 ${mobileShopOpen ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                    <AnimatePresence>
                      {mobileShopOpen && (
                        <motion.div 
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="pl-6 flex flex-col gap-2 border-l border-white/5 ml-3 my-1 overflow-hidden"
                        >
                          {activeCategories.map((cat) => (
                            <button
                              key={cat.id}
                              onClick={() => handleLinkClick(`category-${cat.slug}`)}
                              className="text-xs uppercase tracking-wider text-white/50 hover:text-white py-2 cursor-pointer text-left bg-transparent border-0"
                            >
                              {cat.name}
                            </button>
                          ))}
                        </motion.div>
                      )}
                      </AnimatePresence>
                    </div>
                  );
                }

                if (link.dropdownType === 'drops') {
                  return (
                    <div key={link.label} className="flex flex-col">
                      <div className="flex items-center justify-between py-2.5 hover:bg-white/5 rounded pr-2">
                      <button
                        onClick={() => handleLinkClick(link.view)}
                        className={`text-sm uppercase tracking-wider cursor-pointer pl-2 text-left flex-1 bg-transparent border-0 ${
                          currentView === link.view ? 'text-white font-bold' : 'text-white/50'
                        }`}
                      >
                        {link.label}
                      </button>
                      <button 
                        onClick={() => setMobileDropsOpen(!mobileDropsOpen)}
                        className="h-9 w-9 rounded border border-white/15 flex items-center justify-center text-white/70 cursor-pointer bg-transparent"
                      >
                        <ChevronDown className={`h-4 w-4 duration-200 ${mobileDropsOpen ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                    <AnimatePresence>
                      {mobileDropsOpen && (
                        <motion.div 
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="pl-6 flex flex-col gap-2 border-l border-white/5 ml-3 my-1 overflow-hidden"
                        >
                          {activeDrops.map((drop) => (
                            <button
                              key={drop.id}
                              onClick={() => handleLinkClick(`drop-${drop.slug}`)}
                              className="text-xs uppercase tracking-wider text-white/50 hover:text-white py-2 cursor-pointer text-left bg-transparent border-0"
                            >
                              {drop.name}
                            </button>
                          ))}
                        </motion.div>
                      )}
                      </AnimatePresence>
                    </div>
                  );
                }

                return (
                  <button
                    key={link.label}
                    onClick={() => handleLinkClick(link.view)}
                    className={`text-sm uppercase tracking-wider py-3 cursor-pointer pl-2 w-full text-left rounded hover:bg-white/5 transition duration-150 bg-transparent border-0 ${
                      currentView === link.view 
                        ? 'text-white font-bold bg-white/5 pl-4' 
                        : link.isSale 
                        ? 'text-red-500 font-semibold' 
                        : 'text-white/50 hover:text-white'
                    }`}
                  >
                    {link.label}
                  </button>
                );
              })}
              </div>
            </div>

            <div className="border-t border-white/10 px-5 py-4 space-y-3">
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as DisplayCurrency)}
                className="w-full rounded border border-white/10 bg-white/5 px-3 py-3 text-xs font-mono uppercase tracking-[0.18em] text-white"
                aria-label="Display currency"
              >
                {SUPPORTED_CURRENCIES.map((code) => (
                  <option key={code} value={code} disabled={code !== 'CAD' && !rates[code]}>{code}</option>
                ))}
              </select>
              <div className="grid grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="h-12 rounded border border-white/10 hover:border-white/30 hover:bg-white/5 flex items-center justify-center text-white/70 hover:text-white cursor-pointer bg-transparent"
                aria-label="Open product search"
              >
                <Search className="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                onClick={() => handleLinkClick('wishlist')}
                className={`h-12 rounded border flex items-center justify-center cursor-pointer bg-transparent ${
                  currentView === 'wishlist' ? 'border-white bg-white/15 text-white' : 'border-white/10 text-white/70 hover:border-white/30 hover:bg-white/5 hover:text-white'
                }`}
                aria-label="Wishlist"
              >
                <Heart className={`h-4.5 w-4.5 ${currentView === 'wishlist' ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => handleLinkClick('account')}
                className={`h-12 rounded border flex items-center justify-center cursor-pointer bg-transparent ${
                  currentView === 'account' ? 'border-white bg-white/15 text-white' : 'border-white/10 text-white/70 hover:border-white/30 hover:bg-white/5 hover:text-white'
                }`}
                aria-label="Account"
              >
                <User className="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                onClick={() => handleLinkClick('cart')}
                className="relative h-12 rounded border border-white/10 hover:border-white/30 hover:bg-white/5 flex items-center justify-center text-white/80 hover:text-white cursor-pointer bg-transparent"
                aria-label={`Cart with ${cartCount} item${cartCount === 1 ? '' : 's'}`}
              >
                <ShoppingBag className="h-5 w-5" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-white text-black font-mono text-[11px] leading-5 text-center font-bold">
                    {cartCount}
                  </span>
                )}
              </button>
              </div>
            </div>
          </motion.div>
          </>
        )}
      </AnimatePresence>
    </header>
  );
}
