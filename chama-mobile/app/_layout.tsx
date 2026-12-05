import 'react-native-gesture-handler';
import { Stack } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '../src/auth/AuthContext';
import { WorkspaceProvider } from '../src/workspace/WorkspaceContext';
import StepUpPinModal from '../src/components/StepUpPinModal';
import AppLockGate from '../src/components/AppLockGate';
import { DialogHost, ToastHost } from '../src/components/DialogHost';
import AssistantFab from '../src/components/AssistantFab';
import PendingPaymentReconciler from '../src/features/payments/PendingPaymentReconciler';
import PushRegistrar from '../src/realtime/PushRegistrar';
import OfflineQueueSync from '../src/offline/useOfflineQueue';
import NextDueWidgetSync from '../src/widgets/NextDueWidgetSync';
import { RealtimeEvents } from '../src/realtime/useRealtimeEvents';
import { LanguageProvider } from '../src/i18n/LanguageContext';
import { ThemeProvider } from '../src/theme/ThemeContext';
import '../src/components/reanimated';
import 'react-native-reanimated';
import { queryClient } from '../src/api/queryClient';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <LanguageProvider>
            <WorkspaceProvider>
              <PendingPaymentReconciler />
              <PushRegistrar />
              <OfflineQueueSync />
              <NextDueWidgetSync />
              <RealtimeEvents />
              <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="(auth)/login" />
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="contribute" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              </Stack>
              <AppLockGate />
              <DialogHost />
              <ToastHost />
              <AssistantFab />
            </WorkspaceProvider>
            </LanguageProvider>
            <StepUpPinModal />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
