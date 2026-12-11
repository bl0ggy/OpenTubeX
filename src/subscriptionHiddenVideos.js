// @ts-check
/**
 * Subscription videos hidden with "Don't want to watch". Each data scope (the
 * shared data, or a separate profile) keeps its own list as one setting, see
 * `seenMarksSettingId`. The list is kept in backups, and syncs with the
 * history as the encrypted hiddenVideos collection on servers that announce
 * hidden_videos.
 */
export const HIDDEN_VIDEOS_SETTING = 'subscriptionHiddenVideos'

/** Hidden videos are never evicted to make room; the limit only guards against runaway lists. */
export const MAX_SUBSCRIPTION_HIDDEN_VIDEOS = 1_000_000

/** The video fields a mark keeps, so the Hidden videos page can list it without the cache. */
const SNAPSHOT_FIELDS = ['title', 'author', 'authorId', 'lengthSeconds', 'published', 'isShort']

/**
 * @typedef {{
 *   videoId: string,
 *   hiddenAt: number,
 *   unhiddenAt?: number,
 *   title?: string,
 *   author?: string,
 *   authorId?: string,
 *   lengthSeconds?: number,
 *   published?: number,
 *   isShort?: boolean,
 * }} HiddenVideoMark
 * `unhiddenAt` is the time of the latest unhide. It stays, so an older copy
 * of the list, such as a restored backup, cannot hide the video again.
 */

/**
 * @param {Record<string, any>} entry
 * @returns {Partial<HiddenVideoMark>}
 */
function snapshotOf(entry) {
  /** @type {Record<string, any>} */
  const snapshot = {}
  for (const field of SNAPSHOT_FIELDS) {
    const value = entry?.[field]
    if (value === undefined || value === null) continue
    if (field === 'published') {
      const time = value instanceof Date ? value.getTime() : Number(value)
      if (Number.isFinite(time)) snapshot.published = time
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      snapshot[field] = value
    }
  }
  return snapshot
}

/** @type {import('./seenMarks.js').SeenMarkKind<HiddenVideoMark>} */
export const HIDDEN_VIDEO_MARKS = {
  idKey: 'videoId',
  max: MAX_SUBSCRIPTION_HIDDEN_VIDEOS,
  parse: entries => /** @type {HiddenVideoMark[]} */ (entries.filter((/** @type {any} */ entry) => (
    typeof entry?.videoId === 'string' && entry.videoId.length > 0 &&
    Number.isFinite(entry.hiddenAt) && entry.hiddenAt > 0
  ))),
  merge(previous, entry) {
    const unhiddenAt = Math.max(previous?.unhiddenAt ?? 0,
      Number.isFinite(entry.unhiddenAt) && /** @type {number} */ (entry.unhiddenAt) > 0 ? /** @type {number} */ (entry.unhiddenAt) : 0)
    const newer = previous === undefined || entry.hiddenAt >= previous.hiddenAt ? entry : previous
    const older = newer === entry ? previous : entry
    return {
      // The newer hide's details, completed by the older one's
      ...snapshotOf(older ?? {}),
      ...snapshotOf(newer),
      videoId: entry.videoId,
      hiddenAt: newer.hiddenAt,
      ...(unhiddenAt > 0 ? { unhiddenAt } : {}),
    }
  },
  latest: entry => Math.max(entry.hiddenAt, entry.unhiddenAt ?? 0),
}

/**
 * Whether a mark hides its video: it was hidden after its latest unhide.
 * @param {HiddenVideoMark | undefined} mark
 */
export function isHiddenVideoMark(mark) {
  return mark !== undefined && mark.hiddenAt > (mark.unhiddenAt ?? 0)
}

/**
 * The marks for hiding or unhiding videos now.
 * @param {Record<string, any>[]} videos
 * @param {boolean} hidden
 * @param {number} timestamp
 * @returns {HiddenVideoMark[]}
 */
export function createHiddenVideoMarks(videos, hidden, timestamp) {
  return videos
    .filter(video => typeof video?.videoId === 'string' && video.videoId.length > 0)
    .map(video => hidden
      ? { ...snapshotOf(video), videoId: video.videoId, hiddenAt: timestamp }
      // An unhide keeps the mark's earlier hide time, which it outdates
      : { videoId: video.videoId, hiddenAt: Math.min(timestamp, Number(video.hiddenAt) > 0 ? Number(video.hiddenAt) : timestamp), unhiddenAt: timestamp })
}
