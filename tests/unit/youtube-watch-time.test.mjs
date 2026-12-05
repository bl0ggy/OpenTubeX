import { test } from 'node:test'
import assert from 'node:assert/strict'
import { YouTubeWatchTimeTracker } from '../../src/renderer/helpers/youTubeWatchTime.js'

function setup() {
  let time = 0
  const reports = []
  const tracker = new YouTubeWatchTimeTracker({ now: () => time, interval: 20_000 })
  const reporter = async report => { reports.push(report) }
  return { tracker, reporter, reports, advance: ms => { time += ms } }
}

test('reports the position during playback, on pause and seek, and once when leaving the video', () => {
  const { tracker, reporter, reports, advance } = setup()
  tracker.start('video000001', reporter, { playing: true, position: 0 })
  advance(10_000); tracker.tick(10)
  assert.equal(reports.length, 0)
  advance(10_000); tracker.tick(20)
  assert.deepEqual(reports.at(-1), { start: 0, position: 20, state: 'playing', final: false })

  tracker.pause(25)
  assert.deepEqual(reports.at(-1), { start: 20, position: 25, state: 'paused', final: false })
  // A paused video sends nothing more
  advance(60_000); tracker.tick(25)
  assert.equal(reports.length, 2)

  tracker.seek(5)
  assert.deepEqual(reports.at(-1), { start: 5, position: 5, state: 'paused', final: false })
  tracker.finish()
  tracker.finish()
  assert.deepEqual(reports.at(-1), { start: 5, position: 5, state: 'paused', final: true })
  assert.equal(reports.length, 4)
  tracker.tick(30)
  assert.equal(reports.length, 4)
})

test('a new playback ends the previous one first', () => {
  const { tracker, reporter, reports } = setup()
  const second = []
  // A playback that starts mid-video reports the stretch from there
  tracker.start('video000001', reporter, { playing: true, position: 30 })
  tracker.tick(40)
  tracker.start('video000002', async report => { second.push(report) }, { playing: true, position: 0 })
  assert.deepEqual(reports, [{ start: 30, position: 40, state: 'paused', final: true }])
  tracker.pause(3)
  assert.equal(second.length, 1)
})
