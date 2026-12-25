import { useQuery } from '@tanstack/react-query';

import { minimumMessage, type CartMinimums } from '../domain/cart-minimum';
import { publicSupabase } from '../lib/supabase';
import { useCustomerStore } from '../store/customer-store';
import { useCartStore } from '../store/global-cart-store';

export function useCartMinimumHint(resolvedArea?: string | null) {
  const savedArea = useCustomerStore(state => state.locationServiceAreaId);
  const area = resolvedArea || savedArea || null;
  const carts = useCartStore(state => state.carts);
  const enabled = Object.values(carts).some(group => group.items.length > 0);

  const query = useQuery({
    queryKey: ['public', 'cart-minimums', area],
    enabled,
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: 'always',
    queryFn: async (): Promise<CartMinimums> => {
      const { data, error } = await publicSupabase.schema('now')
        .rpc('list_cart_minimums', { p_service_area_id: area });
      if (error) throw error;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('Missing cart minimums');
      }
      return data as CartMinimums;
    },
  });

  if (!enabled) return '';
  if (!query.data) return query.isError
    ? 'تعذر تحميل الحد الأدنى، تحقق من الاتصال'
    : 'جاري التحقق من الحد الأدنى…';
  return minimumMessage(carts, query.data);
}
