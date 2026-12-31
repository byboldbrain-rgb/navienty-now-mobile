import { CartFeedback } from '../components/cart-feedback';
import { ProductQuantity } from '../components/product-quantity';
import { getQuickAddSelection, hasProductChoices } from '../domain/product-choice';
import { fetchPoints, usePurchasePoints } from '../hooks/use-purchase-points';
import { useCartMinimumHint } from '../hooks/use-cart-minimum-hint';
import { Ionicons } from '@expo/vector-icons';
import {
  Stack,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  useExpirationStatus,
} from '../hooks/use-expiration-status';
import { useGlobalDeliveryFee } from '../hooks/use-global-delivery-fee';

import Svg, {
  Circle,
  Defs,
  Path,
  Stop,
  LinearGradient as SvgLinearGradient,
} from 'react-native-svg';

import {
  calculatePaymentProcessingFee,
} from '../domain/payment-method';
import { isAvailableCrossStoreSpin } from '../domain/spin-checkout-policy';
import {
  supabase
} from '../lib/supabase';
import getAppBootstrap, {
  type PaymentMethod,
} from '../services/bootstrap-service';
import {
  type CatalogProduct,
  type StoreCatalog,
  getStoreCatalog,
} from '../services/catalog-service';

import {
  ensureAppSession,
} from '../services/anonymous-auth-service';
import {
  validateVoucher,
} from '../services/voucher-service';

import ServicePackageCart from '../components/service/service-package-cart';
import DriverTipCard from '../components/cart/driver-tip-card';
import {
  type CartItem,
  isPrintJobCartItem,
  useCartStore,
} from '../store/cart-store';
import {
  useCustomerStore,
} from '../store/customer-store';
import { useCartStore as usePhysicalCartStore } from '../store/global-cart-store';
import {
  useOrderNotesStore,
} from '../store/order-notes-store';
import {
  useVoucherStore,
} from '../store/voucher-store';
import {
  toPrintJobRpcPayload,
} from '../types/printing';

const BRAND_GREEN = '#00B14F';
const BRAND_GREEN_SOFT = '#EAF8F0';
const EMPTY_CART_ACCENT_GREEN = '#20CB6B';
const EMPTY_CART_DARK = '#1F2421';
const EMPTY_CART_MINT = '#ECFAF2';
const EMPTY_CART_MINT_DEEP = '#BDEFD1';

const LAUNDRY_CART_IMAGE = require(
  '../assets/icons/categories/laundry.webp',
);

const REQUEST_ANYTHING_CART_IMAGE = require(
  '../assets/icons/categories/request-anything.webp',
);

const REQUEST_ANYTHING_CATEGORY_ALIASES = new Set([
  'request-anything',
  'anything',
  'other',
  'special-request',
]);

const LAUNDRY_CATEGORY_ALIASES = new Set([
  'laundry',
  'laundry-ironing',
  'wash-and-iron',
  'washing-ironing',
]);

const PERSONAL_CARE_CATEGORY_ALIASES = new Set([
  'personal-care',
  'personalcare',
  'beauty',
  'beauty-care',
  'health-beauty',
]);

const SUPERMARKET_CATEGORY_ALIASES = new Set([
  'supermarket',
  'supermarkets',
  'market',
  'grocery',
  'groceries',
]);

const BOOKSTORE_CATEGORY_ALIASES = new Set([
  'bookstore',
  'bookstores',
  'library',
  'books',
  'stationery',
]);

const PHARMACY_CATEGORY_ALIASES = new Set([
  'pharmacy',
  'pharmacies',
]);

const RESTAURANT_CATEGORY_ALIASES = new Set([
  'restaurant',
  'restaurants',
  'food',
]);

function normalizeCategorySlug(
  value: string | null | undefined,
) {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-')
    .replace(/\s+/g, '-');
}

function isLaundryCategory(
  value: string | null | undefined,
) {
  return LAUNDRY_CATEGORY_ALIASES.has(
    normalizeCategorySlug(value),
  );
}

function isRequestAnythingCategory(
  value: string | null | undefined,
) {
  return REQUEST_ANYTHING_CATEGORY_ALIASES.has(
    normalizeCategorySlug(value),
  );
}

/**
 * Backward-compatibility only. Current bootstrap responses expose the
 * payment-method fee configuration from Supabase. This keeps old cached or
 * mixed-version clients on the existing 10 EGP preview if that configuration
 * is temporarily unavailable, without blocking the Cart screen.
 */
const LEGACY_PAYMENT_PROCESSING_FEE_FALLBACK = 10;


/* ============================================================
 * CART SPIN — V1 / SUPABASE BACKEND
 * ============================================================
 *
 * Supabase is the source of truth for eligibility, one-spin protection,
 * reward selection, daily budget guardrails, and persistence. The app only
 * sends the current cart and reveals the committed server result.
 */

const SPIN_UNLOCK_SUBTOTAL_FALLBACK = 200;

type SpinMode =
  | 'welcome'
  | 'standard';

type SpinRewardType =
  | 'current_order_discount'
  | 'next_order_discount'
  | 'processing_fee_waiver';

type SpinRewardDefinition = {
  id: string;
  type: SpinRewardType;
  value: number;
  weight: number;
  wheelLabel: string;
  minimumNextOrder: number | null;
};

type ServerSpinSession = {
  id: string;
  storeId: string;
  mode: SpinMode;
  reward: SpinRewardDefinition;
  subtotalAtSpin: number;
  claimedAt: number;
  expiresAt: number | null;
  wheelIndex: number;
  rewardStatus: string | null;
};

type SpinRpcReward = {
  code?: string | null;
  type?: string | null;
  value?: number | string | null;
  wheel_index?: number | string | null;
  minimum_next_order?: number | string | null;
  expires_at?: string | null;
  reward_status?: string | null;
};

type SpinRpcEvent = {
  id?: string | null;
  mode?: string | null;
  store_id?: string | null;
  subtotal_at_spin?: number | string | null;
  claimed_at?: string | null;
  reward?: SpinRpcReward | null;
};

type SpinStatusRpcResponse = {
  enabled?: boolean | null;
  mode?: string | null;
  unlock_subtotal?: number | string | null;
  has_existing_spin?: boolean | null;
  event?: SpinRpcEvent | null;
};

/**
 * These probabilities are the V1 business distribution we agreed on.
 * The visual wheel always has 8 equal reward positions; the weights are
 * business weights, not visual geometry.
 */
const STANDARD_SPIN_REWARDS: readonly SpinRewardDefinition[] = [
  {
    id: 'standard-now-5',
    type: 'current_order_discount',
    value: 5,
    weight: 35,
    wheelLabel: '5ج',
    minimumNextOrder: null,
  },
  {
    id: 'standard-next-10',
    type: 'next_order_discount',
    value: 10,
    weight: 12,
    wheelLabel: '10ج\nالجاي',
    minimumNextOrder: 150,
  },
  {
    id: 'standard-now-7',
    type: 'current_order_discount',
    value: 7,
    weight: 25,
    wheelLabel: '7ج',
    minimumNextOrder: null,
  },
  {
    id: 'standard-next-15',
    type: 'next_order_discount',
    value: 15,
    weight: 7,
    wheelLabel: '15ج\nالجاي',
    minimumNextOrder: 200,
  },
  {
    id: 'standard-now-10',
    type: 'current_order_discount',
    value: 10,
    weight: 8,
    wheelLabel: '10ج',
    minimumNextOrder: null,
  },
  {
    id: 'standard-next-20',
    type: 'next_order_discount',
    value: 20,
    weight: 4,
    wheelLabel: '20ج\nالجاي',
    minimumNextOrder: 250,
  },
  {
    id: 'standard-fee-10',
    type: 'processing_fee_waiver',
    value: 10,
    weight: 7,
    wheelLabel: 'الرسوم\nعلينا',
    minimumNextOrder: null,
  },
  {
    id: 'standard-next-25',
    type: 'next_order_discount',
    value: 25,
    weight: 2,
    wheelLabel: '25ج\nالجاي',
    minimumNextOrder: 300,
  },
];

const WELCOME_SPIN_REWARDS: readonly SpinRewardDefinition[] = [
  {
    id: 'welcome-now-3',
    type: 'current_order_discount',
    value: 3,
    weight: 35,
    wheelLabel: '3ج',
    minimumNextOrder: null,
  },
  {
    id: 'welcome-next-10',
    type: 'next_order_discount',
    value: 10,
    weight: 10,
    wheelLabel: '10ج\nالجاي',
    minimumNextOrder: 150,
  },
  {
    id: 'welcome-now-5',
    type: 'current_order_discount',
    value: 5,
    weight: 25,
    wheelLabel: '5ج',
    minimumNextOrder: null,
  },
  {
    id: 'welcome-next-15',
    type: 'next_order_discount',
    value: 15,
    weight: 7,
    wheelLabel: '15ج\nالجاي',
    minimumNextOrder: 200,
  },
  {
    id: 'welcome-now-7',
    type: 'current_order_discount',
    value: 7,
    weight: 10,
    wheelLabel: '7ج',
    minimumNextOrder: null,
  },
  {
    id: 'welcome-next-20',
    type: 'next_order_discount',
    value: 20,
    weight: 4,
    wheelLabel: '20ج\nالجاي',
    minimumNextOrder: 250,
  },
  {
    id: 'welcome-fee-10',
    type: 'processing_fee_waiver',
    value: 10,
    weight: 7,
    wheelLabel: 'الرسوم\nعلينا',
    minimumNextOrder: null,
  },
  {
    id: 'welcome-next-25',
    type: 'next_order_discount',
    value: 25,
    weight: 2,
    wheelLabel: '25ج\nالجاي',
    minimumNextOrder: 300,
  },
];

function getSpinRewards(
  mode: SpinMode,
) {
  return mode === 'welcome'
    ? WELCOME_SPIN_REWARDS
    : STANDARD_SPIN_REWARDS;
}

function normalizeSpinMode(
  value: string | null | undefined,
): SpinMode {
  return value === 'standard'
    ? 'standard'
    : 'welcome';
}

function normalizeSpinRewardType(
  value: string | null | undefined,
): SpinRewardType | null {
  if (
    value === 'current_order_discount' ||
    value === 'next_order_discount' ||
    value === 'processing_fee_waiver'
  ) {
    return value;
  }

  return null;
}

function numericOrFallback(
  value: number | string | null | undefined,
  fallback = 0,
) {
  const numericValue = Number(value);

  return Number.isFinite(numericValue)
    ? numericValue
    : fallback;
}

function parseSpinTimestamp(
  value: string | null | undefined,
) {
  if (!value) {
    return Date.now();
  }

  const parsed = Date.parse(value);

  return Number.isFinite(parsed)
    ? parsed
    : Date.now();
}

function createServerSpinSession(
  event: SpinRpcEvent | null | undefined,
): ServerSpinSession | null {
  if (
    !event?.id ||
    !event.store_id ||
    !event.reward
  ) {
    return null;
  }

  const mode = normalizeSpinMode(
    event.mode,
  );
  const rewardType =
    normalizeSpinRewardType(
      event.reward.type,
    );

  if (!rewardType) {
    return null;
  }

  const fullRewardSet =
    getSpinRewards(mode);

  const rawWheelIndex = Math.trunc(
    numericOrFallback(
      event.reward.wheel_index,
      0,
    ),
  );
  const wheelIndex = Math.min(
    Math.max(rawWheelIndex, 0),
    fullRewardSet.length - 1,
  );
  const visualReward =
    fullRewardSet[wheelIndex];

  const minimumNextOrder =
    event.reward.minimum_next_order === null ||
    event.reward.minimum_next_order === undefined
      ? null
      : numericOrFallback(
          event.reward.minimum_next_order,
          visualReward.minimumNextOrder ?? 0,
        );

  const expiresAt = event.reward.expires_at
    ? Date.parse(event.reward.expires_at)
    : NaN;

  return {
    id: event.id,
    storeId: event.store_id,
    mode,
    reward: {
      ...visualReward,
      type: rewardType,
      value: numericOrFallback(
        event.reward.value,
        visualReward.value,
      ),
      minimumNextOrder,
    },
    subtotalAtSpin: numericOrFallback(
      event.subtotal_at_spin,
      0,
    ),
    claimedAt: parseSpinTimestamp(
      event.claimed_at,
    ),
    expiresAt: Number.isFinite(expiresAt)
      ? expiresAt
      : null,
    wheelIndex,
    rewardStatus:
      event.reward.reward_status ?? null,
  };
}

