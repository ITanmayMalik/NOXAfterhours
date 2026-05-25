import { Product } from '../types';

export function variantKey(size = 'OS', color = 'Default') {
  return `${size || 'OS'}__${color || 'Default'}`;
}

export function getVariantStock(product: Product, size?: string, color?: string) {
  const variants = product.variantInventory || {};
  const selectedKey = variantKey(size, color);
  if (Object.prototype.hasOwnProperty.call(variants, selectedKey)) {
    return Number(variants[selectedKey] || 0);
  }
  return Number(product.inventory || 0);
}

export function getTotalStock(product: Product) {
  const values = Object.values(product.variantInventory || {});
  if (values.length > 0) {
    return values.reduce((sum, value) => sum + Number(value || 0), 0);
  }
  return Number(product.inventory || 0);
}

export function isLowStock(product: Product, size?: string, color?: string) {
  const stock = getVariantStock(product, size, color);
  return stock > 0 && stock <= 3;
}
