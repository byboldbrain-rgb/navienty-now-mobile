import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable, ScrollView, StyleSheet,
  Text, useWindowDimensions, View,
} from 'react-native';
import Results from './restaurant-card-results';

import { publicSupabase } from '../../lib/supabase';
import { NAVIENTY_NOW_COLORS as colors, NAVIENTY_NOW_LAYOUT as layout } from '../../theme/navienty-now-theme';

type Card = { id: string; title_ar: string; subtitle_ar: string | null; image_url: string | null; show_title: boolean };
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
          .select('id,title_ar,subtitle_ar,image_url,show_title').eq('is_active', true)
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
});
