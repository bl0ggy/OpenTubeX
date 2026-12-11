import { ref } from 'vue'

import store from '../store/index'
import { localApiFetch } from './api/local'
import {
  addStandaloneExactDate,
  addToExactDateQueue,
  hasEstimatedPublicationDate,
  moveInExactDateQueue,
  needsExactPublicationDate,
  parseStoredExactDateQueue,
  parseStoredStandaloneExactDates,
  parseWatchPagePublicationDate,
  recordExactDateFailure
} from './exactPublicationDateQueue.js'

/**
 * Subscription videos scraped from channel pages only have dates estimated
 * from text such as "2 months ago". Once one of them is shown, its watch page
 * is fetched for the exact date, slowly, so that YouTube sees few requests.
 * Only videos that were on screen are queued. Videos of channel pages that
 * aren't in the subscription feeds are queued too, and their dates kept apart. The fetches go on until the app
 * closes or the user pauses them.
 */

const STORAGE_KEY = 'exactPublicationDateQueue'
export const EXACT_DATE_REQUEST_INTERVAL_MS = 20_000
const REQUEST_TIMEOUT_MS = 15_000

/** @type {import('vue').Ref<import('./exactPublicationDateQueue.js').QueuedVideo[]>} in the order they are fetched */
export const exactDateQueue = ref(parseStoredExactDateQueue(localStorage.getItem(STORAGE_KEY)))

const STANDALONE_STORAGE_KEY = 'standaloneExactPublicationDates'

/** @type {import('vue').Ref<Record<string, number>>} videoId to date, for videos outside the subscription feeds */
const standaloneExactDates = ref(parseStoredStandaloneExactDates(localStorage.getItem(STANDALONE_STORAGE_KEY)))

/**
 * @param {string} videoId
 * @param {number} published
 */
function setStandaloneExactDate(videoId, published) {
  standaloneExactDates.value = addStandaloneExactDate(standaloneExactDates.value, videoId, published)
  try {
    localStorage.setItem(STANDALONE_STORAGE_KEY, JSON.stringify(standaloneExactDates.value))
  } catch (error) {
    console.error(error)
  }
}

/** Paused by the user, until they resume or the app restarts */
export const exactDatesPaused = ref(false)

let timer = null
let processing = false

/** @param {import('./exactPublicationDateQueue.js').QueuedVideo[]} queue */
function setQueue(queue) {
  if (queue === exactDateQueue.value) return
  exactDateQueue.value = queue
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue))
  } catch (error) {
    console.error(error)
  }
  if (queue.length === 0) stopTimer()
}

/**
 * The subscribed channels whose stored videos include a video. A collaboration
 * is stored under the subscribed channel, not under its author, and may be in
 * several channels' feeds.
 * @param {string} videoId
 * @param {string} [preferredChannelId] listed first when it holds the video
 * @returns {string[]}
 */
function channelsHoldingVideo(videoId, preferredChannelId) {
  const cache = store.getters.getVideoCache
  const holds = channelId => cache[channelId]?.videos?.some(video => video.videoId === videoId) === true
  const others = Object.keys(cache).filter(channelId => channelId !== preferredChannelId && holds(channelId))
  return preferredChannelId !== undefined && holds(preferredChannelId) ? [preferredChannelId, ...others] : others
}

/** @type {WeakMap<object, Map<string, number>>} each channel's cache entry is replaced when it changes */
const exactDatesByCacheEntry = new WeakMap()

/**
 * @param {object | undefined} cacheEntry
 * @returns {Map<string, number> | undefined}
 */
function exactDatesOf(cacheEntry) {
  if (!Array.isArray(cacheEntry?.videos)) return undefined
  let dates = exactDatesByCacheEntry.get(cacheEntry)
  if (dates === undefined) {
    dates = new Map()
    for (const video of cacheEntry.videos) {
      if ((video.publishedIsExact === true || video.isRSS === true) && typeof video.published === 'number' && video.published > 0) {
        dates.set(video.videoId, video.published)
      }
    }
    exactDatesByCacheEntry.set(cacheEntry, dates)
  }
  return dates
}

/**
 * The exact publication date the subscription feed already knows for a video,
 * so pages that only get relative dates, such as channel pages, can show it.
 * Reactive: read inside a computed, it updates when a date arrives.
 * @param {string} videoId
 * @param {string} [preferredChannelId] checked first
 * @returns {number | null} milliseconds since the epoch
 */
