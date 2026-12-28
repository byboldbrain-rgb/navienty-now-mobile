import { RestaurantBadges, restaurantDeal } from '../../components/restaurant-badges';
import { measure, usePageReady } from '../../services/journey';
import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  AppState,
  FlatList,
  TextInput,
  type ImageSourcePropType,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { useAuthSession } from '../../hooks/use-auth-session';
import { useHomeOrdersSync } from '../../hooks/use-home-orders-sync';
import { useOrdersStore, type Order } from '../../store/orders-store';
import RestaurantCards from '../../components/category/restaurant-cards';
import DatabaseFirstImage from '../../components/ui/database-first-image';
import { RestaurantsScreenSkeleton } from '../../components/ui/loading-skeleton';
import { publicSupabase } from '../../lib/supabase';
import getAppBootstrap, {
  type AppBootstrap,
} from '../../services/bootstrap-service';
import {
  listStores,
  type StoreSummary,
} from '../../services/catalog-service';
import { useCustomerStore } from '../../store/customer-store';
import {
  NAVIENTY_NOW_COLORS,
  NAVIENTY_NOW_LAYOUT,
} from '../../theme/navienty-now-theme';

type BootstrapCategory =
  AppBootstrap['store_categories'][number] & {
    subtitle_ar?: string | null;
  };

type CuisineItem = {
  id: string;
  key: string;
  label: string;
  imageUrl: string | null;
  fallbackImage?: ImageSourcePropType;
  sortOrder: number;
};

type RestaurantCuisineRow = {
  id: string;
  slug: string;
  name_ar: string;
  image_url: string | null;
  sort_order: number;
};

type StoreRestaurantCuisineRow = {
  store_id: string;
  cuisine_id: string;
};

type StoreCuisineLink = {
  storeId: string;
  cuisineId: string;
};

/**
 * يدعم أسماء الحقول المختلفة التي قد تأتي
 * من catalog-service أو قاعدة البيانات.
 */
type StoreRatingFields = {
  averageRating?: number | null;
  average_rating?: number | null;

  ratingCount?: number | null;
  ratingsCount?: number | null;
  reviewCount?: number | null;
  reviewsCount?: number | null;
  totalRatings?: number | null;
  totalReviews?: number | null;

  rating_count?: number | null;
  ratings_count?: number | null;
  review_count?: number | null;
  reviews_count?: number | null;
  total_ratings?: number | null;
  total_reviews?: number | null;

  hasRatings?: boolean | null;
  hasReviews?: boolean | null;
  has_ratings?: boolean | null;
  has_reviews?: boolean | null;
};

type StoreVisualFields = {
  logoUrl?: string | null;
  logo_url?: string | null;
  coverImageUrl?: string | null;
  cover_image_url?: string | null;
};

type StoreRatingInfo = {
  hasRatings: boolean;
  rating: number | null;
};

const RESTAURANTS_SLUG = 'restaurants';

/**
 * الصور دي مجرد fallback بصري للـ25 Cuisine القديمة.
 * القائمة نفسها لم تعد ثابتة هنا: Supabase هو مصدر الحقيقة.
 * أي Cuisine جديدة لها image_url في قاعدة البيانات ستظهر بدون تحديث App.
 */
const CUISINE_FALLBACK_IMAGES: Record<
  string,
  ImageSourcePropType
> = {
  arabic: require('../../assets/cuisines/arabic.webp'),
  'arabic-sweets': require('../../assets/cuisines/arabic-sweets.webp'),
  bakery: require('../../assets/cuisines/bakery.webp'),
  beverages: require('../../assets/cuisines/beverages.webp'),
  breakfast: require('../../assets/cuisines/breakfast.webp'),
  burgers: require('../../assets/cuisines/burgers.webp'),
  cakes: require('../../assets/cuisines/cakes.webp'),
  chicken: require('../../assets/cuisines/chicken.webp'),
  chocolate: require('../../assets/cuisines/chocolate.webp'),
  coffee: require('../../assets/cuisines/coffee.webp'),
  crepes: require('../../assets/cuisines/crepes.webp'),
  desserts: require('../../assets/cuisines/desserts.webp'),
  egyptian: require('../../assets/cuisines/egyptian.webp'),
  'fast-food': require('../../assets/cuisines/fast-food.webp'),
  'foul-falafel': require('../../assets/cuisines/foul-falafel.webp'),
  'fried-chicken': require('../../assets/cuisines/fried-chicken.webp'),
  grills: require('../../assets/cuisines/grills.webp'),
  healthy: require('../../assets/cuisines/healthy.webp'),
  koshary: require('../../assets/cuisines/koshary.webp'),
  pasta: require('../../assets/cuisines/pasta.webp'),
  pies: require('../../assets/cuisines/pies.webp'),
  pizza: require('../../assets/cuisines/pizza.webp'),
  sandwiches: require('../../assets/cuisines/sandwiches.webp'),
  seafood: require('../../assets/cuisines/seafood.webp'),
  shawarma: require('../../assets/cuisines/shawarma.webp'),
};

function getCuisineArtworkKey(
  cuisineKey: string,
) {
  return `src/assets/cuisines/${cuisineKey}.webp`;
}

async function loadRestaurantCuisineData() {
  // Cast locally so this screen keeps compiling even before regenerated
  // Supabase Database types include the two newly added tables.
  const nowClient =
    publicSupabase.schema('now') as any;

  const [
    cuisinesResult,
    linksResult,
  ] = await Promise.all([
    nowClient
      .from('restaurant_cuisines')
      .select(
        'id,slug,name_ar,image_url,sort_order',
      )
      .eq('is_active', true)
      .order('sort_order', {
        ascending: true,
      })
      .order('name_ar', {
        ascending: true,
      }),

    nowClient
      .from('store_restaurant_cuisines')
      .select('store_id,cuisine_id')
      .eq('is_active', true),
  ]);

  if (cuisinesResult.error) {
    throw cuisinesResult.error;
  }

  if (linksResult.error) {
    throw linksResult.error;
  }

  const cuisineRows =
    (cuisinesResult.data ?? []) as
      RestaurantCuisineRow[];

  const linkRows =
    (linksResult.data ?? []) as
      StoreRestaurantCuisineRow[];

  const cuisines: CuisineItem[] =
    cuisineRows.map((row) => ({
      id: row.id,
      key: row.slug,
      label: row.name_ar,
      imageUrl: row.image_url,
      fallbackImage:
        CUISINE_FALLBACK_IMAGES[
          row.slug
        ],
      sortOrder: row.sort_order,
    }));

  const links: StoreCuisineLink[] =
    linkRows.map((row) => ({
      storeId: row.store_id,
      cuisineId: row.cuisine_id,
    }));

  return {
    cuisines,
    links,
  };
}

function getFirstValidNumber(
  values: Array<
    number | null | undefined
  >,
): number | null {
  for (const value of values) {
    if (
      typeof value === 'number' &&
      Number.isFinite(value)
    ) {
      return value;
    }
  }

  return null;
}

function getStoreRatingInfo(
  store: StoreSummary,
): StoreRatingInfo {
  const ratingStore =
    store as StoreSummary &
      StoreRatingFields;

  const ratingCount =
    getFirstValidNumber([
      ratingStore.ratingCount,
      ratingStore.ratingsCount,
      ratingStore.reviewCount,
      ratingStore.reviewsCount,
      ratingStore.totalRatings,
      ratingStore.totalReviews,

      ratingStore.rating_count,
      ratingStore.ratings_count,
      ratingStore.review_count,
      ratingStore.reviews_count,
      ratingStore.total_ratings,
      ratingStore.total_reviews,
    ]);

  const rating =
    getFirstValidNumber([
      ratingStore.averageRating,
      ratingStore.average_rating,
      store.rating,
    ]);

  const hasExplicitRatingsFlag =
    ratingStore.hasRatings === true ||
    ratingStore.hasReviews === true ||
    ratingStore.has_ratings === true ||
    ratingStore.has_reviews === true;

  const hasRealRating =
    rating !== null &&
    rating > 0 &&
    rating <= 5 &&
    (
      hasExplicitRatingsFlag ||
      (
        ratingCount !== null &&
        ratingCount > 0
      )
    );

  if (!hasRealRating) {
    return {
      hasRatings: false,
      rating: null,
    };
  }

  return {
    hasRatings: true,
    rating,
  };
}

