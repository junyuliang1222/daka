import { el } from './dom.js'
import {
  amountOf,
  buildAmountMap,
  cumulativeOf,
  currentStreak,
  isDoneOn,
} from './lib/stats.js'
import {
  createEmptyData,
  uid,
  copyBackup,
  exportBackup,
  lastExportAt,
  hasPreviousBackup,
  load,
  loadPreviousBackup,
  mirrorLoad,
  parseBackup,
  save,
} from './lib/store.js'
import { pickEncouragement } from './lib/encourage.js'
import { todayKey } from './lib/date.js'
import { icon } from './dom.js'
import { memosView } from './views/memos.js'
import { memoEditorSheet } from './views/memoEditor.js'
import { todayView } from './views/today.js'
import { statsView } from './views/stats.js'
import { editorSheet } from './views/editor.js'
import { settingsSheet, textImportSheet } from './views/settings.js'
import { dayEditorSheet } from './views/dayEditor.js'

/* ---------------- 状态 ---------------- */

const NOW = new Date()

const state = {
  data: load() || createEmptyData(),
  tab: 'today',
  lastTab: null,
  flash: null,
  toastTimer: null,
  calMonth: { y: NOW.getFullYear(), m: NOW.getMonth() },
}

const today = todayKey()
const todayDate = new Date()

const rootPage = document.getElementById('page')
const rootTabbar = document.getElementById('tabbar')
const rootToast = document.getElementById('toast-root')
const rootSheet = document.getElementById('sheet-root')

function persist() {
  save(state.data)
}

/* ---------------- 浮层 ---------------- */

function showToast({ emoji, text, title, color, action, duration }) {
  clearTimeout(state.toastTimer)

  const body = el(
    'div',
    { style: { minWidth: '0', flex: '1' } },
    el('p', {}, text),
    el('div', { class: 'hint', style: { color } }, title),
  )

  const toast = el(
    'div',
    { class: 'toast', style: { borderLeft: `3px solid ${color}` } },
    el('span', { class: 'emoji' }, emoji),
    body,
  )

  if (action) {
    toast.appendChild(
      el(
        'button',
        {
          class: 'toast-action',
          onclick: () => {
            clearTimeout(state.toastTimer)
            rootToast.replaceChildren()
            action.onClick()
          },
        },
        action.label,
      ),
    )
  }

  rootToast.replaceChildren(el('div', { class: 'toast-wrap' }, toast))
  state.toastTimer = setTimeout(
    () => rootToast.replaceChildren(),
    duration || (action ? 5000 : 3400),
  )
}

function openSheet(node) {
  rootSheet.replaceChildren(node)
}

function closeSheet() {
  rootSheet.replaceChildren()
}

/* ---------------- 打卡动作 ---------------- */

/**
 * 修改某个事项在某天的完成次数
 * 只有「今天」达成时才会弹鼓励语，补卡不打扰
 */
function setAmountOn(habit, date, nextAmount) {
  const map = buildAmountMap(state.data.checkins)
  const before = amountOf(map, habit.id, date)
  if (before === nextAmount) return

  const wasDone = isDoneOn(habit, before)
  const nowDone = isDoneOn(habit, nextAmount)

  const rest = state.data.checkins.filter(
    (c) => !(c.habitId === habit.id && c.date === date),
  )
  if (nextAmount > 0) {
    rest.push({
      habitId: habit.id,
      date,
      amount: nextAmount,
      backfill: date !== today,
      updatedAt: new Date().toISOString(),
    })
  }
  state.data = { ...state.data, checkins: rest }
  persist()

  if (date === today && !wasDone && nowDone) {
    const nextMap = buildAmountMap(state.data.checkins)
    const streak = currentStreak(habit, nextMap, today)
    const doneCount = cumulativeOf(habit, nextMap)
    showToast({
      emoji: habit.emoji,
      text: pickEncouragement(habit, { streak, doneCount, today: new Date() }),
      title: habit.name,
      color: habit.color,
    })
    state.flash = { habitId: habit.id }
    render()
    setTimeout(() => {
      state.flash = null
    }, 520)
    return
  }

  render()
}

