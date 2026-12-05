import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from '@/src/settings/haptics';
import api, { unwrap } from '../src/api/client';
import ScreenHeader from '../src/components/ScreenHeader';
import { ListGroup, ListRow, SectionHeader, StatusPill } from '../src/components/kit';
import { Card, Screen, themedSheet } from '../src/components/ui';
import { useI18n } from '../src/i18n/LanguageContext';
import { appAlert, appConfirm } from '../src/components/DialogHost';
import { ThemeTokens } from '../src/theme/tokens';

type Device = {
  _id: string;
  deviceId: string;
  platform?: string;
  label?: string;
  lastSeenAt?: string;
  createdAt?: string;
  revokedAt?: string | null;
};

function deviceName(d: Device): string {
  if (d.label) return d.label;
  const p = String(d.platform || '').toLowerCase();
  if (p.includes('ios') || p.includes('iphone') || p.includes('ipad')) return 'iPhone / iPad';
  if (p.includes('android')) return 'Android device';
  return d.deviceId ? `Device ${String(d.deviceId).slice(0, 8)}` : 'Unknown device';
}

function lastSeen(d: Device): string {
  const raw = d.lastSeenAt || d.createdAt;
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Active now';
  if (mins < 60) return `Active ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Active ${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `Active ${days}d ago`;
  return `Active ${date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export default function DevicesScreen() {
  const { t } = useI18n();
  const qc = useQueryClient();

  const devicesQuery = useQuery<Device[]>({
    queryKey: ['auth-devices'],
    queryFn: async () => {
      const data = await unwrap<any>(await api.get('/auth/devices'));
      return Array.isArray(data) ? data : (data?.devices || []);
    },
    staleTime: 30_000,
  });

  const revoke = useMutation({
    mutationFn: async (deviceId: string) => {
      await api.delete(`/auth/devices/${encodeURIComponent(deviceId)}`);
    },
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void qc.invalidateQueries({ queryKey: ['auth-devices'] });
    },
    onError: (e: any) => {
      appAlert(t('profErrTitle'), e?.response?.data?.message || t('tryAgain'));
    },
  });

  const devices = devicesQuery.data || [];
  const active = devices.filter((d) => !d.revokedAt);
  const revoked = devices.filter((d) => d.revokedAt);

  const confirmRevoke = async (d: Device) => {
    const ok = await appConfirm(
      t('devRevokeTitle'),
      t('devRevokeMsg', { name: deviceName(d) }),
      { confirmText: t('devRevokeYes'), cancelText: t('cancel'), danger: true }
    );
    if (!ok) return;
    revoke.mutate(String(d.deviceId));
  };

  return (
    <Screen>
      <ScreenHeader title={t('devTitle')} subtitle={t('devSubtitle')} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {devicesQuery.isLoading ? (
          <Card style={styles.card}><Text style={styles.muted}>{t('loadingContributions')}</Text></Card>
        ) : devicesQuery.isError ? (
          <Card style={styles.card}>
            <Text style={styles.muted}>{t('tryAgain')}</Text>
          </Card>
        ) : devices.length === 0 ? (
          <Card style={styles.card}>
            <Text style={styles.muted}>{t('devEmpty')}</Text>
          </Card>
        ) : (
          <>
            {active.length > 0 ? (
              <>
                <SectionHeader title={t('devActive')} />
                <ListGroup>
                  {active.map((d) => (
                    <ListRow
                      key={String(d._id)}
                      icon="phone-portrait-outline"
                      tone="green"
                      title={deviceName(d)}
                      subtitle={`${String(d.platform || 'device')} · ${lastSeen(d)}`}
                      trailing={
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <StatusPill label={t('devActivePill')} tone="green" />
                        </View>
                      }
                      onPress={() => { void confirmRevoke(d); }}
                    />
                  ))}
                </ListGroup>
                <Text style={styles.hint}>{t('devRevokeHint')}</Text>
              </>
            ) : null}

            {revoked.length > 0 ? (
              <>
                <SectionHeader title={t('devRevoked')} />
                <ListGroup>
                  {revoked.map((d) => (
                    <ListRow
                      key={String(d._id)}
                      icon="phone-portrait-outline"
                      tone="red"
                      title={deviceName(d)}
                      subtitle={lastSeen(d)}
                      trailing={<StatusPill label={t('devRevokedPill')} tone="red" />}
                    />
                  ))}
                </ListGroup>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 10, paddingBottom: 30 },
  card: { padding: 18, alignItems: 'center' },
  muted: { color: c.muted, fontSize: 14 },
  hint: { color: c.muted, fontSize: 12, paddingHorizontal: 6, marginTop: 2 },
}));
