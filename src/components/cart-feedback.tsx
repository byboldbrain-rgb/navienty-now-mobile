import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { measure, measurementEnabled } from '../services/journey';

const reasons = [
  ['delivery','التوصيل غالي'], ['total','الإجمالي عالي'], ['time','وقت التوصيل'],
  ['price','سعر المنتج عالي'], ['minimum','الحد الأدنى عالي'], ['closed','المطعم مقفول'],
  ['missing','ملقتش اللي بدوّر عليه'], ['payment','طريقة الدفع'], ['later','هطلب بعدين'], ['other','سبب تاني'],
] as const;

export function CartFeedback({fee,blocked}:{fee:number|null;blocked?:boolean}) {
  const [visible,show] = useState(false);
  const [expanded,expand] = useState(false);
  const [answer,choose] = useState('');
  useFocusEffect(useCallback(()=>{
    let active=true;
    void measurementEnabled().then(on=>{
      if (!active) return;
      show(on);
      if (on && fee != null && Number.isFinite(fee) && fee >= 0)
        measure('quote',undefined,undefined,fee);
    }).catch(()=>{});
    return ()=>{active=false;};
  },[fee]));
  useFocusEffect(useCallback(()=>{
    if(visible && blocked!==undefined) measure(blocked?'minimum_blocked':'minimum_clear');
  },[visible,blocked]));
  if (!visible) return null;
  return <View style={{marginVertical:12,paddingHorizontal:16}}>
    <Pressable accessibilityRole="button" accessibilityState={{expanded}} hitSlop={6} onPress={()=>expand(!expanded)}>
      <Text style={{textAlign:'right',color:'#28634D',fontSize:14}}>
        {answer ? 'شكرًا لرأيك · تعديل الإجابة' : 'في حاجة موقفاك عن الطلب؟ شاركنا رأيك (اختياري)'}
      </Text>
    </Pressable>
    {expanded && <View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:8,marginTop:12}}>
      {reasons.map(([code,label])=><Pressable key={code} accessibilityRole="button"
        accessibilityState={{selected:answer===code}}
        style={{backgroundColor:answer===code?'#CFF4DC':'#F1F5F3',borderRadius:18,padding:12}}
        onPress={()=>{choose(code);expand(false);measure('feedback',undefined,undefined,undefined,code);}}>
        <Text style={{color:'#164332'}}>{label}</Text>
      </Pressable>)}
    </View>}
  </View>;
}
