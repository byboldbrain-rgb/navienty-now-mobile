import type { StoreCart } from '../store/global-cart-store';

export type CartMinimums = Record<string, number>;

export function remainingForOrder(subtotal: number, minimum: number): number {
  const piastres = Number.isFinite(subtotal) ? Math.max(0, Math.round(subtotal * 100)) : 0;
  return Math.max(0, Math.round(minimum * 100) - piastres) / 100;
}

// Do not use the merged legacy cart or let excess spend offset another store.
export function minimumMessage(carts: Record<string, StoreCart>, limits: CartMinimums): string {
  const gaps: string[] = [];
  for (const group of Object.values(carts)) {
    if (!group.items.length) continue;
    const name = group.storeName || 'المتجر';
    const minimum = limits[group.storeId];
    if (!Number.isFinite(minimum) || minimum < 0) {
      gaps.push(`${name} غير متاح في المنطقة الحالية`);
      continue;
    }
    const subtotal = group.items.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const gap = remainingForOrder(subtotal, minimum);
    if (gap > 0) gaps.push(`${name}: ناقص ${gap.toFixed(2)} ج.م`);
  }
  if (gaps.length <= 2) return gaps.join(' • ');
  return `${gaps[0]} • و${gaps.length - 1} أماكن أخرى`;
}
