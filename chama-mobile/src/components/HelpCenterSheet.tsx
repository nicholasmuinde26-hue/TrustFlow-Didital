import React, { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppColors, useThemedStyles } from './ui';
import { ThemeTokens } from '../theme/tokens';
import { useI18n } from '../i18n/LanguageContext';

type Props = {
  visible: boolean;
  onClose: () => void;
  onOpenContact?: () => void;
};

type FAQItem = {
  id: string;
  category: 'contributions' | 'loans' | 'security' | 'meetings' | 'general';
  qEn: string;
  qSw: string;
  aEn: string;
  aSw: string;
};

const FAQS: FAQItem[] = [
  {
    id: 'mpesa-contrib',
    category: 'contributions',
    qEn: 'How do I make a contribution with M-Pesa?',
    qSw: 'Ninawezaje kutoa mchango kwa M-Pesa?',
    aEn: 'From Home or the Money tab, tap "Contribute with M-Pesa". Enter your desired amount, verify your phone number, and tap Proceed. An M-Pesa prompt will pop up on your phone asking for your PIN to complete the payment.',
    aSw: 'Kutoka Nyumbani au kichupo cha Pesa, gusa "Changia kwa M-Pesa". Weka kiasi unachotaka, thibitisha nambari yako ya simu, na ubonyeze Endelea. Ombi la M-Pesa litatokea kwenye simu yako kukuuliza PIN yako ili kukamilisha malipo.',
  },
  {
    id: 'stk-missing',
    category: 'contributions',
    qEn: 'What should I do if the M-Pesa STK prompt does not appear?',
    qSw: 'Nifanye nini ikiwa ombi la M-Pesa halitokei kwenye simu yangu?',
    aEn: 'Ensure your phone is unlocked, has active mobile network coverage, and is not on Airplane mode. If the prompt does not appear within 30 seconds, tap Retry. You can also contact support if the issue persists.',
    aSw: 'Hakikisha simu yako imefunguliwa, ina mtandao mzuri, na haipo kwenye hali ya ndege. Ikiwa ombi halitokei ndani ya sekunde 30, gusa Jaribu Tena. Unaweza pia kuwasiliana na dawati la msaada likiendelea.',
  },
  {
    id: 'receipts',
    category: 'contributions',
    qEn: 'Where can I view or download my payment receipts?',
    qSw: 'Ninaweza wapi kuona au kupakua risiti za malipo yangu?',
    aEn: 'In the Me tab under "My records", tap "My statements". Select any transaction to open the receipt viewer, where you can share or download a PDF statement with tamper-evident proof.',
    aSw: 'Kwenye kichupo cha Mimi chini ya "Rekodi zangu", gusa "Taarifa zangu". Chagua muamala wowote ili kuona risiti, ambapo unaweza kushiriki au kupakua taarifa ya PDF iliyothibitishwa.',
  },
  {
    id: 'loans',
    category: 'loans',
    qEn: 'How do I apply for a chama loan?',
    qSw: 'Ninawezaje kuomba mkopo wa chama?',
    aEn: 'Go to the Money tab and tap "Loans", then select "Apply for Loan". Choose the loan type, amount, and repayment duration. Once submitted, designated officials will review and sign off.',
    aSw: 'Nenda kwenye kichupo cha Pesa na uguse "Mikopo", kisha chagua "Omba Mkopo". Chagua aina ya mkopo, kiasi, na muda wa kulipa. Baada ya kutuma, maafisa walioidhinishwa watakagua na kuidhinisha.',
  },
  {
    id: 'wallet-pin',
    category: 'security',
    qEn: 'How do I set or change my wallet PIN?',
    qSw: 'Ninawezaje kuweka au kubadilisha PIN ya pochi yangu?',
    aEn: 'Go to Me > Security > Wallet PIN. You will be prompted to authenticate (via biometrics or your password), after which you can set a secure 4-digit PIN for high-value actions.',
    aSw: 'Nenda Mimi > Usalama > PIN ya pochi. Utaombwa kuthibitisha (kwa alama ya kidole au nenosiri lako), kisha utaweza kuweka PIN salama ya tarakimu 4 kwa vitendo muhimu.',
  },
  {
    id: 'approvals',
    category: 'security',
    qEn: 'How do approvals work for withdrawals?',
    qSw: 'Idhini za kutoa pesa hufanyaje kazi?',
    aEn: 'ChamaManager enforces multi-signature governance. A withdrawal or payout requires 2 or more elected officials (e.g. Chairperson and Treasurer) to independently approve with their PIN before funds disburse.',
    aSw: 'ChamaManager hutumia usimamizi wa saini nyingi. Kutoa pesa kunahitaji maafisa 2 au zaidi waliochaguliwa (mfano Mwenyekiti na Mweka Hazina) kuidhinisha kwa siri kwa PIN zao kabla ya kutoa fedha.',
  },
  {
    id: 'switch-chama',
    category: 'general',
    qEn: 'How do I switch between multiple chamas?',
    qSw: 'Ninawezaje kubadilisha kati ya vyama vingi?',
    aEn: 'In the Me tab, tap the "Switch" pill next to your current chama name. A sheet will slide up displaying all chamas and groups you are registered with.',
    aSw: 'Kwenye kichupo cha Mimi, gusa kitufe cha "Badilisha" karibu na jina la chama chako cha sasa. Orodha itajitokeza ikionyesha vyama vyote ulivyojiunga navyo.',
  },
];

