import { el, icon } from '../dom.js'
import { formatRelative } from '../lib/date.js'

const SWIPE_W = 84 // 左滑露出的删除区宽度
const OPEN_THRESHOLD = SWIPE_W / 2

/** 当前展开的那一条，保证同时只有一条是打开的 */
let closeCurrent = null

function sortMemos(memos) {
  return [...memos].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  })
}

/** 标题为空时用正文首行顶上 */
function displayParts(memo) {
  const content = (memo.content || '').trim()
  const lines = content ? content.split('\n') : []
  const title = (memo.title || '').trim()
  if (title) return { title, preview: content.replace(/\n+/g, ' ') }
  const first = (lines[0] || '').trim()
  return { title: first, preview: lines.slice(1).join(' ').trim() }
}

function attachSwipe(row, onTap) {
  let offset = 0
  let startX = 0
  let startY = 0
  let base = 0
  let axis = null
  let moved = false
  let down = false

  const apply = (x, animate) => {
    offset = Math.max(-SWIPE_W, Math.min(0, x))
    row.style.transition = animate ? 'transform .26s cubic-bezier(.22,1,.36,1)' : 'none'
    row.style.transform = `translateX(${offset}px)`
  }

  const close = () => {
    apply(0, true)
    if (closeCurrent === close) closeCurrent = null
  }

  const openFully = () => {
    if (closeCurrent && closeCurrent !== close) closeCurrent()
    apply(-SWIPE_W, true)
    closeCurrent = close
  }

  const cleanup = () => {
    down = false
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
  }

  function onMove(e) {
    if (!down) return
    const dx = e.clientX - startX
    const dy = e.clientY - startY

    if (axis === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      moved = true
      // 判定为竖向滚动就彻底放手，交给浏览器
      if (axis === 'y') {
        cleanup()
        return
      }
      if (closeCurrent && closeCurrent !== close) closeCurrent()
    }
    if (axis !== 'x') return
    if (e.cancelable) e.preventDefault()
    apply(base + dx, false)
  }

  function onUp() {
    if (!down) return
    if (axis === 'x') {
      if (offset < -OPEN_THRESHOLD) openFully()
      else close()
    } else if (!moved) {
      // 纯点击
      if (offset <= -SWIPE_W + 1) close()
      else {
        if (closeCurrent && closeCurrent !== close) closeCurrent()
        onTap()
      }
    }
    cleanup()
  }

  function onCancel() {
    if (axis === 'x') {
      if (offset < -OPEN_THRESHOLD) openFully()
      else close()
    }
    cleanup()
  }

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    down = true
    moved = false
    axis = null
    startX = e.clientX
    startY = e.clientY
    base = offset
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  row.addEventListener('pointerdown', onDown)
  row.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onTap()
    }
  })

  return { close, element: row }
}

function memoItem(memo, actions) {
  const { title, preview } = displayParts(memo)
  const time = formatRelative(memo.updatedAt || memo.createdAt)

  const item = el('div', { class: 'memo-item' })

  const delBtn = el(
    'button',
    {
      class: 'memo-del',
      'aria-label': '删除备忘',
      onclick: (e) => {
        e.stopPropagation()
        actions.deleteMemo(memo)
      },
    },
    '删除',
  )

  const row = el(
    'div',
    { class: 'memo-row', role: 'button', tabindex: '0' },
    el(
      'div',
      { class: 'memo-main' },
      el(
        'div',
        { class: 'memo-title' },
        memo.pinned ? el('span', { class: 'memo-pin-mark' }, icon('pin', 12)) : null,
        title || '未命名备忘',
      ),
      preview ? el('div', { class: 'memo-preview' }, preview) : null,
      el('div', { class: 'memo-time' }, time),
    ),
  )

  item.appendChild(delBtn)
  item.appendChild(row)

  attachSwipe(row, () => actions.openMemo(memo))
  return item
}

export function memosView(ctx) {
  const { memos, actions } = ctx
  closeCurrent = null

  const sorted = sortMemos(memos)

  const page = el(
    'div',
    { class: 'page' },
    el(
      'div',
      { class: 'head' },
      el('div', {}, el('p', { class: 'subtitle' }, '随手记'), el('h1', { class: 'large-title' }, '备忘')),
      el(
        'div',
        { class: 'head-actions' },
        el(
          'button',
          { class: 'icon-btn', 'aria-label': '新建备忘', onclick: actions.openNewMemo },
          icon('plus', 19),
        ),
      ),
    ),
  )

  if (sorted.length === 0) {
    page.appendChild(
      el(
        'div',
        { class: 'card', style: { marginTop: '16px' } },
        el(
          'div',
          { class: 'empty' },
          el('div', { class: 'big' }, '📝'),
          '还没有备忘',
          el('div', { class: 'hintline' }, '点右上角的 + 写第一条'),
        ),
      ),
    )
    return page
  }

  page.appendChild(
    el(
      'div',
      { class: 'section-title' },
      '全部',
      el('span', { class: 'count' }, String(sorted.length)),
      el('span', { class: 'hint-right' }, '左滑可删除'),
    ),
  )

  const list = el('div', { class: 'list memo-list' })
  for (const memo of sorted) list.appendChild(memoItem(memo, actions))
  page.appendChild(list)

  page.appendChild(el('div', { class: 'footer-space' }))
  return page
}
