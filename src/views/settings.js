import { el, icon } from '../dom.js'
import { formatRelative } from '../lib/date.js'

export function settingsSheet({
  data,
  onExport,
  onCopyExport,
  lastExport,
  onImportText,
  onTextImport,
  onClearAll,
  onRestorePrev,
  hasPrev,
  onClose,
}) {
  const backdrop = el('div', { class: 'sheet-backdrop' })
  const sheet = el('div', { class: 'sheet' })
  backdrop.appendChild(sheet)
  backdrop.addEventListener('click', onClose)
  sheet.addEventListener('click', (e) => e.stopPropagation())

  sheet.appendChild(el('div', { class: 'sheet-grabber' }))
  sheet.appendChild(
    el(
      'div',
      { class: 'sheet-head' },
      el('button', { class: 'text-btn muted', onclick: onClose }, '关闭'),
      el('h2', {}, '设置'),
      el('span', { style: { width: '34px' } }),
    ),
  )

  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', class: 'hidden-input' })
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0]
    if (!file) return
    try {
      const text = await file.text()
      onImportText(text)
    } catch {
      onImportText(null)
    } finally {
      e.target.value = ''
    }
  })
  sheet.appendChild(fileInput)

  sheet.appendChild(el('div', { class: 'section-title', style: { marginTop: '0' } }, '数据备份'))

  const rowBtn = (emoji, title, sub, onclick) =>
    el(
      'button',
      { class: 'row tappable', onclick },
      el('div', { class: 'tile', style: { background: 'var(--fill-4)' } }, emoji),
      el(
        'div',
        { class: 'row-main' },
        el('div', { class: 'row-title' }, title),
        el('div', { class: 'row-sub' }, sub),
      ),
      el('span', { style: { color: 'var(--label-3)', display: 'inline-flex' } }, icon('chevron', 16)),
    )

  const list = el('div', { class: 'list' })
  list.appendChild(
    rowBtn(
      '⬇️',
      '导出备份',
      `当前 ${data.habits.length} 个事项 · ${data.checkins.length} 条记录 · ${(data.memos || []).length} 条备忘`,
      () => onExport(),
    ),
  )
  list.appendChild(
    rowBtn('📋', '复制备份文本', '分享和下载都用不了时，复制后粘贴保存', () => onCopyExport()),
  )
  list.appendChild(
    rowBtn('📝', '从文本恢复', '把之前复制的备份文本粘贴回来', () => onTextImport()),
  )
  list.appendChild(rowBtn('⬆️', '从备份恢复', '会覆盖当前所有数据，请先导出', () => fileInput.click()))
  sheet.appendChild(list)

  sheet.appendChild(el('div', { class: 'section-title' }, '危险操作'))
  sheet.appendChild(
    el(
      'div',
      { class: 'list' },
      el(
        'button',
        {
          class: 'row tappable',
          onclick: () => {
            const ok = confirm(
              `确定要清空所有数据吗？\n\n将删除 ${data.habits.length} 个事项、${data.checkins.length} 条打卡记录、${(data.memos || []).length} 条备忘，且无法恢复。`,
            )
            if (ok) onClearAll()
          },
        },
        el('div', { class: 'tile', style: { background: 'var(--fill-4)' } }, '🗑️'),
        el(
          'div',
          { class: 'row-main' },
          el('div', { class: 'row-title', style: { color: 'var(--red)' } }, '清空所有数据'),
          el('div', { class: 'row-sub' }, '删除全部事项与打卡记录，不可恢复'),
        ),
      ),
    ),
  )

  if (hasPrev) {
    sheet.appendChild(el('div', { class: 'section-title' }, '恢复'))
    sheet.appendChild(
      el(
        'div',
        { class: 'list' },
        el(
          'button',
          {
            class: 'row tappable',
            onclick: () => {
              if (confirm('恢复上一次删除前的数据？当前的记录会被覆盖。')) onRestorePrev()
            },
          },
          el('div', { class: 'tile', style: { background: 'var(--fill-4)' } }, '⏪'),
          el(
            'div',
            { class: 'row-main' },
            el('div', { class: 'row-title' }, '恢复上一次删除前的数据'),
            el('div', { class: 'row-sub' }, '事项被删光或误清空时用这个找回'),
          ),
        ),
      ),
    )
  }

  sheet.appendChild(el('div', { class: 'section-title' }, '数据体检'))

  const health = el('div', { class: 'card' })
  const healthBody = el('div', { class: 'note' }, '检测中…')
  health.appendChild(healthBody)
  sheet.appendChild(health)

  ;(async () => {
    const lines = []
    lines.push(`事项 ${data.habits.length} · 记录 ${data.checkins.length} · 备忘 ${(data.memos || []).length}`)
    lines.push(`存储键：${(localStorage.getItem('habit-checkin:v1') || '').length} 字符`)
    lines.push(`删除前快照：${localStorage.getItem('habit-checkin:prev') ? '有' : '无'}`)
    lines.push(`上次备份：${lastExport ? formatRelative(lastExport) : '从未备份过'}`)

    // 写入自检：直接回答「这台设备能不能存数据」
    try {
      localStorage.setItem('__probe__', '1')
      const back = localStorage.getItem('__probe__')
      localStorage.removeItem('__probe__')
      lines.push(`写入自检：${back === '1' ? '✅ 可写' : '⚠️ 写进去读不回来'}`)
    } catch (err) {
      lines.push(`写入自检：❌ 不可写（${(err && err.name) || '未知错误'}）`)
    }

    lines.push(`运行模式：${navigator.standalone ? '主屏幕 App' : '浏览器标签页'}`)

    try {
      const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null
      lines.push(
        `持久化存储：${
          persisted === true ? '已开启' : persisted === false ? '未开启（可能被清理）' : '不支持'
        }`,
      )
    } catch {}

    // IndexedDB 镜像是否可用
    try {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('__probe_db__', 1)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
        setTimeout(() => reject(new Error('timeout')), 1500)
      })
      db.close()
      indexedDB.deleteDatabase('__probe_db__')
      lines.push('镜像存储：✅ 可用')
    } catch {
      lines.push('镜像存储：❌ 不可用')
    }

    try {
      const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null
      if (est && est.usage) lines.push(`占用空间：${(est.usage / 1024).toFixed(1)} KB`)
    } catch {}

    lines.push(`当前地址：${location.host}${location.pathname}`)
    healthBody.replaceChildren(...lines.map((t) => el('div', { style: { marginBottom: '3px' } }, t)))
  })()

  sheet.appendChild(el('div', { class: 'section-title' }, '关于数据'))
  sheet.appendChild(
    el(
      'div',
      { class: 'card' },
      el(
        'div',
        { class: 'note' },
        '所有打卡记录只存在这台手机里，不会上传到任何服务器。',
        el('br', {}),
        '建议每隔一段时间导出一份备份，存到「文件」App 或发给自己，防止系统清理网页数据。',

      ),
    ),
  )

  sheet.appendChild(el('div', { class: 'footer-space' }))
  sheet.appendChild(el('div', { class: 'footer-space' }))

  return backdrop
}

