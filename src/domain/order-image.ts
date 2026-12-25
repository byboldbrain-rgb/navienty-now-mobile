// Keep service artwork for non-restaurant orders, but identify restaurants by logo.
export function orderImageUrl(
  restaurant: boolean,
  storeUrl: string | null | undefined,
  categoryUrl: string | null | undefined,
  failed: readonly string[],
  fallback?: string | null,
): string {
  const urls = restaurant
    ? [storeUrl, categoryUrl, fallback]
    : [categoryUrl, storeUrl, fallback];
  for (const candidate of urls) {
    const url = candidate?.trim();
    if (url && !failed.includes(url)) return url;
  }
  return '';
}
