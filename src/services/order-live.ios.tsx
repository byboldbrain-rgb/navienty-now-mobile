import { Text, VStack } from '@expo/ui/swift-ui';
import { Asset } from 'expo-asset';
import { getCachedAppArtworkResolution } from './app-artwork-service';
import { File, Directory } from 'expo-file-system';
import { Image as ExpoImage } from 'expo-image';
import { requireOptionalNativeModule } from 'expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { getNotificationPreferences } from './notification-preferences-service';

// expo-widgets requires its native module as soon as it is imported.
const widgets: typeof import('expo-widgets') | null =
  requireOptionalNativeModule('ExpoWidgets') ? require('expo-widgets') : null;
const widgetsDirectory = widgets?.widgetsDirectory;

type Props = { store: string; departure: number | null; sample: number; phase: string; logoReady: boolean; id: string; status: string };
const factory = widgets?.createLiveActivity<Props>('NavientyOrder', (props: Props) => {
  'widget';
  const symbol = props.phase === 'waiting_confirmation' ? '🕒' :
    props.phase === 'confirmed' || props.phase === 'delivered' ? '✅' :
    props.phase === 'cancelled' ? '❌' : props.phase === 'preparing' ? '🛍️' : '🛵';
  return {
    banner: <VStack spacing={6}><Text>Navienty Now</Text><Text>{props.status}</Text></VStack>,
    compactLeading: <Text>{symbol}</Text>,
    compactTrailing: <Text>Now</Text>,
    expandedCenter: <Text>{props.status}</Text>,
    minimal: <Text>{symbol}</Text>,
  };
});

const labels: Record<string,string> = {
  'waiting-confirmation':'استلمنا طلبك',
  confirmed:'طلبك اتأكد',
  preparing:'بنجهّز طلبك',
  'out-for-delivery':'طلبك في الطريق',
};
const listeners = new Map<string,{remove():void}>();
const key = (id:string) => 'now.activity.' + id;
let epoch = 0;

export async function stopAll() {
  if (!factory) return;
  epoch++;
  listeners.forEach(s => s.remove());
  listeners.clear();
  await Promise.all(factory.getInstances().map(a => a.end('immediate')));
}

// Share the disk-cached artwork with the extension, scoped to one order.
async function prepareLogo(id: string, url: string) {
  if (!widgetsDirectory || !/^[0-9a-f-]{36}$/i.test(id)) return false;
  const target = new File(widgetsDirectory, 'order-' + id + '.img');
  if (target.exists) return true;
  if (!url.startsWith('https://')) return false;
  const dir = new Directory(widgetsDirectory);
  for (const item of dir.list()) {
    if (item instanceof File && /^order-[a-f0-9-]{36}\.(img|kind)$/i.test(item.name) &&
        item.modificationTime && item.modificationTime < Date.now() - 86400000) item.delete();
  }
  if (!(await ExpoImage.prefetch(url, 'disk'))) return false;
  const path = await ExpoImage.getCachePathAsync(url);
  if (!path) return false;
  const source = new File(path.startsWith('/') ? 'file://' + path : path);
  if (!source.exists || source.size > 5000000) return false;
  await source.copy(target);
  return true;
}

const homeBike = require('../assets/images/navienty-now-delivery-bike-transparent.png');
async function shareBike() {
  if (!widgetsDirectory) return;
  const target = new File(widgetsDirectory, 'home-bike.img');
  const url = getCachedAppArtworkResolution('src/assets/images/navienty-now-delivery-bike-transparent.png').remoteUrl;
  if (!target.exists) {
    const asset = await Asset.fromModule(homeBike).downloadAsync();
    if (asset.localUri) await new File(asset.localUri).copy(target);
  }
  if (url?.startsWith('https://') && await ExpoImage.prefetch(url, 'disk')) {
    const path = await ExpoImage.getCachePathAsync(url);
    if (path) {
      const file = new File(path.startsWith('/') ? 'file://' + path : path);
      if (file.exists && file.size > 0 && file.size < 5000000) await file.copy(target,{overwrite:true});
    }
  }
}

// APNs replaces props on each update. Keep the category with the order artwork.
const illustrations = require('../assets/images/order-scenes-v1.png');
async function shareScenes(id: string, category?: string | null) {
  if (!widgetsDirectory || !/^[0-9a-f-]{36}$/i.test(id)) return;
  if (category) new File(widgetsDirectory, 'order-' + id + '.kind').write(category);
  const target = new File(widgetsDirectory, 'order-scenes-v1.png');
  if (!target.exists) {
    const asset = await Asset.fromModule(illustrations).downloadAsync();
    if (asset.localUri) await new File(asset.localUri).copy(target);
  }
}

let pending = Promise.resolve();
export function track(id:string,status:string,logo = '',store = '',departedAt?: string | null, category?: string | null) {
  if (!factory) return Promise.resolve();
  const version = epoch;
  const scenes = labels[status] ? shareScenes(id, category).catch(() => {}) : Promise.resolve();
  const bike = labels[status] ? shareBike().catch(() => {}) : Promise.resolve();
  const artwork = labels[status] && logo ? prepareLogo(id,logo).catch(() => false) : Promise.resolve(false);
  pending = pending.catch(() => {}).then(async () => {
    const saved = await AsyncStorage.getItem(key(id));
    const current = factory.getInstances().find(a => a.getId() === saved);
    if (!labels[status]) {
      listeners.get(id)?.remove();
      listeners.delete(id);
      if (current && (status === 'delivered' || status === 'cancelled')) {
        await current.end({after:new Date(Date.now()+120000)}, {
          id, store, phase:status, sample:Date.now()/1000, departure:null, logoReady:true,
          status:status === 'delivered' ? 'طلبك وصل بالسلامة' : 'طلبك اتلغى',
        });
      } else await current?.end('immediate');
      await AsyncStorage.removeItem(key(id));
      return;
    }
    if (!(await getNotificationPreferences()).orderUpdatesEnabled) return stopAll();
    if (version !== epoch) return;
    const logoReady = await Promise.race([Promise.all([artwork,bike,scenes]).then(([ready]) => ready), new Promise<boolean>(resolve => setTimeout(() => resolve(false), 1500))]);
    if (version !== epoch) return;
    const start = Date.parse(departedAt ?? '');
    const props = {id,store,departure:Number.isFinite(start) ? start / 1000 : null,sample:Date.now()/1000,status:labels[status],phase:status.replace(/-/g,'_'),logoReady};
    const stale = new Date(Date.now()+7200000);
    const activity = current ?? factory.start(props,'navientynow://order-success?id='+id,stale);
    if (current) await activity.update(props,stale);
    else await AsyncStorage.setItem(key(id),activity.getId());
    if (version !== epoch) return;
    const bind = async (token:string) => {
      if (version !== epoch) return;
      const {error} = await supabase.schema('now').rpc('bind_order_rider',{p_order:id,p_token:token});
      if (error) console.warn('Activity registration unavailable');
    };
    listeners.get(id)?.remove();
    listeners.set(id,activity.addPushTokenListener(e => { void bind(e.pushToken).catch(() => {}); }));
    const token = await activity.getPushToken();
    if (token) await bind(token);
  });
  return pending;
}
