export const CART_MINIMUM_EGP = 150;

// Compare whole piastres so floating-point totals at the threshold stay eligible.
export function remainingForOrder(subtotal: number): number {
  const piastres = Number.isFinite(subtotal) ? Math.max(0, Math.round(subtotal * 100)) : 0;
  return Math.max(0, CART_MINIMUM_EGP * 100 - piastres) / 100;
}

export function minimumMessage(remaining: number): string {
  return `أضف منتجات بقيمة ${remaining.toFixed(2)} ج.م لتبدأ الطلب`;
}
