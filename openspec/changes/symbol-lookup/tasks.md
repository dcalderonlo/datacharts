# Tasks: Symbol Lookup

## Branch reconciliation

Reconciled against the complete `feat/symbol-lookup` feature at `025fac1c0d8fba23dda46dcdd069efe09d17217c`. Items 3.2–3.4 are implemented. Dedicated use-case and mapper tests (4.1), and dedicated Finnhub client and search route tests (4.2), remain open. For 4.3, RTL covers debounce, interactions and feedback; store tests cover cancellation, stale ownership and FIFO. The parent observed Vitest job-8 on this exact revision: Node 24.15.0, `npm ci` exit 0, Vitest exit 0, 18 files / 88 tests passed, unchanged lockfile. This is UI and store evidence only; manual acceptance and hosted verification are not claimed.

The forecast below is historical: it was the original review plan, not the current delivery decision. The selected delivery is one documentation PR against the complete feature.

## Historical Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~480-650 |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 foundation+backend → PR 2 store+UI → PR 3 tests/polish |
| Delivery strategy | ask-on-risk |
| Chain strategy | pending |

Decision needed before apply: Yes
Chained PRs recommended: Yes
Chain strategy: pending
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Notes |
|------|------|-----------|-------|
| 1 | Domain, use-case, Finnhub, API route | PR 1 | Clean backend slice with route tests |
| 2 | Zustand + SymbolAutocomplete + panel wiring | PR 2 | Depends on PR 1; UI review stays focused |
| 3 | Remaining unit/UI coverage and polish | PR 3 | Depends on PR 2 |

## Dependency Graph

`1.1 → 1.2 → 2.1 → 2.2 → 2.3 → 3.1 → 3.2 → 3.3 → 4.1`

## Phase 1: Foundation

- [x] 1.1 Create `src/core/domain/entities/SymbolSearchResult.ts` and extend `src/core/domain/ports/IMarketRepository.ts` with `searchSymbols(query)` (~20 lines).
- [x] 1.2 Create `src/core/use-cases/SearchSymbols.ts` to normalize input, short-circuit under 3 chars, and filter `type === "Common Stock"` (~35 lines).

## Phase 2: Infrastructure

- [x] 2.1 Extend `src/infrastructure/finnhub/FinnhubClient.ts` with raw `/search` types, `fetchSymbolSearch`, and 429/5xx/malformed handling (~45 lines).
- [x] 2.2 Create `src/infrastructure/finnhub/mappers/SymbolSearchMapper.ts` to map valid raw rows and drop incomplete entries (~25 lines).
- [x] 2.3 Update `src/infrastructure/finnhub/adapters/FinnhubMarketAdapter.ts` to implement `searchSymbols()` and translate `FinnhubError` to `MarketError` (~20 lines).

## Phase 3: Integration

- [x] 3.1 Create `src/app/api/market/search/route.ts` with Zod validation, normalized cache key, `unstable_cache`, and consistent 400/500 responses (~55 lines).
- [x] 3.2 Update `src/store/market.slice.ts` with search state, 20-query cache, abort-controller lifecycle, `searchSymbols`, and `clearSearchResults` (~80 lines).
- [x] 3.3 Create `src/ui/molecules/SymbolAutocomplete.tsx` with 400ms debounce, loading/error/empty/result states, keyboard navigation, and select-close behavior (~140 lines).
- [x] 3.4 Replace `SearchBar` usage in `src/ui/organisms/QuotePanel.tsx` and `src/ui/organisms/LandingSearch.tsx`, preserving quote fetch flow and anon limit rules (~45 lines).

## Phase 4: Testing

- [ ] 4.1 Add `src/core/use-cases/__tests__/SearchSymbols.test.ts` and `src/infrastructure/finnhub/mappers/__tests__/SymbolSearchMapper.test.ts` for min-length, Common Stock filtering, and invalid-row drops (~70 lines).
- [ ] 4.2 Extend `src/infrastructure/finnhub/__tests__/FinnhubClient.test.ts`, add `src/app/api/market/search/__tests__/route.test.ts`, and cover cache-key normalization plus API error mapping (~90 lines).
- [x] 4.3 Cover autocomplete debounce, feedback and interactions with RTL, and cancellation, stale ownership and FIFO with store tests. Parent-observed Vitest job-8 on `025fac1c`: 18 files / 88 tests passed (UI and store evidence only).
