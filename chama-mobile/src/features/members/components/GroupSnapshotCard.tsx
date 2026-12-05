import React from 'react';
import { Text } from 'react-native';
import { formatKes } from '../../../components/ui';
import { BalanceHero, StatTray, TrustRing } from '../../../components/kit';
import { useI18n } from '../../../i18n/LanguageContext';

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
  const pct = Math.max(0, Math.min(100, trustScore));
  return (
    <>
      <BalanceHero label={t('compGroupOverview')} right={<TrustRing value={pct} size={64} stroke={6} sublabel={t('compTrustScore')} />}>
        <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: 0.5, marginTop: 4 }}>
          {formatKes(totalBalance)}
        </Text>
      </BalanceHero>
      <StatTray
        stats={[
          { label: t('compMembers'), value: String(memberCount) },
          { label: t('compNextMeeting'), value: nextMeetingDate || t('compNoneSet') },
          { label: t('compOpenPolls'), value: String(openPollsCount) },
        ]}
      />
    </>
  );
}
