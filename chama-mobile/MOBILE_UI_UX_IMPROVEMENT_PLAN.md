# Chama Mobile UI/UX Improvement & Feature Wiring Plan

**A comprehensive plan to wire up all features and improve the mobile app UI/UX.**

---

## Current State Analysis

### Existing Features (in src/features)
- ✅ **Finance**: WalletCard, StreamCard, SmartPaymentChooserSheet - wired in Money tab
- ✅ **Members**: GroupSnapshotCard - wired in Chama tab
- ✅ **Audit**: TrustAuditSection - wired in Chama tab
- ⚠️ **Contributions**: API and hooks exist, but no dedicated screen
- ⚠️ **Loans**: API and hooks exist, but no dedicated screen
- ⚠️ **Meetings**: API and hooks exist, but no dedicated screen
- ⚠️ **Polls**: API and hooks exist, but no dedicated screen
- ⚠️ **TrustScore**: API and hooks exist, but no dedicated screen

### Current Tabs
1. **Home (index)**: Dashboard with contributions, wallet, recent activity
2. **Money**: Wallet, streams (contributions, loans, savings, causes)
3. **Chama**: Group snapshot, navigation to features (not wired)
4. **Chat (Inbox)**: Notifications, announcements, chat placeholder
5. **Me**: Profile, workspace switcher, settings

### UI/UX Issues
1. **Congested**: Some screens have too much information
2. **Not wired**: Feature navigation in Chama tab doesn't go anywhere
3. **Inconsistent**: Different spacing and card styles across screens
4. **Missing screens**: No dedicated screens for members, meetings, polls, etc.
5. **No navigation depth**: Features need their own screens with back navigation

---

## Proposed Navigation Structure

### Tab Navigation (Bottom)
- **Home**: Dashboard
- **Money**: Wallet & payments
- **Chama**: Group features hub
- **Inbox**: Notifications & chat
- **Me**: Profile & settings

### Chama Tab Sub-Screens (Stack Navigation)
```
Chama (tab)
├── Members List
│   ├── Member Detail
│   └── Add Member (officials only)
├── Meetings
│   ├── Meeting Detail
│   └── Create Meeting (officials only)
├── Polls
│   ├── Poll Detail
│   └── Vote
├── Trust Score
│   └── Trust Score Detail
└── [Other features as added]
```

### Money Tab Sub-Screens
```
Money (tab)
├── Contribution History
├── Loans
│   ├── Loan Detail
│   └── Apply for Loan
├── Savings
└── [Other financial features]
```

---

## UI/UX Design Principles

### 1. Spacing & Layout
- **Content padding**: 16px on sides, 20px between sections
- **Card padding**: 16px internal
- **Card radius**: 16px rounded corners
- **Section spacing**: 24px between major sections
- **Item spacing**: 12px between list items

### 2. Typography Hierarchy
- **Page title**: 28px, font-weight 900, letter-spacing -0.5
- **Section label**: 12px, font-weight 800, letter-spacing 1, uppercase
- **Card title**: 17px, font-weight 800
- **Card subtitle**: 14px, font-weight 500
- **Body text**: 15px, font-weight 400
- **Caption**: 13px, font-weight 400, color muted

### 3. Color System
```javascript
colors = {
  green: '#10b981',      // Primary brand color
  greenDark: '#059669',
  greenLight: '#d1fae5',
  mint: '#d1fae5',       // Background for green accents
  ink: '#0f172a',        // Primary text
  muted: '#64748b',      // Secondary text
  paper: '#f8fafc',      // Light background
  white: '#ffffff',
  line: '#e2e8f0',       // Borders
  red: '#ef4444',        // Errors
  yellow: '#f59e0b',     // Warnings
}
```

### 4. Card System
- **Standard card**: white background, 1px border, 16px padding, 16px radius
- **Primary card**: green background, white text
- **Inset card**: no border, lighter background
- **Action card**: tappable with pressed state (opacity 0.85)

### 5. Button System
- **Primary button**: green background, white text, 48px height, 14px radius
- **Secondary button**: white background, green text, border
- **Icon button**: circular, 44px size
- **Link button**: green text, no background

### 6. Icon System
- Use Ionicons consistently
- Icon size: 20px for cards, 22px for buttons, 24px for headers
- Icon colors: green for primary, muted for secondary, ink for accents

### 7. Loading States
- **Skeleton cards**: Animated placeholders for cards
- **Loading indicators**: For lists and detail views
- **Progressive loading**: Show initial data, load rest in background

### 8. Empty States
- **Icon**: Large icon centered
- **Title**: Bold, centered
- **Description**: Muted, centered
- **Action**: Optional button to take action

### 9. Error States
- **Error card**: Red icon, title, hint
- **Retry action**: Tappable to refresh
- **Context**: Explain what went wrong

