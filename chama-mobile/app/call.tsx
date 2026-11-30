import React, { useMemo } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { useAuth } from '../src/auth/AuthContext';
import { colors } from '../src/components/ui';
import { useI18n } from '../src/i18n/LanguageContext';

/**
 * In-app voice/video calls via Jitsi Meet (meet.jit.si — free, no account).
 * The room name is passed in; whoever shares/opens the same room joins the
 * same call. Works for 1:1 DMs and group (whole-chama) calls.
 */
export default function CallScreen() {
  const params = useLocalSearchParams<{ room?: string; name?: string; mode?: string }>();
  const { user } = useAuth();
  const { t: tr } = useI18n();

  const room = String(params.room || '');
  const displayName = String(params.name || (user as any)?.name || 'Member');
  const audioOnly = String(params.mode || 'video') === 'voice';

  const html = useMemo(() => {
    if (!room) return '';
    const config = {
      roomName: room,
      width: '100%',
      height: '100%',
      parentNode: document.getElementById('jitsi'),
      userInfo: { displayName },
      configOverwrite: {
        startWithAudioMuted: false,
        startWithVideoMuted: audioOnly,
        disableDeepLinking: true,
        prejoinPageEnabled: false,
      },
      interfaceConfigOverwrite: {
        TOOLBAR_BUTTONS: audioOnly
          ? ['microphone', 'hangup', 'chat']
          : ['microphone', 'camera', 'hangup', 'chat', 'tileview', 'speaker'],
      },
    };
    return `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>html,body,#jitsi{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden}</style>
<script src="https://meet.jit.si/external_api.js"></script>
</head><body><div id="jitsi"></div>
<script>
window.addEventListener('load', function () {
  try {
    var api = new JitsiMeetExternalAPI('meet.jit.si', ${JSON.stringify(config)});
    api.addEventListener('videoConferenceLeft', function () { window.ReactNativeWebView && window.ReactNativeWebView.postMessage('left'); });
    api.addEventListener('readyToClose', function () { window.ReactNativeWebView && window.ReactNativeWebView.postMessage('left'); });
  } catch (e) {}
});
</script></body></html>`;
  }, [room, displayName, audioOnly]);

  if (!room) {
    return (
      <View style={styles.center}>
        <Text style={styles.err}>{tr('callNoRoom')}</Text>
        <Pressable onPress={() => router.back()}><Text style={styles.back}>{tr('goBack')}</Text></Pressable>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <WebView
        source={{ html }}
        style={{ flex: 1, backgroundColor: '#000' }}
        javaScriptEnabled
        domStorageEnabled
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        mediaCapturePermissionGrantType="grant"
        onMessage={(e) => { if (e.nativeEvent.data === 'left') router.back(); }}
        startInLoadingState
        renderLoading={() => (
          <View style={styles.center}><ActivityIndicator color={colors.green} size="large" /><Text style={styles.loading}>{tr('callConnecting')}</Text></View>
        )}
      />
      {/* Floating leave button */}
      <Pressable style={styles.leaveBtn} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={tr('callLeave')}>
        <Ionicons name="call" size={26} color={colors.white} style={{ transform: [{ rotate: '135deg' }] }} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000', gap: 12 },
  err: { color: '#fff', fontSize: 15, fontWeight: '700' },
  back: { color: colors.green, fontSize: 14, fontWeight: '800' },
  loading: { color: 'rgba(255,255,255,0.7)', fontSize: 13, fontWeight: '700' },
  leaveBtn: {
    position: 'absolute', top: Platform.OS === 'ios' ? 60 : 40, right: 20,
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: '#dc2626', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 8, elevation: 6,
  },
});
