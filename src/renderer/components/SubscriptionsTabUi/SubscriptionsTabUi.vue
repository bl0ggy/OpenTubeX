<template>
  <div>
    <SubscriptionChannelErrors
      v-if="channelErrorFeeds.length > 0"
      :feeds="channelErrorFeeds"
    />
    <FtStatusMessage
      v-if="subscriptionCacheLoadFailed"
      :icon="['fas', 'database']"
      :message="$t('Subscriptions.Cache Load Error')"
    >
      <FtButton
        :label="$t('User Playlists.SinglePlaylistView.Retry')"
        :icon="['fas', 'arrows-rotate']"
        variant="filled"
        theme="primary"
        @click="retrySubscriptionCacheLoad"
      />
    </FtStatusMessage>
    <FtLoader
      v-else-if="showsLoadingPlaceholder && isCommunity"
    />
    <FtSkeletonGrid
      v-else-if="showsLoadingPlaceholder && !isCommunity"
      :youtube-style-shorts="youtubeStyleShorts"
    />
    <FtStatusMessage
      v-if="showsEmptyState"
      tone="neutral"
      :icon="emptyState.icon"
      :message="emptyState.message"
    />
    <div
      v-if="showsWatchQueueControls"
      class="watchQueueControls"
    >
      <FtToggleSwitch
        class="leftToWatchToggle"
        :label="leftToWatchLabel"
        :default-value="leftToWatchOnly"
        compact
        @change="setLeftToWatchOnly"
      />
      <FtInput
        v-if="leftToWatchOnly"
        class="leftToWatchSince"
        input-type="date"
        :label="$t('Subscriptions.Left to Watch.Since')"
        :placeholder="$t('Subscriptions.Left to Watch.Since')"
        :icon="['fas', 'calendar-days']"
        :show-action-button="false"
        :value="leftToWatchSinceDate"
        @input="setLeftToWatchSince"
      />
      <RouterLink
        class="hiddenVideosLink"
        to="/subscriptions/hidden"
      >
        <FtIcon
          :icon="['fas', 'eye-slash']"
          aria-hidden="true"
        />
        {{ $t('Subscriptions.Hidden Videos.Hidden Videos') }}
      </RouterLink>
      <RouterLink
        v-if="exactDateQueue.length > 0"
        class="exactDatesLink"
        to="/subscriptions/exact-dates"
        :title="$t('Subscriptions.Exact Dates.Title')"
      >
        <FtIcon
          :icon="['fas', 'calendar-days']"
          aria-hidden="true"
        />
        {{ $t('Subscriptions.Exact Dates.Link', { count: exactDateQueue.length }, exactDateQueue.length) }}
      </RouterLink>
      <!-- Paints the card's background behind the bar while it sticks over the feed -->
      <FtFixedBackground />
    </div>
    <template v-if="!hideEntries">
      <slot
        name="before-list"
        :has-visible-content="activeVideoList.length > 0"
      />
      <!-- Another category is another list, so its cards replace the previous
      ones instead of fading out below the new category's content -->
      <FtElementList
        :key="subscriptionFeedType ?? refreshTab"
        :data="activeVideoList"
        :data-overrides="dataOverrides"
        :subscription-feed-type="subscriptionFeedType ?? refreshTab"
        :use-channels-hidden-preference="false"
        :display="isCommunity ? 'list' : ''"
        :stable-item-keys="stableItemKeys"
        :render-all-items-lazily="isElectron"
        :youtube-style-shorts="youtubeStyleShorts"
      />
      <slot />
      <!-- While the feed shows the startup snapshot, more entries can still be
      in the full cache, which loading more reads -->
      <FtAutoLoadNextPageWrapper
        v-if="(activeVideoList.length > 0 && filteredVideoList.length > dataLimit) || subscriptionCachePartial"
        @load-next-page="increaseLimit"
      >
        <FtFlexBox>
          <FtButton
            :label="isCommunity ? $t('Subscriptions.Load More Posts') : $t('Subscriptions.Load More Videos')"
            :icon="['fas', 'arrow-down']"
            background-color="var(--primary-color)"
            text-color="var(--text-with-main-color)"
            @click="increaseLimit"
          />
        </FtFlexBox>
      </FtAutoLoadNextPageWrapper>
    </template>
  </div>
</template>

