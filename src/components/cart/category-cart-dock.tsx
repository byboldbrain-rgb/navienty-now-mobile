import { useCartStore } from '../../store/global-cart-store';
import { minimumMessage } from '../../domain/cart-minimum';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomActionSlot, useHasBottomActionProvider } from './bottom-action-provider';

const DEFAULT_ACCENT = '#00B14F';
const DEFAULT_ACCENT_DARK = '#009245';
const SCROLL_DIRECTION_THRESHOLD = 1.5;
const TOP_REVEAL_OFFSET = 8;
const HIDDEN_TRANSLATE_Y = 120;

type CategoryCartDockProps = {
  itemCount: number;
  subtotal: number;
  /**
   * Kept temporarily for backward compatibility with existing callers.
   * The threshold applies to the combined cart.
   */
  minimumOrder: number;
  currencyCode?: string | null;
  accentColor?: string;
  accentDarkColor?: string;
  isScrollingDown: boolean;
  onPress: () => void;
};

function getCurrencyLabel(
  currencyCode: string | null | undefined,
) {
  const normalizedCurrency =
    (currencyCode ?? 'EGP')
      .trim()
      .toUpperCase();

  if (normalizedCurrency === 'EGP') {
    return 'ج.م';
  }

  return normalizedCurrency || 'ج.م';
}

function formatAmount(
  value: number,
  currencyCode: string | null | undefined,
) {
  return `${Number(value ?? 0).toFixed(
    2,
  )} ${getCurrencyLabel(currencyCode)}`;
}

/**
 * Shared vertical-scroll direction detector for every shopping screen.
 *
 * Rules:
 * - scrolling down => hide the Cart dock.
 * - scrolling up => reveal the Cart dock.
 * - when the user returns to the very top => always reveal the Cart dock.
 */
export function useCartDockScrollBehavior() {
  const lastOffsetYRef = useRef(0);
  const directionRef = useRef(false);

  const [isScrollingDown, setIsScrollingDown] =
    useState(false);

  const onScroll = useCallback(
    (
      event: NativeSyntheticEvent<NativeScrollEvent>,
    ) => {
      const nextOffsetY = Math.max(
        0,
        event.nativeEvent.contentOffset.y,
      );

      const delta =
        nextOffsetY - lastOffsetYRef.current;

      if (nextOffsetY <= TOP_REVEAL_OFFSET) {
        if (directionRef.current) {
          directionRef.current = false;
          setIsScrollingDown(false);
        }
      } else if (
        delta > SCROLL_DIRECTION_THRESHOLD &&
        !directionRef.current
      ) {
        directionRef.current = true;
        setIsScrollingDown(true);
      } else if (
        delta < -SCROLL_DIRECTION_THRESHOLD &&
        directionRef.current
      ) {
        directionRef.current = false;
        setIsScrollingDown(false);
      }

      lastOffsetYRef.current = nextOffsetY;
    },
    [],
  );

  return {
    isScrollingDown,
    onScroll,
  };
}

