import express from "express";
import cors from "cors";
import helmet from "helmet";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import env from "./config/env.js";
import { globalLimiter } from "./middleware/rateLimit.middleware.js";
import sanitizeRequest from "./middleware/sanitize.middleware.js";
import { maintenanceGuard } from "./services/platformSettings.service.js";

// ============================================================================
// ROUTES
// ============================================================================

// Authentication
import { authRoutes } from "./modules/auth/index.js";

// Admin & Workspace Requests
import { adminRoutes } from "./modules/admin/index.js";
import externalLoanAdminRoutes from "./modules/externalLoans/externalLoans.admin.routes.js";
import { securityRoutes } from "./modules/security/index.js";
import { workspaceRequestRoutes } from "./modules/workspaces/index.js";

// Workspace
import { workspaceRoutes } from "./modules/workspaces/index.js";
import { fineRoutes } from "./modules/fines/index.js";

// Chamas
import { chamaRoutes } from "./modules/chama/index.js";
import { chamaOperationsRoutes } from "./modules/chama/index.js";
import { chamaAssetRoutes } from "./modules/chamaAssets/index.js";
import { assetLeaseRoutes } from "./modules/chamaAssets/index.js";
import { assetComplianceRoutes } from "./modules/chamaAssets/index.js";
import { leadershipPinRoutes } from "./modules/leadership/index.js";
import { chamaInvitationRoutes } from "./modules/chama/index.js";
import { memberRoutes } from "./modules/member/index.js";
import { chamaContributionRoutes } from "./modules/chama/index.js";

// Contribution Groups
import { contributionGroupRoutes } from "./modules/contributionGroups/index.js";
import { publicGivingRoutes } from "./modules/publicGiving/index.js";
import { contributionFundRoutes } from "./modules/contributionGroups/index.js";
import { groupExpensesRoutes } from "./modules/contributionGroups/index.js";
import { contributionGroupPlanRoutes } from "./modules/contributionPlan/index.js";
import { contributionPlanRoutes } from "./modules/contributionPlan/index.js";
import { financialYearRoutes } from "./modules/contributionPlan/index.js";
import { yearEndRoutes } from "./modules/yearEnd/index.js";
import { contributionCalendarRoutes, standingOrderRoutes } from "./modules/contributionPlan/index.js";
import { billingRoutes } from "./modules/billing/index.js";
import { billingAdminRoutes } from "./modules/billing/index.js";
import { adminSupportRoutes } from "./modules/support/index.js";
import { complianceRoutes } from "./modules/compliance/index.js";
import { contributionPaymentRoutes, obligationDisputeRoutes } from "./modules/contributionPlan/index.js";
import mpesaRoutes from "./payment/providers/mpesa/mpesa.routes.js";
import { mpesaC2bRoutes } from "./modules/mpesaC2b/index.js";

// Finance
import { financeRoutes } from "./modules/finance/index.js";

// Payouts
import { payoutRoutes } from "./modules/payout/index.js";
import { withdrawalRoutes } from "./modules/withdrawal/index.js";
import { savingsShareoutRoutes } from "./modules/savingsShareout/index.js";
import { fineShareoutRoutes } from "./modules/fines/index.js";

// Chat

// Meetings

// Announcements

// Polls & Voting
import { mountRegisteredModuleRoutes } from "./modules/registry.js";

// Audit
import { auditRoutes } from "./modules/audit/index.js";

// Chama Trust Score (shareable score/report + public share-link view)
import { trustScoreRoutes } from "./modules/trustScore/index.js";
import { publicTrustScoreRoutes } from "./modules/trustScore/index.js";

// Official peer ratings (accountability)

