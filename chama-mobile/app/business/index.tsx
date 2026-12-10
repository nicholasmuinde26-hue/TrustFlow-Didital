import { redirect } from 'expo-router';

// Business tab entry point - redirect to dashboard
export default function BusinessIndex() {
  redirect('/business/dashboard');
}
