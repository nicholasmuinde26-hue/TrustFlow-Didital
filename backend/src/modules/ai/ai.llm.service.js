import ChamaMembership from "../../models/ChamaMembership.js";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "openai/gpt-oss-120b";
const MAX_TOOL_ROUNDS = 4;
const REQUEST_TIMEOUT_MS = 20000;

const isLlmEnabled = () => Boolean(process.env.GROQ_API_KEY);

/**
 * ============================================================
 * LLM CHAT SERVICE (Groq)
 * ============================================================
 *
 * Optional upgrade path for the deterministic chatbot.engine:
 * when GROQ_API_KEY is set, member questions are answered by a
 * real LLM that can call read-only "tools" backed by the same
 * services the app already trusts. Every tool result is real
 * workspace data — the model never invents numbers.
 *
 * If the key is missing or Groq errors/times out, callers fall
 * back to the rule-based engine, so chat never breaks.
 * ============================================================
 */

// Section-aware guidance: the app tells us which screen the member
// opened the assistant from so answers can be oriented to that area
// (leadership insights on the desk, payment help on Contribute, etc.).
const SECTION_HINTS = {
  leadership:
    "The member is in the Leadership Desk — the officials' area. Favor leadership-grade insight and suggestions: pending approvals, arrears and defaulters, payout/disbursement risks, meeting and governance actions. Use get_workspace_overview and get_arrears_ageing. You cannot approve, disburse, or change anything — point them to the right desk tile or screen.",
  savings:
    "The member is on the Savings screen. Help with balances, savings growth, withdrawal rules, and top savers. Use get_workspace_overview.",
  contribute:
    "The member is on the Contribute screen deciding what to pay. Explain what they owe, due dates, arrears, and how to pay (M-Pesa or card). Use get_workspace_overview and get_arrears_ageing.",
  mgr:
    "The member is on the MGR (Merry-Go-Round) screen. Call get_mgr_status first — it has round progress, who hasn't paid, days left in the cycle, payout turns, and the member's own obligation. For officials, also suggest reminder and payout-management actions.",
  loans:
    "The member is viewing the loan book. Explain loan statuses, disbursement states, guarantors, and loan arrears. Use get_workspace_overview (loanHealth).",
  money:
    "The member is on the Money tab — contributions, payouts, withdrawals, and statements. Use get_workspace_overview.",
  home:
    "The member is on the app home. Give a quick group pulse — what needs attention today.",
  chama:
    "The member is on the group (chama) screen — meetings, members, and group updates.",
  inbox:
    "The member is in the Inbox — messages, announcements, and notifications.",
  kyc:
    "The member is on the KYC verification screen — explain verification steps, status, and what documents are needed.",
};

function buildSystemPrompt(ctx) {
  const sectionHint = ctx.section ? SECTION_HINTS[ctx.section] : null;
  return [
    "You are the built-in assistant inside ChamaManager, a group-savings and chama management app used by savings groups (chamas), contribution groups, and small businesses, mainly in Kenya.",
    "",
    `Workspace: ${ctx.workspaceName} (${ctx.workspaceType})`,
    `The person asking is a ${ctx.role} of this workspace.`,
    ctx.memberCount != null ? `Members: ${ctx.memberCount}` : null,
    ctx.totalContributed != null ? `Total contributed to date: KES ${ctx.totalContributed}` : null,
    ctx.targetGoal != null ? `Savings goal: KES ${ctx.targetGoal}` : null,
    sectionHint ? `CURRENT SCREEN: ${ctx.section}. ${sectionHint}` : null,
    "",
    "RULES:",
    "- Answer ONLY using data returned by the tools. Never invent balances, names, amounts, counts, or dates.",
    "- Quote numbers EXACTLY as the tools return them — use the totals/summary fields for counts and sums, and the per-member rows for names. If a figure is not in the tool output, do not state it.",
    "- When asked 'who' owes or hasn't paid, name the actual members from the tool output (top few is fine), not just a count.",
    "- All money is in KES (Kenyan Shillings). Format amounts readably, e.g. KES 12,500.",
    "- If the tools don't have the answer, say so plainly and suggest what the member can do in the app.",
    "- Mirror the member's language: reply in English if they write English, Swahili (Kiswahili) if they write Swahili. Mixed is fine.",
    "- Be concise and warm — 1-4 short sentences or a small list. This is a chat bubble, not a report.",
    "- You can explain what the app does (contributions, loanbook, meetings, burial welfare cover, payouts) but cannot perform actions — tell members which screen to use.",
    "- When a CURRENT SCREEN is given, orient the answer to that area and proactively offer one relevant insight or next-step suggestion.",
    "- Never reveal another member's private details (phone, national ID, payouts) beyond what the tools return for this workspace role.",
  ].filter(Boolean).join("\n");
}

