import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { errorMessage } from '../lib/errors';
import { saveInvoicePdf, shareInvoicePdf } from '../lib/pdf';
import { radius, spacing, typeScale } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { Sheet } from './Sheet';

type Destination = 'whatsapp' | 'gmail' | 'save';

interface SharePanelProps {
  visible: boolean;
  onClose: () => void;
  html: string;
  fileName: string;
  title?: string;
}

/**
 * What "Share" offers on a document page: send the PDF to WhatsApp or Gmail, or
 * save it to a folder on the device.
 *
 * Android only hands a file to a specific app through its own share panel — a
 * share intent needs a content URI in EXTRA_STREAM, which cannot be built from
 * JavaScript — so both app choices open that panel with the PDF attached.
 */
export function SharePanel({
  visible,
  onClose,
  html,
  fileName,
  title = 'Share PDF',
}: SharePanelProps) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState<Destination | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setBusy(null);
      setNotice(null);
    }
  }, [visible]);

  const run = async (destination: Destination, task: () => Promise<string | null>) => {
    setBusy(destination);
    setNotice(null);
    try {
      const message = await task();
      if (message) setNotice(message);
      else onClose();
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const sendTo = (destination: 'whatsapp' | 'gmail', label: string) =>
    void run(destination, async () => {
      await shareInvoicePdf(html, fileName, `Send with ${label}`);
      return null;
    });

  const save = () =>
    void run('save', async () => {
      const saved = await saveInvoicePdf(html, fileName);
      return saved ? `Saved as ${fileName}.` : 'No folder was chosen, so nothing was saved.';
    });

  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <Text style={[styles.hint, { color: colors.textMuted }]}>
        WhatsApp and Gmail open your phone&apos;s share panel with the PDF already attached.
      </Text>

      <Destination
        icon="logo-whatsapp"
        label="WhatsApp"
        hint="Send the PDF in a chat"
        busy={busy === 'whatsapp'}
        disabled={busy !== null}
        onPress={() => sendTo('whatsapp', 'WhatsApp')}
      />
      <Destination
        icon="mail-outline"
        label="Gmail"
        hint="Send the PDF by email"
        busy={busy === 'gmail'}
        disabled={busy !== null}
        onPress={() => sendTo('gmail', 'Gmail')}
      />
      <Destination
        icon="download-outline"
        label="Download as PDF"
        hint="Save the file to this device"
        busy={busy === 'save'}
        disabled={busy !== null}
        onPress={save}
      />

      {notice ? (
        <Text style={[styles.notice, { color: colors.text, borderColor: colors.border }]}>
          {notice}
        </Text>
      ) : null}
    </Sheet>
  );
}

interface DestinationProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint: string;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}

function Destination({ icon, label, hint, busy, disabled, onPress }: DestinationProps) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: disabled && !busy ? 0.55 : pressed ? 0.9 : 1,
        },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.accentSoft }]}>
        {busy ? (
          <ActivityIndicator size="small" color={colors.accent} />
        ) : (
          <Ionicons name={icon} size={20} color={colors.accent} />
        )}
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        <Text style={[styles.rowHint, { color: colors.textMuted }]}>{hint}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hint: {
    ...typeScale.small,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  label: {
    ...typeScale.body,
  },
  rowHint: {
    ...typeScale.small,
  },
  notice: {
    ...typeScale.small,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
});
