import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet,
  Text, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { publicSupabase } from '../../lib/supabase';
import { NAVIENTY_NOW_COLORS as colors, NAVIENTY_NOW_LAYOUT as layout } from '../../theme/navienty-now-theme';

type Card = { id: string; title_ar: string; image_url: string | null; show_title: boolean };
type Meal = {
  product_id: string; restaurant: string; store_id: string; title: string;
  price: number; variant_name: string | null; image_url: string | null;
};
type Area = { areaId?: string | null };

function Tile({ card, size, open }: { card: Card; size: number; open: () => void }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [card.image_url]);
  const image = card.image_url && !failed;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={card.title_ar}
      onPress={open} style={[styles.tile, { width: size, height: size }]}>
      {image ? <Image source={card.image_url} style={StyleSheet.absoluteFill}
        contentFit="cover" cachePolicy="memory-disk" onError={() => setFailed(true)} /> : null}
      {(card.show_title || !image) && (
        <View style={styles.caption}>
          <Text adjustsFontSizeToFit numberOfLines={2} style={styles.captionText}>{card.title_ar}</Text>
        </View>
      )}
    </Pressable>
  );
}

function Results({ card, areaId, close }: Area & { card: Card; close: () => void }) {
  const router = useRouter();
  const [items, setItems] = useState<Meal[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const paging = useRef({ busy: false, more: true, offset: 0 });

  const next = useCallback(async () => {
    const page = paging.current;
    if (page.busy || !page.more) return;
    page.busy = true;
    setLoading(true);
    setFailed(false);
    try {
      const { data, error } = await publicSupabase.schema('now').rpc('restaurant_card_meals', {
        p_card_id: card.id, p_area_id: areaId ?? null, p_offset: page.offset,
      });
      if (error || !Array.isArray(data)) throw error;
      if (page !== paging.current) return;
      const rows = data as Meal[];
      page.offset += rows.length;
      page.more = rows.length === 30;
      setItems(previous => {
        const seen = new Set(previous.map(item => item.product_id));
        return previous.concat(rows.filter(row => !seen.has(row.product_id)));
      });
    } catch {
      if (page === paging.current) setFailed(true);
    } finally {
      page.busy = false;
      if (page === paging.current) setLoading(false);
    }
  }, [areaId, card.id]);

  useEffect(() => {
    void next();
    return () => { paging.current = { busy: false, more: true, offset: 0 }; };
  }, [next]);

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <Text style={styles.title}>{card.title_ar}</Text>
          <Pressable accessibilityRole="button" onPress={close} hitSlop={10}>
            <Text style={styles.action}>رجوع</Text>
          </Pressable>
        </View>
        <FlatList data={items} keyExtractor={item => item.product_id}
          onEndReachedThreshold={0.5}
          onEndReached={() => { if (!failed) void next(); }}
          ListEmptyComponent={!loading && !failed ? (
            <Text style={styles.notice}>مفيش وجبات متاحة في منطقتك بالقيمة دي حاليًا</Text>
          ) : null}
          ListFooterComponent={failed ? (
            <Pressable accessibilityRole="button" onPress={() => void next()}>
              <Text style={styles.notice}>تعذر تحميل الوجبات، اضغط للمحاولة تاني</Text>
            </Pressable>
          ) : loading ? <ActivityIndicator style={styles.spinner} color={colors.primary} /> : null}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" style={styles.row} onPress={() => {
              close();
              router.push({ pathname: '/store/[id]', params: {
                id: item.store_id, mealId: item.product_id,
              } });
            }}>
              {item.image_url ? <Image style={styles.thumb} source={item.image_url}
                cachePolicy="memory-disk" contentFit="cover" recyclingKey={item.product_id} /> : null}
              <View style={styles.details}>
                <Text style={styles.name}>{item.title}{item.variant_name ? ' · ' + item.variant_name : ''}</Text>
                <Text style={styles.restaurant}>{item.restaurant}</Text>
              </View>
              <Text style={styles.price}>{Number(item.price)} ج</Text>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

export default function RestaurantCards({ areaId }: Area) {
  const [cards, setCards] = useState<Card[]>([]);
  const [selected, setSelected] = useState<Card | null>(null);
  const scroll = useRef<ScrollView>(null);
  const { width } = useWindowDimensions();
  const size = Math.round(Math.min(width, layout.contentMaxWidth) * 0.33);

  useFocusEffect(useCallback(() => {
    let active = true;
    async function refresh() {
      try {
        const { data, error } = await publicSupabase.schema('now').from('restaurant_cards')
          .select('id,title_ar,image_url,show_title').eq('is_active', true)
          .order('sort_order').order('id');
        if (active && !error && data) setCards(data as Card[]);
      } catch {
        // Optional cards should never block the restaurant list.
      }
    }
    void refresh();
    return () => { active = false; };
  }, []));

  if (!cards.length) return null;
  return (
    <>
      <ScrollView horizontal ref={scroll} style={styles.rail} contentContainerStyle={styles.tiles}
        showsHorizontalScrollIndicator={false}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
        {cards.map(card => (
          <Tile key={card.id} card={card} size={size} open={() => setSelected(card)} />
        ))}
      </ScrollView>
      {selected && <Results key={selected.id + areaId} card={selected} areaId={areaId}
        close={() => setSelected(null)} />}
    </>
  );
}

const styles = StyleSheet.create({
  rail: { direction: 'ltr', backgroundColor: colors.white },
  tiles: { flexGrow: 1, flexDirection: 'row-reverse', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  tile: { borderRadius: 16, overflow: 'hidden', backgroundColor: colors.primaryPale, justifyContent: 'flex-end' },
  caption: { backgroundColor: colors.primaryDark, paddingVertical: 7, paddingHorizontal: 4 },
  captionText: { color: colors.white, textAlign: 'center', fontSize: 16, fontWeight: '800', writingDirection: 'rtl' },
  screen: { flex: 1, backgroundColor: colors.white },
  header: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12, padding: 18 },
  title: { flex: 1, fontSize: 21, textAlign: 'right', fontWeight: '800', color: colors.text },
  action: { color: colors.primaryDark, fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', padding: 14, gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  thumb: { width: 74, height: 74, borderRadius: 14, backgroundColor: colors.surface },
  details: { flex: 1, gap: 5 },
  name: { textAlign: 'right', color: colors.text, fontWeight: '700', fontSize: 16 },
  restaurant: { textAlign: 'right', color: colors.textSecondary, fontSize: 14 },
  price: { color: colors.primaryDark, fontSize: 16, fontWeight: '800', writingDirection: 'rtl' },
  notice: { padding: 28, textAlign: 'center', color: colors.textSecondary },
  spinner: { padding: 20 },
});
