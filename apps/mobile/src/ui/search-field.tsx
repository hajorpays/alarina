import { Pressable, TextInput, View, type ViewStyle } from 'react-native';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Text } from '@/ui/primitives';

/** Lowercase, accents removed: "Adébáyọ̀" matches "adebayo". */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** True when every word typed appears in the text. */
export const matches = (text: string, query: string) => {
  const q = fold(query);
  if (!q) return true;
  const t = fold(text);
  return q.split(/\s+/).every((w) => t.includes(w));
};

/** A rounded search bar, like the system one: magnifier, text, and a clear button. Local filtering only. */
export function SearchField({ value, onChange, placeholder = 'Search', style }: { value: string; onChange: (v: string) => void; placeholder?: string; style?: ViewStyle }) {
  const c = useColors();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 42, paddingHorizontal: 12, borderRadius: 14, borderCurve: 'continuous', backgroundColor: c.fill }, style]}>
      <Icon name="search" size={15} color={c.secondaryLabel} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.placeholder}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="never"
        accessibilityLabel={placeholder}
        style={{ flex: 1, height: 42, fontSize: 16, color: c.label }}
      />
      {value ? (
        <Pressable onPress={() => onChange('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search" style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tertiaryLabel }}>
          <Icon name="close" size={8} color={c.background} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** "No one called “Tola”": shown when a search finds nothing. */
export function NoResults({ query }: { query: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 4, paddingVertical: space.xl }}>
      <Icon name="search" size={26} color="#8E8E93" />
      <Text variant="headline" weight="700" align="center">
        Let’s try that again
      </Text>
      <Text variant="footnote" color="secondaryLabel" align="center">
        {`Check the spelling of “${query.trim()}”, or try a first name.`}
      </Text>
    </View>
  );
}
