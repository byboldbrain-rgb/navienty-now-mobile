import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet,
  Text, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { publicSupabase } from '../../lib/supabase';

type Meal = {
  id: string; title: string; image: string | null; variant: string | null;
  price: number; original: number | null;
};
type Group = {
  id: string; name: string; logo: string | null; rating: number | null;
  reviews: number | null; fee: number | null; time: string | null;
  cuisines: string[]; meals: Meal[];
};
type Props = {
  card: { id: string; title_ar: string; subtitle_ar?: string | null };
  areaId?: string | null;
  close: () => void;
};

const sorts = ['الترتيب المقترح', 'الأعلى تقييمًا', 'الأقل سعرًا', 'الأقل توصيلًا'];
const favoritesKey = 'navienty.restaurant-card-favorites.v1';
const cream = '#F4ECE2';
const cocoa = '#44191B';
const ink = '#201D1C';
const lime = '#E1FF42';

function discount(meal: Meal) {
  return meal.original && meal.original > meal.price
    ? Math.min(99, Math.round(100 * (1 - meal.price / meal.original))) : 0;
}

function offers(group: Group) {
  const rates = group.meals.map(discount);
  const max = Math.max(...rates);
  if (!max) return '';
  return Math.min(...rates) === max ? `خصم ${max}%` : `خصم يصل إلى ${max}%`;
}

function Chip({ title, active, toggle, dropdown, sort }: {
  title: string; active: boolean; toggle: () => void; dropdown?: boolean; sort?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }}
      style={[s.chip, active && s.selected]} onPress={toggle}>
      {sort && <Ionicons name="swap-vertical-outline" size={17} color={ink} />}
      <Text style={s.chipText}>{title}</Text>
      {dropdown && <Ionicons name="chevron-down" size={15} color={ink} />}
    </Pressable>
  );
}

function Picture({ url, logo = false }: { url: string | null; logo?: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <View style={[s.photo, logo && s.logo]}>
      {url && !broken ? (
        <Image source={url} cachePolicy="memory-disk" recyclingKey={url}
          style={StyleSheet.absoluteFill} contentFit={logo ? 'contain' : 'cover'}
          onError={() => setBroken(true)} />
      ) : <Ionicons name="restaurant-outline" size={30} color={cocoa} />}
    </View>
  );
}

function Restaurant({ group, open, liked, like, size }: {
  group: Group; open: (id?: string) => void; liked: boolean; like: () => void; size: number;
}) {
  const offer = offers(group);
  return (
    <View style={s.group}>
      <View style={s.summary}>
        <Pressable accessibilityRole="button" accessibilityLabel={group.name} onPress={() => open()}>
          <Picture key={group.logo} url={group.logo} logo />
        </Pressable>
        <Pressable style={s.info} accessibilityRole="button" onPress={() => open()}>
          <Text style={s.name}>{group.name}</Text>
          {Number(group.rating) > 0 ? (
            <View style={s.inline}>
              <Ionicons name="star" color="#EFA800" size={15} />
              <Text style={s.detail}>{Number(group.rating).toFixed(1)}</Text>
              {!!group.reviews && <Text style={s.muted}>({group.reviews})</Text>}
            </View>
          ) : <Text style={s.muted}>جديد</Text>}
          {!!(group.time || group.fee != null) && (
            <Text style={s.detail}>{[group.time, group.fee == null ? null :
              group.fee === 0 ? 'توصيل مجاني' : `توصيل ${group.fee} ج.م`].filter(Boolean).join(' • ')}</Text>
          )}
          {!!offer && <Text style={s.offer}>{offer} على الأصناف المعروضة</Text>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: liked }}
          accessibilityLabel={liked ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
          style={s.heart} hitSlop={6} onPress={like}>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={19}
            color={liked ? '#B72139' : '#595453'} />
        </Pressable>
      </View>
      <FlatList horizontal inverted showsHorizontalScrollIndicator={false}
        data={group.meals} initialNumToRender={4} windowSize={3}
        keyExtractor={meal => meal.id} contentContainerStyle={s.products}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" style={{ width: size }} onPress={() => open(item.id)}>
            <Picture key={item.image} url={item.image} />
            <Text numberOfLines={2} style={s.mealName}>
              {item.title}{item.variant ? ' · ' + item.variant : ''}
            </Text>
            <View style={s.money}>
              {discount(item) > 0 && <View style={s.marker} />}
              <Text style={s.price}>{Number(item.price).toFixed(2)} ج.م</Text>
            </View>
            {item.original != null && item.original > item.price && (
              <Text style={s.old}>{Number(item.original).toFixed(2)} ج.م</Text>
            )}
          </Pressable>
        )} />
    </View>
  );
}

