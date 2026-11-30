export type StreamKind = 'scheduled' | 'mgr' | 'savings' | 'cause' | 'fine' | 'loan';
export type StreamStatus = 'due' | 'overdue' | 'paid' | 'upcoming' | 'open';

export type MoneyStreamItem = {
  id: string;
  kind: StreamKind;
  title: string;
  subtitle?: string;
  icon: string;
  status: StreamStatus;
  amountDue: number;
  amountPaid?: number;
  targetAmount?: number;
  dueDate?: string;
  actionLabel: string;
  metadata?: Record<string, any>;
};