function getStoreLogoUrl(
  store: StoreSummary,
): string | null {
  const storeVisual =
    store as StoreSummary &
      StoreVisualFields;

  return (
    storeVisual.logoUrl ??
    storeVisual.logo_url ??
    null
  );
}

function getStoreCoverUrl(
  store: StoreSummary,
): string | null {
  const storeVisual =
    store as StoreSummary &
      StoreVisualFields;

  return (
    storeVisual.coverImageUrl ??
    storeVisual.cover_image_url ??
    null
  );
}

function getStoreInitial(
  store: StoreSummary,
): string {
  const source =
    (store.name || '').trim();

  if (!source) {
    return '•';
  }

  return source.charAt(0);
}

function prefetchRestaurantImages(
  stores: StoreSummary[],
) {
  const urls = Array.from(
    new Set(
      stores
        .slice(0, 8)
        .flatMap((store) => [
          getStoreCoverUrl(store),
          getStoreLogoUrl(store),
        ])
        .filter(
          (url): url is string =>
            Boolean(url),
        ),
    ),
  );

  if (urls.length === 0) {
    return;
  }

  void ExpoImage.prefetch(
    urls,
    'memory-disk',
  ).catch(() => {
    // Prefetch is an optimization only. Normal image loading still works.
  });
}

function discountLabel(store: StoreSummary): string {
  const offer = store.menuDiscount;
  if (!offer || store.isManuallyClosed ||
      !Number.isInteger(offer.percent) || offer.percent < 1 || offer.percent > 100) {
    return '';
  }

  return offer.uniform
    ? `خصم ${offer.percent}%`
    : `خصم يصل إلى ${offer.percent}%`;
}

