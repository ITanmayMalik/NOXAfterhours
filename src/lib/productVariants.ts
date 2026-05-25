import { Product } from '../types';

export function variantKey(size = 'OS', color = 'Default') {
  return `${size || 'OS'}__${color || 'Default'}`;
}

export function getVariantStock(product: Product, size?: string, color?: string) {
  return Number(product.inventory || 0);
}

export function getTotalStock(product: Product) {
  return Number(product.inventory || 0);
}

export function isLowStock(product: Product, size?: string, color?: string) {
  const stock = getVariantStock(product, size, color);
  return stock > 0 && stock <= 3;
}