<script setup>
import { isHiddenVideoMark } from '../../../subscriptionHiddenVideos'
import { selectVideosLeftToWatch, startOfLocalDay } from '../../../subscriptionLeftToWatch'
import { computed, defineAsyncComponent, reactive, ref, toRaw } from 'vue'
import { useI18n } from 'vue-i18n'

import FtAutoLoadNextPageWrapper from '../FtAutoLoadNextPageWrapper.vue'
import FtButton from '../FtButton/FtButton.vue'
import FtElementList from '../FtElementList/FtElementList.vue'
import FtIcon from '../FtIcon/FtIcon.vue'
import FtInput from '../FtInput/FtInput.vue'
import FtToggleSwitch from '../FtToggleSwitch/FtToggleSwitch.vue'
import FtStatusMessage from '../FtStatusMessage/FtStatusMessage.vue'
import FtFlexBox from '../ft-flex-box/ft-flex-box.vue'
import FtLoader from '../FtLoader/FtLoader.vue'
import FtSkeletonGrid from '../FtSkeletonGrid/FtSkeletonGrid.vue'

import store from '../../store/index'

import { useFeedRefreshShortcut } from '../../composables/useFeedRefreshShortcut'
import { useKeepAliveEffectScope } from '../../composables/useKeepAliveEffectScope'
import { useSubscriptionEntryVersion } from '../../composables/useSubscriptionEntryVersion'
import { isHistoryEntryWatched } from '../../helpers/history'
import { hasConfiguredRestrictedPlaybackAuthentication } from '../../helpers/restricted-playback'
import { isVideoHiddenByPreferences } from '../../helpers/subscriptionFilters'
import { exactDateQueue } from '../../helpers/exactPublicationDates'
import FtFixedBackground from '../FtFixedBackground/FtFixedBackground.vue'
import {
  applySubscriptionVideoLimit,
  filterMembersOnlySubscriptionVideos,
  getSubscriptionsForFeed
} from '../../helpers/subscription-channels'
import { useTabContext } from '../../tabs/TabContext'

const SubscriptionChannelErrors = defineAsyncComponent(() => import('../SubscriptionChannelErrors/SubscriptionChannelErrors.vue'))

const { tabId } = useTabContext()
const isElectron = process.env.IS_ELECTRON
useKeepAliveEffectScope()

const { t } = useI18n()

const props = defineProps({
  dataOverrides: {
    type: Object,
    default: null
  },
  subscriptionFeedType: {
    type: String,
    default: null
  },
  isLoading: {
    type: Boolean,
    default: false
  },
  videoList: {
    type: Array,
    default: () => []
  },
  isCommunity: {
    type: Boolean,
    default: false
  },
  /** The feeds whose channel errors are listed, by default the one of `refreshTab` */
  errorFeeds: {
    type: Array,
    default: null
  },
  attemptedFetch: {
    type: Boolean,
    default: false
  },
  initialDataLimit: {
    type: Number,
    default: 100
  },
  onlyShowNew: {
    type: Boolean,
    default: false
  },
  trackGlobalRefresh: {
    type: Boolean,
    default: true
  },
  refreshTab: {
    type: String,
    default: null
  },
  stableItemKeys: {
    type: Boolean,
    default: true
  },
  hasAdditionalContent: {
    type: Boolean,
    default: false
  },
  /** The refresh also covers sources besides the subscriptions, such as RSS feeds */
  hasOtherRefreshSources: {
    type: Boolean,
    default: false
  },
  youtubeStyleShorts: {
    type: Boolean,
    default: false
  },
  /**
   * Removes the entries and slot content at once and shows the empty state,
   * such as while the entries are marked as seen. Removing the whole list
   * skips the leave transition of each card.
   */
  hideEntries: {
    type: Boolean,
    default: false
  },
  /**
   * Shows a skeleton instead of the empty state while an empty feed loads.
   * Without it, the empty state stays visible during refreshes.
   */
  showLoadingPlaceholder: {
    type: Boolean,
    default: true
  }
})

const emit = defineEmits(['refresh'])

const paginationKey = props.refreshTab ?? (props.onlyShowNew ? 'new' : 'subscriptions')
const subscriptionLimitStorageKey = tabId
  ? `Subscriptions/${tabId}/${paginationKey}/dataLimit`
  : `subscriptionLimit/${paginationKey}`
const subscriptionLimit = sessionStorage.getItem(subscriptionLimitStorageKey)

