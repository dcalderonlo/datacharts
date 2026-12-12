import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import { createMarketSlice } from '../market.slice'

const fixture = (symbol: string) => [{ symbol, description: `${symbol} company`, type: 'Stock' }]
const response = (symbol: string) => ({ ok: true, json: async () => ({ data: fixture(symbol) }) }) as Response

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

afterEach(() => vi.unstubAllGlobals())

describe('symbol search request ownership', () => {
  it.each(['AbortError', 'Error'])('ignores a stale %s and leaves the newer request abortable', async (name) => {
    const first = deferred<Response>()
    const second = deferred<Response>()
    const fetchMock = vi.fn<typeof fetch>().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    vi.stubGlobal('fetch', fetchMock)
    const store = createStore(createMarketSlice)
    const oldRequest = store.getState().searchSymbols('old')
    const oldSignal = fetchMock.mock.calls[0]?.[1]?.signal
    const newRequest = store.getState().searchSymbols('new')
    const newSignal = fetchMock.mock.calls[1]?.[1]?.signal
    expect(oldSignal?.aborted).toBe(true)
    const error = new Error('obsolete failure')
    error.name = name
    first.reject(error)
    await oldRequest
    expect(store.getState().isLoadingSearch).toBe(true)
    expect(store.getState().searchError).toBeNull()
    expect(store.getState().searchResults).toEqual([])
    expect(newSignal?.aborted).toBe(false)
    store.getState().clearSearchResults()
    expect(newSignal?.aborted).toBe(true)
    expect(store.getState()).toMatchObject({ searchResults: [], searchError: null, isLoadingSearch: false, searchAbortController: null })
    second.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    await newRequest
    expect(store.getState()).toMatchObject({ searchResults: [], searchError: null, isLoadingSearch: false, searchAbortController: null })
  })

  it.each(['clear', 'new query'])('ignores and does not cache a stale success after %s', async (action) => {
    const first = deferred<Response>()
    const second = deferred<Response>()
    const fetchMock = vi.fn().mockReturnValueOnce(first.promise)
    if (action === 'new query') fetchMock.mockReturnValueOnce(second.promise)
    fetchMock.mockResolvedValue(response('OLD'))
    vi.stubGlobal('fetch', fetchMock)
    const store = createStore(createMarketSlice)
    const oldRequest = store.getState().searchSymbols('old')
    let newRequest: Promise<void> | undefined
    if (action === 'clear') store.getState().clearSearchResults()
    else newRequest = store.getState().searchSymbols('new')
    first.resolve(response('OLD'))
    await oldRequest
    expect(store.getState().searchResults).toEqual([])
    expect(store.getState().searchError).toBeNull()
    expect(store.getState().isLoadingSearch).toBe(action === 'new query')
    if (newRequest) {
      second.resolve(response('NEW'))
      await newRequest
      expect(store.getState().searchResults).toEqual(fixture('NEW'))
    }
    await store.getState().searchSymbols('old')
    expect(fetchMock).toHaveBeenCalledTimes(action === 'clear' ? 2 : 3)
    expect(store.getState().searchResults).toEqual(fixture('OLD'))
  })

  it('preserves normalized cache hits and FIFO eviction without refreshing hits', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const query = new URL(url, 'http://localhost').searchParams.get('q')
      if (query === null) throw new Error('Expected a symbol search query')
      return response(query)
    })
    vi.stubGlobal('fetch', fetchMock)
    const store = createStore(createMarketSlice)
    for (let i = 0; i < 20; i++) await store.getState().searchSymbols(`sym${i}`)
    await store.getState().searchSymbols('  SyM0  ')
    expect(fetchMock).toHaveBeenCalledTimes(20)
    expect(store.getState()).toMatchObject({ searchResults: fixture('SYM0'), searchError: null, isLoadingSearch: false })
    await store.getState().searchSymbols('sym20')
    await store.getState().searchSymbols('sym1')
    expect(fetchMock).toHaveBeenCalledTimes(21)
    await store.getState().searchSymbols('sym0')
    expect(fetchMock).toHaveBeenCalledTimes(22)
    expect(store.getState().searchResults).toEqual(fixture('SYM0'))
  })

  it('preserves active abort and regular error handling', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(Object.assign(new Error('cancelled'), { name: 'AbortError' })).mockRejectedValueOnce(new Error('network failure'))
    vi.stubGlobal('fetch', fetchMock)
    const store = createStore(createMarketSlice)
    await store.getState().searchSymbols('abort')
    expect(store.getState()).toMatchObject({ searchResults: [], searchError: null, isLoadingSearch: false, searchAbortController: null })
    await store.getState().searchSymbols('error')
    expect(store.getState()).toMatchObject({ searchResults: [], searchError: 'network failure', isLoadingSearch: false, searchAbortController: null })
  })
})