// Disputes (accountability)
import { businessRoutes } from "./modules/business/index.js";
import { productRoutes } from "./modules/business/index.js";
import { cartRoutes } from "./modules/business/index.js";
import { loanRoutes } from "./modules/loans/index.js";
import externalLoanRoutes from "./modules/externalLoans/externalLoans.routes.js";
import { marketplaceRoutes } from "./modules/marketplace/index.js";
import { marketplaceAdminRoutes } from "./modules/marketplace/index.js";
import { marketplaceMerchantRoutes } from "./modules/marketplace/index.js";

// Notifications
import { notificationRoutes } from "./modules/notifications/index.js";
import notificationEventHandler from "./services/notificationEventHandler.service.js";

// Action Safety Engine
import actionSafetyRoutes from "./routes/actionSafety.routes.js";

// AI Assistant
import { aiRoutes } from "./modules/ai/index.js";

// MGR & Approvals Engine
import { mgrRoutes } from "./modules/mgr/index.js";
import { approvalRoutes } from "./modules/approval/index.js";

// Committee System
import { committeeRoutes } from "./modules/committee/index.js";

// Burial Chama
import { burialChamaRoutes } from "./modules/burialChama/index.js";

// USSD (general — standard chamas)
import { ussdRoutes } from "./modules/ussd/index.js";

// Chairperson Loan Settings
import { chairpersonLoanSettingsRoutes } from "./modules/chairperson/index.js";
import { workspaceModuleRoutes } from "./modules/workspaces/index.js";

// Platform Inquiries & Support
import { inquiryRoutes, adminInquiryRouter } from "./modules/inquiries/index.js";

// Bridges payment.completed/failed/cancelled events (contributions, MGR,
// savings) onto Socket.IO so the paying member's STK modal resolves the
// instant M-Pesa's callback lands, instead of only via HTTP polling.
import { registerPaymentSocketBridge } from "./payment/paymentSocketBridge.js";
import { registerPaymentNotificationHandler } from "./payment/paymentNotification.handler.js";
registerPaymentSocketBridge();


// ============================================================================
// ERROR MIDDLEWARE
// ============================================================================

import { notFound } from "./middleware/notFound.middleware.js";
import { errorHandler } from "./middleware/error.middleware.js";

// ============================================================================
// CREATE EXPRESS APP
// ============================================================================

const app = express();

// ============================================================================
// GLOBAL MIDDLEWARE
// ============================================================================

app.use(helmet());

// ============================================================================
// TRUST PROXY
// ============================================================================
// req.ip is used for the M-Pesa C2B IP allowlist and for rate limiting, and
// both are worthless if Express reports the load balancer's address for every
// request. Set TRUST_PROXY to the number of proxies in front of this app
// (1 for a single LB on Render/Railway/Heroku).
//
// Do NOT set this to `true` blindly: that trusts the entire X-Forwarded-For
// chain, letting a caller spoof their own source address and walk straight
// past both the allowlist and the limiter.
const trustProxy = process.env.TRUST_PROXY;
if (trustProxy) {
    app.set('trust proxy', Number.isNaN(Number(trustProxy)) ? trustProxy : Number(trustProxy));
}

// ============================================================================
// CORS
// ============================================================================
//
// This was `origin: true` with `credentials: true`, which reflects whatever
// Origin header the caller sends and tells the browser to allow credentialed
// requests to it. That is functionally "allow every website on the internet
// to make authenticated cross-origin calls on behalf of anyone logged in" —
// the exact thing the same-origin policy exists to prevent.
//
// Now an explicit allowlist from CORS_ALLOWED_ORIGINS.
const allowedOrigins = [...env.corsAllowedOrigins, ...env.marketplaceAllowedOrigins, ...env.givingAllowedOrigins];

if (!allowedOrigins.length && env.isProduction) {
    throw new Error(
        'CORS_ALLOWED_ORIGINS must be set in production (comma-separated list of exact origins).'
    );
}