export function getKnownExactPublicationDate(videoId, preferredChannelId) {
  if (typeof videoId !== 'string' || videoId === '') return null
  const standalone = standaloneExactDates.value[videoId]
  if (standalone !== undefined) return standalone
  const cache = store.getters.getVideoCache
  const preferred = preferredChannelId === undefined ? undefined : exactDatesOf(cache[preferredChannelId])?.get(videoId)
  if (preferred !== undefined) return preferred
  // A collaboration is stored under the subscribed channel, not its author
  for (const channelId of Object.keys(cache)) {
    const published = exactDatesOf(cache[channelId])?.get(videoId)
    if (published !== undefined) return published
  }
  return null
}

/**
 * Queues a video shown on screen, when its date is estimated
 * @param {object} video
 * @param {{ outsideSubscriptions?: boolean }} [options] also queue it when no
 * subscription feed holds it, as on channel pages
 */
export function queueExactPublicationDate(video, { outsideSubscriptions = false } = {}) {
  if (typeof video?.videoId !== 'string') return
  const channelId = channelsHoldingVideo(video.videoId, video.authorId)[0]
  if (channelId === undefined) {
    if (!outsideSubscriptions || !hasEstimatedPublicationDate(video) || getKnownExactPublicationDate(video.videoId) !== null) return
    setQueue(addToExactDateQueue(exactDateQueue.value, video, Date.now()))
    startTimer()
    return
  }
  if (!needsExactPublicationDate(video, store.getters.getVideoCache[channelId].videos)) return
  setQueue(addToExactDateQueue(exactDateQueue.value, video, Date.now(), channelId))
  startTimer()
}

async function processNext() {
  if (processing || exactDatesPaused.value) return
  const entry = exactDateQueue.value[0]
  if (entry === undefined) return

  // A refresh may have brought the exact date meanwhile
  const channelIds = channelsHoldingVideo(entry.videoId, entry.channelId)
  const cached = channelIds
    .map(channelId => store.getters.getVideoCache[channelId].videos.find(video => video.videoId === entry.videoId))
    .filter(video => video.publishedIsExact !== true && video.isRSS !== true)
  const standalone = channelIds.length === 0
  if (standalone ? standaloneExactDates.value[entry.videoId] !== undefined : cached.length === 0) {
    setQueue(exactDateQueue.value.filter(other => other.videoId !== entry.videoId))
    return processNext()
  }

  processing = true
  try {
    const response = await localApiFetch(`https://www.youtube.com/watch?v=${encodeURIComponent(entry.videoId)}`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      nativeTimeoutMs: REQUEST_TIMEOUT_MS
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const published = parseWatchPagePublicationDate(await response.text(), entry.videoId)
    if (published === null) throw new Error('No publication date on the watch page')

    if (standalone) setStandaloneExactDate(entry.videoId, published)
    await Promise.all(channelIds.map(channelId => store.dispatch('setExactSubscriptionVideoPublicationDate', {
      channelId,
      videoId: entry.videoId,
      published
    })))
    setQueue(exactDateQueue.value.filter(other => other.videoId !== entry.videoId))
  } catch (error) {
    console.warn(`Could not get the exact date of ${entry.videoId}`, error)
    // Without a connection the video isn't at fault, so it keeps its attempts
    if (navigator.onLine) setQueue(recordExactDateFailure(exactDateQueue.value, entry.videoId))
  } finally {
    processing = false
  }
}

function startTimer() {
  if (timer !== null || exactDateQueue.value.length === 0) return
  timer = setInterval(processNext, EXACT_DATE_REQUEST_INTERVAL_MS)
}

function stopTimer() {
  if (timer === null) return
  clearInterval(timer)
  timer = null
}

export function pauseExactDates() {
  exactDatesPaused.value = true
}

export function resumeExactDates() {
  exactDatesPaused.value = false
  startTimer()
}

/** @param {string} videoId */
export function removeFromExactDateQueue(videoId) {
  setQueue(exactDateQueue.value.filter(entry => entry.videoId !== videoId))
}

/**
 * @param {string} videoId
 * @param {-1 | 1} offset up (-1) or down (1); the top video is fetched next
 */
export function moveExactDateQueueEntry(videoId, offset) {
  setQueue(moveInExactDateQueue(exactDateQueue.value, videoId, offset))
}

export function clearExactDateQueue() {
  setQueue([])
}

// Resumes the queue saved by an earlier session
startTimer()
