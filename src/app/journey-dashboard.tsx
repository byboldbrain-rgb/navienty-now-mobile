import { useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

type Ranking = {name:string; views:number; adds:number};
type Report = Record<'visitors'|'live'|'sessions'|'returning'|'guests'|'cart'|'added'|'checkout'|'buyers'|'cartBuyers'|'abandoned'|'lost'|'orders'|'delivered'|'revenue'|'failures'|'searches'|'emptySearches'|'errors'|'avgSeconds',number> & {
  pageStats?:{screen:string;views:number;visitors:number;exits:number;seconds:number|null;frame_ms:number|null;ready_ms:number|null;samples:number;slow:number;bursts:number;affected:number}[]|null;
  paths?:{origin:string;destination:string;transitions:number;visitors:number}[]|null;
  segments?:Segments;
  lossInsights?:{
    groups:{code:string;visitors:number;carts:number;amount:number;reported:boolean}[]|null;
    browse:{code:string;visitors:number}[]|null;
    failedVisitors:number;failedPayments:number;
  };
  reasons:{code:string;n:number}[]|null;
  basketBands:(CartBand & {band:number})[]|null;
  fees:(CartBand & {band:string;delivery_reason:number})[]|null;
  spending:{segment:string;customers:number;orders:number;per_customer:number;per_order:number}[]|null;
  priceChanges:number;
  comparisons:{id:number;name:string;changed_at:string;days:number;old_price:number;new_price:number;before_qty:number;after_qty:number;before_sales:number;after_sales:number}[]|null;
  browseRecovery?:{stage:string;sent:number;opened:number;orders:number;revenue:number}[]|null;
  cartRecovery?:{stage:string;sent:number;opened:number;orders:number;revenue:number}[]|null;
  campaigns:{name:string;opened:number;orders:number;revenue:number}[]|null;
  gaps:{name:string;price:number|null;views:number;buyers:number}[]|null;
  keywords:{word:string;n:number;misses:number}[]|null;
  startup:number|null; retention:Record<string,number>|null;
  stores:Ranking[]|null; products:Ranking[]|null;
  screens:Record<string,number>|null; notifications:Record<string,number>|null;
};
const reasons:Record<string,string> = {
  price:'سعر المنتج عالي',minimum:'الحد الأدنى عالي',closed:'المطعم مقفول',missing:'ملقتش اللي بدوّر عليه',
  blocked:'الحد الأدنى لسه مش مكتمل',fee_seen:'اتحسبت رسوم توصيل',closed_tap:'ضغط على مطعم مقفول',
  empty_lookup:'بحث من غير نتائج',product_exit:'شاف منتج من غير إضافة',
  delivery:'التوصيل غالي',total:'الإجمالي عالي',time:'وقت التوصيل',payment:'طريقة الدفع',
  later:'هطلب بعدين',other:'سبب تاني',failed:'مؤشر · تعثّر إرسال الطلب',checkout:'مؤشر · وصل للدفع',unknown:'بدون إجابة أو مؤشر',
};
const bands:Record<string,string> = {free:'مجاني',low:'حتى ٢٥ ج',medium:'أكتر من ٢٥ حتى ٥٠ ج',high:'أكتر من ٥٠ ج'};
const labels:Record<string,string> = {
  account:'حسابي',login:'تسجيل الدخول',signup:'إنشاء حساب',orders:'طلباتي',promo:'عرض',
  'notification-settings':'إعدادات الإشعارات','location-picker':'تحديد الموقع','journey-dashboard':'لوحة التحليلات',
  home:'الرئيسية',cart:'السلة',checkout:'إتمام الطلب',tracking:'تتبّع الطلب',store:'المتاجر',
  product:'المنتجات',restaurants:'المطاعم',mart:'مارت',books:'المكتبة',care:'العناية',
  request:'اطلب أي حاجة',search:'البحث',other:'شاشات أخرى',
};
const pct = (n:number,d:number) => d ? (100*n/d).toFixed(1)+'%' : '—';
const money = (n:number) => n.toFixed(2)+' ج';
function Metric({label,value}:{label:string;value:number|string}) {
  return <View style={s.row}><Text style={s.label}>{label}</Text><Text style={s.value}>{value}</Text></View>;
}
function ExitInsights({d}:{d:Report}){
  const data=d.lossInsights;
  if(!data) return null;
  const groups=data.groups??[];
  return <View style={s.panel}>
    <Text style={s.title}>فين الطلب وقف؟</Text>
    <View style={{backgroundColor:'#E9F8F1',padding:14,borderRadius:16}}>
      <Metric label={'سلات متروكة · '+d.abandoned} value={money(d.lost)}/>
      <Text style={s.hint}>قيمة المنتجات بعد ٣٠ دقيقة من غير نشاط، مش مبيعات مضمونة</Text>
    </View>
    {[true,false].map(reported=>{
      const rows=groups.filter(g=>g.reported===reported && g.code!=='unknown');
      return <View key={String(reported)} style={{gap:6}}>
        <Text style={s.value}>{reported?'أسباب قالها العملاء':'مؤشرات من غير إجابة'}</Text>
        <Text style={s.hint}>{reported?'آخر إجابة اختيارية لكل سلة':'بنحسب مؤشر واحد لكل سلة بالأولوية لفشل الإرسال، ثم الحد الأدنى، ثم الوصول للدفع، ثم حساب التوصيل. المؤشر مش دليل على السبب.'}</Text>
        {rows.length===0&&<Text style={s.hint}>{reported?'مفيش إجابات في الفترة دي':'مفيش مؤشرات كفاية'}</Text>}
        {rows.map(g=><View key={g.code} style={{paddingVertical:6,borderBottomWidth:1,borderColor:'#EEF2F0'}}>
          <Metric label={reasons[g.code]??g.code} value={money(g.amount)}/>
          <Text style={s.hint}>{g.visitors} زائر · {g.carts} سلة</Text>
          <View style={{height:4,borderRadius:3,backgroundColor:'#EDF1EF',alignItems:'flex-end'}}>
            <View style={{height:4,borderRadius:3,backgroundColor:reported?'#008653':'#BD7417',width:`${100*g.amount/Math.max(d.lost,g.amount,0.01)}%`}}/>
          </View>
        </View>)}
      </View>;
    })}
    {groups.filter(g=>g.code==='unknown').map(g=><View key={g.code}>
      <Metric label="السبب غير معروف" value={money(g.amount)}/>
      <Text style={s.hint}>{g.visitors} زائر · {g.carts} سلة</Text>
    </View>)}
    <Text style={s.value}>قبل السلة</Text>
    <Text style={s.hint}>آخر مؤشر تصفّح لزوار من غير سلة في الفترة بعد ٣٠ دقيقة خمول. المشاهدة لوحدها ما تثبتش إن السعر هو السبب.</Text>
    {data.browse?.map(b=><Metric key={b.code} label={reasons[b.code]} value={b.visitors+' زائر'}/>)??<Text style={s.hint}>مفيش مؤشرات مسجّلة</Text>}
    <Text style={s.value}>مشاكل الإرسال والدفع</Text>
    <Metric label="زوار واجهوا فشل إرسال" value={data.failedVisitors}/>
    <Metric label="طلبات دفع فاشلة حسب آخر تحديث" value={data.failedPayments}/>
    <Text style={s.hint}>الأرقام دي مستقلة عن السلات المتروكة وممكن تتداخل معاها. رصد الحد الأدنى والمطعم المقفول متاح من النسخة المحدّثة.</Text>
  </View>;
}
function RankingList({title,rows}:{title:string;rows:Ranking[]|null}) {
  return <View style={s.panel}><Text style={s.title}>{title}</Text>
    <Text style={s.hint}>زوار فريدون · أضافوا للسلة</Text>
    {rows?.map((r,i)=><Metric key={i} label={r.name} value={r.views+'  /  '+r.adds}/>) ??
      <Text style={s.hint}>لا توجد مشاهدات مسجّلة</Text>}
  </View>;
}

type Tier = 'first'|'repeat'|'vip';
type Recency = 'active'|'risk'|'inactive'|'lost';
type Segments = {
  groups:{tier:Tier;recency:Recency;n:number}[];
  noOrders:number;
  hesitant:number;
};
const tiers = [
  ['all','الكل'],['first','جديد · طلب واحد'],['repeat','متكرر · ٢–٤ طلبات'],['vip','VIP · ٥ طلبات أو أكتر'],
] as const;
const recencies = [
  ['active','نشط · أقل من ٧ أيام','#008553'],
  ['risk','معرّض للفقد · ٧–١٣ يوم','#B8790C'],
  ['inactive','خامل · ١٤–٢٩ يوم','#BC5122'],
  ['lost','مفقود · ٣٠ يوم أو أكتر','#93394C'],
] as const;

const basketRanges=['أقل من ١٥٠ ج','١٥٠ لأقل من ٢٥٠ ج','٢٥٠ لأقل من ٤٠٠ ج','٤٠٠ ج أو أكتر'];
type CartBand={n:number;buyers:number;abandoned:number};
function CartStats({label,row}:{label:string;row:CartBand}) {
  return <View style={{backgroundColor:'#F2F7F4',padding:12,borderRadius:14,gap:4}}>
    <Metric label={label} value={row.n+' جلسة'}/>
    <Metric label="أتمّوا الطلب" value={row.buyers+' · '+pct(row.buyers,row.n)}/>
    <Metric label="سابوا السلة" value={row.abandoned+' · '+pct(row.abandoned,row.n)}/>
    {row.n<30 && <Text style={s.hint}>العينة صغيرة، النسبة مبدئية</Text>}
  </View>;
}
const screenName=(k:string)=>labels[k]??labels.other;
const milliseconds=(n:number|null)=>n==null?'—':n+' مللي ثانية';
function Behavior({d}:{d:Report}) {
  const [tab,setTab]=useState(0);
  const panels=['الوقت والخروج','التنقّل','السرعة','الضغطات'];
  const rows=[...(d.pageStats??[])];
  if(tab===2) rows.sort((a,b)=>b.slow-a.slow||(b.ready_ms??0)-(a.ready_ms??0));
  if(tab===3) rows.sort((a,b)=>b.bursts-a.bursts);
  return <View style={s.panel}>
    <Text style={s.title}>سلوك الزوار وأداء الصفحات</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}}>
      {panels.map((name,i)=><Pressable key={name} accessibilityRole="button"
        accessibilityState={{selected:tab===i}} onPress={()=>setTab(i)}
        style={{backgroundColor:tab===i?'#006C45':'#EFF6F2',borderRadius:16,padding:10}}>
        <Text style={{color:tab===i?'white':'#164332'}}>{name}</Text>
      </Pressable>)}
    </ScrollView>
    {!rows.length?<Text style={s.hint}>مستنيين أول زيارة من النسخة المحدّثة مع تفعيل قياس الاستخدام</Text>:<>
      <Text style={s.hint}>{[
        'متوسط وقت ظهور الصفحة من غير الخلفية. الخروج هو آخر صفحة في جلسة مرّ عليها ٣٠ دقيقة بدون نشاط.',
        'أكتر ١٢ انتقال مباشر بين الصفحات. الأرقام بتوضح عدد الانتقالات والزوار المختلفين.',
        'وقت ظهور الواجهة تقديري من بداية عرض المسار. بنعرض الزمن اللي ٩٠٪ من القياسات ما تجاوزتوش. البطء من ثانيتين، وجاهزية البيانات متاحة لصفحات محددة.',
        '٣ ضغطات متقاربة في نفس المكان خلال ١٫٨ ثانية. ممكن تكون مقصودة، فراجع الصفحة قبل اعتبارها مشكلة.'
      ][tab]}</Text>
      {tab===1?(d.paths?.map(r=><Metric key={r.origin+'-'+r.destination} label={'من '+screenName(r.origin)+' إلى '+screenName(r.destination)}
        value={r.transitions+' · '+r.visitors+' زائر'}/>)??<Text style={s.hint}>لسه مفيش انتقالات مسجّلة</Text>):
        rows.map(r=><View key={r.screen} style={{backgroundColor:'#F2F7F4',padding:12,borderRadius:14,gap:3}}>
          <Metric label={screenName(r.screen)} value={r.views+' زيارة'}/>
          {tab===0?<><Metric label="متوسط الظهور" value={r.seconds==null?'—':r.seconds+' ث'}/>
            <Metric label="زوار مختلفين" value={r.visitors}/><Metric label="جلسات انتهت هنا" value={r.exits}/></>:
            tab===2?<><Metric label="ظهور الواجهة" value={milliseconds(r.frame_ms)}/>
              <Metric label={'جاهزية البيانات · '+r.samples+' قياس'} value={milliseconds(r.ready_ms)}/>
              {(r.samples>0||r.slow>0)&&<Metric label="مرات انتظار البيانات ثانيتين أو أكتر" value={r.slow}/>}</>:
            <><Metric label="مجموعات ضغط متكرر" value={r.bursts}/><Metric label="زوار كرروا الضغط" value={r.affected}/></>}
        </View>)}
    </>}
  </View>;
}

