import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/**
 * A label with one number under it. `inverse` is for the hero card, where the
 * foreground is the inverse surface's text colour.
 */
export function StatTile({
  label,
  value,
  delta,
  inverse = false,
  style,
}: {
  label: string;
  value: string;
  /** A short trend note, e.g. "+12% on last month". */
  delta?: string;
  inverse?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();

  return (
    <View style={[styles.host, style]}>
      <Text
        style={[typeScale.eyebrow, { color: inverse ? colors.inverseMuted : colors.textMuted }]}
      >
        {label}
      </Text>
      <Text
        style={[styles.value, { color: inverse ? colors.onInverse : colors.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {value}
      </Text>
      {delta ? (
        <Text style={[styles.delta, { color: inverse ? colors.inverseMuted : colors.textMuted }]}>
          {delta}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    flex: 1,
    gap: 2,
  },
  value: {
    ...typeScale.moneySmall,
  },
  delta: {
    ...typeScale.small,
    fontSize: 11,
    lineHeight: 14,
  },
});
