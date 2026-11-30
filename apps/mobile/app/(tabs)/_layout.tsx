import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { Easing, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, motion, radius } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeProvider';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * Five destinations only: Invoices and Clients on the left, Home in the middle,
 * Work and Settings on the right. Expenses lives one tap deeper from Work and
 * Home so the bar stays quiet.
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
  { name: 'settings', title: 'Settings', icon: 'options-outline', activeIcon: 'options' },
];

export default function TabsLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 10);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // A long, eased cross-fade with a slight upward drift: tab changes read
        // as a deliberate transition instead of an instant swap.
        animation: 'fade',
        transitionSpec: {
          animation: 'timing',
          config: { duration: motion.screen, easing: Easing.out(Easing.cubic) },
        },
        sceneStyleInterpolator: ({ current }) => ({
          sceneStyle: {
            opacity: current.progress.interpolate({
              inputRange: [-1, 0, 1],
              outputRange: [0, 1, 0],
            }),
            transform: [
              {
                translateY: current.progress.interpolate({
                  inputRange: [-1, 0, 1],
                  outputRange: [-10, 0, 10],
                }),
              },
              {
                scale: current.progress.interpolate({
                  inputRange: [-1, 0, 1],
                  outputRange: [0.985, 1, 0.985],
                }),
              },
            ],
          },
        }),
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 58 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 8,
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
            // The home tab is a raised solid disc, the others are plain glyphs.
            ...(tab.center
              ? {
                  tabBarLabelStyle: {
                    fontFamily: fonts.bodySemibold,
                    fontSize: 10,
                    letterSpacing: 0.2,
                    marginTop: 2,
                  },
                  tabBarIcon: () => (
                    <View
                      style={[
                        styles.centerDisc,
                        { backgroundColor: colors.inverse, borderColor: colors.surface },
                      ]}
                    >
                      <Ionicons name="home" size={19} color={colors.onInverse} />
                    </View>
                  ),
                }
              : {
                  tabBarIcon: ({ color, focused }) => (
                    <Ionicons
                      name={focused ? tab.activeIcon : tab.icon}
                      size={21}
                      color={String(color)}
                    />
                  ),
                }),
          }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  centerDisc: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -14,
    marginBottom: 1,
  },
});
