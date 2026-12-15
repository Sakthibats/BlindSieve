import type {
  Category,
  MonthlyTotal,
  RuleResult,
  StatementSummary,
  Transaction,
  Upload,
  UploadResult,
} from "@blindsieve/shared";

// Calls the BlindSieve API on the same origin. In development Vite forwards /api to the local
// API server (vite.config.ts).

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`API responded ${status}`);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export const api = {
  sendStatement: (upload: Upload) => request<UploadResult>("POST", "/statements", upload),
  statements: () => request<StatementSummary[]>("GET", "/statements"),
  statementRows: (id: string) => request<Transaction[]>("GET", `/statements/${id}/transactions`),
  deleteStatement: (id: string) => request<void>("DELETE", `/statements/${id}`),
  categories: () => request<Category[]>("GET", "/categories"),
  transactions: (month: string) => request<Transaction[]>("GET", `/transactions?month=${month}`),
  setCategory: (id: string, categoryId: number) =>
    request<void>("PATCH", `/transactions/${id}`, { categoryId }),
  saveRule: (pattern: string, categoryId: number) =>
    request<RuleResult>("POST", "/rules", { pattern, categoryId }),
  monthly: (from: string, to: string) =>
    request<MonthlyTotal[]>("GET", `/analytics/monthly?from=${from}&to=${to}`),
};