export default function Results({ card, areaId, close }: Props) {
  const router = useRouter();
  const filterRef = useRef<ScrollView>(null);
  const { width } = useWindowDimensions();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [panel, setPanel] = useState<'sort' | 'cuisine' | null>(null);
  const [sort, setSort] = useState(0);
  const [cuisine, setCuisine] = useState('');
  const [rated, setRated] = useState(false);
  const [free, setFree] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [likedOnly, setLikedOnly] = useState(false);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(favoritesKey).then(raw => {
      const ids = JSON.parse(raw ?? '[]');
      if (active && Array.isArray(ids)) setFavorites(ids);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setFailed(false);
    async function load() {
      try {
        const { data, error } = await publicSupabase.schema('now').rpc('restaurant_card_groups', {
          p_card_id: card.id, p_area_id: areaId ?? null,
        });
        if (error || !Array.isArray(data)) throw error;
        if (active) setGroups(data as Group[]);
      } catch {
        if (active) setFailed(true);
      }
    }
    void load();
    return () => { active = false; };
  }, [areaId, card.id, attempt]);

  const cuisines = useMemo(() =>
    [...new Set((groups ?? []).flatMap(group => group.cuisines))].sort((a,b) => a.localeCompare(b,'ar')),
  [groups]);

  const visible = useMemo(() => {
    const rows = (groups ?? []).filter(g =>
      (!rated || Number(g.rating) >= 4) && (!free || g.fee === 0) &&
      (!cuisine || g.cuisines.includes(cuisine)) && (!likedOnly || favorites.includes(g.id)));
    if (sort === 1) rows.sort((a,b) => Number(b.rating) - Number(a.rating));
    if (sort === 2) return rows.map(g => ({
      ...g, meals: [...g.meals].sort((a,b) => a.price - b.price),
    })).sort((a,b) => a.meals[0].price - b.meals[0].price);
    if (sort === 3) rows.sort((a,b) => (a.fee ?? Infinity) - (b.fee ?? Infinity));
    return rows;
  }, [groups, sort, rated, free, cuisine, favorites, likedOnly]);

  const filtered = rated || free || !!cuisine || likedOnly;
  const options = panel === 'sort' ? sorts : ['كل المطابخ', ...cuisines];
  const count = groups?.reduce((total,g) => total + g.meals.length, 0);
  const subtitle = card.subtitle_ar || (count
    ? `اختار من ${count} صنف من ${groups?.length} مطعم في منطقتك`
    : 'اكتشف الوجبات المتاحة في منطقتك');

  return (
    <Modal visible animationType="slide" onRequestClose={() => panel ? setPanel(null) : close()}>
      <StatusBar style="dark" />
      <SafeAreaView edges={['top']} style={s.safe}>
        <View style={s.hero}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="رجوع" style={s.back}>
            <Ionicons name="chevron-forward" color={ink} size={23} />
          </Pressable>
          <Text style={s.title}>{card.title_ar}</Text>
          <Text style={s.subtitle}>{subtitle}</Text>
        </View>
        <Svg width="100%" height={10} viewBox="0 0 400 10" preserveAspectRatio="none">
          <Path d="M0 7 Q45 11 98 6 T203 6 T302 6 T400 6 V10 H0Z" fill="#fff" />
        </Svg>
        <View style={s.white}>
          <ScrollView horizontal ref={filterRef} onContentSizeChange={() => filterRef.current?.scrollToEnd({ animated: false })}
            style={s.filterBar} contentContainerStyle={s.filters}
            showsHorizontalScrollIndicator={false}>
            <Chip title={sort ? sorts[sort] : 'رتب حسب'} active={!!sort || panel === 'sort'}
              sort dropdown toggle={() => setPanel(panel === 'sort' ? null : 'sort')} />
            <Chip title={cuisine || 'المطابخ'} active={!!cuisine || panel === 'cuisine'}
              dropdown toggle={() => setPanel(panel === 'cuisine' ? null : 'cuisine')} />
            <Chip title="تقييم 4.0+" active={rated} toggle={() => setRated(!rated)} />
            <Chip title="توصيل مجاني" active={free} toggle={() => setFree(!free)} />
            <Chip title="المفضلة" active={likedOnly} toggle={() => setLikedOnly(!likedOnly)} />
          </ScrollView>
          {panel && (
            <ScrollView style={s.options} nestedScrollEnabled>
              {options.map((option,index) => (
                <Pressable key={option} style={s.option} onPress={() => {
                  if (panel === 'sort') setSort(index);
                  else setCuisine(index ? option : '');
                  setPanel(null);
                }}>
                  <Text style={s.chipText}>{option}</Text>
                  {(panel === 'sort' ? sort === index : (cuisine || 'كل المطابخ') === option)
                    && <Ionicons name="checkmark" color="#007A38" size={20} />}
                </Pressable>
              ))}
            </ScrollView>
          )}
          <FlatList data={visible} keyExtractor={g => g.id} initialNumToRender={3}
            windowSize={5} contentContainerStyle={s.list}
            ListEmptyComponent={failed ? (
              <Pressable onPress={() => retry(n => n + 1)}>
                <Text style={s.notice}>تعذر تحميل الوجبات، اضغط للمحاولة تاني</Text>
              </Pressable>
            ) : !groups ? <ActivityIndicator color="#00B14F" /> : (
              <View>
                <Text style={s.notice}>مفيش وجبات مطابقة حاليًا</Text>
                {filtered && <Pressable onPress={() => {
                  setRated(false); setFree(false); setCuisine(''); setLikedOnly(false);
                }}><Text style={s.reset}>مسح الفلاتر</Text></Pressable>}
              </View>
            )}
            renderItem={({ item }) => (
              <Restaurant group={item} liked={favorites.includes(item.id)}
                size={Math.min(185,Math.round(width * 0.33))}
                like={() => {
                  const ids = favorites.includes(item.id)
                    ? favorites.filter(id => id !== item.id) : [...favorites,item.id];
                  setFavorites(ids);
                  void AsyncStorage.setItem(favoritesKey, JSON.stringify(ids)).catch(() => {});
                }}
                open={mealId => {
                  close();
                  router.push({ pathname: '/store/[id]', params: {
                    id: item.id, ...(mealId ? { mealId } : {}),
                  } });
                }} />
            )} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, direction: 'ltr', backgroundColor: cream },
  hero: { paddingHorizontal: 17, paddingTop: 6, paddingBottom: 14, alignItems: 'flex-end' },
  back: { width: 43, height: 43, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E9E6E0',
    alignItems: 'center', justifyContent: 'center', borderRadius: 24, marginBottom: 15 },
  title: { fontSize: 26, fontWeight: '800', color: cocoa, textAlign: 'right', writingDirection: 'rtl' },
  subtitle: { fontSize: 15, color: cocoa, textAlign: 'right', writingDirection: 'rtl', marginTop: 5 },
  white: { backgroundColor: '#fff', flex: 1 },
  filterBar: { flexGrow: 0, flexShrink: 0 },
  filters: { flexDirection: 'row-reverse', flexGrow: 1, gap: 8, paddingVertical: 14, paddingHorizontal: 16 },
  chip: { borderWidth: 1, borderColor: '#E4E4E4', borderRadius: 25, paddingHorizontal: 13,
    minHeight: 37, flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  selected: { backgroundColor: '#EAF8F0', borderColor: '#00B14F' },
  chipText: { color: ink, fontSize: 15, fontWeight: '600', writingDirection: 'rtl' },
  options: { maxHeight: 180, flexGrow: 0, marginHorizontal: 16, borderWidth: 1, borderColor: '#eee', borderRadius: 16 },
  option: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', padding: 12 },
  list: { paddingTop: 17, paddingBottom: 52 },
  group: { borderBottomWidth: 1, borderColor: '#eee', paddingBottom: 20, marginBottom: 22 },
  summary: { flexDirection: 'row-reverse', gap: 10, marginHorizontal: 16, marginBottom: 13 },
  info: { alignItems: 'flex-end', flex: 1, gap: 5, justifyContent: 'center' },
  inline: { alignItems: 'center', flexDirection: 'row-reverse', gap: 4 },
  name: { fontSize: 19, fontWeight: '700', color: ink, textAlign: 'right' },
  detail: { fontSize: 14, color: ink, writingDirection: 'rtl', textAlign: 'right' },
  muted: { fontSize: 14, color: '#74716D' },
  offer: { fontSize: 12, fontWeight: '700', color: ink, backgroundColor: lime, borderRadius: 5,
    paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden', textAlign: 'right', writingDirection: 'rtl' },
  photo: { aspectRatio: 1, width: '100%', alignItems: 'center', justifyContent: 'center',
    borderRadius: 18, backgroundColor: cream, overflow: 'hidden', borderWidth: 1, borderColor: '#E9E5DF' },
  logo: { width: 114, aspectRatio: 1.18, backgroundColor: '#fff' },
  heart: { position: 'absolute', right: 81, top: 4, width: 30, height: 30, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.93)', alignItems: 'center', justifyContent: 'center' },
  products: { paddingHorizontal: 16, gap: 9 },
  mealName: { marginTop: 8, color: ink, fontSize: 15, textAlign: 'right', fontWeight: '600', writingDirection: 'rtl' },
  money: { alignSelf: 'flex-end', marginTop: 5 },
  price: { color: ink, fontWeight: '700', fontSize: 15, writingDirection: 'rtl' },
  marker: { backgroundColor: lime, height: 5, bottom: 1, position: 'absolute', left: 0, right: 0 },
  old: { textDecorationLine: 'line-through', color: '#787573', textAlign: 'right', fontSize: 13, marginTop: 4, writingDirection: 'rtl' },
  notice: { textAlign: 'center', color: ink, padding: 24, fontSize: 16 },
  reset: { textAlign: 'center', color: '#007A38', fontSize: 16, fontWeight: '700' },
});
