import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { StoreCatalog } from '../services/catalog-service';
import { useCustomerStore } from '../store/customer-store';
import { NAVIENTY_NOW_LAYOUT } from '../theme/navienty-now-theme';

function distance(coords: (number | null)[], fallback?: number | null) {
  if (!coords.every(v => typeof v === 'number' && Number.isFinite(v))) return fallback;
  const [lat, lon, destLat, destLon] = coords.map(v => Number(v) * Math.PI / 180);
  const h = Math.sin((destLat-lat)/2)**2 +
    Math.cos(lat)*Math.cos(destLat)*Math.sin((destLon-lon)/2)**2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, Math.max(0,h))));
}

function maxDiscount(sections: StoreCatalog['sections']) {
  let best = 0;
  function check(price: number, before: number | null) {
    if (before && price > 0 && before > price) {
      best = Math.max(best, Math.floor(100 * (before-price) / before + 1e-8));
    }
  }
  for (const section of sections) for (const product of section.products) {
    if (product.variants?.length) {
      for (const variant of product.variants) check(variant.price, variant.compareAtPrice);
    } else check(product.price, product.compareAtPrice);
  }
  return best;
}

export function RestaurantIdentity({ catalog, logo, currency }: {
  catalog: StoreCatalog;
  logo: string | null | undefined;
  currency: string;
}) {
  const { store, sections } = catalog;
  const info = store.restaurantHeader;
  const [open,setOpen] = useState(false);
  const lat = useCustomerStore(s => s.locationLatitude);
  const lon = useCustomerStore(s => s.locationLongitude);
  const km = distance([lat,lon,store.latitude,store.longitude], info?.distanceKm);
  const percent = useMemo(() => maxDiscount(sections), [sections]);
  const deal = percent > 0 && info?.discountLabel?.replace('{percent}',String(percent));
  const rating = store.rating > 0 && store.rating <= 5 && store.ratingCount > 0;
  const details = [
    rating ? store.rating.toFixed(1) + ' (' + store.ratingCount + ')' : null,
    km != null && km >= 0 ? km.toFixed(1) + ' كم' : null,
    info?.minimumLabel && info.minimum > 0
      ? [info.minimumLabel, info.minimum, currency === 'EGP' ? 'ج.م' : currency].join(' ') : null,
  ].filter(Boolean);
  const summary = (
    <View style={styles.summary}>
      <Text style={styles.title}>{store.name}</Text>
      {!!details.length && <View style={styles.line}>
        {rating && <Ionicons name="star-outline" color="#858585" size={16} />}
        {details.map((detail,i) => <Text key={i} style={styles.detail}>
          {i ? '•  ' : ''}{detail}
        </Text>)}
      </View>}
      {(!!deal || !!info?.exclusiveLabel) && <View style={styles.badges}>
        {!!deal && <View style={styles.badge}>
          <View style={styles.discountIcon}><Text style={styles.percent}>%</Text></View>
          <Text style={styles.deal}>{deal}</Text>
        </View>}
        {!!info?.exclusiveLabel && <View style={styles.badge}>
          <Ionicons name="ribbon" size={19} color="#087D77" />
          <Text style={styles.exclusive}>{info.exclusiveLabel}</Text>
        </View>}
      </View>}
    </View>
  );
  return (
    <View style={styles.root}>
      <View style={styles.logo}>
        {logo ? <Image source={{uri:logo}} contentFit="cover" cachePolicy="memory-disk"
          style={StyleSheet.absoluteFill} priority="high" recyclingKey={store.id} /> :
          <Text style={styles.title}>{store.icon || store.name.slice(0,1)}</Text>}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={'تفاصيل ' + store.name}
        style={styles.row} onPress={() => setOpen(true)}>
        {summary}
        <Ionicons name="chevron-forward" size={25} color="#ADADAD" />
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.shade}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityLabel="إغلاق" />
          <View style={styles.sheet}>
            <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel="إغلاق"
              style={styles.close} onPress={() => setOpen(false)}>
              <Ionicons name="close" size={24} />
            </Pressable>
            <ScrollView>
              {summary}
              {[store.fullDescription || store.shortDescription, store.addressAr, store.deliveryTime]
                .map((value,i) => value ? <Text key={i} style={styles.note}>{value}</Text> : null)}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: 'white', paddingHorizontal: NAVIENTY_NOW_LAYOUT.pageGutter, paddingBottom: 14, direction:'ltr' },
  logo: { width:86, height:86, borderRadius:43, overflow:'hidden', marginTop:-54, marginBottom:10,
    backgroundColor:'#f4f4f4', alignItems:'center', justifyContent:'center', borderWidth:StyleSheet.hairlineWidth, borderColor:'#eee' },
  row: { flexDirection:'row', alignItems:'center', gap:4 },
  summary: { flexShrink:1, flexGrow:1, gap:8, direction:'ltr' },
  title: { fontWeight:'800', fontSize:23, lineHeight:32, color:'#212121', textAlign:'left' },
  line: { flexDirection:'row', alignItems:'center', flexWrap:'wrap', gap:5 },
  detail: { color:'#707070', fontWeight:'500', fontSize:13, lineHeight:20 },
  badges: { flexDirection:'row', flexWrap:'wrap', gap:14, alignItems:'center', marginTop:2 },
  badge: { flexDirection:'row', alignItems:'center', gap:5, maxWidth:'100%' },
  discountIcon:{ width:17,height:17,borderRadius:9,alignItems:'center',justifyContent:'center',backgroundColor:'#CA2036' },
  percent:{color:'white',fontSize:12,fontWeight:'800'},
  deal:{color:'#C91E34',fontSize:14,fontWeight:'700',flexShrink:1},
  exclusive:{color:'#087D77',fontSize:14,fontWeight:'700',flexShrink:1},
  shade:{flex:1,justifyContent:'flex-end',backgroundColor:'rgba(0,0,0,0.38)'},
  sheet:{backgroundColor:'white',borderTopLeftRadius:24,borderTopRightRadius:24,padding:22,paddingBottom:44,maxHeight:'75%'},
  close:{alignSelf:'flex-end',padding:4},
  note:{marginTop:14,fontSize:15,lineHeight:24,color:'#555',textAlign:'right'},
});