function Pricing({d}:{d:Report}) {
  return <>
    <View style={s.panel}>
      <Text style={s.title}>قيمة السلة وإتمام الطلب</Text>
      <Text style={s.hint}>آخر قيمة موجبة للمنتجات قبل تفريغ السلة في كل جلسة منتهية. الطلبات الملغاة خارج التحويل. السلة الفاضية مش متروكة.</Text>
      {d.basketBands?.map(r=><CartStats key={r.band} label={basketRanges[r.band]} row={r}/>) ??
        <Text style={s.hint}>لسه مفيش سلات مكتملة القياس</Text>}
    </View>
    <View style={s.panel}>
      <Text style={s.title}>رسوم التوصيل وترك السلة</Text>
      <Text style={s.hint}>آخر رسوم محسوبة بعد الخصم. اختلاف النسب لوحده مش دليل إن الرسوم هي السبب.</Text>
      {d.fees?.map(r=><View key={r.band}>
        <CartStats label={bands[r.band]} row={r}/>
        <Metric label="اختاروا «التوصيل غالي» من اللي سابوا السلة" value={r.delivery_reason+' / '+r.abandoned}/>
      </View>) ?? <Text style={s.hint}>لسه مفيش جلسات مكتملة برسوم مسجّلة</Text>}
    </View>
    <View style={s.panel}>
      <Text style={s.title}>متوسط الإنفاق</Text>
      <Text style={s.hint}>حسب الشريحة الحالية. بنحسب إجمالي الطلبات المسلّمة بالرسوم خلال الفترة، والعملاء اللي استلموا طلب واحد على الأقل.</Text>
      {(['frequency','recency'] as const).map(group=><View key={group} style={{gap:8}}>
        <Text style={s.value}>{group==='frequency'?'حسب عدد الطلبات':'حسب آخر طلب'}</Text>
        {(group==='frequency'?tiers.slice(1):recencies).map(([key,title])=>{
          const r=d.spending?.find(x=>x.segment===key);
          return r?<View key={key} style={{backgroundColor:'#F2F7F4',padding:12,borderRadius:14}}>
            <Text style={s.label}>{title}</Text>
            <Text style={s.hint}>{r.customers} عميل · {r.orders} طلب</Text>
            <Metric label="لكل عميل" value={money(r.per_customer)}/>
            <Metric label="لكل طلب" value={money(r.per_order)}/>
          </View>:null;
        })}
      </View>)}
      {!d.spending?.length && <Text style={s.hint}>مفيش طلبات مسلّمة في الفترة دي</Text>}
    </View>
    <View style={s.panel}>
      <Text style={s.title}>قبل وبعد تغيير السعر</Text>
      <Metric label="تغييرات مسجّلة في الفترة" value={d.priceChanges??0}/>
      <Text style={s.hint}>أعلى ١٠ تغييرات حسب مبيعات الصنف المسلّمة. مقارنة من يوم لـ٧ أيام متساوية على كل جانب، من غير تداخل مع تعديل تاني لنفس السعر. المقارنة مش دليل سببي.</Text>
      {d.comparisons?.map(r=><View key={r.id} style={{backgroundColor:'#F2F7F4',padding:12,borderRadius:14}}>
        <Text style={s.label}>{r.name}</Text>
        <Text style={s.hint}>{new Date(r.changed_at).toLocaleDateString('ar-EG',{timeZone:'Africa/Cairo'})} · {r.days} يوم لكل فترة</Text>
        <Metric label="السعر السابق" value={money(r.old_price)}/>
        <Metric label="السعر الجديد" value={money(r.new_price)}/>
        <Metric label={'قبل · '+r.before_qty+' وحدة'} value={money(r.before_sales)}/>
        <Metric label={'بعد · '+r.after_qty+' وحدة'} value={money(r.after_sales)}/>
      </View>) ?? <Text style={s.hint}>مفيش مقارنة جاهزة. اختار ٧ أو ٣٠ يوم بعد مرور ٢٤ ساعة على تغيير السعر.</Text>}
    </View>
  </>;
}

