import { useEffect, useMemo } from 'react';
import { TurboModuleRegistry } from 'react-native';
import { useMyOwed } from '../features/contributions/hooks';
import type { OwedItem } from '../features/contributions/api';
import { useWorkspace } from '../workspace/WorkspaceContext';
import { formatKes } from '../components/ui';

// Pushes the member's next-due snapshot to the Android home-screen widget.
// Android-only file (resolved via .android.tsx) — expo-widgets and the
// Jetpack Compose widget bundle never load on iOS/web.
//
// The widget module is required lazily inside try/catch: expo-widgets is a
// native module, so importing it in Expo Go (or before `expo prebuild` runs)
// throws "Cannot find native module 'ExpoWidgets'". Without the lazy require
// the whole app crashes on launch in Expo Go.

type WidgetHandle = { updateSnapshot: (snapshot: unknown) => void };

function hasWidgetNativeModule(): boolean {
  // Same registries expo-modules-core's requireOptionalNativeModule checks:
  // the JSI host object, then the TurboModule registry. Covers Expo Go AND
  // dev builds that predate the expo-widgets install.
  const expoModules = (globalThis as any).expo?.modules;
  if (expoModules?.ExpoWidgets) return true;
  try {
    return Boolean(TurboModuleRegistry?.get?.('ExpoWidgets'));
  } catch {
    return false;
  }
}

function loadWidget(): WidgetHandle | null {
  if (!hasWidgetNativeModule()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('./NextDueWidget') as { default?: WidgetHandle };
    return mod.default ?? null;
  } catch {
    return null;
  }
}

function pickNextDue(owed: any): { item: OwedItem | null; overdue: boolean } {
  const buckets = owed?.buckets;
  if (!buckets) return { item: null, overdue: false };
  const candidates: { item: OwedItem; overdue: boolean }[] = [];
  const push = (list: OwedItem[] | undefined, overdue: boolean) => {
    for (const item of list || []) {
      if (Number(item?.outstanding ?? 0) > 0) candidates.push({ item, overdue });
    }
  };
  push(buckets.overdue, true);
  push(buckets.due, false);
  push(buckets.upcoming, false);
  if (candidates.length === 0) return { item: null, overdue: false };
  candidates.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    const da = a.item.due_date ? new Date(a.item.due_date).getTime() : Number.MAX_SAFE_INTEGER;
    const db = b.item.due_date ? new Date(b.item.due_date).getTime() : Number.MAX_SAFE_INTEGER;
    if (da !== db) return da - db;
    return Number(b.item.outstanding) - Number(a.item.outstanding);
  });
  return { item: candidates[0].item, overdue: candidates[0].overdue };
}

export default function NextDueWidgetSync() {
  const { activeWorkspace } = useWorkspace();
  const owedQuery = useMyOwed();

  const snapshot = useMemo(() => {
    const { item, overdue } = pickNextDue(owedQuery.data);
    if (!item) {
      return { amount: '', dueLabel: '', groupName: activeWorkspace?.name || 'Chama' };
    }
    const outstanding = Number(item.outstanding ?? 0);
    let dueLabel = 'Due soon';
    if (overdue) {
      dueLabel = 'Overdue';
    } else if (item.due_date) {
      const d = new Date(item.due_date);
      if (!Number.isNaN(d.getTime())) {
        dueLabel = `Due ${d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}`;
      }
    }
    return {
      amount: formatKes(outstanding),
      dueLabel,
      groupName: activeWorkspace?.name || 'Chama',
    };
  }, [owedQuery.data, activeWorkspace?.name]);

  useEffect(() => {
    const widget = loadWidget();
    if (!widget) return;
    try {
      widget.updateSnapshot(snapshot);
    } catch {
      // Widget not registered yet (prebuild pending) — safe to ignore.
    }
  }, [snapshot]);

  return null;
}
