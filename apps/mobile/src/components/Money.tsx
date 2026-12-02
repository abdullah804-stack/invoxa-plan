import { formatMoney } from '@invoxa/shared';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { fonts, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { CountUp } from './CountUp';

export type MoneySize = 'hero' | 'lg' | 'md' | 'sm';
export type MoneyTone = 'default' | 'muted' | 'inverse' | 'neon' | 'danger';

const SIZES: Record<
  MoneySize,
  { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing: number }
> = {
  hero: typeScale.hero,
  lg: typeScale.money,
  md: typeScale.moneySmall,
  sm: { ...typeScale.bodyStrong, fontFamily: fonts.headingSemibold, letterSpacing: -0.1 },
};

/**
 * Money in Manrope with tabular figures, and the cents at 60% size so the
 * whole units carry the weight. One component means every amount in the app
 * lines up, including while it counts up.
 */
export function Money({
  amount,
  currency,
  size = 'md',
  tone = 'default',
  animate = false,
  language = 'en',
  style,
  numberOfLines = 1,
}: {
  amount: number;
  currency: string;
  size?: MoneySize;
  tone?: MoneyTone;
  animate?: boolean;
  language?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const { colors } = useTheme();
  const scale = SIZES[size];
  const color =
    tone === 'inverse'
      ? colors.onInverse
      : tone === 'muted'
        ? colors.textMuted
        : tone === 'neon'
          ? colors.neonText
          : tone === 'danger'
            ? colors.danger
            : colors.text;

  const render = (value: number) => {
    const whole = formatMoney(value, currency, language);
    const match = /^(.*[.,])(\d{1,2})$/.exec(whole);
    return (
      <Text
        style={[styles.text, scale, { color }, style]}
        numberOfLines={numberOfLines}
        adjustsFontSizeToFit={numberOfLines === 1}
        minimumFontScale={0.7}
      >
        {match ? (
          <>
            {match[1]}
            <Text style={{ fontSize: scale.fontSize * 0.6, letterSpacing: 0 }}>{match[2]}</Text>
          </>
        ) : (
          whole
        )}
      </Text>
    );
  };

  if (!animate) return render(amount);

  return (
    <View accessible accessibilityLabel={formatMoney(amount, currency, language)}>
      <CountUp value={amount}>{render}</CountUp>
    </View>
  );
}

const styles = StyleSheet.create({
  text: {
    fontVariant: ['tabular-nums'],
  },
});
