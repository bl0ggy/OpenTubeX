import { test, expect, goTo } from '../../helpers/app.mjs'

const now = Date.now()
const HOUR = 3_600_000
const DAY = 24 * HOUR
const ACTIVE = 'UCaaaaaaaaaaaaaaaaaaaaaa'
const QUIET = 'UCbbbbbbbbbbbbbbbbbbbbbb'
const SILENT = 'UCcccccccccccccccccccccc'

function feedVideo(channelId, author, videoId, title, published, extra = {}) {
  return {
    videoId,
    title,
    author,
    authorId: channelId,
    published,
    premiereTimestamp: 0,
    viewCount: 1000,
    lengthSeconds: 120,
    liveNow: false,
    type: 'video',
    isNewInSubscriptionFeed: false,
    ...extra
  }
}

const timestamp = new Date(now - HOUR).toISOString()

function cache(channelId, videos) {
  return {
    _id: channelId,
    videos,
    videosTimestamp: timestamp,
    shorts: [],
    shortsTimestamp: timestamp,
    liveStreams: [],
    liveStreamsTimestamp: timestamp,
    communityPosts: [],
    communityPostsTimestamp: timestamp,
  }
}

test.use({
  seed: {
    settings: {
      fetchSubscriptionsAutomatically: false,
    },
    profiles: [{
      _id: 'allChannels',
      name: 'All Channels',
      bgColor: '#000000',
      textColor: '#FFFFFF',
      subscriptions: [
        { id: ACTIVE, name: 'Active Channel', thumbnail: '' },
        { id: QUIET, name: 'Quiet Channel', thumbnail: '' },
        { id: SILENT, name: 'Silent Channel', thumbnail: '' },
      ],
    }],
    subscriptionCache: [
      cache(ACTIVE, [
        feedVideo(ACTIVE, 'Active Channel', 'aaaaaaaaaa1', 'Estimated video', now - 60 * DAY),
        feedVideo(ACTIVE, 'Active Channel', 'aaaaaaaaaa2', 'Exact video', Date.parse('2026-11-20T18:45:00Z'), { publishedIsExact: true }),
      ]),
      cache(QUIET, [feedVideo(QUIET, 'Quiet Channel', 'bbbbbbbbbb1', 'Quiet video', now - 220 * DAY)]),
      cache(SILENT, [feedVideo(SILENT, 'Silent Channel', 'cccccccccc1', 'Silent video', now - 800 * DAY)]),
    ],
  },
})

test('videos shown with an estimated date wait for their exact date on a page that can pause them', async ({ page }, testInfo) => {
  await goTo(page, 'subscriptions')
  await page.locator('[data-subscription-feed-tab="videos"]').click()
  const panel = page.locator('#subscriptionsPanel')

  // An exact date shows the date, an estimate stays relative
  const exact = panel.locator('.ft-list-video').filter({ hasText: 'Exact video' })
  await expect(exact.locator('.uploadedTime')).not.toContainText('ago')
  await expect(panel.locator('.ft-list-video').filter({ hasText: 'Estimated video' }).locator('.uploadedTime')).toContainText('ago')

  const link = panel.locator('.exactDatesLink')
  await expect(link).toBeVisible()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('exactPublicationDateQueue')).map(entry => entry.videoId)))
    .toEqual(expect.arrayContaining(['aaaaaaaaaa1', 'bbbbbbbbbb1', 'cccccccccc1']))
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('exactPublicationDateQueue')).map(entry => entry.videoId)))
    .not.toContain('aaaaaaaaaa2')
  await page.screenshot({ path: testInfo.outputPath('feed.png') })

  await link.click()
  const card = page.locator('.exactDateQueuePage')
  await expect(card.getByRole('heading', { name: 'Exact Dates' })).toBeVisible()
  await expect(card.locator('.queueEntry')).toHaveCount(3)
  await expect(card.locator('.queueEntry').first()).toContainText('Estimated:')
  await expect(card).toContainText('3 videos left')
  await page.screenshot({ path: testInfo.outputPath('queue.png') })

  // Each entry shows its thumbnail, and the top one, fetched next, can be reordered
  const entries = card.locator('.queueEntry')
  await expect(entries.first().locator('.entryThumbnail img')).toHaveAttribute('src', /aaaaaaaaaa1|bbbbbbbbbb1|cccccccccc1/)
  await expect(entries.first().locator('.nextBadge')).toHaveText('Next')
  await expect(entries.nth(1).locator('.nextBadge')).toHaveCount(0)
  await expect(entries.first().getByRole('button', { name: 'Move up' })).toHaveAttribute('aria-disabled', 'true')
  await expect(entries.last().getByRole('button', { name: 'Move down' })).toHaveAttribute('aria-disabled', 'true')
  const order = () => page.evaluate(() => JSON.parse(localStorage.getItem('exactPublicationDateQueue')).map(entry => entry.videoId))
  const [first, second, third] = await order()
  await entries.nth(1).getByRole('button', { name: 'Move up' }).click()
  await expect.poll(order).toEqual([second, first, third])
  await entries.first().getByRole('button', { name: 'Move down' }).click()
  await expect.poll(order).toEqual([first, second, third])

  await card.getByRole('button', { name: 'Pause' }).click()
  await expect(card).toContainText('Paused, 3 videos left')
  await card.getByRole('button', { name: 'Resume' }).click()
  await expect(card).toContainText('3 videos left')

  await card.locator('.queueEntry').filter({ hasText: 'Silent video' }).getByRole('button', { name: 'Remove from the list' }).click()
  await expect(card.locator('.queueEntry')).toHaveCount(2)

  await card.getByRole('button', { name: 'Clear the list' }).click()
  await expect(card).toContainText('No video is waiting for its exact date')
})

