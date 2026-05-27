import { Product } from '../types';

export function variantKey(size = 'OS', color = 'Default') {
  return `${size || 'OS'}__${color || 'Default'}`;
}

export function getVariantStock(product: Product) {
  return Number(product.inventory || 0);
}

export function getTotalStock(product: Product) {
  return Number(product.inventory || 0);
}

export function isLowStock(product: Product) {
  const stock = getVariantStock(product);
  return stock > 0 && stock <= 3;
}

export function isPreorderProduct(product: Product) {
  return product.stockLabel === 'restock-coming' && (product.isOutOfStock || getTotalStock(product) <= 0);
}
