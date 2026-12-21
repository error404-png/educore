import type { CSSProperties } from "react";

export const CHART_TOOLTIP_STYLE: CSSProperties = {
  backgroundColor: "hsl(var(--card))",
  borderColor: "hsl(var(--border))",
  color: "hsl(var(--card-foreground))",
  borderRadius: "0.65rem",
  fontSize: "12px",
};

export const CHART_GRID_COLOR = "hsl(var(--border))";

export const CHART_TICK_STYLE = {
  fontSize: 11,
  fill: "hsl(var(--muted-foreground))",
};

export const CHART_COLORS = {
  primary: "hsl(var(--primary))",
  emerald: "#10b981",
  amber: "#f59e0b",
  muted: "#94a3b8",
  rose: "#ef4444",
};
