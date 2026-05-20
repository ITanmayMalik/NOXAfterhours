import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Menu, X, ShoppingBag, ChevronDown } from 'lucide-react';
import { Category, Collection } from '../types';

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
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);

  const activeCategories = categories.filter(c => c.status === 'active');
  const activeDrops = collections.filter(d => d.status === 'active');

  const navLinks = [
    { label: 'Home', view: 'home' },
    { label: 'Shop', view: 'shop', badge: null, hasMega: true },
    { label: 'Drops / Collections', view: 'collections' },
    { label: 'Hoodies', view: 'category-hoodies' },
    { label: 'T-Shirts', view: 'category-t-shirts' },
    { label: 'Pants', view: 'category-pants' },
    { label: 'Activewear', view: 'category-activewear' },
    { label: 'Sale', view: 'shop-sale', isSale: true },
    { label: 'About', view: 'about' },
    { label: 'Contact', view: 'contact' }
  ];

  const handleLinkClick = (view: string) => {
    setView(view);
    setMobileMenuOpen(false);
    setMegaMenuOpen(false);
  };

  return (
    <header className="sticky top-0 bg-brand-black/90 backdrop-blur-md border-b border-white/5 z-40 px-6 sm:px-12 py-5">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        
        {/* Brand Logo */}
        <button 
          onClick={() => handleLinkClick('home')} 
          className="flex items-center gap-1 cursor-pointer bg-transparent border-0"
        >
          <img src="/nox-logo.png" alt="NOX AFTERHOURS." className="h-6 sm:h-7 w-auto invert brightness-200" />
        </button>

        {/* Desktop Nav Items */}
        <nav className="hidden lg:flex items-center gap-6 xl:gap-8 relative">
          {navLinks.map((link) => {
            const isActive = currentView === link.view;
            if (link.hasMega) {
              return (
                <div 
                  key={link.label}
                  className="relative group py-2"
                  onMouseEnter={() => setMegaMenuOpen(true)}
                  onMouseLeave={() => setMegaMenuOpen(false)}
                >
                  <button
                    onClick={() => handleLinkClick('shop')}
                    className={`font-mono text-[10px] uppercase tracking-[0.2em] flex items-center gap-1 cursor-pointer ${
                      currentView.startsWith('shop') || currentView === 'shop' ? 'text-white' : 'text-white/40 group-hover:text-white/80'
                    }`}
                  >
                    {link.label}
                    <ChevronDown className="h-3 w-3 transition-transform duration-200 group-hover:rotate-180" />
                  </button>

                  {/* Mega Menu Dropdown */}
                  <AnimatePresence>
                    {megaMenuOpen && (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 10 }}
                        transition={{ duration: 0.2 }}
                        className="absolute left-1/2 -translate-x-[40%] top-full pt-4 w-[600px] pointer-events-auto"
                      >
                        <div className="bg-[#0b0b0b] border border-white/10 p-8 rounded shadow-2xl grid grid-cols-3 gap-6 font-mono text-left">
                          
                          {/* Categories column */}
                          <div className="flex flex-col gap-3">
                            <h4 className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-semibold border-b border-white/5 pb-2">CATEGORIES</h4>
                            <div className="flex flex-col gap-2">
                              {activeCategories.slice(0, 5).map((cat) => (
                                <button
                                  key={cat.id}
                                  onClick={() => handleLinkClick(`category-${cat.slug}`)}
                                  className="text-[9.5px] uppercase tracking-wider text-white/50 hover:text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0"
                                >
                                  {cat.name}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Collections column */}
                          <div className="flex flex-col gap-3">
                            <h4 className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-semibold border-b border-white/5 pb-2">DROPS / SERIES</h4>
                            <div className="flex flex-col gap-2">
                              {activeDrops.length === 0 ? (
                                <span className="text-[9px] text-white/20 italic">No Drops available</span>
                              ) : (
                                activeDrops.slice(0, 5).map((drop) => (
                                  <button
                                    key={drop.id}
                                    onClick={() => handleLinkClick(`drop-${drop.slug}`)}
                                    className="text-[9.5px] uppercase tracking-wider text-white/50 hover:text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0"
                                  >
                                    {drop.name}
                                  </button>
                                ))
                              )}
                            </div>
                          </div>

                          {/* Quick links & Sales column */}
                          <div className="flex flex-col gap-3">
                            <h4 className="text-[10px] text-white/30 uppercase tracking-[0.2em] font-semibold border-b border-white/5 pb-2">DIRECTIVES</h4>
                            <div className="flex flex-col gap-2">
                              <button
                                onClick={() => handleLinkClick('shop-sale')}
                                className="text-[9.5px] uppercase tracking-wider text-red-500 hover:text-red-400 font-bold hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0"
                              >
                                EXCLUSIVE SALE
                              </button>
                              <button
                                onClick={() => handleLinkClick('shop')}
                                className="text-[9.5px] uppercase tracking-wider text-white/50 hover:text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0"
                              >
                                ALL APPAREL
                              </button>
                              <button
                                onClick={() => handleLinkClick('collections')}
                                className="text-[9.5px] uppercase tracking-wider text-white/50 hover:text-white hover:translate-x-1 duration-150 cursor-pointer text-left w-full pl-0"
                              >
                                PAST Drops ARCHIVES
                              </button>
                            </div>
                          </div>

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
                className={`font-mono text-[10px] uppercase tracking-[0.2em] transition-colors relative cursor-pointer pt-1 pb-1 ${
                  isActive 
                    ? 'text-white border-b border-white font-medium' 
                    : link.isSale 
                    ? 'text-red-500 hover:text-red-400 font-semibold' 
                    : 'text-white/40 hover:text-white'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Action Controls */}
        <div className="flex items-center gap-4">
          <button
            onClick={() => setCartOpen(true)}
            className="group relative flex items-center gap-2 border border-white/10 hover:border-white/30 hover:bg-white/5 rounded-full px-4 py-2 transition cursor-pointer"
          >
            <ShoppingBag className="h-3.5 w-3.5 group-hover:scale-110 duration-200" />
            <span className="font-mono text-[10px] tracking-wider font-medium">{cartCount}</span>
          </button>

          {/* Mobile Hamburguer Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden h-9 w-9 border border-white/10 rounded-full flex items-center justify-center cursor-pointer hover:bg-white/5 text-white/80"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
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
            {navLinks.map((link) => (
              <button
                key={link.label}
                onClick={() => handleLinkClick(link.view)}
                className={`text-[10px] uppercase tracking-wider py-1.5 cursor-pointer pl-2 w-full text-left rounded hover:bg-white/5 transition duration-150 ${
                  currentView === link.view 
                    ? 'text-white font-bold bg-white/5 pl-4' 
                    : link.isSale 
                    ? 'text-red-500 font-semibold' 
                    : 'text-white/50 hover:text-white'
                }`}
              >
                {link.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
