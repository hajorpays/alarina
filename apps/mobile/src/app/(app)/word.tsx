import { View } from 'react-native';
import { useColors } from '@/theme/use-theme';

/**
 * The widget's "Today's word" button opens alarina://word. The word itself is shown by
 * WordOfTheDay (mounted at the root), which then moves on to Discover; this is only the blank
 * moment in between.
 */
export default function Word() {
  const c = useColors();
  return <View style={{ flex: 1, backgroundColor: c.background }} />;
}
