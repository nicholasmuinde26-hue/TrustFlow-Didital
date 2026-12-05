import React from "react";
import { Link } from "react-router-dom";
import BrandMark from "@/shared/components/layout/BrandMark";

const LAST_UPDATED = "12 January 2026";

const sections = {
  terms: [
    {
      title: "1. About VeriCircle",
      body: [
        "VeriCircle (\"the Service\") is a digital platform for managing chamas, savings groups, contribution groups, welfare funds, and related community finances. It is operated by Digital Realities and provided through our website and mobile applications.",
        "By creating an account, joining or creating a group, or otherwise using the Service, you agree to these Terms of Service. If you do not agree, do not use the Service.",
      ],
    },
    {
      title: "2. Accounts and eligibility",
      body: [
        "You must provide accurate registration information and keep your login credentials and wallet PIN confidential. You are responsible for all activity that happens under your account.",
        "You must be at least 18 years old, or the age of majority in your jurisdiction, to use the Service. Group organizers are responsible for verifying the eligibility of members they admit.",
      ],
    },
    {
      title: "3. Groups, roles, and responsibilities",
      body: [
        "VeriCircle provides tools — records, ledgers, contribution tracking, approvals, and communication — but it does not itself organize, guarantee, or insure the financial activities of any group.",
        "Each group is responsible for its own rules, contribution amounts, payout rotations, fines, loans, and decisions. Officials (chairperson, treasurer, secretary) act on behalf of the group and are responsible for their decisions. Members are responsible for paying what they owe on time.",
        "Disputes between members and officials should first be raised through the built-in dispute process. VeriCircle may assist with mediation but is not a party to your group's agreements.",
      ],
    },
    {
      title: "4. Payments and money transmission",
      body: [
        "Payments are processed through mobile money providers such as M-Pesa and other licensed payment aggregators. By paying, you authorize the charge to the phone number or payment method you provide.",
        "Contribution records in the Service reflect payments confirmed by the payment provider. A payment shown as pending is not final until confirmed. You are responsible for paying the correct amount to the correct group.",
        "VeriCircle does not hold group funds in trust and does not guarantee the solvency or honesty of any group. Funds moved by a group are governed by that group's own rules and Kenyan law.",
      ],
    },
    {
      title: "5. Loans, withdrawals, and payouts",
      body: [
        "Loans, savings withdrawals, and merry-go-round payouts are features made available to groups that enable them. Approval authority rests with the group's officials according to its rules.",
        "VeriCircle records and enforces the workflow but does not underwrite, guarantee, or insure any loan or payout.",
      ],
    },
    {
      title: "6. Acceptable use",
      body: [
        "You may not use the Service to break the law, defraud other members, impersonate others, upload malicious content, attempt to access other users' accounts, or interfere with the Service's operation.",
        "We may suspend or terminate accounts that violate these Terms or that create risk or legal exposure for other users or for us.",
      ],
    },
    {
      title: "7. Intellectual property",
      body: [
        "The Service, its design, code, and branding are owned by Digital Realities. You retain ownership of content you upload (names, documents, messages) and grant us a license to store and display it as needed to operate the Service.",
      ],
    },
    {
      title: "8. Disclaimers and limitation of liability",
      body: [
        "The Service is provided \"as is\" and \"as available\". To the maximum extent permitted by law, we disclaim warranties of merchantability, fitness for a particular purpose, and non-infringement.",
        "To the maximum extent permitted by law, Digital Realities is not liable for indirect, incidental, special, consequential, or punitive damages, or for losses arising from group decisions, member conduct, payment-provider failures, or data you choose to share.",
        "Nothing in these Terms limits liability that cannot be limited under applicable law, including liability for fraud or wilful misconduct.",
      ],
    },
    {
      title: "9. Changes to the Service and these Terms",
      body: [
        "We may update the Service and these Terms from time to time. Material changes will be communicated through the app or by notice. Continued use after changes take effect means you accept the updated Terms.",
      ],
    },
    {
      title: "10. Governing law and contact",
      body: [
        "These Terms are governed by the laws of Kenya. Any dispute will be subject to the exclusive jurisdiction of the courts of Kenya, unless mandatory consumer-protection law provides otherwise.",
        "Questions about these Terms can be sent through the support channel inside the app or to our support team.",
      ],
    },
  ],
  privacy: [
    {
      title: "1. What we collect",
      body: [
        "Account data: your name, phone number, email (optional), profile photo, national ID or KYC details you choose to submit for verification, and your membership in groups.",
        "Financial data: contribution records, savings balances, loan applications and repayments, withdrawal requests, payout records, fines, and transaction history within the groups you join.",
        "Device and usage data: device identifiers used for push notifications, app version, approximate interaction events needed for reliability and security, and logs needed to operate and protect the Service.",
        "Communications: messages, poll votes, meeting notes, and dispute submissions you create inside groups.",
      ],
    },
    {
      title: "2. How we use your data",
      body: [
        "To operate the Service: authenticate you, record contributions and payments, run group workflows (loans, withdrawals, approvals, payouts), send notifications you have enabled, and display your records to the members of your groups.",
        "To keep the Service safe: fraud prevention, audit trails, dispute handling, and security monitoring.",
        "To improve the product: aggregated, non-identifying analytics about feature usage. We do not sell your personal data.",
      ],
    },
    {
      title: "3. Who can see your data",
      body: [
        "Group members and officials can see the financial records, roster information, and activity of the groups they belong to — that visibility is the point of the Service.",
        "Payment details are handled by licensed payment providers (for example M-Pesa via aggregators); we receive confirmation and reference data, not your mobile-money PIN.",
        "We share data with service providers only as needed to run the Service (hosting, SMS/push delivery, payment processing) and where required by law.",
      ],
    },
    {
      title: "4. Data retention",
      body: [
        "We keep your account and group records while your account is active and for a reasonable period afterwards for legal, audit, and dispute purposes. Financial records may be retained longer where required for accounting or regulatory compliance.",
        "You can ask us to delete your account; some records may be retained in anonymized or legally required form.",
      ],
    },
    {
      title: "5. Your rights",
      body: [
        "You can access and correct most of your profile data in the app. You can control notification channels and quiet hours in Settings.",
        "Depending on your jurisdiction (including under Kenya's Data Protection Act, 2019), you may have rights to access, correct, delete, or object to processing of your personal data, and to lodge a complaint with the relevant authority. Contact us through in-app support to exercise these rights.",
      ],
    },
    {
      title: "6. Security",
      body: [
        "We use encryption in transit, access controls, hashed credentials, audit logging, and optional app-lock and biometric features. No system is perfectly secure; please protect your PIN and device.",
      ],
    },
    {
      title: "7. Children",
      body: [
        "The Service is not directed at children under 18. We do not knowingly collect personal data from children.",
      ],
    },
    {
      title: "8. Changes and contact",
      body: [
        "We may update this policy from time to time; material changes will be announced in the app. The current version is always available at this address.",
        "Privacy questions and requests can be sent through the support channel inside the app.",
      ],
    },
  ],
};

