// @ts-check
import { isHistoryEntryWatched } from './history.js'
import { isHiddenVideoMark } from './subscriptionHiddenVideos.js'

/**
 * The subscription videos left to watch, oldest first: published since
 * `since`, not watched, not hidden with "Don't want to watch", and already
 * out, so not upcoming. When the list is empty, no video was missed.
 * @template {Record<string, any>} T
 * @param {T[]} videos
 * @param {{
 *   historyById: Record<string, any>,
 *   hiddenMarks: Map<string, import('./subscriptionHiddenVideos.js').HiddenVideoMark>,
 *   since: number,
 * }} options
 * @returns {T[]}
 */
export function selectVideosLeftToWatch(videos, { historyById, hiddenMarks, since }) {
  const published = (/** @type {T} */ video) => {
    const value = video.published instanceof Date ? video.published.getTime() : Number(video.published)
    return Number.isFinite(value) ? value : NaN
  }
  return videos
    .filter(video => {
      if (typeof video?.videoId !== 'string' || video.isUpcoming === true) return false
      const time = published(video)
      // An upload without a publish time cannot be placed against the start date
      if (!(time >= since)) return false
      return !isHistoryEntryWatched(historyById[video.videoId]) && !isHiddenVideoMark(hiddenMarks.get(video.videoId))
    })
    .map((video, index) => ({ video, index, time: published(video) }))
    .sort((a, b) => (a.time - b.time) || (a.index - b.index))
    .map(({ video }) => video)
}

/**
 * The start of the local day of a time, which the start date of the Left to
 * watch view is saved as.
 * @param {number} time
 */
export function startOfLocalDay(time) {
  const date = new Date(time)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}
