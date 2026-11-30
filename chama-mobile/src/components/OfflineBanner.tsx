import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNetworkState } from 'expo-network';
import { useTheme } from '../theme/useTheme';
import { useI18n } from '../i18n/LanguageContext';

/** Slim offline strip rendered at the top of every Screen. */
export default function OfflineBanner() {
  const network = useNetworkState();
  const { t } = useI18n();
  const { colors } = useTheme();
  // isConnected === false means definitely offline; undefined = still probing.
  if (network.isConnected !== false) return null;
  return (
    <View style={[styles.banner, { backgroundColor: colors.orange }]} accessibilityRole="alert">
      <Text style={styles.text}>{t('offlineNotice')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  text: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