app.use(
    cors({
        origin(origin, callback) {
            // Same-origin requests, curl, mobile apps and server-to-server
            // calls send no Origin header at all. CORS is a browser
            // protection, so there is nothing to enforce for these.
            if (!origin) return callback(null, true);

            if (allowedOrigins.includes(origin)) return callback(null, true);

            // In development, allow localhost on any port so the Vite dev
            // server doesn't need re-configuring every time its port moves.
            if (!env.isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
                return callback(null, true);
            }

            console.warn(`[cors] blocked origin: ${origin}`);
            return callback(new Error('Not allowed by CORS'));
        },
        credentials: true,
    })
);

// Body size limit raised from Express's 100kb default to accommodate
// base64-encoded profile photo uploads (see src/utils/userProfile.js —
// avatar_url is capped at ~2.8MB as a data URI string).
app.use(express.json({ limit: "5mb" }));

app.use(
    express.urlencoded({
        extended: true,
        limit: "5mb",
    })
);

// Strip MongoDB operator keys ($ne, $gt, dot-notation, __proto__) from
// every request before it reaches a route — cheap insurance now that
// there is no schema validation layer.
app.use(sanitizeRequest);

// ============================================================================
// RATE LIMITING
// ============================================================================
// Broad backstop across the whole API. Auth-specific, much tighter limits are
// applied per-route in auth.routes.js. See the note in the middleware about
// moving to a shared Redis store before running more than one instance.
app.use(globalLimiter);

// ============================================================================
// HEALTH CHECK
// ============================================================================

app.get("/api/v1/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "VeriCircle API is healthy",
        timestamp: new Date(),
    });
});

// Platform maintenance mode: blocks member traffic while admins stay reachable.
app.use("/api/v1", maintenanceGuard);

// ============================================================================
// AUTHENTICATION
// ============================================================================

app.use(
    "/api/v1/auth",
    authRoutes
);

// ============================================================================
// ADMIN PANEL & INQUIRIES
// ============================================================================

app.use(
    "/api/v1/admin/inquiries",
    adminInquiryRouter
);

app.use(
    "/api/v1/admin/marketplace",
    marketplaceAdminRoutes
);

// Platform revenue (Super Admin only) - mounted before the general admin router.
app.use("/api/v1/admin/billing", billingAdminRoutes);

// Kenya compliance console: AML transaction-monitoring alerts, SARs to
// the FIU, and the ODPC data-breach register.
app.use("/api/v1/admin/compliance", complianceRoutes);

// Platform support console: billing help, payment review, user tools, notes and cases.
app.use("/api/v1/admin/support", adminSupportRoutes);

app.use(
    "/api/v1/admin",
    adminRoutes
);
app.use("/api/v1/admin/external-loans", externalLoanAdminRoutes);

// TrustOS security intelligence: telemetry is evaluated continuously;
// the Security Admin consumes the explanations and controlled responses.
app.use("/api/v1/security", securityRoutes);

app.use(
    "/api/v1/inquiries",
    inquiryRoutes
);

// Personal Space — individual financial tracking (goals, entries,
// obligations). User-owned records, isolated from all workspaces.
import personalRoutes from "./modules/personal/personal.routes.js";
import publicIouRoutes from "./modules/personal/publicIou.routes.js";
import publicPersonalTrustRoutes from "./modules/personal/publicPersonalTrust.routes.js";
app.use("/api/v1/personal", personalRoutes);

// Person-level verification ladder (L0 phone → L4 ID). /me/verification.
import verificationRoutes from "./modules/verification/verification.routes.js";
app.use("/api/v1", verificationRoutes);

// ============================================================================
// WORKSPACE REQUESTS
// ============================================================================


app.use(
    "/api/v1/workspace-requests",
    workspaceRequestRoutes
);

// ============================================================================
// WORKSPACES
// ============================================================================

app.use(
    "/api/v1/workspaces",
    workspaceRoutes
);
app.use("/api/v1/workspaces", fineRoutes);
app.use("/api/v1/workspaces", obligationDisputeRoutes);

// ============================================================================
// CHAMAS
// ============================================================================

