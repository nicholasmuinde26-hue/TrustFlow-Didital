import api, { unwrap } from '../../api/client';

export type WizardStep = {
  step_number: number;
  name: string;
  title: string;
  description?: string;
  required_fields?: string[];
  optional_fields?: string[];
};

export type WizardTemplate = {
  wizard_id: string;
  version: string;
  total_steps: number;
  steps: WizardStep[];
};

export type WizardProgress = {
  chama_id: string;
  completed_steps?: number[];
  current_step?: number;
  step_data?: Record<string, any>;
  status?: string;
};

const base = '/burial-chama';

export const burialWizardApi = {
  template: async () => {
    const res = unwrap<any>(await api.get(`${base}/wizard/template`));
    return (res?.data || res) as WizardTemplate;
  },

  presets: async () => {
    const res = unwrap<any>(await api.get(`${base}/wizard/presets`));
    return (res?.data || res) as Record<string, { name: string; description?: string; config?: any }>;
  },

  validate: async (stepNumber: number, data: any) => {
    const res = unwrap<any>(await api.post(`${base}/wizard/validate/${stepNumber}`, data || {}));
    return (res?.data || res) as { valid: boolean; errors?: any };
  },

  saveProgress: async (chamaId: string, stepNumber: number, data: any) => {
    const res = unwrap<any>(await api.post(`${base}/chama/${chamaId}/wizard/progress/${stepNumber}`, data || {}));
    return (res?.data || res) as any;
  },

  loadProgress: async (chamaId: string) => {
    const res = unwrap<any>(await api.get(`${base}/chama/${chamaId}/wizard/progress`));
    return (res?.data || res) as WizardProgress;
  },

  complete: async (chamaId: string, wizardData: Record<string, any>) => {
    const res = unwrap<any>(await api.post(`${base}/chama/${chamaId}/wizard/complete`, wizardData));
    return (res?.data || res) as any;
  },
};
