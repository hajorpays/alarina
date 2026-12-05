import { useState, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MIN_TOUCH, radius, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from './icon';
import { Button, cardShadow, ChoiceRow, haptic, Row, Section, Text } from './primitives';
import { Toggle } from './toggle';

/* ───────────────────────── Switch row ───────────────────────── */

export function ToggleRow({
  label,
  subtitle,
  value,
  onChange,
  disabled,
}: {
  label: string;
  subtitle?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <View style={{ minHeight: 52, paddingHorizontal: space.lg, paddingVertical: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: c.surface }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text color={disabled ? 'tertiaryLabel' : 'label'}>{label}</Text>
        {subtitle ? (
          <Text variant="footnote" color="secondaryLabel">
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Toggle
        value={value}
        disabled={disabled}
        onValueChange={(v) => {
          haptic.tap();
          onChange(v);
        }}
        trackColor={{ true: c.tint }}
        accessibilityLabel={label}
      />
    </View>
  );
}

/* ───────────────────────── Single choice, inline ───────────────────────── */

export function ChoiceSection<T extends string>({
  header,
  footer,
  options,
  value,
  onChange,
  allowNone,
}: {
  header?: string;
  footer?: string;
  options: Record<T, string>;
  value: T | null | undefined;
  onChange: (v: T | null) => void;
  /** Tapping the selected row clears it (for optional questions). */
  allowNone?: boolean;
}) {
  return (
    <Section header={header} footer={footer}>
      {(Object.keys(options) as T[]).map((k) => (
        <ChoiceRow
          key={k}
          title={options[k]}
          selected={value === k}
          onSelect={() => onChange(allowNone && value === k ? null : k)}
        />
      ))}
    </Section>
  );
}

/* ───────────────────────── Picker row + sheet ───────────────────────── */

/**
 * A row showing the current choice; tapping opens a native page sheet with a searchable list —
 * the iOS pattern for long lists (states, ages, people).
 */
export function PickerRow<T extends string>({
  label,
  options,
  value,
  onChange,
  placeholder = 'Choose',
  multiple,
  values,
  onChangeMany,
  searchable,
  noneLabel,
  max,
}: {
  label: string;
  options: Record<T, string>;
  value?: T | null;
  onChange?: (v: T | null) => void;
  placeholder?: string;
  multiple?: boolean;
  values?: T[];
  onChangeMany?: (v: T[]) => void;
  searchable?: boolean;
  /** Adds a first row that clears the choice. */
  noneLabel?: string;
  max?: number;
}) {
  const [open, setOpen] = useState(false);
  const display = multiple
    ? values && values.length
      ? values.length <= 2
        ? values.map((v) => options[v]).join(', ')
        : `${values.length} chosen`
      : (noneLabel ?? placeholder)
    : value
      ? options[value]
      : (noneLabel ?? placeholder);
  return (
    <>
      <Row title={label} value={display} chevron onPress={() => setOpen(true)} />
      <OptionsSheet
        visible={open}
        title={label}
        options={options}
        multiple={multiple}
        selected={multiple ? (values ?? []) : value ? [value] : []}
        searchable={searchable}
        noneLabel={noneLabel}
        max={max}
        onClose={() => setOpen(false)}
        onPick={(picked) => {
          if (multiple) onChangeMany?.(picked);
          else {
            onChange?.(picked[0] ?? null);
            setOpen(false);
          }
        }}
      />
    </>
  );
}

export function OptionsSheet<T extends string>({
  visible,
  title,
  options,
  selected,
  multiple,
  searchable,
  noneLabel,
  max,
  onClose,
  onPick,
}: {
  visible: boolean;
  title: string;
  options: Record<T, string>;
  selected: T[];
  multiple?: boolean;
  searchable?: boolean;
  noneLabel?: string;
  max?: number;
  onClose: () => void;
  onPick: (v: T[]) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const keys = (Object.keys(options) as T[]).filter((k) => options[k].toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (k: T) => {
    if (!multiple) return onPick([k]);
    if (selected.includes(k)) return onPick(selected.filter((s) => s !== k));
    if (max && selected.length >= max) return haptic.warning();
    onPick([...selected, k]);
  };
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.md }}>
          <Text variant="headline" style={{ flex: 1 }} numberOfLines={1}>
            {title}
          </Text>
          <Button kind="plain" size="small" title="Done" onPress={onClose} />
        </View>
        {searchable ? (
          <View style={{ marginHorizontal: space.lg, marginBottom: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, height: 38, borderRadius: radius.md, backgroundColor: c.fill }}>
            <Icon name="search" size={15} color={c.secondaryLabel} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search"
              placeholderTextColor={c.placeholder}
              style={[typeRamp.body, { flex: 1, color: c.label, paddingVertical: 0 }]}
              autoCorrect={false}
              clearButtonMode="while-editing"
            />
          </View>
        ) : null}
        {max && multiple ? (
          <Text variant="footnote" color="secondaryLabel" style={{ marginHorizontal: space.xl, marginBottom: space.sm }}>
            {selected.length} of {max} chosen
          </Text>
        ) : null}
        <FlatList
          data={keys}
          keyExtractor={(k) => k}
          contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            noneLabel && !query ? (
              <View style={{ marginHorizontal: space.lg, marginBottom: space.lg, borderRadius: radius.card, overflow: 'hidden' }}>
                <ChoiceRow title={noneLabel} selected={selected.length === 0} onSelect={() => onPick([])} />
              </View>
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <View
              style={{
                marginHorizontal: space.lg,
                overflow: 'hidden',
                borderTopLeftRadius: index === 0 ? radius.card : 0,
                borderTopRightRadius: index === 0 ? radius.card : 0,
                borderBottomLeftRadius: index === keys.length - 1 ? radius.card : 0,
                borderBottomRightRadius: index === keys.length - 1 ? radius.card : 0,
              }}
            >
              <ChoiceRow title={options[item]} selected={selected.includes(item)} onSelect={() => toggle(item)} />
            </View>
          )}
        />
      </View>
    </Modal>
  );
}

/* ───────────────────────── Chips (multi-select tokens) ───────────────────────── */


export function ChipGroup<T extends string>({
  header,
  footer,
  options,
  values,
  onChange,
  max,
}: {
  header?: string;
  footer?: string;
  options: Record<T, string>;
  values: T[];
  onChange: (v: T[]) => void;
  max?: number;
}) {
  const c = useColors();
  return (
    <View style={{ marginHorizontal: space.lg, marginBottom: space.xxl }}>
      {header ? (
        <Text variant="headline" weight="700" style={{ marginLeft: space.xs, marginBottom: space.md }}>
          {header}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {(Object.keys(options) as T[]).map((k) => {
          const on = values.includes(k);
          return (
            <Pressable
              key={k}
              onPress={() => {
                if (on) return onChange(values.filter((v) => v !== k));
                if (max && values.length >= max) return haptic.warning();
                haptic.tap();
                onChange([...values, k]);
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={({ pressed }) => ({
                minHeight: 42,
                paddingHorizontal: space.lg,
                borderRadius: radius.capsule,
                justifyContent: 'center',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                overflow: 'hidden',
                backgroundColor: on ? c.ink : c.surface,
                borderWidth: on ? 0 : 1.5,
                borderColor: c.separator,
                transform: [{ scale: pressed ? 0.95 : 1 }],
              })}
            >
              <Text variant="subheadline" weight={on ? '700' : '500'} style={{ color: on ? c.onInk : c.label }}>
                {options[k]}
              </Text>
              {on ? <Icon name="check" size={12} color={c.label} weight="bold" /> : null}
            </Pressable>
          );
        })}
      </View>
      {footer ? (
        <Text variant="footnote" color="secondaryLabel" style={{ marginHorizontal: space.lg, marginTop: space.sm }}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

/* ───────────────────────── A grouped "card" of free content ───────────────────────── */

export function Card({ children, padded = true }: { children: ReactNode; padded?: boolean }) {
  const c = useColors();
  return (
    <View style={[cardShadow(c.shadow), { marginHorizontal: space.lg, marginBottom: space.xxl, padding: padded ? space.lg : 0, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, gap: space.md }]}>
      {children}
    </View>
  );
}

/** "How we use this" — the small explanatory footnote under a form (CLAUDE.md §6.5 D). */
export function UsageNote({ children }: { children: string }) {
  const c = useColors();
  return (
    <View style={{ marginHorizontal: space.lg, marginBottom: space.xxl, flexDirection: 'row', gap: space.sm, padding: space.md + 2, borderRadius: radius.md + 4, backgroundColor: c.lilac }}>
      <Icon name="lock" size={14} color={c.plum} />
      <Text variant="footnote" color="secondaryLabel" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

/** The bottom action area of a form screen. */
export function FormActions({ children }: { children: ReactNode }) {
  return <View style={{ paddingHorizontal: space.lg, gap: space.sm, minHeight: MIN_TOUCH }}>{children}</View>;
}