const dataLimit = ref(subscriptionLimit !== null ? parseInt(subscriptionLimit) : props.initialDataLimit)
const subscriptionEntryVersion = useSubscriptionEntryVersion()

const activeVideoList = computed(() => {
  let activeEntries
  if (filteredVideoList.value.length < dataLimit.value) {
    activeEntries = filteredVideoList.value
  } else {
    activeEntries = filteredVideoList.value.slice(0, dataLimit.value)
  }

  // Only the rendered page needs field-level reactivity. Tracking every field
  // in a large cached feed makes mounting the tab scale with the full cache.
  return activeEntries.map(entry => reactive(entry))
})

const activeProfileHasSubscriptions = computed(() => {
  return store.getters.getActiveProfile.subscriptions.length > 0
})

const channelErrorFeeds = computed(() => props.errorFeeds ?? (props.refreshTab === null ? [] : [props.refreshTab]))

const activeGroupIsEmpty = computed(() => {
  return store.getters.getActiveSubscriptionGroup !== null && store.getters.getActiveFeedSubscriptions.length === 0
})

const allFeedHiddenByGroups = computed(() => {
  return store.getters.getActiveSubscriptionGroup === null && store.getters.getActiveFeedSubscriptions.length === 0
})

/** @type {import('vue').ComputedRef<boolean>} */
const subscriptionCacheLoadFailed = computed(() => store.getters.getSubscriptionCacheLoadFailed)

function retrySubscriptionCacheLoad() {
  store.dispatch('grabAllSubscriptions')
}

/** @type {import('vue').ComputedRef<boolean>} */
const subscriptionFeedRefreshInProgress = computed(() => {
  return store.getters.getSubscriptionFeedRefreshInProgress
})

const subscriptionFeedRefreshTab = computed(() => {
  return store.getters.getSubscriptionFeedRefreshTab
})

const displayIsLoading = computed(() => {
  const isRelevantGlobalRefresh = props.trackGlobalRefresh &&
    subscriptionFeedRefreshInProgress.value &&
    (props.refreshTab === null || subscriptionFeedRefreshTab.value === props.refreshTab)

  return props.isLoading || isRelevantGlobalRefresh
})

/**
 * No channel can fill the feed, such as without subscriptions or when no
 * channel shows this feed type, so it shows why at once instead of a
 * placeholder while the refresh finds nothing
 */
const hasNoChannels = computed(() => {
  if (props.hasOtherRefreshSources) return false
  if (props.refreshTab !== null) {
    return getSubscriptionsForFeed(store.getters.getActiveFeedSubscriptions, props.refreshTab).length === 0
  }
  return !activeProfileHasSubscriptions.value || activeGroupIsEmpty.value || allFeedHiddenByGroups.value
})

const showsLoadingPlaceholder = computed(() => {
  return props.showLoadingPlaceholder && displayIsLoading.value && activeVideoList.value.length === 0 && !hasNoChannels.value
})

/** Why the feed is empty */
const emptyState = computed(() => {
  if (!activeProfileHasSubscriptions.value) {
    return { icon: ['fas', 'users'], message: t("Subscriptions['Your Subscription list is currently empty. Start adding subscriptions to see them here.']") }
  } else if (activeGroupIsEmpty.value) {
    return { icon: ['fas', 'layer-group'], message: t('Subscription Groups.Empty Group') }
  } else if (allFeedHiddenByGroups.value) {
    return { icon: ['fas', 'eye-slash'], message: t('Subscription Groups.All Hidden From All') }
  } else if (props.onlyShowNew) {
    return { icon: ['fas', 'check'], message: t('Subscriptions.No New Content') }
  } else if (!fetchSubscriptionsAutomatically.value && !props.attemptedFetch) {
    return { icon: ['fas', 'arrows-rotate'], message: t('Subscriptions.Disabled Automatic Fetching') }
  }
  return props.isCommunity
    ? { icon: ['fas', 'rss'], message: t('Subscriptions.Empty Posts') }
    : { icon: ['fas', 'video'], message: t('Subscriptions.Empty Channels') }
})

const showsEmptyState = computed(() => {
  // A failed cache load says nothing about whether the channels have content
  return !subscriptionCacheLoadFailed.value && (props.hideEntries || (
    activeVideoList.value.length === 0 &&
    !props.hasAdditionalContent &&
    (props.showLoadingPlaceholder ? !displayIsLoading.value || hasNoChannels.value : store.getters.getSubscriptionCacheReady)
  ))
})