function CustomerSegments({data,days}:{data:Segments;days:number}) {
  const [tier,selectTier]=useState<Tier|'all'>('all');
  const count=(filter:Tier|'all',age?:Recency)=>data.groups.reduce((sum,g)=>
    (filter==='all'||g.tier===filter)&&(!age||g.recency===age) ? sum+g.n : sum,0);
  const total=count(tier);
  return <>
    <View style={s.panel}>
      <Text style={s.title}>شرائح العملاء</Text>
      <Text style={s.hint}>كل السجل · بنحسب الطلب من كذا متجر مرة واحدة، وبنستبعد الملغي واللي لسه مستني الإرسال. اختار شريحة عشان تشوف آخر طلب لعملائها.</Text>
      <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:8}}>
        {tiers.map(([key,title])=><Pressable key={key} accessibilityRole="button"
          accessibilityState={{selected:tier===key}} onPress={()=>selectTier(key)}
          style={{width:'48%',padding:12,borderRadius:16,backgroundColor:tier===key?'#006C45':'#EFF6F2'}}>
          <Text style={{...s.title,fontSize:23,color:tier===key?'white':'#124534'}}>{count(key)}</Text>
          <Text style={{...s.hint,color:tier===key?'#E2FFF0':'#315C4D'}}>{title}</Text>
        </Pressable>)}
      </View>
      <Text style={{...s.title,fontSize:16,marginTop:6}}>المدة من آخر طلب</Text>
      {recencies.map(([key,label,color])=>{
        const n=count(tier,key);
        return <View key={key}>
          <Metric label={label} value={n+' · '+pct(n,total)}/>
          <View style={{height:6,borderRadius:4,backgroundColor:'#EDF2EF',alignItems:'flex-end'}}>
            <View style={{height:6,borderRadius:4,backgroundColor:color,width:`${100*n/Math.max(1,total)}%`}}/>
          </View>
        </View>;
      })}
    </View>
    <View style={s.panel}>
      <Text style={s.title}>سلوك الزوار · {days===1?'اليوم':days===7?'٧ أيام':'٣٠ يوم'}</Text>
      <Metric label="زاروا التطبيق ولسه ما طلبوش قبل كده" value={data.noOrders}/>
      <Metric label="مترددين · أضافوا وسابوا السلة" value={data.hesitant}/>
      <Text style={s.hint}>من الزيارات المتتبّعة في الفترة. بنحسب السلة بعد ٣٠ دقيقة من غير نشاط أو طلب. ممكن نفس الزائر يظهر في الرقمين.</Text>
    </View>
  </>;
}

