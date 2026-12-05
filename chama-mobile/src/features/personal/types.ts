// Personal Space domain types — mirror backend/src/models/Personal*.js.
// All amounts arrive as numbers (the API layer converts Decimal128 server-side).

export type PersonalEntryType = 'income' | 'expense';
export type EntrySource = 'cash' | 'mpesa' | 'bank' | 'card' | 'other';
export type GoalType =
  | 'emergency_fund' | 'school_fees' | 'rent' | 'business_capital'
  | 'land' | 'general' | 'custom';
export type GoalStatus = 'active' | 'completed' | 'paused' | 'cancelled';
export type DebtDirection = 'borrowed' | 'lent';
export type DebtStatus = 'active' | 'settled' | 'written_off';
export type ObligationStatus = 'upcoming' | 'due_soon' | 'overdue' | 'paid' | 'waived';

export type PersonalEntry = {
  _id: string;
  entryType: PersonalEntryType;
  category: string;
  amount: number;
  currency: string;
  source: EntrySource | string;
  occurredAt: string;
  note?: string | null;
  goalId?: string | null;
  debtId?: string | null;
  reference?: string | null;
  createdAt?: string;
};

export type PersonalGoal = {
  _id?: string;
  id?: string;
  spaceId?: string;
  name: string;
  type: GoalType | string;
  targetAmount: number;
  savedAmount: number;
  currency?: string;
  targetDate?: string | null;
  source?: string;
  status: GoalStatus | string;
  note?: string | null;
  progress?: number;
  plan?: GoalPlan | null;
};

export type GoalPlan = {
  kind: 'fixed_interval' | 'week_52' | 'percent_of_income';
  amount?: number | null;
  percent?: number | null;
  frequency: 'weekly' | 'monthly';
  startDate: string;
  graceDays?: number;
  lastReminderPeriodKey?: string | null;
};

export type ChallengeTemplate = {
  key: string;
  name: string;
  description: string;
  goalType: string;
  plan: { kind: string; amount?: number; percent?: number; frequency: string; graceDays?: number };
  suggestedTarget: number;
};

export type GoalSchedulePeriod = {
  index: number;
  key: string;
  start: string;
  end: string;
  dueAt: string;
  lateAfter: string;
  required: number;
  actual: number;
  income: number;
  met: boolean;
  current: boolean;
  completed: boolean;
  judged: boolean;
};

export type GoalSchedule = {
  goal: PersonalGoal;
  plan: { kind: string; amount: number | null; percent: number | null; frequency: string; startDate: string; graceDays: number };
  periods: GoalSchedulePeriod[];
  summary: {
    currentStreak: number;
    freezesUsed: number;
    periodsJudged: number;
    periodsMet: number;
    amountDueNow: number;
    nextDueAt: string | null;
  };
};

export type PersonalObligation = {
  _id: string;
  title: string;
  category: string;
  amount: number;
  currency: string;
  dueDate: string;
  recurring?: 'none' | 'weekly' | 'monthly' | 'yearly' | string;
  status: ObligationStatus | string;
  note?: string | null;
  paidAt?: string | null;
};

export type PersonalBudget = {
  _id: string;
  category: string;
  period: 'weekly' | 'monthly' | string;
  amount: number;
  currency?: string;
  isOverall?: boolean;
  spent?: number;
  remaining?: number;
  percentUsed?: number;
  overBudget?: boolean;
};

export type PersonalDebt = {
  _id: string;
  direction: DebtDirection;
  counterparty: string;
  counterpartyUserId?: string | null;
  principal: number;
  outstanding: number;
  currency: string;
  reason?: string | null;
  dueDate?: string | null;
  status: DebtStatus | string;
  acknowledgedAt?: string | null;
  acknowledged?: boolean;
  overdue?: boolean;
  directionFromMyView?: DebtDirection;
  counterpartyPhone?: string | null;
  shareState?: 'draft' | 'shared' | 'acknowledged' | 'disputed';
};

export type IouShareStatus = {
  shared: boolean;
  expiresAt: string | null;
  lastViewedAt: string | null;
  remindersEnabled: boolean;
};

export type IouShareCreated = {
  token: string;
  url: string;
  expiresAt: string;
};

export type DebtRepayment = {
  _id: string;
  amount: number;
  paidAt: string;
  note?: string | null;
  source: string;
  confirmedAt?: string | null;
};

export type PersonalSummary = {
  currency: string;
  recorded: {
    net: number;
    totalIncome: number;
    totalExpense: number;
    monthIncome: number;
    monthExpense: number;
    bySource: { source: string; income: number; expense: number; net: number }[];
  };
  obligations: {
    upcoming: PersonalObligation[];
    unpaidTotal: number;
    dueNext30Days: number;
    overdueCount: number;
  };
  goals: PersonalGoal[];
  wallet: {
    exists: boolean;
    balance: number;
    reservedBalance: number;
    availableBalance: number;
    owner: string;
    heldBy: string;
    currency: string;
  };
  availableToSpend: number;
  disclaimer: string;
};

export type PersonalSpaceSettings = {
  currency?: string;
  timezone?: string;
  incomeDayOfWeek?: string | null;
};