test('the channel list finds channels that stopped publishing, longest first, with how often they are checked', async ({ page }, testInfo) => {
  await goTo(page, 'subscribedchannels')
  const channel = name => page.locator('.channel', { hasText: name })
  await expect(channel('Active Channel')).toContainText('Last upload:')
  await expect(channel('Active Channel')).not.toContainText('Checked')
  await expect(channel('Quiet Channel')).toContainText('Checked once a day')
  await expect(channel('Silent Channel')).toContainText('Checked once a week')

  const activity = page.getByRole('combobox', { name: 'Activity' })
  const choose = async name => {
    await activity.click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  await choose('Inactive 6+ months')
  await expect(page.locator('.channel .channelName')).toHaveText(['Silent Channel', 'Quiet Channel'])
  await page.screenshot({ path: testInfo.outputPath('channels.png') })

  await choose('Inactive 1+ year')
  await expect(page.locator('.channel .channelName')).toHaveText(['Silent Channel'])

  await choose('All channels')
  await expect(page.locator('.channel')).toHaveCount(3)
})

test.describe('a collaboration stored under the subscribed channel', () => {
  const COLLABORATOR = 'UCdddddddddddddddddddddd'
  const manyVideos = Array.from({ length: 40 }, (_, index) =>
    feedVideo(ACTIVE, 'Active Channel', `filler${String(index).padStart(5, '0')}`, `Filler video ${index}`, now - (index + 1) * HOUR, { publishedIsExact: true }))

  test.use({
    seed: {
      settings: {
        fetchSubscriptionsAutomatically: false,
        // Its cards paint their background in a fixed layer, see FtFixedBackground
        baseTheme: 'openTubeXDark',
      },
      profiles: [{
        _id: 'allChannels',
        name: 'All Channels',
        bgColor: '#000000',
        textColor: '#FFFFFF',
        subscriptions: [{ id: ACTIVE, name: 'Active Channel', thumbnail: '' }],
      }],
      subscriptionCache: [
        cache(ACTIVE, [
          ...manyVideos,
          feedVideo(COLLABORATOR, 'Collaborator', 'dddddddddd1', 'Collaboration video', now - HOUR / 2),
        ]),
      ],
    },
  })

  test('waits for its exact date and links to its author', async ({ page }) => {
    await goTo(page, 'subscriptions')
    await page.locator('[data-subscription-feed-tab="videos"]').click()
    const panel = page.locator('#subscriptionsPanel')
    await panel.locator('.ft-list-video').filter({ hasText: 'Collaboration video' }).scrollIntoViewIfNeeded()

    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('exactPublicationDateQueue') ?? '[]')))
      .toEqual([expect.objectContaining({ videoId: 'dddddddddd1', channelId: ACTIVE, authorId: COLLABORATOR })])

    await panel.locator('.exactDatesLink').click()
    const entry = page.locator('.exactDateQueuePage .queueEntry')
    await expect(entry).toHaveCount(1)
    await expect(entry.getByRole('link', { name: 'Collaborator' })).toHaveAttribute('href', new RegExp(`/channel/${COLLABORATOR}$`))
  })

  test('the Left to watch bar stays at the top, below the header, while the feed scrolls', async ({ page }) => {
    await goTo(page, 'subscriptions')
    await page.locator('[data-subscription-feed-tab="videos"]').click()
    const bar = page.locator('#subscriptionsPanel .watchQueueControls')
    await expect(bar).toBeVisible()
    await expect(bar.locator('.hiddenVideosLink')).toBeVisible()

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300)
    await expect.poll(() => page.evaluate(() => {
      const header = document.querySelector('.subscriptionsHeader').getBoundingClientRect()
      const bar = document.querySelector('#subscriptionsPanel .watchQueueControls').getBoundingClientRect()
      return Math.abs(bar.top - header.bottom)
    })).toBeLessThan(2)
    await expect(bar.locator('.hiddenVideosLink')).toBeInViewport()

    // The theme paints cards in a fixed layer, which the bar needs too to be opaque
    const layerDisplay = selector => page.evaluate(selector => {
      const layer = document.querySelector(`${selector} > .fixedBackgroundLayer`)
      return layer ? getComputedStyle(layer).display : 'missing'
    }, selector)
    await expect.poll(() => layerDisplay('.subscriptionsHeader')).toBe('block')
    await expect.poll(() => layerDisplay('#subscriptionsPanel .watchQueueControls')).toBe('block')
  })
})
