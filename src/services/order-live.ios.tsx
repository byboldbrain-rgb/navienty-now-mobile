import { Text, VStack } from '@expo/ui/swift-ui';
import { createLiveActivity } from 'expo-widgets';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { getNotificationPreferences } from './notification-preferences-service';

type Props = { id: string; status: string };
const factory = createLiveActivity<Props>('NavientyOrder', (props: Props) => {
  'widget';
  return {
    banner: <VStack spacing={6}><Text>Navienty Now</Text><Text>{props.status}</Text></VStack>,
    compactLeading: <Text>🛵</Text>,
    compactTrailing: <Text>Now</Text>,
    expandedCenter: <Text>{props.status}</Text>,
    minimal: <Text>🛵</Text>,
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
  epoch++;
  listeners.forEach(s => s.remove());
  listeners.clear();
  await Promise.all(factory.getInstances().map(a => a.end('immediate')));
}

let pending = Promise.resolve();
export function track(id:string,status:string) {
  const version = epoch;
  pending = pending.catch(() => {}).then(async () => {
    const saved = await AsyncStorage.getItem(key(id));
    const current = factory.getInstances().find(a => a.getId() === saved);
    if (!labels[status]) {
      listeners.get(id)?.remove();
      listeners.delete(id);
      await current?.end('immediate');
      await AsyncStorage.removeItem(key(id));
      return;
    }
    if (!(await getNotificationPreferences()).orderUpdatesEnabled) return stopAll();
    if (version !== epoch) return;
    const props = {id,status:labels[status]};
    const stale = new Date(Date.now()+7200000);
    const activity = current ?? factory.start(props,'navientynow://order-success?id='+id,stale);
    if (current) await activity.update(props,stale);
    else await AsyncStorage.setItem(key(id),activity.getId());
    if (version !== epoch) return;
    const bind = async (token:string) => {
      if (version !== epoch) return;
      const {error} = await supabase.schema('now').rpc('bind_order_activity',{p_order:id,p_token:token});
      if (error) console.warn('Activity registration unavailable');
    };
    listeners.get(id)?.remove();
    listeners.set(id,activity.addPushTokenListener(e => { void bind(e.pushToken).catch(() => {}); }));
    const token = await activity.getPushToken();
    if (token) await bind(token);
  });
  return pending;
}
