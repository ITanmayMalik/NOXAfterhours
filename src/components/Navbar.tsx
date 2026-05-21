import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Menu, X, ShoppingBag, ChevronDown, User } from 'lucide-react';
import { Category, Collection } from '../types';
import { navigateTo } from '../lib/navigation';

interface NavbarProps {
  currentView: string;
  setView: (view: string) => void;
  categories: Category[];
  collections: Collection[];
  cartCount: number;
  setCartOpen: (open: boolean) => void;
}

export default function Navbar({
  currentView,
  setView,
  categories,
  collections,
  cartCount,
  setCartOpen
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileShopOpen, setMobileShopOpen] = useState(false);
  const [mobileDropsOpen, setMobileDropsOpen] = useState(false);
  const [hoveredMenu, setHoveredMenu] = useState<'shop' | 'drops' | null>(null);

  const activeCategories = categories.filter(c => c.status === 'active');
  const activeDrops = collections.filter(d => d.status === 'active');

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
    { label: 'Sale', view: 'shop-sale', isSale: true },
    { label: 'Wishlist', view: 'wishlist' },
    { label: 'FAQ', view: 'faq' },
    { label: 'Contact', view: 'contact' },
    { label: 'Account', view: 'account' }
  ];

  const handleLinkClick = (view: string) => {
    if (view === 'home') navigateTo('/');
    else if (view === 'shop') navigateTo('/shop');
    else if (view === 'collections') navigateTo('/collections');
    else if (view === 'faq') navigateTo('/faq');
    else if (view === 'contact') navigateTo('/contact');
    else if (view === 'shop-sale') navigateTo('/shop?sale=true');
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
    setHoveredMenu(null);
  };

  return (
    <header className="sticky top-0 bg-brand-black/90 backdrop-blur-md border-b border-white/5 z-40 px-6 sm:px-12 py-7 transition-all duration-300">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        
        {/* Brand Logo */}
        <button 
          onClick={() => handleLinkClick('home')} 
          className="flex items-center gap-1 cursor-pointer bg-transparent border-0 animate-fade-in"
        >
          <img src="/nox-logo.png" alt="NOX AFTERHOURS." className="h-7 sm:h-[34px] w-auto invert brightness-200" />
        </button>

        {/* Desktop Nav Items */}
        <nav className="hidden lg:flex items-center gap-8 xl:gap-11 relative">
          {navLinks.map((link) => {
            const isActive = currentView === link.view;

            if (link.hasDropdown) {
              const isMenuHovered = hoveredMenu === link.dropdownType;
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
                    onClick={() => handleLinkClick(link.view)}
                    className={`font-mono text-[12px] lg:text-[13px] uppercase tracking-[0.2em] flex items-center gap-1.5 cursor-pointer bg-transparent border-0 ${
                      isShopDropdownActive || isDropsDropdownActive ? 'text-white font-medium' : 'text-white/40 group-hover:text-white/80'
                    }`}
                  >
                    {link.label}
                    <ChevronDown className="h-3.5 w-3.5 transition-transform duration-200 group-hover:rotate-180" />
                  </button>

                  {/* Dropdown Menu */}
                  <AnimatePresence>
                    {isMenuHovered && (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 10 }}
                        transition={{ duration: 0.15 }}
                        className="absolute left-1/2 -translate-x-1/2 top-full pt-2 w-[220px] pointer-events-auto"
                      >
                        <div className="bg-[#0b0b0b] border border-white/10 p-4 rounded shadow-2xl font-mono text-left flex flex-col gap-2.5">
                          {link.dropdownType === 'shop' ? (
                            <>
                              <span className="text-[8px] text-white/30 uppercase tracking-[0.2em] font-bold border-b border-white/5 pb-1 block">Categories</span>
                              {activeCategories.map((cat) => (
                                <button
                                  key={cat.id}
                                  onClick={() => handleLinkClick(`category-${cat.slug}`)}
                                  className="text-[9.5px] uppercase tracking-wider text-white/50 hover:text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0 bg-transparent border-0"
                                >
                                  {cat.name}
                                </button>
                              ))}
                              <div className="border-t border-white/5 mt-1 pt-2">
                                <button
                                  onClick={() => handleLinkClick('shop')}
                                  className="text-[9.5px] uppercase tracking-wider text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0 bg-transparent border-0 font-semibold"
                                >
                                  ALL APPAREL
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              <span className="text-[8px] text-white/30 uppercase tracking-[0.2em] font-bold border-b border-white/5 pb-1 block">Active Drops</span>
                              {activeDrops.map((drop) => (
                                <button
                                  key={drop.id}
                                  onClick={() => handleLinkClick(`drop-${drop.slug}`)}
                                  className="text-[9.5px] uppercase tracking-wider text-white/50 hover:text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0 bg-transparent border-0"
                                >
                                    {drop.name}
                                </button>
                              ))}
                              <div className="border-t border-white/5 mt-1 pt-2">
                                <button
                                  onClick={() => handleLinkClick('collections')}
                                  className="text-[9.5px] uppercase tracking-wider text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0 bg-transparent border-0 font-semibold"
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
                className={`font-mono text-[12px] lg:text-[13px] uppercase tracking-[0.2em] transition-colors relative cursor-pointer pt-1 pb-1 bg-transparent border-0 ${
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
          {/* LOGIN / SIGNUP Option inside navbar */}
          <button
            onClick={() => handleLinkClick('account')}
            className={`hidden sm:flex items-center gap-2 border rounded-full px-5 py-2.5 transition cursor-pointer bg-transparent uppercase font-mono text-[10.5px] lg:text-[11px] tracking-wider font-semibold ${
              currentView === 'account'
                ? 'border-white bg-white/15 text-white'
                : 'border-white/10 hover:border-white/30 hover:bg-white/5 text-white/45 hover:text-white'
            }`}
          >
            <User className="h-4 w-4" />
            <span>ACCOUNT</span>
          </button>

          {/* Cart button */}
          <button
            onClick={() => handleLinkClick('cart')}
            className="group relative flex items-center gap-2 border border-white/10 hover:border-white/30 hover:bg-white/5 rounded-full px-5 py-2.5 transition cursor-pointer bg-transparent text-white"
          >
            <ShoppingBag className="h-4 w-4 group-hover:scale-110 duration-200" />
            <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-wider text-white/45">Cart</span>
            <span className="font-mono text-[11px] lg:text-[11.5px] tracking-wider font-medium">{cartCount}</span>
          </button>

          {/* Mobile Hamburguer Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden h-10 w-10 border border-white/10 rounded-full flex items-center justify-center cursor-pointer hover:bg-white/5 text-white/80"
          >
            {mobileMenuOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
          </button>
        </div>

      </div>

      {/* Mobile Drawer menu */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div 
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3 }}
            className="lg:hidden mt-5 pt-4 border-t border-white/5 font-mono flex flex-col gap-3 text-left"
          >
            {navLinks.map((link) => {
              if (link.dropdownType === 'shop') {
                return (
                  <div key={link.label} className="flex flex-col">
                    <div className="flex items-center justify-between py-1.5 hover:bg-white/5 rounded pr-2">
                      <button
                        onClick={() => handleLinkClick(link.view)}
                        className={`text-[10px] uppercase tracking-wider cursor-pointer pl-2 text-left flex-1 bg-transparent border-0 ${
                          currentView === link.view ? 'text-white font-bold' : 'text-white/50'
                        }`}
                      >
                        {link.label}
                      </button>
                      <button 
                        onClick={() => setMobileShopOpen(!mobileShopOpen)}
                        className="h-6 w-6 rounded border border-white/10 flex items-center justify-center text-white/40 cursor-pointer bg-transparent"
                      >
                        <ChevronDown className={`h-3 w-3 duration-200 ${mobileShopOpen ? 'rotate-180' : ''}`} />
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
                              className="text-[9px] uppercase tracking-wider text-white/40 hover:text-white py-1 cursor-pointer text-left bg-transparent border-0"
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
                    <div className="flex items-center justify-between py-1.5 hover:bg-white/5 rounded pr-2">
                      <button
                        onClick={() => handleLinkClick(link.view)}
                        className={`text-[10px] uppercase tracking-wider cursor-pointer pl-2 text-left flex-1 bg-transparent border-0 ${
                          currentView === link.view ? 'text-white font-bold' : 'text-white/50'
                        }`}
                      >
                        {link.label}
                      </button>
                      <button 
                        onClick={() => setMobileDropsOpen(!mobileDropsOpen)}
                        className="h-6 w-6 rounded border border-white/10 flex items-center justify-center text-white/40 cursor-pointer bg-transparent"
                      >
                        <ChevronDown className={`h-3 w-3 duration-200 ${mobileDropsOpen ? 'rotate-180' : ''}`} />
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
                              className="text-[9px] uppercase tracking-wider text-white/40 hover:text-white py-1 cursor-pointer text-left bg-transparent border-0"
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
                  className={`text-[10px] uppercase tracking-wider py-1.5 cursor-pointer pl-2 w-full text-left rounded hover:bg-white/5 transition duration-150 bg-transparent border-0 ${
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
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
