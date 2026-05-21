import React from 'react';
import { motion } from 'motion/react';
import { Product } from '../types';
import { navigateTo } from '../lib/navigation';
import { Heart } from 'lucide-react';

interface ProductCardProps {
  product: Product;
  onClick: () => void;
  isWishlisted?: boolean;
  onToggleWishlist?: (product: Product) => void;
  key?: string | number;
}

export default function ProductCard({ product, onClick, isWishlisted = false, onToggleWishlist }: ProductCardProps) {
  const mainImage = product.images?.[0] || 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=600&auto=format&fit=crop&q=80';
  const hasSalePrice = product.salePrice > 0 && product.salePrice < product.price;

  // Determine badges to display
  const badges: { text: string; bg: string; textCol: string }[] = [];

  if (product.isOutOfStock || product.inventory <= 0) {
    badges.push({ text: 'OUT OF STOCK', bg: 'bg-zinc-900 border border-white/20', textCol: 'text-white/60' });
  } else {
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
  const productUrl = `/product/${product.id}`;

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
      className="group relative flex flex-col gap-4 cursor-pointer text-left no-underline"
      aria-label={`View ${product.name}`}
    >
      {/* Visual Canvas Wrapper */}
      <div className="relative aspect-[3/4] w-full bg-brand-gray overflow-hidden border border-white/5 rounded">
        <img
          src={mainImage}
          alt={product.name}
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
          referrerPolicy="no-referrer"
        />

        {/* Float tags */}
        <div className="absolute top-3 left-3 flex flex-col gap-1.5 items-start">
          {product.dropName && (
            <span className="bg-black/80 font-sans text-[8px] uppercase tracking-wider py-1 px-2.5 rounded border border-white/5 text-white/90">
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
            className={`absolute bottom-3 right-3 h-9 w-9 rounded-full border flex items-center justify-center transition cursor-pointer ${
              isWishlisted
                ? 'bg-white text-black border-white'
                : 'bg-black/70 text-white/70 border-white/10 hover:text-white hover:border-white/30'
            }`}
            aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          >
            <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
          </button>
        )}

        {/* Float badges */}
        <div className="absolute top-3 right-3 flex flex-col gap-1.5 items-end">
          {badges.map((badge, idx) => (
            <span
              key={idx}
              className={`font-sans text-[7.5px] font-semibold uppercase tracking-[0.15em] py-1 px-2 rounded ${badge.bg} ${badge.textCol}`}
            >
              {badge.text}
            </span>
          ))}
        </div>

        {/* Quick details on hover */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-end justify-center pb-6">
          <span className="font-sans text-[9px] uppercase tracking-widest text-black bg-white px-4 py-2 rounded-full font-bold shadow-lg">
            {(product.isOutOfStock || product.inventory <= 0) ? 'OUT OF STOCK' : 'VIEW DETAILS'}
          </span>
        </div>
      </div>

      {/* Narrative block */}
      <div className="flex flex-col gap-1 px-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-sans tracking-widest text-white/30 uppercase">
            {product.categoryName}
          </span>
          {product.sku && (
            <span className="font-sans text-[8.5px] text-white/25">
              Ref: {product.sku}
            </span>
          )}
        </div>

        <div className="flex justify-between items-start gap-4 mt-0.5">
          <span className="font-display font-medium text-xs uppercase tracking-wider group-hover:underline text-white/90 leading-tight">
            {product.name}
          </span>
          <div className="flex flex-col items-end shrink-0 font-sans text-xs text-white">
            {hasSalePrice ? (
              <>
                <span className="text-red-400 font-semibold">${product.salePrice}</span>
                <span className="text-[9.5px] text-white/30 line-through">${product.price}</span>
              </>
            ) : (
              <span>${product.price}</span>
            )}
          </div>
        </div>
      </div>
    </motion.a>
  );
}
