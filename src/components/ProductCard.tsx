import React from 'react';
import { motion } from 'motion/react';
import { Product } from '../types';
import { navigateTo } from '../lib/navigation';
import { Eye, Heart, ShoppingBag } from 'lucide-react';
import { useCurrency } from '../lib/currency';
import { getTotalStock, isPreorderProduct } from '../lib/productVariants';

interface ProductCardProps {
  product: Product;
  onClick: () => void;
  isWishlisted?: boolean;
  isRecentlyViewed?: boolean;
  onToggleWishlist?: (product: Product) => void;
  onQuickAdd?: (product: Product) => void;
  onQuickView?: (product: Product) => void;
  key?: string | number;
}

export default function ProductCard({ product, onClick, isWishlisted = false, isRecentlyViewed = false, onToggleWishlist, onQuickAdd, onQuickView }: ProductCardProps) {
  const mainImage = product.images?.[0] || 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600&auto=format&fit=crop&q=80';
  const hasSalePrice = product.salePrice > 0 && product.salePrice < product.price;
  const { formatCurrency } = useCurrency();
  const totalStock = getTotalStock(product);
  const isPreorder = isPreorderProduct(product);

  // Determine badges to display
  const badges: { text: string; bg: string; textCol: string }[] = [];

  if (isPreorder) {
    badges.push({ text: 'PREORDER', bg: 'bg-[#d6cbbc] border border-[#d6cbbc]', textCol: 'text-black' });
  } else if (product.isOutOfStock || totalStock <= 0 || product.stockLabel === 'sold-out') {
    badges.push({ text: 'OUT OF STOCK', bg: 'bg-zinc-900 border border-white/20', textCol: 'text-white/60' });
  } else {
    if (totalStock <= 3) {
      badges.push({ text: `ONLY ${totalStock} LEFT`, bg: 'bg-[#d6cbbc]', textCol: 'text-black' });
    }
    if (product.stockLabel === 'limited-drop') {
      badges.push({ text: 'LIMITED DROP', bg: 'bg-black/80 border border-white/20', textCol: 'text-white' });
    }
    if (product.stockLabel === 'restock-coming') {
      badges.push({ text: 'RESTOCK COMING', bg: 'bg-blue-950/70 border border-blue-400/20', textCol: 'text-blue-200' });
    }
    if (product.isFinalSale) {
      badges.push({ text: 'FINAL SALE', bg: 'bg-red-950/80 border border-red-500/20', textCol: 'text-red-400' });
    }
    if (product.isSale || hasSalePrice) {
      badges.push({ text: 'SALE', bg: 'bg-amber-600', textCol: 'text-white' });
    }
    if (product.isNewArrival) {
      badges.push({ text: 'NEW ARRIVAL', bg: 'bg-[#121212] border border-white/10', textCol: 'text-white' });
    }
    if (product.isFeatured) {
      badges.push({ text: 'FEATURED', bg: 'bg-white', textCol: 'text-black' });
    }
  }

  // Use canonical /product/:id URL so Googlebot can crawl every product page
  const productUrl = `/product/${product.slug || product.id}`;

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    navigateTo(productUrl);
    onClick();
  };

  return (
    <motion.a
      href={productUrl}
      onClick={handleClick}
      initial={{ opacity: 0, y: 15 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      className="group relative flex flex-col gap-3 sm:gap-5 cursor-pointer text-left no-underline min-w-0"
      aria-label={`View ${product.name}`}
    >
      {/* Visual Canvas Wrapper */}
      <div className="relative aspect-[4/5] w-full bg-transparent overflow-hidden border border-white/5 rounded">
        <img
          src={mainImage}
          alt={product.name}
          className="h-full w-full object-contain p-1.5 sm:p-4 transition-opacity duration-300"
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
        />

        {/* Float tags */}
        <div className="absolute top-2 sm:top-3 left-2 sm:left-3 right-10 sm:right-14 flex flex-col gap-1.5 items-start">
          {isRecentlyViewed && (
            <span className="max-w-full bg-white text-black font-sans text-[7px] sm:text-[8px] uppercase tracking-wider py-1 px-2 rounded font-bold">
              Recently viewed
            </span>
          )}
          {product.dropName && (
            <span className="max-w-full bg-black/80 font-sans text-[8px] sm:text-[10px] uppercase tracking-wider py-1 px-2 sm:py-1.5 sm:px-3 rounded border border-white/5 text-white/90 break-words">
              DROP: {product.dropName}
            </span>
          )}
        </div>

        {onToggleWishlist && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleWishlist(product);
            }}
            className={`absolute bottom-2 sm:bottom-3 right-2 sm:right-3 h-8 w-8 sm:h-9 sm:w-9 rounded-full border flex items-center justify-center transition cursor-pointer ${
              isWishlisted
                ? 'bg-white text-black border-white'
                : 'bg-black/70 text-white/70 border-white/10 hover:text-white hover:border-white/30'
            }`}
            aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          >
            <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
          </button>
        )}

        {(onQuickAdd || onQuickView) && (
          <div className="absolute bottom-2 sm:bottom-3 left-2 sm:left-3 flex gap-1.5">
            {onQuickView && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onQuickView(product);
                }}
                className="h-8 w-8 sm:h-9 sm:w-9 rounded-full border bg-black/70 text-white/75 border-white/10 hover:text-white hover:border-white/30 flex items-center justify-center transition cursor-pointer"
                aria-label={`Quick view ${product.name}`}
                title="Quick view"
              >
                <Eye className="h-4 w-4" />
              </button>
            )}
            {onQuickAdd && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onQuickAdd(product);
                }}
                className="h-8 w-8 sm:h-9 sm:w-9 rounded-full border bg-white text-black border-white hover:bg-neutral-200 flex items-center justify-center transition cursor-pointer"
                aria-label={`Quick add ${product.name}`}
                title="Quick add"
              >
                <ShoppingBag className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Float badges */}
        <div className="absolute top-2 sm:top-3 right-2 sm:right-3 left-2 sm:left-3 flex flex-col gap-1.5 items-end pointer-events-none">
          {badges.map((badge, idx) => (
            <span
              key={idx}
            className={`max-w-[70%] sm:max-w-[62%] text-right font-sans text-[7px] sm:text-[9px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.15em] py-1 px-1.5 sm:py-1.5 sm:px-2.5 rounded break-words ${badge.bg} ${badge.textCol}`}
            >
              {badge.text}
            </span>
          ))}
        </div>

      </div>

      {/* Narrative block */}
      <div className="flex flex-col gap-1.5 sm:gap-2 px-0 sm:px-1 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <span className="min-w-0 text-[9px] sm:text-[12px] font-sans tracking-widest text-white/35 uppercase break-words">
            {product.categoryName}
          </span>
          {product.sku && (
            <span className="min-w-0 font-sans text-[8px] sm:text-[10px] text-white/30 break-words">
              Ref: {product.sku}
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-2 sm:gap-4 mt-0.5">
          <span className="min-w-0 font-display font-medium text-sm sm:text-lg uppercase tracking-wider group-hover:underline text-white/90 leading-tight break-words">
            {product.name}
          </span>
          <div className="flex flex-row sm:flex-col items-baseline sm:items-end gap-2 sm:gap-0 shrink-0 font-sans text-sm sm:text-lg text-white">
            {hasSalePrice ? (
              <>
                <span className="text-red-400 font-semibold">{formatCurrency(product.salePrice, { showCadNote: true })}</span>
                <span className="text-[12px] text-white/35 line-through">{formatCurrency(product.price)}</span>
              </>
            ) : (
              <span>{formatCurrency(product.price, { showCadNote: true })}</span>
            )}
          </div>
        </div>
      </div>
    </motion.a>
  );
}