/** 粘贴备份文本进行恢复 */
export function textImportSheet({ onSubmit, onClose }) {
  const backdrop = el('div', { class: 'sheet-backdrop' })
  const sheet = el('div', { class: 'sheet' })
  backdrop.appendChild(sheet)
  backdrop.addEventListener('click', onClose)
  sheet.addEventListener('click', (e) => e.stopPropagation())

  sheet.appendChild(el('div', { class: 'sheet-grabber' }))
  sheet.appendChild(
    el(
      'div',
      { class: 'sheet-head' },
      el('button', { class: 'text-btn muted', onclick: onClose }, '取消'),
      el('h2', {}, '从文本恢复'),
      el('span', { style: { width: '34px' } }),
    ),
  )

  const area = el('textarea', {
    class: 'field',
    rows: '10',
    placeholder: '把之前复制的备份内容粘贴到这里…',
    style: { fontFamily: 'ui-monospace, monospace', fontSize: '12px', minHeight: '180px' },
  })
  sheet.appendChild(area)
  sheet.appendChild(
    el(
      'div',
      { class: 'note', style: { padding: '10px 2px 0' } },
      '恢复会覆盖当前所有数据。',
    ),
  )
  sheet.appendChild(
    el(
      'button',
      {
        class: 'btn-primary',
        style: { marginTop: '12px' },
        onclick: () => onSubmit(area.value),
      },
      '恢复',
    ),
  )
  sheet.appendChild(el('div', { class: 'footer-space' }))
  return backdrop
}
