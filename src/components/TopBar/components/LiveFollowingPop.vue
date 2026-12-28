<script setup lang="ts">
import ALink from '~/components/ALink.vue'
import Empty from '~/components/Empty.vue'
import Loading from '~/components/Loading.vue'
import type { FollowingLiveResult, List as FollowingLiveItem } from '~/models/live/getFollowingLiveList'
import api from '~/utils/api'
import { removeHttpFromUrl, scrollToTop } from '~/utils/main'

const PAGE_SIZE = 10

const liveList = reactive<FollowingLiveItem[]>([])
const liveCount = ref<number>(0)
const page = ref<number>(1)
const isLoading = ref<boolean>(false)
const noMoreContent = ref<boolean>(false)
const liveListWrap = ref<HTMLElement | null>(null)

const seenRoomIds = new Set<number>()
let disposed = false

function getCoverUrl(item: FollowingLiveItem): string {
  const raw = item.room_cover || item.face
  if (!raw)
    return ''
  return `${removeHttpFromUrl(raw)}@256w_144h_1c`
}

function getFaceUrl(face?: string): string {
  if (!face)
    return ''
  return `${removeHttpFromUrl(face)}@50w_50h_1c`
}

async function getFollowingLiveList() {
  if (isLoading.value || noMoreContent.value)
    return

  isLoading.value = true
  try {
    const res: FollowingLiveResult = await api.live.getFollowingLiveList({
      page: page.value,
      page_size: PAGE_SIZE,
    })
    if (disposed)
      return

    if (res?.code !== 0 || !res.data) {
      noMoreContent.value = true
      return
    }

    if (typeof res.data.live_count === 'number')
      liveCount.value = res.data.live_count

    const list = Array.isArray(res.data.list) ? res.data.list : []
    const liveItems = list.filter(item => item.live_status === 1)

    for (const item of liveItems) {
      if (!seenRoomIds.has(item.roomid)) {
        seenRoomIds.add(item.roomid)
        liveList.push(item)
      }
    }

    const reachedOffline = liveItems.length < list.length
    const reachedEnd = list.length < PAGE_SIZE
      || (typeof res.data.totalPage === 'number' && page.value >= res.data.totalPage)
      || (typeof res.data.live_count === 'number' && liveList.length >= res.data.live_count)

    if (reachedOffline || reachedEnd)
      noMoreContent.value = true
    else
      page.value++
  }
  catch (error) {
    console.error(error)
    noMoreContent.value = true
  }
  finally {
    if (!disposed)
      isLoading.value = false
  }
}

function handleScroll() {
  const wrap = liveListWrap.value
  if (!wrap || isLoading.value || noMoreContent.value || liveList.length === 0)
    return

  if (wrap.clientHeight + wrap.scrollTop >= wrap.scrollHeight - 20)
    void getFollowingLiveList()
}

function handleHeaderClick() {
  if (liveListWrap.value)
    scrollToTop(liveListWrap.value)
}

onMounted(() => {
  void getFollowingLiveList()
})

onUnmounted(() => {
  disposed = true
})
</script>

