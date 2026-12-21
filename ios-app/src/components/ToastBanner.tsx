import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { ToastMessage } from '../types';

interface ToastBannerProps {
  toast: ToastMessage | null;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ toast }) => {
  if (!toast) return null;

  return (
    <View style={styles.wrapper} pointerEvents="none">
      <View style={styles.card}>
        <Ionicons
          name={toast.ok ? 'checkmark' : 'alert-circle-outline'}
          size={16}
          color={toast.ok ? COLORS.green : COLORS.red}
        />
        <Text style={styles.text} numberOfLines={2}>
          {toast.text}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 84,
    zIndex: 100,
    alignItems: 'center',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    paddingHorizontal: 13,
    paddingVertical: 10,
    maxWidth: '100%',
  },
  text: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '500',
    flexShrink: 1,
  },
});