app.use(
    "/api/v1/chamas",
    chamaRoutes
);

app.use("/api/v1/chamas/:chamaId", chamaOperationsRoutes);
app.use("/api/v1/chamas/:chamaId/assets", chamaAssetRoutes);
app.use("/api/v1/chamas/:chamaId/leases", assetLeaseRoutes);
app.use("/api/v1/chamas/:chamaId/compliance-obligations", assetComplianceRoutes);
app.use("/api/v1/chamas/:chamaId/financial-years", financialYearRoutes);
app.use("/api/v1/chamas/:chamaId/year-end", yearEndRoutes);
app.use("/api/v1/chamas/:chamaId/contribution-calendar", contributionCalendarRoutes);
app.use("/api/v1/chamas/:chamaId/standing-orders", standingOrderRoutes);
app.use("/api/v1/chamas/:chamaId/billing", billingRoutes);

// ============================================================================
// LEADERSHIP DESK (PIN)
// ============================================================================
//
// Mounted on /api/v1/chamas (not /:chamaId) so the router owns its own
// "/:chamaId/leadership/..." paths, same pattern as memberRoutes below.
// These endpoints are how a leader OBTAINS a leadership session token —
// they are gated by role only, never by the session token itself.
// ============================================================================

app.use("/api/v1/chamas", leadershipPinRoutes);
app.use("/api/v1/chama-invitations", chamaInvitationRoutes);

// ============================================================================
// MEMBERS
// ============================================================================

app.use(
    "/api/v1/chamas",
    memberRoutes
);

// ============================================================================
// CHAMA-INTERNAL CONTRIBUTIONS (emergency / wedding / purchase, etc)
// ============================================================================
//
// Ad-hoc, cause-based contributions that live inside a Chama - separate
// from Savings, MGR, and the fixed/scheduled ContributionPlan. See
// modules/chama/chamaContribution.service.js.
// ============================================================================

app.use(
    "/api/v1/chamas",
    chamaContributionRoutes
);

// ============================================================================
// PAYOUTS
// ============================================================================

app.use(
    "/api/v1/chamas",
    payoutRoutes
);

// ============================================================================
// WITHDRAWALS (member-initiated, mirrors PAYOUTS above)
// ============================================================================

app.use(
    "/api/v1/chamas",
    withdrawalRoutes
);
app.use(
    "/api/v1/chamas",
    savingsShareoutRoutes
);
app.use("/api/v1/chamas", fineShareoutRoutes);
app.use("/api/v1/chamas", loanRoutes);
app.use("/api/v1/chamas", externalLoanRoutes);
app.use("/api/v1/chamas", chairpersonLoanSettingsRoutes);
app.use("/api/v1/chamas", workspaceModuleRoutes);

// ============================================================================
// CONTRIBUTION GROUPS
// ============================================================================

app.use(
    "/api/v1/contribution-groups",
    contributionGroupRoutes
);

app.use("/api/v1/giving", publicGivingRoutes);

app.use(
    "/api/v1/contribution-groups/:groupId/fund",
    contributionFundRoutes
);

app.use(
    "/api/v1/contribution-groups",
    groupExpensesRoutes
);

// ============================================================================
// CONTRIBUTION GROUP PLANS
// ============================================================================

app.use(
    "/api/v1/contribution-groups",
    contributionGroupPlanRoutes
);

// ============================================================================
// CONTRIBUTION PLANS
// ============================================================================

app.use(
    "/api/v1/contribution-plans",
    contributionPlanRoutes
);

// ============================================================================
// CONTRIBUTION PAYMENTS
// ============================================================================

app.use(
    "/api/v1/contributions",
    contributionPaymentRoutes
);

app.use(
    "/api/v1/mpesa",
    mpesaRoutes
);

app.use(
    "/api/v1/mpesa/c2b",
    mpesaC2bRoutes
);

