import { extractAssignedJsonObject } from './assigned-json.js'

/**
 * The parts of the exact publication date queue that need no store, see
 * exactPublicationDates.js
 */

export const EXACT_DATE_MAX_ATTEMPTS = 3

/**
 * @typedef {object} QueuedVideo
 * @property {string} videoId
 * @property {string} channelId the subscribed channel whose feed stores the video
 * @property {string} [authorId] the video's channel, when it is another one, as for a collaboration
 * @property {string} [title]
 * @property {string} [author]
 * @property {number} [lengthSeconds]
 * @property {number} [published] the estimated date
 * @property {number} queuedAt
 * @property {number} [attempts]
 */

/**
 * Whether a video's date is a guess that its watch page can make exact
 * @param {object} video
 */
export function hasEstimatedPublicationDate(video) {
  return video?.type === 'video' &&
    typeof video.videoId === 'string' &&
    typeof video.authorId === 'string' &&
    Number.isFinite(video.published) &&
    video.publishedIsExact !== true &&
    video.isRSS !== true &&
    video.isUpcoming !== true &&
    video.premiere !== true &&
    video.liveNow !== true &&
    video.isShort !== true
}

/**
 * Whether a subscription feed video's date is a guess that its watch page can make exact
 * @param {object} video
 * @param {object[] | null | undefined} cachedChannelVideos the subscription
 * feed's stored videos of the video's channel
 */
export function needsExactPublicationDate(video, cachedChannelVideos) {
  return hasEstimatedPublicationDate(video) &&
    // Only the subscription feeds' videos, whose dates are stored
    Array.isArray(cachedChannelVideos) &&
    cachedChannelVideos.some(entry => entry.videoId === video.videoId)
}

/**
 * @param {QueuedVideo[]} queue
 * @param {object} video
 * @param {number} now
 * @param {string} [channelId] the subscribed channel whose feed stores the video, its author's by default
 * @returns {QueuedVideo[]} the same queue when the video is already in it
 */
export function addToExactDateQueue(queue, video, now, channelId = video.authorId) {
  if (queue.some(entry => entry.videoId === video.videoId)) return queue
  return [...queue, {
    videoId: video.videoId,
    channelId,
    ...(channelId !== video.authorId ? { authorId: video.authorId } : {}),
    title: video.title,
    author: video.author,
    lengthSeconds: video.lengthSeconds,
    published: video.published,
    queuedAt: now
  }]
}

/**
 * Moves a video that failed after the others, or drops it after its last attempt
 * @param {QueuedVideo[]} queue
 * @param {string} videoId
 */
export function recordExactDateFailure(queue, videoId) {
  const entry = queue.find(other => other.videoId === videoId)
  const rest = queue.filter(other => other.videoId !== videoId)
  if (entry === undefined) return queue
  const attempts = (entry.attempts ?? 0) + 1
  return attempts >= EXACT_DATE_MAX_ATTEMPTS ? rest : [...rest, { ...entry, attempts }]
}

/**
 * Moves a video one place up (-1) or down (1). The top one is fetched next.
 * @param {QueuedVideo[]} queue
 * @param {string} videoId
 * @param {-1 | 1} offset
 * @returns {QueuedVideo[]} the same queue when the video cannot move
 */
export function moveInExactDateQueue(queue, videoId, offset) {
  const from = queue.findIndex(entry => entry.videoId === videoId)
  const to = from + offset
  if (from === -1 || to < 0 || to >= queue.length) return queue
  const moved = [...queue]
  ;[moved[from], moved[to]] = [moved[to], moved[from]]
  return moved
}

/**
 * @param {unknown} stored
 * @returns {QueuedVideo[]}
 */
export function parseStoredExactDateQueue(stored) {
  try {
    const parsed = typeof stored === 'string' ? JSON.parse(stored) : []
    return Array.isArray(parsed) ? parsed.filter(entry => typeof entry?.videoId === 'string' && typeof entry.channelId === 'string') : []
  } catch {
    return []
  }
}

/**
 * Reads the exact publication date from a watch page
 * @param {string} html
 * @param {string} videoId
 * @returns {number | null}
 */
export function parseWatchPagePublicationDate(html, videoId) {
  let player
  try {
    player = JSON.parse(extractAssignedJsonObject(html, 'ytInitialPlayerResponse') ?? 'null')
  } catch {
    return null
  }
  if (player?.videoDetails?.videoId !== videoId) return null
  const microformat = player.microformat?.playerMicroformatRenderer
  const published = Date.parse(microformat?.publishDate ?? microformat?.uploadDate)
  return Number.isFinite(published) ? published : null
}

/**
 * @param {unknown} stored
 * @returns {Record<string, number>}
 */
export function parseStoredStandaloneExactDates(stored) {
  try {
    const parsed = typeof stored === 'string' ? JSON.parse(stored) : null
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter(([, published]) => Number.isFinite(published)))
  } catch {
    return {}
  }
}

/**
 * Adds a date
 * @param {Record<string, number>} dates
 * @param {string} videoId
 * @param {number} published
 * @returns {Record<string, number>}
 */
export function addStandaloneExactDate(dates, videoId, published) {
  return { ...dates, [videoId]: published }
}