function StoreArtwork({
  priority = 'normal',
  store,
}: {
  priority?: 'high' | 'normal' | 'low';
  store: StoreSummary;
}) {
  const [
    coverFailed,
    setCoverFailed,
  ] = useState(false);

  const [
    logoFailed,
    setLogoFailed,
  ] = useState(false);

  const coverUrl =
    getStoreCoverUrl(store);

  const logoUrl =
    getStoreLogoUrl(store);

  const canShowCover =
    Boolean(coverUrl) &&
    !coverFailed;

  const canShowLogo =
    Boolean(logoUrl) &&
    !logoFailed;

  return (
    <View style={styles.storeArtwork}>
      <View style={styles.storeCoverClip}>
        {canShowCover ? (
          <ExpoImage
            accessibilityLabel={`صورة الغلاف الخاصة بـ ${store.name}`}
            cachePolicy="memory-disk"
            contentFit="cover"
            priority={priority}
            recyclingKey={`restaurant-cover-${store.id}`}
            source={coverUrl ?? ''}
            style={
              styles.storeCoverImage
            }
            transition={120}
            onError={() => {
              setCoverFailed(true);
            }}
          />
        ) : (
          <View
            style={
              styles.storeCoverFallback
            }
          >
            <Text
              style={
                styles.storeCoverFallbackText
              }
            >
              {getStoreInitial(store)}
            </Text>
          </View>
        )}

        {store.isManuallyClosed && (
          <View
            style={styles.closedOverlay}
          >
            <Text
              style={
                styles.closedOverlayText
              }
            >
              مغلق
            </Text>
          </View>
        )}
      </View>

      <View style={styles.logoBadge}>
        {canShowLogo ? (
          <ExpoImage
            accessibilityLabel={`لوجو ${store.name}`}
            cachePolicy="memory-disk"
            contentFit="contain"
            priority={priority}
            recyclingKey={`restaurant-logo-${store.id}`}
            source={logoUrl ?? ''}
            style={styles.logoImage}
            transition={100}
            onError={() => {
              setLogoFailed(true);
            }}
          />
        ) : (
          <View
            style={styles.logoFallback}
          >
            <Text
              style={
                styles.logoFallbackText
              }
            >
              {getStoreInitial(store)}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

function restaurantSearchKey(value: string) {
  return value.toLowerCase()
    .replace(/[\u0640\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\s_-]+/g, '');
}

function recentRestaurants(orders: Order[], stores: StoreSummary[]) {
  const available = new Map(stores.map(store => [store.id, store]));
  const latest = new Map<string, number>();
  for (const order of orders) {
    if (order.status !== 'delivered' || !available.has(order.storeId)) continue;
    const timestamp = Date.parse(order.deliveredAt ?? order.updatedAt ?? order.createdAt) || 0;
    latest.set(order.storeId, Math.max(timestamp, latest.get(order.storeId) ?? 0));
  }
  return stores.filter(store => latest.has(store.id)).sort((a, b) =>
    (latest.get(b.id) ?? 0) - (latest.get(a.id) ?? 0),
  );
}

function ReorderTile({ store, size, onOpen }: {
  store: StoreSummary;
  size: number;
  onOpen: (store: StoreSummary) => void;
}) {
  const url = getStoreLogoUrl(store);
  const [failed, setFailed] = useState(false);
  const offer = !!discountLabel(store) ||
    (store.hasExplicitDeliveryFee === true && store.deliveryFee === 0);
  const minutes = store.estimatedDeliveryMinutes ?? 0;
  const badge = store.isManuallyClosed ? 'مغلق' : offer ? 'عروض' :
    minutes > 0 && minutes <= 30 ? 'سريع' : '';

  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={[store.name, badge].filter(Boolean).join('، ')}
      onPress={() => onOpen(store)}
      style={({ pressed }) => [styles.reorderTile, { width: size }, pressed && styles.pressed]}>
      <View style={styles.reorderLogo}>
        {url && !failed ? (
          <ExpoImage source={url} contentFit="contain" style={StyleSheet.absoluteFill}
            cachePolicy="memory-disk" onError={() => setFailed(true)} />
        ) : (
          <Text numberOfLines={2} style={styles.reorderFallback}>{store.name}</Text>
        )}
      </View>
      {!!badge && (
        <View style={[styles.reorderBadge, badge === 'عروض' && styles.reorderOffer]}>
          {badge === 'سريع' && <Ionicons name="rocket" color="#696969" size={12} />}
          <Text style={styles.reorderBadgeText}>{badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

function ReorderRail({ stores, onOpen }: {
  stores: StoreSummary[];
  onOpen: (store: StoreSummary) => void;
}) {
  const auth = useAuthSession();
  const userId = auth.status === 'anonymous' || auth.status === 'signedIn'
    ? auth.session.user.id : null;
  const hydrated = useOrdersStore(state => state.hasHydrated);
  const orders = useOrdersStore(state =>
    userId && state.ownerUserId === userId ? state.orders : null,
  );
  const recent = useMemo(() => recentRestaurants(orders ?? [], stores), [orders, stores]);
  // Home may have lost focus before its initial history request completed.
  useHomeOrdersSync({
    currentUserId: userId,
    hasHydrated: hydrated,
    hasActiveOrders: !!orders?.some(o => o.status !== 'delivered' && o.status !== 'cancelled'),
  });
  const scroll = useRef<ScrollView>(null);
  const { width } = useWindowDimensions();
  const size = Math.round(Math.min(width, NAVIENTY_NOW_LAYOUT.contentMaxWidth) * 0.21);
  if (!recent.length) return null;

  return (
    <View style={styles.reorderSection}>
      <Text accessibilityRole="header" style={styles.reorderTitle}>
        اطلب من جديد
      </Text>
      <ScrollView horizontal ref={scroll} showsHorizontalScrollIndicator={false}
        style={styles.reorderScroll} contentContainerStyle={styles.reorderItems}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
        {recent.map(store => (
          <ReorderTile key={store.id + getStoreLogoUrl(store)} store={store} size={size} onOpen={onOpen} />
        ))}
      </ScrollView>
    </View>
  );
}

function BackArrowIcon() {
  return (
    <Ionicons
      color={
        NAVIENTY_NOW_COLORS.text
      }
      name="arrow-back-outline"
      size={20}
    />
  );
}

export default function RestaurantsScreen() {
  const router = useRouter();

  const params =
    useLocalSearchParams<{
      cuisine?:
        | string
        | string[];
    }>();

  const requestedCuisineParam =
    Array.isArray(
      params.cuisine,
    )
      ? params.cuisine[0]
      : params.cuisine;

  const requestedCuisineKey =
    useMemo(() => {
      const normalizedCuisine =
        (requestedCuisineParam ?? '')
          .trim()
          .toLowerCase();

      return normalizedCuisine || null;
    }, [requestedCuisineParam]);

  const cuisinesPreviewScrollRef =
    useRef<ScrollView | null>(null);

  const savedServiceAreaId =
    useCustomerStore(
      (state) =>
        state.locationServiceAreaId,
    );

  const [, setCategory] =
    useState<BootstrapCategory | null>(
      null,
    );

  const [stores, setStores] =
    useState<StoreSummary[]>([]);

  const [cuisines, setCuisines] =
    useState<CuisineItem[]>([]);

  const [
    storeCuisineLinks,
    setStoreCuisineLinks,
  ] = useState<StoreCuisineLink[]>([]);

  const [
    selectedCuisineKeys,
    setSelectedCuisineKeys,
  ] = useState<string[]>([]);

  const [
    draftCuisineKeys,
    setDraftCuisineKeys,
  ] = useState<string[]>([]);

  const [
    isCuisinesModalVisible,
    setIsCuisinesModalVisible,
  ] = useState(false);

  const [
    closedStoreNotice,
    setClosedStoreNotice,
  ] = useState<StoreSummary | null>(
    null,
  );

  const [
    isLoading,
    setIsLoading,
  ] = useState(true);

  const [
    errorMessage,
    setErrorMessage,
  ] = useState<string | null>(null);

  /*
   * Home discovery can deep-link directly into a cuisine:
   *
   * /category/restaurants?cuisine=pizza
   *
   * The route only seeds the filter when the parameter changes.
   * After that, the customer can clear or switch cuisines normally
   * without this effect forcing the original selection back on.
   */
  useEffect(() => {
    if (!requestedCuisineKey) {
      return;
    }

    const requestedCuisine =
      cuisines.find(
        (cuisine) =>
          cuisine.key ===
          requestedCuisineKey,
      );

    if (!requestedCuisine) {
      return;
    }

    setSelectedCuisineKeys([
      requestedCuisine.key,
    ]);

    setDraftCuisineKeys([
      requestedCuisine.key,
    ]);
  }, [
    cuisines,
    requestedCuisineKey,
  ]);

  async function loadRestaurants() {
    try {
      setIsLoading(true);
      setErrorMessage(null);

      const [
        bootstrap,
        loadedStores,
        cuisineData,
      ] = await Promise.all([
        getAppBootstrap(),
        listStores({
          categorySlug:
            RESTAURANTS_SLUG,
          serviceAreaId:
            savedServiceAreaId ??
            undefined,
        }),
        loadRestaurantCuisineData(),
      ]);

      const loadedCategory =
        (
          bootstrap.store_categories as
            BootstrapCategory[]
        ).find(
          (item) =>
            item.slug ===
            RESTAURANTS_SLUG,
        ) ?? null;

      prefetchRestaurantImages(
        loadedStores,
      );

      setCategory(loadedCategory);
      setStores(loadedStores);
      setCuisines(cuisineData.cuisines);
      setStoreCuisineLinks(
        cuisineData.links,
      );

      const activeCuisineKeys =
        new Set(
          cuisineData.cuisines.map(
            (cuisine) => cuisine.key,
          ),
        );

      setSelectedCuisineKeys(
        (currentKeys) =>
          currentKeys.filter((key) =>
            activeCuisineKeys.has(key),
          ),
      );

      setDraftCuisineKeys(
        (currentKeys) =>
          currentKeys.filter((key) =>
            activeCuisineKeys.has(key),
          ),
      );
    } catch (error) {
      setCategory(null);
      setStores([]);
      setCuisines([]);
      setStoreCuisineLinks([]);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'تعذر تحميل المطاعم.',
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadRestaurants();
  }, [savedServiceAreaId]);

  // Refresh offers after the public catalog's 60s TTL, without blocking browsing.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function refreshOffers() {
        if (AppState.currentState !== 'active') return;
        try {
          const fresh = await listStores({
            categorySlug: RESTAURANTS_SLUG,
            serviceAreaId: savedServiceAreaId ?? undefined,
          });
          if (active) setStores(fresh);
        } catch {
          // Keep the last successful list on transient network failures.
        }
      }

      const timer = setInterval(() => void refreshOffers(), 61000);
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refreshOffers();
      });
      void refreshOffers();
      return () => {
        active = false;
        clearInterval(timer);
        subscription.remove();
      };
    }, [savedServiceAreaId]),
  );

  const previewCuisines = cuisines;

  const storeCuisineKeysByStore =
    useMemo(() => {
      const cuisineKeyById =
        new Map(
          cuisines.map((cuisine) => [
            cuisine.id,
            cuisine.key,
          ]),
        );

      const mapping =
        new Map<string, Set<string>>();

      for (const link of storeCuisineLinks) {
        const cuisineKey =
          cuisineKeyById.get(
            link.cuisineId,
          );

        if (!cuisineKey) {
          continue;
        }

        const currentKeys =
          mapping.get(link.storeId) ??
          new Set<string>();

        currentKeys.add(cuisineKey);
        mapping.set(
          link.storeId,
          currentKeys,
        );
      }

      return mapping;
    }, [
      cuisines,
      storeCuisineLinks,
    ]);

  const listRef = useRef<FlatList<StoreSummary>>(null);
  const [query, setQuery] = useState('');
  const searchKey = restaurantSearchKey(query);

  function changeSearch(value: string) {
    setQuery(value);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }

  const visibleStores =
    useMemo(() => {
      const selectedCuisineKeySet =
        new Set(selectedCuisineKeys);

      const filtered =
        stores.filter((store) => {
          if (searchKey &&
              !restaurantSearchKey(store.name).includes(searchKey) &&
              !restaurantSearchKey(store.slug).includes(searchKey)) {
            return false;
          }

          if (
            selectedCuisineKeySet.size > 0
          ) {
            const storeCuisineKeys =
              storeCuisineKeysByStore.get(
                store.id,
              );

            const matchesCuisine =
              storeCuisineKeys
                ? Array.from(
                    selectedCuisineKeySet,
                  ).some((key) =>
                    storeCuisineKeys.has(
                      key,
                    ),
                  )
                : false;

            if (!matchesCuisine) {
              return false;
            }
          }

          return true;
        });

      // now.list_stores orders by is_featured DESC, sort_order, name_ar.
      // Stable sort keeps that order in each group even after cuisine filtering.
      return filtered.sort(
        (first, second) =>
          Number(first.isManuallyClosed) - Number(second.isManuallyClosed),
      );
    }, [
      searchKey,
      selectedCuisineKeys,
      storeCuisineKeysByStore,
      stores,
    ]);

  useEffect(() => {
    if (isLoading || errorMessage || query.trim().length < 2) return;
    const timer = setTimeout(() => measure('lookup',undefined,undefined,visibleStores.length,query),850);
    return () => clearTimeout(timer);
  },[query,visibleStores.length,isLoading,errorMessage]);

  /*
   * Warm the memory/disk cache for the restaurants that are currently
   * at the top of the filtered list. This also runs when a cuisine filter
   * changes, so the newly visible restaurants do not wait for cold images.
   */
  useEffect(() => {
    prefetchRestaurantImages(
      visibleStores,
    );
  }, [visibleStores]);

  function toggleSelectedCuisine(
    cuisineKey: string,
  ) {
    setSelectedCuisineKeys(
      (currentCuisineKeys) => {
        const isAlreadySelected =
          currentCuisineKeys.includes(
            cuisineKey,
          );

        if (isAlreadySelected) {
          return [];
        }

        return [cuisineKey];
      },
    );
  }

  function closeCuisinesModal() {
    setIsCuisinesModalVisible(
      false,
    );
  }

  function toggleDraftCuisine(
    cuisineKey: string,
  ) {
    setDraftCuisineKeys(
      (currentCuisineKeys) => {
        const isAlreadySelected =
          currentCuisineKeys.includes(
            cuisineKey,
          );

        if (isAlreadySelected) {
          return [];
        }

        return [cuisineKey];
      },
    );
  }

  function applyCuisineFilters() {
    setSelectedCuisineKeys(
      draftCuisineKeys,
    );

    setIsCuisinesModalVisible(
      false,
    );
  }

  function resetCuisineFilters() {
    setDraftCuisineKeys([]);
  }

  function openRestaurant(store: StoreSummary) {
    if (store.isManuallyClosed) {
      measure('closed_store',store.id);
      setClosedStoreNotice(store);
      return;
    }
    router.push({ pathname: '/store/[id]', params: { id: store.id } });
  }

  function resetAllFilters() {
    setSelectedCuisineKeys([]);
  }

  const hasActiveFilters =
    selectedCuisineKeys.length >
    0;

  usePageReady('restaurants',!isLoading && !errorMessage);

  if (isLoading) {
    return <RestaurantsScreenSkeleton />;
  }

  if (errorMessage) {
    return (
      <View style={styles.stateScreen}>
        <Text style={styles.stateIcon}>
          🍽️
        </Text>

        <Text style={styles.stateTitle}>
          تعذر فتح المطاعم
        </Text>

        <Text
          style={
            styles.stateDescription
          }
        >
          {errorMessage}
        </Text>

        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.retryButton,
            pressed &&
              styles.pressed,
          ]}
          onPress={() => {
            void loadRestaurants();
          }}
        >
          <Text
            style={
              styles.retryButtonText
            }
          >
            إعادة المحاولة
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <SafeAreaView
      style={styles.screen}
      edges={['top']}
    >
      <StatusBar
        style="dark"
      />

      <View
        style={
          styles.pageShell
        }
      >
        <View
          style={styles.header}
        >
          <Pressable
            accessibilityLabel="العودة"
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.backButton,

              pressed &&
                styles.headerButtonPressed,
            ]}
            onPress={() =>
              router.back()
            }
          >
            <BackArrowIcon />
          </Pressable>

          <View style={styles.headerSearchEntry}>
            <Ionicons name="search-outline" size={19} color="#8C8C8C" />
            <TextInput
              value={query}
              onChangeText={changeSearch}
              placeholder="ابحث باسم المطعم"
              placeholderTextColor="#696969"
              accessibilityLabel="ابحث باسم المطعم"
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              style={styles.restaurantSearchInput}
            />
            {query.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="مسح البحث"
                hitSlop={10} onPress={() => changeSearch('')}>
                <Ionicons name="close-circle" color="#797979" size={20} />
              </Pressable>
            )}
          </View>
        </View>

        <FlatList
          ref={listRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={
            styles.pageContent
          }
          data={visibleStores}
          initialNumToRender={4}
          keyExtractor={(store) =>
            store.id
          }
          maxToRenderPerBatch={4}
          removeClippedSubviews={
            Platform.OS === 'android'
          }
          showsVerticalScrollIndicator={
            false
          }
          updateCellsBatchingPeriod={50}
          windowSize={5}
          ItemSeparatorComponent={() => (
            <View
              style={
                styles.storeListSeparator
              }
            />
          )}
          ListHeaderComponent={
            <View style={[styles.container, !!searchKey && { display: 'none' }]}>
              <RestaurantCards areaId={savedServiceAreaId} />
              <ReorderRail stores={stores} onOpen={openRestaurant} />
              <ScrollView
                horizontal
                contentContainerStyle={
                  styles.cuisinesPreviewContent
                }
                key="restaurants-cuisines-exact-order"
                ref={
                  cuisinesPreviewScrollRef
                }
                showsHorizontalScrollIndicator={
                  false
                }
                style={
                  styles.cuisinesPreview
                }
                onContentSizeChange={() =>
                  cuisinesPreviewScrollRef.current?.scrollToEnd(
                    {
                      animated: false,
                    },
                  )
                }
              >
                {previewCuisines.map(
                  (cuisine) => (
                    <CuisinePreviewItem
                      key={cuisine.key}
                      active={selectedCuisineKeys.includes(
                        cuisine.key,
                      )}
                      cuisine={cuisine}
                      onPress={() =>
                        toggleSelectedCuisine(
                          cuisine.key,
                        )
                      }
                    />
                  ),
                )}
              </ScrollView>

              {hasActiveFilters && (
                <View
                  style={
                    styles.clearFiltersRow
                  }
                >
                  <Pressable
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.clearFiltersButton,
                      pressed &&
                        styles.pressed,
                    ]}
                    onPress={() => {
                      changeSearch('');
                      resetAllFilters();
                    }}
                  >
                    <Text
                      style={
                        styles.clearFiltersText
                      }
                    >
                      مسح الفلاتر
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          }
          ListEmptyComponent={
            <View style={styles.container}>
              <View
                style={styles.emptyCard}
              >
                <Text
                  style={
                    styles.emptyIcon
                  }
                >
                  🔎
                </Text>

                <Text
                  style={
                    styles.emptyTitle
                  }
                >
                  لا توجد نتائج
                </Text>

                <Text
                  style={
                    styles.emptyDescription
                  }
                >
                  {searchKey ? 'جرّب اسم مطعم تاني أو امسح البحث' : 'جرّب اختيار مطبخ مختلف أو إزالة بعض الفلاتر.'}
                </Text>

                {(hasActiveFilters || !!searchKey) && (
                  <Pressable
                    accessibilityRole="button"
                    style={({
                      pressed,
                    }) => [
                      styles.emptyResetButton,
                      pressed &&
                        styles.pressed,
                    ]}
                    onPress={() => {
                      changeSearch('');
                      resetAllFilters();
                    }}
                  >
                    <Text
                      style={
                        styles.emptyResetButtonText
                      }
                    >
                      عرض كل المطاعم
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          }
          renderItem={({
            item: store,
            index: storeIndex,
          }) => {
            const ratingInfo =
              getStoreRatingInfo(
                store,
              );

            // Match the fee for the customer's selected delivery area.
            const discount = store.isManuallyClosed ? '' : restaurantDeal(
              store.menuDiscountLabel, store.menuDiscount?.displayPercent ?? store.menuDiscount?.percent,
            );
            const hasFreeDelivery =
              Boolean(savedServiceAreaId) &&
              store.hasExplicitDeliveryFee === true &&
              store.deliveryFee === 0;

            return (
              <View
                style={
                  styles.storeListItem
                }
              >
                <Pressable
                  accessibilityLabel={
                    store.isManuallyClosed
                      ? `${store.name} مغلق`
                      : [`فتح ${store.name}`, discount, store.exclusiveLabel].filter(Boolean).join('، ')
                  }
                  accessibilityRole="button"
                  style={({
                    pressed,
                  }) => [
                    styles.storeRow,
                    store.isManuallyClosed &&
                      styles.storeRowClosed,
                    pressed &&
                      styles.storeRowPressed,
                  ]}
                  onPress={() => openRestaurant(store)}
                >
                  <StoreArtwork
                    priority={
                      storeIndex < 4
                        ? 'high'
                        : 'normal'
                    }
                    store={store}
                  />

                  <View
                    style={[
                      styles.storeBody,
                      store.isManuallyClosed &&
                        styles.storeBodyClosed,
                    ]}
                  >
                    <View
                      style={[
                        styles.storeNameRow,
                        store.isManuallyClosed &&
                          styles.storeNameRowClosed,
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.storeName,
                          store.isManuallyClosed &&
                            styles.storeNameClosed,
                        ]}
                      >
                        {store.name}
                      </Text>
                    </View>

                    {store.isManuallyClosed ? (
                      <View
                        style={
                          styles.closedStoreMetaRow
                        }
                      >
                        {ratingInfo.hasRatings &&
                        ratingInfo.rating !==
                          null ? (
                          <View
                            style={
                              styles.closedRatingGroup
                            }
                          >
                            <Text
                              style={
                                styles.closedRatingStar
                              }
                            >
                              ★
                            </Text>

                            <Text
                              style={
                                styles.closedMetaText
                              }
                            >
                              {ratingInfo.rating.toFixed(
                                1,
                              )}
                            </Text>
                          </View>
                        ) : (
                          <Text
                            style={
                              styles.closedMetaText
                            }
                          >
                            New
                          </Text>
                        )}
                      </View>
                    ) : (
                      <View
                        style={
                          styles.storeMetaRow
                        }
                      >
                        {ratingInfo.hasRatings &&
                        ratingInfo.rating !==
                          null ? (
                          <>
                            <Text
                              style={
                                styles.ratingStar
                              }
                            >
                              ★
                            </Text>

                            <Text
                              style={
                                styles.ratingText
                              }
                            >
                              {ratingInfo.rating.toFixed(
                                1,
                              )}
                            </Text>
                          </>
                        ) : (
                          <Text
                            style={
                              styles.newStoreText
                            }
                          >
                            New
                          </Text>
                        )}
                      </View>
                    )}

                    <RestaurantBadges deal={discount} exclusive={store.exclusiveLabel} alignEnd />
                    {hasFreeDelivery && (
                      <View style={styles.offerRow}>
                        <View style={styles.offerBadge}>
                          <Text style={styles.offerBadgeText}>توصيل مجاني</Text>
                        </View>
                      </View>
                    )}
                  </View>
                </Pressable>
              </View>
            );
          }}
        />

        <ClosedStoreNotice
          store={closedStoreNotice}
          onClose={() =>
            setClosedStoreNotice(null)
          }
        />

        <CuisinesModal
          cuisines={cuisines}
          draftCuisineKeys={
            draftCuisineKeys
          }
          visible={
            isCuisinesModalVisible
          }
          onApply={
            applyCuisineFilters
          }
          onClose={
            closeCuisinesModal
          }
          onReset={
            resetCuisineFilters
          }
          onToggleCuisine={
            toggleDraftCuisine
          }
        />
      </View>
    </SafeAreaView>
  );
}

function ClosedStoreNotice({
  onClose,
  store,
}: {
  onClose: () => void;
  store: StoreSummary | null;
}) {
  return (
    <Modal
      animationType="fade"
      statusBarTranslucent
      transparent
      visible={Boolean(store)}
      onRequestClose={onClose}
    >
      <View
        style={
          styles.closedNoticeModal
        }
      >
        <Pressable
          accessibilityLabel="إغلاق التنبيه"
          style={
            styles.closedNoticeBackdrop
          }
          onPress={onClose}
        />

        <View
          style={
            styles.closedNoticeCard
          }
        >
          <Pressable
            accessibilityLabel="إغلاق"
            accessibilityRole="button"
            hitSlop={10}
            style={({ pressed }) => [
              styles.closedNoticeCloseButton,
              pressed &&
                styles.closedNoticePressed,
            ]}
            onPress={onClose}
          >
            <Text
              style={
                styles.closedNoticeCloseText
              }
            >
              ×
            </Text>
          </Pressable>

          <View
            style={
              styles.closedNoticeContent
            }
          >
            <Text
              numberOfLines={2}
              style={
                styles.closedNoticeTitle
              }
            >
              {store?.name ?? 'المطعم'} مغلق حالياً
            </Text>


          </View>

          <View
            style={
              styles.closedNoticeWarningIcon
            }
          >
            <Text
              style={
                styles.closedNoticeWarningText
              }
            >
              !
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function CuisineArtwork({
  cuisine,
  variant,
}: {
  cuisine: CuisineItem;
  variant: 'preview' | 'grid';
}) {
  const artworkStyle =
    variant === 'preview'
      ? styles.cuisinePreviewPhoto
      : styles.cuisineGridPhoto;

  if (cuisine.imageUrl) {
    return (
      <ExpoImage
        accessibilityLabel={`صورة ${cuisine.label}`}
        cachePolicy="memory-disk"
        contentFit="cover"
        source={{
          uri: cuisine.imageUrl,
        }}
        style={artworkStyle}
        transition={120}
      />
    );
  }

  if (cuisine.fallbackImage) {
    return (
      <DatabaseFirstImage
        accessibilityIgnoresInvertColors
        accessibilityLabel={`صورة ${cuisine.label}`}
        artworkKey={getCuisineArtworkKey(
          cuisine.key,
        )}
        fallbackSource={
          cuisine.fallbackImage
        }
        resizeMode="cover"
        style={artworkStyle}
      />
    );
  }

  return (
    <View
      style={[
        artworkStyle,
        styles.cuisineArtworkFallback,
      ]}
    >
      <Ionicons
        color="#8C8C8C"
        name="restaurant-outline"
        size={28}
      />
    </View>
  );
}

function CuisinePreviewItem({
  active,
  cuisine,
  onPress,
}: {
  active: boolean;
  cuisine: CuisineItem;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.cuisinePreviewItem,
        pressed &&
          styles.pressed,
      ]}
      onPress={onPress}
    >
      <View
        style={[
          styles.cuisinePreviewImage,
          active &&
            styles.cuisinePreviewImageActive,
        ]}
      >
        <CuisineArtwork
          cuisine={cuisine}
          variant="preview"
        />

        <View
          pointerEvents="none"
          style={
            styles.cuisinePreviewTitleArea
          }
        >
          <Text
            numberOfLines={2}
            style={[
              styles.cuisinePreviewLabel,
              active &&
                styles.cuisinePreviewLabelActive,
            ]}
          >
            {cuisine.label}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function CuisinesModal({
  cuisines,
  draftCuisineKeys,
  onApply,
  onClose,
  onReset,
  onToggleCuisine,
  visible,
}: {
  cuisines: CuisineItem[];
  draftCuisineKeys: string[];
  onApply: () => void;
  onClose: () => void;
  onReset: () => void;
  onToggleCuisine: (
    cuisineKey: string,
  ) => void;
  visible: boolean;
}) {
  const { height: windowHeight } =
    useWindowDimensions();

  const insets =
    useSafeAreaInsets();

  /*
   * iOS already has the footer in the correct visual position.
   * On Android the Modal can sit much closer to the system
   * navigation area, so lift only the Android footer by the
   * device's real bottom safe-area + a small optical gap.
   */
  const sheetFooterBottomPadding =
    Platform.OS === 'android'
      ? Math.max(
          48,
          insets.bottom + 24,
        )
      : 30;

  const cuisinesGridBottomPadding =
    Platform.OS === 'android'
      ? 130 +
        Math.max(
          18,
          sheetFooterBottomPadding - 30,
        )
      : 130;

  const viewResultsButtonHeight =
    Platform.OS === 'android'
      ? 54
      : 62;

  const viewResultsButtonFontSize =
    Platform.OS === 'android'
      ? 16
      : 18;

  const sheetTranslateY =
    useRef(
      new Animated.Value(
        windowHeight,
      ),
    ).current;

  const isClosingRef =
    useRef(false);

  const cuisineScrollOffsetRef =
    useRef(0);

  useEffect(() => {
    if (!visible) {
      return;
    }

    isClosingRef.current = false;

    sheetTranslateY.stopAnimation();

    sheetTranslateY.setValue(
      windowHeight,
    );

    Animated.spring(
      sheetTranslateY,
      {
        toValue: 0,
        useNativeDriver: true,
        damping: 24,
        stiffness: 240,
        mass: 0.85,
      },
    ).start();
  }, [
    sheetTranslateY,
    visible,
    windowHeight,
  ]);

  function animateSheetBack() {
    Animated.spring(
      sheetTranslateY,
      {
        toValue: 0,
        useNativeDriver: true,
        damping: 22,
        stiffness: 260,
        mass: 0.8,
      },
    ).start();
  }

  function requestClose() {
    if (isClosingRef.current) {
      return;
    }

    isClosingRef.current = true;

    sheetTranslateY.stopAnimation();

    Animated.timing(
      sheetTranslateY,
      {
        toValue: windowHeight,
        duration: 220,
        useNativeDriver: true,
      },
    ).start(() => {
      isClosingRef.current = false;
      onClose();
    });
  }

  function requestApply() {
    if (isClosingRef.current) {
      return;
    }

    isClosingRef.current = true;

    sheetTranslateY.stopAnimation();

    Animated.timing(
      sheetTranslateY,
      {
        toValue: windowHeight,
        duration: 220,
        useNativeDriver: true,
      },
    ).start(() => {
      isClosingRef.current = false;
      onApply();
    });
  }

  const sheetPanResponder =
    useMemo(
      () =>
        PanResponder.create({
          onStartShouldSetPanResponder:
            () => false,

          onStartShouldSetPanResponderCapture:
            () => false,

          onMoveShouldSetPanResponder:
            (
              _event,
              gestureState,
            ) => {
              const isAtTop =
                cuisineScrollOffsetRef.current <=
                1;

              const isMovingDown =
                gestureState.dy >
                (Platform.OS === 'android'
                  ? 2
                  : 4);

              const isMostlyVertical =
                Math.abs(
                  gestureState.dy,
                ) >
                Math.abs(
                  gestureState.dx,
                );

              return (
                isAtTop &&
                isMovingDown &&
                isMostlyVertical
              );
            },

          onMoveShouldSetPanResponderCapture:
            (
              _event,
              gestureState,
            ) => {
              const isAtTop =
                cuisineScrollOffsetRef.current <=
                1;

              const isMovingDown =
                gestureState.dy >
                (Platform.OS === 'android'
                  ? 2
                  : 4);

              const isMostlyVertical =
                Math.abs(
                  gestureState.dy,
                ) >
                Math.abs(
                  gestureState.dx,
                );

              return (
                isAtTop &&
                isMovingDown &&
                isMostlyVertical
              );
            },

          onPanResponderGrant: () => {
            sheetTranslateY.stopAnimation();
          },

          onPanResponderMove: (
            _event,
            gestureState,
          ) => {
            sheetTranslateY.setValue(
              Math.min(
                windowHeight,
                Math.max(
                  0,
                  gestureState.dy,
                ),
              ),
            );
          },

          onPanResponderRelease: (
            _event,
            gestureState,
          ) => {
            const shouldClose =
              gestureState.dy >
                (Platform.OS === 'android'
                  ? 82
                  : 110) ||
              (
                gestureState.dy > 20 &&
                gestureState.vy >
                  (Platform.OS === 'android'
                    ? 0.68
                    : 0.9)
              );

            if (shouldClose) {
              requestClose();
              return;
            }

            animateSheetBack();
          },

          onPanResponderTerminate:
            () => {
              animateSheetBack();
            },

          onPanResponderTerminationRequest:
            () => false,

          onShouldBlockNativeResponder:
            () => true,
        }),
      [
        sheetTranslateY,
        windowHeight,
      ],
    );

  /*
   * Android fix:
   *
   * The native ScrollView can claim the gesture before the parent sheet.
   * The visible handle therefore owns the touch immediately on Android.
   * This guarantees that dragging from the grey handle always moves the
   * complete sheet down.
   */
  const handlePanResponder =
    useMemo(
      () =>
        PanResponder.create({
          onStartShouldSetPanResponder:
            () =>
              Platform.OS === 'android',

          onStartShouldSetPanResponderCapture:
            () =>
              Platform.OS === 'android',

          onMoveShouldSetPanResponder:
            (
              _event,
              gestureState,
            ) => {
              const isMovingDown =
                gestureState.dy > 1;

              const isMostlyVertical =
                Math.abs(
                  gestureState.dy,
                ) >
                Math.abs(
                  gestureState.dx,
                );

              return (
                isMovingDown &&
                isMostlyVertical
              );
            },

          onMoveShouldSetPanResponderCapture:
            (
              _event,
              gestureState,
            ) => {
              const isMovingDown =
                gestureState.dy > 1;

              const isMostlyVertical =
                Math.abs(
                  gestureState.dy,
                ) >
                Math.abs(
                  gestureState.dx,
                );

              return (
                isMovingDown &&
                isMostlyVertical
              );
            },

          onPanResponderGrant: () => {
            sheetTranslateY.stopAnimation();
          },

          onPanResponderMove: (
            _event,
            gestureState,
          ) => {
            const nextTranslateY =
              Math.min(
                windowHeight,
                Math.max(
                  0,
                  gestureState.dy,
                ),
              );

            sheetTranslateY.setValue(
              nextTranslateY,
            );
          },

          onPanResponderRelease: (
            _event,
            gestureState,
          ) => {
            const shouldClose =
              gestureState.dy >
                (Platform.OS === 'android'
                  ? 64
                  : 100) ||
              (
                gestureState.dy > 16 &&
                gestureState.vy >
                  (Platform.OS === 'android'
                    ? 0.55
                    : 0.85)
              );

            if (shouldClose) {
              requestClose();
              return;
            }

            animateSheetBack();
          },

          onPanResponderTerminate:
            () => {
              animateSheetBack();
            },

          onPanResponderTerminationRequest:
            () => false,

          onShouldBlockNativeResponder:
            () => true,
        }),
      [
        sheetTranslateY,
        windowHeight,
      ],
    );

  return (
    <Modal
      animationType="none"
      statusBarTranslucent
      transparent
      visible={visible}
      onRequestClose={
        requestClose
      }
    >
      <View
        style={
          styles.modalBackdrop
        }
      >
        <Pressable
          accessibilityLabel="إغلاق قائمة المطابخ"
          style={
            styles.modalBackdropPressable
          }
          onPress={
            requestClose
          }
        />

        <Animated.View
          style={[
            styles.cuisinesSheet,
            {
              transform: [
                {
                  translateY:
                    sheetTranslateY,
                },
              ],
            },
          ]}
          {...sheetPanResponder.panHandlers}
        >
          <View
            style={
              styles.sheetDragArea
            }
          >
            <View
              collapsable={false}
              style={
                styles.sheetHandleTouchArea
              }
              {...handlePanResponder.panHandlers}
            >
              <View
                style={
                  styles.sheetHandle
                }
              />
            </View>

            <View
              style={
                styles.sheetHeader
              }
            >
              <Pressable
                accessibilityLabel="إغلاق"
                accessibilityRole="button"
                hitSlop={8}
                style={({
                  pressed,
                }) => [
                  styles.sheetCircleButton,
                  pressed &&
                    styles.pressed,
                ]}
                onPress={
                  requestClose
                }
              >
                <Text
                  style={
                    styles.sheetCloseIcon
                  }
                >
                  ×
                </Text>
              </Pressable>

              <Text
                style={
                  styles.sheetTitle
                }
              >
                المطابخ
              </Text>

              <Pressable
                accessibilityRole="button"
                style={({
                  pressed,
                }) => [
                  styles.resetCuisineButton,
                  pressed &&
                    styles.pressed,
                ]}
                onPress={onReset}
              >
                <Text
                  style={
                    styles.resetCuisineButtonText
                  }
                >
                  إعادة
                </Text>
              </Pressable>
            </View>
          </View>

          <ScrollView
            contentContainerStyle={[
              styles.cuisinesGrid,
              {
                paddingBottom:
                  cuisinesGridBottomPadding,
              },
            ]}
            showsVerticalScrollIndicator={
              false
            }
            bounces={
              Platform.OS === 'ios'
            }
            nestedScrollEnabled
            overScrollMode="never"
            scrollEventThrottle={16}
            onScroll={(event) => {
              cuisineScrollOffsetRef.current =
                Math.max(
                  0,
                  event.nativeEvent.contentOffset
                    .y,
                );
            }}
          >
            {[...cuisines]
              .reverse()
              .map(
                (cuisine) => {
                  const active =
                    draftCuisineKeys.includes(
                      cuisine.key,
                    );

                  return (
                    <Pressable
                      key={
                        cuisine.key
                      }
                      accessibilityRole="button"
                      style={({
                        pressed,
                      }) => [
                        styles.cuisineGridItem,
                        pressed &&
                          styles.pressed,
                      ]}
                      onPress={() =>
                        onToggleCuisine(
                          cuisine.key,
                        )
                      }
                    >
                      <View
                        style={[
                          styles.cuisineGridImage,
                          active &&
                            styles.cuisineGridImageActive,
                        ]}
                      >
                        <CuisineArtwork
                          cuisine={cuisine}
                          variant="grid"
                        />

                      </View>

                      <Text
                        numberOfLines={
                          1
                        }
                        style={[
                          styles.cuisineGridLabel,
                          active &&
                            styles.cuisineGridLabelActive,
                        ]}
                      >
                        {cuisine.label}
                      </Text>
                    </Pressable>
                  );
                },
              )}
          </ScrollView>

          <View
            style={[
              styles.sheetFooter,
              {
                paddingBottom:
                  sheetFooterBottomPadding,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              style={({
                pressed,
              }) => [
                styles.viewResultsButton,
                {
                  minHeight:
                    viewResultsButtonHeight,
                },
                pressed &&
                  styles.pressed,
              ]}
              onPress={
                requestApply
              }
            >
              <Text
                style={[
                  styles.viewResultsButtonText,
                  {
                    fontSize:
                      viewResultsButtonFontSize,
                  },
                ]}
              >
                عرض النتائج
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: '#FFFFFF',
    flex: 1,
  },

  pageShell: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    flex: 1,
    maxWidth: 560,
    position: 'relative',
    width: '100%',
  },

  header: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    /*
     * Header layout:
     * Back button stays at the FAR LEFT.
     * Search fills the remaining space immediately to its RIGHT.
     */
    flexDirection: 'row',
    gap: 10,
    paddingBottom: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    zIndex: 10,
  },

  headerSearchEntry: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    height: 42,
    backgroundColor: '#F6F6F6',
    borderColor: '#E4E4E4',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
  },

  restaurantSearchInput: {
    flex: 1,
    height: '100%',
    paddingVertical: 0,
    color: '#303030',
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  backButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#E6E6E6',
    borderRadius: 999,
    borderWidth:
      StyleSheet.hairlineWidth,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },

  headerButtonPressed: {
    backgroundColor: '#F7F7F7',
    transform: [
      {
        scale: 0.97,
      },
    ],
  },

  pageContent: {
    flexGrow: 1,
    paddingBottom: 42,
  },

  container: {
    alignSelf: 'center',
    maxWidth:
      NAVIENTY_NOW_LAYOUT.contentMaxWidth,
    width: '100%',
  },

  reorderSection: { marginTop: 17, marginBottom: 3 },
  reorderTitle: {
    color: '#202020', fontSize: 20, fontWeight: '800', textAlign: 'right',
    writingDirection: 'rtl', marginHorizontal: 16, marginBottom: 12,
  },
  reorderScroll: { direction: 'ltr' },
  reorderItems: { flexGrow: 1, flexDirection: 'row-reverse', gap: 12, paddingHorizontal: 16 },
  reorderTile: { alignItems: 'center', paddingBottom: 6 },
  reorderLogo: {
    width: '100%', aspectRatio: 1, backgroundColor: '#fff', overflow: 'hidden',
    borderWidth: 1, borderColor: '#E7E7E7', borderRadius: 16,
    justifyContent: 'center', alignItems: 'center',
  },
  reorderFallback: { textAlign: 'center', paddingHorizontal: 4, fontSize: 13, fontWeight: '700' },
  reorderBadge: {
    position: 'absolute', bottom: 0, alignSelf: 'center', flexDirection: 'row-reverse',
    alignItems: 'center', backgroundColor: '#F4F4F4', gap: 3,
    borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2,
  },
  reorderOffer: { backgroundColor: '#E0FF35' },
  reorderBadgeText: { color: '#222', fontSize: 12, fontWeight: '700' },

  cuisinesPreview: {
    backgroundColor: '#FFFFFF',
    direction: 'ltr',
  },

  cuisinesPreviewContent: {
    direction: 'ltr',
    flexDirection: 'row-reverse',
    gap: 9,
    paddingBottom: 12,
    paddingHorizontal:
      NAVIENTY_NOW_LAYOUT.pageGutter,
    paddingTop: 12,
  },

  cuisinePreviewItem: {
    borderRadius: 18,
    flexShrink: 0,
    shadowColor: '#111111',
    shadowOffset: {
      height: 1,
      width: 0,
    },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    width: 96,
  },

  cuisinePreviewImage: {
    backgroundColor: '#F5F0E9',
    borderColor: '#ECE9E5',
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    height: 136,
    overflow: 'hidden',
    position: 'relative',
    width: '100%',
  },

  cuisinePreviewImageActive: {
    borderColor:
      NAVIENTY_NOW_COLORS.primary,
    borderWidth: 1.5,
  },

  /*
   * The database artwork now owns the COMPLETE visual surface
   * of the category card. DatabaseFirstImage is still database-first,
   * while the bundled asset remains only as a safe fallback.
   */
  cuisinePreviewPhoto: {
    bottom: 0,
    height: '100%',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    width: '100%',
  },

  cuisineArtworkFallback: {
    alignItems: 'center',
    backgroundColor: '#F1F2F2',
    justifyContent: 'center',
  },

  cuisinePreviewTitleArea: {
    alignItems: 'center',
    left: 5,
    position: 'absolute',
    right: 5,
    top: 10,
    zIndex: 2,
  },

  cuisinePreviewLabel: {
    color: '#171717',
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 19,
    textAlign: 'center',
    writingDirection: 'rtl',
  },

  cuisinePreviewLabelActive: {
    color: '#171717',
    fontWeight: '700',
  },

  clearFiltersRow: {
    alignItems: 'flex-start',
    paddingHorizontal:
      NAVIENTY_NOW_LAYOUT.pageGutter,
    paddingTop: 18,
  },

  clearFiltersButton: {
    justifyContent: 'center',
    minHeight: 36,
  },

  clearFiltersText: {
    color:
      NAVIENTY_NOW_COLORS.primary,
    fontSize: 12,
    fontWeight: '900',
  },

  storeListItem: {
    alignSelf: 'center',
    maxWidth:
      NAVIENTY_NOW_LAYOUT.contentMaxWidth,
    paddingHorizontal:
      NAVIENTY_NOW_LAYOUT.pageGutter,
    width: '100%',
  },

  storeListSeparator: {
    height: 18,
  },

  storesList: {
    gap: 18,
    paddingBottom: 12,
    paddingHorizontal:
      NAVIENTY_NOW_LAYOUT.pageGutter,
    paddingTop: 14,
  },

  storeRow: {
    backgroundColor: '#FFFFFF',
    borderColor: '#ECECEF',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 2,
    overflow: 'visible',
    shadowColor: '#000000',
    shadowOffset: {
      height: 3,
      width: 0,
    },
    shadowOpacity: 0.07,
    shadowRadius: 10,
    width: '100%',
  },

  storeRowClosed: {
    opacity: 0.92,
  },

  storeRowPressed: {
    opacity: 0.82,
    transform: [
      {
        scale: 0.995,
      },
    ],
  },

  storeArtwork: {
    backgroundColor: '#EFEFEF',
    height: 176,
    position: 'relative',
    width: '100%',
  },

  storeCoverClip: {
    backgroundColor: '#EFEFEF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '100%',
    overflow: 'hidden',
    width: '100%',
  },

  storeCoverImage: {
    height: '100%',
    width: '100%',
  },

  storeCoverFallback: {
    alignItems: 'center',
    backgroundColor: '#ECECEC',
    flex: 1,
    justifyContent: 'center',
  },

  storeCoverFallbackText: {
    color: '#8B8B92',
    fontSize: 40,
    fontWeight: '900',
  },

  storeArtworkGradient: {
    backgroundColor: 'transparent',
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },

  logoBadge: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#EEEEF0',
    borderRadius: 18,
    borderWidth: 1,
    bottom: -30,
    elevation: 5,
    height: 68,
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'absolute',
    right: 16,
    shadowColor: '#000000',
    shadowOffset: {
      height: 3,
      width: 0,
    },
    shadowOpacity: 0.14,
    shadowRadius: 7,
    width: 68,
    zIndex: 8,
  },

  logoImage: {
    height: '100%',
    width: '100%',
  },

  logoFallback: {
    alignItems: 'center',
    backgroundColor: '#F7F7F8',
    flex: 1,
    justifyContent: 'center',
    width: '100%',
  },

  logoFallbackText: {
    color: '#66666C',
    fontSize: 24,
    fontWeight: '800',
  },

  closedOverlay: {
    alignItems: 'center',
    backgroundColor:
      'rgba(18,18,20,0.58)',
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 6,
  },

  closedOverlayText: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.2,
    lineHeight: 30,
    textAlign: 'center',
    textShadowColor:
      'rgba(0,0,0,0.22)',
    textShadowOffset: {
      height: 1,
      width: 0,
    },
    textShadowRadius: 3,
  },

  storeBody: {
    alignItems: 'stretch',
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    minHeight: 112,
    overflow: 'hidden',
    paddingBottom: 18,
    paddingHorizontal: 16,
    paddingTop: 38,
  },

  storeBodyClosed: {
    alignItems: 'stretch',
  },

  storeNameRow: {
    alignItems: 'center',
    flexDirection: 'row-reverse',
    justifyContent: 'flex-start',
    width: '100%',
  },

  storeNameRowClosed: {
    flexDirection: 'row-reverse',
  },

  storeName: {
    color: '#18181B',
    flex: 1,
    fontSize: 17,
    fontWeight: '500',
    letterSpacing: 0,
    lineHeight: 24,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  storeNameClosed: {
    color: '#18181B',
    fontSize: 17,
    fontWeight: '500',
    lineHeight: 24,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  proBadge: {
    alignItems: 'center',
    backgroundColor: '#8A23CF',
    borderRadius: 2,
    flexShrink: 0,
    height: 17,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },

  proBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    lineHeight: 12,
  },

  storeMetaRow: {
    alignItems: 'center',
    alignSelf: 'flex-end',
    direction: 'ltr',
    flexDirection: 'row-reverse',
    gap: 6,
    justifyContent: 'flex-start',
    marginTop: 6,
    minHeight: 22,
  },

  offerRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },

  offerBadge: {
    alignItems: 'center',
    backgroundColor: '#E6F8E9',
    borderRadius: 9,
    justifyContent: 'center',
    maxWidth: '100%',
    paddingHorizontal: 9,
    paddingVertical: 3,
  },

  offerBadgeText: {
    color: '#167A3A',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
    textAlign: 'center',
    writingDirection: 'rtl',
  },

  ratingStar: {
    color: '#F5C400',
    flexShrink: 0,
    fontSize: 18,
    lineHeight: 20,
  },

  ratingText: {
    color: '#4A4A4F',
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
    textAlign: 'right',
    writingDirection: 'ltr',
  },

  newStoreText: {
    color: '#66666B',
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
    textAlign: 'right',
    writingDirection: 'ltr',
  },

  closedStoreMetaRow: {
    alignItems: 'center',
    alignSelf: 'flex-end',
    direction: 'ltr',
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'flex-start',
    marginTop: 6,
    minHeight: 22,
  },

  closedRatingGroup: {
    alignItems: 'center',
    flexDirection: 'row-reverse',
    gap: 6,
  },

  closedRatingStar: {
    color: '#F5C400',
    fontSize: 18,
    lineHeight: 20,
  },

  closedMetaText: {
    color: '#4A4A4F',
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
    textAlign: 'right',
    writingDirection: 'ltr',
  },

  closedNoticeModal: {
    flex: 1,
    justifyContent: 'flex-end',
  },

  closedNoticeBackdrop: {
    backgroundColor:
      'rgba(18,18,20,0.28)',
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },

  closedNoticeCard: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: '#FFF4D8',
    borderRadius: 24,
    flexDirection: 'row',
    marginBottom: 18,
    marginHorizontal: 16,
    maxWidth:
      NAVIENTY_NOW_LAYOUT.contentMaxWidth,
    minHeight: 106,
    paddingHorizontal: 16,
    paddingVertical: 15,
    shadowColor: '#000000',
    shadowOffset: {
      height: 4,
      width: 0,
    },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    width: '92%',
  },

  closedNoticeCloseButton: {
    alignItems: 'center',
    flexShrink: 0,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },

  closedNoticeCloseText: {
    color: '#262626',
    fontSize: 34,
    fontWeight: '300',
    lineHeight: 34,
  },

  closedNoticeContent: {
    flex: 1,
    paddingHorizontal: 10,
  },

  closedNoticeTitle: {
    color: '#252525',
    fontSize: 15,
    fontWeight: '900',
    lineHeight: 21,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  closedNoticeDescription: {
    color: '#343434',
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 19,
    marginTop: 4,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  closedNoticeWarningIcon: {
    alignItems: 'center',
    flexShrink: 0,
    height: 38,
    justifyContent: 'center',
    marginLeft: 2,
    width: 38,
  },

  closedNoticeWarningText: {
    color: '#9A6A00',
    fontSize: 31,
    fontWeight: '900',
    lineHeight: 34,
  },

  closedNoticePressed: {
    opacity: 0.55,
  },

  emptyCard: {
    alignItems: 'center',
    backgroundColor: '#FAFAFB',
    borderColor: '#ECECEF',
    borderRadius: 22,
    borderWidth: 1,
    marginHorizontal:
      NAVIENTY_NOW_LAYOUT.pageGutter,
    marginTop: 20,
    padding: 28,
  },

  emptyIcon: {
    fontSize: 42,
  },

  emptyTitle: {
    color: '#202024',
    fontSize: 17,
    fontWeight: '900',
    marginTop: 12,
  },

  emptyDescription: {
    color: '#7A7A81',
    fontSize: 12,
    lineHeight: 20,
    marginTop: 7,
    textAlign: 'center',
  },

  emptyResetButton: {
    backgroundColor:
      NAVIENTY_NOW_COLORS.primary,
    borderRadius: 999,
    marginTop: 18,
    paddingHorizontal: 19,
    paddingVertical: 11,
  },

  emptyResetButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },

  modalBackdrop: {
    backgroundColor:
      'rgba(18,18,20,0.34)',
    flex: 1,
    justifyContent: 'flex-end',
  },

  modalBackdropPressable: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },

  cuisinesSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    height: '90%',
    overflow: 'hidden',
    paddingTop: 0,
  },

  /*
   * الجزء ده كله قابل للسحب لأسفل:
   * الـ handle + العنوان + أزرار الهيدر.
   */
  sheetDragArea: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
  },

  /*
   * زودنا مساحة اللمس حول الـ handle
   * علشان السحب يبقى أسهل.
   */
  sheetHandleTouchArea: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight:
      Platform.OS === 'android'
        ? 44
        : 28,
    paddingTop: 7,
  },

  sheetHandle: {
    alignSelf: 'center',
    backgroundColor: '#E4E4E7',
    borderRadius: 999,
    height: 5,
    width: 74,
  },

  sheetHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent:
      'space-between',
    paddingBottom: 8,
    paddingHorizontal: 24,
    paddingTop: 3,
  },

  sheetCircleButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#E3E3E6',
    borderRadius: 22,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },

  sheetCloseIcon: {
    color: '#151518',
    fontSize: 26,
    fontWeight: '300',
    lineHeight: 28,
  },

  sheetTitle: {
    color: '#18181B',
    fontSize: 18,
    fontWeight: '900',
  },

  resetCuisineButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#E3E3E6',
    borderRadius: 22,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },

  resetCuisineButtonText: {
    color: '#1C1C1F',
    fontSize: 11,
    fontWeight: '800',
  },

  cuisinesGrid: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    paddingBottom: 130,
    paddingHorizontal: 14,
    paddingTop: 15,
  },

  cuisineGridItem: {
    alignItems: 'center',
    marginBottom: 22,
    width: '25%',
  },

  cuisineGridImage: {
    alignItems: 'center',
    backgroundColor: '#F4F2EF',
    borderColor: '#EEEEF0',
    borderRadius: 41,
    borderWidth: 1,
    height: 82,
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#111111',
    shadowOffset: {
      height: 2,
      width: 0,
    },
    shadowOpacity: 0.09,
    shadowRadius: 5,
    width: 82,
  },

  cuisineGridImageActive: {
    backgroundColor: '#EAF8F0',
    borderColor:
      NAVIENTY_NOW_COLORS.primary,
    borderWidth: 2,
  },

  cuisineGridPhoto: {
    borderRadius: 41,
    height: '100%',
    width: '100%',
  },



  cuisineGridLabel: {
    color: '#6B6B70',
    fontSize: 11,
    marginTop: 8,
    maxWidth: 88,
    textAlign: 'center',
  },

  cuisineGridLabelActive: {
    color:
      NAVIENTY_NOW_COLORS.primary,
    fontWeight: '900',
  },

  sheetFooter: {
    backgroundColor: '#FFFFFF',
    borderTopColor: '#EEEEF0',
    borderTopWidth: 1,
    bottom: 0,
    left: 0,
    paddingHorizontal: 25,
    paddingTop: 20,
    position: 'absolute',
    right: 0,
  },

  viewResultsButton: {
    alignItems: 'center',
    backgroundColor:
      NAVIENTY_NOW_COLORS.primary,
    borderRadius: 999,
    justifyContent: 'center',
  },

  viewResultsButtonText: {
    color: '#FFFFFF',
    fontWeight: '900',
  },

  stateScreen: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },

  stateIcon: {
    fontSize: 52,
  },

  stateTitle: {
    color: '#17171A',
    fontSize: 21,
    fontWeight: '900',
    marginTop: 17,
    textAlign: 'center',
  },

  stateDescription: {
    color: '#73737A',
    fontSize: 13,
    lineHeight: 21,
    marginTop: 8,
    textAlign: 'center',
  },

  retryButton: {
    backgroundColor:
      NAVIENTY_NOW_COLORS.primary,
    borderRadius: 15,
    marginTop: 22,
    paddingHorizontal: 24,
    paddingVertical: 13,
  },

  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },

  pressed: {
    opacity: 0.76,
    transform: [
      {
        scale: 0.985,
      },
    ],
  },
});
