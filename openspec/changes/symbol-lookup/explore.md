# Exploration: Symbol Lookup / Autocomplete via Finnhub `/search`

## Current State

- `SearchBar` (`src/ui/molecules/SearchBar.tsx`) debounces input 500ms and calls `onSearch(trimmed.toUpperCase())` directly — users must know the exact ticker.
- `QuotePanel` and `LandingSearch` both consume `SearchBar` and wire `onSearch` to `fetchQuote` (Zustand action → `/api/market/quotes?symbol=`).
- The domain port `IMarketRepository` has four methods: `getQuote`, `getIndices`, `getCompanyProfile`, `getVolatility`. No search method exists.
- `FinnhubMarketAdapter` implements the port. Infrastructure pattern: `FinnhubClient` (raw fetch) → mapper → adapter → use-case → API route → Zustand slice → UI.
- API routes use `unstable_cache` (Next.js) for 60s revalidation on quote calls. No in-memory or Redis caching layer exists.
- A mock mode switch (`isMockMode()`) exists in API routes for development.
- Finnhub free tier: **30 API calls/second**, **60 calls/minute** for search endpoint (same bucket as quote).

---

## Affected Areas

- `src/core/domain/entities/` — new `SymbolSearchResult.ts` entity needed
- `src/core/domain/ports/IMarketRepository.ts` — add `searchSymbols(query: string): Promise<SymbolSearchResult[]>`
- `src/core/use-cases/` — new `SearchSymbols.ts` use-case
- `src/infrastructure/finnhub/FinnhubClient.ts` — add `fetchSymbolSearch(query: string)`
- `src/infrastructure/finnhub/mappers/` — new `SymbolSearchMapper.ts`
- `src/infrastructure/finnhub/adapters/FinnhubMarketAdapter.ts` — implement `searchSymbols`
- `src/infrastructure/mock/fixtures.ts` — add mock search results
- `src/app/api/market/search/route.ts` — new API route
- `src/ui/molecules/SearchBar.tsx` — enhance with autocomplete dropdown, OR
- `src/ui/molecules/` — new `SymbolAutocomplete.tsx` molecule
- `src/ui/organisms/QuotePanel.tsx` — wire new search component
- `src/ui/organisms/LandingSearch.tsx` — wire new search component
- `src/store/market.slice.ts` — optional: add `searchResults` slice state

---

## Approaches

### 1. Search-as-you-type (debounced, ~400ms)
Fire Finnhub `/search` on each debounced keystroke; display dropdown with results; on selection, call `fetchQuote(symbol)`.

| Pros | Cons |
|------|------|
| Best UX — instant feedback | Highest API call volume |
| Standard autocomplete pattern | Finnhub free tier: ~1 req/sec sustainable with 400ms debounce |
| No extra user action needed | Requires loading + empty states in dropdown |

- **Effort**: Medium
- **Rate risk**: With 400ms debounce, a fast typist ("Apple Inc") triggers ~10 keystrokes = 10 calls. At 60 calls/minute limit, this burns 16% of the per-minute budget per search session. Acceptable for low traffic; risky under concurrent users.

---

### 2. On-submit / explicit trigger (enter key or search button click)
User types query and presses Enter (or clicks a button). One API call per deliberate action.

| Pros | Cons |
|------|------|
| Zero rate-limit risk | Less fluid UX |
| Simplest to implement | Two-step interaction (type → submit → pick from list) |
| Works well for power users | Still requires a results list UI |

- **Effort**: Low

---

### 3. Hybrid: debounce with minimum 3 chars + local deduplication
Only fire after 3+ characters AND only if query changed from last fired query. Combine with search-as-you-type UX.

| Pros | Cons |
|------|------|
| Best balance of UX and rate safety | Slightly more complex debounce logic |
| Eliminates single-char noise | Still needs dropdown UI |
| Predictable call budget | |

- **Effort**: Medium (only marginally more than option 1)
- **Rate math**: 3-char minimum eliminates early keystrokes. Realistic query: 2–3 unique calls per search session.

---

### 4. Separate `SymbolLookup` page/modal (not inline autocomplete)
A dedicated `/search` page or modal with a full-page results list.

| Pros | Cons |
|------|------|
| No SearchBar rework | Breaks current UX flow |
| Clean separation of concerns | Users must navigate away from current context |
| Good for advanced filters (type: stock/ETF/crypto) | Over-engineered for the current scope |

- **Effort**: Medium-High

---

## Questions Answered