function changeToday(habit, nextAmount) {
  setAmountOn(habit, today, nextAmount)
}

const actions = {
  inc(habit) {
    const map = buildAmountMap(state.data.checkins)
    const cur = amountOf(map, habit.id, today)
    changeToday(habit, cur + 1)
  },
  dec(habit) {
    const map = buildAmountMap(state.data.checkins)
    const cur = amountOf(map, habit.id, today)
    changeToday(habit, Math.max(0, cur - 1))
  },
  toggle(habit) {
    const map = buildAmountMap(state.data.checkins)
    const cur = amountOf(map, habit.id, today)
    changeToday(habit, cur > 0 ? 0 : 1)
  },
  claim(habitId, rewardId) {
    const habit = state.data.habits.find((h) => h.id === habitId)
    state.data = {
      ...state.data,
      habits: state.data.habits.map((h) =>
        h.id !== habitId
          ? h
          : {
              ...h,
              rewards: h.rewards.map((r) =>
                r.id === rewardId ? { ...r, claimedAt: new Date().toISOString() } : r,
              ),
            },
      ),
    }
    persist()
    if (habit) {
      showToast({ emoji: '🎉', text: '奖励已入账，你值得。', title: habit.name, color: habit.color })
    }
    render()

  },
  goStats() {
    state.tab = 'stats'
    render()
    window.scrollTo({ top: 0 })
  },
  prevMonth() {
    const { y, m } = state.calMonth
    state.calMonth = m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }
    render()
  },
  nextMonth() {
    const { y, m } = state.calMonth
    const now = new Date()
    if (y === now.getFullYear() && m === now.getMonth()) return
    state.calMonth = m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }
    render()
  },
  openHabit(habit) {
    openSheet(
      editorSheet({
        initial: habit,
        onSave: saveHabit,
        onDelete: deleteHabit,
        onClose: closeSheet,
      }),
    )
  },
  openCreate() {
    openSheet(
      editorSheet({
        initial: null,
        onSave: saveHabit,
        onDelete: null,
        onClose: closeSheet,
      }),
    )
  },
  /** 从日历点某一天，打开补卡弹层 */
  openDay(habit, date) {
    const map = buildAmountMap(state.data.checkins)
    const current = amountOf(map, habit.id, date)
    let sheet = null
    const close = () => {
      closeSheet()
      sheet = null
    }
    const apply = (next) => {
      // 弹层自己维护数字，这里同步写数据并刷新日历
      setAmountOn(habit, date, next)
      // render() 会重建页面，但弹层在 sheet-root 里不受影响
      void sheet
    }
    sheet = dayEditorSheet({
      habit,
      date,
      amount: current,
      isToday: date === today,
      onSet: apply,
      onClose: close,
    })
    openSheet(sheet)
  },
  openNewMemo() {
    const now = new Date().toISOString()
    openSheet(
      memoEditorSheet({
        memo: { id: uid(), title: '', content: '', pinned: false, createdAt: now, updatedAt: now },
        onCommit: commitMemo,
        onClose: closeSheet,
      }),
    )
  },
  openMemo(memo) {
    openSheet(memoEditorSheet({ memo, onCommit: commitMemo, onClose: closeSheet }))
  },
  deleteMemo,
  openSettings() {
    openSheet(
      settingsSheet({
        data: state.data,
        onExport: handleExport,
        onCopyExport: handleCopyExport,
        lastExport: lastExportAt(),
        onImportText: handleImportText,
        onTextImport: openTextImport,
        onClearAll: clearAll,
        onRestorePrev: restorePrevious,
        hasPrev: hasPreviousBackup(),
        onClose: closeSheet,
      }),
    )
  },
}

/* ---------------- 事项增删改 ---------------- */

