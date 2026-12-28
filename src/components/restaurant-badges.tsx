import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

export function restaurantDeal(label?: string | null, percent?: number) {
  if (!label || !percent || !Number.isInteger(percent) || percent < 1 || percent > 100) return '';
  return label.replace('{percent}', String(percent));
}

export function RestaurantBadges({deal, exclusive, alignEnd}: {
  deal: string;
  exclusive?: string | null;
  alignEnd?: boolean;
}) {
  if (!deal && !exclusive) return null;
  return (
    <View style={[styles.badges, alignEnd && styles.end]}>
      {!!deal && <View style={styles.badge}>
        <View style={styles.discountIcon}><Text style={styles.percent}>%</Text></View>
        <Text style={styles.deal}>{deal}</Text>
      </View>}
      {!!exclusive && <View style={styles.badge}>
        <Ionicons name="ribbon" size={19} color="#087D77" />
        <Text style={styles.exclusive}>{exclusive}</Text>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  end: { justifyContent: 'flex-end', marginTop: 6 },
  badges: { direction:'ltr', flexDirection:'row', flexWrap:'wrap', gap:14, alignItems:'center', marginTop:2 },
  badge: { flexDirection:'row', alignItems:'center', gap:5, maxWidth:'100%' },
  discountIcon:{ width:17,height:17,borderRadius:9,alignItems:'center',justifyContent:'center',backgroundColor:'#CA2036' },
  percent:{color:'white',fontSize:12,fontWeight:'800'},
  deal:{color:'#C91E34',fontSize:14,fontWeight:'700',flexShrink:1},
  exclusive:{color:'#087D77',fontSize:14,fontWeight:'700',flexShrink:1},

});
