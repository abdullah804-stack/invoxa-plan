import { formatMoney } from '@invoxa/shared';
import { Ionicons } from '@expo/vector-icons';
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import type { DocumentRecord } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { Money } from '../../components/Money';
import { PressableScale } from '../../components/PressableScale';
import { StatusPill } from '../../components/StatusPill';
import { fonts, hexToRgba, mixWith, radius, spacing, typeScale } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { daysBetween, daysPhrase, shortDate } from './dates';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Width of the next card that peeks in beside the focused one. */
const PEEK = 40;
const GAP = spacing.md;
/**
 * Every carousel card is this tall. It is set explicitly on the slide, the
 * card and the list, because a horizontal FlatList inside a vertical
 * ScrollView, and a flexed card below a Pressable, both fall back to their
 * content height instead of the height the slide is given.
 */
const CARD_HEIGHT = 258;

// Native-driver scroll events need a VirtualizedList-backed component wrapped
// in createAnimatedComponent; a plain FlatList throws at runtime.
const AnimatedFlatList = Animated.createAnimatedComponent(FlatList<InvoicePage>);

/** Same hues as Avatar, so a card's tint is literally that client's colour. */
const HUES = ['#27E8C8', '#3B8BFF', '#B6F23A', '#9B7BFF', '#F0A868', '#F07A90'];

function hueFor(name: string): string {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 100000;
  }
  return HUES[hash % HUES.length] as string;
}

/** The order Home reads in: chase money first, then send, then show what is done. */
function rankOf(document: DocumentRecord): number {
  switch (document.shownStatus) {
    case 'overdue':
      return 0;
    case 'sent':
    case 'partial':
      return 1;
    case 'draft':
      return 2;
    case 'paid':
      return 3;
    default:
      return 4;
  }
}

