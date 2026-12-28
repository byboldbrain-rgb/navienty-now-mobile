import { useCallback, useEffect } from 'react';
import { AppState, Platform, type GestureResponderEvent } from 'react-native';
import { useFocusEffect, usePathname } from 'expo-router';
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
type EventKind = 'menu_visit'|'menu_miss'|'closed_store'|'minimum_blocked'|'minimum_clear'|'open'|'screen'|'pulse'|'away'|'store'|'product'|'add'|'basket'|'cart'|'checkout'|'attempt'|'failure'|'sent'|'feedback'|'quote'|'lookup'|'page'|'frame'|'ready'|'slow'|'repeat_tap'|'dwell';
type Event = { id:string; sid:string; kind:EventKind; screen:string; platform:string;
  browse_area?:string; store_id:string|null; product_id:string|null; amount?:number; store_totals?:Record<string,number>; detail?:string; guest_open?:string; guest_sid?:string; startup_ms?:number };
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
  const batch = queue.slice(0,queue.slice(0,32).some(e=>e.store_totals)?8:32);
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

export function measure(kind:EventKind, store?:string, product?:string, amount?:number, detail?:string, area?:string|null) {
  if (!enabled || !visitor || !session) return;
  try {
    if (kind === 'lookup' || kind === 'menu_miss') {
      detail = detail?.trim().toLowerCase().replace(/ +/g,' ');
      if (!detail || !/^[a-zء-غف-ي ]{2,36}$/.test(detail)) return;
    } else if (kind !== 'feedback' && kind !== 'page') detail = undefined;
    const id = randomUUID();
    if (kind === 'open' && guest) guestOpen = id;
    const snapshot=kind==='basket' || kind==='checkout' || kind==='cart';
    let browse_area:string|undefined;
    if (!guest && area && uuid(area) && ['menu_visit','menu_miss','product'].includes(kind)) {
      const state=useCartStore.getState();
      if(state.hasHydrated && !Object.values(state.carts).some(c=>c.items.length)) browse_area=area;
    }
    if((kind==='menu_visit'||kind==='menu_miss') && !browse_area) return;
    queue.push({ browse_area,id, sid:session, kind, screen, platform:Platform.OS,
      store_id:uuid(store), product_id:snapshot ? cartProduct() : uuid(product), amount,
      store_totals:snapshot ? storeTotals() : undefined, detail, startup_ms:kind==="open"?startupMs:undefined });
    if (queue.length > 96) queue.shift();
    schedule(800);
  } catch { /* Metrics must never interrupt shopping. */ }
}

// Only classified page names and elapsed milliseconds leave the device.
let page: {started:number;checkpoint:number;loaded:boolean;late:boolean}|undefined;
const dataScreens = new Set(['home','restaurants','store','checkout','books','care','mart']);
let focused: {name:string;ready:boolean}|undefined;
type LocalTap = {x:number;y:number;time:number};
let touch: LocalTap|undefined;
let taps: (LocalTap & {n:number})|undefined;
let mutedUntil=0;

function resetPage() {
  page=undefined;
  touch=taps=undefined;
  mutedUntil=0;
}
function checkpoint() {
  if (!page) return;
  const time=Date.now();
  const duration=Math.min(60000,time-page.checkpoint);
  page.checkpoint=time;
  if (duration>0) measure('dwell',undefined,undefined,duration);
  if (dataScreens.has(screen) && !page.loaded && !page.late && time-page.started>=2000) {
    page.late=true;
    measure('slow');
  }
}
function finishPage(){
  checkpoint();
  resetPage();
}
function afterPaint(fn:()=>void) {
  if (typeof requestAnimationFrame==='function')
    requestAnimationFrame(()=>requestAnimationFrame(fn));
}
function markReady(){
  const current=page;
  if (!current || current.loaded || !focused?.ready || focused.name!==screen) return;
  afterPaint(()=>{
    if (page!==current || current.loaded || !focused?.ready || focused.name!==screen) return;
    const elapsed=Math.max(0,Date.now()-current.started);
    if (elapsed>=2000 && !current.late) { current.late=true; measure('slow'); }
    current.loaded=true;
    measure('ready',undefined,undefined,Math.min(elapsed,120000));
  });
}
export function usePageReady(name:string, ready:boolean) {
  useFocusEffect(useCallback(()=>{
    const marker={name,ready};
    focused=marker;
    markReady();
    return ()=>{ if (focused===marker) focused=undefined; };
  },[name,ready]));
}
function beginPage(previous?:string){
  if (!enabled || !visitor || !session || paused) return;
  const current={started:Date.now(),checkpoint:Date.now(),loaded:false,late:false};
  page=current;
  measure('page',undefined,undefined,undefined,previous);
  afterPaint(()=>{
    if (page===current) measure('frame',undefined,undefined,Math.min(120000,Math.max(0,Date.now()-current.started)));
  });
  markReady();
}
// Observe taps during capture. Coordinates stay local and expire with the gesture.
const tapWindowMs=1800;
export function cancelTouch(){touch=taps=undefined;}
function point(e:GestureResponderEvent['nativeEvent']) {
  const p=e.changedTouches?.[0] ?? e;
  return {x:p.pageX,y:p.pageY};
}
function moved(start:LocalTap,p:{x:number;y:number},max:number) {
  return !(Math.hypot(start.x-p.x,start.y-p.y)<=max);
}
export function touchStart({nativeEvent:e}:GestureResponderEvent) {
  if (!page || paused || !enabled || ['login','signup','account','journey-dashboard'].includes(screen)
      || (e.touches?.length??1)>1 || Date.now()<mutedUntil) return cancelTouch();
  const p=point(e);
  if (!Number.isFinite(p.x)||!Number.isFinite(p.y)) return cancelTouch();
  touch={...p,time:Date.now()};
}
export function touchMove({nativeEvent:e}:GestureResponderEvent) {
  if (touch && (moved(touch,point(e),12) || (e.touches?.length??1)>1)) cancelTouch();
}
export function touchEnd({nativeEvent:e}:GestureResponderEvent) {
  const start=touch;
  touch=undefined;
  const time=Date.now();
  if (!page || !enabled || paused || time<mutedUntil || !start ||
      time-start.time>400 || moved(start,point(e),12)) return cancelTouch();
  if (!taps || moved(taps,start,32) || time-taps.time>tapWindowMs) taps={...start,n:0};
  if (++taps.n===3) {
    measure('repeat_tap');
    mutedUntil=time+2500;
    taps=undefined;
    clearTimeout(timer);
    timer=undefined;
    schedule(100);
  }
}

