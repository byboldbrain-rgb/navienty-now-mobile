import { ProductQuantity } from '../../components/product-quantity';
import { useCartMinimumHint } from '../../hooks/use-cart-minimum-hint';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet,
  Text, useWindowDimensions, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { publicSupabase } from '../../lib/supabase';
import { selectCartItemCount, selectCartSubtotal, useCartStore } from '../../store/global-cart-store';
import { NAVIENTY_NOW_COLORS } from '../../theme/navienty-now-theme';

import { CategoryCartDockView } from '../cart/category-cart-dock';

type Meal = {
  groupedOptions?: boolean; variantId: string | null; description: string | null; icon: string | null; ageRestricted: boolean;
  id: string; title: string; image: string | null; variant: string | null;
  price: number; original: number | null;
};
type Group = {
  minimumOrder: number | null; icon: string | null;
  id: string; name: string; logo: string | null; rating: number | null;
  reviews: number | null; fee: number | null; time: string | null;
  meals: Meal[];
};
type Props = {
  card: { id: string; title_ar: string };
  areaId?: string | null;
  close: () => void;
};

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

function Picture({ url, logo = false }: { url: string | null; logo?: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <View style={[s.photo, logo && s.logo]}>
      {url && !broken ? (
        <Image source={url} cachePolicy="memory-disk" recyclingKey={url}
          style={StyleSheet.absoluteFill} contentFit={logo ? 'contain' : 'cover'}
          onError={() => setBroken(true)} />
      ) : <Ionicons name="restaurant-outline" size={24} color={cocoa} />}
    </View>
  );
}

function QuickAdd({ group, meal }: { group: Group; meal: Meal }) {
  const quantity = useCartStore(state =>
    state.carts[group.id]?.items.find(line =>
      line.itemKind === 'catalog_product' && line.id === meal.id &&
      line.variantId === meal.variantId,
    )?.quantity ?? 0,
  );
  const addItem = useCartStore(state => state.addItem);
  const increase = useCartStore(state => state.increaseStoreItem);
  const decrease = useCartStore(state => state.decreaseStoreItem);
  const label = [meal.title, meal.variant, group.name].filter(Boolean).join('، ');

  function add() {
    if (meal.variantId === undefined || group.fee == null) {
      Alert.alert('تعذر إضافة الصنف', 'افتح الكارت مرة تانية لتحديث البيانات');
      return;
    }
    const result = addItem({
      id: group.id, name: group.name, icon: group.icon ?? '🍽️',
      categorySlug: 'restaurants', deliveryFee: Number(group.fee),
      minimumOrder: Number(group.minimumOrder ?? 0),
    }, {
      id: meal.id, name: meal.title, description: meal.description ?? '',
      icon: meal.icon ?? '🍽️', price: Number(meal.price),
      variantId: meal.variantId, variantName: meal.variant, isAgeRestricted: !!meal.ageRestricted,
    });
    if (result !== 'added') Alert.alert('تعذر إضافة الصنف للسلة');
  }

  if (!quantity) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`أضف ${label} للسلة`}
        onPress={add} hitSlop={3}
        style={({ pressed }) => [s.productAddButton, pressed && s.productAddButtonPressed]}>
        <Ionicons name="add" size={18} color={NAVIENTY_NOW_COLORS.primary} />
      </Pressable>
    );
  }
  return (
    <View style={s.productQuantityContainer}>
      <Pressable accessibilityRole="button" accessibilityLabel={`زيادة ${label}`}
        onPress={() => increase(group.id, meal.id, meal.variantId)}
        style={({ pressed }) => [s.productQuantityButton, pressed && s.productAddButtonPressed]}>
        <Ionicons name="add" size={15} color="#fff" />
      </Pressable>
      <ProductQuantity productId={meal.id} count={quantity} style={s.productQuantityText} />
      <Pressable accessibilityRole="button" accessibilityLabel={`تقليل ${label}`}
        onPress={() => decrease(group.id, meal.id, meal.variantId)}
        style={({ pressed }) => [s.productQuantityButton, pressed && s.productAddButtonPressed]}>
        <Ionicons name="remove" size={15} color="#fff" />
      </Pressable>
    </View>
  );
}

