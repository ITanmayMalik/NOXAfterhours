export const SHIPPING_FIRST_PRODUCT_CAD = 15;
export const SHIPPING_DUPLICATE_ITEM_CAD = 5;
export const INTERNATIONAL_SHIPPING_FIRST_PRODUCT_CAD = 20;
export const INTERNATIONAL_SHIPPING_DUPLICATE_ITEM_CAD = 7.5;

type ShippingItem = {
  product?: { id?: string };
  productId?: string;
  quantity?: number;
};

export function getShippingTotal(items: ShippingItem[]) {
  return getShippingTotalForCountry(items);
}

export function isCanadaOrUsShippingCountry(country?: string) {
  const normalized = String(country || '').trim().toLowerCase();
  return !normalized || ['canada', 'ca', 'united states', 'united states of america', 'usa', 'us', 'u.s.', 'u.s.a.'].includes(normalized);
}

export function getShippingRateForCountry(country?: string) {
  return isCanadaOrUsShippingCountry(country)
    ? { firstProduct: SHIPPING_FIRST_PRODUCT_CAD, duplicateItem: SHIPPING_DUPLICATE_ITEM_CAD }
    : { firstProduct: INTERNATIONAL_SHIPPING_FIRST_PRODUCT_CAD, duplicateItem: INTERNATIONAL_SHIPPING_DUPLICATE_ITEM_CAD };
}

export function getShippingTotalForCountry(items: ShippingItem[], country?: string) {
  const byProduct = new Map<string, number>();
  const rate = getShippingRateForCountry(country);

  for (const item of items || []) {
    const productId = String(item.productId || item.product?.id || '').trim();
    const quantity = Math.max(0, Number(item.quantity || 0));
    if (!productId || quantity <= 0) continue;
    byProduct.set(productId, (byProduct.get(productId) || 0) + quantity);
  }

  let total = 0;
  byProduct.forEach((quantity) => {
    total += rate.firstProduct;
    total += Math.max(0, quantity - 1) * rate.duplicateItem;
  });

  return total;
}

export const SHIPPING_RATE_LABEL = 'Initial product fee plus duplicate item fee. Final rate depends on shipping country.';
