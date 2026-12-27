import { orderImageUrl } from '../../domain/order-image';
import DatabaseFirstImage from '../../components/ui/database-first-image';
import { Image as ExpoImage } from 'expo-image';
import {
  useRef,
  useEffect,
  useState,
} from 'react';
import {
  AppState,
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { getCategoryIcon } from '../../config/category-icons';
import { getOrderArtworkCategory } from './recent-order-routing';
import { useServiceCategoryImages } from '../../hooks/use-service-category-images';
import { getServiceCategoryImageUrl } from '../../services/service-category-image-service';
import type { StoreSummary } from '../../services/catalog-service';
import { getHomeStoreArtwork } from '../../services/home-store-artwork-service';
import {
  type Order,
} from '../../store/orders-store';
import {
  NAVIENTY_NOW_COLORS,
} from '../../theme/navienty-now-theme';

const personalCareCategoryIcon =
  require('../../assets/icons/categories/personal-care.webp');

const laundryCategoryIcon =
  require('../../assets/icons/categories/laundry.webp');

const requestAnythingCategoryIcon =
  require('../../assets/icons/categories/request-anything.webp');

type ActiveOrderStoreArtworkState = {
  logoUrl: string;
  coverImageUrl: string;
  categorySlug: string;
};

function normalizeActiveOrderCategorySlug(
  value: string | null | undefined,
) {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-')
    .replace(/\s+/g, '-');
}

export function getActiveOrderCategoryArtwork(
  categorySlug: string,
): ImageSourcePropType | null {
  const normalizedSlug =
    normalizeActiveOrderCategorySlug(
      categorySlug,
    );

  if (
    normalizedSlug === 'laundry' ||
    normalizedSlug ===
      'laundry-ironing' ||
    normalizedSlug ===
      'wash-and-iron' ||
    normalizedSlug ===
      'washing-ironing'
  ) {
    return laundryCategoryIcon;
  }

  if (
    normalizedSlug ===
      'personal-care' ||
    normalizedSlug ===
      'personalcare' ||
    normalizedSlug ===
      'beauty' ||
    normalizedSlug ===
      'beauty-care' ||
    normalizedSlug ===
      'health-beauty'
  ) {
    return personalCareCategoryIcon;
  }

  if (
    normalizedSlug ===
      'request-anything' ||
    normalizedSlug ===
      'anything' ||
    normalizedSlug ===
      'other' ||
    normalizedSlug ===
      'special-request'
  ) {
    return requestAnythingCategoryIcon;
  }

  if (
    normalizedSlug ===
      'restaurants' ||
    normalizedSlug ===
      'restaurant' ||
    normalizedSlug ===
      'food' ||
    normalizedSlug ===
      'supermarket' ||
    normalizedSlug ===
      'supermarkets' ||
    normalizedSlug ===
      'market' ||
    normalizedSlug ===
      'grocery' ||
    normalizedSlug ===
      'bookstore' ||
    normalizedSlug ===
      'bookstores' ||
    normalizedSlug ===
      'book-store' ||
    normalizedSlug ===
      'library' ||
    normalizedSlug ===
      'books' ||
    normalizedSlug ===
      'stationery'
  ) {
    return getCategoryIcon(
      normalizedSlug,
    );
  }

  return null;
}

function ActiveOrderStoreArtwork({
  order,
  store,
}: {
  order: Order;
  store: StoreSummary | null;
}) {
  const statusImages = useServiceCategoryImages('order-status');
  const imageCategory = getOrderArtworkCategory(order, store);
  const categoryStatusImageUrl = imageCategory
    ? getServiceCategoryImageUrl(statusImages, imageCategory, 'order-status')
    : null;

  const restaurant = imageCategory === 'restaurants';
  const initialLogoUrl =
    store?.logoUrl?.trim() ?? '';

  const initialCoverImageUrl =
    store?.coverImageUrl?.trim() ?? '';

  const initialCategorySlug =
    store?.categorySlug?.trim() ?? '';

  const [
    resolvedArtwork,
    setResolvedArtwork,
  ] =
    useState<ActiveOrderStoreArtworkState>(
      {
        logoUrl: initialLogoUrl,
        coverImageUrl:
          initialCoverImageUrl,
        categorySlug:
          initialCategorySlug,
      },
    );

  const [failed, setFailed] = useState<string[]>([]);

  const [
    isResolvingArtwork,
    setIsResolvingArtwork,
  ] = useState(
    !initialLogoUrl &&
      !initialCoverImageUrl &&
      !initialCategorySlug,
  );

  const orderItemImageUrl =
    order.items
      .map(
        (item) =>
          item.imageUrl?.trim() ?? '',
      )
      .find(
        (imageUrl) =>
          imageUrl.length > 0,
      ) ?? '';

  useEffect(() => {
    let cancelled = false;

    setFailed([]);

    if (categoryStatusImageUrl && !restaurant) {
      setIsResolvingArtwork(false);
      return () => {
        cancelled = true;
      };
    }

    if (
      initialLogoUrl ||
      initialCoverImageUrl
    ) {
      setResolvedArtwork({
        logoUrl: initialLogoUrl,
        coverImageUrl:
          initialCoverImageUrl,
        categorySlug:
          initialCategorySlug,
      });

      setIsResolvingArtwork(false);

      return () => {
        cancelled = true;
      };
    }

    setResolvedArtwork({
      logoUrl: initialLogoUrl,
      coverImageUrl:
        initialCoverImageUrl,
      categorySlug:
        initialCategorySlug,
    });

    setIsResolvingArtwork(true);

    async function resolveStoreArtworkDirectly() {
      try {
        const artwork =
          await getHomeStoreArtwork(
            order.storeId,
          );

        if (cancelled) {
          return;
        }

        setResolvedArtwork({
          logoUrl:
            artwork.logoUrl ||
            initialLogoUrl,

          coverImageUrl:
            artwork.coverImageUrl ||
            initialCoverImageUrl,

          categorySlug:
            artwork.categorySlug ||
            initialCategorySlug,
        });
      } catch (error) {
        if (cancelled) {
          return;
        }

        if (__DEV__) {
          console.warn(
            'Unable to resolve active-order store artwork directly.',
            order.storeId,
            error,
          );
        }
      } finally {
        if (!cancelled) {
          setIsResolvingArtwork(
            false,
          );
        }
      }
    }

    void resolveStoreArtworkDirectly();

    return () => {
      cancelled = true;
    };
  }, [
    initialCategorySlug,
    initialCoverImageUrl,
    initialLogoUrl,
    order.storeId,
    categoryStatusImageUrl,
    restaurant,
  ]);

  const logoUrl =
    resolvedArtwork.logoUrl;

  const coverImageUrl =
    resolvedArtwork.coverImageUrl;

  const remoteStoreImageUrl =
    logoUrl || coverImageUrl;

  const categoryArtwork =
    getActiveOrderCategoryArtwork(
      resolvedArtwork.categorySlug,
    );

  const remoteImageUrl = orderImageUrl(
    restaurant, remoteStoreImageUrl, categoryStatusImageUrl, failed, orderItemImageUrl,
  );
  const canShowRemoteImage = !!remoteImageUrl;

  const localImageSource =
    !canShowRemoteImage
      ? categoryArtwork
      : null;

  return (
    <View
      style={
        trackingStyles.storeArtwork
      }
    >
      {canShowRemoteImage ? (
        <ExpoImage
          accessibilityIgnoresInvertColors
          accessibilityLabel={
            `صورة ${order.storeName}`
          }
          cachePolicy="memory-disk"
          contentFit={restaurant ? 'contain' : 'cover'}
          source={{
            uri: remoteImageUrl,
          }}
          style={
            trackingStyles.storeImage
          }
          transition={0}
          onError={() => {
            setFailed(previous => [...previous, remoteImageUrl]);
          }}
        />
      ) : localImageSource ? (
        <Image
          accessibilityIgnoresInvertColors
          accessibilityLabel={
            `صورة ${order.storeName}`
          }
          resizeMode="cover"
          source={localImageSource}
          style={
            trackingStyles.storeImage
          }
        />
      ) : isResolvingArtwork ? (
        <View
          style={
            trackingStyles.storeImageLoading
          }
        />
      ) : (
        <Text
          style={
            trackingStyles.storeFallback
          }
        >
          {order.storeIcon || '🏪'}
        </Text>
      )}
    </View>
  );
}


const scenes = require('../../assets/images/order-scenes-v1.png');
const bike = require('../../assets/images/navienty-now-delivery-bike-transparent.png');
const tripMs = 40 * 60 * 1000;

function milestone(status: Order['status'], category: ReturnType<typeof getOrderArtworkCategory>) {
  switch (status) {
    case 'confirmed': return { title:'طلبك اتأكد', slot:1, progress:0.15 };
    case 'preparing': {
      switch (category) {
        case 'supermarket': return { title:'بنجمّع طلبك', slot:4, progress:0.4 };
        case 'bookstore': return { title:'بنجهّز طلبك', slot:5, progress:0.4 };
        case 'personal-care': return { title:'بنجهّز منتجاتك', slot:6, progress:0.4 };
        case 'request-anything': return { title:'بنشتري طلبك', slot:7, progress:0.4 };
        case 'restaurants': return { title:'بنجهّز أكلك', slot:3, progress:0.4 };
        default: return { title:'بنجهّز طلبك', slot:3, progress:0.4 };
      }
    }
    case 'out-for-delivery': return { title:'طلبك في الطريق', slot:-1, progress:0.55 };
    case 'delivered': return { title:'طلبك وصل بالسلامة', slot:8, progress:1 };
    case 'cancelled': return { title:'طلبك اتلغى', slot:2, progress:0 };
    default: return { title:'استلمنا طلبك', slot:0, progress:0.05 };
  }
}

// The same three-by-three illustration sheet used by the iOS Live Activity.
function Scene({ slot }: { slot:number }) {
  const scale = useRef(new Animated.Value(0.74)).current;
  useEffect(() => {
    const motion = Animated.spring(scale, {
      toValue:1, friction:7, useNativeDriver:true, isInteraction:false,
    });
    motion.start();
    return () => motion.stop();
  }, [scale]);
  return (
    <Animated.View style={{ width:64, height:64, overflow:'hidden', transform:[{scale}] }}>
      <ExpoImage source={scenes} contentFit="fill" style={{
        position:'absolute', width:192, height:192,
        left: -64 * (slot % 3), top: -64 * Math.floor(slot / 3),
      }} />
    </Animated.View>
  );
}

function OrderRoute({ progress, riding, departure }: {
  progress:number; riding:boolean; departure?:string | null;
}) {
  const [width, setWidth] = useState(0);
  const value = useRef(new Animated.Value(progress)).current;
  useEffect(() => {
    const start = Date.parse(departure ?? '');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(timer);
      value.stopAnimation();
      if (!riding || !Number.isFinite(start)) {
        value.setValue(progress);
        return;
      }
      const elapsed = Math.min(tripMs, Math.max(0, Date.now() - start));
      const fraction = 0.55 + 0.4 * elapsed / tripMs;
      // Move only on meaningful updates instead of running a 40-minute JS animation.
      Animated.timing(value, {
        toValue:fraction, duration:750, easing:Easing.inOut(Easing.quad),
        useNativeDriver:true, isInteraction:false,
      }).start();
      if (elapsed < tripMs) timer = setTimeout(update, Math.min(15000, tripMs - elapsed));
    };
    update();
    const sub = riding ? AppState.addEventListener('change', state => {
      if (state === 'active') update();
      else { clearTimeout(timer); value.stopAnimation(); }
    }) : undefined;
    return () => { clearTimeout(timer); sub?.remove(); value.stopAnimation(); };
  }, [departure, progress, riding, value]);

  const x = value.interpolate({
    inputRange:[0,1], outputRange:[0,-width],
  });
  return (
    <View style={{height:riding ? 41 : 5, justifyContent:'flex-end'}}
      onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {riding && width > 0 && (
        <Animated.View style={{position:'absolute', right:0, bottom:4,
          transform:[{translateX:value.interpolate({
            inputRange:[0.55,0.95],
            outputRange:[24 - width * 0.55, Math.max(48 - width, 24 - width * 0.95)],
            extrapolate:'clamp',
          })}]}}>
          <DatabaseFirstImage accessibilityIgnoresInvertColors
            artworkKey="src/assets/images/navienty-now-delivery-bike-transparent.png"
            fallbackSource={bike} resizeMode="contain" style={trackingStyles.bike} />
        </Animated.View>
      )}
      <View style={trackingStyles.track}>
        {width > 0 && <Animated.View style={[trackingStyles.fill, {
          left:width, transform:[{translateX:x}],
        }]} />}
      </View>
    </View>
  );
}