type Library = Record<string,{title:string;body:string}[]>;
type Preview = {
  library?:Library;
  total:number;
  groups:{segment:string;n:number;tailored:number;title:string;body:string}[];
  slots:{slot:string;n:number}[];
};
const winbackLabels:Record<string,string>={
  vip_lost:'VIP · غياب ٣٠ يوم أو أكتر',lost:'غياب ٣٠ يوم أو أكتر · غير VIP',
  inactive:'خامل · ١٤–٢٩ يوم',risk:'معرّض للفقد · ٧–١٣ يوم',second:'طلب واحد · من ٣ لأقل من ٧ أيام',
};

function CopyLibrary({library}:{library:Library}) {
  const [section,setSection]=useState('risk');
  const [index,setIndex]=useState(0);
  const rows=library[section]??[];
  const row=rows[index];
  return <View style={{gap:10}}>
    <Text style={s.title}>بنك الرسائل</Text>
    <Text style={s.hint}>فريكة والشاورما أمثلة للتوضيح. الرسالة بتتغيّر كل أسبوع حسب العميل وشريحته، والتقليب هنا للعرض بس.</Text>
    <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:6}}>
      {Object.entries(winbackLabels).map(([key,name])=><Pressable key={key} accessibilityRole="button"
        accessibilityState={{selected:section===key}} onPress={()=>{setSection(key);setIndex(0);}}
        style={{padding:10,borderRadius:14,backgroundColor:section===key?'#006C45':'#EDF2EF'}}>
        <Text style={{color:section===key?'white':'#164332'}}>{name}</Text>
      </Pressable>)}
    </View>
    {row && <View style={{padding:14,borderRadius:16,backgroundColor:'#F2F7F4',gap:8}}>
      <Text style={{...s.label,fontWeight:'700'}}>{row.title}</Text>
      <Text style={s.label}>{row.body}</Text>
      <View style={s.row}>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={()=>setIndex((index+rows.length-1)%rows.length)}><Text style={s.value}>السابق</Text></Pressable>
        <Text style={s.hint}>{index+1} من {rows.length}</Text>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={()=>setIndex((index+1)%rows.length)}><Text style={s.value}>التالي</Text></Pressable>
      </View>
    </View>}
  </View>;
}

