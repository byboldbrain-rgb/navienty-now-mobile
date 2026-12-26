import { Image, StyleSheet, Text, View } from 'react-native';
import { usePurchasePoints } from '../../hooks/use-purchase-points';

export default function PurchasePoints({ signedIn, loading }: {
  signedIn: boolean;
  loading: boolean;
  onLogin: () => void;
}) {
  const { account, failed } = usePurchasePoints(signedIn && !loading);
  return (
    <View style={{ margin: 16 }}>
      <Text style={s.title}>استخدم ووفر</Text>
      <View style={s.card}>
        <Image source={require('../../assets/images/navienty-gold-coin.webp')}
          resizeMode="contain" style={{ width: 48, height: 48 }} />
        <Text adjustsFontSizeToFit numberOfLines={1} style={s.label}>
          {!signedIn ? 'نقاطي' : failed ? 'الرصيد غير متاح' : !account ? '…'
            : account.points.toLocaleString('en-US') + ' نقطة'}
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  title: { textAlign: 'right', fontSize: 20, fontWeight: '800', color: '#191919', marginBottom: 12 },
  card: { width: '100%', direction: 'ltr', flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 9, borderWidth: 1, borderColor: '#E3E3E3', borderRadius: 16, minHeight: 64, paddingHorizontal: 16, backgroundColor: 'white' },
  label: { flexShrink: 1, fontWeight: '700', fontSize: 16, color: '#191919', writingDirection: 'rtl' },
});
