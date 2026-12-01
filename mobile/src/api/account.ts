import { api } from './client';
import type { Account, SupportTicket } from './types';

export interface Notification {
  id: string; kind: string; title: string; body: string;
  href: string | null; readAt: string | null; createdAt: string;
}

export const accountApi = {
  update: (body: { name?: string; email?: string; notificationPreferences?: Record<string, boolean> }) =>
    api<{ account: Account }>('/api/auth/me', { method: 'PATCH', body }),
  notifications: () => api<{ notifications: Notification[]; unread: number }>('/api/notifications?limit=100'),
  markRead: (ids?: string[]) => api<{ unread: number }>('/api/notifications/read', { method: 'POST', body: ids ? { ids } : {} }),
  tickets: () => api<{ tickets: SupportTicket[] }>('/api/support/tickets'),
  contact: (body: { name: string; email: string; message: string }) => api('/api/contact', { method: 'POST', body }),
};
