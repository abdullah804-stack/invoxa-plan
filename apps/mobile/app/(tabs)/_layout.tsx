import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, motion, radius } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * Five destinations only: Invoices and Clients on the left, Home raised in the
 * middle, Work and More on the right. Everything else is one tap from Home.
 */
const TABS: {
  name: string;
  title: string;
  icon: IconName;
  activeIcon: IconName;
  center?: boolean;
}[] = [
  {
    name: 'invoices',
    title: 'Invoices',
    icon: 'document-text-outline',
    activeIcon: 'document-text',
  },
  { name: 'clients', title: 'Clients', icon: 'people-outline', activeIcon: 'people' },
  { name: 'index', title: 'Home', icon: 'home-outline', activeIcon: 'home', center: true },
  { name: 'work', title: 'Work', icon: 'briefcase-outline', activeIcon: 'briefcase' },
  { name: 'more', title: 'More', icon: 'grid-outline', activeIcon: 'grid' },
];

/**
 * The raised Home button: an accent ring and a slow glow that only breathes
 * while Home is the focused tab, so the bar is calm everywhere else.
 */
function CenterTabIcon({ focused }: { focused: boolean }) {
  const { colors, reduceMotion } = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!focused || reduceMotion) {
      pulse.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: motion.pulse / 2,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: motion.pulse / 2,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [focused, pulse, reduceMotion]);

  return (
    <View style={styles.centerHost}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.halo,
          {
            backgroundColor: colors.neonGlow,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.85] }),
            transform: [
              { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.12] }) },
            ],
          },
        ]}
      />
      <View
        style={[
          styles.centerDisc,
          {
            backgroundColor: focused ? colors.neon : colors.surface,
            borderColor: focused ? colors.neon : colors.border,
          },
        ]}
      >
        <Ionicons name="home" size={19} color={focused ? colors.onNeon : colors.textMuted} />
      </View>
    </View>
  );
}

/** A plain tab glyph with a small accent dot when it is the active one. */
function TabIcon({
  focused,
  icon,
  activeIcon,
}: {
  focused: boolean;
  icon: IconName;
  activeIcon: IconName;
}) {
  const { colors } = useTheme();

  return (
    <View style={styles.tabHost}>
      <Ionicons
        name={focused ? activeIcon : icon}
        size={21}
        color={focused ? colors.neonText : colors.textMuted}
      />
      <View style={[styles.dot, { backgroundColor: focused ? colors.neon : 'transparent' }]} />
    </View>
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 10);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // The first switch to a tab must not pay for its mount, and a tab that
        // is not on screen must not re-render underneath.
        lazy: false,
        freezeOnBlur: true,
        // A plain, calm cross-fade: no drift, no zoom, just one screen quietly
        // replacing the next.
        animation: 'fade',
        transitionSpec: {
          animation: 'timing',
          config: { duration: motion.screen, easing: Easing.inOut(Easing.quad) },
        },
        tabBarActiveTintColor: colors.neonText,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 60 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 6,
          elevation: 0,
        },
        tabBarLabelStyle: {
          fontFamily: fonts.bodySemibold,
          fontSize: 10,
          letterSpacing: 0.2,
        },
        tabBarItemStyle: {
          paddingVertical: 0,
        },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            ...(tab.center
              ? {
                  tabBarLabelStyle: {
                    fontFamily: fonts.bodySemibold,
                    fontSize: 10,
                    letterSpacing: 0.2,
                    marginTop: 2,
                    color: colors.neonText,
                  },
                  tabBarIcon: ({ focused }) => <CenterTabIcon focused={focused} />,
                }
              : {
                  tabBarIcon: ({ focused }) => (
                    <TabIcon focused={focused} icon={tab.icon} activeIcon={tab.activeIcon} />
                  ),
                }),
          }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabHost: {
    alignItems: 'center',
    gap: 3,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: radius.pill,
  },
  centerHost: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -12,
  },
  halo: {
    position: 'absolute',
    width: 46,
    height: 46,
    borderRadius: radius.pill,
  },
  centerDisc: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
