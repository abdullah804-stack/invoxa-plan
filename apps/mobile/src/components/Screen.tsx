import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { Glow } from './Glow';
import { ScreenEntrance } from './Reveal';

export function Screen({
  children,
  style,
  edges = ['top', 'left', 'right'],
  glow = false,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  /** A soft accent glow behind the header. Home and the auth screens use it. */
  glow?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <SafeAreaView
      edges={edges}
      style={[styles.screen, { backgroundColor: colors.background }, style]}
    >
      {glow ? (
        <View pointerEvents="none" style={styles.glow}>
          <Glow size={420} style={{ top: -250, alignSelf: 'center' }} />
        </View>
      ) : null}
      <ScreenEntrance>{children}</ScreenEntrance>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
});
