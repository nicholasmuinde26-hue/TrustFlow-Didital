import SHARED_ROLES from '../../../shared/roles.json';
import { canManageBurialChamaSetup, canManageMembers, canManageSavingsShareout, canViewCommandCenter, canViewFullBooks } from '../permissions/permissions';

export type NavTab = 'home' | 'money' | 'chama' | 'inbox' | 'me';

export type WorkspaceShell = 'chama' | 'burial' | 'group' | 'business' | 'unsupported';

export type MobileNavItem = {
  key: string;
  tab: NavTab;
  // Label can be per-shell wording ({ chama, burial }) matching the web's
  // by(chama, burial) navigation — resolved in useMobileNav.
  label: string | { chama: string; burial?: string };
  icon: string;              // Ionicons glyph name
  module: string | null;     // null = always shown; must match workspace.modules key
  role?: string[];           // absent = all roles; e.g. ['chairperson','treasurer']
  gate?: (role: string, type: string) => boolean; // permission-helper gate (Permissions.js port)
  workspaceTypes?: string[]; // absent = all types
  shell?: WorkspaceShell;    // absent = both shells
  tier: 1 | 2 | 3;          // 1=member, 2=official, 3=read-only/future
  route?: string;            // expo-router route (future use)
  areaColor: string;         // hex colour matching web area colours
};

// Area colours matching the web
export const AREA_COLORS = {
  overview:   '#059669', // emerald-600
  people:     '#0ea5e9', // sky-500
  money:      '#f59e0b', // amber-500
  operations: '#8b5cf6', // violet-500
  settings:   '#64748b', // slate-500
  burial:     '#dc2626', // red-600
};

// Roles treated as "officials" for directory/leadership purposes — sourced
// from shared/roles.json (directoryOfficials) so web, mobile and backend
// cannot drift. auditor and committee_member hold official responsibilities.
export const OFFICIAL_ROLES = SHARED_ROLES.directoryOfficials;

