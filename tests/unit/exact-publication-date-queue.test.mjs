import assert from 'node:assert/strict'
import test from 'node:test'

import {
  addStandaloneExactDate,
  addToExactDateQueue,
  EXACT_DATE_MAX_ATTEMPTS,
  hasEstimatedPublicationDate,
  moveInExactDateQueue,
  needsExactPublicationDate,
  parseStoredExactDateQueue,
  parseStoredStandaloneExactDates,
  parseWatchPagePublicationDate,
  recordExactDateFailure
} from '../../src/renderer/helpers/exactPublicationDateQueue.js'

const video = { type: 'video', videoId: 'aaaaaaaaaaa', authorId: 'UC1', author: 'Channel', title: 'Title', published: 1000 }
const cached = [{ videoId: 'aaaaaaaaaaa' }]

test('queues only estimated dates of videos stored in the subscription feeds', () => {
  assert.equal(needsExactPublicationDate(video, cached), true)
  assert.equal(needsExactPublicationDate(video, undefined), false)
  assert.equal(needsExactPublicationDate(video, [{ videoId: 'other' }]), false)
})

test('skips videos whose date is exact or not an upload date', () => {
  for (const change of [
    { publishedIsExact: true },
    { isRSS: true },
    { isUpcoming: true },
    { premiere: true },
    { liveNow: true },
    { isShort: true },
    { published: undefined },
    { type: 'playlist' }
  ]) {
    assert.equal(needsExactPublicationDate({ ...video, ...change }, cached), false, JSON.stringify(change))
  }
})

test('adds a video once, at the end', () => {
  const first = addToExactDateQueue([], video, 5)
  assert.deepEqual(first, [{
    videoId: 'aaaaaaaaaaa', channelId: 'UC1', title: 'Title', author: 'Channel', lengthSeconds: undefined, published: 1000, queuedAt: 5
  }])
  assert.equal(addToExactDateQueue(first, video, 6), first)

  const second = addToExactDateQueue(first, { ...video, videoId: 'bbbbbbbbbbb' }, 7)
  assert.deepEqual(second.map(entry => entry.videoId), ['aaaaaaaaaaa', 'bbbbbbbbbbb'])
})

test('a failed video moves after the others until its last attempt', () => {
  let queue = [{ videoId: 'a', channelId: 'c' }, { videoId: 'b', channelId: 'c' }]
  queue = recordExactDateFailure(queue, 'a')
  assert.deepEqual(queue, [{ videoId: 'b', channelId: 'c' }, { videoId: 'a', channelId: 'c', attempts: 1 }])

  for (let attempt = 2; attempt < EXACT_DATE_MAX_ATTEMPTS; attempt++) queue = recordExactDateFailure(queue, 'a')
  assert.equal(queue.find(entry => entry.videoId === 'a').attempts, EXACT_DATE_MAX_ATTEMPTS - 1)
  assert.deepEqual(recordExactDateFailure(queue, 'a'), [{ videoId: 'b', channelId: 'c' }])
  assert.equal(recordExactDateFailure(queue, 'missing'), queue)
})

test('reads the stored queue, ignoring broken values', () => {
  assert.deepEqual(parseStoredExactDateQueue(null), [])
  assert.deepEqual(parseStoredExactDateQueue('not json'), [])
  assert.deepEqual(parseStoredExactDateQueue('{}'), [])
  assert.deepEqual(
    parseStoredExactDateQueue(JSON.stringify([{ videoId: 'a', channelId: 'c' }, { videoId: 'b' }, null, 3])),
    [{ videoId: 'a', channelId: 'c' }]
  )
})

function watchPage(player) {
  return `<html><script>var ytInitialPlayerResponse = ${JSON.stringify(player)};var other = 1;</script></html>`
}

test('reads the exact date and time from the watch page', () => {
  const html = watchPage({
    videoDetails: { videoId: 'aaaaaaaaaaa' },
    microformat: { playerMicroformatRenderer: { publishDate: '2026-10-03T06:00:12-07:00', uploadDate: '2026-10-02T00:00:00-07:00' } }
  })
  assert.equal(parseWatchPagePublicationDate(html, 'aaaaaaaaaaa'), Date.parse('2026-10-03T13:00:12Z'))
})

test('falls back to the upload date, and rejects other or broken pages', () => {
  const uploadOnly = watchPage({
    videoDetails: { videoId: 'aaaaaaaaaaa' },
    microformat: { playerMicroformatRenderer: { uploadDate: '2026-10-02T00:00:00Z' } }
  })
  assert.equal(parseWatchPagePublicationDate(uploadOnly, 'aaaaaaaaaaa'), Date.parse('2026-10-02T00:00:00Z'))
  assert.equal(parseWatchPagePublicationDate(uploadOnly, 'bbbbbbbbbbb'), null)
  assert.equal(parseWatchPagePublicationDate(watchPage({ videoDetails: { videoId: 'aaaaaaaaaaa' } }), 'aaaaaaaaaaa'), null)
  assert.equal(parseWatchPagePublicationDate('<html>consent page</html>', 'aaaaaaaaaaa'), null)
})

test('a collaboration is queued under the subscribed channel that stores it, keeping its author', () => {
  const video = { videoId: 'v1', authorId: 'author', title: 'T', published: 1 }
  const queue = addToExactDateQueue([], video, 5, 'subscribed')
  assert.equal(queue[0].channelId, 'subscribed')
  assert.equal(queue[0].authorId, 'author')
  assert.equal(addToExactDateQueue([], video, 5)[0].authorId, undefined)
})

test('a queued video moves one place up or down, and stays put at either end', () => {
  const queue = [{ videoId: 'a' }, { videoId: 'b' }, { videoId: 'c' }]
  const ids = q => q.map(entry => entry.videoId)
  assert.deepEqual(ids(moveInExactDateQueue(queue, 'b', -1)), ['b', 'a', 'c'])
  assert.deepEqual(ids(moveInExactDateQueue(queue, 'b', 1)), ['a', 'c', 'b'])
  assert.equal(moveInExactDateQueue(queue, 'a', -1), queue)
  assert.equal(moveInExactDateQueue(queue, 'c', 1), queue)
  assert.equal(moveInExactDateQueue(queue, 'missing', 1), queue)
})

test('a channel page video with an estimated date can be queued without a subscription feed', () => {
  const channelVideo = { type: 'video', videoId: 'abc', authorId: 'UC1', published: 1000 }
  assert.equal(hasEstimatedPublicationDate(channelVideo), true)
  assert.equal(needsExactPublicationDate(channelVideo, undefined), false)
  assert.equal(hasEstimatedPublicationDate({ ...channelVideo, publishedIsExact: true }), false)
  assert.equal(hasEstimatedPublicationDate({ ...channelVideo, isShort: true }), false)
})

test('standalone exact dates are added and updated', () => {
  let dates = addStandaloneExactDate({}, 'a', 1)
  dates = addStandaloneExactDate(dates, 'b', 2)
  dates = addStandaloneExactDate(dates, 'a', 3)
  assert.deepEqual(dates, { a: 3, b: 2 })
})

test('stored standalone exact dates ignore invalid values', () => {
  assert.deepEqual(parseStoredStandaloneExactDates('{"a":1,"b":"x"}'), { a: 1 })
  assert.deepEqual(parseStoredStandaloneExactDates('[1]'), {})
  assert.deepEqual(parseStoredStandaloneExactDates('{'), {})
  assert.deepEqual(parseStoredStandaloneExactDates(null), {})
})
