import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Switch, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { accountApi } from '@/api/account';
import { useAuth } from '@/auth/AuthProvider';
import { Field } from '@/ui/Field';
import { Button } from '@/ui/Button';
import { Notice, layout } from '@/ui/Layout';
import { Text } from '@/ui/Text';
import { useErrorMessage } from '@/ui/States';
import { space } from '@/theme';

export default function Profile() {
  const { account, refreshAccount } = useAuth();
  const router = useRouter();
  const message = useErrorMessage();
  const [name, setName] = useState(account?.name ?? '');
  const [email, setEmail] = useState(account?.email ?? '');
  const [preferences, setPreferences] = useState<Record<string, boolean>>(account?.notificationPreferences ?? {});
  const [validation, setValidation] = useState('');
  const save = useMutation({ mutationFn: async () => {
    await accountApi.update({ name: name.trim(), email: email.trim(), notificationPreferences: preferences });
    await refreshAccount();
  }});
  if (!account) return <Button title="Sign in to manage your profile" onPress={() => router.push('/sign-in')} />;
  return <KeyboardAvoidingView style={layout.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md }}>
      <Field label="Full name" value={name} onChangeText={setName} maxLength={120} />
      <Field label="Email (optional)" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Field label="Phone number" value={account.phone} editable={false} hint="Your sign-in phone number cannot be changed here." />
      <Text variant="heading">Notification preferences</Text>
      {['booking', 'inquiry', 'payment', 'vendor'].map(key => <View key={key} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
        <Text>{key[0].toUpperCase() + key.slice(1)} updates</Text>
        <Switch accessibilityLabel={`${key} updates`} value={preferences[key] ?? true} onValueChange={value => { setPreferences(p => ({ ...p, [key]: value })); save.reset(); }} />
      </View>)}
      {validation || save.error ? <Notice tone="danger">{validation || message(save.error)}</Notice> : null}
      {save.isSuccess ? <Notice>Profile and preferences saved.</Notice> : null}
      <Button title="Save changes" loading={save.isPending} onPress={() => {
        setValidation('');
        if (name.trim().length < 2) return setValidation('Enter at least two characters for your name.');
        if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setValidation('Enter a valid email address.');
        save.mutate();
      }} />
    </ScrollView>
  </KeyboardAvoidingView>;
}