function LegalPage({ type }) {
  const isTerms = type === "terms";
  const data = sections[type];
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-2">
            <BrandMark size={28} />
            <span className="text-lg font-bold tracking-tight">VeriCircle</span>
          </Link>
          <Link
            to={isTerms ? "/privacy" : "/terms"}
            className="text-sm font-medium text-emerald-700 hover:underline"
          >
            {isTerms ? "Privacy Policy" : "Terms of Service"}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-3xl font-extrabold tracking-tight">
          {isTerms ? "Terms of Service" : "Privacy Policy"}
        </h1>
        <p className="mt-2 text-sm text-slate-500">Last updated: {LAST_UPDATED}</p>

        <div className="mt-10 space-y-10">
          {data.map((section) => (
            <section key={section.title}>
              <h2 className="text-lg font-bold">{section.title}</h2>
              <div className="mt-3 space-y-3">
                {section.body.map((paragraph, i) => (
                  <p key={i} className="text-[15px] leading-7 text-slate-600">
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <footer className="mt-16 border-t border-slate-200 pt-6 text-sm text-slate-500">
          © {new Date().getFullYear()} Digital Realities · VeriCircle
        </footer>
      </main>
    </div>
  );
}

export function TermsPage() {
  return <LegalPage type="terms" />;
}

export function PrivacyPage() {
  return <LegalPage type="privacy" />;
}
