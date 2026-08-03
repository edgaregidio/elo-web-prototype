export interface DashboardStatementSummary {
  period: string;
  status: string;
  totalDueCents: number;
}

export interface EstablishmentDashboardSummary {
  establishmentId: string;
  issuedCount: number;
  consumedCount: number;
  expiredCount: number;
  usageRate: number | null;
  exceptionRate: number | null;
  statements: DashboardStatementSummary[];
}

export interface DashboardSummaryResponse {
  range: {
    from: string;
    to: string;
  };
  establishments: EstablishmentDashboardSummary[];
}

export interface DashboardSummaryParams {
  from?: string;
  to?: string;
}
