import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShoppingBag, X, Plus, Minus, Trash, AlertCircle } from 'lucide-react';
import { Product } from '../types';
import { useCurrency } from '../lib/currency';
import { isPreorderProduct } from '../lib/productVariants';
import { getShippingTotal } from '../lib/shipping';

export interface CartItem {
  product: Product;
  size: string;
  color: string;
  quantity: number;
}

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  onCheckout: () => void;
  onViewCart: () => void;
  wishlistProducts?: Product[];
  onAddWishlistItem?: (product: Product) => void;
  onOpenProduct?: (product: Product) => void;
}

export default function CartDrawer({
  isOpen,
  onClose,
  cart,
  setCart,
  onCheckout,
  onViewCart,
  wishlistProducts = [],
  onAddWishlistItem,
  onOpenProduct
}: CartDrawerProps) {
  const { currency, formatCurrency } = useCurrency();

  const saveCart = (newCart: CartItem[]) => {
    setCart(newCart);
    localStorage.setItem('nox_cart_list', JSON.stringify(newCart));
  };

  const updateQuantity = (idx: number, delta: number) => {
    const copy = [...cart];
    const item = copy[idx];
    const newQty = item.quantity + delta;

    if (newQty <= 0) {
      copy.splice(idx, 1);
    } else {
      // Enforce product limits: prevent quantity above available database inventory!
      const maxStock = Math.min(isPreorderProduct(item.product) ? 10 : item.product.inventory ?? 99, 10);
      const productQtyWithoutLine = copy.reduce((total, cartItem, index) => (
        index === idx || cartItem.product.id !== item.product.id ? total : total + Number(cartItem.quantity || 0)
      ), 0);
      if (newQty > maxStock || productQtyWithoutLine + newQty > 10) {
        // Prevent increment!
        return;
      }
      item.quantity = newQty;
    }
    saveCart(copy);
  };

  const removeItem = (idx: number) => {
    const copy = [...cart];
    copy.splice(idx, 1);
    saveCart(copy);
  };

  const getSubtotal = () => {
    return cart.reduce((acc, item) => {
      const price = item.product.salePrice > 0 && item.product.salePrice < item.product.price
        ? item.product.salePrice
        : item.product.price;
      return acc + price * item.quantity;
    }, 0);
  };

  const hasPreorderItems = cart.some(item => isPreorderProduct(item.product));

  // Check if cart contains any out-of-stock products that cannot be preordered
  const hasOutOfStockItems = cart.some(
    item => !isPreorderProduct(item.product) && (item.product.isOutOfStock || (item.product.inventory <= 0))
  );

  // Check if cart contains quantities exceeding current inventory due to background changes
  const hasExceededInventoryItems = cart.some(
    item => !isPreorderProduct(item.product) && item.quantity > (item.product.inventory ?? 0)
  );

  const subtotal = getSubtotal();
  const shippingTotal = getShippingTotal(cart);
  const checkoutDisabled = cart.length === 0 || hasOutOfStockItems || hasExceededInventoryItems;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden">
          {/* Backdrop screen filter */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.7 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/80"
          />

          <div className="absolute inset-y-0 right-0 max-w-full flex overflow-hidden">
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 26, stiffness: 220 }}
              className="w-[100dvw] max-w-md bg-brand-gray border-l border-white/10 backdrop-blur-xl flex flex-col justify-between h-full shadow-2xl relative text-white"
            >
              {/* Header */}
              <div className="px-6 py-5 border-b border-white/5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="h-4 w-4" />
                  <span className="font-mono text-xs uppercase tracking-widest text-white/80">YOUR CART</span>
                </div>
                <button
                  onClick={onClose}
                  className="h-8 w-8 rounded-full bg-black/40 hover:bg-black/80 border border-white/10 flex items-center justify-center cursor-pointer text-white/60 transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Items List */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                
                {/* Out Of Stock warning card */}
                {hasOutOfStockItems && (
                  <div className="bg-red-950/20 border border-red-500/20 p-4 rounded flex items-start gap-2 text-xs font-mono text-red-400">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold uppercase tracking-wider">Out of Stock Warning</p>
                      <p className="text-[11px] text-red-400/75 mt-1">Some items in your cart became unavailable. Please remove them before proceeding to checkout.</p>
                    </div>
                  </div>
                )}

                {hasExceededInventoryItems && !hasOutOfStockItems && (
                  <div className="bg-amber-950/20 border border-amber-500/20 p-4 rounded flex items-start gap-2 text-xs font-mono text-amber-500">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold uppercase tracking-wider">Inventory Overdraft</p>
                      <p className="text-[11px] text-amber-500/75 mt-1">Your requested quantities exceed standard inventory holdings. Please adjust quantities to continue.</p>
                    </div>
                  </div>
                )}

                {hasPreorderItems && (
                  <div className="bg-[#d6cbbc]/10 border border-[#d6cbbc]/25 p-4 rounded flex items-start gap-2 text-xs font-mono text-[#d6cbbc]">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold uppercase tracking-wider">Preorder Items</p>
                      <p className="text-[11px] text-[#d6cbbc]/75 mt-1">Some items are preorder. We'll email you when they're back in stock and being delivered.</p>
                    </div>
                  </div>
                )}

                {cart.length === 0 ? (
                  <div className="h-[60%] flex flex-col items-center justify-center text-center gap-3">
                    <ShoppingBag className="h-10 w-10 text-white/10 stroke-[1]" />
                    <p className="font-mono text-[10px] tracking-widest text-white/30 uppercase">YOUR CART IS EMPTY</p>
                  </div>
                ) : (
                  cart.map((item, idx) => {
                    const isPreorder = isPreorderProduct(item.product);
                    const isItemOOS = !isPreorder && (item.product.isOutOfStock || (item.product.inventory <= 0));
                    const maxQuantity = Math.min(isPreorder ? 10 : item.product.inventory ?? 99, 10);
                    const productQtyWithoutLine = cart.reduce((total, cartItem, index) => (
                      index === idx || cartItem.product.id !== item.product.id ? total : total + Number(cartItem.quantity || 0)
                    ), 0);
                    const canIncreaseQuantity = item.quantity < maxQuantity && productQtyWithoutLine + item.quantity < 10;
                    const currentPrice = item.product.salePrice > 0 && item.product.salePrice < item.product.price
                      ? item.product.salePrice
                      : item.product.price;

                    return (
                      <div 
                        key={`${item.product.id}-${item.size}-${item.color}`} 
                        className={`flex gap-4 border-b border-white/5 pb-4 last:border-0 last:pb-0 ${isItemOOS ? 'opacity-50' : ''}`}
                      >
                        {/* Image wrapper */}
                        <button
                          type="button"
                          onClick={() => onOpenProduct?.(item.product)}
                          className="h-20 w-16 bg-transparent shrink-0 overflow-hidden rounded border border-white/5 relative cursor-pointer hover:border-white/25 transition"
                          aria-label={`Open ${item.product.name}`}
                        >
                          <img src={item.product.images?.[0]} alt={item.product.name} className="h-full w-full object-contain p-1" />
                          {isItemOOS && (
                            <div className="absolute inset-0 bg-black/70 flex items-center justify-center">
                              <span className="font-mono text-[7.5px] uppercase bg-red-600 px-1 py-0.5 rounded text-white font-bold">OOS</span>
                            </div>
                          )}
                        </button>

                        {/* Text controls */}
                        <div className="flex-1 min-w-0 flex flex-col justify-between gap-3 py-0.5 text-left">
                          <div className="space-y-1">
                            <button
                              type="button"
                              onClick={() => onOpenProduct?.(item.product)}
                              className="block max-w-full text-left font-display font-light text-xs tracking-wide uppercase break-words text-white hover:text-[#d6cbbc] transition cursor-pointer"
                            >
                              {item.product.name}
                            </button>
                            {isPreorder && (
                              <span className="inline-flex w-fit rounded border border-[#d6cbbc]/30 bg-[#d6cbbc]/10 px-2 py-1 font-mono text-[8.5px] uppercase tracking-widest text-[#d6cbbc]">
                                Preorder
                              </span>
                            )}
                            <p className="font-mono text-[10.5px] text-white/40 tracking-wider break-words">
                              SIZE: <span className="text-white/80">{item.size}</span> &nbsp;|&nbsp; COLOR: <span className="text-white/80">{item.color}</span>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            {/* Quantity buttons */}
                            <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded px-2 py-0.5 scale-90 origin-left">
                              <button 
                                onClick={() => updateQuantity(idx, -1)} 
                                className="hover:text-white text-white/40 cursor-pointer"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="font-mono text-xs font-semibold px-1">{item.quantity}</span>
                              <button 
                                onClick={() => updateQuantity(idx, 1)} 
                                disabled={!canIncreaseQuantity || isItemOOS}
                                className="hover:not-disabled:text-white disabled:opacity-25 text-white/40 cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>

                            <div className="flex gap-2.5 items-center min-w-0">
                              <button 
                                onClick={() => removeItem(idx)} 
                                className="text-white/30 hover:text-red-500 cursor-pointer duration-150"
                              >
                                <Trash className="h-3.5 w-3.5" />
                              </button>
                              <span className="font-mono text-[12px] text-white/90 font-medium break-words">
                                {formatCurrency(currentPrice * item.quantity, { showCadNote: true })}
                              </span>
                            </div>
                          </div>
                        </div>

                      </div>
                    );
                  })
                )}

                {wishlistProducts.length > 0 && (
                  <div className="pt-4 border-t border-white/10 space-y-4">
                    <div>
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.25em] text-white/30 block">Wishlist</span>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-white/50 mt-1">Saved pieces ready to move into cart.</p>
                    </div>

                    <div className="space-y-3">
                      {wishlistProducts.slice(0, 4).map((product) => (
                        <div key={product.id} className="flex gap-3 items-center border border-white/5 bg-black/20 rounded p-2">
                          <div className="h-14 w-11 bg-transparent shrink-0 overflow-hidden rounded border border-white/5">
                            <img src={product.images?.[0]} alt={product.name} className="h-full w-full object-contain p-1" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <span className="font-display text-[11px] uppercase text-white/80 truncate block">{product.name}</span>
                            <span className="font-mono text-[9.5px] text-white/35">{formatCurrency(product.salePrice > 0 && product.salePrice < product.price ? product.salePrice : product.price, { showCadNote: true })}</span>
                          </div>
                          <button
                            type="button"
                            disabled={!isPreorderProduct(product) && (product.isOutOfStock || product.inventory <= 0)}
                            onClick={() => onAddWishlistItem?.(product)}
                            className="shrink-0 px-3 py-2 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 border border-white/10 text-white font-mono text-[9px] uppercase tracking-widest cursor-pointer disabled:cursor-not-allowed"
                          >
                            Select
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Total metrics */}
              {cart.length > 0 && (
                <div className="bg-black/60 border-t border-white/10 p-6 space-y-4">
                  <div className="space-y-2 font-mono text-[10.5px] uppercase tracking-widest text-white/40">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span>SUBTOTAL ({currency})</span>
                      <span className="text-white/90 font-semibold">{formatCurrency(subtotal, { showCadNote: true })}</span>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2">
                      <span>ESTIMATED SHIPPING</span>
                      <span className="text-white/90">{formatCurrency(shippingTotal, { showCadNote: true })}</span>
                    </div>
                    <p className="text-[9px] leading-relaxed text-white/25">
                      Shipping is $15 CAD per product, plus $5 CAD for each duplicate item.
                    </p>
                    <div className="flex flex-wrap justify-between gap-2 text-xs text-white tracking-[0.15em] pt-2 border-t border-white/5">
                      <span>ESTIMATED TOTAL</span>
                      <span className="font-display font-semibold text-sm text-white">
                        {formatCurrency(subtotal + shippingTotal, { showCadNote: true })}
                      </span>
                    </div>
                    {currency !== 'CAD' && (
                      <p className="text-[9px] text-white/25 leading-relaxed">
                        Display prices are estimates. Checkout is charged in CAD.
                      </p>
                    )}
                  </div>

                  <button
                    onClick={onViewCart}
                    className="w-full bg-white/5 hover:bg-white/10 border border-white/10 text-white py-3 rounded font-mono text-[10.5px] tracking-[0.2em] uppercase flex items-center justify-center gap-2 cursor-pointer transition duration-200"
                  >
                    VIEW FULL CART
                  </button>

                  <button
                    disabled={checkoutDisabled}
                    onClick={onCheckout}
                    className="w-full bg-white hover:bg-neutral-200 disabled:bg-white/5 disabled:hover:bg-white/5 border-0 text-black disabled:text-white/20 py-3.5 rounded font-mono text-[11px] tracking-[0.2em] uppercase flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition duration-200"
                  >
                    PROCEED TO CHECKOUT
                  </button>
                </div>
              )}

            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
