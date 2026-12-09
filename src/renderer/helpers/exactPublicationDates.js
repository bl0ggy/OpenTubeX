import { ref } from 'vue'

import store from '../store/index'
import { localApiFetch } from './api/local'
import {
  addToExactDateQueue,
  moveInExactDateQueue,
  needsExactPublicationDate,
  parseStoredExactDateQueue,
  parseWatchPagePublicationDate,
  recordExactDateFailure
} from './exactPublicationDateQueue.js'

/**
 * Subscription videos scraped from channel pages only have dates estimated
 * from text such as "2 months ago". Once one of them is shown, its watch page
 * is fetched for the exact date, slowly, so that YouTube sees few requests.
 * Only videos that were on screen are queued. The fetches go on until the app
 * closes or the user pauses them.
 */

const STORAGE_KEY = 'exactPublicationDateQueue'
export const EXACT_DATE_REQUEST_INTERVAL_MS = 20_000
const REQUEST_TIMEOUT_MS = 15_000

/** @type {import('vue').Ref<import('./exactPublicationDateQueue.js').QueuedVideo[]>} in the order they are fetched */
export const exactDateQueue = ref(parseStoredExactDateQueue(localStorage.getItem(STORAGE_KEY)))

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

/**
 * Queues a video shown on screen, when its date is estimated
 * @param {object} video
 */
export function queueExactPublicationDate(video) {
  if (typeof video?.videoId !== 'string') return
  const channelId = channelsHoldingVideo(video.videoId, video.authorId)[0]
  if (channelId === undefined) return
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
  if (cached.length === 0) {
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