// React Native supports capture on iOS and Android even where legacy View typings omit it.
export const tapCaptureProps={
  collapsable:false,
  onTouchStartCapture:touchStart,
  onTouchMoveCapture:touchMove,
  onTouchEndCapture:touchEnd,
  onTouchCancelCapture:cancelTouch,
};

// Use a current item, never an earlier add that may have been removed.
function cartProduct() {
  for(const group of Object.values(useCartStore.getState().carts)){
    const item=group.items.find(i=>i.quantity>0 && uuid(i.id));
    if(item) return uuid(item.id);
  }
  return null;
}
function storeTotals() {
  const totals:Record<string,number>={};
  for(const cart of Object.values(useCartStore.getState().carts)) {
    if(!cart.items.length) continue;
    const id=uuid(cart.storeId)?.toLowerCase();
    if(!id) return;
    totals[id]=(totals[id]??0)+cart.items.reduce((sum,item)=>sum+item.price*item.quantity,0);
  }
  const ids=Object.keys(totals);
  if(!ids.length || ids.length>12) return;
  for(const id of ids) totals[id]=Number(totals[id].toFixed(2));
  return totals;
}
function basketValue() {
  return Object.values(useCartStore.getState().carts).reduce((sum,c) =>
    sum + c.items.reduce((n,i) => n + i.price*i.quantity,0),0);
}
function enter(path:string) {
  const previous=page ? screen : undefined;
  finishPage();
  const [section,id] = path.split('/').filter(Boolean);
  const category = ({restaurants:'restaurants',supermarket:'mart',bookstore:'books',
    'personal-care':'care','request-anything':'request'} as Record<string,string>)[id];
  screen = !section ? 'home' : section==='category' ? category || 'other'
    : section==='store' ? 'store' : section.endsWith('-product') ? 'product'
    : ['account','login','signup','notification-settings','journey-dashboard','location-picker','orders','promo'].includes(section) ? section
    : ['cart-details','cart-details-screen','cart-picker'].includes(section) ? 'cart'
    : section==='checkout' ? 'checkout' : section==='order-success' ? 'tracking'
    : section.includes('search') ? 'search' : 'other';
  beginPage(previous);
  if (screen==='cart' || screen==='checkout') measure(screen,undefined,undefined,basketValue());
  else if (screen==='store') measure('store',id);
  else if (screen==='product') measure('product',undefined,id);
  else measure('screen');
}

let path = '/';
function changeVisitor(next:string, anonymous:boolean) {
  if (visitor === next && guest === anonymous) return;
  resetPage();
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
  resetPage();
  enabled = on;
  queue = [];
  session = '';
  if (on) start();
  else if(visitor && !guest){
    // Invalidate pending snapshots without opting a disabled customer back in.
    try { await supabase.rpc('invalidate_my_cart_snapshot'); } catch { /* local opt-out still applies offline */ }
  }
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
    paused = AppState.currentState && AppState.currentState!=='active' ? Date.now() : 0;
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
        if (!paused && page) return;
        const fresh = !session || (paused && Date.now()-paused >= 1800000);
        paused = 0;
        if (fresh) start(); else enter(path);
      } else if (!paused) {
        finishPage();
        paused = Date.now();
        measure('away');
        void flush();
      }
    });
    const heartbeat = setInterval(() => {
      if (!paused && AppState.currentState==='active') { checkpoint(); measure('pulse'); }
    }, 30000);
    const unsubscribe = useCartStore.subscribe((state,prev) => {
      if (!enabled || !state.hasHydrated || !prev.hasHydrated || state.carts===prev.carts) return;
      cancelTouch();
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
      resetPage();
      enabled = false;
      visitor = session = guestOpen = '';
      guest = false;
      queue = [];
    };
  },[startedAt]);
  return null;
}