type WinbackDay = {d:string;arm:'send'|'control';assigned:number;started:number;sent:number;opened:number;buyers:number;orders:number;sales:number;conversion:number|null};
type WinbackTrial = {days:WinbackDay[];lift:null|{points:number;sales:number;send:number;control:number}};
function WinbackTrialPanel() {
  const [data,set]=useState<WinbackTrial|null>(null);
  const [failed,fail]=useState(false);
  const [selected,choose]=useState('');
  useEffect(()=>{
    let alive=true,busy=false;
    async function refresh(){
      if(busy||AppState.currentState!=='active')return;
      busy=true;
      try {
        const r=await supabase.rpc('wb_report_20261228');
        if(r.error||!r.data)throw Error();
        if(alive){set(r.data as WinbackTrial);fail(false);}
      }catch{if(alive){fail(true);set(null);}}
      finally{busy=false;}
    }
    void refresh();
    const timer=setInterval(()=>void refresh(),60000);
    const sub=AppState.addEventListener('change',v=>{if(v==='active')void refresh();});
    return ()=>{alive=false;clearInterval(timer);sub.remove();};
  },[]);
  if(!data)return failed?<Text style={s.hint}>تعذّر تحميل تقرير تجربة الاسترجاع</Text>:null;
  const dates=[...new Set(data.days.map(r=>r.d))].sort();
  const date=selected||data.days.find(r=>r.started>0)?.d||dates[0];
  return <View style={s.panel}>
    <Text style={s.title}>تجربة استرجاع عملاء الهضبة</Text>
    <Text style={s.hint}>٢٨ ديسمبر ٢٠٢٦ – ٣ يناير ٢٠٢٧ · تقرير مستقل عن فلتر الفترة. لكل عميل ٢٤ ساعة من موعده في المجموعتين، حتى لو اتخطّينا الإرسال.</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}}>
      {dates.map(d=><Pressable key={d} accessibilityRole="button" accessibilityState={{selected:date===d}}
        onPress={()=>choose(d)} style={{backgroundColor:date===d?'#006C45':'#EFF6F2',borderRadius:14,padding:10}}>
        <Text style={{color:date===d?'white':'#164332'}}>{d.slice(8)}/{d.slice(5,7)}</Text>
      </Pressable>)}
    </ScrollView>
    {data.days.filter(r=>r.d===date).map(r=><View key={r.arm} style={{padding:12,borderRadius:16,backgroundColor:'#F2F7F4'}}>
      <Metric label={r.arm==='send'?'الإشعارات':'المقارنة'} value={r.assigned}/>
      <Metric label="بدأت فترة قياسهم" value={r.started}/>
      {r.arm==='send'&&<Metric label="قبله المزوّد / اتفتح" value={r.sent+' / '+r.opened}/>}
      <Metric label="اشتروا / نسبة التحويل" value={r.buyers+' · '+(r.conversion==null?'—':r.conversion+'%')}/>
      <Metric label="طلبات غير ملغاة" value={r.orders}/>
      <Metric label="مبيعات اتسلّمت" value={money(r.sales)}/>
    </View>)}
    {data.lift?<><Metric label="فرق التحويل بالنقاط المئوية" value={data.lift.points}/>
      <Metric label="فرق المبيعات التقديري" value={money(data.lift.sales)}/>
      <Text style={s.hint}>كل الأيام المكتملة لكل عميل · {data.lift.send} إشعارات و{data.lift.control} مقارنة. التقدير ممكن يتغيّر مع التسليم والإلغاء وصغر العينة.</Text></>
      :<Text style={s.hint}>فرق المبيعات هيظهر بعد اكتمال ٢٤ ساعة لعملاء من المجموعتين.</Text>}
  </View>;
}

