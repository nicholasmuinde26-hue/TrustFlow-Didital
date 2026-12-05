import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '../src/auth/AuthContext';
import { colors } from '../src/components/ui';

export default function Index() {
  const { user, workspaces, loading } = useAuth();
  if (loading) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paper }}><ActivityIndicator color={colors.green} /></View>;
  if (!user) return <Redirect href="/(auth)/welcome" />;
  // Signed in but no workspace yet → Personal Space is the front door.
  // It's fully functional with zero groups (entries, goals, bills, debts),
  // so a solo user lands on something useful instead of an empty state.
  // Workspace onboarding stays reachable from Me → Personal Space → More.
  if (workspaces.length === 0) return <Redirect href="/personal" />;
  return <Redirect href="/(tabs)" />;
}