/** @type {import('vue').ComputedRef<boolean>} */
const fetchSubscriptionsAutomatically = computed(() => {
  return store.getters.getFetchSubscriptionsAutomatically
})

const historyCacheById = computed(() => {
  return store.getters.getHistoryCacheById
})

const hideWatchedSubs = computed(() => {
  return store.getters.getHideWatchedSubs
})

const globalVideoLimit = computed(() => (
  store.getters.getOnlyShowLatestFromChannel
    ? store.getters.getOnlyShowLatestFromChannelNumber
    : null
))

const hideLiveStreams = computed(() => store.getters.getHideLiveStreams)
const hideUpcomingPremieres = computed(() => store.getters.getHideUpcomingPremieres)
const forbiddenTitles = computed(() => store.getters.getForbiddenTitlesToRemove)
const restrictedPlaybackConfigured = computed(() => (
  hasConfiguredRestrictedPlaybackAuthentication(store.getters)
))

/** The videos hidden with "Don't want to watch", which the feeds leave out */
const hiddenVideoIds = computed(() => {
  const ids = new Set()
  for (const [videoId, mark] of store.getters.getSubscriptionHiddenVideoMarks) {
    if (isHiddenVideoMark(mark)) ids.add(videoId)
  }
  return ids
})

/** The Videos, Shorts and Live tabs can show only the videos left to watch, see `selectVideosLeftToWatch` */
const showsWatchQueueControls = computed(() => !props.isCommunity && !props.onlyShowNew && props.refreshTab != null)

const leftToWatchStorageKey = `Subscriptions/${tabId ?? 'window'}/${paginationKey}/leftToWatchOnly`
const leftToWatchOnly = ref(sessionStorage.getItem(leftToWatchStorageKey) === 'true')
const leftToWatchActive = computed(() => showsWatchQueueControls.value && leftToWatchOnly.value)

function setLeftToWatchOnly(value) {
  leftToWatchOnly.value = value
  sessionStorage.setItem(leftToWatchStorageKey, String(value))
  // The first use starts counting today, so uploads fetched before do not count
  if (value && !(store.getters.getSubscriptionLeftToWatchSince > 0)) {
    store.dispatch('updateSubscriptionLeftToWatchSince', startOfLocalDay(Date.now()))
  }
}

/** While on, the switch's label counts the videos left, so it reads as the view's status */
const leftToWatchLabel = computed(() => {
  if (!leftToWatchActive.value) return t('Subscriptions.Left to Watch.Left to Watch')
  const count = filteredVideoList.value.length
  return count === 0
    ? t('Subscriptions.Left to Watch.Nothing left')
    : t('Subscriptions.Left to Watch.Count', { count })
})

const leftToWatchSince = computed(() => {
  const since = store.getters.getSubscriptionLeftToWatchSince
  return since > 0 ? since : startOfLocalDay(Date.now())
})

/** The start date as the date input's value, in local time */
const leftToWatchSinceDate = computed(() => {
  const date = new Date(leftToWatchSince.value)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
})

function setLeftToWatchSince(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) return
  const since = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime()
  if (Number.isFinite(since)) store.dispatch('updateSubscriptionLeftToWatchSince', since)
}

