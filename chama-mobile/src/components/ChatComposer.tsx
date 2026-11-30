import React, { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themedSheet } from './ui';
import { useI18n } from '../i18n/LanguageContext';
import { ThemeTokens } from '../theme/tokens';

// Mirrors the web ChatComposer: text + up to 2 attachments (images or
// documents, base64 data URLs the chat API already accepts) + quick emoji.

export type ChatAttachment = {
  url: string;
  filename: string;
  size: number;
  mimeType: string;
};

export type ChatComposerPayload = {
  message: string;
  attachments: ChatAttachment[];
};

const MAX_ATTACHMENTS = 2;
const MAX_FILE_BYTES = 1.5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 3 * 1024 * 1024;
const MAX_MESSAGE_LENGTH = 2000;
const QUICK_EMOJIS = ['😀', '😊', '❤️', '👍', '🙏', '🎉', '😂', '✨'];

const ALLOWED_DOC_TYPES = [
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];
const ALLOWED_MIMES = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  ...ALLOWED_DOC_TYPES,
]);

const toAttachment = (base64: string, mimeType: string, filename: string, size?: number | null): ChatAttachment | null => {
  const mime = mimeType || 'application/octet-stream';
  if (!ALLOWED_MIMES.has(mime)) return null;
  const bytes = size ?? Math.floor((base64.length * 3) / 4);
  if (bytes > MAX_FILE_BYTES) return null;
  return {
    url: `data:${mime};base64,${base64}`,
    filename: filename || 'attachment',
    size: bytes,
    mimeType: mime,
  };
};