function saveHabit(habit) {
  const exists = state.data.habits.some((h) => h.id === habit.id)
  state.data = {
    ...state.data,
    habits: exists
      ? state.data.habits.map((h) => (h.id === habit.id ? { ...h, ...habit } : h))
      : [...state.data.habits, { ...habit, sort: state.data.habits.length }],
  }
  persist()
  closeSheet()
  render()

}

function deleteHabit(id) {
  state.data = {
    ...state.data,
    habits: state.data.habits.filter((h) => h.id !== id),
    checkins: state.data.checkins.filter((c) => c.habitId !== id),
  }
  persist()
  closeSheet()
  render()

}

/* ---------------- 备忘 ---------------- */

function setMemos(memos) {
  state.data = { ...state.data, memos }
  persist()
  render()
}

function commitMemo(memo) {
  const isEmpty = !String(memo.title || '').trim() && !String(memo.content || '').trim()
  const exists = state.data.memos.some((m) => m.id === memo.id)

  if (isEmpty) {
    if (exists) setMemos(state.data.memos.filter((m) => m.id !== memo.id))
    return
  }

  setMemos(
    exists
      ? state.data.memos.map((m) => (m.id === memo.id ? { ...m, ...memo } : m))
      : [...state.data.memos, memo],
  )
}

function deleteMemo(memo) {
  const index = state.data.memos.findIndex((m) => m.id === memo.id)
  if (index < 0) return
  const removed = state.data.memos[index]
  const label = (removed.title || '').trim() || (removed.content || '').trim().split('\n')[0] || '备忘'

  setMemos(state.data.memos.filter((m) => m.id !== memo.id))
  closeSheet()

  showToast({
    emoji: '🗑️',
    text: `已删除「${label.slice(0, 14)}${label.length > 14 ? '…' : ''}」`,
    title: '5 秒内可以撤销',
    color: '#8E8E93',
    action: {
      label: '撤销',
      onClick: () => {
        const restored = [...state.data.memos]
        restored.splice(Math.min(index, restored.length), 0, removed)
        setMemos(restored)
        showToast({ emoji: '↩️', text: '已恢复。', title: '撤销成功', color: '#34C759' })
      },
    },
  })
}

function openTextImport() {
  openSheet(
    textImportSheet({
      onSubmit: (text) => {
        if (!text || !text.trim()) return
        handleImportText(text)
      },
      onClose: closeSheet,
    }),
  )
}

async function handleExport() {
  const result = await exportBackup(state.data)
  if (result === 'shared' || result === 'downloaded') {
    showToast({
      emoji: '💾',
      text: '备份已生成，记得存到「文件」App 或发给自己。',
      title: '导出成功',
      color: '#34C759',
    })
  } else if (result === 'cancelled') {
    // 用户主动取消，不打扰
  } else {
    showToast({
      emoji: '⚠️',
      text: '这台设备不能直接导出文件，请改用「复制备份文本」。',
      title: '导出失败',
      color: '#FF3B30',
      duration: 5000,
    })
  }
}

async function handleCopyExport() {
  const ok = await copyBackup(state.data)
  showToast(
    ok
      ? {
          emoji: '📋',
          text: '备份内容已复制，粘贴到备忘录或发给自己即可。',
          title: '已复制',
          color: '#34C759',
        }
      : {
          emoji: '⚠️',
          text: '复制失败，请长按选择「导出备份」重试。',
          title: '复制失败',
          color: '#FF3B30',
        },
  )
}

function restorePrevious() {
  const prev = loadPreviousBackup()
  if (!prev) {
    showToast({ emoji: '⚠️', text: '没有可恢复的备份。', title: '恢复失败', color: '#FF3B30' })
    return
  }
  state.data = prev
  persist()
  closeSheet()
  render()
  showToast({
    emoji: '⏪',
    text: `已恢复 ${prev.habits.length} 个事项、${prev.checkins.length} 条记录。`,
    title: '恢复成功',
    color: '#34C759',
  })
}

function clearAll() {
  state.data = createEmptyData()
  persist()
  closeSheet()
  render()
  showToast({ emoji: '🧹', text: '所有事项和记录已清空。', title: '已清空', color: '#8E8E93' })
}

