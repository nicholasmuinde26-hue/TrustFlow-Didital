import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../src/components/ScreenHeader';
import ContributionGroupRequest from '../src/components/ContributionGroupRequest';
import { useI18n } from '../src/i18n/LanguageContext';
import { Card, colors, Field, PrimaryButton, Screen, themedSheet } from '../src/components/ui';
import { ThemeTokens } from '../src/theme/tokens';

export default function CreateGroupScreen() {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [submitted, setSubmitted] = useState(false);

  return (
    <Screen>
      <ScreenHeader title={t('createGroupTitle')} subtitle={t('createGroupSubtitle')} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {submitted ? (
          <Card style={[styles.card, styles.successCard]}>
            <Ionicons name="checkmark-circle" size={28} color={colors.green} />
            <Text style={styles.successText}>{t('onbSubmitted')}</Text>
            <PrimaryButton title={t('createGroupDone')} onPress={() => router.back()} />
          </Card>
        ) : (
          <Card style={styles.card}>
            <Field label={t('onbFieldName')} value={name} onChangeText={setName} placeholder={t('onbNamePlaceholder')} />
            <Field
              label={t('onbFieldDesc')}
              value={description}
              onChangeText={setDescription}
              placeholder={t('onbCgDescPlaceholder')}
              multiline
              numberOfLines={3}
            />
            <ContributionGroupRequest
              name={name}
              description={description}
              onSubmitted={() => setSubmitted(true)}
            />
          </Card>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  content: { gap: 14, paddingBottom: 30 },
  card: { padding: 16, gap: 12 },
  successCard: { alignItems: 'center', gap: 12, borderColor: `${c.green}55`, backgroundColor: c.mint },
  successText: { color: c.ink, fontSize: 14, fontWeight: '800', textAlign: 'center' },
}));
