# Proposal: Symbol Lookup

## Intent

Users currently must type exact stock tickers into the search bar, which causes friction if they don't know the symbol (e.g. typing "Apple" instead of "AAPL"). We need a symbol autocomplete feature that searches the market by company name or ticker to improve UX and reduce failed quote requests.

## Scope

### In Scope
- `SymbolSearchResult` domain entity and `IMarketRepository.searchSymbols` port.
- `SearchSymbols` use-case.
- Finnhub API integration for the `/search` endpoint.
- `/api/market/search` Next.js route with `unstable_cache`.
- `SymbolAutocomplete` UI molecule alongside the existing `SearchBar`.
- Zustand market slice updates for search state and a local in-memory cache.
- Filtering results to "Common Stock" by default.
- AbortController implementation to prevent race conditions.

### Out of Scope
- Dedicated full-page search results view.
- Advanced filtering UI (options for ETFs, crypto, etc.).
- Counting search lookups against the anonymous user rate limit (only quote fetches count).

## Capabilities

### New Capabilities
- `symbol-lookup`: Autocomplete search by company name or ticker returning matched symbols.

### Modified Capabilities
None

## Approach

We will implement a hybrid debounced search (3-character minimum, 400ms debounce) to balance UX with Finnhub's rate limits. The architecture will follow our existing hexagonal ports & adapters pattern: FinnhubClient -> Mapper -> Adapter -> Use-Case -> API Route -> Zustand -> UI. To mitigate rate limits and improve speed, we will use a two-layer cache: Next.js `unstable_cache` (30s) on the server, and an in-memory Zustand cache of up to 20 normalized queries on the client (FIFO eviction; hits do not refresh insertion order). Race conditions will be prevented via `AbortController`.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `src/core/domain/entities/` | New | `SymbolSearchResult.ts` |
| `src/core/domain/ports/IMarketRepository.ts` | Modified | Add `searchSymbols` method |
| `src/core/use-cases/SearchSymbols.ts` | New | Orchestrates search logic |
| `src/infrastructure/finnhub/` | Modified | Add `fetchSymbolSearch`, mapper, and adapter implementation |
| `src/app/api/market/search/route.ts` | New | API route with `unstable_cache` |
| `src/ui/molecules/SymbolAutocomplete.tsx` | New | Autocomplete input and dropdown |
| `src/ui/organisms/` | Modified | `QuotePanel` and `LandingSearch` use new molecule |
| `src/store/market.slice.ts` | Modified | Add search action, state, and cache |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Finnhub Rate Limits | Medium | 400ms debounce, 3-char minimum, and 2-layer caching |
| Async Race Conditions | Medium | Use `AbortController` to cancel stale requests |
| Irrelevant Results | High | Filter response to "Common Stock" by default |

## Rollback Plan

Revert `QuotePanel` and `LandingSearch` to use the base `SearchBar` component directly, bypassing `SymbolAutocomplete`, and remove the `SearchSymbols` use-case call.

## Dependencies

- Finnhub `/search` endpoint (free tier).

## Success Criteria

- [ ] Users can type a company name (e.g., "Apple") and see "AAPL" in a dropdown.
- [ ] Selecting an option successfully fetches the quote.
- [ ] Typing rapidly does not trigger rate limit errors.
- [ ] Stale autocomplete results do not overwrite newer results.
