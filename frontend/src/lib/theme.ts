import { useLayoutEffect } from 'react'

export type Theme = 'day' | 'night'

/** Outside a room it is day; inside, night. Sets <html data-theme> and the browser chrome colour. */
export function useTheme(theme: Theme) {
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'day' ? '#fbf3e8' : '#1e1a33')
  }, [theme])
}
