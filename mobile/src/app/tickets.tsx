import { useT } from "@/i18n";
import { ScrollView } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { accountApi } from '@/api/account';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/ui/Button';
import { Card, layout } from '@/ui/Layout';
import { Text } from '@/ui/Text';
import { ErrorView, LoadingView, EmptyState } from '@/ui/States';
import { space } from '@/theme';
export default function Tickets() {
  const t = useT();
  const { account } = useAuth(); const router = useRouter();
  const query = useQuery({ queryKey: ['tickets', account?.id], queryFn: accountApi.tickets, enabled: !!account });
  if (!account) return <Button title={t("s_sign_in_for_support")} onPress={() => router.push('/sign-in')} />;
  if (query.isPending) return <LoadingView />;
  if (query.error) return <ErrorView error={query.error} onRetry={() => query.refetch()} />;
  return <ScrollView style={layout.screen} contentContainerStyle={{ padding: space.lg, gap: space.md }}>
    <Button title={t("s_create_support_ticket")} onPress={() => router.push('/support')} />
    {!query.data.tickets.length ? <EmptyState icon="help-buoy-outline" title={t("s_no_support_tickets")} /> : null}
    {query.data.tickets.map(ticket => <Card key={ticket.id}><Text variant="heading">{ticket.subject}</Text><Text variant="caption">{ticket.category} · {ticket.status.replace(/_/g, ' ')} · {new Date(ticket.createdAt).toLocaleDateString()}</Text><Text>{ticket.message}</Text></Card>)}
  </ScrollView>;
}