export function CategoryCartDockView({
  itemCount,
  subtotal,
  currencyCode = 'EGP',
  accentColor = DEFAULT_ACCENT,
  accentDarkColor = DEFAULT_ACCENT_DARK,
  isScrollingDown,
  onPress,
}: CategoryCartDockProps) {
  const insets = useSafeAreaInsets();
  const minimumHint = useCartStore(state => minimumMessage(state.carts));

  const visibilityAnimation = useRef(
    new Animated.Value(1),
  ).current;

  const previousItemCountRef = useRef(
    itemCount,
  );

  const [
    forceRevealAfterAdd,
    setForceRevealAfterAdd,
  ] = useState(false);

  const normalizedSubtotal = Math.max(
    Number(subtotal ?? 0),
    0,
  );

  useEffect(() => {
    const previousItemCount =
      previousItemCountRef.current;

    previousItemCountRef.current =
      itemCount;

    if (itemCount <= 0) {
      setForceRevealAfterAdd(false);
      return;
    }

    if (
      itemCount > previousItemCount &&
      isScrollingDown
    ) {
      setForceRevealAfterAdd(true);
    }
  }, [itemCount, isScrollingDown]);

  useEffect(() => {
    if (
      forceRevealAfterAdd &&
      !isScrollingDown
    ) {
      setForceRevealAfterAdd(false);
    }
  }, [
    forceRevealAfterAdd,
    isScrollingDown,
  ]);

  const shouldHideDock =
    itemCount > 0 &&
    isScrollingDown &&
    !forceRevealAfterAdd;

  useEffect(() => {
    Animated.timing(
      visibilityAnimation,
      {
        toValue: shouldHideDock ? 0 : 1,
        duration: 175,
        useNativeDriver: true,
      },
    ).start();
  }, [
    shouldHideDock,
    visibilityAnimation,
  ]);

  if (itemCount <= 0) {
    return null;
  }

  const locked = !!minimumHint;

  const dockTranslateY =
    visibilityAnimation.interpolate({
      inputRange: [0, 1],
      outputRange: [HIDDEN_TRANSLATE_Y, 0],
    });

  return (
    <Animated.View
      pointerEvents={
        shouldHideDock ? 'none' : 'box-none'
      }
      style={[
        styles.wrapper,
        {
          opacity: visibilityAnimation,
          paddingBottom: Math.max(
            insets.bottom,
            12,
          ),
          transform: [
            {
              translateY: dockTranslateY,
            },
          ],
        },
      ]}
    >
      {locked && (
        <Text numberOfLines={2} adjustsFontSizeToFit accessibilityLiveRegion="polite" style={styles.minimumHint}>
          {minimumHint}
        </Text>
      )}
      <Pressable
        disabled={locked}
        accessibilityState={{ disabled: locked }}
        accessibilityHint={locked ? minimumHint : undefined}
        accessibilityRole="button"
        accessibilityLabel={`عرض السلة، ${itemCount} منتجات، الإجمالي ${formatAmount(
          normalizedSubtotal,
          currencyCode,
        )}`}
        style={({ pressed }) => [
          styles.basketButton,
          {
            backgroundColor: locked ? '#F5F5F5' : accentColor,
          },
          pressed && styles.basketButtonPressed,
        ]}
        onPress={onPress}
      >
        <Text
          style={[styles.basketTotal, locked && styles.disabledText]}
          numberOfLines={1}
        >
          {formatAmount(
            normalizedSubtotal,
            currencyCode,
          )}
        </Text>

        <Text style={[styles.basketButtonTitle, locked && styles.disabledText]}>
          عرض السلة
        </Text>

        <View
          style={[
            styles.basketCount,
            {
              backgroundColor:
                locked ? '#E7E7E7' : accentDarkColor,
            },
          ]}
        >
          <Text style={[styles.basketCountText, locked && styles.disabledText]}>
            {itemCount}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  minimumHint: {
    color: '#737373', textAlign: 'center', writingDirection: 'rtl',
    fontSize: 14, lineHeight: 21, marginBottom: 12,
  },
  disabledText: { color: '#A1A1A1' },
  wrapper: {
    backgroundColor: '#FFFFFF',
    borderTopColor: '#EEEEEE',
    borderTopWidth: StyleSheet.hairlineWidth,
    bottom: 0,
    elevation: 18,
    left: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    position: 'absolute',
    right: 0,
    shadowColor: '#000000',
    shadowOffset: {
      width: 0,
      height: -3,
    },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    zIndex: 999,
  },

  basketButton: {
    alignItems: 'center',
    borderRadius: 999,
    flexDirection: 'row',
    height: 56,
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },

  basketButtonPressed: {
    opacity: 0.9,
    transform: [
      {
        scale: 0.99,
      },
    ],
  },

  basketTotal: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
    minWidth: 90,
    paddingLeft: 10,
    textAlign: 'left',
  },

  basketButtonTitle: {
    color: '#FFFFFF',
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
    writingDirection: 'rtl',
  },

  basketCount: {
    alignItems: 'center',
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },

  basketCountText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
});

/**
 * Legacy callers can keep using <CategoryCartDock /> without drawing an
 * independent overlay. Their dock is registered at the root host.
 */
export default function CategoryCartDock(props: CategoryCartDockProps) {
  const hasHost = useHasBottomActionProvider();

  if (!hasHost) {
    return <CategoryCartDockView {...props} />;
  }

  return (
    <BottomActionSlot kind="cart-summary" priority={100}>
      <CategoryCartDockView {...props} />
    </BottomActionSlot>
  );
}
