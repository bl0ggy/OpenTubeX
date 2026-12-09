/**
 * Channels that stopped publishing are checked less often by automatic
 * refreshes, so that they cost fewer requests while staying subscribed.
 */

const DAY_MS = 86_400_000
export const INACTIVE_6_MONTHS_MS = 182 * DAY_MS
export const INACTIVE_1_YEAR_MS = 365 * DAY_MS

/**
 * How often automatic refreshes check a channel, by the time since its last
 * upload. `null` checks it on every refresh.
 * @type {{ inactiveFor: number, interval: number }[]} longest inactivity first
 */
export const INACTIVE_CHANNEL_REFRESH_INTERVALS = [
  { inactiveFor: INACTIVE_1_YEAR_MS, interval: 7 * DAY_MS },
  { inactiveFor: INACTIVE_6_MONTHS_MS, interval: DAY_MS }
]

/**
 * The newest upload, short or finished stream stored for each channel
 * @param {Record<string, { videos?: object[] | null } | undefined>[]} caches
 * @returns {Map<string, number>}
 */
export function getLastUploadByChannel(caches) {
  const lastUploads = new Map()
  for (const cache of caches) {
    for (const [channelId, cacheEntry] of Object.entries(cache ?? {})) {
      for (const video of cacheEntry?.videos ?? []) {
        if (video.isUpcoming === true || video.isCollaboration === true) continue
        const published = Number(video.published)
        if (!Number.isFinite(published)) continue
        if (published > (lastUploads.get(channelId) ?? -Infinity)) lastUploads.set(channelId, published)
      }
    }
  }
  return lastUploads
}

/**
 * @param {number | undefined} lastUpload
 * @param {number} now
 * @returns {number | null} the time between checks, or null for every refresh
 */
export function getChannelRefreshInterval(lastUpload, now) {
  if (lastUpload === undefined) return null
  const inactiveFor = now - lastUpload
  return INACTIVE_CHANNEL_REFRESH_INTERVALS.find(rule => inactiveFor >= rule.inactiveFor)?.interval ?? null
}

/**
 * Whether an automatic refresh checks the channel
 * @param {number | undefined} lastUpload
 * @param {Date | number | string | undefined} fetchedAt when the feed was last fetched
 * @param {number} now
 */
export function isInactiveChannelRefreshDue(lastUpload, fetchedAt, now) {
  const interval = getChannelRefreshInterval(lastUpload, now)
  if (interval === null || fetchedAt == null) return true
  const fetchedTime = new Date(fetchedAt).getTime()
  // A fetch time in the future is a changed clock, which shouldn't stop checks
  return !Number.isFinite(fetchedTime) || fetchedTime > now || now - fetchedTime >= interval
}

/**
 * Channels inactive for at least `minimumAge`, longest without upload first.
 * Channels never fetched are left out, as nothing tells when they published.
 * @template {{ key: string }} T
 * @param {T[]} entries
 * @param {Map<string, number>} lastUploads
 * @param {number} minimumAge
 * @param {number} now
 * @returns {T[]}
 */
export function selectInactiveChannels(entries, lastUploads, minimumAge, now) {
  return entries
    .filter(entry => lastUploads.has(entry.key) && now - lastUploads.get(entry.key) >= minimumAge)
    .sort((a, b) => lastUploads.get(a.key) - lastUploads.get(b.key))
}
