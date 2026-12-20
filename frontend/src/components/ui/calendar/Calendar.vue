<script setup lang="ts">
/**
 * Calendar —— 与旧版 `frontend/src/lib/components/ui/calendar/Calendar.svelte` 对齐。
 *
 * 与旧版的差异（均为库 API 差异，非样式差异）：
 *   1. bits-ui 的 `Calendar.Day` → reka-ui 的 `CalendarCellTrigger`（需同时传 day/month）。
 *   2. bits-ui 的 `Calendar.PrevButton/NextButton` → reka-ui 的 `CalendarPrev/CalendarNext`。
 *   3. 状态属性名：bits-ui 用 `data-[outside-month]`，reka-ui 用 `data-[outside-view]`；
 *      其余 `data-[selected]` / `data-[today]` / `data-[disabled]` 保持一致。
 *      因此仅将旧 class 中的 `data-[outside-month]:` 改写为 `data-[outside-view]:`，
 *      其余 class 字符串逐字保留。
 *   4. 旧版 `weekdays` 为字符串数组，reka-ui 的 `weekDays` 同样是字符串数组，
 *      故 `day.slice(0, 2)` 逻辑保持不变。
 */
import {
  CalendarRoot, CalendarHeader, CalendarPrev, CalendarNext,
  CalendarGrid, CalendarGridHead, CalendarGridRow, CalendarHeadCell,
  CalendarGridBody, CalendarCell, CalendarCellTrigger,
} from 'reka-ui';
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';
import { today, getLocalTimeZone } from '@internationalized/date';
import type { DateValue } from '@internationalized/date';
import { ref, computed, shallowRef, watch } from 'vue';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';

const props = defineProps<{
  value?: DateValue | undefined;
  onValueChange?: (value: DateValue | undefined) => void;
  class?: string;
}>();

const { lang } = useI18n();

/** Intl locale used for month names and weekday headers. */
const intlLocale = computed(() => (lang.value === 'zh' ? 'zh-CN' : 'en-US'));

// `shallowRef` is required: a deep `ref` would strip the class shape of the
// @internationalized/date values (CalendarDate/ZonedDateTime) via UnwrapRef.
const internalValue = shallowRef<DateValue | undefined>(props.value);
watch(() => props.value, (v) => { internalValue.value = v; });

/** Placeholder controls which month/year is displayed. */
const placeholder = shallowRef<DateValue>(props.value ?? today(getLocalTimeZone()));
watch(() => props.value, (v) => { if (v) placeholder.value = v; });

/** Year options (100 years back, 10 years forward). */
const currentYear = today(getLocalTimeZone()).year;
const years = Array.from({ length: 111 }, (_, i) => currentYear - 100 + i);

/** Localized month names, reactive to language changes. */
const months = computed(() =>
  Array.from({ length: 12 }, (_, i) =>
    new Intl.DateTimeFormat(intlLocale.value, { month: 'long' }).format(new Date(2026, i, 1)),
  ),
);

function handleMonthChange(e: Event) {
  const target = e.target as HTMLSelectElement;
  if (placeholder.value) {
    placeholder.value = placeholder.value.set({ month: parseInt(target.value) });
  }
}

function handleYearChange(e: Event) {
  const target = e.target as HTMLSelectElement;
  if (placeholder.value) {
    placeholder.value = placeholder.value.set({ year: parseInt(target.value) });
  }
}
</script>

<template>
  <CalendarRoot
    v-model="internalValue"
    v-model:placeholder="placeholder"
    type="single"
    weekday-format="short"
    :locale="intlLocale"
    :fixed-weeks="true"
    @update:model-value="(v: DateValue | undefined) => props.onValueChange?.(v)"
    :class="cn('p-3', props.class)"
  >
    <template #default="{ grid, weekDays }">
      <CalendarHeader class="relative flex w-full items-center justify-between gap-1 pb-2">
        <CalendarPrev
          class="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-transparent p-0 opacity-50 transition-opacity hover:opacity-100 dark:border-gray-700"
        >
          <ChevronLeft class="h-4 w-4" />
        </CalendarPrev>

        <div class="flex items-center gap-1">
          <!-- Month Select -->
          <select
            class="h-7 rounded-md border border-gray-200 bg-transparent px-2 text-sm font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none dark:border-gray-700"
            :value="placeholder?.month"
            @change="handleMonthChange"
          >
            <option v-for="(month, i) in months" :key="i" :value="i + 1">{{ month }}</option>
          </select>

          <!-- Year Select -->
          <select
            class="h-7 rounded-md border border-gray-200 bg-transparent px-2 text-sm font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none dark:border-gray-700"
            :value="placeholder?.year"
            @change="handleYearChange"
          >
            <option v-for="year in years" :key="year" :value="year">{{ year }}</option>
          </select>
        </div>

        <CalendarNext
          class="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-transparent p-0 opacity-50 transition-opacity hover:opacity-100 dark:border-gray-700"
        >
          <ChevronRight class="h-4 w-4" />
        </CalendarNext>
      </CalendarHeader>

      <CalendarGrid
        v-for="month in grid"
        :key="month.value.toString()"
        class="w-full border-collapse space-y-1"
      >
        <CalendarGridHead>
          <CalendarGridRow class="flex">
            <CalendarHeadCell
              v-for="day in weekDays"
              :key="day"
              class="w-8 rounded-md text-[0.8rem] font-normal text-gray-500 dark:text-gray-400"
            >
              {{ day.slice(0, 2) }}
            </CalendarHeadCell>
          </CalendarGridRow>
        </CalendarGridHead>
        <CalendarGridBody>
          <CalendarGridRow v-for="(week, wi) in month.rows" :key="wi" class="mt-2 flex w-full">
            <CalendarCell
              v-for="date in week"
              :key="date.toString()"
              :date="date"
              class="relative p-0 text-center text-sm"
            >
              <CalendarCellTrigger
                :day="date"
                :month="month.value"
                class="inline-flex h-8 w-8 items-center justify-center rounded-md p-0 text-sm font-normal transition-colors hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 data-[disabled]:text-gray-400 data-[outside-view]:text-gray-400 data-[outside-view]:opacity-50 data-[selected]:bg-blue-600 data-[selected]:text-white data-[today]:bg-gray-100 data-[today]:font-semibold dark:hover:bg-gray-800 dark:data-[selected]:bg-blue-600 dark:data-[today]:bg-gray-800"
              >
                {{ date.day }}
              </CalendarCellTrigger>
            </CalendarCell>
          </CalendarGridRow>
        </CalendarGridBody>
      </CalendarGrid>
    </template>
  </CalendarRoot>
</template>
