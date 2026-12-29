const RELOADED_FOR = 'slotted:reloadedFor'
const ENTRY = /<script[^>]+src="([^"]+)"/

/** True while someone could lose what they're typing or saving. */
function isBusy(): boolean {
  return Boolean(
    document.querySelector('[role="dialog"], [data-unsaved]') || /^#\/(login|signup|onboarding)/.test(location.hash),
  )
}

async function reloadIfOutdated() {
  try {
    // 'reload' skips the browser's saved copy of the page and replaces it with the new one.
    const response = await fetch(import.meta.env.BASE_URL, { cache: 'reload' })
    const latest = response.ok ? ENTRY.exec(await response.text())?.[1] : undefined
    const current = document.querySelector('script[type="module"][src]')?.getAttribute('src')
    if (!latest || !current || latest === current || isBusy()) return
    // Only once per version, so a server still handing out the old page can't cause a loop.
    if (sessionStorage.getItem(RELOADED_FOR) === latest) return
    sessionStorage.setItem(RELOADED_FOR, latest)
    location.reload()
  } catch {
    // Offline, or storage is blocked: carry on with this version.
  }
}

/**
 * Loads a new version of the app when it's opened or come back to. Home screen
 * apps stay open for days, so they'd otherwise keep showing an old one.
 */
export function watchForUpdates() {
  void reloadIfOutdated()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void reloadIfOutdated()
  })
}
