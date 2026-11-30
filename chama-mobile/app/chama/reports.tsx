import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { appAlert } from '@/src/components/DialogHost';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/components/ScreenHeader';
import { Card, colors, Screen, themedSheet } from '../../src/components/ui';
import { useAuth } from '../../src/auth/AuthContext';
import {
  fetchArrearsAgeing,
  fetchCashbook,
  fetchLevyCollection,
  fetchMemberRegister,
  shareReportCsv,
  shareReportPdf,
} from '../../src/features/burial/reports';
import { useI18n } from '../../src/i18n/LanguageContext';
import { I18nKey } from '../../src/constants/i18n';
import { ThemeTokens } from '../../src/theme/tokens';

type ReportDef = {
  id: string;
  titleKey: I18nKey;
  descKey: I18nKey;
  icon: keyof typeof Ionicons.glyphMap;
  filename: string;
  fetch: (workspaceId: string, workspaceName: string) => Promise<any>;
};

const REPORTS: ReportDef[] = [
  {
    id: 'member-register',
    titleKey: 'reportMemberRegister',
    descKey: 'reportMemberRegisterDesc',
    icon: 'people-outline',
    filename: 'member-register.csv',
    fetch: fetchMemberRegister,
  },
  {
    id: 'cashbook',
    titleKey: 'reportCashbook',
    descKey: 'reportCashbookDesc',
    icon: 'book-outline',
    filename: 'contributions-cashbook.csv',
    fetch: fetchCashbook,
  },
  {
    id: 'arrears-ageing',
    titleKey: 'reportArrears',
    descKey: 'reportArrearsDesc',
    icon: 'alarm-outline',
    filename: 'arrears-ageing.csv',
    fetch: fetchArrearsAgeing,
  },
  {
    id: 'levy-collection',
    titleKey: 'reportLevyCollection',
    descKey: 'reportLevyCollectionDesc',
    icon: 'cash-outline',
    filename: 'case-levy-collection.csv',
    fetch: fetchLevyCollection,
  },
];

export default function BurialReportsScreen() {
  const { t } = useI18n();
  const { workspace } = useAuth();
  const workspaceId = workspace?._id || workspace?.id;
  const workspaceName = (workspace as any)?.name || (workspace as any)?.chama_name || 'Chama';
  const [busy, setBusy] = useState<string | null>(null);

  const exportReport = async (report: ReportDef, format: 'pdf' | 'csv') => {
    if (!workspaceId || busy) return;
    const key = `${report.id}:${format}`;
    setBusy(key);
    try {
      const table = await report.fetch(String(workspaceId), workspaceName);
      const ok = format === 'pdf'
        ? await shareReportPdf(table)
        : await shareReportCsv(table, report.filename);
      if (!ok) {
        appAlert(t('actionFailed'), t('exportUnavailable'));
      }
    } catch (e: any) {
      appAlert(t('actionFailed'), e?.response?.data?.message || e?.message || '');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <ScreenHeader title={t('reports')} subtitle={t('reportsSub')} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {REPORTS.map((report) => (
          <Card key={report.id} style={styles.reportCard}>
            <View style={styles.reportTop}>
              <Ionicons name={report.icon} size={22} color={colors.green} />
              <View style={{ flex: 1 }}>
                <Text style={styles.reportTitle}>{t(report.titleKey)}</Text>
                <Text style={styles.reportDesc}>{t(report.descKey)}</Text>
              </View>
            </View>
            <View style={styles.exportRow}>
              <Pressable
                style={[styles.exportBtn, busy === `${report.id}:pdf` && { opacity: 0.6 }]}
                disabled={busy !== null}
                onPress={() => { void exportReport(report, 'pdf'); }}
              >
                <Ionicons name="document-outline" size={15} color={colors.red} />
                <Text style={[styles.exportBtnText, { color: colors.red }]}>
                  {busy === `${report.id}:pdf` ? t('generating') : 'PDF'}
                </Text>
              </Pressable>
              <Pressable
                style={[styles.exportBtn, busy === `${report.id}:csv` && { opacity: 0.6 }]}
                disabled={busy !== null}
                onPress={() => { void exportReport(report, 'csv'); }}
              >
                <Ionicons name="grid-outline" size={15} color={colors.green} />
                <Text style={[styles.exportBtnText, { color: colors.green }]}>
                  {busy === `${report.id}:csv` ? t('generating') : 'Excel'}
                </Text>
              </Pressable>
            </View>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  reportCard: { gap: 12 },
  reportTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  reportTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
  reportDesc: { fontSize: 12, color: c.muted, marginTop: 3, lineHeight: 17 },
  exportRow: { flexDirection: 'row', gap: 10 },
  exportBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 12,
    paddingVertical: 11,
  },
  exportBtnText: { fontSize: 13, fontWeight: '800' },
}));