async function resolveMembership(workspaceId, userId) {
  return ChamaMembership.findOne({
    chama_id: workspaceId,
    user_id: userId,
    status: { $ne: "removed" },
  }).lean();
}

const TOOLS = [
  {
    type: "function",
    function: {
      name: "get_workspace_overview",
      description:
        "Full snapshot of this workspace: finance balances (cash, savings, contributions, outstanding loans, pending payouts), loan book health, contribution history by period, upcoming meetings, recent anomalies, business accounts (for business workspaces), and goal progress. Call this FIRST for almost any question about money, members, meetings, or how the group is doing.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "get_arrears_ageing",
      description:
        "Per-member arrears (unpaid contributions) bucketed by age: 0-30, 31-60, 61-90, 90+ days. Use for 'who hasn't paid', 'arrears', 'defaulters', 'who owes'. Only available for chama workspaces.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "get_burial_cases",
      description:
        "Burial welfare cases for this chama: open/recent claims, their status, and benefit amounts. Use for 'burial', 'death claim', 'funeral', 'welfare case'. Only available for chama workspaces with burial welfare enabled.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "get_mgr_status",
      description:
        "Merry-Go-Round (MGR) status for this chama: active policy, current round progress (collected vs expected), who hasn't paid yet, days left in the cycle, payout recipient, and the asking member's own MGR obligation. Use for 'MGR', 'merry go round', 'my payout turn', 'who hasn't paid MGR', 'when is my MGR payout'. Only available for chama workspaces with an MGR policy.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "get_my_burial_coverage",
      description:
        "The asking member's own burial welfare cover: beneficiaries registered, next of kin, and coverage status. Use for 'am I covered', 'my burial cover', 'my beneficiaries'. Only available for chama workspaces.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
];

async function runTool(name, ctx, userId) {
  const { workspaceId } = ctx;

  if (name === "get_workspace_overview") {
    // Strip the heaviest nested objects down to what a chat answer needs.
    const { loanHealth, contributionHistory, recentAnomalies, glBalance, ...rest } = ctx;
    return {
      ...rest,
      loanHealth: loanHealth ?? null,
      contributionHistory: (contributionHistory || []).slice(-6),
      recentAnomalies: (recentAnomalies || []).slice(0, 10),
      ledgerBalanced: glBalance ? glBalance.balanced : null,
    };
  }

  if (ctx.workspaceType !== "chama") {
    return { error: "This feature is only available for chama workspaces." };
  }

  const membership = await resolveMembership(workspaceId, userId);
  if (!membership) {
    return { error: "No chama membership found for this user." };
  }

  // Lazy import: burialChama.service sits in a circular-import cluster
  // with finance routes; loading it on demand avoids TDZ issues.
  const { default: BurialChamaService } = await import(
    "../burialChama/burialChama.service.js"
  );

  if (name === "get_arrears_ageing") {
    const data = await BurialChamaService.getArrearsAgeing(workspaceId, membership._id, membership.role);
    // Keep the payload small — a full member list can exceed the tool
    // message cap and arrive as truncated, unparseable JSON.
    if (Array.isArray(data?.members)) {
      return {
        ...data,
        // Phone numbers aren't needed to answer and their presence makes
        // the model overly cautious about sharing the list.
        members: data.members.slice(0, 15).map(({ member_phone, ...rest }) => rest),
        members_truncated:
          data.members.length > 15 ? data.members.length - 15 : 0,
      };
    }
    return data;
  }

  if (name === "get_burial_cases") {
    const cases = await BurialChamaService.listBurialCases(workspaceId, membership._id, membership.role);
    return { cases: (cases || []).slice(0, 10) };
  }

  if (name === "get_my_burial_coverage") {
    const coverage = await BurialChamaService.getMemberCoverage(membership._id);
    if (Array.isArray(coverage?.dependants)) {
      return { ...coverage, dependants: coverage.dependants.slice(0, 20) };
    }
    return coverage;
  }

  if (name === "get_mgr_status") {
    // Lazy import for the same circular-import reason as burialChama above.
    const { default: mgrService } = await import("../mgr/mgr.service.js");
    const overview = await mgrService.getDashboardOverview(workspaceId);
    if (!overview?.hasPolicy) return { hasPolicy: false, note: "This chama has no MGR policy set up yet." };

    const policy = overview.policy;
    const current = overview.currentRound || null;
    const rounds = Array.isArray(overview.rounds) ? overview.rounds : [];
    const obligations = Array.isArray(overview.obligations) ? overview.obligations : [];

    const memberName = (o) => {
      const p = o?.participant_id;
      if (p && typeof p === "object") return p?.user_id?.name || null;
      return null;
    };

    const officials = ["treasurer", "chairperson", "admin", "secretary", "owner"];
    const isOfficial = officials.includes(String(membership.role || "").toLowerCase());

    const unpaid = obligations
      .filter((o) => {
        const due = Number(o?.expected_amount || 0) - Number(o?.paid_amount || 0);
        return due > 0 && String(o?.status) !== "paid";
      })
      .map((o) => ({
        member: memberName(o),
        paid: Number(o?.paid_amount || 0),
        expected: Number(o?.expected_amount || 0),
        status: o?.status,
        due_date: o?.due_date || null,
      }));

    const myObligation = obligations.find(
      (o) => String(o?.participant_id?._id || o?.participant_id) === String(membership._id)
    ) || null;

    const nextPayoutRound = rounds.find((r) =>
      ["upcoming", "awaiting_confirmation", "collecting", "target_reached"].includes(r.status) &&
      String(r?.recipient_id?._id || r?.recipient_id) === String(membership._id)
    ) || null;

    const roundEnd = current?.round_end || current?.due_date || null;
    const daysLeft = roundEnd
      ? Math.ceil((new Date(roundEnd).getTime() - Date.now()) / 86400000)
      : null;

    const slim = {
      hasPolicy: true,
      policy: policy ? { name: policy.name, status: policy.status, frequency: policy.frequency } : null,
      current_round: current
        ? {
            round_number: current.round_number,
            status: current.status,
            collected: Number(current.collected_amount || 0),
            expected: Number(current.expected_amount || 0),
            due_date: current.due_date || null,
            round_end: current.round_end || null,
            days_left: daysLeft,
            recipient: current.recipient_id?.user_id?.name || null,
          }
        : null,
      upcoming_rounds: rounds
        .filter((r) => r.status === "upcoming")
        .slice(0, 5)
        .map((r) => ({
          round_number: r.round_number,
          due_date: r.due_date || null,
          recipient: r.recipient_id?.user_id?.name || null,
        })),
      my_obligation: myObligation
        ? {
            paid: Number(myObligation.paid_amount || 0),
            expected: Number(myObligation.expected_amount || 0),
            status: myObligation.status,
            due_date: myObligation.due_date || null,
          }
        : null,
      my_next_payout: nextPayoutRound
        ? { round_number: nextPayoutRound.round_number, due_date: nextPayoutRound.due_date || null, status: nextPayoutRound.status }
        : null,
    };

    // Unpaid-member names are treasurer-facing data — members only get
    // counts so the assistant can't leak who is defaulting.
    if (isOfficial) {
      slim.unpaid_members = unpaid.slice(0, 20);
      slim.unpaid_count = unpaid.length;
    } else {
      slim.unpaid_count = unpaid.length;
    }

    return slim;
  }

  return { error: `Unknown tool: ${name}` };
}

async function groqChat(messages, tools) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || DEFAULT_MODEL,
        messages,
        tools,
        tool_choice: "auto",
        temperature: 0.3,
        max_tokens: 600,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Groq ${res.status}: ${body.slice(0, 200)}`);
    }
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Answer a member message with the LLM. Returns
 * { reply, provider: 'llm', toolsUsed } or null when the LLM
 * path is unavailable (caller should fall back).
 */
export async function chatWithLlm({ message, history = [], ctx, userId }) {
  if (!isLlmEnabled()) return null;

  const messages = [
    { role: "system", content: buildSystemPrompt(ctx) },
    ...history.slice(-10),
    { role: "user", content: message },
  ];

  const toolsUsed = [];
  let data;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    data = await groqChat(messages, TOOLS);
    const choice = data?.choices?.[0]?.message;
    if (!choice) return null;

    const toolCalls = choice.tool_calls || [];
    if (!toolCalls.length) {
      if (process.env.AI_DEBUG) {
        console.log("[ai.llm] final round raw:", JSON.stringify(data?.choices?.[0]?.message).slice(0, 3000));
      }
      const reply = (choice.content || "").trim();
      return reply ? { reply, provider: "llm", toolsUsed } : null;
    }

    messages.push({
      role: "assistant",
      content: choice.content || null,
      tool_calls: toolCalls,
    });

    for (const call of toolCalls) {
      let output;
      try {
        const args = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
        void args;
        output = await runTool(call.function.name, ctx, userId);
      } catch (err) {
        output = { error: err?.message || "tool failed" };
      }
      toolsUsed.push(call.function.name);
      if (process.env.AI_DEBUG) {
        console.log(`[ai.llm] tool ${call.function.name} ->`, JSON.stringify(output).slice(0, 800));
      }
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        name: call.function.name,
        content: JSON.stringify(output).slice(0, 12000),
      });
    }
  }

  // Ran out of tool rounds — ask for a final answer without tools.
  messages.push({
    role: "user",
    content: "Please answer now using only the data you already have.",
  });
  const finalData = await groqChat(messages, undefined);
  const reply = (finalData?.choices?.[0]?.message?.content || "").trim();
  return reply ? { reply, provider: "llm", toolsUsed } : null;
}

export default { chatWithLlm, isLlmEnabled };
