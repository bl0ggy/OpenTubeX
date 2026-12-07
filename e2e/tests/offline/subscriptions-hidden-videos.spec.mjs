import { test, expect, goTo } from '../../helpers/app.mjs'

const now = Date.now()
const HOUR = 3_600_000
const CHANNEL = 'UCaaaaaaaaaaaaaaaaaaaaaa'

function feedVideo(videoId, title, published) {
  return {
    videoId,
    title,
    author: 'Channel A',
    authorId: CHANNEL,
    published,
    premiereTimestamp: 0,
    viewCount: 1000,
    lengthSeconds: 120,
    liveNow: false,
    type: 'video',
    isNewInSubscriptionFeed: true,
  }
}

const timestamp = new Date(now - HOUR).toISOString()

test.use({
  seed: {
    settings: {
      fetchSubscriptionsAutomatically: false,
      showNewSubscriptionFeed: true,
      newSubscriptionFeedView: 'tabbed',
      // The Left to watch view counts from the start of the seeded uploads
      subscriptionLeftToWatchSince: now - 48 * HOUR,
    },
    profiles: [{
      _id: 'allChannels',
      name: 'All Channels',
      bgColor: '#000000',
      textColor: '#FFFFFF',
      subscriptions: [{ id: CHANNEL, name: 'Channel A', thumbnail: '' }],
    }],
    subscriptionCache: [{
      _id: CHANNEL,
      videos: [
        feedVideo('aaaaaaaaaa1', 'Video to keep', now - 2 * HOUR),
        feedVideo('aaaaaaaaaa2', 'Video to hide', now - 3 * HOUR),
      ],
      videosTimestamp: timestamp,
      shorts: [],
      shortsTimestamp: timestamp,
      liveStreams: [],
      liveStreamsTimestamp: timestamp,
      communityPosts: [],
      communityPostsTimestamp: timestamp,
    }],
  },
})

test('a hidden subscription video leaves the feeds, is listed on the Hidden videos page, and comes back when unhidden', async ({ app, page }) => {
  // Launches the app twice, which takes longer than the default under load.
  test.setTimeout(120_000)
  await goTo(page, 'subscriptions')
  await page.locator('[data-subscription-feed-tab="videos"]').click()
  const panel = page.locator('#subscriptionsPanel')
  const toHide = panel.locator('.ft-list-video').filter({ hasText: 'Video to hide' })
  await expect(toHide).toBeVisible()

  // Left to watch lists both, oldest first
  await panel.locator('.leftToWatchToggle .switch-label').click()
  await expect(panel.locator('.leftToWatchToggle')).toContainText('Left to watch: 2')
  await expect(panel.locator('.ft-list-video .title')).toHaveText(['Video to hide', 'Video to keep'])

  // The shortcut hides the video under the mouse, even with another one focused
  await panel.locator('.ft-list-video').filter({ hasText: 'Video to keep' }).locator('a.title').focus()
  await toHide.hover()
  await page.keyboard.press('x')
  await expect(toHide).toHaveCount(0)
  await expect(page.getByText('Video hidden: Video to hide')).toBeVisible()
  await expect(panel.getByText('Video to keep')).toBeVisible()
  await expect(panel.locator('.leftToWatchToggle')).toContainText('Left to watch: 1')
  // Nor does the New feed list it
  await page.getByRole('tab', { name: 'New', exact: true }).click()
  await expect(page.locator('#subscriptionsPanel').getByText('Video to keep')).toBeVisible()
  await expect(page.locator('#subscriptionsPanel').getByText('Video to hide')).toHaveCount(0)

  // It stays hidden after a restart
  ;({ page } = await app.relaunch())
  await goTo(page, 'subscriptions')
  await page.locator('[data-subscription-feed-tab="videos"]').click()
  await expect(page.locator('#subscriptionsPanel').getByText('Video to keep')).toBeVisible()
  await expect(page.locator('#subscriptionsPanel').getByText('Video to hide')).toHaveCount(0)

  await page.locator('.hiddenVideosLink').click()
  const hiddenPage = page.locator('.hiddenVideosPage')
  const hidden = hiddenPage.locator('.ft-list-video')
  await expect(hidden.locator('.title')).toHaveText(['Video to hide'])

  // The keyboard shortcut unhides the focused video
  await hidden.first().locator('a.title').focus()
  await page.keyboard.press('x')
  await expect(hidden).toHaveCount(0)
  await expect(hiddenPage.locator('.emptyMessage')).toBeVisible()

  await goTo(page, 'subscriptions')
  await page.locator('[data-subscription-feed-tab="videos"]').click()
  await expect(page.locator('#subscriptionsPanel').getByText('Video to hide')).toBeVisible()
})
