export interface PageResult<T> {
  items: T[]
  total: number
  limit: number
  offset: number
}

export interface PaginationParams {
  limit?: number
  offset?: number
}
