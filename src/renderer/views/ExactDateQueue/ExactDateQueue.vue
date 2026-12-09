<template>
  <div>
    <FtCard class="exactDateQueuePage">
      <h2
        class="pageTitle"
        tabindex="-1"
      >
        <FtIcon
          :icon="['fas', 'calendar-days']"
          class="headingIcon"
        />
        {{ t('Subscriptions.Exact Dates.Title') }}
      </h2>
      <p class="description">
        {{ t('Subscriptions.Exact Dates.Description', { perMinute }) }}
      </p>
      <template v-if="queue.length > 0">
        <div class="summary">
          <span class="remaining">{{ exactDatesPaused ? t('Subscriptions.Exact Dates.Paused', { count: queue.length }, queue.length) : t('Subscriptions.Exact Dates.Remaining', { count: queue.length, minutes: remainingMinutes }, queue.length) }}</span>
          <FtButton
            :label="exactDatesPaused ? t('Subscriptions.Exact Dates.Resume') : t('Subscriptions.Exact Dates.Pause')"
            :icon="exactDatesPaused ? ['fas', 'play'] : ['fas', 'pause']"
            @click="exactDatesPaused ? resumeExactDates() : pauseExactDates()"
          />
          <FtButton
            :label="t('Subscriptions.Exact Dates.Clear')"
            :icon="['fas', 'trash']"
            @click="clearExactDateQueue"
          />
        </div>
        <ol class="queue">
          <li
            v-for="entry in queue"
            :key="entry.videoId"
            class="queueEntry"
          >
            <div class="entryText">
              <RouterLink
                class="entryTitle"
                :to="`/watch/${entry.videoId}`"
                dir="auto"
              >
                {{ entry.title ?? entry.videoId }}
              </RouterLink>
              <span class="entryDetails">
                <RouterLink
                  :to="`/channel/${entry.authorId ?? entry.channelId}`"
                  dir="auto"
                >{{ entry.author ?? entry.authorId ?? entry.channelId }}</RouterLink>
                <span
                  v-if="Number.isFinite(entry.published)"
                  class="detail"
                >{{ t('Subscriptions.Exact Dates.Estimated', { date: formatEstimate(entry.published) }) }}</span>
                <span
                  v-if="entry.attempts"
                  class="detail"
                >{{ t('Subscriptions.Exact Dates.Failed Attempts', { count: entry.attempts }, entry.attempts) }}</span>
              </span>
            </div>
            <FtIconButton
              :title="t('Subscriptions.Exact Dates.Remove')"
              :icon="['fas', 'xmark']"
              @click="removeFromExactDateQueue(entry.videoId)"
            />
          </li>
        </ol>
      </template>
      <p
        v-else
        class="description"
      >
        {{ t('Subscriptions.Exact Dates.Empty') }}
      </p>
    </FtCard>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import FtButton from '../../components/FtButton/FtButton.vue'
import FtCard from '../../components/ft-card/ft-card.vue'
import FtIcon from '../../components/FtIcon/FtIcon.vue'
import FtIconButton from '../../components/FtIconButton/FtIconButton.vue'

import { getRelativeTimeFromDate } from '../../helpers/utils'
import {
  clearExactDateQueue,
  EXACT_DATE_REQUEST_INTERVAL_MS,
  exactDateQueue as queue,
  exactDatesPaused,
  pauseExactDates,
  removeFromExactDateQueue,
  resumeExactDates
} from '../../helpers/exactPublicationDates'

const { t } = useI18n()

const perMinute = Math.round(60_000 / EXACT_DATE_REQUEST_INTERVAL_MS)
const remainingMinutes = computed(() => Math.ceil(queue.value.length / perMinute))

/** @param {number} published */
function formatEstimate(published) {
  return getRelativeTimeFromDate(published, false)
}
</script>

<style scoped src="./ExactDateQueue.css" />
