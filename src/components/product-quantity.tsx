import { useQuery } from '@tanstack/react-query';
import { Text, type TextProps } from 'react-native';
import { publicSupabase } from '../lib/supabase';
import { formatProductQuantity } from '../domain/product-quantity';

async function getWeightSteps() {
  const { data, error } = await publicSupabase.rpc('product_weight_steps');
  if (error) throw error;
  return data as Record<string, number>;
}

export function useProductQuantity(productId: string | undefined, count: number) {
  const { data } = useQuery({
    queryKey: ['product-weight-steps'],
    queryFn: getWeightSteps,
    enabled: !!productId,
    staleTime: 60_000,
    retry: 1,
  });
  return formatProductQuantity(count, productId ? data?.[productId] : null);
}

export function ProductQuantity({ productId, count, style }: TextProps & { productId: string; count: number }) {
  const label = useProductQuantity(productId, count);
  return (
    <Text adjustsFontSizeToFit numberOfLines={1} style={[style, { flexShrink: 1 }, label !== String(count) && { width: 'auto', minWidth: 34 }]}>
      {label}
    </Text>
  );
}