function Restaurant({ group, open, size }: {
  group: Group; open: (id?: string, options?: boolean) => void; size: number;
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
              <Ionicons name="star" color="#EFA800" size={13} />
              <Text style={s.detail}>{Number(group.rating).toFixed(1)}</Text>
              {!!group.reviews && <Text style={s.muted}>({group.reviews})</Text>}
            </View>
          ) : <Text style={s.muted}>جديد</Text>}
          {!!group.time && <Text style={s.detail}>{group.time}</Text>}
          {group.fee === 0 && <Text style={s.detail}>توصيل مجاني</Text>}
          {!!offer && <Text style={s.offer}>{offer} على الأصناف المعروضة</Text>}
        </Pressable>
      </View>
      <FlatList horizontal inverted showsHorizontalScrollIndicator={false}
        data={group.meals} initialNumToRender={4} windowSize={3}
        keyExtractor={meal => meal.id} contentContainerStyle={s.products}
        renderItem={({ item }) => (
          <View style={{ width: size }}>
            <View style={{ height: size }}>
              <Pressable accessibilityRole="button" accessibilityLabel={item.title}
                onPress={() => open(item.id, item.groupedOptions)}>
                <Picture key={item.image} url={item.image} />
              </Pressable>
              {item.groupedOptions ? (
                <Pressable style={s.productAddButton} onPress={() => open(item.id, true)}
                  accessibilityRole="button" accessibilityLabel="اختار تفاصيل المنتج">
                  <Ionicons name="add" size={18} color={NAVIENTY_NOW_COLORS.primary} />
                </Pressable>
              ) : <QuickAdd group={group} meal={item} />}
            </View>
            <Pressable accessibilityRole="button" onPress={() => open(item.id, item.groupedOptions)}>
              <Text numberOfLines={2} style={s.mealName}>
                {item.title}{!item.groupedOptions && item.variant ? ' · ' + item.variant : ''}
              </Text>
              <View style={s.money}>
                {discount(item) > 0 && <View style={s.marker} />}
                <Text style={s.price}>{Number(item.price).toFixed(2)} ج.م</Text>
              </View>
              {item.original != null && item.original > item.price && (
                <Text style={s.old}>{Number(item.original).toFixed(2)} ج.م</Text>
              )}
            </Pressable>
          </View>
        )} />
    </View>
  );
}

