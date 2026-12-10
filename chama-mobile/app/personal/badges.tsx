import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import PersonalSpaceHeader from '../../src/features/personal/components/PersonalSpaceHeader';
import { Card, Screen, colors, useAppColors, useThemedStyles } from '../../src/components/ui';
import { ThemeTokens } from '../../src/theme/tokens';
import { usePersonalBadges } from '../../src/features/personal/hooks';

const fmt = (n: any, c = 'KES') =>
  `${c} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export default function PersonalBadgesScreen() {
  const styles = useThemedStyles(makeStyles);
  const appColors = useAppColors();
  const badgesQ = usePersonalBadges();
  const data = badgesQ.data;

  return (
    <Screen padBottom={false}>
      <PersonalSpaceHeader title="Badges" subtitle="Your savings achievements" />
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Stats Summary */}
        <Card style={styles.statsCard}>
          <View style={styles.statRow}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{data?.stats?.earnedCount || 0}</Text>
              <Text style={styles.statLabel}>Earned</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{data?.stats?.currentStreak || 0}</Text>
              <Text style={styles.statLabel}>Current Streak</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{data?.stats?.freezeTokens || 0}</Text>
              <Text style={styles.statLabel}>Freeze Tokens</Text>
            </View>
          </View>
        </Card>

        {/* Earned Badges */}
        <Text style={styles.section}>Earned Badges ({data?.stats?.earnedCount || 0})</Text>
        {data?.badges?.length === 0 && (
          <Card style={styles.empty}><Text style={styles.muted}>No badges earned yet. Start saving to unlock achievements!</Text></Card>
        )}
        {data?.badges?.map((badge) => (
          <Card key={badge._id} style={styles.badgeCard}>
            <View style={styles.badgeHead}>
              <View style={styles.badgeIcon}>
                <Ionicons name={badge.icon as any} size={24} color={colors.green} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.badgeName}>{badge.name}</Text>
                <Text style={styles.badgeEarned}>Earned {new Date(badge.earnedAt).toLocaleDateString()}</Text>
              </View>
            </View>
            <Text style={styles.badgeDesc}>{badge.description}</Text>
          </Card>
        ))}

        {/* Available Badges */}
        <Text style={styles.section}>Available Badges</Text>
        {data?.catalog?.filter((c) => !c.earned).map((badge) => (
          <Card key={badge.badgeType} style={[styles.badgeCard, styles.lockedCard]}>
            <View style={styles.badgeHead}>
              <View style={[styles.badgeIcon, styles.lockedIcon]}>
                <Ionicons name={badge.icon as any} size={24} color={appColors.muted} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.badgeName}>{badge.name}</Text>
                <Text style={styles.badgeLocked}>Not earned yet</Text>
              </View>
            </View>
            <Text style={styles.badgeDesc}>{badge.description}</Text>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  muted: { color: c.muted, fontSize: 13 },
  section: { fontSize: 12, fontWeight: '800', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 10 },
  statsCard: { padding: 18, gap: 12 },
  statRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  statItem: { alignItems: 'center' },
  statValue: { fontSize: 24, fontWeight: '900', color: c.ink },
  statLabel: { fontSize: 11, fontWeight: '700', color: c.muted, marginTop: 4 },
  statDivider: { width: 1, height: 30, backgroundColor: c.line },
  empty: { padding: 16 },
  badgeCard: { padding: 14, gap: 8 },
  lockedCard: { opacity: 0.6 },
  badgeHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badgeIcon: {
    width: 48, height: 48, borderRadius: 16, backgroundColor: c.mint,
    alignItems: 'center', justifyContent: 'center',
  },
  lockedIcon: { backgroundColor: c.paper },
  badgeName: { fontSize: 15, fontWeight: '800', color: c.ink },
  badgeEarned: { fontSize: 11, color: colors.green, fontWeight: '700', marginTop: 2 },
  badgeLocked: { fontSize: 11, color: c.muted, fontWeight: '700', marginTop: 2 },
  badgeDesc: { fontSize: 12, color: c.muted, marginTop: 4 },
});
