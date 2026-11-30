import { I18nKey } from '../../constants/i18n';
import { ContributionPlan } from './api';

export type ContributionCategory =
  | 'dues'
  | 'savings'
  | 'rotation'
  | 'welfare'
  | 'shares'
  | 'target'
  | 'fee'
  | 'fine'
  | 'other';

export const CONTRIBUTION_CATEGORIES: Record<
  ContributionCategory,
  { label: string; labelKey: I18nKey; icon: string }
> = {
  dues:     { label: 'Regular dues',        labelKey: 'catDues',     icon: 'cash-outline' },
  savings:  { label: 'Savings',             labelKey: 'catSavings',  icon: 'save-outline' },
  rotation: { label: 'Merry-go-round',      labelKey: 'catRotation', icon: 'sync-outline' },
  welfare:  { label: 'Welfare & emergency', labelKey: 'catWelfare',  icon: 'heart-outline' },
  shares:   { label: 'Shares & investment', labelKey: 'catShares',   icon: 'trending-up-outline' },
  target:   { label: 'Target / project',    labelKey: 'catTarget',   icon: 'flag-outline' },
  fee:      { label: 'Fees',                labelKey: 'catFee',      icon: 'receipt-outline' },
  fine:     { label: 'Fines & penalties',   labelKey: 'catFine',     icon: 'alert-circle-outline' },
  other:    { label: 'Other',               labelKey: 'catOther',    icon: 'albums-outline' },
};

const LEGACY_CATEGORY_MAP: Record<string, ContributionCategory> = {
  mgr: 'rotation',
  savings: 'savings',
  welfare: 'welfare',
  shares: 'shares',
  registration: 'fee',
  annual_fee: 'fee',
  fine: 'fine',
};

export function planCategory(plan?: ContributionPlan | null): ContributionCategory {
  const behavior = plan?.behavior;
  if (behavior && behavior in CONTRIBUTION_CATEGORIES) {
    return behavior as ContributionCategory;
  }
  if (plan?.contribution_type === 'merry_go_round') return 'rotation';
  if (plan?.contribution_type === 'target') return 'target';
  const legacy = plan?.schedule?.category;
  if (legacy && legacy in LEGACY_CATEGORY_MAP) return LEGACY_CATEGORY_MAP[legacy];
  return 'dues';
}

export function categoryMeta(category: string) {
  return (
    CONTRIBUTION_CATEGORIES[category as ContributionCategory] ||
    CONTRIBUTION_CATEGORIES.other
  );
}

export function categoryLabelKey(category: string): I18nKey {
  return categoryMeta(category).labelKey;
}
