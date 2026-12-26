import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type TextInputProps,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Svg, { Path } from 'react-native-svg';
import AppBottomNavigation from '../category/app-bottom-navigation';
import { NAVIENTY_NOW_LAYOUT } from '../theme/navienty-now-theme';
import { useDatabaseFirstArtworkSource } from '../hooks/use-database-first-artwork';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthSession } from '../hooks/use-auth-session';
import { supabase } from '../lib/supabase';
import { ensureAppSession } from '../services/anonymous-auth-service';
import { useCustomerStore } from '../store/customer-store';

const hero = require('../assets/images/now-account-hero.webp');

function egyptPhone(input: string) {
  const digits = input.replace(/[٠-٩]/g, d => String(d.charCodeAt(0)-1632))
    .replace(/[\s()-]/g, '').replace(/^\+?20/, '0');
  return /^01[0125]\d{8}$/.test(digits) ? digits : '';
}

export default function LoginScreen() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const scroll = useRef<ScrollView>(null);
  const artwork = useDatabaseFirstArtworkSource(
    'src/assets/images/now-account-hero.webp', hero, { timeoutMs: 2500 },
  );
  const params = useLocalSearchParams<{ returnTo?: string; storeId?: string }>();
  const auth = useAuthSession();
  const user = auth.status === 'signedIn' ? auth.session.user : null;
  const [focus, setFocus] = useState('');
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
        setMessage(signup ? 'تم إنشاء الحساب، سجّل دخولك للمتابعة' :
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
  const compact = signup || !!user;
  const title = user ? 'كمّل بياناتك' : signup ? 'إنشاء حساب جديد' : 'أهلاً برجوعك!';
  const action = failed ? 'إعادة المحاولة' : user ? 'حفظ ومتابعة' : signup ? 'إنشاء حساب' : 'تسجيل الدخول';
  const navHeight = NAVIENTY_NOW_LAYOUT.bottomNavigationHeight + Math.max(bottom, 8);
  const small = height - top - navHeight < 620;
  const heroHeight = Math.min(width * (compact ? 0.66 : 0.77), height * (compact ? 0.32 : 0.37), 370);
  const onBack = () => {
    Keyboard.dismiss();
    if (signup) switchForm();
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  function switchForm() {
    Keyboard.dismiss();
    setFocus('');
    setSignup(!signup);
    setMessage('');
    setPassword('');
    setVisible(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  function input(id: string, label: string, icon: keyof typeof Ionicons.glyphMap, props: TextInputProps) {
    const selected = focus === id;
    const passwordField = id === 'password';
    return (
      <View key={id} style={[s.field, small && { minHeight: 48 }, selected && s.focused]}>
        <Ionicons name={icon} size={22} color={selected ? green : gray} />
        <TextInput
          {...props}
          editable={!busy}
          accessibilityLabel={label}
          placeholder={label}
          placeholderTextColor={gray}
          selectionColor={green}
          onFocus={() => setFocus(id)}
          onBlur={() => setFocus(current => current === id ? '' : current)}
          style={[s.input, id !== 'name' && { writingDirection: 'ltr' }]}
        />
        {passwordField && (
          <Pressable accessibilityRole="button" accessibilityLabel={visible ? 'إخفاء كلمة المرور' : 'عرض كلمة المرور'}
            hitSlop={8} onPress={() => setVisible(!visible)} style={s.eye}>
            <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={23} color={gray} />
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <SafeAreaView edges={['left', 'right']} style={s.page}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}>
          <View style={[s.hero, { height: heroHeight }]}>
            <Image source={artwork.source ?? hero} onError={artwork.onError}
              accessibilityLabel="Navienty Now" resizeMode="cover" style={{height:heroHeight,width:Math.max(width,heroHeight*1.5),position:'absolute',left:0}} />
            <Svg style={s.wave} width="100%" height={Math.min(46,width*0.106)} viewBox="0 0 393 42" preserveAspectRatio="none" pointerEvents="none">
              <Path d="M0 24 Q76 54 194 23 T393 4 V42 H0 Z" fill="#FFFFFF" />
            </Svg>
            {!user && (
              <Pressable accessibilityRole="button" accessibilityLabel="رجوع" disabled={busy}
                onPress={onBack} style={[s.back,{ top:top+8 }]}>
                <Ionicons name="chevron-forward" size={23} color="#121715" />
              </Pressable>
            )}
          </View>
          {loading ? <ActivityIndicator color={green} style={{marginTop:32}} /> : (
            <View style={[s.content,{paddingTop:small?8:16}]}>
              <Text style={[s.title, compact && {fontSize:26}]}>{title}</Text>
              {!compact && <Text style={s.subtitle}>سجّل دخولك لمتابعة طلباتك ونقاطك</Text>}
              <View style={{gap:small?9:12,marginTop:small?16:compact?22:32}}>
                {failed && <Text style={s.error}>تعذّر تحميل بياناتك</Text>}
                {compact && !failed && <>
                  {input('name','الاسم بالكامل','person-outline',{value:name,onChangeText:setName,maxLength:80,autoComplete:'name'})}
                  {input('phone','رقم الموبايل','phone-portrait-outline',{value:phone,onChangeText:setPhone,maxLength:20,autoComplete:'tel',keyboardType:'phone-pad'})}
                </>}
                {!user && <>
                  {input('email','البريد الإلكتروني','mail-outline',{value:email,onChangeText:setEmail,autoCapitalize:'none',
                    autoCorrect:false,autoComplete:'email',keyboardType:'email-address',maxLength:254})}
                  {input('password','كلمة المرور','lock-closed-outline',{value:password,onChangeText:setPassword,autoCapitalize:'none',
                    secureTextEntry:!visible,autoCorrect:false,autoComplete:signup?'new-password':'current-password',
                    returnKeyType:'done',onSubmitEditing:()=>void submit()})}
                </>}
                {!!message && <Text accessibilityRole="alert" style={s.error}>{message}</Text>}
              </View>
              <Pressable accessibilityRole="button" disabled={busy}
                style={({pressed})=>[s.primary,{marginTop:small?16:26},(pressed || busy) && {opacity:0.78}]}
                onPress={() => failed ? retry(attempt+1) : void submit()}>
                {busy ? <ActivityIndicator color="#FFF" /> : <Text style={s.primaryText}>{action}</Text>}
              </Pressable>
              {!user ? (
                <Pressable disabled={busy} accessibilityRole="button" style={s.switcher} onPress={switchForm}>
                  <Text style={s.hint}>{signup ? 'عندك حساب؟  ' : 'معندكش حساب؟  '}
                    <Text style={s.link}>{signup ? 'سجّل دخولك' : 'إنشاء حساب جديد'}</Text>
                  </Text>
                </Pressable>
              ) : (
                <Pressable disabled={busy} style={s.switcher} onPress={async () => {
                  setBusy(true);
                  try {
                    const {error} = await supabase.auth.signOut({scope:'local'});
                    if (error) throw error;
                    await ensureAppSession();
                    router.replace('/');
                  } catch { setMessage('تعذّر تسجيل الخروج'); } finally { setBusy(false); }
                }}><Text style={s.link}>تسجيل الخروج</Text></Pressable>
              )}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <View style={{height:navHeight}} />
      <AppBottomNavigation activeTab="account" isSignedIn={!!user} />
    </SafeAreaView>
  );
}

const green = '#009D48';
const gray = '#515B62';
const s = StyleSheet.create({
  page:{flex:1,backgroundColor:'#FFF'},
  hero:{backgroundColor:'#FAE6CC',overflow:'hidden'},
  wave:{position:'absolute',bottom:-1,left:0},
  back:{position:'absolute',right:16,width:44,height:44,alignItems:'center',justifyContent:'center',
    borderRadius:22,backgroundColor:'white',shadowColor:'#30220D',shadowOpacity:0.1,shadowRadius:6,shadowOffset:{width:0,height:2},elevation:2},
  content:{width:'100%',maxWidth:500,alignSelf:'center',paddingHorizontal:18,paddingBottom:10},
  title:{fontSize:30,fontWeight:'800',textAlign:'right',color:'#101414',writingDirection:'rtl'},
  subtitle:{fontSize:16,lineHeight:24,marginTop:8,textAlign:'right',color:'#686F74',writingDirection:'rtl'},
  field:{direction:'ltr',flexDirection:'row-reverse',alignItems:'center',minHeight:55,paddingHorizontal:13,
    borderRadius:14,backgroundColor:'#EFF2F4',borderWidth:1,borderColor:'transparent',gap:12},
  focused:{backgroundColor:'#F4FBF6',borderColor:green},
  input:{flex:1,minHeight:46,paddingVertical:9,paddingHorizontal:0,fontSize:16,color:'#21282E',textAlign:'right'},
  eye:{width:32,height:44,justifyContent:'center',alignItems:'center'},
  primary:{backgroundColor:green,borderRadius:14,minHeight:54,alignItems:'center',justifyContent:'center'},
  primaryText:{fontWeight:'800',fontSize:18,color:'#FFF'},
  hint:{fontSize:16,color:gray,fontWeight:'500',textAlign:'center',writingDirection:'rtl'},
  link:{fontWeight:'800',fontSize:16,color:'#008A3E',textAlign:'center'},
  switcher:{alignItems:'center',justifyContent:'center',minHeight:54,marginTop:6},
  error:{color:'#AC2020',fontSize:14,textAlign:'right',lineHeight:21},
});