export const MOBILE_NAV_REGISTRY: MobileNavItem[] = [
  // ── HOME tab ──────────────────────────────────────────────────────────
  { key: 'overview',         tab: 'home',  module: null,            icon: 'home-outline',          label: 'Home',                tier: 1, areaColor: AREA_COLORS.overview },

  // ── MONEY tab ─────────────────────────────────────────────────────────
  { key: 'wallet',           tab: 'money', module: 'finance_core',  icon: 'wallet-outline',        label: 'My Wallet',           tier: 1, shell: 'chama', areaColor: AREA_COLORS.money },
  { key: 'contributions',    tab: 'money', module: 'contributions', icon: 'cash-outline',          label: { chama: 'Contributions', burial: 'Welfare Contributions' }, tier: 1, areaColor: AREA_COLORS.money },
  { key: 'chama-contributions', tab: 'money', module: 'contributions', icon: 'reader-outline',    label: 'Chama Contributions', tier: 1, shell: 'chama', areaColor: AREA_COLORS.money },
  { key: 'savings',          tab: 'money', module: 'savings',       icon: 'save-outline',          label: 'Savings',             tier: 1, shell: 'chama', areaColor: AREA_COLORS.money },
  { key: 'savings-shareout', tab: 'money', module: 'savings_shareout', icon: 'exit-outline',      label: 'Share-Out',           tier: 2, shell: 'chama', gate: canManageSavingsShareout, areaColor: AREA_COLORS.money },
  { key: 'loans',            tab: 'money', module: 'loans',         icon: 'hand-left-outline',     label: { chama: 'Loans', burial: 'Emergency Loans' }, tier: 1, areaColor: AREA_COLORS.money },
  { key: 'payouts',          tab: 'money', module: 'payouts',       icon: 'swap-horizontal-outline',label: 'Payouts',              tier: 1, shell: 'chama', areaColor: AREA_COLORS.money },
  { key: 'withdrawals',      tab: 'money', module: 'withdrawals',   icon: 'arrow-down-circle-outline', label: 'Withdrawals',      tier: 1, areaColor: AREA_COLORS.money },
  { key: 'mgr',              tab: 'money', module: 'mgr',           icon: 'refresh-outline',       label: 'Merry-Go-Round',      tier: 1, shell: 'chama', areaColor: AREA_COLORS.money },
  { key: 'statements',       tab: 'money', module: 'finance_core',  icon: 'document-text-outline', label: 'Statements',          tier: 1, shell: 'chama', areaColor: AREA_COLORS.money },
  { key: 'fines',            tab: 'money', module: 'fines',         icon: 'alert-circle-outline',  label: 'Fines',               tier: 1, shell: 'chama', areaColor: AREA_COLORS.money },
  { key: 'transactions',     tab: 'money', module: 'finance_core',  icon: 'swap-horizontal-outline', label: 'Transactions',      tier: 2, shell: 'chama', areaColor: AREA_COLORS.money },
  { key: 'ledger',           tab: 'money', module: 'finance_core',  icon: 'book-outline',          label: 'Ledger',              tier: 2, shell: 'chama', gate: canViewFullBooks, areaColor: AREA_COLORS.money },
  { key: 'record-contribution', tab: 'money', module: 'contributions', icon: 'create-outline',   label: 'Record payment',      tier: 2, shell: 'chama', gate: canViewFullBooks, areaColor: AREA_COLORS.money },
  { key: 'finance-reports',  tab: 'chama', module: 'finance_core',  icon: 'stats-chart-outline',   label: 'Financial statements', tier: 3, shell: 'chama', gate: canViewFullBooks, areaColor: AREA_COLORS.money },
  { key: 'audit-log',        tab: 'chama', module: null,            icon: 'git-commit-outline',    label: 'Audit Log',           tier: 3, shell: 'chama', gate: canViewFullBooks, areaColor: AREA_COLORS.operations },
  { key: 'bank-accounts',    tab: 'money', module: 'finance_core',  icon: 'business-outline',      label: 'Bank Accounts',       tier: 2, shell: 'chama', gate: canViewFullBooks, areaColor: AREA_COLORS.money },
  { key: 'reconciliation',    tab: 'money', module: 'finance_core',  icon: 'git-compare-outline',   label: 'Reconciliation',      tier: 3, shell: 'chama', gate: canViewFullBooks, areaColor: AREA_COLORS.money },
  { key: 'adjustments',       tab: 'money', module: 'finance_core',  icon: 'options-outline',       label: 'Adjustments',         tier: 3, shell: 'chama', gate: canViewFullBooks, areaColor: AREA_COLORS.money },
  { key: 'shareout-policy',   tab: 'money', module: 'savings_shareout', icon: 'settings-outline',  label: 'Share-Out Policy',    tier: 3, shell: 'chama', gate: canManageSavingsShareout, areaColor: AREA_COLORS.money },
  { key: 'welfare-cover',    tab: 'money', module: 'burial_welfare',icon: 'heart-outline',         label: 'Welfare & Cover',     tier: 1, shell: 'burial', areaColor: AREA_COLORS.burial },
  { key: 'burial-cases',     tab: 'money', module: 'burial_welfare',icon: 'medical-outline',       label: 'Burial Cases',        tier: 1, shell: 'burial', areaColor: AREA_COLORS.burial },
  { key: 'burial-command',   tab: 'chama', module: 'burial_welfare',icon: 'pulse-outline',         label: 'Command Centre',      tier: 2, shell: 'burial', gate: canViewCommandCenter, areaColor: AREA_COLORS.burial },

  // ── CHAMA tab ─────────────────────────────────────────────────────────
  // People
  { key: 'members',          tab: 'chama', module: 'members',       icon: 'people-outline',        label: 'Members',             tier: 1, areaColor: AREA_COLORS.people },
  { key: 'officials',        tab: 'chama', module: 'officials',      icon: 'ribbon-outline',        label: 'Officials',           tier: 1, areaColor: AREA_COLORS.people },
  { key: 'trust-score',      tab: 'chama', module: 'trust',         icon: 'shield-checkmark-outline', label: 'Trust Score',      tier: 3, areaColor: AREA_COLORS.people },
  { key: 'disputes',         tab: 'chama', module: 'disputes',      icon: 'hammer-outline',        label: 'Disputes',            tier: 1, areaColor: AREA_COLORS.people },
  // Governance
  { key: 'meetings',         tab: 'chama', module: 'meetings',      icon: 'calendar-outline',      label: 'Meetings',            tier: 1, areaColor: AREA_COLORS.operations },
  { key: 'polls',            tab: 'chama', module: 'polls',         icon: 'bar-chart-outline',     label: 'Polls & Voting',      tier: 1, areaColor: AREA_COLORS.operations },
  { key: 'fundraising',      tab: 'chama', module: 'fundraising',   icon: 'megaphone-outline',     label: 'Fundraising',         tier: 1, areaColor: AREA_COLORS.operations },
  { key: 'equipment-hire',   tab: 'chama', module: 'equipment_hire',icon: 'construct-outline',     label: 'Equipment Hire',      tier: 1, areaColor: AREA_COLORS.operations },
  // Assets (Tier 3 — read-only first)
  { key: 'assets',           tab: 'chama', module: 'assets',        icon: 'business-outline',      label: 'Portfolio',           tier: 1, areaColor: AREA_COLORS.overview },
  // Reports (Tier 3)
  { key: 'reports',          tab: 'chama', module: 'finance_core',  icon: 'stats-chart-outline',   label: 'Reports',             tier: 3, gate: canViewFullBooks, areaColor: AREA_COLORS.money },
  { key: 'balance-sheet',    tab: 'chama', module: 'finance_core',  icon: 'receipt-outline',       label: 'Balance Sheet',       tier: 3, gate: canViewFullBooks, areaColor: AREA_COLORS.money },
  // Burial-specific
  { key: 'beneficiaries',    tab: 'chama', module: 'burial_welfare',icon: 'people-circle-outline', label: 'Beneficiaries',       tier: 1, shell: 'burial', areaColor: AREA_COLORS.burial },
  { key: 'member-statement', tab: 'chama', module: 'burial_welfare',icon: 'document-outline',      label: 'Member Statement',    tier: 1, shell: 'burial', areaColor: AREA_COLORS.burial },
  { key: 'legacy-imports',   tab: 'chama', module: 'burial_welfare',icon: 'cloud-upload-outline',  label: 'Legacy Imports',      tier: 2, shell: 'burial', areaColor: AREA_COLORS.burial },
  { key: 'burial-setup',     tab: 'chama', module: 'burial_welfare',icon: 'settings-outline',      label: 'Setup Wizard',        tier: 2, shell: 'burial', gate: canManageBurialChamaSetup, areaColor: AREA_COLORS.settings },

  // ── INBOX tab ─────────────────────────────────────────────────────────
  { key: 'chat',             tab: 'inbox', module: 'chat',          icon: 'chatbubbles-outline',   label: 'Chat',                tier: 1, areaColor: AREA_COLORS.operations },
  { key: 'notifications',    tab: 'inbox', module: null,            icon: 'notifications-outline', label: 'Notifications',       tier: 1, areaColor: AREA_COLORS.operations },
  { key: 'announcements',    tab: 'inbox', module: 'announcements', icon: 'megaphone-outline',     label: 'Announcements',       tier: 1, areaColor: AREA_COLORS.operations },

  // ── CONTRIBUTION-GROUP shell ──────────────────────────────────────────
  // Mirrors the web ContributionGroupLayout: members, contributions/fund,
  // meetings, polls — plus an organizer-only audit trail. module:null keeps
  // these visible regardless of the group's configured module list, matching
  // the web shell which exposes the same destinations unconditionally.
  { key: 'group-members',       tab: 'chama', module: null,            icon: 'people-outline',        label: 'Members',             tier: 1, shell: 'group', areaColor: AREA_COLORS.people },
  { key: 'group-contributions', tab: 'money', module: null,            icon: 'cash-outline',          label: 'Contributions',       tier: 1, shell: 'group', areaColor: AREA_COLORS.money },
  { key: 'group-fund',          tab: 'money', module: null,            icon: 'flag-outline',          label: 'Group Fund',          tier: 1, shell: 'group', areaColor: AREA_COLORS.money },
  { key: 'group-meetings',      tab: 'chama', module: null,            icon: 'calendar-outline',      label: 'Meetings',            tier: 1, shell: 'group', areaColor: AREA_COLORS.operations },
  { key: 'group-polls',         tab: 'chama', module: null,            icon: 'bar-chart-outline',     label: 'Polls & Voting',      tier: 1, shell: 'group', areaColor: AREA_COLORS.operations },
  { key: 'group-schedule',      tab: 'chama', module: null,            icon: 'time-outline',          label: 'Schedule',            tier: 1, shell: 'group', areaColor: AREA_COLORS.operations },
  { key: 'group-activity',      tab: 'chama', module: null,            icon: 'document-text-outline', label: 'Activity Log',        tier: 2, shell: 'group', areaColor: AREA_COLORS.operations },
  { key: 'group-updates',       tab: 'chama', module: null,            icon: 'receipt-outline',       label: 'Updates',             tier: 1, shell: 'group', areaColor: AREA_COLORS.money },
  { key: 'group-manage',        tab: 'chama', module: null,            icon: 'settings-outline',      label: 'Manage Group',        tier: 2, shell: 'group', gate: canManageMembers, areaColor: AREA_COLORS.settings },
  { key: 'group-settings',      tab: 'chama', module: null,            icon: 'create-outline',        label: 'Group Settings',      tier: 2, shell: 'group', gate: canManageMembers, areaColor: AREA_COLORS.settings },

  // ── BUSINESS shell ────────────────────────────────────────────────────
  // Mirrors the web business workspace: trading overview, sales/expenses,
  // stock, and the customer/supplier directories. POS, kitchen, rentals,
  // marketplace publishing and staff settings remain web-only for now.
  { key: 'biz-dashboard',   tab: 'chama', module: null, icon: 'storefront-outline',     label: 'Dashboard',           tier: 1, shell: 'business', areaColor: AREA_COLORS.overview },
  { key: 'biz-pos',         tab: 'chama', module: null, icon: 'cart-outline',           label: 'Point of Sale',        tier: 1, shell: 'business', areaColor: AREA_COLORS.money },
  { key: 'biz-sales',       tab: 'chama', module: null, icon: 'cash-outline',           label: 'Sales',               tier: 1, shell: 'business', areaColor: AREA_COLORS.money },
  { key: 'biz-expenses',    tab: 'chama', module: null, icon: 'receipt-outline',        label: 'Expenses',            tier: 1, shell: 'business', areaColor: AREA_COLORS.money },
  { key: 'biz-inventory',   tab: 'chama', module: null, icon: 'cube-outline',           label: 'Inventory',           tier: 1, shell: 'business', areaColor: AREA_COLORS.operations },
  { key: 'biz-customers',   tab: 'chama', module: null, icon: 'people-outline',         label: 'Customers',           tier: 1, shell: 'business', areaColor: AREA_COLORS.people },
  { key: 'biz-suppliers',   tab: 'chama', module: null, icon: 'briefcase-outline',      label: 'Suppliers',           tier: 1, shell: 'business', areaColor: AREA_COLORS.people },
  { key: 'biz-kitchen',     tab: 'chama', module: null, icon: 'restaurant-outline',     label: 'Kitchen',              tier: 2, shell: 'business', areaColor: AREA_COLORS.operations },
  { key: 'biz-rentals',     tab: 'chama', module: null, icon: 'home-outline',           label: 'Rentals',              tier: 2, shell: 'business', areaColor: AREA_COLORS.operations },
  { key: 'biz-staff',       tab: 'chama', module: null, icon: 'id-card-outline',        label: 'Staff',                tier: 2, shell: 'business', areaColor: AREA_COLORS.people },

  // ── ME tab ────────────────────────────────────────────────────────────
  { key: 'profile',          tab: 'me',    module: null,            icon: 'person-outline',        label: 'Profile',             tier: 1, areaColor: AREA_COLORS.settings },
  { key: 'billing',          tab: 'me',    module: null,            icon: 'card-outline',          label: 'Plan & Billing',      tier: 1, role: ['chairperson', 'treasurer'], areaColor: AREA_COLORS.settings },
  { key: 'security',         tab: 'me',    module: null,            icon: 'lock-closed-outline',   label: 'Security',            tier: 1, areaColor: AREA_COLORS.settings },
];
