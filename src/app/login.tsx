import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthSession } from '../hooks/use-auth-session';
import { supabase } from '../lib/supabase';
import { ensureAppSession } from '../services/anonymous-auth-service';
import { useCustomerStore } from '../store/customer-store';

function egyptPhone(input: string) {
  const digits = input.replace(/[٠-٩]/g, d => String(d.charCodeAt(0)-1632))
    .replace(/[\s()-]/g, '').replace(/^\+?20/, '0');
  return /^01[0125]\d{8}$/.test(digits) ? digits : '';
}

export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ returnTo?: string; storeId?: string }>();
  const auth = useAuthSession();
  const user = auth.status === 'signedIn' ? auth.session.user : null;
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
      if (user) {
        const mobile = egyptPhone(phone);
        if (name.trim().length < 2 || !mobile) {
          setMessage('اكتب اسمك ورقم موبايل مصري صحيح من ١١ رقم');
          return;
        }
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
          body: { email: address, password },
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

  return (
    <SafeAreaView style={s.page}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {!user && <Pressable accessibilityLabel="رجوع" disabled={busy} style={s.back}
            onPress={() => router.canGoBack() ? router.back() : router.replace('/')}>
            <Ionicons name="arrow-back" size={22} color="#18221E" />
          </Pressable>}
          <Image source={require('../assets/images/navienty-now-auth-hero.png')} resizeMode="contain" style={s.hero} />
          {loading ? <ActivityIndicator color="#008749" /> : <View style={s.panel}>
            <Text style={s.heading}>{title}</Text>
            <Text style={s.info}>{failed ? 'تعذّر تحميل بياناتك' : user ? 'هنستخدم اسمك ورقمك للتواصل معاك بخصوص طلباتك' :
              signup ? 'الخطوة ١ من ٢  •  بيانات الدخول' : 'أهلًا بيك في Navienty Now'}</Text>
            {!user ? <>
              <Text style={s.label}>البريد الإلكتروني</Text>
              <TextInput style={s.field} value={email} editable={!busy} onChangeText={setEmail}
                autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={254}
                keyboardType="email-address" placeholder="name@example.com" placeholderTextColor="#808985" />
              <Text style={s.label}>كلمة المرور</Text>
              <View style={{ justifyContent: 'center' }}>
                <TextInput style={[s.field,{paddingRight:52}]} value={password} onChangeText={setPassword}
                  editable={!busy} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false}
                  autoComplete={signup ? 'new-password' : 'current-password'} returnKeyType="done"
                  onSubmitEditing={() => void submit()} />
                <Pressable style={s.eye} accessibilityLabel={visible ? 'إخفاء كلمة المرور' : 'عرض كلمة المرور'}
                  onPress={() => setVisible(!visible)}>
                  <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color="#495A52" />
                </Pressable>
              </View>
              {signup && <Text style={s.info}>٨ حروف أو أرقام على الأقل</Text>}
            </> : !failed && <>
              <Text style={s.label}>الاسم</Text>
              <TextInput style={[s.field,{textAlign:'right'}]} value={name} onChangeText={setName}
                maxLength={80} autoComplete="name" editable={!busy} />
              <Text style={s.label}>رقم الموبايل</Text>
              <TextInput style={s.field} keyboardType="phone-pad" value={phone} onChangeText={setPhone}
                placeholder="01XXXXXXXXX" placeholderTextColor="#808985" autoComplete="tel" maxLength={20} editable={!busy} />
            </>}
            {!!message && <Text accessibilityRole="alert" style={s.error}>{message}</Text>}
            <Pressable accessibilityRole="button" style={s.primary} disabled={busy}
              onPress={() => failed ? retry(attempt+1) : void submit()}>
              {busy ? <ActivityIndicator color="#FFF" /> : <Text style={s.primaryText}>{action}</Text>}
            </Pressable>
            {!user && <Pressable disabled={busy} style={{padding:15}} onPress={() => {
              setSignup(!signup); setMessage(''); setPassword(''); setVisible(false);
            }}><Text style={s.link}>{signup ? 'عندك حساب؟ سجّل دخولك' : 'معندكش حساب؟ أنشئ حساب جديد'}</Text></Pressable>}
            {user && <Pressable disabled={busy} style={{padding:15}} onPress={async () => {
              setBusy(true);
              try {
                const {error} = await supabase.auth.signOut({scope:'local'});
                if (error) throw error;
                await ensureAppSession();
                router.replace('/');
              } catch { setMessage('تعذّر تسجيل الخروج'); } finally { setBusy(false); }
            }}><Text style={s.link}>تسجيل الخروج</Text></Pressable>}
          </View>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: { flex:1, backgroundColor:'#FBF7EF' },
  body: { flexGrow:1, padding:18, width:'100%', maxWidth:520, alignSelf:'center' },
  hero: { width:'100%', height:158, marginBottom:12 },
  back: { width:42, height:42, borderRadius:22, backgroundColor:'white', alignItems:'center', justifyContent:'center', alignSelf:'flex-start' },
  panel: { backgroundColor:'white', borderRadius:24, padding:22 },
  heading: { fontWeight:'800', fontSize:24, textAlign:'right', color:'#17261F' },
  info: { color:'#56645D', fontSize:14, lineHeight:22, marginTop:6, textAlign:'right' },
  label: { fontWeight:'600', color:'#17261F', fontSize:15, marginTop:16, marginBottom:6, textAlign:'right' },
  field: { borderWidth:1, borderColor:'#DCE4DF', borderRadius:14, minHeight:50, padding:12, color:'#17261F', backgroundColor:'#FCFDFC', fontSize:16, writingDirection:'ltr', textAlign:'left' },
  primary: { backgroundColor:'#008D4B', borderRadius:26, minHeight:52, alignItems:'center', justifyContent:'center', marginTop:20 },
  primaryText: { fontWeight:'700', fontSize:17, color:'#FFF' },
  eye: { position:'absolute', right:0, padding:13 },
  link: { color:'#007840', fontWeight:'700', fontSize:15, textAlign:'center' },
  error: { color:'#AC2020', textAlign:'right', marginTop:12, lineHeight:21 },
});