export type PersonalSpace = {
  _id: string;
  userId: string;
  status: 'active' | 'suspended' | 'closed';
  settings: PersonalSpaceSettings;
  onboarding: {
    primaryGoal?: string | null;
    incomeType?: string | null;
    biggestChallenge?: string | null;
    savePreference?: string | null;
    completedAt?: string | null;
  };
};

export type PersonalEntryDraft = {
  _id: string;
  entryType: PersonalEntryType;
  category: string;
  amount: number;
  currency: string;
  source: string;
  occurredAt: string;
  counterparty?: string | null;
  note?: string | null;
  reference?: string | null;
  importSource: 'mpesa_sms' | 'ussd' | 'manual_import' | 'share_target' | string;
  unparsed?: boolean;
  goalId?: string | null;
  status: 'pending' | 'confirmed' | 'dismissed';
  createdAt?: string;
};

export type ImportDraftItem = {
  reference?: string;
  entryType?: PersonalEntryType;
  category?: string;
  amount?: number;
  occurredAt?: string;
  counterparty?: string;
  note?: string;
  source?: string;
  goalId?: string;
  importSource?: string;
  unparsed?: boolean;
};

export type MerchantRule = {
  _id: string;
  counterpartyKey: string;
  category: string;
  confirmations: number;
};

export type Paginated<T> = {
  entries?: T[];
  [key: string]: any;
};

export type EntriesPage = {
  entries: PersonalEntry[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
};

export type PersonalInsight = {
  id: string;
  tone: 'good' | 'warn' | 'bad' | 'info';
  title: string;
  detail?: string;
  metric?: { label: string; value: string };
};

export type InsightsResponse = {
  generatedAt: string;
  currency: string;
  insights: PersonalInsight[];
  disclaimer: string;
};

export type CalendarEvent = {
  id: string;
  kind: 'obligation' | 'goal_deadline' | 'income' | 'expense';
  date: string;
  title: string;
  amount: number;
  currency: string;
  status?: string;
  category?: string;
  recurring?: string;
  progress?: number;
};

export type CalendarResponse = {
  month: string;
  events: CalendarEvent[];
};

// ── Personal trust score ────────────────────────────────────────────────
export type TrustComponent = {
  value: number;
  weight: number;
  tier: 'self' | 'sms' | 'verified';
};

export type PersonalTrustScore = {
  status: 'building' | 'ready';
  score: number | null;
  grade: string | null;
  components: Record<string, TrustComponent>;
  componentsUsed: string[];
  overallTier: 'self' | 'sms' | 'verified';
  evidenceCapped: boolean;
  daysOfHistory: number;
  eventCount: number;
  checklist: string[];
  computedAt: string | null;
  shareToken?: string;
  shareExpiresAt: string | null;
  shareLog?: { action: string; at: string }[];
};

// ── Person-level verification ladder ────────────────────────────────────
export type VerificationView = {
  level: number;
  levelKey: 'L0' | 'L1' | 'L2' | 'L3' | 'L4';
  levelLabel: string;
  globalLevel: number;
  workspaceVouched: boolean;
  ageBand: 'unknown' | 'minor' | 'adult';
  signals: {
    phoneVerified: boolean;
    deviceBound: boolean;
    simSwapChecked: boolean;
    simSwapStatus?: 'clean' | 'swapped' | 'unknown' | '';
    networkAgeFlag: string;
  };
  identity: {
    status: string;
    method: string;
    provider?: string;
    providerRef?: string;
    verifiedAt?: string | null;
    failReason?: string;
    consentAt?: string | null;
  };
  unlocks: string[];
  nextSteps: { key: string; label: string; unlocks: string }[];
  limits?: { junior?: boolean; noLoans?: boolean; noOfficialRoles?: boolean; noUssd?: boolean; noIdCollection?: boolean };
  disclaimer: string;
};

// ── Junior guardian consent ─────────────────────────────────────────────
export type GuardianLinkView = {
  _id: string;
  status: 'pending' | 'active' | 'revoked';
  direction: 'i_am_minor' | 'i_am_guardian';
  otherName: string;
  guardianPhone: string;
  consentAt: string | null;
  createdAt: string;
};

export type GuardianLinksResponse = {
  asMinor: GuardianLinkView[];
  asGuardian: GuardianLinkView[];
};

export type GuardianInviteResult = {
  linkId: string;
  guardianName: string;
  status: string;
  message: string;
  minorName: string;
};

export type GuardianActivity = {
  minorName: string;
  consentAt: string;
  month: { income: number; expense: number; net: number; currency: string } | null;
  trustScore: { grade: string; score: number } | null;
  verificationLevel: string;
  note: string;
};

// ── Solo→group bridge suggestions ───────────────────────────────────────
export type PersonalNudge = {
  key: string;
  priority: number;
  title: string;
  body: string;
  ctaLabel: string;
  ctaRoute: string;
};

export type SuggestionsResponse = {
  nudges: PersonalNudge[];
  suppressed?: string;
  funnel: {
    stage: 'active' | 'shown' | 'clicked' | 'workspace_requested' | 'approved';
    request: { status: string; entityType: string; requestNumber?: string } | null;
  };
};