const filteredVideoList = computed(() => {
  // Seen marks change cached entries in place, which their cards observe
  // through their reactive data. Only the New feed filters by them, so other
  // feeds keep their list: rendering it again updates every card.
  let videoList = props.onlyShowNew && subscriptionEntryVersion.value !== 0
    ? props.videoList.slice()
    : props.videoList

  if (!props.isCommunity) {
    const hidden = hiddenVideoIds.value
    if (hidden.size > 0) videoList = videoList.filter(video => !hidden.has(video.videoId))
    videoList = filterMembersOnlySubscriptionVideos(
      videoList,
      store.getters.getActiveProfile.subscriptions,
      restrictedPlaybackConfigured.value
    )
  }

  // Subscription feeds intentionally ignore the general hidden-channel list.
  // Active metadata filters must track in-place cache edits before pagination.
  // Keep the unfiltered scan raw so large feeds avoid unnecessary tracking.
  const trackMetadata = hideLiveStreams.value || hideUpcomingPremieres.value || forbiddenTitles.value.length > 0
  videoList = videoList.filter(video => !isVideoHiddenByPreferences(trackMetadata ? reactive(video) : video, {
    hideLiveStreams: hideLiveStreams.value,
    hideUpcomingPremieres: hideUpcomingPremieres.value,
    forbiddenTitles: forbiddenTitles.value
  }))

  // The New feed already leaves out watched entries, and rebuilds its refresh
  // snapshot when history changes. Looking each entry up again here tracked
  // every key of the history cache whenever the feed mounted.
  if (props.onlyShowNew) {
    videoList = videoList.filter(entry => entry.isNewInSubscriptionFeed === true)
  } else if (!props.isCommunity && hideWatchedSubs.value) {
    store.getters.getHistoryEntriesRevision // eslint-disable-line no-unused-expressions
    const historyCache = toRaw(historyCacheById.value)
    videoList = videoList.filter((video) => {
      return video.videoId == null || !isHistoryEntryWatched(historyCache[video.videoId])
    })
  }

  // Every video left to watch is listed, so the video limit does not apply
  if (leftToWatchActive.value) {
    store.getters.getHistoryEntriesRevision // eslint-disable-line no-unused-expressions
    return selectVideosLeftToWatch(videoList, {
      historyById: toRaw(historyCacheById.value),
      hiddenMarks: store.getters.getSubscriptionHiddenVideoMarks,
      since: leftToWatchSince.value,
    })
  }

  if (!props.isCommunity) {
    // Collaborations count toward a collaborator in the feed, so channels
    // outside the active group must not take them
    videoList = applySubscriptionVideoLimit(
      videoList,
      store.getters.getActiveFeedSubscriptions,
      globalVideoLimit.value
    )
  }

  return videoList
})

const hasNewContent = computed(() => {
  // The entries' seen state changes in place, outside this computed's tracking.
  subscriptionEntryVersion.value // eslint-disable-line no-unused-expressions
  store.getters.getHistoryEntriesRevision // eslint-disable-line no-unused-expressions
  const historyCache = toRaw(historyCacheById.value)
  return filteredVideoList.value.some(entry => {
    return entry.isNewInSubscriptionFeed === true &&
      (entry.videoId == null || !isHistoryEntryWatched(historyCache[entry.videoId]))
  })
})

const subscriptionCachePartial = computed(() => store.getters.getSubscriptionCachePartial)

function increaseLimit() {
  if (subscriptionCachePartial.value) {
    store.dispatch('ensureFullSubscriptionCacheLoaded').catch(console.error)
  }
  dataLimit.value += props.initialDataLimit
  sessionStorage.setItem(subscriptionLimitStorageKey, dataLimit.value.toFixed(0))
}

useFeedRefreshShortcut(
  () => !displayIsLoading.value && (activeProfileHasSubscriptions.value || props.hasOtherRefreshSources),
  refresh
)

function refresh() {
  emit('refresh')
}

defineExpose({ hasNewContent })
</script>

<style scoped>
.watchQueueControls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  margin-block-end: 12px;

  /* Stays at the top, below the page's sticky header, while the feed scrolls. */
  position: sticky;
  inset-block-start: calc(var(--subscriptions-top-bar-block-size, var(--top-nav-sticky-offset, 0px)) + var(--subscriptions-header-block-size, 0px));
  z-index: 2;
  margin-inline: -16px;
  padding-block: 6px;
  padding-inline: 16px;
  background-color: var(--card-bg-color);
  background-image: var(--card-bg-image);
  background-clip: var(--fixed-background-host-clip, border-box);
  background-attachment: var(--fixed-background-host-attachment, scroll);
  backdrop-filter: var(--card-bg-blur, none);
}

/* On phones the bar scrolls away with the feed, leaving the small screen to the videos. */
@media (pointer: coarse) {
  .watchQueueControls {
    position: static;
  }
}

.leftToWatchSince {
  --ft-input-max-inline-size: 220px;

  flex: 0 1 220px;
}

.hiddenVideosLink,
.exactDatesLink {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-inline-start: auto;
  color: var(--secondary-text-color);
  text-decoration: none;
}

.hiddenVideosLink:hover,
.exactDatesLink:hover,
.hiddenVideosLink:focus-visible,
.exactDatesLink:focus-visible {
  color: var(--primary-text-color);
  text-decoration: underline;
}
</style>
