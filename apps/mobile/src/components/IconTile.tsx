import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * A small round badge that gives every page and row the same iconography, in
 * the soft accent tint. `inverse` flips it to a solid block for hero surfaces.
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
          borderRadius: radius.pill,
          backgroundColor: inverse ? colors.onInverse : colors.neonSoft,
          borderColor: inverse ? 'transparent' : colors.border,
        },
        style,
      ]}
    >
      <Ionicons
        name={name}
        size={Math.round(size * 0.46)}
        color={inverse ? colors.inverse : colors.neonText}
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
