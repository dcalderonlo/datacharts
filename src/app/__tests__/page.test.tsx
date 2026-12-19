import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RootPage from '../page'
import { StoreProvider } from '@/ui/providers/StoreProvider'
import { usePushNotifications } from '@/ui/hooks/usePushNotifications'

vi.mock('@/ui/hooks/usePushNotifications', () => ({
  usePushNotifications: vi.fn(),
}))

describe('landing store integration', () => {
  beforeEach(() => {
    vi.mocked(usePushNotifications).mockClear()
  })

  afterEach(cleanup)

  it('renders anonymous symbol search without registering push notifications', () => {
    render(<RootPage />)

    expect(screen.getByPlaceholderText(/search a symbol/i)).toBeInTheDocument()
    expect(usePushNotifications).not.toHaveBeenCalled()
  })

  it('preserves push registration for default StoreProvider consumers', () => {
    render(<StoreProvider><span>Store consumer</span></StoreProvider>)

    expect(screen.getByText('Store consumer')).toBeInTheDocument()
    expect(usePushNotifications).toHaveBeenCalledTimes(1)
  })
})