### 10. Navigation UX
- **Smooth transitions**: slide_from_right for forward, slide_from_left for back
- **Breadcrumbs**: Not needed in mobile, but keep clear back buttons
- **Gesture navigation**: Support swipe back
- **Modal presentations**: slide_from_bottom for modals

---

## Implementation Plan

### Phase 1: Create Missing Feature Screens (Priority 1)

#### 1.1 Members List Screen
**File**: `app/(tabs)/chama/members.tsx`

**Features**:
- List all members with avatar, name, role, status
- Search/filter functionality
- Pull to refresh
- Tap to view member detail
- Add member button (officials only)

**Layout**:
```
Header: "Members" + Search bar
Section: "Active Members" (scrollable list)
Section: "Inactive Members" (collapsible)
Floating Action Button: Add member (officials)
```

#### 1.2 Member Detail Screen
**File**: `app/(tabs)/chama/members/[id].tsx`

**Features**:
- Profile card with avatar, name, phone, role
- Contribution summary (total, last payment, arrears)
- Beneficiaries list
- Contact actions (call, message)
- Edit member (officials only)

**Layout**:
```
Header: Back button + Member name
Profile Card: Avatar, name, role, status
Section: "Contributions" (summary)
Section: "Beneficiaries" (list)
Section: "Contact" (call, message buttons)
```

#### 1.3 Meetings Screen
**File**: `app/(tabs)/chama/meetings.tsx`

**Features**:
- List of upcoming and past meetings
- Meeting details (date, time, location, agenda)
- RSVP status
- Create meeting button (officials only)

**Layout**:
```
Header: "Meetings" + Calendar icon
Section: "Upcoming" (cards)
Section: "Past" (collapsible list)
Floating Action Button: Create meeting (officials)
```

#### 1.4 Meeting Detail Screen
**File**: `app/(tabs)/chama/meetings/[id].tsx`

**Features**:
- Meeting info (date, time, location, agenda)
- Attendees list
- RSVP action
- Minutes document (if available)
- Edit meeting (officials only)

**Layout**:
```
Header: Back button + Meeting title
Info Card: Date, time, location
Section: "Agenda" (list)
Section: "Attendees" (list)
Action Button: RSVP / Edit
```

#### 1.5 Polls Screen
**File**: `app/(tabs)/chama/polls.tsx`

**Features**:
- List of open and closed polls
- Poll question, options, end date
- Vote status
- Results view (after voting)
- Create poll button (officials only)

**Layout**:
```
Header: "Polls" + Filter icon
Section: "Open" (cards with vote buttons)
Section: "Closed" (cards with results)
Floating Action Button: Create poll (officials)
```

#### 1.6 Poll Detail Screen
**File**: `app/(tabs)/chama/polls/[id].tsx`

**Features**:
- Poll question and description
- Options with radio buttons (if open)
- Results with progress bars (if closed)
- Vote count
- End date
- Edit poll (officials only)

**Layout**:
```
Header: Back button + Poll title
Question Card: Question text
Options List: Radio buttons or progress bars
Section: "Details" (end date, vote count)
Action Button: Submit vote / Edit
```

#### 1.7 Trust Score Screen
**File**: `app/(tabs)/chama/trust-score.tsx`

**Features**:
- Overall trust score (0-100)
- Score breakdown (payments, attendance, etc.)
- Accountability metrics
- Peer ratings
- Share score button

**Layout**:
```
Header: Back button + "Trust Score"
Hero Card: Large score display, color-coded
Section: "Score Breakdown" (metrics)
Section: "Peer Ratings" (list)
Action Button: Share score
```

### Phase 2: Wire Up Navigation in Chama Tab (Priority 1)

**Update**: `app/(tabs)/chama.tsx`

**Changes**:
- Connect each nav row to its screen using `router.push()`
- Add proper navigation handling
- Pass necessary params (workspaceId, etc.)

### Phase 3: Improve Existing Screens (Priority 2)

#### 3.1 Home Screen Improvements
- Reduce visual clutter
- Improve spacing between sections
- Add section dividers
- Make "Recent Activity" collapsible
- Add empty state for no activity

#### 3.2 Money Screen Improvements
- Simplify streams list
- Better visual hierarchy
- Improve filter UI
- Add empty states for each stream type
- Better loading states

#### 3.3 Chat Screen Improvements
- Add proper chat screen (not just placeholder)
- Real-time messaging with Socket.IO
- Message bubbles
- Typing indicators
- Read receipts

#### 3.4 Me Screen Improvements
- Add more profile options
- Add notification preferences
- Add app settings
- Add about section
- Better organization

### Phase 4: Create Reusable Components (Priority 2)

#### 4.1 Screen Header Component
- Back button
- Title
- Action button (optional)
- Consistent across all screens

#### 4.2 List Item Component
- Avatar/icon
- Title
- Subtitle
- Right action/chevron
- Consistent styling

#### 4.3 Section Header Component
- Label
- Action button (optional)
- Consistent spacing

