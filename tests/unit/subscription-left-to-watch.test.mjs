import assert from 'node:assert/strict'
import test from 'node:test'
import { selectVideosLeftToWatch } from '../../src/subscriptionLeftToWatch.js'

test('the videos left to watch are the unwatched, unhidden uploads since the start date, oldest first', () => {
  const videos = [
    { videoId: 'newest', published: 4000 },
    { videoId: 'watched', published: 3500 },
    { videoId: 'hidden', published: 3200 },
    { videoId: 'unhidden', published: 3100 },
    { videoId: 'oldest', published: new Date(3000) },
    { videoId: 'upcoming', isUpcoming: true, published: 5000 },
    { videoId: 'undated' },
    { videoId: 'back-catalog', published: 1000 },
  ]
  const left = selectVideosLeftToWatch(videos, {
    historyById: { watched: { videoId: 'watched', isWatched: true, lengthSeconds: 60, watchProgress: 60 } },
    hiddenMarks: new Map([
      ['hidden', { videoId: 'hidden', hiddenAt: 10 }],
      ['unhidden', { videoId: 'unhidden', hiddenAt: 10, unhiddenAt: 20 }],
    ]),
    since: 2000,
  })
  assert.deepEqual(left.map(video => video.videoId), ['oldest', 'unhidden', 'newest'])
})
