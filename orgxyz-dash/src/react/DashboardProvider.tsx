import { createContext, useContext, useMemo, useState } from "react";
import type { DashboardConfig, DashboardStatus } from "../core/types.ts";

interface DashboardContextValue {
  config: DashboardConfig | null;
  status: DashboardStatus;
  refresh: () => Promise<void>;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

interface DashboardProviderProps {
  config: DashboardConfig;
  children: React.ReactNode;
}

export function DashboardProvider({
  config,
  children,
}: DashboardProviderProps) {
  const [status, setStatus] = useState<DashboardStatus>("ready");

  const value = useMemo(
    (): DashboardContextValue => ({
      config,
      status,
      refresh: async () => {
        setStatus("loading");
        // TODO: Implement data refresh
        setStatus("ready");
      },
    }),
    [config, status],
  );

  return (
    <DashboardContext.Provider value={value}>
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (ctx === null) {
    throw new Error("useDashboard must be used within a <DashboardProvider>");
  }
  return ctx;
}
