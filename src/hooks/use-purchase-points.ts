import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { supabase } from '../lib/supabase';

type Account = { points: number; coupons: { code: string; amount: number }[] };

export async function fetchPoints(pounds = 0) {
  const { data, error } = await supabase.rpc('my_purchase_points', { p_egp: pounds });
  if (error || !data) throw error ?? new Error('تعذّر تحديث النقاط');
  return data as Account;
}

export function usePurchasePoints(enabled = true) {
  const [account, setAccount] = useState<Account | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, reload] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setFailed(false);
    setAccount(null);
    if (enabled) {
      void supabase.auth.getSession().then(async ({ data }) => {
        if (!data.session || data.session.user.is_anonymous) return;
        const result = await fetchPoints();
        if (active) setAccount(result);
      }).catch(() => { if (active) setFailed(true); });
    }
    return () => { active = false; };
  }, [enabled, revision]));
  return { account, failed, refresh: () => reload(n => n + 1) };
}
