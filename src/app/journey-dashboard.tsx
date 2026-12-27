import { useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

type Ranking = {name:string; views:number; adds:number};
type Report = Record<'visitors'|'live'|'sessions'|'returning'|'guests'|'cart'|'added'|'checkout'|'buyers'|'cartBuyers'|'abandoned'|'lost'|'orders'|'delivered'|'revenue'|'failures'|'searches'|'emptySearches'|'errors'|'avgSeconds',number> & {
  startup:number|null; retention:Record<string,number>|null;
  stores:Ranking[]|null; products:Ranking[]|null;
  screens:Record<string,number>|null; notifications:Record<string,number>|null;
};
const labels:Record<string,string> = {
  home:'الرئيسية',cart:'السلة',checkout:'إتمام الطلب',tracking:'تتبّع الطلب',store:'المتاجر',
  product:'المنتجات',restaurants:'المطاعم',mart:'مارت',books:'المكتبة',care:'العناية',
  request:'اطلب أي حاجة',search:'البحث',other:'شاشات أخرى',
};
const pct = (n:number,d:number) => d ? (100*n/d).toFixed(1)+'%' : '—';
const money = (n:number) => n.toFixed(2)+' ج';
function Metric({label,value}:{label:string;value:number|string}) {
  return <View style={s.row}><Text style={s.label}>{label}</Text><Text style={s.value}>{value}</Text></View>;
}
function RankingList({title,rows}:{title:string;rows:Ranking[]|null}) {
  return <View style={s.panel}><Text style={s.title}>{title}</Text>
    <Text style={s.hint}>زوار فريدون · أضافوا للسلة</Text>
    {rows?.map((r,i)=><Metric key={i} label={r.name} value={r.views+'  /  '+r.adds}/>) ??
      <Text style={s.hint}>لا توجد مشاهدات مسجّلة</Text>}
  </View>;
}

export default function JourneyDashboard() {
  const router=useRouter();
  const inset=useSafeAreaInsets();
  const [days,setDays]=useState(1);
  const [report,set]=useState<Report|null>(null);
  const [error,fail]=useState(false);
  const [time,stamp]=useState('');
  useEffect(()=>{
    let alive=true, busy=false;
    const update=async()=>{
      if(busy || AppState.currentState!=='active') return;
      busy=true;
      try {
        const r=await supabase.rpc('journey_dashboard_v1',{p_days:days});
        if(r.error || !r.data) throw Error();
        if(alive){set(r.data as Report);stamp(new Date().toLocaleTimeString('ar-EG'));fail(false);}
      } catch {if(alive){fail(true);set(null);}}
      finally {busy=false;}
    };
    void update();
    const sub=AppState.addEventListener('change',v=>{if(v==='active') void update();});
    const interval=setInterval(()=>void update(),30000);
    return ()=>{alive=false;clearInterval(interval);sub.remove();};
  },[days]);
  const d=report;
  const stages:[string,number][] = d ? [['زاروا التطبيق',d.visitors],['أضافوا منتج',d.added],['فتحوا السلة',d.cart],['بدأوا إتمام الطلب',d.checkout],['طلبوا',d.buyers]] : [];
  return <ScrollView style={{backgroundColor:'#F3F6F5'}} contentContainerStyle={{padding:16,paddingTop:inset.top+12,paddingBottom:inset.bottom+32,gap:14}}>
    <Pressable onPress={()=>router.canGoBack()?router.back():router.replace('/')}><Text style={s.value}>رجوع</Text></Pressable>
    <Text style={{...s.title,fontSize:26}}>رحلة العميل</Text>
    <View style={{flexDirection:'row-reverse',gap:8}}>
      {[1,7,30].map(n=><Pressable key={n} style={{flex:1,padding:12,borderRadius:18,backgroundColor:n===days?'#006C45':'white'}}
        onPress={()=>{if(n!==days){set(null);fail(false);setDays(n);}}}>
        <Text style={{color:n===days?'white':'#173529',textAlign:'center'}}>{n===1?'اليوم':n===7?'٧ أيام':'٣٠ يوم'}</Text>
      </Pressable>)}
    </View>
    {!d?<Text style={s.label}>{error?'تعذّر عرض البيانات. راجع صلاحيات الإدارة والاتصال':'جاري تحديث الأرقام…'}</Text>:<>
      <View style={{...s.panel,backgroundColor:'#063C30'}}>
        <Text style={{...s.label,color:'#B6ECCC'}}>نشطون الآن · آخر ٧٥ ثانية</Text>
        <Text style={{...s.title,fontSize:40,color:'white'}}>{d.live}</Text>
        {Object.entries(d.screens??{}).map(([k,v])=><Text key={k} style={{...s.label,color:'white'}}>{labels[k]??k} · {v}</Text>)}
        <Text style={{...s.hint,color:'#BBDFD0'}}>آخر تحديث {time}</Text>
      </View>
      {(d.failures>0 || (d.visitors>=100 && !d.buyers)) && <Text style={{...s.panel,color:'#973B13'}}>
        {d.failures>0?'راجع محاولات الطلب المتعثرة · '+d.failures:'١٠٠ زائر أو أكتر بدون طلب مرتبط بالزيارات'}</Text>}
      <View style={s.panel}><Text style={s.title}>من الزيارة للطلب</Text>
        <Text style={s.hint}>كل حساب أو ضيف مرة في كل مرحلة، حتى لو تخطّى مرحلة</Text>
        {stages.map(([label,n])=><View key={label}>
          <Metric label={label} value={n+' · '+pct(n,d.visitors)}/>
          <View style={{height:7,backgroundColor:'#E4EFEB',borderRadius:6,alignItems:'flex-end'}}>
            <View style={{width:`${100*n/Math.max(1,d.visitors)}%`,height:7,borderRadius:6,backgroundColor:'#00AA64'}}/>
          </View>
        </View>)}
        <Metric label="من زوار السلة اللي طلبوا" value={pct(d.cartBuyers,d.cart)}/>
        <Metric label="الجلسات" value={d.sessions}/>
        <Metric label="متوسط النشاط بالثواني" value={d.avgSeconds}/>
        <Metric label="وسيط تحميل الواجهة" value={d.startup==null?'—':d.startup+' مللي ثانية'}/>
        <Metric label="ضيوف" value={d.guests}/>
        <Metric label="زارونا قبل الفترة خلال آخر ٩٠ يوم" value={d.returning}/>
        <Metric label="سلات متروكة تقديريًا بعد ٣٠ دقيقة" value={d.abandoned}/>
        <Metric label="قيمة المنتجات المتروكة" value={money(d.lost)}/>
      </View>
      <View style={s.panel}><Text style={s.title}>العودة بعد أول زيارة مرصودة</Text>
        <Text style={s.hint}>أيام القياس المكتملة حتى أمس · — تعني إن البيانات لسه مش كفاية</Text>
        {[1,7,30].map(n=><Metric key={n} label={'اليوم '+n} value={d.retention?.[n]==null?'—':d.retention[n]+'%'}/>)}
      </View>
      <View style={s.panel}><Text style={s.title}>كل نسخ التطبيق</Text>
        <Metric label="طلبات غير ملغاة" value={d.orders}/>
        <Metric label="طلبات اتسلّمت بالكامل" value={d.delivered}/>
        <Metric label="قيمة الطلبات المسلّمة" value={money(d.revenue)}/>
        <Metric label="بحث بدون نتائج / كل عمليات البحث" value={d.emptySearches+' / '+d.searches}/>
        <Metric label="أخطاء التطبيق المسجّلة" value={d.errors}/>
        <Metric label="إخفاقات إرسال الطلب المسجّلة" value={d.failures}/>
        <Metric label="إشعارات حملات قبلها المزوّد" value={d.notifications?.provider_accepted??0}/>
        <Metric label="فتح إشعارات الحملات" value={d.notifications?.opened??0}/>
        <Metric label="تحويلات الحملات المسجّلة" value={d.notifications?.conversion??0}/>
      </View>
      <RankingList title="أعلى المتاجر" rows={d.stores}/>
      <RankingList title="أعلى المنتجات" rows={d.products}/>
      <Text style={s.hint}>الفترات بتوقيت القاهرة. قياس الزيارات من النسخ المحدّثة المشاركة فقط. الجلسة بتنتهي بعد ٣٠ دقيقة في الخلفية.</Text>
    </>}
  </ScrollView>;
}
const s=StyleSheet.create({
  panel:{backgroundColor:'#FFF',padding:18,borderRadius:22,gap:10},
  title:{fontSize:19,fontWeight:'800',color:'#15382A',textAlign:'right'},
  row:{flexDirection:'row-reverse',justifyContent:'space-between',gap:8,alignItems:'center',paddingVertical:4},
  label:{fontSize:14,color:'#26463C',textAlign:'right',flexShrink:1},
  value:{fontSize:16,fontWeight:'700',color:'#007148',textAlign:'right'},
  hint:{fontSize:12,lineHeight:19,color:'#576C63',textAlign:'right'},
});
