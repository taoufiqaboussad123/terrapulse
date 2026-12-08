import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type CostOfLivingModule = typeof import('./costOfLivingData');
type JsonValue<T> = T extends { default: infer Value } ? Value : T;
type FunctionKeys<T> = {
  [K in keyof T]: T[K] extends (...args: any[]) => unknown ? K : never;
}[keyof T];
type CostOfLivingSnapshot = Omit<CostOfLivingModule, FunctionKeys<CostOfLivingModule>>;

export type EconomyPageData = {
  ipcDemoSnapshot: JsonValue<typeof import('./ipcDemoSnapshot.json')>;
  economyForecasts: JsonValue<typeof import('./economyForecasts.json')>;
  economyResults: JsonValue<typeof import('./economyResults.json')>;
  employeeFlows: JsonValue<typeof import('./employeeFlows.json')>;
  industryPortDiagnostics: JsonValue<typeof import('./industryPortDiagnostics.json')>;
  economyAcquiredSignals: JsonValue<typeof import('./economyAcquiredSignals.json')>;
  economicEngine: JsonValue<typeof import('./economicEngine.json')>;
  nightlightsRegimes: JsonValue<typeof import('./nightlightsRegimes.json')>;
  economicRegimes: JsonValue<typeof import('./economicRegimes.json')>;
  economicRegimesMultivariate: JsonValue<typeof import('./economicRegimesMultivariate.json')>;
  mobilityCostIndex: JsonValue<typeof import('./mobilityCostIndex.json')>;
  sadiqiFuelSnapshot: JsonValue<typeof import('./sadiqiFuelSnapshot.json')>;
  costOfLivingData: CostOfLivingSnapshot;
  territorialEconomyData: typeof import('./territorialEconomyData');
  ipcShockInputs: {
    source: string;
    sourceUrl: string;
    priorSourceUrl: string;
    prices: { name: string; value: number; unit: string; digits: number; annual: number }[];
    assumptions: { id: string; label: string; shock: number; coefficient: number }[];
  };
};
type EconomyPageState = {
  data: EconomyPageData | null;
  loading: boolean;
  error: string | null;
};

const EconomyPageDataContext = createContext<EconomyPageState | null>(null);

export function EconomyPageDataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<EconomyPageState>({ data: null, loading: true, error: null });

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/economy/frontend-data', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`API économie indisponible (${response.status})`);
        return response.json();
      })
      .then((payload) => setState({ data: payload.data, loading: false, error: null }))
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setState({ data: null, loading: false, error: cause instanceof Error ? cause.message : 'Erreur de connexion à l’API économie' });
      });
    return () => controller.abort();
  }, []);

  return <EconomyPageDataContext.Provider value={state}>{children}</EconomyPageDataContext.Provider>;
}

export function useEconomyPageData() {
  const state = useContext(EconomyPageDataContext);
  if (!state) throw new Error('useEconomyPageData doit être utilisé sous EconomyPageDataProvider');
  return { ...state, data: state.data as EconomyPageData };
}
