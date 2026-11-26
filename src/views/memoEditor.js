import { el, icon } from '../dom.js'
import { formatRelative } from '../lib/date.js'

/**
 * 备忘编辑弹层
 * @param memo      备忘草稿（新建时由调用方生成 id）
 * @param onCommit  (memo) => void  自动保存回调
 * @param onClose   () => void
 */
export function memoEditorSheet({ memo, onCommit, onClose }) {
  const draft = { ...memo }
  let timer = null
  let dirty = false

  const commit = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (!dirty) return
    dirty = false
    draft.updatedAt = new Date().toISOString()
    onCommit({ ...draft })
  }

  const schedule = () => {
    dirty = true
    if (timer) clearTimeout(timer)
    timer = setTimeout(commit, 600)
  }

  const finish = () => {
    commit()
    onClose()
  }

  const backdrop = el('div', { class: 'sheet-backdrop' })
  const sheet = el('div', { class: 'sheet memo-sheet' })
  backdrop.appendChild(sheet)
  backdrop.addEventListener('click', finish)
  sheet.addEventListener('click', (e) => e.stopPropagation())

  sheet.appendChild(el('div', { class: 'sheet-grabber' }))

  /* ---- 顶部：置顶 / 标题 / 完成 ---- */
  const pinBtn = el(
    'button',
    { class: `text-btn pin-btn${draft.pinned ? ' on' : ''}` },
    icon('pin', 16),
    el('span', {}, '置顶'),
  )
  pinBtn.addEventListener('click', () => {
    draft.pinned = !draft.pinned
    pinBtn.classList.toggle('on', draft.pinned)
    dirty = true
    commit()
  })

  sheet.appendChild(
    el(
      'div',
      { class: 'sheet-head memo-head' },
      pinBtn,
      el('h2', {}, '备忘'),
      el('button', { class: 'text-btn strong', onclick: finish }, '完成'),
    ),
  )

  /* ---- 标题 ---- */
  const titleInput = el('input', {
    class: 'memo-input-title',
    value: memo.title || '',
    placeholder: '标题',
    maxlength: '80',
    autocomplete: 'off',
    oninput: (e) => {
      draft.title = e.target.value
      schedule()
    },
  })
  sheet.appendChild(titleInput)

  /* ---- 正文 ---- */
  const contentArea = el(
    'textarea',
    {
      class: 'memo-input-content',
      placeholder: '写点什么…',
      rows: '8',
      spellcheck: 'false',
      oninput: (e) => {
        draft.content = e.target.value
        grow()
        schedule()
      },
    },
    memo.content || '',
  )
  sheet.appendChild(contentArea)

  const grow = () => {
    contentArea.style.height = 'auto'
    contentArea.style.height = `${Math.min(contentArea.scrollHeight, 520)}px`
  }

  sheet.appendChild(
    el('div', { class: 'memo-foot' }, `自动保存 · 最后修改 ${formatRelative(draft.updatedAt)}`),
  )

  // 打开时把光标放到合适的位置
  requestAnimationFrame(() => {
    grow()
    if (!memo.title && !memo.content) titleInput.focus()
    else {
      contentArea.focus()
      contentArea.setSelectionRange(contentArea.value.length, contentArea.value.length)
      grow()
    }
  })

  return backdrop
}
