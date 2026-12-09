import assert from 'node:assert/strict'
import test from 'node:test'

import {
  getChannelRefreshInterval,
  getLastUploadByChannel,
  INACTIVE_1_YEAR_MS,
  INACTIVE_6_MONTHS_MS,
  isInactiveChannelRefreshDue,
  selectInactiveChannels
} from '../../src/renderer/helpers/channelActivity.js'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-09T12:00:00Z')

test('the last upload is the newest video, short or finished stream', () => {
  const lastUploads = getLastUploadByChannel([
    { a: { videos: [{ published: 10 }, { published: 30 }] }, b: { videos: null } },
    { a: { videos: [{ published: 20 }] }, b: { videos: [{ published: 5 }] } },
    {
      a: { videos: [{ published: 99, isUpcoming: true }, { published: 98, isCollaboration: true }, { published: 'x' }] },
      c: { videos: [] }
    },
    undefined
  ])
  assert.deepEqual([...lastUploads], [['a', 30], ['b', 5]])
})

test('channels are checked less often the longer they publish nothing', () => {
  assert.equal(getChannelRefreshInterval(undefined, NOW), null)
  assert.equal(getChannelRefreshInterval(NOW - 30 * DAY, NOW), null)
  assert.equal(getChannelRefreshInterval(NOW - INACTIVE_6_MONTHS_MS, NOW), DAY)
  assert.equal(getChannelRefreshInterval(NOW - INACTIVE_1_YEAR_MS + 1, NOW), DAY)
  assert.equal(getChannelRefreshInterval(NOW - INACTIVE_1_YEAR_MS, NOW), 7 * DAY)
})

test('an inactive channel is due once its interval has passed', () => {
  const sevenMonthsAgo = NOW - 210 * DAY
  const twoYearsAgo = NOW - 730 * DAY

  assert.equal(isInactiveChannelRefreshDue(NOW - DAY, NOW - 60_000, NOW), true)
  assert.equal(isInactiveChannelRefreshDue(undefined, NOW - 60_000, NOW), true)
  assert.equal(isInactiveChannelRefreshDue(sevenMonthsAgo, undefined, NOW), true)

  assert.equal(isInactiveChannelRefreshDue(sevenMonthsAgo, NOW - 23 * 3_600_000, NOW), false)
  assert.equal(isInactiveChannelRefreshDue(sevenMonthsAgo, new Date(NOW - DAY), NOW), true)

  assert.equal(isInactiveChannelRefreshDue(twoYearsAgo, new Date(NOW - 6 * DAY).toISOString(), NOW), false)
  assert.equal(isInactiveChannelRefreshDue(twoYearsAgo, NOW - 7 * DAY, NOW), true)

  // A clock set back, or an unreadable fetch time, doesn't stop the checks
  assert.equal(isInactiveChannelRefreshDue(twoYearsAgo, NOW + DAY, NOW), true)
  assert.equal(isInactiveChannelRefreshDue(twoYearsAgo, 'not a date', NOW), true)
})

test('lists inactive channels, longest without upload first', () => {
  const lastUploads = new Map([
    ['recent', NOW - 10 * DAY],
    ['sevenMonths', NOW - 210 * DAY],
    ['twoYears', NOW - 730 * DAY],
    ['oneYear', NOW - 400 * DAY]
  ])
  const entries = ['recent', 'sevenMonths', 'neverFetched', 'twoYears', 'oneYear'].map(key => ({ key }))

  assert.deepEqual(
    selectInactiveChannels(entries, lastUploads, INACTIVE_6_MONTHS_MS, NOW).map(entry => entry.key),
    ['twoYears', 'oneYear', 'sevenMonths']
  )
  assert.deepEqual(
    selectInactiveChannels(entries, lastUploads, INACTIVE_1_YEAR_MS, NOW).map(entry => entry.key),
    ['twoYears', 'oneYear']
  )
})