export default function HelpCenterSheet({ visible, onClose, onOpenContact }: Props) {
  const { t, language } = useI18n();
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [slideAnim] = useState(() => new Animated.Value(0));
  const { height } = Dimensions.get('window');

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const handleClose = () => {
    setSearch('');
    setExpandedId(null);
    onClose();
  };

  useEffect(() => {
    if (visible) {
      Animated.spring(slideAnim, {
        toValue: 1,
        useNativeDriver: true,
        damping: 22,
        stiffness: 220,
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, slideAnim]);

  const translateY = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [height, 0],
  });

  const categories = useMemo(() => [
    { id: 'all', label: language === 'sw' ? 'Yote' : 'All' },
    { id: 'contributions', label: language === 'sw' ? 'Michango' : 'Contributions' },
    { id: 'loans', label: language === 'sw' ? 'Mikopo' : 'Loans' },
    { id: 'security', label: language === 'sw' ? 'Usalama' : 'Security' },
    { id: 'general', label: language === 'sw' ? 'Mengine' : 'General' },
  ], [language]);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FAQS.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const question = (language === 'sw' ? item.qSw : item.qEn).toLowerCase();
      const answer = (language === 'sw' ? item.aSw : item.aEn).toLowerCase();
      return question.includes(q) || answer.includes(q);
    });
  }, [search, selectedCategory, language]);

  const toggleAccordion = (id: string) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    setExpandedId((prev) => (prev === id ? null : id));
  };

  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={handleClose}>
      <TouchableWithoutFeedback onPress={handleClose}>
        <View style={styles.overlay} />
      </TouchableWithoutFeedback>

      <Animated.View
        style={[
          styles.sheet,
          { transform: [{ translateY }], paddingBottom: 24 + insets.bottom },
        ]}
      >
        {/* Drag Handle */}
        <View style={styles.handle} />

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.iconWrap}>
              <Ionicons name="help-buoy-outline" size={20} color={colors.green} />
            </View>
            <Text style={styles.headerTitle}>{t('meHelpTitle')}</Text>
          </View>
          <Pressable onPress={handleClose} hitSlop={12} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>

        {/* Search Input */}
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={18} color={colors.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder={t('helpSearchPlaceholder')}
            placeholderTextColor={colors.muted}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={16} color={colors.muted} />
            </Pressable>
          )}
        </View>

        {/* Category Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}
        >
          {categories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => {
                  try {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  } catch {}
                  setSelectedCategory(cat.id);
                }}
                style={[styles.catChip, active && styles.catChipActive]}
              >
                <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                  {cat.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* FAQ List */}
        <ScrollView contentContainerStyle={styles.contentList} showsVerticalScrollIndicator={false}>
          {filteredFaqs.map((faq) => {
            const isExpanded = expandedId === faq.id;
            const question = language === 'sw' ? faq.qSw : faq.qEn;
            const answer = language === 'sw' ? faq.aSw : faq.aEn;

            return (
              <View key={faq.id} style={styles.faqCard}>
                <Pressable
                  style={styles.faqHeader}
                  onPress={() => toggleAccordion(faq.id)}
                  accessibilityRole="button"
                >
                  <Text style={styles.faqQuestion}>{question}</Text>
                  <Ionicons
                    name={isExpanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.muted}
                  />
                </Pressable>
                {isExpanded && (
                  <View style={styles.faqBody}>
                    <Text style={styles.faqAnswer}>{answer}</Text>
                  </View>
                )}
              </View>
            );
          })}

          {filteredFaqs.length === 0 && (
            <View style={styles.emptyState}>
              <Ionicons name="document-text-outline" size={36} color={colors.muted} />
              <Text style={styles.emptyText}>
                {language === 'sw'
                  ? 'Hakuna maswali yaliyopatikana.'
                  : 'No matching help topics found.'}
              </Text>
            </View>
          )}

          {/* Need More Help Footer */}
          <View style={styles.needHelpCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.needHelpTitle}>{t('helpStillNeedHelp')}</Text>
              <Text style={styles.needHelpSub}>{t('helpContactPrompt')}</Text>
            </View>
            {onOpenContact && (
              <Pressable
                style={styles.contactBtn}
                onPress={() => {
                  onClose();
                  setTimeout(() => {
                    onOpenContact();
                  }, 220);
                }}
              >
                <Ionicons name="chatbubbles-outline" size={16} color="#ffffff" />
                <Text style={styles.contactBtnText}>{t('meSupportTitle')}</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const makeStyles = (c: ThemeTokens) =>
  StyleSheet.create({
    overlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(0,0,0,0.48)',
    },
    sheet: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: c.white,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      maxHeight: '88%',
    },
    handle: {
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: c.line,
      alignSelf: 'center',
      marginTop: 12,
      marginBottom: 6,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: c.line,
    },
    headerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    iconWrap: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: c.mint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      color: c.ink,
      fontSize: 18,
      fontWeight: '800',
    },
    closeBtn: {
      padding: 6,
    },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.paper,
      borderRadius: 14,
      marginHorizontal: 18,
      marginTop: 14,
      marginBottom: 10,
      paddingHorizontal: 12,
      height: 44,
      borderWidth: 1,
      borderColor: c.line,
      gap: 8,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: c.ink,
      paddingVertical: 0,
    },
    categoryScroll: {
      paddingHorizontal: 18,
      paddingBottom: 10,
      gap: 8,
    },
    catChip: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 100,
      backgroundColor: c.paper,
      borderWidth: 1,
      borderColor: c.line,
    },
    catChipActive: {
      backgroundColor: c.mint,
      borderColor: c.green,
    },
    catChipText: {
      fontSize: 12,
      fontWeight: '700',
      color: c.muted,
    },
    catChipTextActive: {
      color: c.green,
    },
    contentList: {
      paddingHorizontal: 18,
      paddingTop: 6,
      paddingBottom: 20,
      gap: 10,
    },
    faqCard: {
      backgroundColor: c.paper,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
      overflow: 'hidden',
    },
    faqHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: 15,
      gap: 12,
    },
    faqQuestion: {
      flex: 1,
      color: c.ink,
      fontSize: 14,
      fontWeight: '800',
      lineHeight: 20,
    },
    faqBody: {
      paddingHorizontal: 15,
      paddingBottom: 15,
      paddingTop: 2,
    },
    faqAnswer: {
      color: c.muted,
      fontSize: 13,
      lineHeight: 20,
    },
    emptyState: {
      alignItems: 'center',
      paddingVertical: 32,
      gap: 8,
    },
    emptyText: {
      color: c.muted,
      fontSize: 14,
      fontWeight: '600',
    },
    needHelpCard: {
      marginTop: 12,
      padding: 16,
      borderRadius: 18,
      backgroundColor: c.mint,
      borderWidth: 1,
      borderColor: c.line,
      gap: 12,
    },
    needHelpTitle: {
      color: c.ink,
      fontSize: 15,
      fontWeight: '800',
    },
    needHelpSub: {
      color: c.muted,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 2,
    },
    contactBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: c.green,
      paddingVertical: 12,
      borderRadius: 12,
    },
    contactBtnText: {
      color: '#ffffff',
      fontSize: 13,
      fontWeight: '800',
    },
  });
