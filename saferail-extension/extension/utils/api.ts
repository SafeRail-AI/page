import { Storage } from "@plasmohq/storage"

import { DEFAULT_HOST, KEYS } from "../lib/constants"

const storage = new Storage()

/**
 * Resolves an API path against the configured backend host.
 * Falls back to the same default the popup shows, so the background worker
 * and the UI never disagree about where requests go.
 */
export const getBackendUrl = async (path: string): Promise<string> => {
  let baseHost = (await storage.get(KEYS.baseHost)) as string
  if (!baseHost) baseHost = DEFAULT_HOST

  let cleanHost = baseHost.trim().replace(/\/$/, "")

  // Bare localhost without a port routes to the backend's default port 3000.
  if (/^https?:\/\/(localhost|127\.0\.0\.1)$/.test(cleanHost)) {
    cleanHost = `${cleanHost}:3000`
  }

  const cleanPath = path.startsWith("/") ? path : `/${path}`
  return `${cleanHost}${cleanPath}`
}