<template>
  <div
    ref="liveListWrap"
    style="backdrop-filter: var(--bew-filter-glass-1);"
    class="!overflow-y-auto"
    h="[calc(100vh-100px)]"
    max-h-500px
    bg="$bew-elevated"
    w="380px"
    rounded="$bew-radius"
    pos="relative"
    shadow="[var(--bew-shadow-edge-glow-1),var(--bew-shadow-3)]"
    border="1 $bew-border-color"
    @scroll="handleScroll"
  >
    <header
      style="backdrop-filter: var(--bew-filter-glass-1);"
      flex="~ justify-between items-center"
      p="y-4 x-6"
      pos="sticky top-0 left-0"
      w="full"
      bg="$bew-elevated"
      z="2"
    >
      <div
        flex="~ items-center gap-2"
        cursor="pointer"
        @click="handleHeaderClick"
      >
        <span font-bold>{{ $t('topbar.live_following') }}</span>
        <span
          v-if="liveCount > 0"
          text="xs $bew-theme-color"
          bg="$bew-theme-color-10"
          px-2
          py-0.5
          rounded-full
          font-semibold
        >
          {{ liveCount }}
        </span>
      </div>
      <ALink
        href="https://link.bilibili.com/p/center/index#/user-center/follow/1"
        type="topBar"
        flex="~ items-center"
      >
        <span text="sm">{{ $t('common.view_all') }}</span>
      </ALink>
    </header>

    <main
      overflow-hidden
      rounded="$bew-radius"
      flex="~ col gap-2"
      p="x-4"
    >
      <Loading
        v-if="isLoading && liveList.length === 0"
        h="full"
        flex="~ items-center"
      />

      <Empty
        v-if="!isLoading && liveList.length === 0"
        :description="$t('topbar.live_following_dropdown.empty')"
        pos="absolute top-0 left-0"
        bg="$bew-content"
        z="0"
        w="full"
        h="full"
        flex="~ items-center"
        rounded="$bew-radius"
      />

      <TransitionGroup name="list">
        <ALink
          v-for="item in liveList"
          :key="item.roomid"
          :href="`https://live.bilibili.com/${item.roomid}`"
          type="topBar"
          m="last:b-4"
          p="2"
          rounded="$bew-radius"
          hover:bg="$bew-fill-2"
          duration-300
        >
          <section flex="~ gap-3 items-start">
            <div
              bg="$bew-skeleton"
              pos="relative"
              w="136px"
              flex="shrink-0"
              border="rounded-$bew-radius-half"
              overflow="hidden"
            >
              <img
                v-if="getCoverUrl(item)"
                w="136px"
                class="aspect-video block"
                :src="getCoverUrl(item)"
                alt=""
                object-cover
              >
              <div v-else w="136px" class="aspect-video" />
              <div
                pos="absolute top-0 left-0"
                bg="$bew-theme-color"
                text="xs white"
                p="x-1.5 y-0.5"
                m="1"
                rounded-full
                font="semibold"
                flex="~ items-center gap-0.5"
              >
                LIVE
                <i i-svg-spinners:pulse-3 />
              </div>
              <div
                v-if="item.text_small"
                pos="absolute bottom-0 right-0"
                bg="black opacity-60"
                m="1"
                p="x-1.5 y-0.5"
                text="white xs"
                rounded-full
                flex="~ items-center gap-1"
              >
                <i i-mingcute:eye-2-line />
                <span>{{ item.text_small }}</span>
              </div>
            </div>

            <div flex="~ col 1" min-w-0>
              <h3
                class="keep-two-lines"
                overflow="hidden"
                text="ellipsis"
                break-anywhere
                lang="zh-CN"
                :title="item.title"
              >
                {{ item.title }}
              </h3>
              <div flex="~ items-center gap-1.5" m="t-2" min-w-0>
                <img
                  v-if="getFaceUrl(item.face)"
                  :src="getFaceUrl(item.face)"
                  alt=""
                  w="18px"
                  h="18px"
                  rounded="1/2"
                  shrink-0
                  bg="$bew-skeleton"
                  object-cover
                >
                <span
                  text="$bew-text-2 sm"
                  lang="zh-CN"
                  truncate
                  :title="item.uname"
                >
                  {{ item.uname }}
                </span>
              </div>
              <div
                v-if="item.area_name_v2 || item.area_name"
                m="t-1"
                text="$bew-text-3 xs"
                lang="zh-CN"
                truncate
              >
                {{ item.area_name_v2 || item.area_name }}
              </div>
            </div>
          </section>
        </ALink>
      </TransitionGroup>

      <Transition name="fade">
        <Loading v-if="isLoading && liveList.length !== 0" m="-t-4" />
      </Transition>
    </main>
  </div>
</template>
