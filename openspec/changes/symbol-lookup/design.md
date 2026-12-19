# Design: Symbol Lookup

## Technical Approach

Add symbol lookup as a new market capability that stays inside the existing hexagonal chain: `SymbolAutocomplete → Zustand market slice → /api/market/search → SearchSymbols → IMarketRepository.searchSymbols → FinnhubMarketAdapter → FinnhubClient + SymbolSearchMapper`. Server caching (30s) protects Finnhub; client caching (20 queries) removes repeat requests; AbortController prevents stale responses.

## Architecture Decisions

| Decision | Alternatives considered | Rationale |
|---|---|---|
| Keep `SearchBar` unchanged; add `SymbolAutocomplete` beside it | Expanding `SearchBar` into autocomplete | `SearchBar` is debounce-only and quote-oriented today. A dedicated molecule avoids breaking `QuotePanel`/`LandingSearch` while adding keyboard/dropdown behavior cleanly. |
| Filter `Common Stock` in the use-case, not the adapter | Filter in client or mapper | Domain filtering belongs in the use-case so API/UI/test paths share one rule and Finnhub-specific mapping stays infrastructure-only. |
| Cache by normalized query on both server and store | No cache or server-only cache | Proposal/spec require hybrid caching; normalization (`trim().toUpperCase()`) prevents duplicate cache keys. |

## Data Flow

```text
Input change ─→ 400ms debounce ─→ marketSlice.searchSymbols(q)
                                       │
                             abort prior request
                                       │
                             cache hit? ──yes──→ update dropdown
                                       │ no
                                       v
                             GET /api/market/search?q=
                                       v
                             SearchSymbols.execute(q)
                                       v
                      IMarketRepository.searchSymbols(q)
                                       v
                   Finnhub /search → mapper → filtered results
```

## File Changes

| File | Action | Description |
|---|---|---|
| `src/core/domain/entities/SymbolSearchResult.ts` | Create | Domain entity for autocomplete results. |
| `src/core/domain/ports/IMarketRepository.ts` | Modify | Add `searchSymbols(query)` contract. |
| `src/core/use-cases/SearchSymbols.ts` | Create | Normalize query, enforce min length, filter `Common Stock`. |
| `src/infrastructure/finnhub/FinnhubClient.ts` | Modify | Add `/search` fetcher and raw response types. |
| `src/infrastructure/finnhub/mappers/SymbolSearchMapper.ts` | Create | Map Finnhub raw result into domain entity. |
| `src/infrastructure/finnhub/adapters/FinnhubMarketAdapter.ts` | Modify | Implement repository method and translate errors to `MarketError`. |
| `src/app/api/market/search/route.ts` | Create | Zod-validated search endpoint with `unstable_cache`. |
| `src/store/market.slice.ts` | Modify | Add search state, cache, abort controller lifecycle, action. |
| `src/ui/molecules/SymbolAutocomplete.tsx` | Create | Controlled autocomplete with dropdown and keyboard navigation. |
| `src/ui/organisms/QuotePanel.tsx` | Modify | Replace `SearchBar` with autocomplete for authenticated/dashboard flow. |
| `src/ui/organisms/LandingSearch.tsx` | Modify | Reuse autocomplete while preserving anonymous quote-limit logic. |

## Interfaces / Contracts

```ts
// src/core/domain/entities/SymbolSearchResult.ts
export interface SymbolSearchResult {
  symbol: string
  description: string
  type: string
}

// src/core/domain/ports/IMarketRepository.ts
searchSymbols(query: string): Promise<SymbolSearchResult[]>

// src/core/use-cases/SearchSymbols.ts
export class SearchSymbols {
  constructor(private readonly repository: IMarketRepository) {}
  async execute(query: string): Promise<SymbolSearchResult[]>
}
```

```ts
// src/infrastructure/finnhub/FinnhubClient.ts
type RawFinnhubSymbolSearchItem = { symbol?: string; description?: string; type?: string }
type RawFinnhubSymbolSearchResponse = { count?: number; result?: RawFinnhubSymbolSearchItem[] }
export async function fetchSymbolSearch(query: string): Promise<RawFinnhubSymbolSearchResponse>
```

- Endpoint: `GET https://finnhub.io/api/v1/search?q={query}&token=...`
- Error cases: `429 → FinnhubError('RATE_LIMIT')`; `5xx/!ok → FinnhubError('UPSTREAM_ERROR')`; missing `result` array → `FinnhubError('UPSTREAM_ERROR')`; empty array is valid.
- Mapper contract: `mapSymbolSearchResults(raw: unknown): SymbolSearchResult[]`, dropping entries without `symbol` or `description`.
- Adapter contract: `searchSymbols()` catches `FinnhubError` and rethrows `MarketError`; unknown errors bubble.

```ts
// src/app/api/market/search/route.ts
const querySchema = z.object({ q: z.string().trim().min(3).max(50) })
// response
type SearchApiResponse = { data: SymbolSearchResult[] }
```

`GET` validates `q`, returns `400 { error, code: 'BAD_REQUEST', details? }` on invalid input, wraps `SearchSymbols`, and caches by normalized query with `unstable_cache(..., ['symbol-search', normalizedQ], { revalidate: 30 })`.

```ts
// src/store/market.slice.ts additions
searchResults: SymbolSearchResult[]
isLoadingSearch: boolean
searchError: string | null
activeSearchQuery: string
searchCache: Map<string, SymbolSearchResult[]>
searchAbortController: AbortController | null
searchSymbols: (query: string) => Promise<void>
clearSearchResults: () => void
```

The store aborts the prior request when a debounced lookup triggers `searchSymbols`, including before a cache hit; clearing results also aborts it. It ignores `AbortError` and uses request ownership to reject stale responses. The in-memory cache holds up to 20 normalized queries with FIFO eviction; hits do not refresh insertion order.

## Component Design

`SymbolAutocomplete` tree: wrapper `div` → search input row (input + leading icon + spinner) → conditional dropdown panel → option rows. Props:

```ts
type SymbolAutocompleteProps = {
  onSelect: (symbol: string) => void
  placeholder?: string
  isLoading?: boolean
}
```

Local state: `inputValue`, `isOpen`, `activeIndex`. Store-derived state: `searchResults`, `isLoadingSearch`, `searchError`. Keyboard rules: `ArrowDown/ArrowUp` navigate the list, `Enter` selects the active item (or the trimmed, uppercased input), and `Escape` closes the dropdown and clears the highlight. Mouse click also selects. Selecting closes the dropdown, calls `onSelect(symbol)`, clears results, and clears the input.

## Testing Strategy

| Layer | What to Test | Approach |
|---|---|---|
| Unit | `SearchSymbols`, mapper | Vitest for min-length, Common Stock filtering, invalid raw rows. |
| Integration | API route + adapter/client | Mock Finnhub fetch, assert 400/200/error translation and cache-key normalization. |
| UI and store | `SymbolAutocomplete` and market slice | RTL for debounce, loading/empty/error states and interactions; store tests for cancellation, stale ownership and FIFO. |

## Migration / Rollout

No migration required.

## Open Questions

- [ ] None blocking; existing anonymous quote-limit behavior in `LandingSearch` stays applied only after selection triggers quote fetch.
