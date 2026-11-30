import api, { unwrap } from '../../api/client';

export type ChamaAsset = {
  _id: string;
  id?: string;
  name: string;
  asset_type?: string;
  custom_asset_type_label?: string;
  description?: string;
  status: string;
  operational_status?: string;
  expected_monthly_income?: number | null;
  current_valuation?: { amount?: number | null; as_of?: string | null } | null;
  book_value?: number | null;
};

export type PortfolioSummary = {
  totalAssetsCount: number;
  businessesCount: number;
  propertiesCount: number;
  otherAssetsCount: number;
  totalCapitalInvested: number;
  totalCapitalReturned: number;
  totalBusinessSales: number;
  totalBusinessExpenses: number;
  netBusinessProfit: number;
  totalPropertyRentExpected: number;
  totalPropertyRentCollected: number;
  overallRoi: number;
  activeAlertsCount: number;
};

export type PortfolioDashboard = {
  summary: PortfolioSummary;
  businesses: any[];
  properties: any[];
  otherAssets: any[];
};

const base = (workspaceId: string) => `/chamas/${workspaceId}/assets`;

export const assetsApi = {
  list: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(base(workspaceId)));
    const raw = res?.assets || res?.data?.assets || (Array.isArray(res) ? res : []);
    return (Array.isArray(raw) ? raw : []) as ChamaAsset[];
  },

  portfolioDashboard: async (workspaceId: string) => {
    const res = unwrap<any>(await api.get(`${base(workspaceId)}/portfolio-dashboard`));
    return (res?.summary ? res : res?.data) as PortfolioDashboard;
  },
};
