# Symbol Lookup Specification

## Purpose

Enables users to search for market symbols by company name or ticker using an autocomplete dropdown.

## ADDED Requirements

### Requirement: Domain Entity and Port

The system MUST define a `SymbolSearchResult` entity and a port `IMarketRepository.searchSymbols`.

- `SymbolSearchResult` MUST contain `symbol` (string), `description` (string), and `type` (string).
- `IMarketRepository.searchSymbols` MUST accept a query string and return an array of `SymbolSearchResult` objects.

#### Scenario: Valid mapping
- GIVEN a valid market API response
- WHEN mapped to the domain
- THEN the entity has `symbol`, `description`, and `type` properties.

### Requirement: Use-Case Behavior

The `SearchSymbols` use-case MUST orchestrate search logic and filter results.

- The query MUST be at least 3 characters.
- Results MUST be filtered by `type` equal to "Common Stock" by default.

#### Scenario: Query under 3 characters
- GIVEN a query string of 2 characters
- WHEN the use-case executes
- THEN it MUST return an empty array without querying the repository.

#### Scenario: Filter Common Stock
- GIVEN the repository returns ETFs and Common Stock
- WHEN the use-case executes
- THEN it MUST return only Common Stock items.

### Requirement: API Route

The `/api/market/search` route MUST handle client requests and apply server-side caching.

- MUST accept `q` (string) query parameter.
- MUST return 400 Bad Request if `q` is missing or under 3 characters.
- MUST return 200 OK with the array of results on success.
- MUST return 500 Internal Server Error if the repository fails.
- MUST cache the response for 30 seconds using Next.js caching.

#### Scenario: Missing query
- GIVEN a request to the API without a `q` parameter
- WHEN the request is processed
- THEN the API MUST return 400.

#### Scenario: Server Cache
- GIVEN a valid query is requested twice within 30 seconds
- WHEN the second request is processed
- THEN it MUST serve the cached response without hitting the external API.

### Requirement: UI Behavior and Cancellation

The `SymbolAutocomplete` molecule MUST provide debounced search, handle loading states, and prevent race conditions.

- The search input MUST be debounced by 400ms.
- Dropdown MUST show states: Loading, Results, Empty (no matches), Error.
- The UI MUST display the result's `type` alongside the `description`.
- Selecting an item MUST close the dropdown and trigger the quote fetch.
- In-flight requests MUST be cancelled using an `AbortController` if a new query is triggered.

#### Scenario: Rapid typing
- GIVEN the user types "APP" and then "APPL" within 400ms
- WHEN the debounce period ends
- THEN only one request for "APPL" MUST be sent.

#### Scenario: Request cancellation
- GIVEN a request for "APP" is pending and the user types "AAPL"
- WHEN the second request starts
- THEN the first request MUST be aborted to prevent race conditions.

#### Scenario: Result selection
- GIVEN the user is viewing autocomplete results
- WHEN a result is clicked
- THEN the dropdown closes AND a quote fetch is triggered for that symbol.

### Requirement: Client Cache

The client-side state store MUST maintain a session-level cache of search results.

- MUST cache up to the last 20 queries.
- Cached results MUST be returned instantly without network request.

#### Scenario: Cache hit
- GIVEN the user searched for "AAPL" previously in the session
- WHEN the user searches for "AAPL" again
- THEN results MUST be served instantly from the store cache.