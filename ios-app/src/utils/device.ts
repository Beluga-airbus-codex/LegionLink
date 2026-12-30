import { Dimensions, Platform } from 'react-native';

export interface IslandLayoutMetrics {
  hasDynamicIsland: boolean;
  isIPhoneAir: boolean;
  isCompactPhone: boolean;
  islandTop: number;
  islandMinWidth: number;
  islandHeight: number;
  contentTopPadding: number;
}

/**
 * Computes exact layout metrics for iPhone Air (6.5"/6.6" 420x912pt @3x, top inset ~59-62pt),
 * iPhone 14 Pro / 15 / 16 / 17 Dynamic Island models, and standard notch/Android displays.
 */
export function getIslandLayoutMetrics(topInset: number): IslandLayoutMetrics {
  const { width, height } = Dimensions.get('window');
  const isIOS = Platform.OS === 'ios';

  // Dynamic Island devices report top safe area inset >= 54pt (59pt on 14 Pro/15/16, 62pt on 16 Pro / iPhone Air)
  const hasDynamicIsland = isIOS && topInset >= 54;
  // iPhone Air: tall ultra-thin 6.5"-6.6" form factor (~414-430pt wide, ~896-932pt tall) with Dynamic Island
  const isIPhoneAir = hasDynamicIsland && width >= 402 && height >= 874;
  const isCompactPhone = width <= 375;

  // Align the interactive pill seamlessly around the physical cutout on iPhone Air / Dynamic Island iPhones
  const islandTop = hasDynamicIsland ? Math.max(10, topInset - 48) : Math.max(8, topInset + 4);
  const islandHeight = hasDynamicIsland ? 37 : 34;
  const islandMinWidth = hasDynamicIsland ? 214 : 200;
  const contentTopPadding = hasDynamicIsland ? topInset + 8 : topInset + 44;

  return {
    hasDynamicIsland,
    isIPhoneAir,
    isCompactPhone,
    islandTop,
    islandMinWidth,
    islandHeight,
    contentTopPadding,
  };
}