function getSpinErrorMessage(
  error: unknown,
) {
  const rawMessage =
    error &&
    typeof error === 'object' &&
    'message' in error
      ? String(
          (error as { message?: unknown })
            .message ?? '',
        )
      : '';

  if (rawMessage.includes('spin_subtotal_not_reached')) {
    return 'السلة لسه موصلتش لقيمة فتح المكافأة.';
  }

  if (rawMessage.includes('store_not_available')) {
    return 'المتجر غير متاح حاليًا.';
  }

  if (
    rawMessage.includes('product_not_available') ||
    rawMessage.includes('product_variant_not_available') ||
    rawMessage.includes('product_variant_required')
  ) {
    return 'بعض منتجات السلة اتغيرت. حدّث السلة وحاول تاني.';
  }

  return 'تعذر تحميل مكافأتك حاليًا. حاول مرة أخرى.';
}

/**
 * Keep Cart's route options aligned with the rest of the app.
 *
 * Cart details are a normal native-stack card, so iOS uses the same
 * platform back gesture as screens such as Restaurants.
 */
const CART_SCREEN_OPTIONS = {
  headerShown: false,
};

function getSingleParam(
  value:
    | string
    | string[]
    | undefined,
) {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

function isImageUri(
  value: string | null | undefined,
) {
  if (!value) {
    return false;
  }

  return (
    value.startsWith('http://') ||
    value.startsWith('https://') ||
    value.startsWith('file://') ||
    value.startsWith('data:image/')
  );
}

function getProductImage(
  product: CatalogProduct | null | undefined,
): string | null {
  if (!product) {
    return null;
  }

  if (isImageUri(product.imageUrl)) {
    return product.imageUrl;
  }

  const coverImage = product.images?.find(
    (image) =>
      image.isCover &&
      isImageUri(image.imageUrl),
  );

  if (coverImage) {
    return coverImage.imageUrl;
  }

  const firstImage = product.images?.find(
    (image) => isImageUri(image.imageUrl),
  );

  return firstImage?.imageUrl ?? null;
}

function getProductDisplayPrice(
  product: CatalogProduct,
) {
  if (
    !product.variants ||
    product.variants.length === 0
  ) {
    return Number(product.price ?? 0);
  }

  return Math.min(
    ...product.variants.map(
      (variant) => Number(variant.price ?? 0),
    ),
  );
}

function getCartItemCount(
  items: Array<{ quantity: number }>,
) {
  return items.reduce(
    (total, item) =>
      total + Number(item.quantity ?? 0),
    0,
  );
}

function getCartSubtotal(
  items: Array<{
    price: number;
    quantity: number;
  }>,
) {
  return items.reduce(
    (total, item) =>
      total +
      Number(item.price ?? 0) *
        Number(item.quantity ?? 0),
    0,
  );
}

function formatCartItemCount(
  count: number,
) {
  if (count === 1) {
    return 'صنف واحد';
  }

  if (count === 2) {
    return 'صنفان';
  }

  return `${count} أصناف`;
}

function EmptyCartIllustration() {
  return (
    <Svg
      width={188}
      height={178}
      viewBox="0 0 200 190"
      fill="none"
    >
      <Defs>
        <SvgLinearGradient
          id="emptyCartBasket"
          x1="0"
          y1="0"
          x2="1"
          y2="1"
        >
          <Stop
            offset="0"
            stopColor="#39D77D"
          />
          <Stop
            offset="1"
            stopColor="#00B14F"
          />
        </SvgLinearGradient>
      </Defs>

      <Circle
        cx={100}
        cy={94}
        r={71}
        fill={EMPTY_CART_MINT}
      />

      <Circle
        cx={155}
        cy={34}
        r={10}
        fill={EMPTY_CART_MINT_DEEP}
      />

      <Circle
        cx={41}
        cy={57}
        r={6}
        fill={EMPTY_CART_ACCENT_GREEN}
        opacity={0.42}
      />

      <Path
        d="M59 78H141L132 137C131 145 124 151 116 151H84C76 151 69 145 68 137L59 78Z"
        fill="#FFFFFF"
        stroke={EMPTY_CART_DARK}
        strokeWidth={5.5}
        strokeLinejoin="round"
      />

      <Path
        d="M75 79C78 56 86 45 100 45C114 45 122 56 125 79"
        stroke="url(#emptyCartBasket)"
        strokeWidth={8}
        strokeLinecap="round"
      />

      <Path
        d="M82 96V132"
        stroke={EMPTY_CART_MINT_DEEP}
        strokeWidth={5}
        strokeLinecap="round"
      />

      <Path
        d="M100 96V132"
        stroke={EMPTY_CART_MINT_DEEP}
        strokeWidth={5}
        strokeLinecap="round"
      />

      <Path
        d="M118 96V132"
        stroke={EMPTY_CART_MINT_DEEP}
        strokeWidth={5}
        strokeLinecap="round"
      />

      <Circle
        cx={67}
        cy={161}
        r={7}
        fill={EMPTY_CART_DARK}
      />

      <Circle
        cx={133}
        cy={161}
        r={7}
        fill={EMPTY_CART_DARK}
      />

      <Path
        d="M149 74H168"
        stroke={EMPTY_CART_ACCENT_GREEN}
        strokeWidth={5}
        strokeLinecap="round"
      />

      <Path
        d="M158.5 64.5V83.5"
        stroke={EMPTY_CART_ACCENT_GREEN}
        strokeWidth={5}
        strokeLinecap="round"
      />

      <Path
        d="M35 104L47 92"
        stroke={EMPTY_CART_DARK}
        strokeWidth={4}
        strokeLinecap="round"
        opacity={0.25}
      />
    </Svg>
  );
}

export default function CartScreen() {
  const params =
    useLocalSearchParams<{
      servicePackageId?:
        | string
        | string[];
    }>();

  const servicePackageId =
    getSingleParam(
      params.servicePackageId,
    )?.trim();

  if (servicePackageId) {
    return (
      <ServicePackageCart
        servicePackageId={
          servicePackageId
        }
      />
    );
  }

  return <StoreCartScreen />;
}

function StoreCartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const params =
    useLocalSearchParams<{
      storeId?:
        | string
        | string[];
    }>();

  const requestedStoreId =
    getSingleParam(
      params.storeId,
    );

  const [
    clearModalVisible,
    setClearModalVisible,
  ] = useState(false);

  const [
    catalog,
    setCatalog,
  ] = useState<StoreCatalog | null>(null);

  const [
    paymentMethods,
    setPaymentMethods,
  ] = useState<PaymentMethod[]>([]);

  const [
    failedImages,
    setFailedImages,
  ] = useState<Record<string, boolean>>(
    {},
  );

  /* ============================================================
   * MULTI CART STATE
   * ============================================================
   */

  const carts = useCartStore(
    (state) => state.carts,
  );

  const addItem = useCartStore(
    (state) => state.addItem,
  );

  const setActiveCart = useCartStore(
    (state) => state.setActiveCart,
  );

  const increaseStoreItem = useCartStore(
    (state) => state.increaseStoreItem,
  );

  const decreaseStoreItem = useCartStore(
    (state) => state.decreaseStoreItem,
  );

  const removeStoreItem = useCartStore(
    (state) => state.removeStoreItem,
  );

  const removeStoreLine = useCartStore(
    (state) => state.removeStoreLine,
  );

  const clearStoreCart = useCartStore(
    (state) => state.clearStoreCart,
  );

  const driverTipAmount = useCartStore((state) => state.driverTipAmount);
  const setDriverTipAmount = useCartStore((state) => state.setDriverTipAmount);

  const availableCarts = useMemo(
    () =>
      Object.values(carts).filter(
        (cart) => cart.items.length > 0,
      ),
    [carts],
  );

  const hasMultipleCarts =
    availableCarts.length > 1;

  /**
   * Resolve the cart from the route without writing to Zustand from an effect.
   * Explicit user actions remain the only place that changes activeStoreId.
   */
  const singleCartStoreId =
    availableCarts.length === 1
      ? availableCarts[0].storeId
      : null;

  const requestedCartStoreId =
    requestedStoreId &&
    carts[requestedStoreId] &&
    carts[requestedStoreId].items.length > 0
      ? requestedStoreId
      : null;

  const resolvedStoreId =
    requestedCartStoreId ??
    singleCartStoreId;

  const currentCart = resolvedStoreId
    ? carts[resolvedStoreId] ?? null
    : null;

  /*
   * When more than one cart exists and the caller did not request a
   * specific store, replace this temporary Cart entry with the dedicated
   * transparent picker route. Replacing (instead of pushing) keeps the
   * original app screen directly underneath the picker.
   */
  useEffect(() => {
    if (
      hasMultipleCarts &&
      !requestedCartStoreId
    ) {
      router.replace('/cart-picker');
    }
  }, [
    hasMultipleCarts,
    requestedCartStoreId,
    router,
  ]);

  const items =
    currentCart?.items ?? [];

  const storeId =
    currentCart?.storeId ?? null;

  const physicalCarts = usePhysicalCartStore((state) => state.carts);
  const deliveryLatitude = useCustomerStore((state) => state.locationLatitude);
  const deliveryLongitude = useCustomerStore((state) => state.locationLongitude);
  const { deliveryFee: quotedDeliveryFee, extraStoreFee } = useGlobalDeliveryFee(
    Object.values(physicalCarts)
      .filter((group) => group.items.length > 0)
      .map((group) => group.storeId),
    deliveryLatitude,
    deliveryLongitude,
  );

  const phoneNumber =
    useCustomerStore(
      (state) => state.phoneNumber,
    );

  const paymentMethod =
    useCustomerStore(
      (state) => state.paymentMethod,
    );

  const normalizedPhone =
    phoneNumber.replace(
      /\D/g,
      '',
    );

  const appliedVoucher =
    useVoucherStore(
      (state) =>
        storeId
          ? state.vouchers[storeId] ??
            null
          : null,
    );

  const setStoreVoucher =
    useVoucherStore(
      (state) => state.setVoucher,
    );

  const clearVoucher =
    useVoucherStore(
      (state) => state.clearVoucher,
    );

  const orderNotes =
    useOrderNotesStore(
      (state) =>
        storeId
          ? state.notes[storeId] ??
            ''
          : '',
    );

  const setOrderNote =
    useOrderNotesStore(
      (state) => state.setNote,
    );

  const clearOrderNotes =
    useOrderNotesStore(
      (state) => state.clearNote,
    );

  const [
    noteEditorVisible,
    setNoteEditorVisible,
  ] = useState(false);

  const [
    draftOrderNote,
    setDraftOrderNote,
  ] = useState('');

  const noteInputRef =
    useRef<TextInput>(null);

  const [
    voucherCode,
    setVoucherCode,
  ] = useState('');

  const [
    voucherError,
    setVoucherError,
  ] = useState<string | null>(null);

  const [
    isApplyingVoucher,
    setIsApplyingVoucher,
  ] = useState(false);

  const [
    spinSession,
    setSpinSession,
  ] = useState<ServerSpinSession | null>(
    null,
  );

  const [
    spinUnlockSubtotal,
    setSpinUnlockSubtotal,
  ] = useState(
    SPIN_UNLOCK_SUBTOTAL_FALLBACK,
  );

  const [
    isSpinStatusLoading,
    setIsSpinStatusLoading,
  ] = useState(false);

  const storeName =
    currentCart?.storeName ?? null;

  const storeIcon =
    currentCart?.storeIcon ?? null;

  const isLaundryCart =
    isLaundryCategory(
      currentCart?.categorySlug,
    );

  const isRequestAnythingCart =
    isRequestAnythingCategory(
      currentCart?.categorySlug,
    );

  const minimumOrder =
    currentCart?.minimumOrder ?? 0;

  /*
   * Payment configuration is a non-blocking Cart enhancement. Checkout and
   * Supabase remain authoritative. If bootstrap cannot be refreshed here,
   * Cart keeps the legacy fee preview rather than becoming unavailable.
   */
  useEffect(() => {
    let cancelled = false;

    async function loadPaymentConfiguration() {
      try {
        const bootstrap =
          await getAppBootstrap();

        if (cancelled) {
          return;
        }

        setPaymentMethods(
          Array.isArray(
            bootstrap.payment_methods,
          )
            ? bootstrap.payment_methods
            : [],
        );
      } catch {
        if (!cancelled) {
          setPaymentMethods([]);
        }
      }
    }

    void loadPaymentConfiguration();

    return () => {
      cancelled = true;
    };
  }, []);

  const [spinError, setSpinError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadSpinStatus() {
      if (!storeId) {
        setSpinSession(null);
        setSpinUnlockSubtotal(
          SPIN_UNLOCK_SUBTOTAL_FALLBACK,
        );
        setSpinError(null);
        setIsSpinStatusLoading(false);
        return;
      }

      try {
        setIsSpinStatusLoading(true);
        setSpinError(null);

        await ensureAppSession();

        const { data, error } =
          await supabase.rpc(
            'get_my_spin_status',
            {
              p_store_id: storeId,
            },
          );

        if (error) {
          throw error;
        }

        if (cancelled) {
          return;
        }

        const response =
          (data ?? {}) as
            SpinStatusRpcResponse;
        const nextSession =
          createServerSpinSession(
            response.event,
          );

        setSpinUnlockSubtotal(
          Math.max(
            numericOrFallback(
              response.unlock_subtotal,
              SPIN_UNLOCK_SUBTOTAL_FALLBACK,
            ),
            0,
          ),
        );
        setSpinSession(nextSession);
      } catch (error) {
        if (cancelled) {
          return;
        }

        console.warn(
          'Unable to load spin status.',
          error,
        );
        setSpinSession(null);
        setSpinError(
          getSpinErrorMessage(error),
        );
      } finally {
        if (!cancelled) {
          setIsSpinStatusLoading(false);
        }
      }
    }

    void loadSpinStatus();

    return () => {
      cancelled = true;
    };
  }, [
    storeId,
  ]);

  const subtotal = useMemo(
    () => getCartSubtotal(items),
    [items],
  );
  const points = usePurchasePoints(!!storeId);
  const exchangeLock = useRef(false);
  const anchorSubtotal = getCartSubtotal(
    Object.values(physicalCarts).find(group => group.storeId === storeId)?.items ?? [],
  );
  const saved = points.account?.coupons ?? [];
  const savedDiscount = saved.find(c => c.amount <= anchorSubtotal);
  const pounds = Math.min(Math.floor((points.account?.points ?? 0) / 40), Math.floor(anchorSubtotal));
  const appliedPoints = !!appliedVoucher && /^NP[A-F0-9]{14}$/.test(appliedVoucher.code);


  const minimumHint = useCartMinimumHint();

  const paymentFeeMethod =
    paymentMethods.find(
      (method) =>
        method.id === paymentMethod,
    ) ??
    paymentMethods[0] ??
    null;

  const hasRemotePaymentFeeConfiguration =
    !!paymentFeeMethod &&
    typeof paymentFeeMethod
      .processing_fee_enabled ===
      'boolean' &&
    typeof paymentFeeMethod
      .processing_fee_charge_customer ===
      'boolean';

  const paymentProcessingFee =
    hasRemotePaymentFeeConfiguration
      ? calculatePaymentProcessingFee(
          paymentFeeMethod,
          subtotal,
        )
      : LEGACY_PAYMENT_PROCESSING_FEE_FALLBACK;

  // The stored Cart fee is a snapshot, not an authoritative live quote.
  const deliveryFee = quotedDeliveryFee ?? 0;
  const voucherDeliveryFee = deliveryFee - extraStoreFee;

  const voucherDiscountTarget =
    appliedVoucher?.discountTarget ??
    'order_subtotal';

  const voucherDiscountBase =
    voucherDiscountTarget ===
      'delivery_fee'
      ? voucherDeliveryFee
      : Number(subtotal ?? 0);

  const voucherDiscount =
    Math.min(
      Math.max(
        appliedVoucher
          ?.discountAmount ?? 0,
        0,
      ),
      Math.max(
        Number(
          voucherDiscountBase ?? 0,
        ),
        0,
      ),
    );

  const discountedSubtotal =
    Math.max(
      Number(subtotal ?? 0) -
        (
          voucherDiscountTarget ===
            'order_subtotal'
            ? voucherDiscount
            : 0
        ),
      0,
    );

  const discountedDeliveryFee =
    Math.max(
      deliveryFee -
        (
          voucherDiscountTarget ===
            'delivery_fee'
            ? voucherDiscount
            : 0
        ),
      0,
    );

  const spinReward =
    spinSession?.reward ?? null;

  // An activated future Spin reward is valid for the customer's next
  // eligible order at ANY store; only immediate/pending rewards are scoped.
  const spinRewardDifferentStore =
    !!spinSession &&
    !!storeId &&
    spinSession.storeId !== storeId &&
    !isAvailableCrossStoreSpin(
      spinReward?.type,
      spinSession.rewardStatus,
    );

  const spinRewardExpired =
    useExpirationStatus(
      spinSession?.expiresAt ?? null,
    );

  const nextOrderMinimum =
    Math.max(
      Number(
        spinReward?.minimumNextOrder ?? 0,
      ),
      0,
    );

  const nextOrderMinimumReached =
    Number(subtotal ?? 0) >=
    nextOrderMinimum;

  /**
   * A `next_order_discount` is redeemable only after Supabase explicitly
   * promotes it to `available`. Newly-won future rewards must stay pending
   * until the source order is submitted successfully, otherwise the same
   * reward could incorrectly discount the order that created it.
   */
  const spinIsRedeemableNextOrder =
    !!spinSession &&
    !spinRewardDifferentStore &&
    spinReward?.type ===
      'next_order_discount' &&
    spinSession.rewardStatus ===
      'available' &&
    !spinRewardExpired &&
    nextOrderMinimumReached;

  const spinRewardPaused =
    !!spinSession &&
    (
      spinRewardDifferentStore ||
      (
        spinSession.mode === 'standard' &&
        (
          spinReward?.type ===
            'current_order_discount' ||
          spinReward?.type ===
            'processing_fee_waiver'
        ) &&
        Number(subtotal ?? 0) <
          spinUnlockSubtotal
      )
    );

  /**
   * Subtotal rewards can come from:
   * 1) an immediate current-order reward; or
   * 2) a previously-earned next-order reward that Supabase marked available.
   *
   * The backend remains the source of truth and re-validates the reward when
   * the order is created.
   */
  const spinSubtotalDiscount =
    (
      (
        !spinRewardPaused &&
        spinReward?.type ===
          'current_order_discount'
      ) ||
      spinIsRedeemableNextOrder
    )
      ? Math.min(
          Math.max(
            Number(spinReward?.value ?? 0),
            0,
          ),
          discountedSubtotal,
        )
      : 0;

  const spinProcessingFeeDiscount =
    !spinRewardPaused &&
    spinReward?.type ===
      'processing_fee_waiver'
      ? Math.min(
          Math.max(
            Number(spinReward.value ?? 0),
            0,
          ),
          paymentProcessingFee,
        )
      : 0;

  const effectivePaymentProcessingFee =
    Math.max(
      paymentProcessingFee -
        spinProcessingFeeDiscount,
      0,
    );

  /**
   * Single source of truth for the amount the Spin removes from THIS order.
   * Keeping this as one value prevents the result card, summary, total and
   * checkout params from drifting apart.
   */
  const activeSpinSavings =
    spinSubtotalDiscount +
    spinProcessingFeeDiscount;

  const hasActiveCurrentOrderSpinReward =
    activeSpinSavings > 0;

  useEffect(() => {
    if (
      !storeId ||
      !appliedVoucher ||
      !hasActiveCurrentOrderSpinReward
    ) {
      return;
    }

    setStoreVoucher(
      storeId,
      null,
    );
    setVoucherCode('');
    setVoucherError(null);
  }, [
    appliedVoucher,
    hasActiveCurrentOrderSpinReward,
    setStoreVoucher,
    storeId,
  ]);

  /**
   * Calculate the total BEFORE Spin once, then subtract the exact Spin saving.
   *
   * A future reward removes 0 while pending. Once Supabase promotes it to
   * `available` and the minimum is reached, it becomes a normal subtotal
   * discount for this eligible next order.
   */
  const grandTotalBeforeSpin =
    Math.max(
      discountedSubtotal +
        discountedDeliveryFee +
        paymentProcessingFee +
        driverTipAmount,
      0,
    );

  const grandTotal =
    Math.max(
      grandTotalBeforeSpin -
        activeSpinSavings,
      0,
    );

  useEffect(() => {
    setVoucherCode(
      appliedVoucher?.code ?? '',
    );
    setVoucherError(null);
  }, [storeId]);

  useEffect(() => {
    if (appliedVoucher?.code) {
      setVoucherCode(
        appliedVoucher.code,
      );
    }
  }, [appliedVoucher?.code]);

  useEffect(() => {
    if (
      !appliedVoucher ||
      !storeId
    ) {
      return;
    }

    const subtotalChanged =
      Math.abs(
        appliedVoucher
          .subtotalBeforeDiscount -
          (appliedPoints ? anchorSubtotal : subtotal),
      ) > 0.009;

    const deliverySnapshot =
      appliedVoucher
        .deliveryFeeBeforeDiscount;

    const deliveryChanged =
      deliverySnapshot !== null &&
      deliverySnapshot !== undefined &&
      Math.abs(
        deliverySnapshot -
          voucherDeliveryFee,
      ) > 0.009;

    if (
      !subtotalChanged &&
      !deliveryChanged
    ) {
      return;
    }

    setStoreVoucher(
      storeId,
      null,
    );

    setVoucherError(
      appliedPoints ? 'تغيّرت السلة. تقدر تستخدم الخصم المحفوظ تاني.' : 'تغيّرت السلة. أرسل رمز القسيمة مرة أخرى.',
    );
  }, [
    appliedVoucher,
    voucherDeliveryFee,
    setStoreVoucher,
    storeId,
    subtotal, anchorSubtotal, appliedPoints,
  ]);

  /* ============================================================
   * LOAD SELECTED STORE CATALOG
   * ============================================================
   */

  useEffect(() => {
    let cancelled = false;

    async function loadCatalog() {
      if (!storeId) {
        setCatalog(null);

        return;
      }

      try {
        const loadedCatalog =
          await getStoreCatalog(storeId);

        if (!cancelled) {
          setCatalog(loadedCatalog);
        }
      } catch {
        if (!cancelled) {
          setCatalog(null);
        }
      }
    }

    void loadCatalog();

    return () => {
      cancelled = true;
    };
  }, [storeId]);

  const catalogProducts = useMemo(() => {
    if (!catalog) {
      return [];
    }

    return catalog.sections.flatMap(
      (section) => section.products,
    );
  }, [catalog]);

  const productsById = useMemo(() => {
    const productMap =
      new Map<string, CatalogProduct>();

    catalogProducts.forEach((product) => {
      productMap.set(
        product.id,
        product,
      );
    });

    return productMap;
  }, [catalogProducts]);

  const recommendations = useMemo(() => {
    const cartProductIds = new Set(
      items.map((item) => item.id),
    );

    return catalogProducts
      .filter(
        (product) =>
          !cartProductIds.has(product.id) &&
          product.productType !== 'service',
      )
      .slice(0, 8);
  }, [
    catalogProducts,
    items,
  ]);

  function formatPrice(
    value:
      | number
      | string
      | null
      | undefined,
  ) {
    const numericValue =
      Number(value ?? 0);

    if (
      Number.isInteger(numericValue)
    ) {
      return `EGP ${numericValue}`;
    }

    return `EGP ${numericValue.toFixed(
      2,
    )}`;
  }

  function formatCartSelectorPrice(
    value:
      | number
      | string
      | null
      | undefined,
  ) {
    const numericValue =
      Number(value ?? 0);

    return `${numericValue.toFixed(
      2,
    )} ج.م`;
  }

  function formatSummaryAmount(
    value:
      | number
      | string
      | null
      | undefined,
  ) {
    const numericValue =
      Number(value ?? 0);

    return numericValue.toFixed(2);
  }

  function openOrderNoteEditor() {
    setDraftOrderNote(
      orderNotes,
    );
    setNoteEditorVisible(true);
  }

  function closeOrderNoteEditor() {
    setNoteEditorVisible(false);
  }

  function handleDraftOrderNoteChange(
    value: string,
  ) {
    const nextValue =
      value.slice(0, 200);

    setDraftOrderNote(
      nextValue,
    );

    if (!storeId) {
      return;
    }

    setOrderNote(
      storeId,
      nextValue,
    );
  }

  function handleVoucherCodeChange(
    nextCode: string,
  ) {
    const normalizedCode =
      nextCode
        .replace(/\s+/g, '')
        .toUpperCase()
        .slice(0, 32);

    setVoucherCode(
      normalizedCode,
    );
    setVoucherError(null);

    if (
      storeId &&
      appliedVoucher &&
      normalizedCode !==
        appliedVoucher.code
    ) {
      setStoreVoucher(
        storeId,
        null,
      );
    }
  }

  function removeAppliedVoucher() {
    if (!storeId) {
      return;
    }

    setStoreVoucher(
      storeId,
      null,
    );
    setVoucherCode('');
    setVoucherError(null);
  }

  async function applyCartVoucher(savedCode?: string, exchange = 0) {
    if (
      exchangeLock.current || isApplyingVoucher ||
      !storeId
    ) {
      return;
    }

    if (
      hasActiveCurrentOrderSpinReward
    ) {
      setVoucherError(
        'مكافأة الـSpin مفعّلة على الطلب. لا يمكن جمعها مع قسيمة أخرى.',
      );
      return;
    }

    let normalizedCode =
      (savedCode ?? voucherCode)
        .trim()
        .toUpperCase();

    if (
      !exchange && normalizedCode.length < 3
    ) {
      setVoucherError(
        'اكتب رمز القسيمة أولًا.',
      );
      setStoreVoucher(
        storeId,
        null,
      );
      return;
    }

    exchangeLock.current = true;
    try {
      setIsApplyingVoucher(true);
      setVoucherError(null);

      await ensureAppSession();
      if (exchange) {
        const updated = await fetchPoints(exchange);
        const issued = updated.coupons.find(c => c.amount === exchange && !saved.some(old => old.code === c.code));
        if (!issued) throw new Error('راجع الخصم المحفوظ في السلة قبل المحاولة مرة تانية');
        normalizedCode = issued.code;
      }
      const fromPoints = /^NP[A-F0-9]{14}$/.test(normalizedCode);
      const quote =
        await validateVoucher({
          code:
            normalizedCode,
          storeId,
          subtotal: fromPoints ? anchorSubtotal : subtotal,
          deliveryFee: voucherDeliveryFee,
          customerPhone:
            normalizedPhone ||
            null,
        });

      setVoucherCode(
        quote.code,
      );

      setStoreVoucher(
        storeId,
        quote,
      );
    } catch (error) {
      setStoreVoucher(
        storeId,
        null,
      );

      setVoucherError(
        error instanceof Error
          ? error.message
          : 'تعذر تطبيق رمز القسيمة.',
      );
    } finally {
      if (exchange || savedCode) points.refresh();
      exchangeLock.current = false;
      setIsApplyingVoucher(false);
    }
  }

  function markImageAsFailed(
    imageUrl: string,
  ) {
    setFailedImages(
      (current) => ({
        ...current,
        [imageUrl]: true,
      }),
    );
  }

  function canDisplayImage(
    imageUrl: string | null,
  ) {
    return (
      !!imageUrl &&
      !failedImages[imageUrl]
    );
  }

  function handleBack() {
    router.back();
  }

  function handleClearCart() {
    if (!storeId) {
      return;
    }

    clearVoucher(storeId);
    clearOrderNotes(storeId);
    clearStoreCart(storeId);

    setClearModalVisible(false);
  }

  function continueShopping() {
    const normalizedCategorySlug =
      normalizeCategorySlug(
        currentCart?.categorySlug,
      );

    if (storeId) {
      setActiveCart(storeId);
    }

    /**
     * Some Navienty Now categories have their own full shopping UI.
     *
     * Sending every cart to /store/[id] breaks the expected experience
     * because that route is the generic store screen. Keep each cart tied
     * to the screen that actually owns that category instead.
     */
    if (
      REQUEST_ANYTHING_CATEGORY_ALIASES.has(
        normalizedCategorySlug,
      )
    ) {
      router.replace(
        '/category/request-anything',
      );

      return;
    }

    if (
      LAUNDRY_CATEGORY_ALIASES.has(
        normalizedCategorySlug,
      )
    ) {
      router.replace(
        '/category/laundry',
      );

      return;
    }

    if (
      PERSONAL_CARE_CATEGORY_ALIASES.has(
        normalizedCategorySlug,
      )
    ) {
      router.replace({
        pathname:
          '/category/personal-care',
        params: storeId
          ? {
              storeId,
            }
          : undefined,
      });

      return;
    }

    if (
      SUPERMARKET_CATEGORY_ALIASES.has(
        normalizedCategorySlug,
      )
    ) {
      router.replace({
        pathname:
          '/category/supermarket',
        params: storeId
          ? {
              storeId,
            }
          : undefined,
      });

      return;
    }

    if (
      BOOKSTORE_CATEGORY_ALIASES.has(
        normalizedCategorySlug,
      )
    ) {
      router.replace({
        pathname:
          '/category/bookstore',
        params: storeId
          ? {
              storeId,
            }
          : undefined,
      });

      return;
    }



    /**
     * Restaurants intentionally use the dedicated store-details screen.
     * The restaurant category page is the restaurant selector, while the
     * selected restaurant itself lives at /store/[id].
     *
     * The same route remains the safe fallback for any future normal store
     * category that does not have a dedicated category shopping screen.
     */
    if (storeId) {
      router.replace({
        pathname: '/store/[id]',
        params: {
          id: storeId,
        },
      });

      return;
    }

    /**
     * If a cart somehow has no store id, still keep the user inside the
     * matching category where possible instead of dropping them on Home.
     */
    if (
      RESTAURANT_CATEGORY_ALIASES.has(
        normalizedCategorySlug,
      )
    ) {
      router.replace(
        '/category/restaurants',
      );

      return;
    }

    router.replace('/');
  }

  function openCartProduct(item: CartItem) {
    const owner = Object.values(physicalCarts).find(group =>
      group.items.some(line => line.lineId === item.lineId && line.id === item.id),
    );
    if (!owner || isPrintJobCartItem(item) || isRequestAnythingCart || isLaundryCart) return;
    router.push({
      pathname: '/supermarket-product/[id]',
      params: { id: item.id, storeId: owner.storeId, variantId: item.variantId ?? undefined },
    });
  }

  function editCartItem(
    item: CartItem,
  ) {
    if (
      isPrintJobCartItem(item) &&
      storeId
    ) {
      router.push({
        pathname:
          '/bookstore-category/[slug]',
        params: {
          slug:
            item.printJob.categorySlug,
          storeId,
          categoryKey:
            item.printJob
              .catalogCategoryId,
          label:
            item.name,
          editLineId:
            item.lineId,
        },
      });

      return;
    }

    continueShopping();
  }

  function handleCheckout() {
    if (minimumHint || exchangeLock.current) return;
    if (!storeId) {
      return;
    }

    setActiveCart(storeId);

    /**
     * Guest checkout is allowed.
     *
     * The app creates a persistent anonymous Supabase
     * session in the root layout, so checkout does not
     * require a visible Login step.
     */

    /**
     * Delivery location is required before checkout.
     *
     * The customer always sees the map first. The selected coordinates
     * and reverse-geocoded address are saved in customer-store, then
     * location-picker forwards the customer to checkout.
     */
    router.push({
      pathname: '/location-picker',
      params: {
        storeId,

        source: 'cart',

        paymentProcessingFee:
          effectivePaymentProcessingFee.toFixed(2),

        deliveryFee:
          deliveryFee.toFixed(2),

        grandTotal:
          grandTotal.toFixed(2),

        spinRewardId:
          spinSession?.id ?? '',

        spinRewardType:
          spinReward?.type ?? '',

        spinRewardValue:
          spinReward
            ? spinReward.value.toFixed(2)
            : '0.00',

        spinRewardSavings:
          activeSpinSavings.toFixed(2),

        spinRewardStatus:
          spinSession?.rewardStatus ?? '',
      },
    });
  }

  function addRecommendation(
    product: CatalogProduct,
  ) {
    if (
      !currentCart ||
      !storeId ||
      !storeName
    ) {
      return;
    }

    const selection = getQuickAddSelection(product);
    if (!selection) {
      router.push({
        pathname: '/supermarket-product/[id]',
        params: { id: product.id, storeId },
      });

      return;
    }

    addItem(
      {
        id: storeId,
        name: storeName,
        icon: storeIcon ?? '🏪',
        categorySlug:
          currentCart.categorySlug,
        deliveryFee:
          Number(currentCart.deliveryFee ?? 0),
        minimumOrder:
          Number(minimumOrder ?? 0),
      },
      {
        id: product.id,
        name: product.name,
        description:
          product.description,
        price: selection.price,
        icon: product.icon,
        variantId: selection.variantId,
        variantName: selection.variantName,
        isAgeRestricted: product.isAgeRestricted,
      },
    );
  }

  /* ============================================================
   * EMPTY STATE
   * ============================================================
   */

  if (availableCarts.length === 0) {
    return (
      <View style={styles.emptyScreen}>
        <Stack.Screen options={CART_SCREEN_OPTIONS} />

        <View
          style={[
            styles.emptyContainer,
            {
              paddingTop:
                Math.max(insets.top, 18),
            },
          ]}
        >
          <View
            style={styles.emptyIllustration}
          >
            <EmptyCartIllustration />
          </View>



          <Text
            style={styles.emptyTitle}
          >
            السلة لسه فاضية
          </Text>

          <Text
            style={
              styles.emptyDescription
            }
          >
            اختار اللي محتاجه وإحنا هنرتّب الباقي
          </Text>

          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.primaryButton,
              pressed &&
                styles.primaryButtonPressed,
            ]}
            onPress={() =>
              router.replace('/')
            }
          >
            <Text
              style={
                styles.primaryButtonText
              }
            >
              ابدأ التسوق
            </Text>


          </Pressable>
        </View>
      </View>
    );
  }

  /*
   * While the multi-cart dispatcher effect replaces this route with
   * /cart-picker, render nothing so the temporary Cart card never flashes.
   */
  if (
    hasMultipleCarts &&
    !requestedCartStoreId
  ) {
    return null;
  }

  /* ============================================================
   * SELECTED CART DETAILS
   * ============================================================
   */

  if (!currentCart) {
    return null;
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={CART_SCREEN_OPTIONS} />

      {/* STICKY HEADER */}

      <View
        style={[
          styles.header,
          Platform.OS === 'android' && {
            paddingTop:
              Math.max(insets.top, 24) + 10,
          },
        ]}
      >
        <Pressable
          style={({ pressed }) => [
            styles.backButton,

            pressed &&
              styles.buttonPressed,
          ]}
          onPress={handleBack}
        >
          <Ionicons
            name="arrow-back"
            size={20}
            color="#262626"
          />
        </Pressable>

        <View
          style={styles.headerContent}
        >
          <Text
            style={styles.pageTitle}
          >
            سلة المشتريات
          </Text>

          {hasMultipleCarts ? (
            <Text
              style={
                styles.headerStoreName
              }
              numberOfLines={1}
            >
              {storeName}
            </Text>
          ) : null}
        </View>

        <Pressable
          hitSlop={10}
          style={({ pressed }) => [
            styles.clearCartButton,

            pressed &&
              styles.buttonPressed,
          ]}
          onPress={() =>
            setClearModalVisible(true)
          }
        >
          <Text
            style={
              styles.clearCartButtonText
            }
          >
            إفراغ السلة
          </Text>
        </Pressable>
      </View>

      <ScrollView
        style={
          styles.mainScrollView
        }
        contentContainerStyle={
          styles.pageContent
        }
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={
          false
        }
      >
        {/* ITEMS */}

        <View style={styles.itemsSection}>
          {items.map(
            (item, index) => {
              const catalogProduct =
                productsById.get(item.id);

              const imageUrl =
                getProductImage(
                  catalogProduct,
                );

              const itemTotal =
                Number(item.price) *
                item.quantity;

              const selectedVariant =
                item.variantId
                  ? catalogProduct?.variants.find(
                      (variant) =>
                        variant.id ===
                        item.variantId,
                    ) ?? null
                  : null;

              const compareAtUnitPrice =
                selectedVariant?.compareAtPrice ??
                catalogProduct?.compareAtPrice ??
                null;

              const hasOfferPrice =
                compareAtUnitPrice !== null &&
                Number(compareAtUnitPrice) >
                  Number(item.price);

              const compareAtTotal =
                hasOfferPrice
                  ? Number(compareAtUnitPrice) *
                    item.quantity
                  : 0;

              const variantName =
                item.variantName;

              const isLast =
                index ===
                items.length - 1;

              return (
                <Pressable
                  key={item.lineId}
                  accessible={false}
                  disabled={isPrintJobCartItem(item) || isRequestAnythingCart || isLaundryCart}
                  onPress={() => openCartProduct(item)}
                  style={[
                    styles.itemRow,

                    isLast &&
                      styles.itemRowLast,
                  ]}
                >
                  {/* PRODUCT DETAILS */}

                  <View
                    style={
                      styles.itemContent
                    }
                  >
                    <Text
                      style={styles.itemName}
                      numberOfLines={2}
                    >
                      {item.name}
                    </Text>

                    {!!variantName && (
                      <Text
                        style={
                          styles.variantName
                        }
                        numberOfLines={1}
                      >
                        {variantName}
                      </Text>
                    )}

                    <Pressable
                      style={(responsiveness) => [
                        styles.editButton,

                        responsiveness.pressed &&
                          styles.buttonPressed,
                      ]}
                      onPress={
                        () =>
                          editCartItem(
                            item,
                          )
                      }
                    >
                      <Ionicons
                        name="pencil-outline"
                        size={15}
                        color={BRAND_GREEN}
                      />

                      <Text
                        style={
                          styles.editButtonText
                        }
                      >
                        {isPrintJobCartItem(
                          item,
                        )
                          ? item.printJob
                              .uiCopy
                              .cartEditLabel
                          : 'تعديل'}
                      </Text>
                    </Pressable>

                    <View
                      style={
                        styles.itemPriceContainer
                      }
                    >
                      <View
                        style={
                          styles.itemPriceRow
                        }
                      >
                        <View
                          style={
                            hasOfferPrice
                              ? styles.itemOfferPriceWrap
                              : undefined
                          }
                        >
                          <Text
                            style={
                              styles.itemPrice
                            }
                            numberOfLines={1}
                          >
                            {formatPrice(
                              itemTotal,
                            )}
                          </Text>
                        </View>

                        {hasOfferPrice ? (
                          <Text
                            style={
                              styles.itemOldPrice
                            }
                            numberOfLines={1}
                          >
                            {formatPrice(
                              compareAtTotal,
                            )}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  </View>

                  {/* PRODUCT IMAGE */}

                  <View
                    style={styles.itemMedia}
                  >
                    {isRequestAnythingCart ? (
                      <Image
                        source={
                          REQUEST_ANYTHING_CART_IMAGE
                        }
                        style={styles.itemImage}
                        resizeMode="contain"
                      />
                    ) : isLaundryCart ? (
                      <Image
                        source={
                          LAUNDRY_CART_IMAGE
                        }
                        style={styles.itemImage}
                        resizeMode="contain"
                      />
                    ) : canDisplayImage(
                        imageUrl,
                      ) ? (
                      <Image
                        source={{
                          uri: imageUrl!,
                        }}
                        style={styles.itemImage}
                        resizeMode="cover"
                        onError={() =>
                          markImageAsFailed(
                            imageUrl!,
                          )
                        }
                      />
                    ) : (
                      <View
                        style={
                          styles.itemImageFallback
                        }
                      >
                        {item.icon ? (
                          <Text
                            style={
                              styles.itemEmoji
                            }
                          >
                            {item.icon}
                          </Text>
                        ) : (
                          <Ionicons
                            name="restaurant-outline"
                            size={30}
                            color="#bbbbbb"
                          />
                        )}
                      </View>
                    )}

                    {/* QUANTITY PILL */}

                    {isPrintJobCartItem(
                      item,
                    ) ? (
                      <View
                        style={[
                          styles.quantityControl,
                          styles.printJobControl,
                        ]}
                      >
                        <Pressable
                          accessibilityLabel={
                            item.printJob
                              .uiCopy
                              .cartDeleteAccessibilityLabel
                          }
                          style={({ pressed }) => [
                            styles.quantityButton,
                            pressed &&
                              styles.buttonPressed,
                          ]}
                          onPress={() => {
                            if (!storeId) {
                              return;
                            }

                            if (
                              items.length === 1
                            ) {
                              clearOrderNotes(
                                storeId,
                              );
                            }

                            removeStoreLine(
                              storeId,
                              item.lineId,
                            );
                          }}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={17}
                            color={BRAND_GREEN}
                          />
                        </Pressable>
                      </View>
                    ) : (
                    <View
                      style={
                        styles.quantityControl
                      }
                    >
                      <Pressable
                        style={({ pressed }) => [
                          styles.quantityButton,

                          pressed &&
                            styles.buttonPressed,
                        ]}
                        onPress={() => {
                          if (!storeId) {
                            return;
                          }

                          if (
                            item.quantity <= 1
                          ) {
                            if (
                              items.length === 1
                            ) {
                              clearOrderNotes(
                                storeId,
                              );
                            }

                            removeStoreItem(
                              storeId,
                              item.id,
                              item.variantId ??
                                null,
                            );

                            return;
                          }

                          decreaseStoreItem(
                            storeId,
                            item.id,
                            item.variantId ??
                              null,
                          );
                        }}
                      >
                        <Ionicons
                          name={
                            item.quantity <= 1
                              ? 'trash-outline'
                              : 'remove'
                          }
                          size={
                            item.quantity <= 1
                              ? 16
                              : 18
                          }
                          color={BRAND_GREEN}
                        />
                      </Pressable>

                      <ProductQuantity productId={item.id} count={item.quantity} style={styles.quantityText} />

                      <Pressable
                        style={({ pressed }) => [
                          styles.quantityButton,

                          pressed &&
                            styles.buttonPressed,
                        ]}
                        onPress={() => {
                          if (!storeId) {
                            return;
                          }

                          increaseStoreItem(
                            storeId,
                            item.id,
                            item.variantId ??
                              null,
                          );
                        }}
                      >
                        <Ionicons
                          name="add"
                          size={19}
                          color={BRAND_GREEN}
                        />
                      </Pressable>
                    </View>
                    )}
                  </View>
                </Pressable>
              );
            },
          )}
        </View>

        {points.failed ? (
          <Pressable onPress={points.refresh} style={styles.pointsRow}>
            <Text>تعذّر عرض النقاط • اضغط للتحديث</Text>
          </Pressable>
        ) : points.account ? (
          <Pressable accessibilityRole="button" style={styles.pointsRow}
            disabled={isApplyingVoucher || isSpinStatusLoading || !!spinError || hasActiveCurrentOrderSpinReward ||
              (!!appliedVoucher && !appliedPoints) || (!appliedPoints && !savedDiscount && pounds < 1)}
            onPress={() => {
              if (appliedPoints) return removeAppliedVoucher();
              if (savedDiscount) return void applyCartVoucher(savedDiscount.code);
              Alert.alert('استخدام النقاط', 'تحويل ' + pounds * 40 + ' نقطة لخصم ' + pounds +
                ' ج.م؟ لو شلت الخصم أو خرجت من السلة، هيفضل محفوظ للطلب الجاي.', [
                { text: 'إلغاء', style: 'cancel' },
                { text: 'استخدم النقاط', onPress: () => void applyCartVoucher(undefined, pounds) },
              ]);
            }}>
            <Image style={{ width: 40, height: 40 }} source={require('../assets/images/navienty-gold-coin.webp')} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ textAlign: 'right', fontWeight: '700' }}>استخدم نقاطك • {points.account.points.toLocaleString('en-US')} نقطة</Text>
              <Text style={{ textAlign: 'right', color: '#146443', fontSize: 13 }}>
                {isApplyingVoucher || isSpinStatusLoading ? 'جاري التحقق…'
                  : spinError ? 'تعذّر التحقق من المكافآت' : hasActiveCurrentOrderSpinReward || (appliedVoucher && !appliedPoints) ? 'غير متاح مع خصم آخر'
                  : appliedPoints ? 'تم خصم ' + voucherDiscount + ' ج.م • إزالة'
                  : savedDiscount ? 'طبّق خصمك المحفوظ بقيمة ' + savedDiscount.amount + ' ج.م'
                  : pounds > 0 ? 'خصم ' + pounds + ' ج.م مقابل ' + pounds * 40 + ' نقطة'
                  : 'كل ٤٠ نقطة بجنيه على المنتجات'}
              </Text>
              {!appliedPoints && !savedDiscount && saved.length > 0 && (
                <Text style={{ textAlign: 'right' }}>خصم محفوظ من {Math.min(...saved.map(c => c.amount))} ج.م يحتاج منتجات بنفس القيمة من متجر واحد</Text>
              )}
            </View>
            <Ionicons name={appliedPoints ? 'checkmark-circle' : 'ellipse-outline'} size={22} color="#00894B" />
          </Pressable>
        ) : null}

        {/* RECOMMENDATIONS */}

        {recommendations.length > 0 && (
          <View
            style={
              styles.recommendationsSection
            }
          >
            <Text
              style={
                styles.recommendationsTitle
              }
            >
              قد يعجبك أيضًا...
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={
                false
              }
              contentContainerStyle={
                styles.recommendationsScroll
              }
            >
              {recommendations.map(
                (product) => {
                  const imageUrl =
                    getProductImage(
                      product,
                    );

                  const displayPrice =
                    getProductDisplayPrice(
                      product,
                    );

                  const hasVariants = hasProductChoices(product);

                  return (
                    <Pressable
                      key={product.id}
                      accessibilityRole="button"
                      onPress={() => {
                        if (storeId) router.push({
                          pathname: '/supermarket-product/[id]',
                          params: { id: product.id, storeId },
                        });
                      }}
                      style={
                        styles.recommendationCard
                      }
                    >
                      <View
                        style={
                          styles.recommendationImageWrapper
                        }
                      >
                        {canDisplayImage(
                          imageUrl,
                        ) ? (
                          <Image
                            source={{
                              uri: imageUrl!,
                            }}
                            style={
                              styles.recommendationImage
                            }
                            resizeMode="cover"
                            onError={() =>
                              markImageAsFailed(
                                imageUrl!,
                              )
                            }
                          />
                        ) : (
                          <View
                            style={
                              styles.recommendationImageFallback
                            }
                          >
                            {product.icon ? (
                              <Text
                                style={
                                  styles.recommendationEmoji
                                }
                              >
                                {product.icon}
                              </Text>
                            ) : (
                              <Ionicons
                                name="image-outline"
                                size={28}
                                color="#b5b5b5"
                              />
                            )}
                          </View>
                        )}

                        <Pressable
                          style={({ pressed }) => [
                            styles.recommendationAddButton,

                            pressed &&
                              styles.recommendationAddButtonPressed,
                          ]}
                          onPress={event => {
                            event.stopPropagation();
                            addRecommendation(product);
                          }}
                        >
                          <Ionicons
                            name={
                              hasVariants
                                ? 'chevron-forward'
                                : 'add'
                            }
                            size={
                              hasVariants
                                ? 17
                                : 20
                            }
                            color={BRAND_GREEN}
                          />
                        </Pressable>
                      </View>

                      <Text
                        style={
                          styles.recommendationName
                        }
                        numberOfLines={2}
                      >
                        {product.name}
                      </Text>

                      <Text
                        style={
                          styles.recommendationPrice
                        }
                        numberOfLines={1}
                      >
                        {hasVariants
                          ? `من ${formatPrice(
                              displayPrice,
                            )}`
                          : formatPrice(
                              displayPrice,
                            )}
                      </Text>
                    </Pressable>
                  );
                },
              )}
            </ScrollView>
          </View>
        )}


        {/* ORDER NOTES — REFERENCE STYLE */}

        <View
          style={
            styles.referenceNotesSection
          }
        >
          <Text
            style={
              styles.referenceSectionTitle
            }
          >
            ملاحظات إضافية
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="دوّن ملاحظة على الطلب"
            style={({ pressed }) => [
              styles.referenceNotesRow,
              pressed &&
                styles.referenceNotesRowPressed,
            ]}
            onPress={
              openOrderNoteEditor
            }
          >
            <Ionicons
              name="chatbox-outline"
              size={21}
              color="#242424"
              style={
                styles.referenceNotesIcon
              }
            />

            <View
              style={
                styles.referenceNotesCopy
              }
            >
              <Text
                style={
                  styles.referenceNotesLabel
                }
              >
                دوّن ملاحظة
              </Text>

              <Text
                style={[
                  styles.referenceNotesPreview,
                  !orderNotes.trim() &&
                    styles.referenceNotesPreviewPlaceholder,
                ]}
                numberOfLines={2}
              >
                {orderNotes.trim()
                  ? orderNotes
                  : 'هل تود أن تخبرنا أي شيء آخر؟'}
              </Text>
            </View>
          </Pressable>
        </View>

        {/* VOUCHER — REFERENCE STYLE */}

        <View
          style={
            styles.referenceVoucherSection
          }
        >
          <Text
            style={
              styles.referenceSectionTitle
            }
          >
            وفّر على طلبك
          </Text>

          {hasActiveCurrentOrderSpinReward ? (
            <View
              style={
                styles.referenceVoucherSpinNotice
              }
            >
              <View
                style={
                  styles.referenceVoucherSpinNoticeIcon
                }
              >
                <Ionicons
                  name="gift-outline"
                  size={18}
                  color={BRAND_GREEN}
                />
              </View>

              <View
                style={
                  styles.referenceVoucherSpinNoticeCopy
                }
              >
                <Text
                  style={
                    styles.referenceVoucherSpinNoticeTitle
                  }
                >
                  القسيمة غير متاحة مع مكافأة Spin
                </Text>

                <Text
                  style={
                    styles.referenceVoucherSpinNoticeText
                  }
                >
                  لا يمكن استخدام قسيمة مع مكافأة الـSpin على نفس الطلب.
                </Text>
              </View>
            </View>
          ) : (
            <>
              <View
                style={[
                  styles.referenceVoucherField,
                  appliedVoucher &&
                    styles.referenceVoucherFieldApplied,
                ]}
              >
                <Ionicons
                  name={
                    appliedVoucher
                      ? 'ticket'
                      : 'ticket-outline'
                  }
                  size={20}
                  color={
                    appliedVoucher
                      ? BRAND_GREEN
                      : '#A0A0A0'
                  }
                />

                {appliedVoucher ? (
                  <View
                    style={
                      styles.referenceVoucherAppliedCopy
                    }
                  >
                    <Text
                      style={
                        styles.referenceVoucherAppliedCode
                      }
                      numberOfLines={1}
                    >
                      {appliedVoucher.code}
                    </Text>

                    <Text
                      style={
                        styles.referenceVoucherAppliedSaving
                      }
                      numberOfLines={1}
                    >
                      وفّرت{' '}
                      {formatSummaryAmount(
                        voucherDiscount,
                      )}{' '}
                      ج.م
                    </Text>
                  </View>
                ) : (
                  <TextInput
                    autoCapitalize="characters"
                    autoCorrect={false}
                    editable={!isApplyingVoucher}
                    maxLength={32}
                    placeholder="قم بإدخال رمز القسيمة هنا"
                    placeholderTextColor="#777777"
                    returnKeyType="done"
                    style={
                      styles.referenceVoucherInput
                    }
                    value={
                      voucherCode
                    }
                    onChangeText={
                      handleVoucherCodeChange
                    }
                    onSubmitEditing={() => {
                      void applyCartVoucher();
                    }}
                  />
                )}

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    appliedVoucher
                      ? 'إزالة القسيمة'
                      : 'إرسال رمز القسيمة'
                  }
                  disabled={
                    !appliedVoucher &&
                    (
                      isApplyingVoucher ||
                      voucherCode
                        .trim()
                        .length < 3
                    )
                  }
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.referenceVoucherAction,
                    pressed &&
                      styles.referenceVoucherActionPressed,
                  ]}
                  onPress={() => {
                    if (appliedVoucher) {
                      removeAppliedVoucher();
                      return;
                    }

                    void applyCartVoucher();
                  }}
                >
                  {isApplyingVoucher &&
                  !appliedVoucher ? (
                    <ActivityIndicator
                      size="small"
                      color={
                        BRAND_GREEN
                      }
                    />
                  ) : (
                    <Text
                      style={[
                        styles.referenceVoucherActionText,
                        !appliedVoucher &&
                          voucherCode
                            .trim()
                            .length < 3 &&
                          styles.referenceVoucherActionTextDisabled,
                      ]}
                    >
                      {appliedVoucher
                        ? 'إزالة'
                        : 'إرسال'}
                    </Text>
                  )}
                </Pressable>
              </View>

              {voucherError ? (
                <View
                  style={
                    styles.referenceVoucherErrorRow
                  }
                >
                  <Ionicons
                    name="alert-circle-outline"
                    size={13}
                    color="#D64B4B"
                  />

                  <Text
                    style={
                      styles.referenceVoucherErrorText
                    }
                  >
                    {voucherError}
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </View>

        <DriverTipCard amount={driverTipAmount} onChange={setDriverTipAmount} />

        {/* PAYMENT SUMMARY — REFERENCE STYLE */}

        <View
          style={
            styles.referencePaymentSummary
          }
        >
          <Text style={{ fontSize: 12, lineHeight: 18, color: '#626965', textAlign: 'right', writingDirection: 'rtl', marginBottom: 6 }}>
            عند الطلب من أكتر من متجر، بتُضاف رسوم توصيل لكل متجر إضافي للإجمالي
          </Text>
          <Text
            style={
              styles.referencePaymentTitle
            }
          >
            ملخص الدفع
          </Text>

          <View
            style={
              styles.referenceSummaryRow
            }
          >
            <Text
              style={
                styles.referenceSummaryLabel
              }
            >
              إجمالي المنتجات
            </Text>

            <Text
              style={
                styles.referenceSummaryValue
              }
            >
              {formatSummaryAmount(
                subtotal,
              )}
            </Text>
          </View>

          {voucherDiscount > 0 &&
            voucherDiscountTarget ===
              'order_subtotal' && (
              <View
                style={
                  styles.referenceSummaryRow
                }
              >
                <Text
                  style={
                    styles.referenceDiscountLabel
                  }
                >
                  خصم القسيمة
                </Text>

                <Text
                  style={
                    styles.referenceDiscountValue
                  }
                >
                  -{formatSummaryAmount(
                    voucherDiscount,
                  )}
                </Text>
              </View>
            )}

          <View
            style={
              styles.referenceSummaryRow
            }
          >
            <View
              style={
                styles.referenceSummaryLabelWithInfo
              }
            >
              <Text
                style={
                  styles.referenceSummaryLabel
                }
              >
                {extraStoreFee > 0 ? 'التوصيل الأساسي' : 'رسوم التوصيل'}
              </Text>

              <Ionicons
                name="information-circle-outline"
                size={14}
                color="#8C8C8C"
              />
            </View>

            <Text
              style={
                styles.referenceSummaryValue
              }
            >
              {quotedDeliveryFee === null
                ? 'تُحدد حسب الموقع'
                : quotedDeliveryFee === 0
                  ? 'مجاني'
                  : formatSummaryAmount(voucherDeliveryFee)}
            </Text>
          </View>

          {voucherDiscount > 0 &&
            voucherDiscountTarget ===
              'delivery_fee' && (
              <View
                style={
                  styles.referenceSummaryRow
                }
              >
                <Text
                  style={
                    styles.referenceDiscountLabel
                  }
                >
                  خصم التوصيل
                </Text>

                <Text
                  style={
                    styles.referenceDiscountValue
                  }
                >
                  -{formatSummaryAmount(
                    voucherDiscount,
                  )}
                </Text>
              </View>
            )}

          <View
            style={
              styles.referenceSummaryRow
            }
          >
            <View
              style={
                styles.referenceSummaryLabelWithInfo
              }
            >
              <Text
                style={
                  styles.referenceSummaryLabel
                }
              >
                رسوم السحب
              </Text>

              <Ionicons
                name="information-circle-outline"
                size={14}
                color="#8C8C8C"
              />
            </View>

            <Text
              style={
                styles.referenceSummaryValue
              }
            >
              {formatSummaryAmount(
                paymentProcessingFee,
              )}
            </Text>
          </View>

          {activeSpinSavings > 0 ? (
            <View
              style={
                styles.referenceSummaryRow
              }
            >
              <Text
                style={
                  styles.referenceDiscountLabel
                }
              >
                {spinReward?.type ===
                'processing_fee_waiver'
                  ? 'مكافأة Spin — رسوم السحب'
                  : 'مكافأة Spin'}
              </Text>

              <Text
                style={
                  styles.referenceDiscountValue
                }
              >
                -{formatSummaryAmount(
                  activeSpinSavings,
                )}
              </Text>
            </View>
          ) : null}

          {spinReward?.type ===
          'next_order_discount' &&
          !spinRewardDifferentStore ? (
            <View
              style={
                styles.referenceSummaryRow
              }
            >
              <Text
                style={
                  styles.referenceSummaryLabel
                }
              >
                مكافأة الطلب الجاي
              </Text>

              <Text
                style={
                  styles.referenceDiscountValue
                }
              >
                {formatSummaryAmount(
                  spinReward.value,
                )} ج.م
              </Text>
            </View>
          ) : null}

          {driverTipAmount > 0 ? (
            <View style={styles.referenceSummaryRow}>
              <Text style={styles.referenceSummaryLabel}>إكرامية السائق</Text>
              <Text style={styles.referenceSummaryValue}>
                {formatSummaryAmount(driverTipAmount)} ج.م
              </Text>
            </View>
          ) : null}

          <View
            style={[
              styles.referenceSummaryRow,
              styles.referenceTotalRow,
            ]}
          >
            <Text
              style={
                styles.referenceTotalLabel
              }
            >
              المبلغ الإجمالي (ج.م)
            </Text>

            <Text
              style={
                styles.referenceTotalValue
              }
            >
              {formatSummaryAmount(
                grandTotal,
              )}
            </Text>
          </View>
        </View>

        <CartFeedback blocked={!!minimumHint} fee={quotedDeliveryFee == null ? null : discountedDeliveryFee} />
      </ScrollView>

      {/* BOTTOM CHECKOUT */}

      <View
        style={[
          styles.checkoutBarWrapper,
          {
            paddingBottom: Math.max(
              insets.bottom,
              18,
            ),
          },
        ]}
      >
        {!!minimumHint && (
          <Text style={{ textAlign: 'center', color: '#737373', marginBottom: 10 }}>
            {minimumHint}
          </Text>
        )}
        <View style={styles.checkoutBar}>
          <Pressable
            style={({ pressed }) => [
              styles.addItemsButton,

              pressed &&
                styles.bottomButtonPressed,
            ]}
            onPress={continueShopping}
          >
            <Text
              style={
                styles.addItemsButtonText
              }
            >
              أضف المزيد
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.checkoutButton,
              !!minimumHint && { backgroundColor: '#AAA' },

              pressed &&
                styles.bottomButtonPressed,
            ]}
            disabled={!!minimumHint || isApplyingVoucher}
            onPress={handleCheckout}
          >
            <Text
              style={styles.checkoutButtonText}
            >
              تابع للدفع
            </Text>
          </Pressable>
        </View>
      </View>

      {/* ORDER NOTE EDITOR */}

      <Modal
        visible={
          noteEditorVisible
        }
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={
          closeOrderNoteEditor
        }
        onShow={() => {
          requestAnimationFrame(
            () => {
              noteInputRef.current?.focus();
            },
          );
        }}
      >
        <KeyboardAvoidingView
          style={
            styles.noteEditorModalRoot
          }
          behavior={
            Platform.OS === 'ios'
              ? 'padding'
              : 'height'
          }
        >
          <Pressable
            style={
              styles.noteEditorBackdrop
            }
            onPress={
              closeOrderNoteEditor
            }
          />

          <View
            style={
              styles.noteEditorSheet
            }
          >
            <View
              style={
                styles.noteEditorInputFrame
              }
            >
              <TextInput
                ref={
                  noteInputRef
                }
                autoFocus
                multiline
                maxLength={200}
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
                style={
                  styles.noteEditorInput
                }
                value={
                  draftOrderNote
                }
                onChangeText={
                  handleDraftOrderNoteChange
                }
                onSubmitEditing={
                  closeOrderNoteEditor
                }
                placeholder="دوّن ملاحظة"
                placeholderTextColor="#A0A0A0"
                textAlign="right"
                textAlignVertical="top"
              />
            </View>

            <Text
              style={
                styles.noteEditorCounter
              }
            >
              {draftOrderNote.length}/200
            </Text>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* CLEAR CART MODAL */}

      {clearModalVisible ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() =>
            setClearModalVisible(false)
          }
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
            <View
              style={styles.modalDangerIcon}
            >
              <Ionicons
                name="trash-outline"
                size={22}
                color="#d64b4b"
              />
            </View>

            <Text
              style={styles.modalTitle}
            >
              إفراغ السلة؟
            </Text>

            <Text
              style={
                styles.modalDescription
              }
            >
              سيتم حذف منتجات{' '}
              {storeName ?? 'هذا المتجر'}{' '}
              فقط، ولن تتأثر السلال الأخرى.
            </Text>

            <Pressable
              style={({ pressed }) => [
                styles.dangerButton,

                pressed &&
                  styles.buttonPressed,
              ]}
              onPress={handleClearCart}
            >
              <Text
                style={
                  styles.dangerButtonText
                }
              >
                نعم، إفراغ هذه السلة
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.modalCancelButton,

                pressed &&
                  styles.buttonPressed,
              ]}
              onPress={() =>
                setClearModalVisible(false)
              }
            >
              <Text
                style={
                  styles.modalCancelButtonText
                }
              >
                إلغاء
              </Text>
            </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  /* ============================================================
   * MULTI CART PICKER
   * ============================================================
   */

  cartPickerScreen: {
    backgroundColor: 'transparent',
    flex: 1,
    justifyContent: 'flex-end',
  },

  cartPickerBackdrop: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    top: 0,
    backgroundColor:
      'rgba(0, 0, 0, 0.46)',
  },

  cartPickerSheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '76%',
    minHeight: 310,
    overflow: 'hidden',
    paddingBottom: 11,
    paddingHorizontal: 18,
    paddingTop: 0,

    shadowColor: '#000000',
    shadowOffset: {
      width: 0,
      height: -6,
    },
    shadowOpacity: 0.16,
    shadowRadius: 16,

    elevation: 24,
  },

  sheetDragArea: {
    marginHorizontal: -18,
    paddingHorizontal: 18,
    paddingTop: 7,
  },

  sheetHandle: {
    alignSelf: 'center',
    backgroundColor: '#e5e5e5',
    borderRadius: 3,
    height: 4,
    marginTop: 3,
    width: 44,
  },

  sheetTopRow: {
    alignItems: 'center',
    flexDirection: 'row-reverse',
    height: 52,
    justifyContent: 'flex-start',
  },

  sheetCloseButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#e1e1e1',
    borderRadius: 22,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },

  sheetCloseButtonPressed: {
    backgroundColor: '#f6f6f6',
    transform: [
      {
        scale: 0.97,
      },
    ],
  },

  cartPickerTitle: {
    color: '#1e1e1e',
    fontSize: 21,
    fontWeight: '900',
    lineHeight: 28,
    marginBottom: 10,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  cartPickerList: {
    flexGrow: 0,
  },

  cartPickerListContent: {
    paddingBottom: 4,
  },

  cartPickerRow: {
    alignItems: 'center',
    flexDirection: 'row-reverse',
    minHeight: 92,
    paddingVertical: 8,
  },

  cartPickerRowBorder: {
    borderBottomColor: '#e6e6e6',
    borderBottomWidth: 1,
  },

  cartPickerRowPressed: {
    opacity: 0.74,
  },

  cartPickerLogoBox: {
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    borderColor: '#eeeeee',
    borderRadius: 11,
    borderWidth: 1,
    height: 62,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 62,
  },

  cartPickerLogo: {
    height: '100%',
    width: '100%',
  },

  cartPickerLogoFallback: {
    fontSize: 30,
  },

  cartPickerStoreContent: {
    flex: 1,
    marginHorizontal: 12,
  },

  cartPickerStoreName: {
    color: '#1d1d1d',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  cartPickerItemCount: {
    color: '#444444',
    fontSize: 12.5,
    marginTop: 3,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  cartPickerPrice: {
    color: '#1d1d1d',
    fontSize: 14.5,
    fontWeight: '700',
    minWidth: 80,
    textAlign: 'left',
  },

  cartPickerNote: {
    borderTopColor: '#e6e6e6',
    borderTopWidth: 1,
    marginTop: 7,
    paddingHorizontal: 10,
    paddingTop: 18,
  },

  cartPickerNoteText: {
    color: '#858585',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    writingDirection: 'rtl',
  },

  homeIndicator: {
    alignSelf: 'center',
    backgroundColor: '#111111',
    borderRadius: 4,
    height: 5,
    marginTop: 20,
    width: 134,
  },

  /* ============================================================
   * NORMAL CART SCREEN
   * ============================================================
   */

  screen: {
    flex: 1,
    backgroundColor: '#ffffff',
  },

  mainScrollView: {
    flex: 1,
  },

  pageContent: {
    paddingBottom: 114,
  },

  /* ---------------------------------- */
  /* STICKY HEADER                      */
  /* ---------------------------------- */

  header: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    flexDirection: 'row',
    flexShrink: 0,
    paddingHorizontal: 18,
    paddingTop: 48,
    paddingBottom: 14,
    position: 'relative',
    zIndex: 100,

    shadowColor: '#000000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.025,
    shadowRadius: 4,

    elevation: 2,
  },

  backButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#e5e5e5',
    borderRadius: 22,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },

  headerContent: {
    alignItems: 'center',
    bottom: 14,
    height: 44,
    justifyContent: 'center',
    left: 72,
    position: 'absolute',
    right: 72,
  },

  pageTitle: {
    color: '#202020',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    width: '100%',
  },

  headerStoreName: {
    color: '#8a8a8a',
    fontSize: 11,
    marginTop: 2,
    textAlign: 'center',
    width: '100%',
  },

  clearCartButton: {
    marginLeft: 'auto',
    paddingHorizontal: 6,
    paddingVertical: 7,
  },

  clearCartButtonText: {
    color: '#777777',
    fontSize: 11,
    fontWeight: '700',
  },

  /* ---------------------------------- */
  /* CART ITEMS                         */
  /* ---------------------------------- */

  itemsSection: {
    paddingHorizontal: 18,
  },

  itemRow: {
    flexDirection: 'row',
    minHeight: 178,
    paddingBottom: 18,
    paddingTop: 8,
    borderBottomColor: '#e8e8e8',
    borderBottomWidth: 1,
  },

  itemRowLast: {
    borderBottomWidth: 0,
  },

  itemContent: {
    flex: 1,
    justifyContent: 'flex-start',
    paddingRight: 12,
  },

  itemName: {
    color: '#242424',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
    textAlign: 'left',
  },

  variantName: {
    color: '#777777',
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
    textAlign: 'left',
    width: '100%',
  },

  editButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    marginTop: 8,
    paddingVertical: 2,
  },

  editButtonText: {
    borderBottomColor: BRAND_GREEN,
    borderBottomWidth: 1,
    color: BRAND_GREEN,
    fontSize: 12.5,
    fontWeight: '600',
    marginLeft: 4,
  },

  itemPriceContainer: {
    marginTop: 'auto',
    paddingBottom: 4,
  },

  itemPriceRow: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: 8,
  },

  itemOfferPriceWrap: {
    alignSelf: 'flex-start',
    borderBottomColor: '#BFFF00',
    borderBottomWidth: 2,
  },

  itemPrice: {
    color: '#242424',
    fontSize: 14.5,
    fontWeight: '600',
    writingDirection: 'ltr',
  },

  itemOldPrice: {
    color: '#858585',
    fontSize: 12,
    fontWeight: '500',
    textDecorationLine: 'line-through',
    writingDirection: 'ltr',
  },

  itemMedia: {
    height: 158,
    position: 'relative',
    width: 158,
  },

  itemImage: {
    backgroundColor: '#f2f2f2',
    borderRadius: 13,
    height: '100%',
    width: '100%',
  },

  itemImageFallback: {
    alignItems: 'center',
    backgroundColor: '#f4f4f4',
    borderRadius: 13,
    height: '100%',
    justifyContent: 'center',
    width: '100%',
  },

  itemEmoji: {
    fontSize: 40,
  },

  quantityControl: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#e4e4e4',
    borderRadius: 21,
    borderWidth: 1,
    bottom: -6,
    flexDirection: 'row',
    height: 40,
    justifyContent: 'space-between',
    left: 6,
    paddingHorizontal: 4,
    position: 'absolute',
    right: 6,

    shadowColor: '#000000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 5,

    elevation: 4,
  },

  printJobControl: {
    justifyContent: 'center',
    minWidth: 48,
  },

  quantityButton: {
    alignItems: 'center',
    borderRadius: 17,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },

  quantityText: {
    color: '#242424',
    fontSize: 14,
    fontWeight: '600',
    minWidth: 30,
    textAlign: 'center',
  },

  /* ---------------------------------- */
  /* RECOMMENDATIONS                    */
  /* ---------------------------------- */

  recommendationsSection: {
    backgroundColor: '#faf8f4',
    marginTop: 8,
    paddingBottom: 18,
    paddingTop: 19,
  },

  recommendationsTitle: {
    color: '#242424',
    fontSize: 18,
    fontWeight: '800',
    paddingHorizontal: 18,
  },

  recommendationsScroll: {
    gap: 10,
    paddingHorizontal: 10,
    paddingTop: 14,
  },

  recommendationCard: {
    width: 142,
  },

  recommendationImageWrapper: {
    height: 170,
    position: 'relative',
    width: 142,
  },

  recommendationImage: {
    backgroundColor: '#f1f1f1',
    borderColor: '#e3e3e3',
    borderRadius: 14,
    borderWidth: 1,
    height: '100%',
    width: '100%',
  },

  recommendationImageFallback: {
    alignItems: 'center',
    backgroundColor: '#f3f3f3',
    borderColor: '#e3e3e3',
    borderRadius: 14,
    borderWidth: 1,
    height: '100%',
    justifyContent: 'center',
    width: '100%',
  },

  recommendationEmoji: {
    fontSize: 34,
  },

  recommendationAddButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#e5e5e5',
    borderRadius: 19,
    borderWidth: 1,
    bottom: 8,
    height: 38,
    justifyContent: 'center',
    position: 'absolute',
    right: 8,
    width: 38,

    shadowColor: '#000000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.09,
    shadowRadius: 5,

    elevation: 4,
  },

  recommendationAddButtonPressed: {
    transform: [
      {
        scale: 0.94,
      },
    ],
  },

  recommendationName: {
    color: '#252525',
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 17,
    marginTop: 8,
  },

  recommendationPrice: {
    color: '#363636',
    fontSize: 12,
    marginTop: 3,
  },


  pointsRow: {
    flexDirection: 'row-reverse', direction: 'ltr', alignItems: 'center', gap: 10,
    marginVertical: 12, padding: 14, backgroundColor: '#EFFAF3', borderRadius: 16,
  },
  /* ---------------------------------- */
  /* ORDER NOTES                        */
  /* ---------------------------------- */

  /* ---------------------------------- */
  /* REFERENCE — NOTES                  */
  /* ---------------------------------- */

  referenceNotesSection: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 24,
    paddingTop: 24,
  },

  referenceSectionTitle: {
    color: '#242424',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
    lineHeight: 28,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceNotesRow: {
    alignItems: 'flex-start',
    flexDirection: 'row-reverse',
    marginTop: 16,
    paddingVertical: 2,
  },

  referenceNotesRowPressed: {
    opacity: 0.58,
  },

  referenceNotesIcon: {
    marginLeft: 11,
    marginTop: 3,
  },

  referenceNotesCopy: {
    flex: 1,
  },

  referenceNotesLabel: {
    color: '#242424',
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 21,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceNotesPreview: {
    color: '#4A4A4A',
    fontSize: 13,
    fontWeight: '400',
    lineHeight: 19,
    marginTop: 2,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceNotesPreviewPlaceholder: {
    color: '#8A8A8A',
  },

  /* ---------------------------------- */
  /* REFERENCE — VOUCHER                */
  /* ---------------------------------- */

  referenceVoucherSection: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 24,
    paddingTop: 28,
  },

  referenceVoucherField: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#DCDCDC',
    borderRadius: 16,
    borderWidth: 1.2,
    flexDirection: 'row-reverse',
    marginTop: 14,
    minHeight: 54,
    paddingHorizontal: 15,
  },

  referenceVoucherFieldApplied: {
    borderColor: '#CBEBD8',
  },

  referenceVoucherSpinNotice: {
    alignItems: 'center',
    backgroundColor: BRAND_GREEN_SOFT,
    borderColor: '#CBEBD8',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row-reverse',
    marginTop: 14,
    minHeight: 68,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },

  referenceVoucherSpinNoticeIcon: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },

  referenceVoucherSpinNoticeCopy: {
    flex: 1,
    marginRight: 11,
  },

  referenceVoucherSpinNoticeTitle: {
    color: '#176A3A',
    fontSize: 12.5,
    fontWeight: '800',
    lineHeight: 18,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceVoucherSpinNoticeText: {
    color: '#4F765F',
    fontSize: 10.5,
    fontWeight: '500',
    lineHeight: 16,
    marginTop: 2,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceVoucherInput: {
    color: '#242424',
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    minHeight: 50,
    paddingHorizontal: 12,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceVoucherAppliedCopy: {
    flex: 1,
    marginHorizontal: 12,
  },

  referenceVoucherAppliedCode: {
    color: '#242424',
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'right',
    writingDirection: 'ltr',
  },

  referenceVoucherAppliedSaving: {
    color: BRAND_GREEN,
    fontSize: 10.5,
    fontWeight: '700',
    marginTop: 3,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceVoucherAction: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    minWidth: 48,
    paddingHorizontal: 4,
  },

  referenceVoucherActionPressed: {
    opacity: 0.55,
  },

  referenceVoucherActionText: {
    color: '#242424',
    fontSize: 12.5,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },

  referenceVoucherActionTextDisabled: {
    color: '#A0A0A0',
  },

  referenceVoucherErrorRow: {
    alignItems: 'flex-start',
    flexDirection: 'row-reverse',
    gap: 6,
    marginTop: 9,
  },

  referenceVoucherErrorText: {
    color: '#D64B4B',
    flex: 1,
    fontSize: 10.5,
    lineHeight: 16,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  /* ---------------------------------- */
  /* REFERENCE — PAYMENT SUMMARY        */
  /* ---------------------------------- */

  referencePaymentSummary: {
    backgroundColor: '#ffffff',
    paddingBottom: 24,
    paddingHorizontal: 24,
    paddingTop: 30,
  },

  referencePaymentTitle: {
    color: '#242424',
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.45,
    lineHeight: 29,
    marginBottom: 20,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceSummaryRow: {
    alignItems: 'center',
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    minHeight: 32,
  },

  referenceSummaryLabel: {
    color: '#313131',
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceSummaryLabelWithInfo: {
    alignItems: 'center',
    flexDirection: 'row-reverse',
    gap: 6,
  },

  referenceSummaryValue: {
    color: '#303030',
    fontSize: 13,
    fontWeight: '500',
    minWidth: 82,
    textAlign: 'left',
    writingDirection: 'ltr',
  },

  referenceDiscountLabel: {
    color: BRAND_GREEN,
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceDiscountValue: {
    color: BRAND_GREEN,
    fontSize: 12.5,
    fontWeight: '800',
    minWidth: 82,
    textAlign: 'left',
    writingDirection: 'ltr',
  },

  referenceTotalRow: {
    marginTop: 14,
    minHeight: 42,
  },

  referenceTotalLabel: {
    color: '#202020',
    fontSize: 16.5,
    fontWeight: '900',
    lineHeight: 23,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  referenceTotalValue: {
    color: BRAND_GREEN,
    fontSize: 18,
    fontWeight: '900',
    minWidth: 94,
    textAlign: 'left',
    writingDirection: 'ltr',
  },

  /* ---------------------------------- */
  /* BOTTOM BAR                         */
  /* ---------------------------------- */

  checkoutBarWrapper: {
    backgroundColor: '#ffffff',
    borderTopColor: '#e8e8e8',
    borderTopWidth: 1,
    bottom: 0,
    left: 0,
    paddingBottom: 14,
    paddingHorizontal: 18,
    paddingTop: 12,
    position: 'absolute',
    right: 0,

    shadowColor: '#000000',
    shadowOffset: {
      width: 0,
      height: -3,
    },
    shadowOpacity: 0.06,
    shadowRadius: 8,

    elevation: 12,
  },

  checkoutBar: {
    flexDirection: 'row-reverse',
    gap: 10,
  },

  addItemsButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#252525',
    borderRadius: 25,
    borderWidth: 1.5,
    flex: 1,
    height: 52,
    justifyContent: 'center',
  },

  addItemsButtonText: {
    color: '#242424',
    fontSize: 14.5,
    fontWeight: '800',
  },

  checkoutButton: {
    alignItems: 'center',
    backgroundColor: BRAND_GREEN,
    borderRadius: 25,
    flex: 1,
    height: 52,
    justifyContent: 'center',
  },

  checkoutButtonText: {
    color: '#ffffff',
    fontSize: 14.5,
    fontWeight: '800',
  },

  bottomButtonPressed: {
    opacity: 0.88,
    transform: [
      {
        scale: 0.98,
      },
    ],
  },

  /* ---------------------------------- */
  /* ORDER NOTE EDITOR                  */
  /* ---------------------------------- */

  noteEditorModalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },

  noteEditorBackdrop: {
    backgroundColor:
      'rgba(0, 0, 0, 0.50)',
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },

  noteEditorSheet: {
    backgroundColor: '#FFFFFF',
    paddingBottom: 16,
    paddingHorizontal: 20,
    paddingTop: 16,
  },

  noteEditorInputFrame: {
    backgroundColor: '#FFFFFF',
    borderColor: '#242424',
    borderRadius: 19,
    borderWidth: 1.5,
    minHeight: 162,
    overflow: 'hidden',
  },

  noteEditorInput: {
    color: '#242424',
    fontSize: 14.5,
    lineHeight: 22,
    minHeight: 158,
    paddingHorizontal: 16,
    paddingTop: 13,
    paddingBottom: 13,
    textAlign: 'right',
    writingDirection: 'rtl',
  },

  noteEditorCounter: {
    color: '#8A8A8A',
    fontSize: 12,
    marginTop: 8,
    paddingHorizontal: 16,
    textAlign: 'left',
    writingDirection: 'ltr',
  },

  /* ---------------------------------- */
  /* MODALS                             */
  /* ---------------------------------- */

  modalOverlay: {
    alignItems: 'center',
    backgroundColor:
      'rgba(0, 0, 0, 0.50)',
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },

  modalCard: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 20,
    maxWidth: 400,
    padding: 20,
    width: '100%',
  },

  modalDangerIcon: {
    alignItems: 'center',
    backgroundColor: '#fff1f1',
    borderRadius: 26,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },

  modalTitle: {
    color: '#242424',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 12,
  },

  modalDescription: {
    color: '#777777',
    fontSize: 11,
    lineHeight: 17,
    marginTop: 7,
    textAlign: 'center',
  },

  dangerButton: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: '#d84a4a',
    borderRadius: 13,
    marginTop: 18,
    paddingVertical: 11,
  },

  dangerButtonText: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '800',
  },

  modalCancelButton: {
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: '#f2f2f2',
    borderRadius: 13,
    marginTop: 8,
    paddingVertical: 11,
  },

  modalCancelButtonText: {
    color: '#555555',
    fontSize: 12.5,
    fontWeight: '700',
  },

  /* ---------------------------------- */
  /* EMPTY CART                         */
  /* ---------------------------------- */

  emptyScreen: {
    backgroundColor: '#FFFFFF',
    flex: 1,
  },

  emptyContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingBottom: 56,
    paddingHorizontal: 28,
  },

  emptyIllustration: {
    alignItems: 'center',
    height: 178,
    justifyContent: 'center',
    width: 188,
  },

  emptyEyebrow: {
    backgroundColor: EMPTY_CART_MINT,
    borderRadius: 999,
    color: '#07883E',
    fontSize: 12,
    fontWeight: '800',
    marginTop: 26,
    overflow: 'hidden',
    paddingHorizontal: 13,
    paddingVertical: 7,
    textAlign: 'center',
    writingDirection: 'rtl',
  },

  emptyTitle: {
    color: '#1F2421',
    fontSize: 23,
    fontWeight: '900',
    lineHeight: 32,
    marginTop: 16,
    textAlign: 'center',
    writingDirection: 'rtl',
  },

  emptyDescription: {
    color: '#7A807C',
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 22,
    marginTop: 8,
    maxWidth: 285,
    textAlign: 'center',
    writingDirection: 'rtl',
  },

  primaryButton: {
    alignItems: 'center',
    backgroundColor: BRAND_GREEN,
    borderRadius: 27,
    flexDirection: 'row-reverse',
    gap: 10,
    height: 54,
    justifyContent: 'center',
    marginTop: 30,
    minWidth: 188,
    paddingHorizontal: 22,
  },

  primaryButtonPressed: {
    opacity: 0.9,
    transform: [
      {
        scale: 0.98,
      },
    ],
  },

  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },

  primaryButtonIcon: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 16,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },

  buttonPressed: {
    opacity: 0.7,
  },
});
