import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, Image, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type TextInputProps,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import AppBottomNavigation from '../category/app-bottom-navigation';
import { NAVIENTY_NOW_LAYOUT } from '../theme/navienty-now-theme';
import { useDatabaseFirstArtworkSource } from '../hooks/use-database-first-artwork';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthSession } from '../hooks/use-auth-session';
import { supabase } from '../lib/supabase';
import { ensureAppSession } from '../services/anonymous-auth-service';
import { useCustomerStore } from '../store/customer-store';

const hero = require('../assets/images/navienty-now-auth-hero.png');

function egyptPhone(input: string) {
  const digits = input.replace(/[٠-٩]/g, d => String(d.charCodeAt(0)-1632))
    .replace(/[\s()-]/g, '').replace(/^\+?20/, '0');
  return /^01[0125]\d{8}$/.test(digits) ? digits : '';
}

export default function LoginScreen() {
  const router = useRouter();
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scale = Math.min(1.08, Math.max(0.64, width / 591));
  const artwork = useDatabaseFirstArtworkSource(
    'src/assets/images/navienty-now-auth-hero.png', hero, { timeoutMs: 2500 },
  );
  const params = useLocalSearchParams<{ returnTo?: string; storeId?: string }>();
  const auth = useAuthSession();
  const user = auth.status === 'signedIn' ? auth.session.user : null;
  const [focus, setFocus] = useState('');
  const band = useRef(new Animated.Value(0)).current;
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [profile, setProfile] = useState<'loading'|'edit'|'failed'>('loading');
  const [attempt, retry] = useState(0);
  const { returnTo, storeId } = params;
  const finish = useCallback(() => {
    if (returnTo === '/checkout' && storeId) {
      router.replace({ pathname: '/checkout', params: { storeId } });
    } else router.replace('/');
  }, [returnTo, storeId, router]);

  const uid = user?.id;
  useEffect(() => {
    if (!uid) return;
    let active = true;
    setProfile('loading');
    setMessage('');
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('my_mobile_contact');
        if (!active) return;
        if (error) throw error;
        const contact = data as { name?: string; phone?: string } | null;
        if (contact?.name && contact.phone) {
          useCustomerStore.setState({ customerName: contact.name, phoneNumber: contact.phone });
          finish();
        } else {
          setName(contact?.name ?? '');
          setPhone(contact?.phone ?? '');
          setProfile('edit');
        }
      } catch {
        if (active) setProfile('failed');
      }
    })();
    return () => { active = false; };
  }, [uid, attempt, finish]);

  async function submit() {
    if (busy) return;
    setMessage('');
    setBusy(true);
    try {
      const mobile = egyptPhone(phone);
      if (user || signup) {
        if (name.trim().length < 2 || !mobile) {
          setMessage('اكتب اسمك ورقم موبايل مصري صحيح من ١١ رقم');
          return;
        }
      }
      if (user) {
        const { error } = await supabase.rpc('save_mobile_contact', {
          p_name: name.trim(), p_phone: mobile,
        });
        if (error) throw error;
        useCustomerStore.setState({ customerName: name.trim(), phoneNumber: mobile });
        finish();
        return;
      }
      const address = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.endsWith('.invalid')) {
        setMessage('راجع عنوان البريد الإلكتروني');
        return;
      }
      if (!password || (signup && password.length < 8)) {
        setMessage(signup ? 'اكتب كلمة مرور من ٨ حروف أو أرقام على الأقل' : 'اكتب كلمة المرور');
        return;
      }
      const guest = await ensureAppSession();
      if (!guest.user.is_anonymous) return;
      if (signup) {
        const { error } = await supabase.functions.invoke('now-password-signup', {
          body: { email: address, password, name: name.trim(), phone: mobile },
        });
        if (error) {
          const status = error.context?.status;
          setMessage(status === 429 ? 'محاولات كتير. جرّب بعد ساعة' :
            status === 422 ? 'تعذّر إنشاء الحساب. لو سجّلت قبل كده اختار تسجيل الدخول' :
            'تعذّر إنشاء الحساب. راجع البيانات والاتصال بالإنترنت');
          return;
        }
      }
      const alias = await supabase.rpc('mobile_login_email', { p_email: address });
      if (alias.error || !alias.data) throw new Error();
      const { error } = await supabase.auth.signInWithPassword({ email: String(alias.data), password });
      if (error) {
        if (signup) setSignup(false);
        setMessage(signup ? 'تم إنشاء الحساب، سجّل دخولك لإكمال بياناتك' :
          error.status === 429 ? 'حاول مرة تانية بعد شوية' : 'البريد الإلكتروني أو كلمة المرور غير صحيحة');
        return;
      }
      setPassword('');
      setVisible(false);
    } catch {
      setMessage('تعذّر إتمام العملية. راجع اتصالك وحاول تاني');
    } finally { setBusy(false); }
  }

  const loading = auth.status === 'loading' || (user && profile === 'loading');
  const failed = user && profile === 'failed';
  const title = user ? 'كمّل بياناتك' : signup ? 'إنشاء حساب' : 'تسجيل الدخول';
  const action = failed ? 'إعادة المحاولة' : user ? 'حفظ ومتابعة' : signup ? 'إنشاء حساب' : 'تسجيل الدخول';


  const compact = signup || !!user;
  const rowHeight = compact ? 72 : 88;
  const fields = user ? ['name','phone'] : signup ? ['name','phone','email','password'] : ['email','password'];
  const index = fields.indexOf(focus);
  const position = index < 0 ? 0 : 84 + rowHeight * index + (rowHeight - 72) / 2;
  useEffect(() => {
    Animated.timing(band, {toValue: position, duration: 220, useNativeDriver: true}).start();
  }, [position, band]);

  function input(id: string, placeholder: string, props: TextInputProps) {
    const selected = id === focus;
    return <View key={id} style={[s.row, { height: rowHeight, paddingHorizontal: selected ? '7%' : '10%' }]}>
      <View style={{width:'100%',justifyContent:'center'}}>
        <TextInput {...props} editable={!busy} placeholder={placeholder} accessibilityLabel={placeholder}
          placeholderTextColor={selected ? '#FFFFFF' : ink} selectionColor={selected ? '#FFFFFF' : ink}
          onFocus={() => setFocus(id)} onBlur={() => setFocus(current => current === id ? '' : current)}
          style={[s.field, selected && s.selected, id === 'password' && {paddingLeft:48}]} />
        {id === 'password' && <Pressable style={s.eye} accessibilityRole="button"
          accessibilityLabel={visible ? 'إخفاء كلمة المرور' : 'عرض كلمة المرور'} onPress={() => setVisible(!visible)}>
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={21} color={selected ? '#FFF' : ink} />
        </Pressable>}
      </View>
    </View>;
  }

  return (
    <SafeAreaView edges={['top']} style={s.page}>
      <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <View style={[s.top, { height: 500 * scale }]}>
            <Image accessibilityLabel="Navienty Now" resizeMode="cover" fadeDuration={0}
              source={artwork.source ?? hero} onError={artwork.onError} style={s.hero} />
            <Svg style={s.wave} width="100%" height={50 * scale} viewBox="0 0 591 50" preserveAspectRatio="none" pointerEvents="none">
              <Path d="M0 17 C37 16 69 15 102 17 C141 19 174 21 208 21 C246 21 280 18 314 17 C351 16 387 18 421 19 C461 21 499 20 534 18 C552 17 571 17 591 18 L591 50 L0 50 Z" fill="#FFF" />
            </Svg>
            {!user && <Pressable accessibilityLabel="رجوع" accessibilityRole="button" disabled={busy} hitSlop={10}
              style={[s.back,{right:25*scale,top:20*scale,width:60*scale,height:60*scale}]}
              onPress={() => router.canGoBack() ? router.back() : router.replace('/')}>
              <Ionicons name="arrow-forward" size={30*scale} color="#18221E" />
            </Pressable>}
          </View>
          <View style={s.center}>
            {loading ? <ActivityIndicator color={green} /> :
              <View style={s.shadow}><View style={s.panel}>
                <Animated.View pointerEvents="none" style={[s.band,{transform:[{translateY:band}]}]} />
                <View style={s.header}>
                  <Text style={[s.heading, index >= 0 && {color:ink}]}>{title}</Text>
                </View>
                <View style={{height:12}} />
                {failed && <Text style={s.error}>تعذّر تحميل بياناتك</Text>}
                {compact && !failed && <>
                  {input('name','الاسم بالكامل',{value:name,onChangeText:setName,maxLength:80,autoComplete:'name'})}
                  {input('phone','رقم الموبايل',{value:phone,onChangeText:setPhone,maxLength:20,autoComplete:'tel',keyboardType:'phone-pad'})}
                </>}
                {!user && <>
                  {input('email','البريد الإلكتروني',{value:email,onChangeText:setEmail,autoCapitalize:'none',
                    autoCorrect:false,autoComplete:'email',keyboardType:'email-address',maxLength:254})}
                  {input('password','كلمة المرور',{value:password,onChangeText:setPassword,autoCapitalize:'none',
                    secureTextEntry:!visible,autoCorrect:false,autoComplete:signup?'new-password':'current-password',
                    returnKeyType:'done',onSubmitEditing:()=>void submit()})}
                  {signup && <Text style={s.hint}>كلمة المرور ٨ حروف أو أرقام على الأقل</Text>}
                </>}
                <View style={s.footer}>
                  {!!message && <Text accessibilityRole="alert" style={s.error}>{message}</Text>}
                  <Pressable accessibilityRole="button" disabled={busy}
                    style={({pressed})=>[s.primary,pressed && {backgroundColor:ink}]}
                    onPress={() => failed ? retry(attempt+1) : void submit()}>
                    {busy ? <ActivityIndicator color="#FFF" /> : <Text style={s.primaryText}>{action}</Text>}
                  </Pressable>
                  {!user && <Pressable disabled={busy} accessibilityRole="button" style={s.switcher} onPress={() => {
                    setFocus(''); setSignup(!signup); setMessage(''); setPassword(''); setVisible(false);
                  }}><Text style={s.hint}>{signup ? 'عندك حساب؟ ' : 'معندكش حساب؟ '}
                    <Text style={s.link}>{signup ? 'سجّل دخولك' : 'إنشاء حساب جديد'}</Text></Text></Pressable>}
                  {user && <Pressable disabled={busy} style={s.switcher} onPress={async () => {
              setBusy(true);
              try {
                const {error} = await supabase.auth.signOut({scope:'local'});
                if (error) throw error;
                await ensureAppSession();
                router.replace('/');
              } catch { setMessage('تعذّر تسجيل الخروج'); } finally { setBusy(false); }
            }}><Text style={s.link}>تسجيل الخروج</Text></Pressable>}
                </View>
              </View></View>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <View style={{height: NAVIENTY_NOW_LAYOUT.bottomNavigationHeight + Math.max(bottom, 8)}} />
      <AppBottomNavigation activeTab="account" isSignedIn={!!user} />
    </SafeAreaView>
  );
}

