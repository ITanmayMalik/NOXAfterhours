export const SHIPPING_FIRST_PRODUCT_CAD = 15;
export const SHIPPING_DUPLICATE_ITEM_CAD = 5;

type ShippingItem = {
  product?: { id?: string };
  productId?: string;
  quantity?: number;
};

export function getShippingTotal(items: ShippingItem[]) {
  const byProduct = new Map<string, number>();

  for (const item of items || []) {
    const productId = String(item.productId || item.product?.id || '').trim();
    const quantity = Math.max(0, Number(item.quantity || 0));
    if (!productId || quantity <= 0) continue;
    byProduct.set(productId, (byProduct.get(productId) || 0) + quantity);
  }

  let total = 0;
  byProduct.forEach((quantity) => {
    total += SHIPPING_FIRST_PRODUCT_CAD;
    total += Math.max(0, quantity - 1) * SHIPPING_DUPLICATE_ITEM_CAD;
  });

  return total;
}

export const SHIPPING_RATE_LABEL = '$15 CAD per product + $5 per duplicate item';
