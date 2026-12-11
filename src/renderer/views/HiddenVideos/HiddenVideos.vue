<template>
  <div>
    <FtCard class="hiddenVideosPage">
      <h2
        class="pageTitle"
        tabindex="-1"
      >
        <FtIcon
          :icon="['fas', 'eye-slash']"
          class="headingIcon"
        />
        {{ t('Subscriptions.Hidden Videos.Hidden Videos') }}
      </h2>
      <p class="hiddenVideosDescription">
        {{ t('Subscriptions.Hidden Videos.Description') }}
      </p>
      <template v-if="hiddenVideos.length > 0">
        <FtSelect
          class="sortSelect"
          :value="sortBy"
          :select-names="sortNames"
          :select-values="SORT_VALUES"
          :placeholder="t('Subscriptions.Hidden Videos.Sort By')"
          :icon="sortIcon"
          @change="changeSortBy"
        />
        <FtElementList
          :data="shownVideos"
          :stable-item-keys="true"
          :use-channels-hidden-preference="false"
          :hide-forbidden-titles="false"
          :hide-members-only="false"
        />
        <FtAutoLoadNextPageWrapper
          v-if="hiddenVideos.length > dataLimit"
          @load-next-page="increaseLimit"
        >
          <FtFlexBox>
            <FtButton
              :label="t('Subscriptions.Load More Videos')"
              :icon="['fas', 'arrow-down']"
              background-color="var(--primary-color)"
              text-color="var(--text-with-main-color)"
              @click="increaseLimit"
            />
          </FtFlexBox>
        </FtAutoLoadNextPageWrapper>
      </template>
      <p
        v-else
        class="emptyMessage"
      >
        {{ t('Subscriptions.Hidden Videos.Empty') }}
      </p>
    </FtCard>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import FtAutoLoadNextPageWrapper from '../../components/FtAutoLoadNextPageWrapper.vue'
import FtButton from '../../components/FtButton/FtButton.vue'
import FtCard from '../../components/ft-card/ft-card.vue'
import FtElementList from '../../components/FtElementList/FtElementList.vue'
import FtFlexBox from '../../components/ft-flex-box/ft-flex-box.vue'
import FtIcon from '../../components/FtIcon/FtIcon.vue'
import FtSelect from '../../components/FtSelect/FtSelect.vue'

import store from '../../store'
import { useTabContext } from '../../tabs/TabContext'
import { isHiddenVideoMark } from '../../../subscriptionHiddenVideos'
import { getKnownExactPublicationDate } from '../../helpers/exactPublicationDates'
import { getIconForSortPreference } from '../../helpers/utils'

const PAGE_SIZE = 100

const { t } = useI18n()

const { tabId } = useTabContext()
const dataLimitStorageKey = tabId ? `HiddenVideos/${tabId}/dataLimit` : 'HiddenVideos/dataLimit'
const savedDataLimit = sessionStorage.getItem(dataLimitStorageKey)
const dataLimit = ref(savedDataLimit !== null ? parseInt(savedDataLimit) : PAGE_SIZE)

const SORT_STORAGE_KEY = 'hiddenVideosSortBy'
const SORT_VALUES = ['hiddenNewest', 'hiddenOldest', 'publishedNewest', 'publishedOldest']
const sortNames = computed(() => [
  t('Subscriptions.Hidden Videos.Sort.Hidden Newest'),
  t('Subscriptions.Hidden Videos.Sort.Hidden Oldest'),
  t('Subscriptions.Hidden Videos.Sort.Published Newest'),
  t('Subscriptions.Hidden Videos.Sort.Published Oldest'),
])
const storedSortBy = localStorage.getItem(SORT_STORAGE_KEY)
const sortBy = ref(SORT_VALUES.includes(storedSortBy) ? storedSortBy : 'hiddenNewest')

const sortIcon = computed(() => getIconForSortPreference(sortBy.value.endsWith('Newest') ? 'newest' : 'oldest'))

/** @param {string} value */
function changeSortBy(value) {
  sortBy.value = value
  localStorage.setItem(SORT_STORAGE_KEY, value)
}

/**
 * @param {number | undefined} a
 * @param {number | undefined} b
 * @param {boolean} newest
 */
function compareDates(a, b, newest) {
  // Videos without the date go last in both orders
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Number.isFinite(a) ? -1 : Number.isFinite(b) ? 1 : 0
  return newest ? b - a : a - b
}

/** The hidden videos, in the chosen order */
const hiddenVideos = computed(() => {
  const videos = []
  for (const mark of store.getters.getSubscriptionHiddenVideoMarks.values()) {
    if (!isHiddenVideoMark(mark)) continue
    videos.push({
      type: 'video',
      videoId: mark.videoId,
      title: mark.title ?? mark.videoId,
      author: mark.author,
      authorId: mark.authorId,
      lengthSeconds: mark.lengthSeconds,
      // The exact date when known, as the mark may keep an estimate such as "2 months ago"
      published: getKnownExactPublicationDate(mark.videoId, mark.authorId) ?? mark.published,
      isShort: mark.isShort,
      hiddenAt: mark.hiddenAt,
    })
  }
  const byPublished = sortBy.value.startsWith('published')
  const newest = sortBy.value.endsWith('Newest')
  return videos.sort((a, b) =>
    (byPublished ? compareDates(a.published, b.published, newest) : 0) ||
    compareDates(a.hiddenAt, b.hiddenAt, byPublished || newest) ||
    (a.videoId < b.videoId ? -1 : 1))
})

const shownVideos = computed(() => hiddenVideos.value.slice(0, dataLimit.value))

function increaseLimit() {
  dataLimit.value += PAGE_SIZE
  sessionStorage.setItem(dataLimitStorageKey, dataLimit.value.toFixed(0))
}
</script>

<style scoped src="./HiddenVideos.css" />