### 1. Domain entity/port changes
- New entity: `SymbolSearchResult { symbol, displaySymbol, description, type }` — directly maps Finnhub's response fields.
- New port method: `IMarketRepository.searchSymbols(query: string): Promise<SymbolSearchResult[]>`
- New use-case: `SearchSymbols` — thin orchestrator, same pattern as `GetRealTimeQuote`.

### 2. New use-case or extend existing?
**New use-case** (`SearchSymbols.ts`). It is semantically distinct from fetching a quote — different domain action, different lifecycle, different caching strategy. Extending `GetRealTimeQuote` would violate SRP.

### 3. UI placement
**Enhance `SearchBar` into a controlled `SymbolAutocomplete` molecule** — rather than replacing it. Keep `SearchBar` as the dumb input atom. Create `SymbolAutocomplete` as a molecule that wraps `SearchBar` + a `SearchResultDropdown` atom. `QuotePanel` and `LandingSearch` swap `SearchBar` for `SymbolAutocomplete`. This respects Atomic Design layering.

### 4. Rate limit implications
- Finnhub free: **60 calls/minute** shared across all endpoints from the API key.
- Search-as-you-type at 400ms debounce: sustainable for 1 concurrent user, risky at 5+ concurrent users.
- **Recommended**: Approach 3 (hybrid: 3-char minimum + 400ms debounce). Reduces calls to 2–3 per search session.
- Additional mitigation: cache search results at the API route level with `unstable_cache` (short TTL: 30s). Same query typed twice within 30s = zero extra calls.

### 5. Caching strategy
Two layers:
- **API route cache** (`unstable_cache`, 30s TTL): keyed by normalized query string. Protects Finnhub from duplicate rapid requests.
- **Client-side in-memory** (Zustand slice or `useRef` map): cache last N queries for the session. Typing "Apple" → selecting → re-typing "Apple" hits the client cache, not the server. Simple `Map<string, SymbolSearchResult[]>` in the slice, max 20 entries (LRU not needed at this scale).

### 6. Risks and edge cases
- **Empty results**: Finnhub returns `{ count: 0, result: [] }` for unknown queries — must handle gracefully (show "No results" state, not an error).
- **All-symbol ambiguity**: Query "A" returns hundreds of results. The 3-char minimum prevents this.
- **Symbol type noise**: Finnhub returns stocks, ETFs, crypto, forex, indices — mixed types. UI should show `type` badge (or filter to `Common Stock` by default with a toggle).
- **International symbols**: Finnhub `/search` returns symbols from all exchanges (e.g., `AAPL.US`, `AAPL`). The `displaySymbol` field is more user-friendly; the `symbol` field is what should be passed to `/quote`.
- **Finnhub 403/token invalid**: Already handled by `FinnhubError` → `MarketError` translation. No extra handling needed.
- **Race conditions**: If query A fires, then query B fires, and B resolves before A — the dropdown would flicker to stale A results. Must cancel or ignore stale responses (use `AbortController` or compare query string at response time).
- **LandingSearch anon rate limit**: Currently 3 free searches. Symbol lookup calls are separate from quote calls — the current counter only tracks `/api/market/quotes` calls. Need to decide: does each lookup call count? Recommendation: no, only the final quote fetch counts (lookup is cheap, quote is the value event).

---

## Recommendation

**Approach 3 (Hybrid debounce) + `SymbolAutocomplete` molecule + two-layer cache.**

Concrete implementation plan:
1. Add `SymbolSearchResult` entity and `searchSymbols` port method.
2. Add `SearchSymbols` use-case.
3. Add `fetchSymbolSearch` to `FinnhubClient`, `SymbolSearchMapper`, implement in `FinnhubMarketAdapter`.
4. Add `/api/market/search` route with `unstable_cache` (30s).
5. Add `searchResults` + `searchSymbols` action to `market.slice.ts`.
6. Create `SearchResultDropdown` atom + `SymbolAutocomplete` molecule.
7. Swap `SearchBar` for `SymbolAutocomplete` in `QuotePanel` and `LandingSearch`.

No breaking changes to existing API routes or components. `SearchBar` remains intact as a reusable atom.

---

## Risks

- Finnhub free-tier rate limits under concurrent users — mitigated by debounce + cache strategy.
- Race conditions in async dropdown — requires `AbortController` pattern in the Zustand action or a custom hook.
- Symbol type filtering UX — needs a default sensible filter (Common Stock) to avoid overwhelming users with 200+ results for common queries.
- LandingSearch anon counter semantics — must explicitly decide whether lookup calls count against the 3-search limit (recommendation: no).

---

## Ready for Proposal

**Yes.** The scope is well-defined, the architecture fits cleanly into the existing hexagonal structure, and all six questions are answered. The recommended approach is low-risk and incrementally deliverable.