// Card payments via Paystack — webhook only; initiation goes through
// PaymentService → providerRegistry like every other provider.
import paystackWebhookRoutes from "./modules/payments/paystack.routes.js";
app.use(
    "/api/v1/payments/paystack",
    paystackWebhookRoutes
);

app.use(
    "/api/v1/businesses",
    businessRoutes
);

app.use(
    "/api/v1/businesses",
    productRoutes
);

app.use(
    "/api/v1",
    cartRoutes
);

app.use(
    "/api/v1/marketplace",
    marketplaceRoutes
);

app.use(
    "/api/v1/businesses/:businessId/marketplace",
    marketplaceMerchantRoutes
);

// ============================================================================
// FINANCE ENGINE
// ============================================================================
//
// Mounted under:
//
// /api/v1/workspaces/:workspaceId/finance/*
//
// Examples
//
// GET    /finance/summary
// GET    /finance/accounts
// GET    /finance/transactions
// GET    /finance/ledger
// GET    /finance/trial-balance
// GET    /finance/balance-sheet
// GET    /finance/income-statement
// GET    /finance/cash-flow
//
// ============================================================================

app.use(
    "/api/v1/workspaces",
    financeRoutes
);

// ============================================================================
// PRESENCE
// ============================================================================
//
// GET  /workspaces/:workspaceId/presence        who's been seen recently
// POST /workspaces/:workspaceId/presence/ping   "I'm here" heartbeat
//
// ============================================================================

import presenceRoutes from "./modules/presence/presence.routes.js";
app.use("/api/v1/workspaces", presenceRoutes);

mountRegisteredModuleRoutes(app);

// ============================================================================
// POLLS & VOTING
// ============================================================================
//
// GET    /workspaces/:workspaceId/polls                  list polls
// POST   /workspaces/:workspaceId/polls                  create poll (draft, or open if an official publishes immediately)
// GET    /workspaces/:workspaceId/polls/:pollId          poll detail + results
// PUT    /workspaces/:workspaceId/polls/:pollId/publish  open a draft poll for voting
// POST   /workspaces/:workspaceId/polls/:pollId/votes    cast a vote
// PUT    /workspaces/:workspaceId/polls/:pollId/close    close a poll early and tally it
// DELETE /workspaces/:workspaceId/polls/:pollId          cancel a draft/open poll
//
// ============================================================================


// ============================================================================
// AI ASSISTANT
// ============================================================================
//
// GET  /workspaces/:workspaceId/ai/insights
// GET  /workspaces/:workspaceId/ai/suggestions
// GET  /workspaces/:workspaceId/ai/overview
// POST /workspaces/:workspaceId/ai/chat
//
// In-house, rule-based (no third-party AI API) — see modules/ai for details.
// ============================================================================

app.use(
    "/api/v1/workspaces",
    aiRoutes
);

// ============================================================================
// CHAT
// ============================================================================
//
// REST API
//
// GET    /api/v1/chat/workspace/:workspaceId
// GET    /api/v1/chat/workspace/:workspaceId/search
//
// Realtime communication is handled separately
// by Socket.IO in socketServer.js.
//
// ============================================================================

// ============================================================================
// AUDIT LOGS
// ============================================================================

app.use(
    "/api/v1/chamas",
    auditRoutes
);
app.use(
    "/api/v1/contribution-groups",
    auditRoutes
);

// ============================================================================
// CHAMA TRUST SCORE — shareable score/report, peer ratings, disputes
// ============================================================================
//
// A single exportable artifact a chama can hand to a bank, a SACCO
// federation, or a prospective member — see chamaTrustScore.service.js.
// Peer ratings (officialRatingRoutes) and disputes (disputeRoutes) are
// the "official accountability" inputs that, alongside repayment/KYC/
// audit-integrity data, feed that score.
//
// GET  /api/v1/chamas/:chamaId/trust-score
// POST /api/v1/chamas/:chamaId/trust-score/generate
// POST /api/v1/chamas/:chamaId/trust-score/:trustScoreId/share
// GET  /api/v1/chamas/:chamaId/officials
// POST /api/v1/chamas/:chamaId/officials/:membershipId/ratings
// POST /api/v1/chamas/:chamaId/disputes
//
// GET  /api/v1/public/trust-score/:token   <- no auth, for banks/SACCOs
//
// ============================================================================

