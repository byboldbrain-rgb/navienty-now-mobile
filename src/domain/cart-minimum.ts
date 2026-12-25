import type { StoreCart } from '../store/global-cart-store';

export const CART_MINIMUM_EGP = 150;

// Compare whole piastres so floating-point totals at the threshold stay eligible.
export function remainingForOrder(subtotal: number): number {
  const piastres = Number.isFinite(subtotal) ? Math.max(0, Math.round(subtotal * 100)) : 0;
  return Math.max(0, CART_MINIMUM_EGP * 100 - piastres) / 100;
}

// Use physical groups: the legacy cart facade combines multiple restaurants.
export function minimumMessage(carts: Record<string, StoreCart>): string {
  const gaps: string[] = [];
  for (const group of Object.values(carts)) {
    if (!group.items.length) continue;
    const subtotal = group.items.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const gap = remainingForOrder(subtotal);
    if (gap > 0) gaps.push(`${group.storeName || 'المتجر'}: ناقص ${gap.toFixed(2)} ج.م`);
  }
  if (gaps.length <= 2) return gaps.join(' • ');
  return `${gaps[0]} • و${gaps.length - 1} أماكن أخرى أقل من ${CART_MINIMUM_EGP} ج.م`;
}
