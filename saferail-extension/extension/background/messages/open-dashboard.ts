import type { PlasmoMessaging } from "@plasmohq/messaging"

/** Lets the in-page overlay open the SafeRail console (content scripts can't open extension pages directly). */
const handler: PlasmoMessaging.MessageHandler = async (_req, res) => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("tabs/dashboard.html") })
  res.send({ ok: true })
}

export default handler
