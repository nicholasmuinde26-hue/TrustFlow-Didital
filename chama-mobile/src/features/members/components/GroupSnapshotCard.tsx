import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, formatKes, Label, Row, themedSheet } from '../../../components/ui';
import { useI18n } from '../../../i18n/LanguageContext';
import { ThemeTokens } from '../../../theme/tokens';

type Props = {
  memberCount: number;
  totalBalance: number;
  nextMeetingDate?: string;
  openPollsCount: number;
  trustScore?: number;
};

export default function GroupSnapshotCard({
  memberCount,
  totalBalance,
  nextMeetingDate,
  openPollsCount,
  trustScore = 98,
}: Props) {
  const { t } = useI18n();
  return (
    <Card style={styles.card}>
      <Row>
        <View>
          <Label style={{ color: '#cfe7d9' }}>{t('compGroupOverview').toUpperCase()}</Label>
          <Text style={styles.balance}>{formatKes(totalBalance)}</Text>
        </View>
        <View style={styles.trustBadge}>
          <Text style={styles.trustLabel}>{t('compTrustScore').toUpperCase()}</Text>
          <Text style={styles.trustVal}>{trustScore}%</Text>
        </View>
      </Row>

      <View style={styles.grid}>
        <View style={styles.gridItem}>
          <Text style={styles.gridLabel}>{t('compMembers').toUpperCase()}</Text>
          <Text style={styles.gridVal}>{memberCount}</Text>
        </View>
        <View style={styles.gridItem}>
          <Text style={styles.gridLabel}>{t('compNextMeeting').toUpperCase()}</Text>
          <Text style={styles.gridVal}>{nextMeetingDate || t('compNoneSet')}</Text>
        </View>
        <View style={styles.gridItem}>
          <Text style={styles.gridLabel}>{t('compOpenPolls').toUpperCase()}</Text>
          <Text style={styles.gridVal}>{openPollsCount}</Text>
        </View>
      </View>
    </Card>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  card: {
    backgroundColor: c.green,
    borderColor: c.green,
    padding: 18,
    borderRadius: 22,
    gap: 14,
  },
  balance: {
    color: c.white,
    fontSize: 26,
    fontWeight: '900',
    marginTop: 2,
  },
  trustBadge: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 14,
    paddingVertical: 6,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  trustLabel: {
    color: '#d4ebd9',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  trustVal: {
    color: c.white,
    fontSize: 16,
    fontWeight: '900',
    marginTop: 2,
  },
  grid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  gridItem: {
    flex: 1,
  },
  gridLabel: {
    color: '#cfe7d9',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  gridVal: {
    color: c.white,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 2,
  },
}));