const green = '#00B65A';
const ink = '#007744';
const shape = {borderTopRightRadius:28,borderBottomLeftRadius:28};
const s = StyleSheet.create({
  page:{flex:1,backgroundColor:'#FBF7EF'},
  body:{flexGrow:1,backgroundColor:'#FFF'},
  top:{backgroundColor:'#FBF7EF'},
  hero:{width:'100%',height:'100%'},
  wave:{position:'absolute',bottom:-1,left:0},
  back:{position:'absolute',borderRadius:999,backgroundColor:'#FFF',borderColor:'#DEDFE0',borderWidth:1,alignItems:'center',justifyContent:'center'},
  center:{flexGrow:1,alignItems:'center',paddingTop:12,paddingBottom:22,paddingHorizontal:19},
  shadow:{...shape,width:'100%',maxWidth:360,backgroundColor:ink,paddingLeft:8,shadowColor:'#000',shadowOpacity:0.16,shadowOffset:{width:-2,height:6},shadowRadius:7,elevation:5},
  panel:{...shape,backgroundColor:'white',borderWidth:2,borderColor:ink,overflow:'hidden'},
  band:{position:'absolute',top:0,left:0,right:0,height:72,backgroundColor:green},
  header:{height:72,alignItems:'center',justifyContent:'center'},
  heading:{fontSize:23,fontWeight:'800',color:'white'},
  row:{alignItems:'center',justifyContent:'center'},
  field:{width:'100%',height:50,borderWidth:2,borderColor:green,borderRadius:11,paddingHorizontal:14,fontWeight:'600',fontSize:15,textAlign:'right',color:'#142821'},
  selected:{borderColor:'#FFF',color:'#FFF'},
  eye:{position:'absolute',left:1,padding:12},
  footer:{paddingHorizontal:'10%',paddingTop:18,paddingBottom:6},
  primary:{backgroundColor:green,borderRadius:11,minHeight:49,alignItems:'center',justifyContent:'center',shadowColor:'#142821',shadowOffset:{width:0,height:4},shadowOpacity:0.15,shadowRadius:3,elevation:3},
  primaryText:{fontWeight:'800',fontSize:17,color:'#FFF'},
  hint:{color:'#50625A',fontSize:13,textAlign:'center',lineHeight:21},
  link:{color:ink,fontSize:14,fontWeight:'800',textAlign:'center'},
  switcher:{paddingVertical:14},
  error:{color:'#A92B25',textAlign:'center',marginBottom:12,lineHeight:21},
});