function WinbackPreview() {
  const [preview,setPreview]=useState<Preview|null>(null);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  async function refresh(){
    if(busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const {data,error}=await supabase.rpc('winback_preview_v1');
      if(error||!data) throw Error();
      setPreview(data as Preview);
    } catch {setFailed(true);setPreview(null);}
    finally {setBusy(false);}
  }
  return <View style={s.panel}>
    <Text style={s.title}>استرجاع العملاء · مطاعم الهضبة</Text>
    <Text style={s.hint}>معاينة فقط من سجل الطلبات الكامل. مفيش إرسال أو خصومات. الموعد المقترح بتوقيت القاهرة، وبننتقل لبكرة من ٩:٥٠ مساءً.</Text>
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>void refresh()}
      style={{backgroundColor:'#006C45',padding:13,borderRadius:16,opacity:busy?0.65:1}}>
      <Text style={{textAlign:'center',fontWeight:'700',color:'#FFF'}}>{busy?'جاري الحساب…':preview?'تحديث المعاينة':'معاينة الرسائل والمواعيد'}</Text>
    </Pressable>
    {failed && <Text style={s.hint}>تعذّر تحميل المعاينة. راجع الاتصال وصلاحيات الحساب.</Text>}
    {preview && !busy && <>
      <Metric label="عملاء مطابقون لشروط المعاينة" value={preview.total}/>
      <Text style={s.hint}>بندي الأولوية للساعة اللي العميل طلب فيها مرتين أو أكتر. باقي المواعيد بتتوزّع حسب نشاط الطلبات في الهضبة. الرسائل أمثلة لكل شريحة.</Text>
      {preview.groups.map(g=><View key={g.segment} style={{backgroundColor:'#F2F7F4',padding:12,borderRadius:14,gap:4}}>
        <Metric label={winbackLabels[g.segment]} value={g.n}/>
        <Text style={s.hint}>توقيت شخصي {g.tailored} · تقديري {g.n-g.tailored}</Text>
        <Text style={{...s.label,fontWeight:'700'}}>{g.title}</Text>
        <Text style={s.label}>{g.body}</Text>
      </View>)}
      {preview.library && <CopyLibrary library={preview.library}/>}
      {preview.slots.length>0 && <>
        <Text style={s.title}>المواعيد المقترحة</Text>
        <Text style={s.hint}>بحد أقصى ١٥ عميل كل نص ساعة · من ١٢ ظهرًا لـ ١٠ مساءً</Text>
        {preview.slots.map(r=><View key={r.slot}>
          <Metric label={r.slot} value={r.n+' / 15'}/>
          <View style={{height:5,borderRadius:4,backgroundColor:'#EDF2EF',alignItems:'flex-end'}}>
            <View style={{height:5,borderRadius:4,backgroundColor:'#008553',width:`${100*r.n/15}%`}}/>
          </View>
        </View>)}
      </>}
    </>}
  </View>;
}

type ShopStats = {
  sales:number; delivered:number; visitors:number; buyers:number;
  conversion:number|null; avg_ticket:number|null; dispatch_min:number|null;
  timed:number|null; samples:number|null; abandoned:number|null; lost:number|null;
};
type ProductRank = {name:string;n:number}[]|null;
type ShopReport = {id:string;name:string;estimate:number|null;current:ShopStats;previous:ShopStats;viewed:ProductRank;sold:ProductRank};