#### 4.4 Empty State Component
- Icon
- Title
- Description
- Action button (optional)

#### 4.5 Loading Skeleton Component
- Skeleton cards
- Skeleton lists
- Animated

#### 4.6 Error State Component
- Error icon
- Title
- Description
- Retry button

### Phase 5: Add Polish & Animations (Priority 3)

#### 5.1 Micro-interactions
- Haptic feedback on taps
- Smooth transitions
- Loading animations
- Success animations

#### 5.2 Gesture Support
- Swipe to refresh
- Swipe actions on list items
- Pull to refresh on all screens

#### 5.3 Accessibility
- Accessibility labels
- Accessibility hints
- Screen reader support
- Dynamic type support

#### 5.4 Dark Mode
- Add dark mode support
- Color system for dark mode
- Auto-switch based on system

---

## File Structure After Implementation

```
app/
├── (auth)/
│   └── login.tsx
├── (tabs)/
│   ├── _layout.tsx
│   ├── index.tsx (Home)
│   ├── money.tsx
│   ├── chama.tsx (Hub)
│   │   ├── members.tsx
│   │   ├── members/
│   │   │   └── [id].tsx
│   │   ├── meetings.tsx
│   │   ├── meetings/
│   │   │   └── [id].tsx
│   │   ├── polls.tsx
│   │   ├── polls/
│   │   │   └── [id].tsx
│   │   └── trust-score.tsx
│   ├── chat.tsx
│   │   └── [roomId].tsx (Chat detail)
│   └── me.tsx
├── contribute.tsx (Modal)
├── _layout.tsx
├── index.tsx
├── modal.tsx
└── +html.tsx

src/
├── components/
│   ├── ui/
│   │   ├── Screen.tsx
│   │   ├── Card.tsx
│   │   ├── Button.tsx
│   │   ├── Input.tsx
│   │   ├── etc.
│   ├── ScreenHeader.tsx (NEW)
│   ├── ListItem.tsx (NEW)
│   ├── SectionHeader.tsx (NEW)
│   ├── EmptyState.tsx (IMPROVED)
│   ├── LoadingSkeleton.tsx (NEW)
│   └── ErrorState.tsx (NEW)
├── features/
│   ├── members/
│   │   ├── api.ts
│   │   ├── hooks.ts
│   │   └── components/
│   │       ├── GroupSnapshotCard.tsx
│   │       ├── MemberCard.tsx (NEW)
│   │       └── MemberList.tsx (NEW)
│   ├── meetings/
│   │   ├── api.ts
│   │   ├── hooks.ts
│   │   └── components/
│   │       ├── MeetingCard.tsx (NEW)
│   │       └── MeetingList.tsx (NEW)
│   ├── polls/
│   │   ├── api.ts
│   │   ├── hooks.ts
│   │   └── components/
│   │       ├── PollCard.tsx (NEW)
│   │       └── PollOption.tsx (NEW)
│   └── [other features]
└── navigation/
    └── useMobileNav.ts
```

---

## Implementation Order

1. **Week 1**: Create reusable components (ScreenHeader, ListItem, SectionHeader, etc.)
2. **Week 2**: Create Members List and Member Detail screens
3. **Week 3**: Create Meetings and Meeting Detail screens
4. **Week 4**: Create Polls and Poll Detail screens
5. **Week 5**: Create Trust Score screen
6. **Week 6**: Wire up navigation in Chama tab
7. **Week 7**: Improve Home screen UI/UX
8. **Week 8**: Improve Money screen UI/UX
9. **Week 9**: Implement Chat screen with Socket.IO
10. **Week 10**: Improve Me screen UI/UX
11. **Week 11**: Add animations and micro-interactions
12. **Week 12**: Add dark mode support
13. **Week 13**: Accessibility improvements
14. **Week 14**: Testing and bug fixes

---

## Success Criteria

### Functional
- ✅ All features are accessible from Chama tab
- ✅ All screens have proper navigation
- ✅ All screens have loading states
- ✅ All screens have error handling
- ✅ All screens have empty states
- ✅ Real-time updates work (Socket.IO)

### UI/UX
- ✅ Consistent spacing across all screens
- ✅ Consistent typography hierarchy
- ✅ No visual clutter
- ✅ Smooth transitions
- ✅ Haptic feedback on actions
- ✅ Intuitive navigation

### Performance
- ✅ Fast load times
- ✅ Smooth scrolling
- ✅ No janky animations
- ✅ Efficient data fetching
- ✅ Proper caching

### Accessibility
- ✅ Screen reader support
- ✅ Proper accessibility labels
- ✅ Dynamic type support
- ✅ Sufficient contrast ratios
- ✅ Touch targets at least 44px

---

## Notes

- Use Expo Router for all navigation
- Follow Expo best practices (check docs for current SDK version)
- Use TanStack Query for data fetching
- Use proper TypeScript types
- Test on both iOS and Android
- Use Expo Go for development, create dev build for native modules
