import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '../src/auth/AuthContext';
import { colors } from '../src/components/ui';

export default function Index() {
  const { user, workspaces, loading } = useAuth();
  if (loading) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paper }}><ActivityIndicator color={colors.green} /></View>;
  if (!user) return <Redirect href="/(auth)/welcome" />;
  // Signed in but no workspace yet (fresh registration or an account whose
  // only request is still pending) → the onboarding hub sorts it out.
  if (workspaces.length === 0) return <Redirect href="/(auth)/onboarding" />;
  return <Redirect href="/(tabs)" />;
}
