import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * A small square badge that gives every page and row the same iconography.
 * `inverse` flips it to a solid block for hero surfaces.
 */
export function IconTile({
  name,
  size = 40,
  inverse = false,
  style,
}: {
  name: IconName;
  size?: number;
  inverse?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: radius.md,
          backgroundColor: inverse ? colors.onInverse : colors.accentSoft,
          borderColor: inverse ? 'transparent' : colors.border,
        },
        style,
      ]}
    >
      <Ionicons
        name={name}
        size={Math.round(size * 0.46)}
        color={inverse ? colors.inverse : colors.text}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
