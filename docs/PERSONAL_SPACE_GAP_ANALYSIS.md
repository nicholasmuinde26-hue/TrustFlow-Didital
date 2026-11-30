# Personal Space — Implementation & Infrastructure Gap Analysis

Verified against the actual repository (backend `src/`, frontend `chama-manager-frontend/`, `chama-mobile/`).

Status labels: **Verified** = implemented & wired · **Partial** = exists but incomplete · **Missing** = not implemented · **Needs review** = uncertain correctness.

---

## 1. Existing infrastructure — verified status

| Capability | Status | Evidence |
|---|---|---|
| Double-entry ledger | **Verified** | `FinancialAccount` (normal_balance enforced per account type, reserved_balance, owner-scoped unique indexes) + `FinancialTransaction` journal header + `LedgerEntry` rows |
| Atomic posting | **Verified** | `financeEngine.service.js` uses `mongoose.startSession()` + `startTransaction()`, with explicit catch-path failure marking for standalone Mongo |
| Balanced journals | **Verified** | Engine throws on `|debits − credits| > 0.000001` before posting |
| Immutability | **Partial** | `LedgerEntry` rows are append-only by design; no update endpoints found — but no DB-level enforcement, verify no service mutates posted journals |
| Idempotency | **Needs review** | PaymentIntent model exists; per-endpoint idempotency keys not audited |
| Reconciliation | **Verified** | `bankReconciliation.service.js`, `c2bReconciliation.service.js`, unmatched-payment admin queue |
| Tenant isolation | **Verified** | `owner_type`/`owner_id` scoping on all financial records; `OWNER_TYPES = ['Chama','ContributionGroup','Business']` |
| M-PESA | **Verified (broader than C2B)** | STK Push (collections), **B2C payouts already implemented**, callbacks, timeout URLs, query-with-retry. Reversal handling **needs review** |
| AI module | **Verified** | `ai.service.js`, `ai.llm.service.js`, `forecast.engine.js`, `insights.engine.js`, `suggestions.engine.js`, `chatbot.engine.js`, `ai.context.service.js` — currently workspace-scoped (`/:workspaceId/ai/insights`) |
| TrustOS security | **Verified** | Security events, trust profiles, risk scores, incidents, alert actions |
| Audit trails | **Verified** | `AuditLog`, `PlatformAdminAuditLog`, admin activity log |
| Notifications | **Verified** | In-app + Expo push + SMS/WhatsApp/email channels, `notifyWorkspace` pipeline |
| Workspace switcher | **Verified** | `WorkspaceSwitcher` component, per-workspace routes/layouts |
| Disputes | **Verified** | Chama-scoped + new platform mediation queue |

## 2. The core gap (confirmed)

`owner_type` enums allow only `Chama | ContributionGroup | Business` in both `FinancialAccount` and `FinancialTransaction`. **No individual/personal owner exists.** This is the single foundational change.

## 3. Critical architectural decision — tracking vs ledger

Personal Space must support **externally-held money** (cash in pocket, own bank, own M-PESA). Two layers:

- **Accounting layer** (existing): only real movements through supported rails.
- **Tracking layer** (new): user-recorded income/expenses/goals/budgets/debts — *records*, never ledger entries.

Goal progress ≠ reserved balance. A goal showing "KES 5,000 saved" must display its source (user-recorded vs platform-held) and must never imply custody.

## 4. New domain required

`personal-finance` module (backend):

| Model | Purpose |
|---|---|
| `PersonalSpace` | One per user: `userId` unique index, `status` (active/suspended/closed), settings (currency, timezone) |
| `PersonalGoal` | Savings goals: target, targetDate, recorded progress, linked obligations |
| `PersonalEntry` | Income/expense records: amount, category, date, source (`cash`/`mpesa`/`bank`/`other`), notes, optional receipt ref |
| `PersonalBudget` | Period budgets per category with spend tracking |
| `PersonalDebt` | Borrowed/lent: counterparty, direction, schedule, repayments, overdue |
| `FinancialObligation` | Bills with due dates (rent, school fees, loan repayments) — feeds available-to-spend |
| `PersonalCalendarEvent` | Derived or explicit financial calendar entries |

All carry `userId` (denormalized for indexing) — **never** resolved through workspace membership.

## 5. Required changes to existing models

- `FinancialAccount.owner_type` enum: add `'User'`
- `FinancialTransaction` `OWNER_TYPES`: add `'User'`
- `financeEngine` owner resolution: verify `owner_type: 'User'` resolves `owner_id` → `User._id` correctly
- `WorkspaceSwitcher`/workspace APIs: Personal Space is **not** a workspace — it's a separate surface; do not force it into workspace routing

## 6. Authorization invariants (must be enforced + tested)

1. One active PersonalSpace per user (unique `userId` index, idempotent provisioning)
2. Personal records resolve only via `req.user._id` — never via workspace membership
3. No cross-user access path exists (no admin "browse personal finances" without explicit audited permission)
4. Admin access to personal data requires `users`/`support` permission + audit log
5. Impersonation tokens (already read-only) can view Personal Space — acceptable, already audited
6. Suspended/closed PersonalSpace blocks writes, allows reads

## 7. Available-to-spend (deterministic, no AI needed)

```
available = recorded_balance − pending_obligations − reserved_goal_allocations − overdue_debts
```

Categories shown separately with source + last-updated: recorded cash, recorded digital, platform-held (if/when wallet exists), pending, earmarked.

## 8. AI integration

Extend existing `ai` module with a personal context builder: aggregates PersonalEntry/Goal/Budget/Debt/Obligation into a prompt context. Rules: AI never invents balances, never posts journals, never moves money, every recommendation cites its inputs. Deterministic TypeScript calculations first.

## 9. TrustOS integration

Add personal-finance risk signals: unusual entry velocity, bulk deletes, payment-detail changes, cross-user access attempts. Route through existing security events/trust profiles — no separate fraud engine.

## 10. First release scope (recommended)

**In:** PersonalSpace provisioning, income/expense entries, savings goals, obligations/bills list, dashboard with separated balance categories, available-to-spend, export CSV.

**Out (later phases):** budgets engine, debts manager, AI assistant, forecasting, document vault, marketplace, offline sync, real-money wallet.

## 11. Phase plan (each phase: security checks + acceptance criteria defined before code)

| Phase | Deliverable | Gate |
|---|---|---|
| 1 | `User` owner_type + PersonalSpace provisioning (idempotent) | Migration-safe, no regression on Chama/Business/Group owners |
| 2 | PersonalEntry + PersonalGoal + PersonalObligation CRUD + dashboard | Tenant isolation tests, ownership resolution tests |
| 3 | Available-to-spend + export | Reconciliation of displayed totals vs records |
| 4 | Budgeting + debts | — |
| 5 | AI context + insights | AI cannot mutate; recommendations cite data |
| 6 | Mobile Personal Space UI | — |
| 7 | Production assurance | Financial-integrity, concurrency, recovery tests |

## 12. Open product/compliance decisions

- Currency: KES-only at launch? Multi-currency later?
- Data retention/deletion policy for personal financial records
- Whether admins/support can ever view personal records (recommend: metadata only, contents require step-up + audit)
- Offline sync: deferred — needs conflict strategy
