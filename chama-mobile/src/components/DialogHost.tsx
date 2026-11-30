import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '@/src/settings/haptics';
import { useAppColors } from './ui';
import { useI18n } from '../i18n/LanguageContext';
import { ThemeTokens } from '../theme/tokens';

// ─────────────────────────────────────────────────────────────────────────────
// Global dialog + toast system — the app's single place for popups.
//
// DIALOGS (blocking, need an answer):
//   appAlert(title, message)                      → OK dialog
//   appAlert(title, message, [{text,onPress}])    → Alert.alert-compatible
//   appConfirm(title, message, opts)              → Promise<boolean>
//
// TOASTS (non-blocking, auto-dismiss):
//   toast.success('Saved')  toast.error('Failed')  toast.info('Done')
// ─────────────────────────────────────────────────────────────────────────────

export type DialogVariant = 'info' | 'success' | 'error' | 'warning' | 'confirm';
export type DialogButton = {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

type DialogState = {
  title: string;
  message?: string;
  variant: DialogVariant;
  buttons: DialogButton[];
};

type Toast = { id: number; kind: 'success' | 'error' | 'info'; text: string };

let dialogState: DialogState | null = null;
let toastList: Toast[] = [];
let toastSeq = 0;
const dialogListeners = new Set<() => void>();
const toastListeners = new Set<() => void>();

const emitDialog = () => dialogListeners.forEach((fn) => fn());
const emitToast = () => toastListeners.forEach((fn) => fn());

function resolveDialog(button?: DialogButton) {
  const current = dialogState;
  dialogState = null;
  emitDialog();
  button?.onPress?.();
  return current;
}

export function useDialogStore() {
  return React.useSyncExternalStore(
    (cb) => { dialogListeners.add(cb); return () => dialogListeners.delete(cb); },
    () => dialogState,
  );
}

export function useToastStore() {
  return React.useSyncExternalStore(
    (cb) => { toastListeners.add(cb); return () => toastListeners.delete(cb); },
    () => toastList,
  );
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Alert.alert-compatible: (title, message?, buttons?[{text,onPress,style}]) */
export function appAlert(
  title: string,
  message?: string,
  buttons?: DialogButton[],
  opts?: { variant?: DialogVariant }
): void {
  const variant =
    opts?.variant ??
    (title.toLowerCase().includes('error') || title.toLowerCase().includes('fail')
      ? 'error'
      : 'info');
  dialogState = {
    title,
    message,
    variant,
    buttons: buttons?.length
      ? buttons.map((b) => ({
          text: b.text,
          style: b.style === 'cancel' ? 'cancel' : b.style === 'destructive' ? 'destructive' : 'default',
          onPress: b.onPress,
        }))
      : [{ text: '', style: 'default' }], // empty → host renders translated "OK"
  };
  emitDialog();
}

/** Promise<boolean> confirm dialog. */
export function appConfirm(
  title: string,
  message: string,
  opts?: { confirmText?: string; cancelText?: string; danger?: boolean; variant?: DialogVariant }
): Promise<boolean> {
  return new Promise((resolve) => {
    dialogState = {
      title,
      message,
      variant: opts?.variant ?? (opts?.danger ? 'warning' : 'confirm'),
      buttons: [
        { text: opts?.cancelText || 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        {
          text: opts?.confirmText || 'Confirm',
          style: opts?.danger ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
    };
    emitDialog();
  });
}

export function toast(kind: 'success' | 'error' | 'info', text: string) {
  if (!text) return;
  const id = ++toastSeq;
  toastList = [...toastList.slice(-2), { id, kind, text }];
  emitToast();
  setTimeout(() => {
    toastList = toastList.filter((t) => t.id !== id);
    emitToast();
  }, 3200);
}

export const toastApi = {
  success: (text: string) => toast('success', text),
  error: (text: string) => toast('error', text),
  info: (text: string) => toast('info', text),
};

// ── Renderers ─────────────────────────────────────────────────────────────────

const VARIANT_ICON: Record<DialogVariant, { name: string; color: string }> = {
  info: { name: 'information-circle-outline', color: '#2563eb' },
  success: { name: 'checkmark-circle-outline', color: '#16a34a' },
  error: { name: 'alert-circle-outline', color: '#dc2626' },
  warning: { name: 'warning-outline', color: '#d97706' },
  confirm: { name: 'help-circle-outline', color: '#2563eb' },
};

export function DialogHost() {
  const dialog = useDialogStore();
  const { t } = useI18n();
  const colorsNow = useAppColors();
  const styles = React.useMemo(() => makeStyles(colorsNow), [colorsNow]);

  if (!dialog) return null;
  const icon = VARIANT_ICON[dialog.variant] || VARIANT_ICON.info;

  const press = (b: DialogButton) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    resolveDialog(b);
  };

  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => { resolveDialog(dialog.buttons.find((b) => b.style === 'cancel') || dialog.buttons[0]); }}>
      <Pressable style={styles.backdrop} onPress={() => resolveDialog(dialog.buttons.find((b) => b.style === 'cancel') || dialog.buttons[0])} />
      <View style={styles.center} pointerEvents="box-none">
        <View style={styles.card}>
          <View style={[styles.iconWrap, { backgroundColor: `${icon.color}18` }]}>
            <Ionicons name={icon.name as any} size={34} color={icon.color} />
          </View>
          <Text style={styles.title}>{dialog.title}</Text>
          {dialog.message ? <Text style={styles.message}>{dialog.message}</Text> : null}
          <View style={styles.actions}>
            {dialog.buttons.map((b, i) => (
              <Pressable
                key={i}
                style={[
                  styles.btn,
                  b.style === 'cancel' && styles.btnCancel,
                  b.style === 'destructive' && styles.btnDestructive,
                  b.style === 'default' && styles.btnPrimary,
                ]}
                onPress={() => press(b)}
                accessibilityRole="button"
              >
                <Text
                  style={[
                    styles.btnText,
                    b.style === 'cancel' && styles.btnTextCancel,
                    b.style === 'destructive' && styles.btnTextDestructive,
                    b.style === 'default' && styles.btnTextPrimary,
                  ]}
                >
                  {b.text || t('dlgOk')}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function ToastHost() {
  const toasts = useToastStore();
  const colorsNow = useAppColors();
  const styles = React.useMemo(() => makeToastStyles(colorsNow), [colorsNow]);
  if (!toasts.length) return null;

  const ICONS = {
    success: { name: 'checkmark-circle', color: '#16a34a' },
    error: { name: 'alert-circle', color: '#dc2626' },
    info: { name: 'information-circle', color: '#2563eb' },
  } as const;

  return (
    <View style={styles.host} pointerEvents="box-none">
      {toasts.map((toastItem) => {
        const icon = ICONS[toastItem.kind];
        return (
          <View key={toastItem.id} style={styles.toast}>
            <Ionicons name={icon.name as any} size={18} color={icon.color} />
            <Text style={styles.toastText} numberOfLines={3}>{toastItem.text}</Text>
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (c: ThemeTokens) => StyleSheet.create({
  backdrop: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(10, 15, 12, 0.5)',
  },
  center: {
    flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24,
  },
  card: {
    width: '100%', maxWidth: 360,
    backgroundColor: c.white, borderRadius: 24, padding: 24,
    alignItems: 'center', gap: 10,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 24, shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  iconWrap: {
    width: 62, height: 62, borderRadius: 31,
    alignItems: 'center', justifyContent: 'center', marginBottom: 4,
  },
  title: { color: c.ink, fontSize: 18, fontWeight: '900', textAlign: 'center' },
  message: { color: c.muted, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 8 },
  btn: {
    flex: 1, minHeight: 46, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
  },
  btnCancel: { backgroundColor: c.paper, borderWidth: 1, borderColor: c.line },
  btnPrimary: { backgroundColor: c.green },
  btnDestructive: { backgroundColor: c.red },
  btnText: { fontSize: 14, fontWeight: '800' },
  btnTextCancel: { color: c.ink },
  btnTextPrimary: { color: '#ffffff' },
  btnTextDestructive: { color: '#ffffff' },
});

const makeToastStyles = (c: ThemeTokens) => StyleSheet.create({
  host: {
    position: 'absolute', top: 0, left: 0, right: 0,
    alignItems: 'center', paddingTop: 56, paddingHorizontal: 20,
    zIndex: 10000, gap: 8,
  },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.ink, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16,
    maxWidth: 420, width: '100%',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  toastText: { color: c.white, fontSize: 13, fontWeight: '600', flex: 1, lineHeight: 18 },
});
