import store from '../store/index'
import i18n from '../i18n/index'
import { showToast } from './utils'

/**
 * Hides subscription videos ("Don't want to watch") or shows them again, and
 * offers to undo it.
 * @param {Record<string, any>[]} videos
 * @param {boolean} hidden
 */
export async function setSubscriptionVideosHidden(videos, hidden) {
  const targets = videos.filter(video => typeof video?.videoId === 'string' && video.videoId.length > 0)
  if (targets.length === 0) return
  try {
    await store.dispatch('mergeSubscriptionHiddenVideos', { update: { videos: targets, hidden } })
  } catch (error) {
    console.error(error)
    showToast({ message: i18n.global.t('Subscriptions.Hidden Videos.Could not save'), icon: ['fas', 'circle-exclamation'] })
    return
  }
  const { t } = i18n.global
  const title = targets.map(video => video.title || video.videoId).join(', ')
  showToast({
    message: hidden
      ? t('Subscriptions.Hidden Videos.Video hidden', { title })
      : t('Subscriptions.Hidden Videos.Video unhidden', { title }),
    time: 5000,
    icon: ['fas', hidden ? 'eye-slash' : 'eye'],
    buttons: [{
      label: t('Undo'),
      icon: ['fas', 'arrow-rotate-left'],
      primary: true,
      action: () => setSubscriptionVideosHidden(targets, !hidden),
    }],
  })
}
