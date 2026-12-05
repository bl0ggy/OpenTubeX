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

import store from '../../store'
import { useTabContext } from '../../tabs/TabContext'
import { isHiddenVideoMark } from '../../../subscriptionHiddenVideos'

const PAGE_SIZE = 100

const { t } = useI18n()

const { tabId } = useTabContext()
const dataLimitStorageKey = tabId ? `HiddenVideos/${tabId}/dataLimit` : 'HiddenVideos/dataLimit'
const savedDataLimit = sessionStorage.getItem(dataLimitStorageKey)
const dataLimit = ref(savedDataLimit !== null ? parseInt(savedDataLimit) : PAGE_SIZE)

/** The hidden videos, most recently hidden first */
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
      published: mark.published,
      isShort: mark.isShort,
      hiddenAt: mark.hiddenAt,
    })
  }
  return videos.sort((a, b) => b.hiddenAt - a.hiddenAt || (a.videoId < b.videoId ? -1 : 1))
})

const shownVideos = computed(() => hiddenVideos.value.slice(0, dataLimit.value))

function increaseLimit() {
  dataLimit.value += PAGE_SIZE
  sessionStorage.setItem(dataLimitStorageKey, dataLimit.value.toFixed(0))
}
</script>

<style scoped src="./HiddenVideos.css" />
