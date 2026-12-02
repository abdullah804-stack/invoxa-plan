import type { StyleProp, ViewStyle } from 'react-native';
import { Avatar } from './Avatar';

/**
 * The original monogram, kept for the screens that render a person's initials:
 * it now delegates to Avatar so a client is the same colour everywhere.
 */
export function Monogram({
  name,
  size = 44,
  tone = 'inverse',
  style,
}: {
  name: string;
  size?: number;
  tone?: 'inverse' | 'soft';
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Avatar name={name} size={size} tone={tone === 'inverse' ? 'solid' : 'soft'} style={style} />
  );
}
