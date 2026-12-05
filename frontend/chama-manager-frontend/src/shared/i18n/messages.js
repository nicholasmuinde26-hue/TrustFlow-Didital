// UI strings keyed by their English source text, so call sites can keep
// writing `t("Members")` and untranslated strings fall back to English.
// Extend `sw` as more of the app is translated — anything missing renders
// in English, which is the safe default for a financial app.

export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "sw", label: "Kiswahili" },
];

export const STORAGE_KEY = "vericircle.lang";

export const en = {};

export const sw = {
  // Navigation / sections
  "Dashboard": "Dashibodi",
  "Overview": "Muhtasari",
  "Administration": "Utawala",
  "Members": "Wanachama",
  "Expenses": "Matumizi",
  "Contributions": "Michango",
  "Record Contribution": "Weka Mchango",
  "Meetings": "Mikutano",
  "Meetings & Notices": "Mikutano na Taarifa",
  "Polls": "Kura",
  "Schedule": "Ratiba",
  "Activity": "Shughuli",
  "Settings": "Mipangilio",
  "Setup Wizard": "Mwongozo wa Usanidi",
  "My Chama": "Chama Changu",
  "Leadership Desk": "Dawati la Uongozi",
  "Trust & Accountability": "Uaminifu na Uwajibikaji",
  "Trust Score": "Alama ya Uaminifu",
  "Trust Timeline": "Mstari wa Uaminifu",
  "Official Accountability": "Uwajibikaji wa Maafisa",
  "Member Statement": "Taarifa la Mwanachama",
  "Plan & Billing": "Mpango na Malipo",
  "Welfare & Cover": "Huduma na Ulinzi",
  "Burial Cases": "Kesi za Mazishi",
  "Beneficiaries": "Wanaopokea",
  "Welfare Payment Register": "Daftari la Malipo ya Huduma",
  "Savings": "Akiba",
  "Savings Share-Out": "Mgawanyo wa Akiba",
  "Withdrawals": "Utoaji",
  "Payment register": "Daftari la Malipo",
  "Receipts & Payments": "Risiti na Malipo",
  "Chama Contributions": "Michango ya Chama",
  "Chama Wallet": "Pochi ya Chama",
  "Chama Assets": "Mali za Chama",
  "Chama Operations": "Uendeshaji wa Chama",
  "Disputes": "Migogoro",
  "Investment Proposals": "Mapendekezo ya Uwekezaji",
  "Portfolio": "Mali",
  "Business & Property Income": "Mapato ya Biashara na Mali",
  "Equipment & Tent Hire": "Kodi ya Vifaa na Hema",
  "Merry-Go-Round (MGR)": "Mzunguko wa Akiba (MGR)",
  "Harambee & Fundraising": "Harambee na Kuchangisha Fedha",
  "Income & Fundraising": "Mapato na Kuchangisha Fedha",

  // Finance
  "Books": "Vitabu",
  "Books & Reports": "Vitabu na Ripoti",
  "Financial Statements": "Taarifa za Fedha",
  "General Ledger": "Daftari Kuu",
  "Transactions": "Muamala",
  "Bank Accounts": "Akaunti za Benki",
  "Reports": "Ripoti",
  "Reports & Analytics": "Ripoti na Uchambuzi",
  "Trial Balance": "Mizani ya Majaribio",
  "Balance Sheet": "Taarifa ya Mizani",
  "Income Statement": "Taarifa ya Mapato",
  "Cash Flow": "Mtiririko wa Fedha",
  "Finance Dashboard": "Dashibodi ya Fedha",
  "Treasury & Finance": "Hazina na Fedha",
  "Cash & Accounts": "Fedha Taslimu na Akaunti",
  "Money & Contributions": "Fedha na Michango",

  // Business workspace
  "Business Operations": "Operesheni za Biashara",
  "People & Partners": "Watu na Washirika",
  "Suppliers": "Wasambazaji",
  "Point of Sale (POS)": "Kituo cha Mauzo (POS)",
  "Sales & Invoicing": "Mauzo na Ankara",
  "Inventory & Stock": "Hifadhidata na Stoo",
  "Marketplace": "Soko",
  "Menu Items": "Vipengee vya Menyu",
  "Orders & Sales": "Oda na Mauzo",
  "Kitchen & Food Prep": "Jiko na Maandalizi ya Chakula",
  "Appointments & Jobs": "Miadi na Kazi",
  "Invoices & Billing": "Ankara na Malipo",
  "Rooms & Plots": "Vyumba na Viwanja",
  "Tenant Inquiries": "Maswali ya Mpangaji",
  "Rent Collections": "Makusanyo ya Kodi",
  "Maintenance & Expenses": "Matengenezo na Matumizi",
  "Services": "Huduma",
  "Business Settings": "Mipangilio ya Biashara",

  // Common chrome
  "Search": "Tafuta",
  "Notifications": "Arifa",
  "Profile": "Wasifu",
  "Home": "Nyumbani",
  "Workspaces": "Maeneo",
  "Open sidebar": "Fungua menyu",
  "Sign out": "Toka",
  "Log out": "Toka",
  "Cancel": "Ghairi",
  "Save": "Hifadhi",
  "Close": "Funga",
  "Loading…": "Inapakia…",
};

export const dictionaries = { en, sw };
