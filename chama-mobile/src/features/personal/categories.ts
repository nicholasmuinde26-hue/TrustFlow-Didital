// Category / source / goal-type vocabularies — ported verbatim from the web
// PersonalSpacePage so both clients validate and display the same values.
import type { EntrySource, GoalType } from './types';

export const ENTRY_CATEGORIES: Record<'income' | 'expense', string[]> = {
  income: ['salary', 'business', 'casual', 'gift', 'refund', 'other_income'],
  expense: [
    'food', 'transport', 'rent', 'utilities', 'school_fees', 'health',
    'loan_repayment', 'debt_payment', 'shopping', 'entertainment',
    'savings', 'other',
  ],
};

export const SOURCES: EntrySource[] = ['cash', 'mpesa', 'bank', 'card', 'other'];

export const GOAL_TYPES: GoalType[] = [
  'emergency_fund', 'school_fees', 'rent', 'business_capital', 'land', 'general', 'custom',
];

// Friendly labels for the goal templates shown as one-tap starters.
export const GOAL_TEMPLATES: { type: GoalType; label: string; icon: string }[] = [
  { type: 'emergency_fund', label: 'Emergency fund', icon: 'medical-outline' },
  { type: 'school_fees', label: 'School fees', icon: 'school-outline' },
  { type: 'rent', label: 'Rent reserve', icon: 'home-outline' },
  { type: 'business_capital', label: 'Business capital', icon: 'briefcase-outline' },
  { type: 'land', label: 'Land', icon: 'map-outline' },
  { type: 'general', label: 'General savings', icon: 'piggy-bank-outline' },
];

export const OBLIGATION_CATEGORIES = [
  'rent', 'utilities', 'school_fees', 'loan_repayment', 'insurance',
  'subscription', 'transport', 'medical', 'other',
];

export const BUDGET_PERIODS = ['weekly', 'monthly'] as const;

export const prettyCategory = (value?: string | null) =>
  String(value || 'other').replace(/_/g, ' ');