function RestaurantPerformance({days}:{days:number}) {
  const [rows,setRows]=useState<ShopReport[]|null>(null);
  const [failed,fail]=useState(false);
  const [conversion,sort]=useState(false);
  const [expanded,expand]=useState(false);
  const [selected,pick]=useState('');
  useEffect(()=>{
    let alive=true,busy=false;
    async function update(){
      if(busy || AppState.currentState!=='active') return;
      busy=true;
      try {
        const r=await supabase.rpc('restaurant_performance_v1',{p_days:days});
        if(r.error || !Array.isArray(r.data)) throw Error();
        if(alive){setRows(r.data as ShopReport[]);fail(false);}
      } catch {if(alive){fail(true);setRows(null);}}
      finally {busy=false;}
    }
    void update();
    const sub=AppState.addEventListener('change',v=>{if(v==='active') void update();});
    const timer=setInterval(update,60000);
    return ()=>{alive=false;sub.remove();clearInterval(timer);};
  },[days]);
  const list=[...(rows??[])];
  if(conversion) list.sort((a,b)=>((b.current.conversion??-1)-(a.current.conversion??-1)) || b.current.visitors-a.current.visitors);
  const shop=list.find(r=>r.id===selected)??list[0];
  const fields:[keyof ShopStats,string][]=[
    ['sales','مبيعات المسلّم'],['delivered','طلبات مسلّمة'],['avg_ticket','متوسط الطلب'],
    ['visitors','زوار المنيو'],['buyers','زوار طلبوا'],['conversion','نسبة التحويل'],
    ['abandoned','سلات متروكة'],['lost','قيمة المتروك'],['dispatch_min','للخروج (دقيقة)'],['timed','طلبات بتوقيت']
  ];
  function show(k:keyof ShopStats,r:ShopStats){
    const n=r[k];
    if(n==null || (!r.visitors && (k==='visitors'||k==='buyers'))) return '—';
    if(k==='conversion') return n+'%';
    return ['sales','avg_ticket','lost'].includes(k)?money(n):String(n);
  }
  return <View style={s.panel}>
    <Text style={s.title}>أداء المطاعم</Text>
    {!shop?<Text style={s.hint}>{failed?'تعذّر تحديث بيانات المطاعم':rows?'مفيش مطاعم':'جاري التحميل…'}</Text>:<>
      <View style={s.row}>{[false,true].map(mode=><Pressable key={String(mode)} accessibilityRole="button"
        accessibilityState={{selected:mode===conversion}} onPress={()=>{sort(mode);pick('');expand(false);}}
        style={{flex:1,padding:10,borderRadius:14,backgroundColor:mode===conversion?'#007148':'#EFF6F2'}}>
        <Text style={[s.value,{textAlign:'center',color:mode===conversion?'white':'#26463C'}]}>{mode?'التحويل':'المبيعات'}</Text>
      </Pressable>)}</View>
      <Text style={s.hint}>اختار مطعم للتفاصيل · التحويل من زوار المنيو اللي طلبوا منه خلال ٢٤ ساعة داخل الفترة، باستبعاد الملغي والطلبات المعلّقة على واتساب</Text>
      {list.slice(0,expanded?list.length:5).map((r,i)=><Pressable key={r.id} onPress={()=>pick(r.id)}
        style={[s.row,{padding:10,borderRadius:12,backgroundColor:r===shop?'#E6F8EE':'white'}]}>
        <Text style={s.label}>{i+1} · {r.name}</Text>
        <Text style={s.value}>{conversion?show('conversion',r.current)+' · '+r.current.visitors+' زائر':money(r.current.sales)}</Text>
      </Pressable>)}
      {list.length>5&&<Pressable onPress={()=>{expand(!expanded);if(expanded) pick('');}}><Text style={s.value}>{expanded?'عرض أول ٥':'كل المطاعم ('+list.length+')'}</Text></Pressable>}
      <Text style={s.title}>{shop.name}</Text>
      <Text style={s.hint}>المقارنة مع نفس الفترة لحد نفس الساعة {days===30?'من ٣٠ يوم':'الأسبوع اللي فات'} · — يعني مفيش قياس متاح</Text>
      <View style={s.row}>{['المؤشر','الحالي','السابق'].map(t=><Text key={t} style={[s.hint,{flex:1}]}>{t}</Text>)}</View>
      {fields.map(([k,title])=><View key={k} style={s.row}>
        <Text style={[s.label,{flex:1}]}>{title}</Text>
        <Text style={[s.value,{flex:1,fontSize:14}]}>{show(k,shop.current)}</Text>
        <Text style={[s.label,{flex:1}]}>{show(k,shop.previous)}</Text>
      </View>)}
      <Text style={s.hint}>بنحسب آخر سلة لكل زائر بعد ٣٠ دقيقة من غير نشاط أو طلب من المطعم، بقيمة منتجاته بس من النسخ اللي بتسجل التقسيم. الوقت من بدء التحضير للخروج للتوصيل وممكن يشمل انتظار المندوب.</Text>
      {shop.estimate!=null&&<Metric label="وقت التحضير المحدد" value={shop.estimate+' دقيقة'}/>}
      {(['viewed','sold'] as const).map(k=><View key={k}>
        <Text style={s.value}>{k==='viewed'?'الأكثر مشاهدة · زوار مختلفين':'الأكثر مبيعًا · وحدات مسلّمة'}</Text>
        {shop[k]?.map((p,i)=><Metric key={i} label={p.name} value={p.n}/>)??<Text style={s.hint}>مفيش بيانات للفترة دي</Text>}
      </View>)}
    </>}
  </View>;
}

