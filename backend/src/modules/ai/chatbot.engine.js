import { generateInsights } from "./insights.engine.js";
import { generateSuggestions } from "./suggestions.engine.js";

/**
 * ============================================================
 * IN-HOUSE CHATBOT ENGINE
 * ============================================================
 *
 * A deterministic, keyword/intent-matching assistant — not a
 * hosted LLM. Every answer is generated from the workspace's
 * real, current data (via ai.context.service). Nothing here is
 * invented; if we don't have data for something, we say so.
 *
 * Matching is score-based rather than first-match: each intent
 * carries trigger phrases (substring) and keywords (whole
 * tokens, English + Swahili/Sheng). The highest score wins and
 * there is always a floor — anything the member types gets a
 * useful reply, never a dead end.
 * ============================================================
 */

const money = (n) => Number(n || 0).toLocaleString("en-KE", { maximumFractionDigits: 0 });

function normalize(text) {
  return (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text) {
  return new Set(normalize(text).split(" ").filter(Boolean));
}

const INTENTS = [
  {
    name: "greeting",
    social: true,
    triggers: ["good morning", "good afternoon", "good evening", "how are you", "how is it going"],
    words: ["hi", "hello", "hey", "yo", "sup", "jambo", "habari", "sasa", "niaje", "mambo", "shikamoo"],
    handle: (ctx) =>
      `Hi! I'm the assistant for ${ctx.workspaceName}. Ask me about balances, contributions, loans, meetings, savings, or say "insights" for a full rundown. Unaweza kuniuliza kwa Kiingereza au Kiswahili.`,
  },
  {
    name: "thanks",
    social: true,
    triggers: ["thank you", "thanks a lot", "appreciated"],
    words: ["thanks", "thankyou", "asante", "shukran", "pole"],
    handle: () => `You're welcome! Anything else about ${"this workspace"} you'd like to know?`,
  },
  {
    name: "ack",
    social: true,
    triggers: [],
    words: ["ok", "okay", "yes", "no", "sure", "sawa", "sawa sawa", "poa", "sharp", "right", "correct", "exactly", "ndiyo", "hapana"],
    handle: () => `Got it. What would you like to know next — balances, contributions, loans, or meetings?`,
  },
  {
    name: "about",
    social: true,
    triggers: ["who are you", "what are you", "what is this", "about you", "your name"],
    words: ["assistant", "bot", "robot", "ai", "unaitwa", "wewe"],
    handle: (ctx) =>
      `I'm the built-in assistant for ${ctx.workspaceName} — I answer questions using this workspace's live data (balances, contributions, loans, meetings). No guesswork, no external AI service.`,
  },
  {
    name: "help",
    social: true,
    triggers: ["what can you do", "what do you do", "how do you work", "commands", "abilities", "capabilities"],
    words: ["help", "commands", "options", "features"],
    handle: () =>
      `I can help with things like:\n• "What's our balance?" / "Salio la chama?"\n• "Who's overdue?" / "Nani hajalipa?"\n• "How's the loan book?" / "Mikopo"\n• "When's the next meeting?" / "Mkutano"\n• "How much have we saved?" / "Akiba"\n• "Give me insights" or "suggestions"\nEverything I answer comes from this workspace's live data — I don't guess.`,
  },
  {
    name: "balance",
    triggers: ["cash balance", "bank balance", "how much cash", "how much money", "total balance", "fund balance", "wallet balance"],
    words: ["balance", "salio", "cash", "money", "pesa", "funds", "fedha", "wallet"],
    handle: (ctx) => {
      if (ctx.finance) {
        return `Cash/bank/M-Pesa balance: KES ${money(ctx.finance.cashBalance)}. Savings balance: KES ${money(
          ctx.finance.savingsBalance
        )}. Outstanding loans: KES ${money(ctx.finance.outstandingLoans)}.`;
      }
      if (ctx.business) {
        return `Net cash: KES ${money(ctx.business.netCash)} (in: KES ${money(ctx.business.cashIn)}, out: KES ${money(
          ctx.business.cashOut
        )}).`;
      }
      return "I don't have finance data for this workspace yet.";
    },
  },
  {
    name: "savings",
    triggers: ["savings balance", "how much saved", "savings account", "hifadhi"],
    words: ["savings", "saving", "saved", "akiba", "hifadhi", "accumulated"],
    handle: (ctx) => {
      if (!ctx.finance) return "I don't have finance data for this workspace yet.";
      const s = ctx.finance.savingsBalance;
      return s > 0
        ? `Savings balance stands at KES ${money(s)}. Cash/bank balance is KES ${money(ctx.finance.cashBalance)}.`
        : `There's no savings balance recorded yet — cash/bank balance is KES ${money(ctx.finance.cashBalance)}.`;
    },
  },
  {
    name: "payouts",
    triggers: ["pending payout", "pending payouts", "withdrawal", "withdrawals", "awaiting payout", "money owed to members"],
    words: ["payout", "payouts", "withdrawal", "withdrawals", "withdraw", "pendingpayout"],
    handle: (ctx) => {
      if (!ctx.finance) return "I don't have finance data for this workspace yet.";
      const p = ctx.finance.pendingPayouts;
      return p > 0
        ? `There are KES ${money(p)} in pending payouts awaiting approval/disbursement.`
        : "No payouts are currently pending.";
    },
  },
  {
    name: "contributions_total",
    triggers: ["total contributions", "how much has been contributed", "total contributed", "how much raised", "total collected", "contributions so far"],
    words: ["contributed", "contributions", "michango", "kiasi", "jumla", "raised", "collected"],
    handle: (ctx) =>
      ctx.totalContributed
        ? `Total contributed so far: KES ${money(ctx.totalContributed)}${
            ctx.targetGoal ? ` toward a goal of KES ${money(ctx.targetGoal)} (${Math.round((ctx.totalContributed / ctx.targetGoal) * 100)}%).` : "."
          }`
        : "No contributions have been recorded yet.",
  },
  {
    name: "goal",
    triggers: ["target goal", "savings goal", "our goal", "goal progress", "days left", "deadline"],
    words: ["goal", "target", "lengo", "deadline", "progress"],
    handle: (ctx) => {
      if (!ctx.targetGoal) return "No savings goal/target is set for this workspace yet.";
      const pct = ctx.totalContributed ? Math.round((ctx.totalContributed / ctx.targetGoal) * 100) : 0;
      const days = ctx.daysLeft != null ? `, ${ctx.daysLeft} day(s) left` : "";
      return `Goal: KES ${money(ctx.targetGoal)} — KES ${money(ctx.totalContributed)} raised (${pct}%)${days}.`;
    },
  },
  {
    name: "overdue",
    triggers: ["who hasn't paid", "who has not paid", "behind on", "who owes", "who is behind", "defaulters", "unpaid"],
    words: ["overdue", "arrears", "defaulters", "owes", "owing", "behind", "unpaid", "madeni", "deni", "hawajalipa", "kukosa"],
    handle: (ctx) => {
      if (ctx.workspaceType === "business") return "This isn't tracked for a business workspace.";
      if (!ctx.overdueCount) return "Nobody is currently overdue on the active contribution plan. 👍";
      const rate = ctx.memberCount ? Math.round((ctx.overdueCount / ctx.memberCount) * 100) : null;
      return `${ctx.overdueCount} member${ctx.overdueCount === 1 ? " is" : "s are"} currently overdue${
        rate != null ? ` (${rate}% of ${ctx.memberCount} members)` : ""
      }. I can't name individuals here — check the Contributions page for the full list.`;
    },
  },
  {
    name: "paid_up",
    triggers: ["who has paid", "paid up", "up to date", "fully paid"],
    words: ["paidup", "settled", "current"],
    handle: (ctx) => {
      if (ctx.workspaceType === "business") return "This isn't tracked for a business workspace.";
      if (ctx.paidCount == null) return "I don't have payment-status data for this workspace.";
      return `${ctx.paidCount} member(s) are fully paid up on the active plan.`;
    },
  },
  {
    name: "plans",
    triggers: ["active plans", "contribution plans", "what plans", "how many plans", "savings plans"],
    words: ["plans", "plan", "mpango", "mpango wa", "schemes"],
    handle: (ctx) =>
      ctx.activePlans != null
        ? `There are ${ctx.activePlans} active contribution plan(s) running in ${ctx.workspaceName}.`
        : "I don't have plan data for this workspace.",
  },
  {
    name: "loans",
    triggers: ["loan", "loans", "loan book", "portfolio at risk", "defaulted loans", "loan status", "borrow"],
    words: ["loan", "loans", "loanbook", "mikopo", "mkopo", "borrow", "borrowing", "lender"],
    handle: (ctx) => {
      const h = ctx.loanHealth;
      if (!h) return "There's no loan data available for this workspace.";
      return `Loan book: ${h.loan_count} loan(s), KES ${money(h.total_outstanding)} outstanding. Portfolio-at-risk: ${
        h.portfolio_at_risk_percent
      }%. Default rate: ${h.default_rate_percent}%. ${h.awaiting_decision_count} application(s) awaiting a decision.`;
    },
  },
  {
    name: "meeting",
    triggers: ["next meeting", "when is the meeting", "when's the meeting", "any meetings", "upcoming meeting", "meeting schedule"],
    words: ["meeting", "meetings", "mkutano", "mikutano", "agenda", "schedule"],
    handle: (ctx) => {
      if (!ctx.upcomingMeetings?.length) return "There's no upcoming meeting scheduled right now.";
      const next = ctx.upcomingMeetings[0];
      const when = next.startsAt ? new Date(next.startsAt).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" }) : "an unspecified time";
      return `Next up: "${next.title || "Untitled meeting"}" on ${when}.`;
    },
  },
  {
    name: "members",
    triggers: ["how many members", "member count", "how many of us", "group size", "member list", "number of members"],
    words: ["members", "member", "wanachama", "idadi", "membership"],
    handle: (ctx) =>
      ctx.memberCount != null ? `There are ${ctx.memberCount} active member(s) in ${ctx.workspaceName}.` : "I don't have a member count for this workspace.",
  },
  {
    name: "top_contributor",
    triggers: ["top contributor", "who has contributed the most", "leaderboard", "best contributor"],
    words: ["topcontributor", "leaderboard", "champion"],
    handle: (ctx) =>
      ctx.topContributor?.name
        ? `${ctx.topContributor.name} is currently the top contributor with KES ${money(ctx.topContributor.amount)}.`
        : "No contribution leaderboard data is available yet.",
  },
  {
    name: "anomalies",
    triggers: ["anomalies", "anything unusual", "unusual activity", "fraud", "suspicious", "irregularities"],
    words: ["anomaly", "anomalies", "fraud", "ulaghai", "shukka", "suspicious", "irregular"],
    handle: (ctx) => {
      const n = ctx.recentAnomalies?.length || 0;
      return n > 0
        ? `I found ${n} recent anomaly/anomalies flag(s) in this workspace's transactions — worth a look on the finance pages.`
        : "No transaction anomalies flagged recently. Books look clean.";
    },
  },
  {
    name: "reconciliation",
    triggers: ["trial balance", "reconciliation", "does it balance", "books balance", "ledger check", "gl balance"],
    words: ["reconciliation", "trialbalance", "ledger", "glbalance", "usawa", "hesabu"],
    handle: (ctx) => {
      const gl = ctx.glBalance;
      if (!gl) return "I couldn't verify the ledger balance right now.";
      const balanced = gl.balanced ?? gl.is_balanced ?? (toNumberSafe(gl.debits) === toNumberSafe(gl.credits));
      return balanced
        ? "Trial balance checks out — debits equal credits, books are in balance. ✅"
        : `Heads up — the trial balance looks off (debits vs credits don't match). Please review the finance pages.`;
    },
  },
  {
    name: "insights",
    triggers: ["insight", "insights", "how are we doing", "give me a summary", "financial summary", "how's it going", "status", "overview", "report", "taarifa", "hali"],
    words: ["insights", "summary", "overview", "report", "status", "snapshot", "brief"],
    handle: (ctx) => {
      const insights = generateInsights(ctx);
      if (!insights.length) return "Everything looks steady — no notable insights right now.";
      return insights
        .slice(0, 5)
        .map((i) => `• ${i.title}: ${i.message}`)
        .join("\n");
    },
  },
  {
    name: "suggestions",
    triggers: ["suggestion", "suggestions", "what should we do", "recommend", "recommendation", "what should i do", "advice", "next steps", "pendekezo"],
    words: ["suggestion", "suggestions", "recommend", "recommendation", "advice", "tips", "pendekezo"],
    handle: (ctx) => {
      const suggestions = generateSuggestions(ctx);
      if (!suggestions.length) return "No specific action items right now — things look on track.";
      return suggestions
        .slice(0, 5)
        .map((s) => `• ${s.title}: ${s.message}`)
        .join("\n");
    },
  },
];

const toNumberSafe = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Fallback never dead-ends: it restates what the assistant can do AND
 * appends a one-line live snapshot so even gibberish gets a useful reply.
 */
function fallbackReply(ctx) {
  const bits = [];
  if (ctx.finance?.cashBalance != null) bits.push(`cash KES ${money(ctx.finance.cashBalance)}`);
  if (ctx.overdueCount) bits.push(`${ctx.overdueCount} overdue`);
  if (ctx.memberCount != null) bits.push(`${ctx.memberCount} members`);
  const snapshot = bits.length ? ` Right now: ${bits.join(", ")}.` : "";
  return `I want to make sure I actually help — I can tell you about balances, contributions, savings, loans, meetings, member counts, pending payouts, or give insights/suggestions. Try e.g. "What's our balance?", "Who's overdue?", or "Next meeting?".${snapshot}`;
}

export function respond(message, ctx) {
  const text = normalize(message);
  if (!text) {
    return { reply: fallbackReply(ctx), intent: "fallback" };
  }

  const tokens = tokenize(message);
  let best = null;

  for (const intent of INTENTS) {
    for (const trigger of intent.triggers) {
      if (text.includes(trigger)) {
        const score = trigger.length;
        if (!best || score > best.score) best = { intent, score };
      }
    }
    let wordScore = 0;
    for (const word of intent.words) {
      const w = word.toLowerCase();
      // Stem-ish matching: words AND tokens of 4+ letters match on prefix in
      // either direction, so "loan"/"loans"/"loanbook" all hit. Shorter
      // strings must match exactly — otherwise "a"→arrears, "are"→arrears,
      // "me"→members would fire on almost every sentence.
      const hit = [...tokens].some((tok) => {
        if (w.length >= 4 && tok.length >= 4) return tok.startsWith(w) || w.startsWith(tok);
        return tok === w;
      });
      if (hit) wordScore += w.length >= 5 ? 6 : 4;
    }
    if (wordScore > 0) {
      const better =
        !best ||
        wordScore > best.score ||
        // On a tie, a data intent beats a pleasantry ("niaje salio" → balance).
        (wordScore === best.score && best.intent.social && !intent.social);
      if (better) best = { intent, score: wordScore };
    }
  }

  // Require a minimum signal — single short generic words like "ok" are
  // already handled by the ack intent; below threshold we still reply helpfully.
  if (!best || best.score < 4) {
    return { reply: fallbackReply(ctx), intent: "fallback" };
  }

  try {
    const reply = best.intent.handle(ctx);
    return { reply, intent: best.intent.name };
  } catch {
    return { reply: fallbackReply(ctx), intent: "fallback" };
  }
}

export default { respond };
