import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, View } from 'react-native';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Row, Text } from './primitives';
import { WebDateInput } from './web-date-input';

/** "YYYY-MM-DD" ⇄ a local Date at noon (noon avoids time-zone day shifts). */
export const toIsoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromIsoDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1, 12);
};

/**
 * A date row: the iOS compact date picker inline (as in Calendar and Contacts), and the system
 * date dialog on Android.
 */
export function DateRow({
  label,
  value,
  onChange,
  maximumDate,
  minimumDate,
}: {
  label: string;
  value: string | null;
  onChange: (iso: string) => void;
  maximumDate?: Date;
  minimumDate?: Date;
}) {
  const c = useColors();
  const date = value ? fromIsoDate(value) : (maximumDate ?? new Date());

  if (Platform.OS === 'web') {
    return (
      <View style={{ minHeight: 52, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface }}>
        <Text style={{ flex: 1 }}>{label}</Text>
        <WebDateInput label={label} value={value} onChange={onChange} minimumDate={minimumDate} maximumDate={maximumDate} />
      </View>
    );
  }
  if (Platform.OS === 'ios') {
    return (
      <View style={{ minHeight: 52, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface }}>
        <Text style={{ flex: 1 }}>{label}</Text>
        <DateTimePicker
          value={date}
          mode="date"
          display="compact"
          accentColor={c.tint}
          maximumDate={maximumDate}
          minimumDate={minimumDate}
          onChange={(_, d) => d && onChange(toIsoDate(d))}
        />
      </View>
    );
  }
  return (
    <Row
      title={label}
      value={value ? fromIsoDate(value).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Choose'}
      chevron
      onPress={() =>
        DateTimePickerAndroid.open({
          value: date,
          mode: 'date',
          maximumDate,
          minimumDate,
          onChange: (e, d) => {
            if (e.type === 'set' && d) onChange(toIsoDate(d));
          },
        })
      }
    />
  );
}
