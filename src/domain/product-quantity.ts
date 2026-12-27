export function formatProductQuantity(count: number, stepGrams?: number | null) {
  if (!stepGrams || stepGrams < 1 || !Number.isInteger(stepGrams)) return String(count);
  const grams = count * stepGrams;
  return grams < 1000 ? `${grams} جم` : `${grams / 1000} كجم`;
}
