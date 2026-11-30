import React, { createContext, useContext } from 'react';
import { usePinSession } from '../../leadership/usePinSession';

type PinSession = ReturnType<typeof usePinSession>;

const LeadershipSessionContext = createContext<PinSession | null>(null);

// Shares ONE PIN session across every screen under app/leadership/ —
// previously each screen would have had to re-unlock. The desk token
// itself lives in leadershipBridge (memory only); this context carries
// the React-side authenticated flag + expiry timer.
export function LeadershipSessionProvider({ children }: { children: React.ReactNode }) {
  const session = usePinSession();
  return (
    <LeadershipSessionContext.Provider value={session}>
      {children}
    </LeadershipSessionContext.Provider>
  );
}

export function useLeadershipSession(): PinSession {
  const ctx = useContext(LeadershipSessionContext);
  if (!ctx) throw new Error('useLeadershipSession must be used inside app/leadership/_layout');
  return ctx;
}