export default function Results({ card, areaId, close }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const itemCount = useCartStore(selectCartItemCount);
  const subtotal = useCartStore(selectCartSubtotal);
  const locked = !!useCartMinimumHint(areaId);
  const bottomSpace = itemCount > 0
    ? 12 + 56 + Math.max(insets.bottom, 12) + 16 + (locked ? 56 : 0)
    : insets.bottom + 16;
  const { width } = useWindowDimensions();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);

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

  return (
    <Modal visible presentationStyle="fullScreen" animationType="slide" onRequestClose={close}>
      <StatusBar style="dark" />
      <View style={[s.screen, { paddingTop: Math.max(insets.top, 24) + 10,
        paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View style={s.header}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="رجوع"
            hitSlop={5} style={({ pressed }) => [s.back, pressed && s.pressed]}>
            <Ionicons name="arrow-back-outline" color="#141414" size={20} />
          </Pressable>
          <Text style={s.title}>{card.title_ar}</Text>
        </View>
        <FlatList style={s.list} data={groups ?? []} keyExtractor={g => g.id}
          initialNumToRender={4} windowSize={5}
          contentContainerStyle={{ paddingTop: 14, paddingBottom: bottomSpace }}
          ListEmptyComponent={failed ? (
            <Pressable onPress={() => retry(n => n + 1)}>
              <Text style={s.notice}>تعذر تحميل الوجبات، اضغط للمحاولة تاني</Text>
            </Pressable>
          ) : !groups ? <ActivityIndicator color="#00B14F" /> : (
            <Text style={s.notice}>مفيش وجبات متاحة حاليًا</Text>
          )}
          renderItem={({ item }) => (
            <Restaurant group={item} size={Math.min(144, Math.round(width * 0.268))}
              open={(mealId, options) => {
                close();
                router.push({ pathname: '/store/[id]', params: {
                  id: item.id, ...(options ? { openOptions: '1' } : {}), ...(mealId ? { mealId } : {}),
                } });
              }} />
          )} />
        {/* A native modal sits above the app's bottom-action host. */}
        {itemCount > 0 && (
          <CategoryCartDockView
            itemCount={itemCount}
            subtotal={subtotal}
            minimumOrder={0}
            isScrollingDown={false}
            onPress={() => {
              close();
              router.push('/cart');
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, direction: 'ltr', backgroundColor: cream },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 10 },
  back: { width: 40, height: 40, backgroundColor: '#FFFFFF', borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E6E6E6', alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  pressed: { backgroundColor: '#F7F7F7', transform: [{ scale: 0.97 }] },
  title: { flex: 1, fontSize: 20, fontWeight: '800', color: cocoa, textAlign: 'right', writingDirection: 'rtl' },
  list: { flex: 1, backgroundColor: '#fff' },
  group: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#eee', paddingBottom: 14, marginBottom: 14 },
  summary: { flexDirection: 'row-reverse', gap: 10, marginHorizontal: 16, marginBottom: 10 },
  info: { alignItems: 'flex-end', flex: 1, gap: 3, justifyContent: 'center' },
  inline: { alignItems: 'center', flexDirection: 'row-reverse', gap: 4 },
  name: { fontSize: 16, fontWeight: '700', color: ink, textAlign: 'right' },
  detail: { fontSize: 12, color: ink, writingDirection: 'rtl', textAlign: 'right' },
  muted: { fontSize: 12, color: '#74716D' },
  offer: { fontSize: 11, fontWeight: '700', color: ink, backgroundColor: lime, borderRadius: 5,
    paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden', textAlign: 'right', writingDirection: 'rtl' },
  photo: { aspectRatio: 1, width: '100%', alignItems: 'center', justifyContent: 'center',
    borderRadius: 13, backgroundColor: cream, overflow: 'hidden', borderWidth: 1, borderColor: '#E9E5DF' },
  logo: { width: 76, aspectRatio: 1, backgroundColor: '#fff' },
  productAddButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#efefef',
    borderRadius: 18,
    borderWidth: 1,
    bottom: 6,
    height: 36,
    justifyContent: 'center',
    left: 6,
    position: 'absolute',
    width: 36,
  },

  productAddButtonPressed: {
    transform: [
      {
        scale: 0.94,
      },
    ],
  },

  productQuantityContainer: {
    alignItems: 'center',
    backgroundColor:
      NAVIENTY_NOW_COLORS.primary,
    borderRadius: 18,
    bottom: 6,
    flexDirection: 'row',
    height: 36,
    justifyContent: 'center',
    left: 3,
    paddingHorizontal: 3,
    position: 'absolute',

  },

  productQuantityButton: {
    alignItems: 'center',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },

  productQuantityText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '800',
    width: 20,
    textAlign: 'center',
  },

  products: { paddingHorizontal: 16, gap: 9 },
  mealName: { marginTop: 5, color: ink, fontSize: 13, textAlign: 'right', fontWeight: '600', writingDirection: 'rtl' },
  money: { alignSelf: 'flex-end', marginTop: 3 },
  price: { color: ink, fontWeight: '700', fontSize: 13, writingDirection: 'rtl' },
  marker: { backgroundColor: lime, height: 5, bottom: 1, position: 'absolute', left: 0, right: 0 },
  old: { textDecorationLine: 'line-through', color: '#787573', textAlign: 'right', fontSize: 11, marginTop: 2, writingDirection: 'rtl' },
  notice: { textAlign: 'center', color: ink, padding: 24, fontSize: 16 },
});
