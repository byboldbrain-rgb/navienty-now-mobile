import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { groupPicks, type OptionGroup } from '../domain/product-options';

export function ProductOptionGroups({ groups, ids, onToggle, currency }: {
  groups: OptionGroup[];
  ids: string[];
  onToggle: (group: OptionGroup, id: string) => void;
  currency: string;
}) {
  return <View>{groups.map((group, index) => {
    const count = groupPicks(group, ids).length;
    const single = group.type === 'single';
    const hint = group.hint ?? (group.min === group.max ? 'اختر ' + group.max :
      group.min ? 'اختر من ' + group.min + ' إلى ' + group.max : 'اختر حتى ' + group.max);
    const badge = group.badge ?? (group.min ? 'مطلوب' : 'اختياري');
    return <View key={index} style={{ marginTop: 24 }}>
      <View style={s.row}>
        <Text style={s.title}>{group.title}</Text>
        {!!badge && <Text style={s.badge}>{badge}</Text>}
      </View>
      <Text style={s.hint}>{count && count >= group.min ? group.done ?? 'تم' : hint}</Text>
      {group.options.map(option => {
        const checked = ids.includes(option.id);
        const disabled = !single && !checked && count >= group.max;
        return <Pressable key={option.id} disabled={disabled}
          accessibilityRole={single ? 'radio' : 'checkbox'} accessibilityState={{ checked, disabled }}
          onPress={() => onToggle(group, option.id)}
          style={[s.row, s.choice, disabled && { opacity: 0.45 }]}>
          <View style={s.copy}>
            <Text style={s.name}>{option.label}</Text>
            {!!option.tag && <Text style={s.tag}>{option.tag}</Text>}
          </View>
          {!!option.extra && <Text style={s.price}>+{option.extra} {currency}</Text>}
          <Ionicons name={single ? (checked ? 'radio-button-on' : 'radio-button-off') :
            (checked ? 'checkbox' : 'square-outline')} size={25} color={checked ? '#202020' : '#B6B6B6'} />
        </Pressable>;
      })}
    </View>;
  })}</View>;
}

const s = StyleSheet.create({
  row: { direction: 'ltr', flexDirection: 'row-reverse', gap: 10, alignItems: 'center' },
  title: { flex: 1, textAlign: 'right', fontSize: 18, color: '#202020', fontWeight: '800' },
  badge: { backgroundColor: '#242424', color: 'white', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, fontSize: 12 },
  hint: { textAlign: 'right', marginTop: 5, color: '#555', fontSize: 14 },
  choice: { minHeight: 54, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#eee' },
  copy: { flex: 1, alignItems: 'flex-end', gap: 5 },
  name: { textAlign: 'right', fontSize: 16, color: '#202020', fontWeight: '600' },
  tag: { backgroundColor: '#FFF0E2', color: '#AD4900', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, fontSize: 12 },
  price: { writingDirection: 'ltr', color: '#666', fontSize: 14 },
});