function handleImportText(text) {
  if (text === null) {
    showToast({ emoji: '⚠️', text: '文件读取失败', title: '导入失败', color: '#FF3B30' })
    return
  }
  try {
    const parsed = parseBackup(text)
    state.data = parsed
    persist()
    closeSheet()
    render()

    showToast({
      emoji: '✅',
      text: `已恢复 ${parsed.habits.length} 个事项、${parsed.checkins.length} 条记录。`,
      title: '备份导入成功',
      color: '#34C759',
    })
  } catch (err) {
    showToast({
      emoji: '⚠️',
      text: err && err.message ? err.message : '这不是有效的备份文件',
      title: '导入失败',
      color: '#FF3B30',
    })
  }
}

/* ---------------- 渲染 ---------------- */

const TABS = [
  { key: 'today', label: '今日', name: 'today' },
  { key: 'stats', label: '进度', name: 'stats' },
  { key: 'memos', label: '备忘', name: 'note' },
]

function renderTabbar() {
  rootTabbar.replaceChildren(
    ...TABS.map((t) =>
      el(
        'button',
        {
          class: `tab${state.tab === t.key ? ' active' : ''}`,
          onclick: () => {
            if (state.tab === t.key) return
            state.tab = t.key
            render()

            window.scrollTo({ top: 0 })
          },
        },
        icon(t.name, 25),
        el('span', {}, t.label),
      ),
    ),
  )
}

function render() {
  const map = buildAmountMap(state.data.checkins)
  const ctx = {
    habits: state.data.habits,
    map,
    today,
    todayDate,
    flash: state.flash,
    calMonth: state.calMonth,
    memos: state.data.memos,
    actions,
  }

  const view =
    state.tab === 'today' ? todayView(ctx) : state.tab === 'stats' ? statsView(ctx) : memosView(ctx)

  if (state.tab !== state.lastTab) {
    view.classList.add('enter')
    state.lastTab = state.tab
  }

  rootPage.replaceChildren(view)
  renderTabbar()
}

render()

/* ---------------- IndexedDB 兜底恢复 ----------------
 * localStorage 被清空时，尝试从 IndexedDB 镜像里把数据找回来。
 */
if (!state.data.habits.length && !state.data.checkins.length && !state.data.memos.length) {
  mirrorLoad().then((restored) => {
    if (!restored) return
    const total =
      restored.habits.length + restored.checkins.length + restored.memos.length
    // 恢复期间用户已经开始用了就不覆盖
    if (total === 0) return
    if (state.data.habits.length || state.data.checkins.length || state.data.memos.length) return
    state.data = restored
    save(state.data)
    render()
    showToast({
      emoji: '🛟',
      text: `已从镜像恢复 ${restored.habits.length} 个事项、${restored.checkins.length} 条记录。`,
      title: '数据已找回',
      color: '#34C759',
      duration: 6000,
    })
  })
}

/* ---------------- 跨实例同步 ----------------
 * 每次保存都是「整份覆盖」。如果同时存在两个实例（主屏幕图标 + Safari 标签页），
 * 其中一个拿着旧数据，随便一次操作就会把新数据覆盖回旧数据。
 * 监听 storage / 回到前台时重新读取，避免这种覆盖。
 */
function syncFromStorage() {
  // 弹层打开时不同步，避免打断正在编辑的内容
  if (rootSheet.children.length > 0) return
  const fresh = load()
  if (!fresh) return
  if (JSON.stringify(fresh) === JSON.stringify(state.data)) return
  state.data = fresh
  render()
}

window.addEventListener('storage', (e) => {
  if (!e.key || e.key === 'habit-checkin:v1' || e.key === null) syncFromStorage()
})

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return
  syncFromStorage()
})

window.addEventListener('focus', syncFromStorage)

/* 向系统申请持久化存储，降低被回收的概率 */
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {})
}

/* Service Worker：只在 https 或 localhost 下生效，局域网 http 会自动跳过 */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}
