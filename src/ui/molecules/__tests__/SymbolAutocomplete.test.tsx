import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SymbolAutocomplete } from '../SymbolAutocomplete'

const store = vi.hoisted(() => ({
  searchSymbols: vi.fn(),
  clearSearchResults: vi.fn(),
  searchResults: [] as { symbol: string; description: string; type: string }[],
  isLoadingSearch: false,
  searchError: null as string | null,
}))

vi.mock('@/ui/providers/StoreProvider', () => ({
  useAppStore: (selector: (state: typeof store) => unknown) => selector(store),
}))

const results = [
  { symbol: 'AAPL', description: 'Apple Inc', type: 'Equity' },
  { symbol: 'AAP', description: 'Advance Auto Parts', type: 'Stock' },
]

function setup() {
  const onSelect = vi.fn()
  const view = render(<SymbolAutocomplete onSelect={onSelect} />)
  const input = screen.getByPlaceholderText('Search symbol…')
  return { ...view, input, onSelect }
}

function change(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } })
}

function advance(ms = 400) {
  act(() => { vi.advanceTimersByTime(ms) })
}

function open(input: HTMLElement) {
  change(input, 'aap')
  advance()
}

describe('SymbolAutocomplete', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    store.searchSymbols.mockReset()
    store.clearSearchResults.mockReset()
    store.searchResults = []
    store.isLoadingSearch = false
    store.searchError = null
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('searches once after 400ms for the latest normalized input', () => {
    const { input } = setup()
    change(input, ' aa ')
    advance(300)
    change(input, ' aapl ')
    advance(399)
    expect(store.searchSymbols).not.toHaveBeenCalled()
    advance(1)
    expect(store.searchSymbols).toHaveBeenCalledTimes(1)
    expect(store.searchSymbols).toHaveBeenCalledWith('AAPL')
  })

  it('reschedules a cancelled search on refocus without resetting it on repeated focus', () => {
    const { input, onSelect } = setup()
    fireEvent.focus(input)
    change(input, ' aapl ')
    advance(200)
    fireEvent.blur(input)
    advance(400)
    expect(store.searchSymbols).not.toHaveBeenCalled()
    expect(input).toHaveAttribute('aria-expanded', 'false')

    fireEvent.focus(input)
    advance(200)
    fireEvent.focus(input)
    advance(199)
    expect(store.searchSymbols).not.toHaveBeenCalled()
    advance(1)
    expect(store.searchSymbols).toHaveBeenCalledExactlyOnceWith('AAPL')
    advance(400)
    expect(store.searchSymbols).toHaveBeenCalledTimes(1)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('restarts an escaped pending search only on intentional ArrowDown', () => {
    store.searchResults = results
    const { input, onSelect } = setup()
    fireEvent.focus(input)
    change(input, ' aapl ')
    advance(200)
    fireEvent.keyDown(input, { key: 'Escape' })
    advance(400)
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(store.searchSymbols).not.toHaveBeenCalled()

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).not.toHaveAttribute('aria-activedescendant')
    expect(onSelect).not.toHaveBeenCalled()
    advance(399)
    expect(store.searchSymbols).not.toHaveBeenCalled()
    advance(1)
    expect(store.searchSymbols).toHaveBeenCalledExactlyOnceWith('AAPL')
    expect(input).not.toHaveAttribute('aria-activedescendant')
    expect(onSelect).not.toHaveBeenCalled()
    advance(400)
    expect(store.searchSymbols).toHaveBeenCalledTimes(1)
  })

  it('reopens completed results immediately on refocus without searching again', () => {
    store.searchResults = results
    const { input } = setup()
    fireEvent.focus(input)
    open(input)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(store.searchSymbols).toHaveBeenCalledExactlyOnceWith('AAP')
    fireEvent.blur(input)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    fireEvent.focus(input)
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-expanded', 'true')
    advance(400)
    expect(store.searchSymbols).toHaveBeenCalledTimes(1)
  })

  it('does not search for fewer than three trimmed characters', () => {
    const { input } = setup()
    change(input, ' ab ')
    advance()
    expect(store.searchSymbols).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('names the editable combobox independently of its placeholder and links only a visible listbox', () => {
    store.searchResults = results
    const { input } = setup()
    expect(input).toHaveAttribute('role', 'combobox')
    expect(input).toHaveAccessibleName()
    expect(input).toHaveAttribute('aria-autocomplete', 'list')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).not.toHaveAttribute('aria-controls')
    // Removing the placeholder must not remove the accessible name.
    input.removeAttribute('placeholder')
    expect(input).toHaveAccessibleName()
    open(input)
    const listbox = screen.getByRole('listbox')
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(listbox.id).not.toBe('')
    expect(input).toHaveAttribute('aria-controls', listbox.id)
    change(input, 'aa')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).not.toHaveAttribute('aria-controls')
  })

  it('navigates options with arrows while keeping focus on the input', () => {
    store.searchResults = results
    const { input } = setup()
    input.focus()
    open(input)
    const [first, last] = screen.getAllByRole('option')
    if (!first || !last) throw new Error('Expected two symbol options')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(last).toHaveAttribute('aria-selected', 'true')
    expect(last.id).not.toBe('')
    expect(input).toHaveAttribute('aria-activedescendant', last.id)
    expect(document.getElementById(last.id)).toBe(last)
    expect(input).toHaveFocus()
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(input).toHaveAttribute('aria-activedescendant', first.id)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-activedescendant', last.id)
    expect(input).toHaveFocus()
  })

  it('selects the active result on Enter and closes the list', () => {
    store.searchResults = results
    const { input, onSelect } = setup()
    open(input)
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('AAPL')
    expect(input).toHaveValue('')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(store.clearSearchResults).toHaveBeenCalled()
  })

  it('dismisses on Escape even when a debounce is pending', () => {
    store.searchResults = results
    const { input } = setup()
    open(input)
    change(input, 'aapl')
    fireEvent.keyDown(input, { key: 'Escape' })
    advance()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(store.searchSymbols).toHaveBeenCalledTimes(1)
  })

  it('dismisses on outside click even when a debounce is pending', () => {
    store.searchResults = results
    const { input } = setup()
    open(input)
    change(input, 'aapl')
    fireEvent.mouseDown(document.body)
    advance()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(store.searchSymbols).toHaveBeenCalledTimes(1)
  })

  it('shows loading, empty, and error states without linking an absent listbox', () => {
    store.isLoadingSearch = true
    const { input, rerender } = setup()
    open(input)
    expect(screen.getByText('Searching…')).toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).not.toHaveAttribute('aria-controls')
    store.isLoadingSearch = false
    rerender(<SymbolAutocomplete onSelect={vi.fn()} />)
    expect(screen.getByText('No results found')).toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    store.searchError = 'Search failed'
    rerender(<SymbolAutocomplete onSelect={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Search failed')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it.each(['loading', 'error'])('does not select a hidden result during %s', (state) => {
    store.searchResults = results
    store.isLoadingSearch = state === 'loading'
    store.searchError = state === 'error' ? 'Search failed' : null
    const { input, onSelect } = setup()
    open(input)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).not.toHaveAttribute('aria-activedescendant')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('AAP')
  })

  it('shows each result type alongside its description', () => {
    store.searchResults = results
    const { input } = setup()
    open(input)
    const option = screen.getByRole('option', { name: /AAPL/ })
    expect(within(option).getByText('Apple Inc')).toBeInTheDocument()
    expect(within(option).getByText('Equity')).toBeInTheDocument()
  })

  it('selects a result via click and closes the list', () => {
    store.searchResults = results
    const { input, onSelect } = setup()
    open(input)
    fireEvent.click(screen.getByRole('option', { name: /AAPL/ }))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('AAPL')
    expect(input).toHaveValue('')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('submits a trimmed, uppercased ticker without suggestions on Enter', () => {
    const { input, onSelect } = setup()
    change(input, ' msft ')
    fireEvent.keyDown(input, { key: 'Enter' })
    advance()
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('MSFT')
    expect(store.searchSymbols).not.toHaveBeenCalled()
    expect(input).toHaveValue('')
  })

  it('preserves direct submission of a ticker shorter than the search minimum', () => {
    const { input, onSelect } = setup()
    change(input, ' a ')
    advance()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('A')
    expect(store.searchSymbols).not.toHaveBeenCalled()
    expect(input).toHaveValue('')
  })
})
