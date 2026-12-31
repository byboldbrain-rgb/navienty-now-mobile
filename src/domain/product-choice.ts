import type { CatalogProduct, ProductVariant } from '../services/catalog-service-base';

type ChoiceProduct = Pick<CatalogProduct, 'variants' | 'optionGroups' | 'price' | 'compareAtPrice'>;

/** Only a real decision needs the options UI. A sole available variant is fixed. */
export function hasProductChoices(product: Pick<ChoiceProduct, 'variants' | 'optionGroups'>): boolean {
  const count = product.variants?.length ?? 0;
  // An invalid grouped product without an available combination must not quick-add.
  return count > 1 || (count === 0 && (product.optionGroups?.length ?? 0) > 0);
}

export function getSoleProductVariant(product: Pick<ChoiceProduct, 'variants'>): ProductVariant | null {
  return product.variants?.length === 1 ? product.variants[0] : null;
}

/** Preserve the exact variant, price and old price even when no UI choice is needed. */
export function getQuickAddSelection(product: ChoiceProduct) {
  if (hasProductChoices(product)) return null;
  const variant = getSoleProductVariant(product);
  return {
    variantId: variant?.id ?? null,
    variantName: variant?.name ?? null,
    price: variant?.price ?? product.price,
    compareAtPrice: variant ? variant.compareAtPrice : product.compareAtPrice,
  };
}

export function catalogProductLineKey(productId: string, variantId: string | null | undefined): string {
  return 'catalog:' + productId + ':' + (variantId ?? 'base');
}