export default function ChatComposer({
  value,
  onChangeText,
  onSend,
  sending = false,
  placeholder,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSend: (payload: ChatComposerPayload) => void;
  sending?: boolean;
  placeholder?: string;
}) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [showEmojis, setShowEmojis] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [error, setError] = useState('');

  const canSend = Boolean(value.trim() || attachments.length) && !sending;

  const addAttachment = (att: ChatAttachment | null) => {
    setError('');
    if (!att) {
      setError(t('attachTypeError'));
      return;
    }
    if (attachments.length >= MAX_ATTACHMENTS) {
      setError(t('attachMaxError'));
      return;
    }
    const total = attachments.reduce((sum, a) => sum + a.size, 0) + att.size;
    if (total > MAX_TOTAL_BYTES) {
      setError(t('attachSizeError'));
      return;
    }
    setAttachments((current) => [...current, att]);
  };

  const pickPhoto = async () => {
    setAttachOpen(false);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      base64: true,
      quality: 0.7,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets?.[0]) return;
    let asset = result.assets[0];
    let base64 = asset.base64;
    // Keep the payload under the 1.5 MB server cap — downscale big photos.
    if ((!base64 || (asset.fileSize ?? 0) > MAX_FILE_BYTES) && asset.uri) {
      try {
        const manipulated = await ImageManipulator.manipulateAsync(
          asset.uri,
          [{ resize: { width: 1280 } }],
          { compress: 0.6, base64: true },
        );
        base64 = manipulated.base64 || base64;
        asset = { ...asset, ...manipulated };
      } catch { /* fall through with the original */ }
    }
    if (!base64) {
      setError(t('attachReadError'));
      return;
    }
    addAttachment(toAttachment(base64, asset.mimeType || 'image/jpeg', asset.fileName || `photo-${Date.now()}.jpg`, asset.fileSize));
  };

  const pickDocument = async () => {
    setAttachOpen(false);
    const result = await DocumentPicker.getDocumentAsync({
      type: ALLOWED_DOC_TYPES,
      base64: true,
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const file = result.assets[0];
    if (!file.base64) {
      setError(t('attachReadError'));
      return;
    }
    addAttachment(toAttachment(file.base64, file.mimeType || 'application/octet-stream', file.name, file.size));
  };

  const send = () => {
    if (!canSend) return;
    const message = value.trim();
    const payload = { message, attachments };
    setAttachments([]);
    setShowEmojis(false);
    setError('');
    onSend(payload);
  };

  return (
    <View style={styles.wrap}>
      {attachments.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.attachRow} contentContainerStyle={styles.attachRowContent}>
          {attachments.map((att, index) => (
            <View key={`${att.filename}-${index}`} style={styles.attachChip}>
              {att.mimeType.startsWith('image/') ? (
                <Image source={{ uri: att.url }} style={styles.attachThumb} />
              ) : (
                <Ionicons name="document-attach" size={16} color={colors.green} />
              )}
              <Text style={styles.attachName} numberOfLines={1}>{att.filename}</Text>
              <Pressable
                onPress={() => setAttachments((current) => current.filter((_, i) => i !== index))}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('removeAttachment')}
              >
                <Ionicons name="close-circle" size={16} color={colors.muted} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      )}

      {showEmojis && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.emojiRow} contentContainerStyle={styles.emojiRowContent}>
          {QUICK_EMOJIS.map((emoji) => (
            <Pressable
              key={emoji}
              onPress={() => onChangeText(`${value}${emoji}`)}
              style={styles.emojiBtn}
              accessibilityRole="button"
              accessibilityLabel={emoji}
            >
              <Text style={styles.emojiText}>{emoji}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.row}>
        <Pressable
          onPress={() => setAttachOpen(true)}
          disabled={sending || attachments.length >= MAX_ATTACHMENTS}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={t('attachFile')}
        >
          <Ionicons name="attach" size={20} color={colors.muted} />
        </Pressable>
        <TextInput
          style={styles.input}
          placeholder={placeholder || t('messagePlaceholder')}
          placeholderTextColor={colors.muted}
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={send}
          returnKeyType="send"
          multiline
          maxLength={MAX_MESSAGE_LENGTH}
        />
        <Pressable
          onPress={() => setShowEmojis((open) => !open)}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={t('emojiLabel')}
          accessibilityState={{ selected: showEmojis }}
        >
          <Ionicons name="happy-outline" size={20} color={showEmojis ? colors.green : colors.muted} />
        </Pressable>
        <Pressable
          style={[styles.sendBtn, !canSend && { opacity: 0.5 }]}
          onPress={send}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel={t('sendMessage')}
        >
          <Ionicons name="send" size={16} color={colors.white} />
        </Pressable>
      </View>

      {value.length > 0 ? (
        <Text style={styles.charCount}>{value.length}/{MAX_MESSAGE_LENGTH}</Text>
      ) : null}

      {/* Attachment picker */}
      <Modal visible={attachOpen} transparent animationType="fade" onRequestClose={() => setAttachOpen(false)}>
        <Pressable style={styles.sheetOverlay} onPress={() => setAttachOpen(false)}>
          <View style={[styles.sheet, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
            <Pressable style={styles.sheetOption} onPress={pickPhoto} accessibilityRole="button">
              <Ionicons name="image-outline" size={20} color={colors.green} />
              <Text style={styles.sheetOptionText}>{t('photoLibrary')}</Text>
            </Pressable>
            <Pressable style={styles.sheetOption} onPress={pickDocument} accessibilityRole="button">
              <Ionicons name="document-outline" size={20} color={colors.green} />
              <Text style={styles.sheetOptionText}>{t('chooseDocument')}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

// Rendered attachments inside a received/sent bubble.
export function ChatAttachments({ attachments }: { attachments?: any[] }) {
  if (!Array.isArray(attachments) || attachments.length === 0) return null;
  return (
    <View style={styles.msgAttachWrap}>
      {attachments.map((att: any, index: number) =>
        String(att?.mimeType || '').startsWith('image/') && att?.url ? (
          <Image key={`${att.filename}-${index}`} source={{ uri: att.url }} style={styles.msgImage} resizeMode="cover" />
        ) : (
          <View key={`${att?.filename}-${index}`} style={styles.msgFileChip}>
            <Ionicons name="document-attach" size={14} color={colors.green} />
            <Text style={styles.msgFileName} numberOfLines={1}>{att?.filename || 'Attachment'}</Text>
          </View>
        )
      )}
    </View>
  );
}

const styles = themedSheet((c: ThemeTokens) => StyleSheet.create({
  wrap: {
    borderTopWidth: 1,
    borderTopColor: c.line,
    paddingTop: 8,
    paddingBottom: 4,
    backgroundColor: c.paper,
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 10 },
  iconBtn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: c.white,
    color: c.ink,
    fontSize: 15,
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: c.green,
    alignItems: 'center', justifyContent: 'center',
  },
  attachRow: { flexGrow: 0, marginBottom: 6 },
  attachRowContent: { gap: 8, paddingHorizontal: 12 },
  attachChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1, borderColor: c.line, borderRadius: 12,
    backgroundColor: c.white, paddingVertical: 6, paddingHorizontal: 10, maxWidth: 220,
  },
  attachThumb: { width: 28, height: 28, borderRadius: 8 },
  attachName: { color: c.ink, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  emojiRow: { flexGrow: 0, marginBottom: 6 },
  emojiRowContent: { gap: 4, paddingHorizontal: 12 },
  emojiBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.line },
  emojiText: { fontSize: 20 },
  error: { color: c.red, fontSize: 12, fontWeight: '700', paddingHorizontal: 14, paddingBottom: 4 },
  charCount: { color: c.muted, fontSize: 11, fontWeight: '600', textAlign: 'right', paddingHorizontal: 14, paddingTop: 2 },
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 16, gap: 4,
  },
  sheetOption: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 14, paddingHorizontal: 8,
  },
  sheetOptionText: { color: c.ink, fontSize: 15, fontWeight: '800' },
  msgAttachWrap: { marginTop: 6, gap: 6 },
  msgImage: { width: 200, height: 200, borderRadius: 12 },
  msgFileChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderWidth: 1, borderColor: c.line, borderRadius: 10,
    backgroundColor: c.paper, paddingVertical: 6, paddingHorizontal: 10, alignSelf: 'flex-start', maxWidth: 240,
  },
  msgFileName: { color: c.ink, fontSize: 12, fontWeight: '700', flexShrink: 1 },
}));