export default function JourneyDashboard() {
  const router=useRouter();
  const inset=useSafeAreaInsets();
  const [campaignLimit,setCampaignLimit]=useState(10);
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
        onPress={()=>{if(n!==days){set(null);fail(false);setCampaignLimit(10);setDays(n);}}}>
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
      {d.segments && <CustomerSegments data={d.segments} days={days}/>}
      <WinbackTrialPanel/>
      <WinbackPreview/>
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
      {d.lossInsights?<ExitInsights d={d}/>:<View style={s.panel}>
        <Text style={s.title}>ليه السلة اتسابِت؟</Text>
        <Text style={s.hint}>آخر إجابة اختيارية لكل سلة متروكة. المؤشرات بتوصف اللي حصل لو مفيش إجابة.</Text>
        {d.reasons?.map(r=><Metric key={r.code} label={reasons[r.code]} value={r.n}/>) ?? <Text style={s.hint}>مفيش سلات متروكة</Text>}
      </View>}
      <Behavior d={d}/>
      <Pricing d={d}/>
      <View style={s.panel}>
        <Text style={s.title}>استرجاع السلات</Text>
        <Text style={s.hint}>للتذكيرات اللي اتبعتت في الفترة دي. بننسب الطلب لآخر إشعار تسويقي اتفتح قبله خلال ٢٤ ساعة. المبيعات للطلبات المسلّمة بالكامل، ومش دليل إن الإشعار لوحده سبّب الشراء.</Text>
        {([['first','تذكير نص ساعة'],['product','تذكير بالمنتج · ٣ ساعات أو أكتر'],['offer','عرض التوصيل · بعد يوم']] as const).map(([stage,title])=>{
          const row=d.cartRecovery?.find(r=>r.stage===stage);
          return <View key={stage} style={{borderTopWidth:1,borderColor:'#E7EEE9',paddingTop:8}}>
            <Text style={s.value}>{title}</Text>
            {row?<><Metric label="اتفتحت من المرسل" value={row.opened+' / '+row.sent}/>
              <Metric label={'طلبات مرتبطة · '+row.orders} value={money(row.revenue)}/></>:<Text style={s.hint}>مفيش إرسال مسجّل</Text>}
          </View>;
        })}
      </View>
      <View style={s.panel}>
        <Text style={s.title}>رجعوا بعد التصفّح · الهضبة</Text>
        <Text style={s.hint}>الفتح من إجمالي المرسل لكل نوع · الطلبات المنسوبة لآخر إشعار مفتوح خلال ٢٤ ساعة والمبيعات للمسلّم فقط</Text>
        {Object.entries({repeat:'شاف نفس المنتج مرتين',available:'المنتج بقى متاح',recommend:'ترشيح مطعم',menu:'تذكير بالمنيو'}).map(([key,label])=>{
          const row=d.browseRecovery?.find(r=>r.stage===key);
          return <View key={key}><Metric label={label} value={row?row.opened+' / '+row.sent:'—'}/>
            {row&&<Text style={s.hint}>{row.orders} طلب · {money(row.revenue)}</Text>}</View>;
        })}
      </View>
      <View style={s.panel}>
        <Text style={s.title}>المبيعات حسب الحملة</Text>
        <Text style={s.hint}>الحملات اللي اتفتحت في الفترة. كل طلب غير ملغي بيتنسب لآخر إشعار اتفتح قبله خلال ٢٤ ساعة. المبيعات للمسلّم بالكامل فقط.</Text>
        {d.campaigns?.slice(0,campaignLimit).map((r,i)=><View key={i} style={{borderTopWidth:1,borderColor:'#E7EEE9',paddingTop:8}}>
          <Metric label={r.name} value={money(r.revenue)}/>
          <Text style={s.hint}>{r.opened} إشعار اتفتح · {r.orders} طلب</Text>
        </View>) ?? <Text style={s.hint}>مفيش فتح حملات مسجّل</Text>}
        {(d.campaigns?.length??0)>campaignLimit && <Pressable onPress={()=>setCampaignLimit(n=>n+10)}><Text style={s.value}>عرض حملات أكتر</Text></Pressable>}
      </View>
      <View style={s.panel}>
        <Text style={s.title}>منتجات اتشافت من غير شراء</Text>
        <Text style={s.hint}>بالترتيب حسب عدد اللي شافوا المنتج ومطلبوهوش · المشترين بعد المشاهدة / المشاهدين · السعر الأساسي الحالي</Text>
        {d.gaps?.map((r,i)=><Metric key={i} label={r.name+(r.price==null?'':' · من '+money(r.price))} value={r.buyers+' / '+r.views+' · '+pct(r.buyers,r.views)}/>) ?? <Text style={s.hint}>مفيش مشاهدات بدون شراء</Text>}
      </View>
      <View style={s.panel}>
        <Text style={s.title}>العملاء بيدوّروا على إيه؟</Text>
        <Text style={s.hint}>بدون نتائج / جلسات البحث · بنعرض الكلمات المتكررة في ٣ جلسات على الأقل، والأكتر بدون نتائج الأول</Text>
        {d.keywords?.map(r=><Metric key={r.word} label={r.word} value={r.misses+' / '+r.n}/>) ?? <Text style={s.hint}>لسه مفيش كلمات متكررة كفاية</Text>}
      </View>
      <RestaurantPerformance key={days} days={days}/>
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
