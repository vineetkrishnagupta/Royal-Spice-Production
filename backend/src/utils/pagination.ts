export interface PaginationParams {
  page: number;
  limit: number;
  offset: number;
  search?: string;
}

export function parsePagination(query: Record<string, unknown>, defaultLimit = 20): PaginationParams {
  const rawPage = Number(query.page ?? 1);
  const rawLimit = Number(query.limit ?? defaultLimit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, Math.floor(rawLimit)) : defaultLimit;
  const offset = (page - 1) * limit;
  const search = typeof query.search === 'string' && query.search.trim() ? query.search.trim() : undefined;
  return { page, limit, offset, search };
}
