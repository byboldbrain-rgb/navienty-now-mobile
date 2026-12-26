import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../../lib/supabase';

type Account = { points: number; coupons: {code: string; amount: number}[] };

export default function PurchasePoints({ signedIn, loading, onLogin }: {
  signedIn: boolean;
  loading: boolean;
  onLogin: () => void;
}) {
  const [account, setAccount] = useState<Account | null>(null);
  const [panel, show] = useState<'points' | 'coupons' | null>(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const refresh = useCallback(async (value = 0) => {
    if (!signedIn || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('my_purchase_points', { p_egp: value });
      if (error || !data) throw error;
      setAccount(data as Account);
      setFailed(false);
      if (value) {
        setAmount('');
        show('coupons');
      }
    } catch {
      setFailed(true);
      if (value) Alert.alert('تعذّر تأكيد التحويل', 'حدّث الرصيد وراجع قسائمك قبل إعادة المحاولة');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [signedIn]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  const max = Math.floor((account?.points ?? 0) / 40);
  const value = Number(amount);
  const valid = Number.isInteger(value) && value > 0 && value <= max && !busy && !failed;
  const count = account?.coupons.length ?? 0;
  return (
    <View style={{ marginVertical: 16, marginHorizontal: 16 }}>
      <Text style={s.title}>استخدم ووفر</Text>
      <View style={{ flexDirection: 'row-reverse', direction: 'ltr', gap: 9 }}>
        {(['points', 'coupons'] as const).map(key => (
          <Pressable key={key} accessibilityRole="button" style={s.card}
            disabled={loading}
            onPress={() => {
              if (!signedIn) {
                Alert.alert('استخدم ووفر', 'سجّل دخولك عشان تجمع نقاط مع كل طلب وتستبدلها بقسائم شراء', [
                  { text: 'بعد كده', style: 'cancel' },
                  { text: 'تسجيل الدخول', onPress: onLogin },
                ]);
                return;
              }
              show(key);
              void refresh();
            }}>
            <MaterialCommunityIcons name={key === 'points' ? 'circle-multiple' : 'ticket-percent'}
              size={30} color={key === 'points' ? '#00894B' : '#F76B13'} />
            <Text adjustsFontSizeToFit numberOfLines={1} style={s.label}>
              {!signedIn ? (key === 'points' ? 'نقاطي' : 'قسائمي') : failed ? 'إعادة المحاولة' : !account ? '…' : key === 'points'
                ? account.points.toLocaleString('en-US') + ' نقطة'
                : count + (count >= 3 && count <= 10 ? ' قسائم' : ' قسيمة')}
            </Text>
          </Pressable>
        ))}
      </View>
      <Modal transparent visible={!!panel} animationType="slide" onRequestClose={() => show(null)}>
        <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#0006', padding: 20 }}>
          <ScrollView keyboardShouldPersistTaps="handled" style={s.sheet} contentContainerStyle={{ padding: 20, gap: 14 }}>
            <Text style={s.title}>{panel === 'points' ? 'حوّل نقاطك لقسيمة' : 'قسائم النقاط'}</Text>
            {failed ? <Pressable onPress={() => void refresh()}><Text style={s.copy}>تعذّر تحميل الرصيد • اضغط للتحديث</Text></Pressable>
            : !account ? <Text style={s.copy}>جاري التحميل…</Text>
            : panel === 'points' ? <>
              <Text style={s.copy}>رصيدك {account.points} نقطة • متاح {max} ج.م</Text>
              <Text style={s.copy}>بتكسب نقطة لكل ٠٫٦٤٤ جنيه من صافي المنتجات بعد التسليم. كل ٤٠ نقطة بجنيه للشراء داخل التطبيق.</Text>
              {max > 0 ? <>
                <TextInput style={s.field} keyboardType="number-pad" placeholder="قيمة القسيمة بالجنيه" value={amount}
                  onChangeText={t => setAmount(t.replace(/[٠-٩]/g, d => String(d.charCodeAt(0)-1632)).replace(/[^0-9]/g,''))} />
                <Text style={s.copy}>القسيمة بتستخدم مرة واحدة في طلب قيمة منتجاته تغطي قيمتها.</Text>
                <Pressable disabled={!valid} style={[s.action, !valid && { opacity: 0.45 }]}
                  onPress={() => Alert.alert('تأكيد التحويل', 'خصم ' + value*40 + ' نقطة مقابل قسيمة بقيمة ' + value + ' ج.م', [
                    { text: 'إلغاء', style: 'cancel' }, { text: 'تأكيد', onPress: () => void refresh(value) },
                  ])}>
                  <Text style={{ color: 'white', fontWeight: '700' }}>تحويل لقسيمة</Text>
                </Pressable>
              </> : <Text style={s.copy}>فاضل {40-account.points} نقطة لأول جنيه</Text>}
            </> : <>
              <Text style={s.copy}>{count ? 'اضغط مطوّلًا لنسخ الكود واستخدمه في خانة الكوبون عند الدفع' : 'مفيش قسائم متاحة حاليًا'}</Text>
              {account.coupons.map(c => <View key={c.code}>
                <Text style={s.copy}>{c.amount} ج.م</Text>
                <Text selectable style={s.field}>{c.code}</Text>
              </View>)}
            </>}
            <Pressable onPress={() => show(null)}><Text style={{ textAlign: 'center', padding: 10 }}>إغلاق</Text></Pressable>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  title: { textAlign: 'right', fontSize: 20, fontWeight: '800', color: '#191919', marginBottom: 12 },
  card: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 9, borderWidth: 1, borderColor: '#E3E3E3', borderRadius: 16, minHeight: 64, paddingHorizontal: 10, backgroundColor: 'white' },
  label: { flexShrink: 1, fontWeight: '700', fontSize: 16, color: '#191919', writingDirection: 'rtl' },
  sheet: { maxHeight: '75%', flexGrow: 0, borderRadius: 22, backgroundColor: 'white' },
  copy: { textAlign: 'right', fontSize: 15, lineHeight: 23, color: '#333' },
  field: { textAlign: 'right', borderRadius: 12, padding: 12, backgroundColor: '#F3F6F4', fontSize: 17, color: '#106344' },
  action: { alignItems: 'center', backgroundColor: '#00894B', padding: 14, borderRadius: 24 },
});
