import { useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  FlatList,
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { radius, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

/** A sliver of the next card shows, so the row reads as swipeable. */
const PEEK = 0.12;
const GAP = spacing.md;

// Native-driver scroll events require VirtualizedList-backed components to be
// wrapped with createAnimatedComponent (a plain FlatList throws at runtime).
const AnimatedFlatList = Animated.createAnimatedComponent(FlatList);

/**
 * One sideways row that snaps card by card, with page dots under it.
 *
 * Every Home block that holds more than one thing uses this: the next card
 * peeks in by about 12%, a swipe moves exactly one card, and the dots follow
 * the finger. It is a plain FlatList, so a vertical drag that starts on a card
 * still scrolls the page. Dots animate on the native driver, and reduced motion
 * shows the active dot without any movement.
 */
export function Carousel({
  pages,
  height,
  accessibilityLabel,
}: {
  pages: ReactNode[];
  /** Height of one card; the dots sit below it. */
  height: number;
  accessibilityLabel?: string;
}) {
  const { colors, reduceMotion } = useTheme();
  const { width } = useWindowDimensions();
  const scrollX = useRef(new Animated.Value(0)).current;
  const [index, setIndex] = useState(0);

  const cardWidth = Math.max(160, Math.round((width - spacing.gutter * 2) * (1 - PEEK)));
  const interval = cardWidth + GAP;

  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
    useNativeDriver: true,
  });

  const onMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / interval);
    setIndex(Math.max(0, Math.min(pages.length - 1, next)));
  };

  if (pages.length === 0) return null;

  return (
    <View>
      <AnimatedFlatList
        data={pages}
        horizontal
        keyExtractor={(_, position) => String(position)}
        renderItem={({ item }) => (
          <View style={{ width: cardWidth, height }}>{item as ReactNode}</View>
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={styles.content}
        snapToInterval={interval}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled
        scrollEventThrottle={16}
        onScroll={onScroll}
        onMomentumScrollEnd={onMomentumScrollEnd}
        accessibilityLabel={accessibilityLabel}
      />

      {pages.length > 1 ? (
        <View
          accessible
          accessibilityLabel={`Page ${index + 1} of ${pages.length}`}
          style={styles.dots}
        >
          {pages.map((_, position) => {
            const inputRange = [
              (position - 1) * interval,
              position * interval,
              (position + 1) * interval,
            ];
            const active = position === index;
            return (
              <Animated.View
                key={position}
                style={[
                  styles.dot,
                  {
                    backgroundColor: colors.neon,
                    opacity: reduceMotion
                      ? active
                        ? 1
                        : 0.22
                      : scrollX.interpolate({
                          inputRange,
                          outputRange: [0.22, 1, 0.22],
                          extrapolate: 'clamp',
                        }),
                    transform: [
                      {
                        scale: reduceMotion
                          ? 1
                          : scrollX.interpolate({
                              inputRange,
                              outputRange: [1, 1.7, 1],
                              extrapolate: 'clamp',
                            }),
                      },
                    ],
                  },
                ]}
              />
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.gutter,
  },
  separator: {
    width: GAP,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 18,
    marginTop: 2,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: radius.pill,
  },
});
