import { useEffect, useState } from "react"

import { useStorage } from "@plasmohq/storage/hook"

import { KEYS, type ThemePref } from "./constants"

const query = () =>
  typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null

/** Resolves the stored theme preference against the OS setting and keeps it live. */
export function useResolvedTheme() {
  const [pref, setPref] = useStorage<ThemePref>(KEYS.theme, "system")
  const [system, setSystem] = useState<"light" | "dark">(() =>
    query()?.matches ? "dark" : "light"
  )

  useEffect(() => {
    const mq = query()
    if (!mq) return
    const onChange = (e: MediaQueryListEvent) =>
      setSystem(e.matches ? "dark" : "light")
    mq.addEventListener?.("change", onChange)
    return () => mq.removeEventListener?.("change", onChange)
  }, [])

  const resolved: "light" | "dark" =
    (pref || "system") === "system" ? system : (pref as "light" | "dark")
  return { pref: pref || "system", setPref, resolved }
}