app.use(
    "/api/v1/chamas",
    trustScoreRoutes
);
app.use(
    "/api/v1/public/trust-score",
    publicTrustScoreRoutes
);

// Public IOU links — counterparty views/acknowledges/disputes a personal
// debt record with no account. Token-gated + rate-limited.
app.use("/api/v1/public/iou", publicIouRoutes);

// Public personal trust score — solo user shares grade + components with a
// prospective chama/lender. Token-gated + rate-limited.
app.use("/api/v1/public/personal-trust", publicPersonalTrustRoutes);

// ============================================================================
// NOTIFICATIONS
// ============================================================================

app.use(
    "/api/v1/notifications",
    notificationRoutes
);

// ============================================================================
// ACTION SAFETY ENGINE
// ============================================================================

app.use(
    "/api/v1/actions",
    actionSafetyRoutes
);

// MGR Workflow & Approvals Engine
app.use("/api/v1/mgr", mgrRoutes);
app.use("/api/v1/approvals", approvalRoutes);

// Committee System
app.use("/api/v1/committees", committeeRoutes);

// Burial Chama
app.use("/api/v1/burial-chama", burialChamaRoutes);

// USSD (general — standard chamas)
app.use("/api/v1/ussd", ussdRoutes);

// Initialize notification event listeners
notificationEventHandler.initializeEventListeners();
registerPaymentNotificationHandler();

// ============================================================================
// STATIC FRONTENDS — one domain hosts all three SPAs:
//   /            → chama-manager-frontend (everything not claimed below)
//   /retail|/rentals|/services|/food[/...] , /stores/*, /track,
//   /marketplace/*, /businesses/* → marketplace-web
//   /giving/     → giving-web
// Marketplace category slugs are the fixed hub set seeded in
// marketplace.service.js — add new hub slugs to MARKETPLACE_PATH_RE if the
// catalog grows. Each app's vite build uses a matching asset `base` and
// router `basename`; mounts only exist when the dist folder is present.
// ============================================================================

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "../..");

const MARKETPLACE_PATH_RE = /^\/(retail|rentals|services|food|stores|businesses|track|marketplace)(\/|$)/;

const staticApps = [
  { base: "/giving", dir: path.join(webRoot, "giving-web", "dist") },
  { base: "/marketplace", dir: path.join(webRoot, "marketplace-web", "dist") },
  { base: "", dir: path.join(webRoot, "frontend", "chama-manager-frontend", "dist") },
];

const spaIndexes = {};
for (const spa of staticApps) {
  if (!fs.existsSync(path.join(spa.dir, "index.html"))) continue;
  spaIndexes[spa.base || "/"] = path.join(spa.dir, "index.html");
  if (spa.base) app.use(spa.base, express.static(spa.dir));
  else app.use(express.static(spa.dir));
}

// SPA fallbacks — client-side routes have no file on disk, so serve each
// app's index.html. /api/* is excluded so unknown API routes still 404.
app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  if (req.path.startsWith("/api")) return next();
  const index =
    req.path === "/giving" || req.path.startsWith("/giving/")
      ? spaIndexes["/giving"]
      : MARKETPLACE_PATH_RE.test(req.path)
        ? spaIndexes["/marketplace"]
        : spaIndexes["/"];
  if (!index) return next();
  res.sendFile(index);
});

// ============================================================================
// 404 HANDLER
// ============================================================================

app.use(notFound);

// ============================================================================
// GLOBAL ERROR HANDLER
// ============================================================================

app.use(errorHandler);

// ============================================================================
// EXPORT
// ============================================================================

export default app;
