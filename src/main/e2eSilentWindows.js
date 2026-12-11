import { app } from 'electron'

/**
 * Keeps E2E windows off screen for the person running the tests locally.
 * The windows stay "shown" but fully transparent and click-through, so
 * Chromium renders and reports them as visible, unlike hidden windows.
 * Opt in with OPENTUBEX_E2E_SILENT=1; only applies to E2E runs.
 */
export function setupE2eSilentWindows() {
  if (!process.env.OPENTUBEX_E2E_USER_DATA_DIR || process.env.OPENTUBEX_E2E_SILENT !== '1') return

  app.dock?.hide()
  app.on('browser-window-created', (_, window) => {
    window.setOpacity(0)
    window.setIgnoreMouseEvents(true)
    window.setSkipTaskbar?.(true)
    // Showing a window would take focus from whatever the person is doing.
    window.show = () => window.showInactive()
    window.focus = () => {}
  })
}
