import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableWithoutFeedback, View } from 'react-native';
import { appAlert, toastApi } from '@/src/components/DialogHost';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppColors, useThemedStyles } from './ui';
import { ThemeTokens } from '../theme/tokens';
import { useI18n } from '../i18n/LanguageContext';
import { useAuth } from '../auth/AuthContext';
import { useWorkspace } from '../workspace/WorkspaceContext';
import api from '../api/client';

type Props = {
  visible: boolean;
  onClose: () => void;
};

const SUPPORT_PHONE = '+254700000000';
const SUPPORT_EMAIL = 'support@chamamanager.co.ke';
const SUPPORT_WA = '254700000000';
const SUPPORT_WEB = 'https://app.chamamanager.co.ke/support';

export default function ContactSupportSheet({ visible, onClose }: Props) {
  const { t, language } = useI18n();
  const { user } = useAuth();
  const { activeWorkspace, type: activeWsType } = useWorkspace();
  const colors = useAppColors();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [slideAnim] = useState(() => new Animated.Value(0));
  const { height } = Dimensions.get('window');

  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);

  const handleClose = () => {
    setSentSuccess(false);
    setMessage('');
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

  const handleOpenUrl = async (url: string) => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        await Linking.openURL(url);
      }
    } catch {
      appAlert(
        language === 'sw' ? 'Haikuweza kufungua' : 'Unable to open',
        language === 'sw' ? 'Tafadhali jaribu tena baadaye.' : 'Please try again later.'
      );
    }
  };

  const handleWhatsApp = () => {
    const text = encodeURIComponent(
      `Hello ChamaManager Support! I am ${user?.name || 'a member'} from ${
        activeWorkspace?.name || 'my chama'
      }. I need assistance.`
    );
    void handleOpenUrl(`https://wa.me/${SUPPORT_WA}?text=${text}`);
  };

  const handleCall = () => {
    void handleOpenUrl(`tel:${SUPPORT_PHONE}`);
  };

  const handleEmail = () => {
    const subject = encodeURIComponent(
      `Support Request: ${activeWorkspace?.name || 'ChamaManager'} - ${user?.name || user?.phone || ''}`
    );
    void handleOpenUrl(`mailto:${SUPPORT_EMAIL}?subject=${subject}`);
  };

  const handleWeb = () => {
    void handleOpenUrl(SUPPORT_WEB);
  };

  const handleSendMessage = async () => {
    if (!message.trim() || sending) return;
    setSending(true);
    try {
      const workspaceId = activeWorkspace?._id || activeWorkspace?.id;
      const wsType = ['chama', 'business', 'contribution_group'].includes(activeWsType) ? activeWsType : null;
      await api.post('/inquiries', {
        subject: `${activeWorkspace?.name || 'Account'} — support request`,
        category: 'general_inquiry',
        message: message.trim(),
        ...(workspaceId && wsType ? { workspaceId, workspaceType: wsType } : {}),
      });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toastApi.success(t('supSentToast'));
      setSentSuccess(true);
      setMessage('');
    } catch (error: any) {
      appAlert(t('onbErrTitle'), error?.response?.data?.message || t('loginErrSigninFallback'));
    } finally {
      setSending(false);
    }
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
        {/* Handle */}
        <View style={styles.handle} />

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.iconWrap}>
              <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.green} />
            </View>
            <View>
              <Text style={styles.headerTitle}>{t('meSupportTitle')}</Text>
              <Text style={styles.headerSub}>{t('meSupportSub')}</Text>
            </View>
          </View>
          <Pressable onPress={handleClose} hitSlop={12} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Member identity banner */}
          <View style={styles.identityCard}>
            <View style={styles.idAvatar}>
              <Text style={styles.idAvatarText}>
                {(user?.name || user?.phone || 'M').slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.idName}>{user?.name || user?.phone || 'Chama Member'}</Text>
              <Text style={styles.idSub}>
                {activeWorkspace?.name || 'ChamaManager'} · {user?.phone || user?.email || ''}
              </Text>
            </View>
          </View>

          {/* Section: Direct Channels */}
          <Text style={styles.sectionLabel}>{t('supportDirectChannels').toUpperCase()}</Text>

          {/* WhatsApp */}
          <Pressable
            style={({ pressed }) => [styles.channelRow, pressed && styles.rowPressed]}
            onPress={handleWhatsApp}
          >
            <View style={[styles.channelIcon, { backgroundColor: '#25D36618' }]}>
              <Ionicons name="logo-whatsapp" size={20} color="#25D366" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.channelTitle}>{t('supportWhatsApp')}</Text>
              <Text style={styles.channelSub}>{t('supportWhatsAppSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>

          {/* Phone */}
          <Pressable
            style={({ pressed }) => [styles.channelRow, pressed && styles.rowPressed]}
            onPress={handleCall}
          >
            <View style={[styles.channelIcon, { backgroundColor: `${colors.green}18` }]}>
              <Ionicons name="call-outline" size={20} color={colors.green} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.channelTitle}>{t('supportPhone')}</Text>
              <Text style={styles.channelSub}>{t('supportPhoneSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>

          {/* Email */}
          <Pressable
            style={({ pressed }) => [styles.channelRow, pressed && styles.rowPressed]}
            onPress={handleEmail}
          >
            <View style={[styles.channelIcon, { backgroundColor: '#0284c718' }]}>
              <Ionicons name="mail-outline" size={20} color="#0284c7" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.channelTitle}>{t('supportEmail')}</Text>
              <Text style={styles.channelSub}>{t('supportEmailSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>

          {/* Web Helpdesk */}
          <Pressable
            style={({ pressed }) => [styles.channelRow, pressed && styles.rowPressed]}
            onPress={handleWeb}
          >
            <View style={[styles.channelIcon, { backgroundColor: '#7c3aed18' }]}>
              <Ionicons name="globe-outline" size={20} color="#7c3aed" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.channelTitle}>{t('supportWeb')}</Text>
              <Text style={styles.channelSub}>{t('supportWebSub')}</Text>
            </View>
            <Ionicons name="open-outline" size={16} color={colors.muted} />
          </Pressable>

          {/* My support tickets */}
          <Pressable
            style={({ pressed }) => [styles.channelRow, pressed && styles.rowPressed]}
            onPress={() => { handleClose(); router.push('/support' as any); }}
          >
            <View style={[styles.channelIcon, { backgroundColor: '#f59e0b18' }]}>
              <Ionicons name="ticket-outline" size={20} color="#d97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.channelTitle}>{t('supMyTickets')}</Text>
              <Text style={styles.channelSub}>{t('supMyTicketsSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.muted} />
          </Pressable>

          {/* Section: In-App Message */}
          <Text style={styles.sectionLabel}>{t('supportMessageTitle').toUpperCase()}</Text>

          {sentSuccess ? (
            <View style={styles.successCard}>
              <Ionicons name="checkmark-circle" size={32} color={colors.positive} />
              <Text style={styles.successTitle}>
                {language === 'sw' ? 'Ujumbe Umetumwa!' : 'Message Sent!'}
              </Text>
              <Text style={styles.successSub}>{t('supportSentSuccess')}</Text>
            </View>
          ) : (
            <View style={styles.messageCard}>
              <TextInput
                style={styles.messageInput}
                placeholder={t('supportMessagePlaceholder')}
                placeholderTextColor={colors.muted}
                multiline
                numberOfLines={3}
                value={message}
                onChangeText={setMessage}
                textAlignVertical="top"
              />
              <Pressable
                style={[
                  styles.sendBtn,
                  (!message.trim() || sending) && styles.sendBtnDisabled,
                ]}
                onPress={() => {
                  void handleSendMessage();
                }}
                disabled={!message.trim() || sending}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <Ionicons name="paper-plane-outline" size={16} color="#ffffff" />
                    <Text style={styles.sendBtnText}>{t('supportSendBtn')}</Text>
                  </>
                )}
              </Pressable>
            </View>
          )}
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
      maxHeight: '90%',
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
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: c.mint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      color: c.ink,
      fontSize: 17,
      fontWeight: '800',
    },
    headerSub: {
      color: c.muted,
      fontSize: 12,
      marginTop: 1,
    },
    closeBtn: {
      padding: 6,
    },
    scrollContent: {
      paddingHorizontal: 18,
      paddingTop: 14,
      paddingBottom: 20,
      gap: 10,
    },
    identityCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 12,
      backgroundColor: c.paper,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
    },
    idAvatar: {
      width: 38,
      height: 38,
      borderRadius: 13,
      backgroundColor: c.mint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    idAvatarText: {
      color: c.green,
      fontWeight: '900',
      fontSize: 16,
    },
    idName: {
      color: c.ink,
      fontSize: 14,
      fontWeight: '800',
    },
    idSub: {
      color: c.muted,
      fontSize: 12,
      marginTop: 1,
    },
    sectionLabel: {
      color: c.muted,
      fontSize: 12,
      fontWeight: '900',
      letterSpacing: 0.8,
      marginTop: 8,
      marginBottom: 2,
    },
    channelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 13,
      paddingHorizontal: 14,
      backgroundColor: c.paper,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
    },
    rowPressed: {
      opacity: 0.82,
    },
    channelIcon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    channelTitle: {
      color: c.ink,
      fontSize: 14,
      fontWeight: '800',
    },
    channelSub: {
      color: c.muted,
      fontSize: 12,
      marginTop: 1,
    },
    messageCard: {
      backgroundColor: c.paper,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
      padding: 12,
      gap: 10,
    },
    messageInput: {
      minHeight: 70,
      color: c.ink,
      fontSize: 14,
      padding: 4,
    },
    sendBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: c.green,
      borderRadius: 12,
      paddingVertical: 12,
    },
    sendBtnDisabled: {
      opacity: 0.5,
    },
    sendBtnText: {
      color: '#ffffff',
      fontSize: 14,
      fontWeight: '800',
    },
    successCard: {
      alignItems: 'center',
      padding: 20,
      backgroundColor: c.mint,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.line,
      gap: 6,
    },
    successTitle: {
      color: c.ink,
      fontSize: 16,
      fontWeight: '900',
    },
    successSub: {
      color: c.muted,
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 18,
    },
  });
