export const OPEN_SEARCH_EVENT = 'kylrix:open-search'

export type OpenSearchDetail = {
  query: string
  nonce: number
}

let nonce = 0

export function openSearch(query = '') {
  if (typeof window === 'undefined') return
  nonce += 1
  window.dispatchEvent(
    new CustomEvent<OpenSearchDetail>(OPEN_SEARCH_EVENT, {
      detail: { query, nonce },
    }),
  )
}
