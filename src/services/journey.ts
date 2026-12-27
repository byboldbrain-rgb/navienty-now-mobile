import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { usePathname } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { useCartStore } from '../store/global-cart-store';

const pref = 'now.measurement.disabled';
let startupMs: number | undefined;
let enabled = false;
let visitor = '';
let session = '';
let guest = false;
let guestOpen = '';
let screen = 'other';
let paused = 0;
let sending = false;
let timer: ReturnType<typeof setTimeout> | undefined;
type EventKind = 'open'|'screen'|'pulse'|'away'|'store'|'product'|'add'|'basket'|'cart'|'checkout'|'attempt'|'failure'|'sent'|'feedback'|'quote'|'lookup';
type Event = { id:string; sid:string; kind:EventKind; screen:string; platform:string;
  store_id:string|null; product_id:string|null; amount?:number; detail?:string; guest_open?:string; guest_sid?:string; startup_ms?:number };
let queue: Event[] = [];
const uuid = (v?:string) => v && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v) ? v : null;

function schedule(delay:number) {
  if (!timer && !sending && queue.length) timer = setTimeout(() => { void flush(); }, delay);
}
async function flush() {
  clearTimeout(timer);
  timer = undefined;
  if (!enabled || !visitor || sending || !queue.length) return;
  sending = true;
  const owner = visitor;
  const batch = queue.slice(0,32);
  let retry = false;
  try {
    const {data} = await supabase.auth.getSession();
    if (!enabled || data.session?.user.id !== owner || owner !== visitor) { retry = true; return; }
    const {error} = await supabase.rpc('record_journey_v1',{p_events:batch});
    if (error) retry = true;
    else queue = queue.filter(item => !batch.includes(item));
  } catch { retry = true; }
  finally { sending = false; schedule(retry ? 15000 : 800); }
}

export function measure(kind:EventKind, store?:string, product?:string, amount?:number, detail?:string) {
  if (!enabled || !visitor || !session) return;
  try {
    if (kind === 'lookup') {
      detail = detail?.trim().toLowerCase().replace(/ +/g,' ');
      if (!detail || !/^[a-zء-غف-ي ]{2,36}$/.test(detail)) return;
    } else if (kind !== 'feedback') detail = undefined;
    const id = randomUUID();
    if (kind === 'open' && guest) guestOpen = id;
    queue.push({ id, sid:session, kind, screen, platform:Platform.OS,
      store_id:uuid(store), product_id:uuid(product), amount, detail, startup_ms:kind==="open"?startupMs:undefined });
    if (queue.length > 96) queue.shift();
    schedule(800);
  } catch { /* Metrics must never interrupt shopping. */ }
}

function basketValue() {
  return Object.values(useCartStore.getState().carts).reduce((sum,c) =>
    sum + c.items.reduce((n,i) => n + i.price*i.quantity,0),0);
}
function enter(path:string) {
  const [section,id] = path.split('/').filter(Boolean);
  const category = ({restaurants:'restaurants',supermarket:'mart',bookstore:'books',
    'personal-care':'care','request-anything':'request'} as Record<string,string>)[id];
  screen = !section ? 'home' : section==='category' ? category || 'other'
    : section==='store' ? 'store' : section.endsWith('-product') ? 'product'
    : ['cart-details','cart-details-screen','cart-picker'].includes(section) ? 'cart'
    : section==='checkout' ? 'checkout' : section==='order-success' ? 'tracking'
    : section.includes('search') ? 'search' : 'other';
  if (screen==='cart' || screen==='checkout') measure(screen,undefined,undefined,basketValue());
  else if (screen==='store') measure('store',id);
  else if (screen==='product') measure('product',undefined,id);
  else measure('screen');
}

let path = '/';
function changeVisitor(next:string, anonymous:boolean) {
  if (visitor === next && guest === anonymous) return;
  const link = enabled && guest && visitor && session && guestOpen && next && !anonymous
    && (!paused || Date.now()-paused < 1800000);
  const previous = session;
  const proof = guestOpen;
  const pending = link ? queue.filter(e => e.sid === previous && e.kind !== 'open') : [];
  visitor = next;
  guest = anonymous;
  guestOpen = session = '';
  queue = [];
  if (!paused || link) start();
  const opening = queue[0];
  if (link && opening?.kind === 'open') {
    opening.guest_open = proof;
    opening.guest_sid = previous;
    // Keep unsent actions. Stable event IDs deduplicate any in-flight guest batch.
    queue.unshift(...pending.map(event => ({...event,sid:opening.sid})));
  }
}

function start() {
  if (!visitor || !enabled) return;
  try { session = randomUUID(); } catch { return; }
  measure('open');
  startupMs = undefined;
  enter(path);
}
export async function measurementEnabled() {
  return (await AsyncStorage.getItem(pref)) !== '1';
}
export async function setMeasurement(on:boolean) {
  await AsyncStorage.setItem(pref,on?'0':'1');
  enabled = on;
  queue = [];
  session = '';
  if (on) start();
}

export default function JourneyBridge({startedAt}:{startedAt:number}) {
  const pathname = usePathname();
  useEffect(() => {
    path = pathname;
    if (!paused) enter(pathname);
  },[pathname]);
  useEffect(() => {
    let alive = true;
    startupMs = Math.max(0, Date.now()-startedAt);
    paused = 0;
    const {data} = supabase.auth.onAuthStateChange((_event,current) => {
      changeVisitor(current?.user.id ?? '', current?.user.is_anonymous === true);
    });
    void measurementEnabled().then(on => {
      if (!alive) return;
      enabled = on;
      if (!paused && !session) start();
    }).catch(()=>{});
    const lifecycle = AppState.addEventListener('change',state => {
      if (state === 'active') {
        const fresh = !session || (paused && Date.now()-paused >= 1800000);
        paused = 0;
        if (fresh) start(); else enter(path);
      } else if (!paused) {
        paused = Date.now();
        measure('away');
        void flush();
      }
    });
    const heartbeat = setInterval(() => {
      if (!paused && AppState.currentState==='active') measure('pulse');
    }, 30000);
    const unsubscribe = useCartStore.subscribe((state,prev) => {
      if (!enabled || !state.hasHydrated || !prev.hasHydrated || state.carts===prev.carts) return;
      const amount = basketValue();
      for (const group of Object.values(state.carts)) {
        const before = prev.carts[group.storeId]?.items ?? [];
        for (const item of group.items) {
          if (item.quantity > (before.find(p => p.lineId===item.lineId)?.quantity ?? 0))
            measure('add',group.storeId,item.id,amount);
        }
      }
      measure('basket',undefined,undefined,amount);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
      unsubscribe();
      lifecycle.remove();
      clearInterval(heartbeat);
      clearTimeout(timer);
      timer = undefined;
      enabled = false;
      visitor = session = guestOpen = '';
      guest = false;
      queue = [];
    };
  },[startedAt]);
  return null;
}