export function ActiveOrderTrackingCard({
  order,
  store,
  cardWidth,
  onPress,
}: {
  order: Order;
  store: StoreSummary | null;
  cardWidth: number;
  onPress: () => void;
}) {
  const { title, slot, progress } = milestone(order.status, getOrderArtworkCategory(order, store));
  const riding = order.status === 'out-for-delivery';
  return (
    <Pressable accessibilityLabel={`${title}. متابعة الطلب الحالي من ${order.storeName}`}
      accessibilityRole="button" onPress={onPress}
      style={({pressed}) => [trackingStyles.card, {width:cardWidth}, pressed && trackingStyles.cardPressed]}>
      <View style={trackingStyles.mainRow}>
        <ActiveOrderStoreArtwork order={order} store={store} />
        <View style={trackingStyles.copy}>
          <Text numberOfLines={order.globalOrderChildIds?.length ? undefined : 1} style={trackingStyles.storeName}>{order.storeName}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
            style={trackingStyles.statusText}>{title}</Text>
        </View>
        {!riding && <Scene key={slot} slot={slot} />}
      </View>
      <OrderRoute key={order.status} progress={progress} riding={riding} departure={order.outForDeliveryAt} />
    </Pressable>
  );
}

const trackingStyles = StyleSheet.create({
    card: {
      flexShrink:0, direction:'ltr', backgroundColor:NAVIENTY_NOW_COLORS.white,
      borderColor:'#E1E5E3', borderWidth:1, borderRadius:22,
      paddingHorizontal:16, paddingVertical:12, justifyContent:'space-between', minHeight:116,
    },
    cardPressed: { opacity:0.92, transform:[{scale:0.995}] },
    mainRow: { alignItems:'center', flexDirection:'row-reverse', gap:10 },
    copy: { flex:1, minWidth:0, gap:3 },
    storeName: { fontSize:14, fontWeight:'500', color:'#606566', textAlign:'right', writingDirection:'rtl' },
    statusText: { fontSize:20, fontWeight:'800', color:NAVIENTY_NOW_COLORS.text, textAlign:'right', writingDirection:'rtl' },
    bike: {width:48,height:38},
    track: {height:5, borderRadius:5, backgroundColor:'#DFE4EA', overflow:'hidden'},
    fill: {position:'absolute', width:'100%', height:5, borderRadius:5, backgroundColor:'#009142'},
    storeArtwork: {
      alignItems: 'center',

      backgroundColor:
        NAVIENTY_NOW_COLORS.white,

      borderColor: '#ECEEED',

      borderRadius: 14,

      borderWidth: 1,

      flexShrink: 0,

      height: 48,

      justifyContent: 'center',

      overflow: 'hidden',

      width: 48,
    },

    storeImage: {
      height: '100%',

      width: '100%',
    },

    storeImageLoading: {
      backgroundColor: '#F2F4F3',

      height: '100%',

      width: '100%',
    },

    storeFallback: {
      fontSize: 22,
    },

});
