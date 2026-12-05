// @ts-check

/** How often playback reports its position, like YouTube's apps, which use 10 to 40 seconds */
export const WATCH_TIME_REPORT_INTERVAL_MS = 20_000

/**
 * Sends the watch position of one playback, see `addToYouTubeWatchHistory`.
 * @typedef {(report: { start: number, position: number, state: 'playing' | 'paused', final: boolean }) => Promise<void>} WatchTimeReporter
 * `start` to `position` is the stretch watched since the previous report.
 */

/**
 * When the watch page reports where the video is to the signed-in YouTube
 * account: every {@link WATCH_TIME_REPORT_INTERVAL_MS} of playback, and on
 * pause, seek and leaving the video. YouTube keeps the last position as the
 * video's progress bar and resume point.
 */
export class YouTubeWatchTimeTracker {
  /**
   * @param {{ now?: () => number, interval?: number }} [options]
   */
  constructor({ now = () => Date.now(), interval = WATCH_TIME_REPORT_INTERVAL_MS } = {}) {
    this.now = now
    this.interval = interval
    /** @type {string | null} */
    this.videoId = null
    /** @type {WatchTimeReporter | null} */
    this.reporter = null
    this.position = 0
    this.segmentStart = 0
    this.playing = false
    this.lastReport = 0
  }

  /**
   * Starts reporting a playback, ending the previous one.
   * @param {string} videoId
   * @param {WatchTimeReporter} reporter
   * @param {{ playing: boolean, position: number }} state
   */
  start(videoId, reporter, { playing, position }) {
    this.finish()
    this.videoId = videoId
    this.reporter = reporter
    this.position = position
    this.segmentStart = position
    this.playing = playing
    this.lastReport = this.now()
  }

  /** @param {number} position */
  tick(position) {
    if (!this.reporter || !Number.isFinite(position)) return
    this.position = position
    if (this.playing && this.now() - this.lastReport >= this.interval) this.send('playing')
  }

  play() {
    if (this.playing) return
    this.playing = true
    this.lastReport = this.now()
  }

  /** @param {number} position */
  pause(position) {
    if (!this.reporter) return
    if (Number.isFinite(position)) this.position = position
    this.playing = false
    this.send('paused')
  }

  /**
   * A seek is a jump: the stretch it skips was not watched.
   * @param {number} position
   */
  seek(position) {
    if (!this.reporter || !Number.isFinite(position)) return
    this.position = position
    this.segmentStart = position
    this.send(this.playing ? 'playing' : 'paused')
  }

  /** Reports the last position as where the viewer left the video, and stops reporting. */
  finish() {
    if (!this.reporter) return
    this.send('paused', { final: true })
    this.reporter = null
    this.videoId = null
    this.playing = false
  }

  /**
   * @param {'playing' | 'paused'} state
   * @param {{ final?: boolean }} [options]
   */
  send(state, { final = false } = {}) {
    const reporter = this.reporter
    if (!reporter) return
    this.lastReport = this.now()
    const start = Math.min(this.segmentStart, this.position)
    this.segmentStart = this.position
    reporter({ start, position: this.position, state, final }).catch(error => {
      console.error('Could not send the watch position to YouTube', error)
    })
  }
}
