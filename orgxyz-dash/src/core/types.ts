export interface DashboardConfig {
  id: string;
  title: string;
  widgets: readonly WidgetConfig[];
  refreshIntervalMs?: number;
}

export interface WidgetConfig {
  id: string;
  type: WidgetType;
  title: string;
  position: WidgetPosition;
  dataSource?: string;
}

export interface WidgetPosition {
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

export type WidgetType = "chart" | "table" | "metric" | "text" | "custom";

export type DashboardStatus = "loading" | "ready" | "error" | "stale";