function orderDocuments(documents: DocumentRecord[]): DocumentRecord[] {
  return [...documents].sort((a, b) => {
    const rank = rankOf(a) - rankOf(b);
    if (rank !== 0) return rank;
    if (rankOf(a) <= 1) return (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31');
    return 0;
  });
}

/** Drafts that repeat an earlier draft's client and total, flagged, never deleted. */
function duplicateIdsIn(documents: DocumentRecord[]): Set<string> {
  const seen = new Set<string>();
  const flagged = new Set<string>();
  for (const document of documents) {
    if (document.status !== 'draft' || !document.clientName) continue;
    const key = `${document.clientName}|${document.currency}|${document.totals.total}`;
    if (seen.has(key)) flagged.add(document.id);
    else seen.add(key);
  }
  return flagged;
}

interface InvoiceCardProps {
  document: DocumentRecord;
  today: string | null;
  language: string;
  canRemind: boolean;
  duplicate: boolean;
  /** Fills a fixed-height carousel slide; stacked cards size to their content. */
  fill: boolean;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onRemind: (document: DocumentRecord) => void;
  onReceipt: (id: string) => void;
}

/**
 * One wide invoice card: who and what state, the amount, when it is due, what
 * is on it, and one action that matches where the invoice actually stands. The
 * surface carries a trace of the client's avatar colour, so cards stay personal
 * without leaving the dark theme.
 */
const InvoiceCard = memo(function InvoiceCard({
  document,
  today,
  language,
  canRemind,
  duplicate,
  fill,
  onOpen,
  onEdit,
  onRemind,
  onReceipt,
}: InvoiceCardProps) {
  const { colors, theme } = useTheme();
  const hue = hueFor(document.clientName ?? 'No client');
  const tint = mixWith(hue, colors.surface, theme === 'dark' ? 0.9 : 0.94);
  const border = hexToRgba(hue, theme === 'dark' ? 0.22 : 0.16);

  const status = document.shownStatus;
  const total = document.totals.total;
  const paid = document.totals.paid;
  const balance = document.totals.balance;
  const partial = paid > 0 && balance > 0 && total > 0;
  const progress = total > 0 ? Math.max(0, Math.min(1, paid / total)) : 0;

  const days = today && document.dueDate ? daysBetween(today, document.dueDate) : null;
  const overdue =
    status === 'overdue' ||
    (days !== null && days < 0 && status !== 'paid' && status !== 'draft' && status !== 'void');
  const dueText =
    days !== null
      ? daysPhrase(days)
      : document.dueDate
        ? `Due ${shortDate(document.dueDate)}`
        : null;

  const firstItem = document.items[0]?.description?.trim();
  const extraItems = Math.max(0, document.items.length - 1);

  const action: { label: string; icon: IconName; run: () => void } | null = (() => {
    switch (status) {
      case 'draft':
        return { label: 'Edit & send', icon: 'create-outline', run: () => onEdit(document.id) };
      case 'overdue':
        return canRemind
          ? { label: 'Remind now', icon: 'notifications-outline', run: () => onRemind(document) }
          : { label: 'View invoice', icon: 'open-outline', run: () => onOpen(document.id) };
      case 'sent':
      case 'partial':
        return canRemind
          ? { label: 'Send reminder', icon: 'send-outline', run: () => onRemind(document) }
          : { label: 'View invoice', icon: 'open-outline', run: () => onOpen(document.id) };
      case 'paid':
        return {
          label: 'View receipt',
          icon: 'receipt-outline',
          run: () => onReceipt(document.id),
        };
      default:
        return null;
    }
  })();

  return (
    <PressableScale
      onPress={() => onOpen(document.id)}
      scaleTo={0.99}
      accessibilityRole="button"
      accessibilityLabel={`${document.clientName ?? 'No client'}, ${formatMoney(total, document.currency, language)}, ${status}${dueText ? `, ${dueText}` : ''}`}
      style={fill ? styles.hostFill : styles.hostAuto}
    >
      <View
        style={[
          styles.card,
          fill ? styles.cardFill : null,
          { backgroundColor: tint, borderColor: border },
        ]}
      >
        <View style={styles.top}>
          <Avatar name={document.clientName ?? 'No client'} size={30} />
          <Text
            style={[styles.client, { color: document.clientName ? colors.text : colors.textMuted }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {document.clientName ?? 'No client yet'}
          </Text>
          <StatusPill status={status} />
        </View>

        <View style={styles.amountBlock}>
          <Money
            amount={total}
            currency={document.currency}
            size="md"
            language={language}
            numberOfLines={1}
          />
          {partial ? (
            <Text style={[styles.balance, { color: colors.textMuted }]} numberOfLines={1}>
              {formatMoney(balance, document.currency, language)} still due
            </Text>
          ) : null}
        </View>

        <View style={styles.metaBlock}>
          <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
            {document.number ?? 'No number'}
            {document.issueDate ? ` · ${shortDate(document.issueDate)}` : ''}
          </Text>
          {dueText ? (
            <Text
              style={[styles.due, { color: overdue ? colors.danger : colors.textMuted }]}
              numberOfLines={1}
            >
              {dueText}
            </Text>
          ) : null}
          {firstItem ? (
            <Text style={[styles.items, { color: colors.textMuted }]} numberOfLines={1}>
              {firstItem}
              {extraItems > 0 ? ` +${extraItems} more` : ''}
            </Text>
          ) : null}
          {duplicate ? (
            <Text style={[styles.flag, { color: colors.warning }]} numberOfLines={1}>
              Possible duplicate draft
            </Text>
          ) : null}
        </View>

        <View style={styles.footer}>
          {partial ? (
            <View
              style={[styles.track, { backgroundColor: colors.surfaceMuted }]}
              accessible
              accessibilityLabel={`${Math.round(progress * 100)}% paid`}
            >
              <View
                style={[
                  styles.fill,
                  { width: `${Math.round(progress * 100)}%`, backgroundColor: colors.neon },
                ]}
              />
            </View>
          ) : null}

          {action ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${action.label} ${document.number ?? 'draft'}`}
              onPress={action.run}
              style={({ pressed }) => [
                styles.action,
                {
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Ionicons name={action.icon} size={14} color={colors.neonText} />
              <Text style={[styles.actionText, { color: colors.neonText }]} numberOfLines={1}>
                {action.label}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </PressableScale>
  );
});

interface InvoicePage {
  key: string;
  node: ReactNode;
}

/**
 * A sideways row of invoice cards: one card at a time with a slice of the next
 * showing, snapping card by card, with page dots underneath. It advances every
 * five seconds on its own, stops while a finger is on it, and never advances
 * when the phone asks for reduced motion. A horizontal drag stays horizontal,
 * so the page still scrolls vertically through a card.
 */
function InvoiceCarousel({
  pages,
  cardWidth,
  accessibilityLabel,
}: {
  pages: InvoicePage[];
  cardWidth: number;
  accessibilityLabel: string;
}) {
  const { colors, reduceMotion } = useTheme();
  const scrollX = useRef(new Animated.Value(0)).current;
  const listRef = useRef<FlatList<InvoicePage>>(null);
  const indexRef = useRef(0);
  const paused = useRef(false);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [index, setIndex] = useState(0);

  const interval = cardWidth + GAP;

  useEffect(() => {
    if (reduceMotion || pages.length < 2) return;
    const timer = setInterval(() => {
      if (paused.current) return;
      const next = (indexRef.current + 1) % pages.length;
      indexRef.current = next;
      setIndex(next);
      listRef.current?.scrollToOffset({ offset: next * interval, animated: true });
    }, 5000);
    return () => clearInterval(timer);
  }, [interval, pages.length, reduceMotion]);

  useEffect(
    () => () => {
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    },
    [],
  );

  const pause = () => {
    paused.current = true;
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
  };

  const resumeSoon = () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => {
      paused.current = false;
    }, 2500);
  };

  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
    useNativeDriver: true,
  });

  const onMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / interval);
    const clamped = Math.max(0, Math.min(pages.length - 1, next));
    indexRef.current = clamped;
    setIndex(clamped);
    paused.current = false;
  };

  return (
    <View>
      <AnimatedFlatList
        ref={listRef}
        data={pages}
        horizontal
        keyExtractor={(page) => page.key}
        renderItem={({ item }) => (
          <View style={{ width: cardWidth, height: CARD_HEIGHT }}>{item.node}</View>
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        style={styles.list}
        contentContainerStyle={styles.track_content}
        snapToInterval={interval}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled
        directionalLockEnabled
        scrollEventThrottle={16}
        onScroll={onScroll}
        onScrollBeginDrag={pause}
        onScrollEndDrag={resumeSoon}
        onMomentumScrollBegin={pause}
        onTouchStart={pause}
        onMomentumScrollEnd={onMomentumScrollEnd}
        accessibilityLabel={accessibilityLabel}
      />

      {pages.length > 1 ? (
        <View
          accessible
          accessibilityLabel={`Page ${index + 1} of ${pages.length}`}
          style={styles.dots}
        >
          {pages.map((page, position) => {
            const inputRange = [
              (position - 1) * interval,
              position * interval,
              (position + 1) * interval,
            ];
            const active = position === index;
            return (
              <Animated.View
                key={page.key}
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

/** The last slide: the way to the full list, in the same shape as a card. */
function ViewAllCard({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();

  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel="View all invoices"
      style={styles.hostFill}
    >
      <View
        style={[
          styles.viewAllCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={[styles.viewAllIcon, { backgroundColor: colors.neonSoft }]}>
          <Ionicons name="albums-outline" size={20} color={colors.neonText} />
        </View>
        <Text style={[styles.viewAllTitle, { color: colors.text }]}>View all invoices</Text>
        <Text style={[styles.viewAllMeta, { color: colors.textMuted }]}>
          Every draft, sent and paid invoice
        </Text>
      </View>
    </PressableScale>
  );
}

/**
 * Recent invoices on Home. One or two stay stacked full width; three or more
 * become a snapping carousel, capped at eight cards with a way through to the
 * full list. Nothing is shown when there are no invoices.
 */
export function RecentInvoices({
  documents,
  today,
  language,
  canRemind,
  onOpen,
  onEdit,
  onRemind,
  onReceipt,
  onViewAll,
}: {
  documents: DocumentRecord[];
  today: string | null;
  language: string;
  canRemind: boolean;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onRemind: (document: DocumentRecord) => void;
  onReceipt: (id: string) => void;
  onViewAll: () => void;
}) {
  const { width } = useWindowDimensions();
  const ordered = useMemo(() => orderDocuments(documents), [documents]);
  const duplicates = useMemo(() => duplicateIdsIn(ordered), [ordered]);

  const cards = useMemo<InvoicePage[]>(
    () =>
      ordered.slice(0, 8).map((document) => ({
        key: document.id,
        node: (
          <InvoiceCard
            document={document}
            today={today}
            language={language}
            canRemind={canRemind}
            duplicate={duplicates.has(document.id)}
            fill
            onOpen={onOpen}
            onEdit={onEdit}
            onRemind={onRemind}
            onReceipt={onReceipt}
          />
        ),
      })),
    [ordered, today, language, canRemind, duplicates, onOpen, onEdit, onRemind, onReceipt],
  );

  if (ordered.length === 0) return null;

  if (ordered.length <= 2) {
    return (
      <View style={styles.stack}>
        {ordered.map((document) => (
          <InvoiceCard
            key={document.id}
            document={document}
            today={today}
            language={language}
            canRemind={canRemind}
            duplicate={duplicates.has(document.id)}
            fill={false}
            onOpen={onOpen}
            onEdit={onEdit}
            onRemind={onRemind}
            onReceipt={onReceipt}
          />
        ))}
      </View>
    );
  }

  const pages =
    ordered.length > 8
      ? [...cards, { key: 'view-all', node: <ViewAllCard onPress={onViewAll} /> }]
      : cards;
  const cardWidth = Math.max(200, Math.round(width - spacing.gutter * 2 - PEEK));

  return (
    <InvoiceCarousel
      pages={pages}
      cardWidth={cardWidth}
      accessibilityLabel="Recent invoices, swipe for more"
    />
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.sm,
  },
  hostFill: {
    height: CARD_HEIGHT,
    minWidth: 0,
  },
  hostAuto: {
    minWidth: 0,
  },
  card: {
    borderWidth: 1,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.sm,
    overflow: 'hidden',
  },
  cardFill: {
    height: CARD_HEIGHT,
  },
  list: {
    height: CARD_HEIGHT,
    flexGrow: 0,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 24,
  },
  client: {
    ...typeScale.bodyStrong,
    flex: 1,
    minWidth: 0,
  },
  amountBlock: {
    gap: 2,
    marginTop: 2,
  },
  balance: {
    ...typeScale.tiny,
    fontFamily: fonts.body,
    letterSpacing: 0.2,
  },
  metaBlock: {
    gap: 2,
  },
  meta: {
    ...typeScale.tiny,
    fontFamily: fonts.body,
    lineHeight: 16,
  },
  due: {
    ...typeScale.tiny,
    fontFamily: fonts.bodySemibold,
    lineHeight: 16,
  },
  items: {
    ...typeScale.tiny,
    fontFamily: fonts.body,
    lineHeight: 16,
  },
  flag: {
    ...typeScale.tiny,
    fontFamily: fonts.body,
    lineHeight: 16,
  },
  footer: {
    marginTop: 'auto',
    gap: spacing.sm,
  },
  track: {
    height: 3,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: 3,
    borderRadius: radius.pill,
  },
  action: {
    alignSelf: 'flex-start',
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  actionText: {
    ...typeScale.tiny,
    fontFamily: fonts.bodySemibold,
    letterSpacing: 0.2,
  },
  separator: {
    width: GAP,
  },
  track_content: {
    // The section already sits inside the page gutter, so the first card lines
    // up with its title. The extra peek on the right lets the last card snap
    // fully into place.
    paddingRight: spacing.gutter + PEEK,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 18,
    marginTop: 6,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: radius.pill,
  },
  viewAllCard: {
    height: CARD_HEIGHT,
    borderWidth: 1,
    borderRadius: radius.card,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
  },
  viewAllIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  viewAllTitle: {
    ...typeScale.section,
    fontSize: 17,
  },
  viewAllMeta: {
    ...typeScale.small,
    textAlign: 'center',
  },
});
