import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { accountApi } from '@/api/account';
import { useAuth } from '@/auth/AuthProvider';
import { Field } from '@/ui/Field';
import { Button } from '@/ui/Button';
import { Notice, layout } from '@/ui/Layout';
import { useErrorMessage } from '@/ui/States';
import { space } from '@/theme';
export default function Contact() {
  const { account } = useAuth(); const errorMessage = useErrorMessage();
  const [name, setName] = useState(account?.name ?? ''); const [email, setEmail] = useState(account?.email ?? ''); const [message, setMessage] = useState(''); const [error, setError] = useState('');
  const send = useMutation({ mutationFn: () => accountApi.contact({ name: name.trim(), email: email.trim(), message: message.trim() }), onSuccess: () => setMessage('') });
  return <KeyboardAvoidingView style={layout.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md }}>
    <Field label="Name" value={name} onChangeText={setName} />
    <Field label="Email (optional)" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
    <Field label="How can we help?" value={message} onChangeText={setMessage} multiline />
    {error || send.error ? <Notice tone="danger">{error || errorMessage(send.error)}</Notice> : null}
    {send.isSuccess ? <Notice>Your message has been sent.</Notice> : null}
    <Button title="Send message" loading={send.isPending} onPress={() => { setError(''); if (!name.trim() || !message.trim()) return setError('Name and message are required.'); if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address.'); send.mutate(); }} />
  </ScrollView></KeyboardAvoidingView>;
}
