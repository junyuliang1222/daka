const KEY = 'habit-checkin:v1'
const PREV_KEY = 'habit-checkin:prev' // 删除类操作前的快照，用于误删恢复
const CORRUPT_KEY = 'habit-checkin:corrupt' // 解析失败时的原始内容留档

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

/* ---------------- 读写 ---------------- */

export function normalize(data) {
  const habits = (data.habits || []).map((h, i) => ({
    id: h.id ?? uid(),
    name: h.name ?? '未命名',
    emoji: h.emoji ?? '✅',
    color: h.color ?? '#0A84FF',
    type: h.type === 'count' ? 'count' : 'daily',
    dailyTarget: h.dailyTarget ?? 1,
    unit: h.unit ?? '次',
    totalTarget: h.totalTarget,
    encouragements: Array.isArray(h.encouragements) ? h.encouragements : [],
    milestones: Array.isArray(h.milestones) ? h.milestones : [],
    rewards: (Array.isArray(h.rewards) ? h.rewards : []).map((r) => ({
      id: r.id ?? uid(),
      title: r.title ?? '奖励',
      kind: r.kind === 'streak' ? 'streak' : 'total',
      threshold: Math.max(1, Number(r.threshold) || 1),
      claimedAt: r.claimedAt,
    })),
    createdAt: h.createdAt ?? new Date().toISOString(),
    archived: !!h.archived,
    sort: typeof h.sort === 'number' ? h.sort : i,
  }))

  const checkins = (data.checkins || [])
    .filter((c) => c && typeof c.habitId === 'string' && typeof c.date === 'string')
    .map((c) => ({
      habitId: c.habitId,
      date: c.date,
      amount: Number(c.amount) > 0 ? Number(c.amount) : 1,
      backfill: !!c.backfill,
      note: c.note,
      updatedAt: c.updatedAt ?? new Date().toISOString(),
    }))

  const memos = (Array.isArray(data.memos) ? data.memos : [])
    .filter((m) => m && typeof m === 'object')
    .map((m) => {
      const created = m.createdAt ?? new Date().toISOString()
      return {
        id: m.id ?? uid(),
        title: typeof m.title === 'string' ? m.title : '',
        content: typeof m.content === 'string' ? m.content : '',
        pinned: !!m.pinned,
        createdAt: created,
        updatedAt: m.updatedAt ?? created,
      }
    })

  habits.sort((a, b) => a.sort - b.sort)
  return { version: 2, habits, checkins, memos }
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    try {
      return normalize(JSON.parse(raw))
    } catch {
      // 内容坏了：原样留档，绝不用空数据把它覆盖掉
      try {
        localStorage.setItem(CORRUPT_KEY, raw)
      } catch {}
      return null
    }
  } catch {
    return null
  }
}

/* ---------------- IndexedDB 镜像 ----------------
 * localStorage 是同步的、作为主存储；这里再异步镜像一份到 IndexedDB。
 * 两者是不同类型的存储，某一个被系统清掉时，另一个还有机会存活。
 */

const IDB_NAME = 'habit-checkin'
const IDB_STORE = 'snapshot'

function idbOpen() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexedDB unavailable'))
      return
    }
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('blocked'))
  })
}

let dbPromise = null
function idbDb() {
  if (!dbPromise) {
    dbPromise = idbOpen().catch((err) => {
      dbPromise = null
      throw err
    })
  }
  return dbPromise
}

export async function mirrorSave(data) {
  try {
    const db = await idbDb()
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(JSON.stringify(data), 'latest')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    return true
  } catch {
    return false
  }
}

export async function mirrorLoad() {
  try {
    const db = await idbDb()
    const raw = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const req = tx.objectStore(IDB_STORE).get('latest')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    if (!raw) return null
    return normalize(JSON.parse(raw))
  } catch {
    return null
  }
}

export function save(data) {
  try {
    const prevRaw = localStorage.getItem(KEY)
    if (prevRaw) {
      // 只有「事项变少」这种破坏性变更才留快照，避免被日常打卡冲掉
      try {
        const prev = JSON.parse(prevRaw)
        const prevCount = Array.isArray(prev?.habits) ? prev.habits.length : 0
        if (prevCount > data.habits.length) {
          localStorage.setItem(PREV_KEY, prevRaw)
        }
      } catch {}
    }
    localStorage.setItem(KEY, JSON.stringify(data))
    mirrorSave(data)
    return true
  } catch {
    return false
  }
}

function readKey(key) {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return normalize(JSON.parse(raw))
  } catch {
    return null
  }
}

/** 是否存在「删除前」的快照 */
export function hasPreviousBackup() {
  try {
    return !!localStorage.getItem(PREV_KEY)
  } catch {
    return false
  }
}

export function loadPreviousBackup() {
  return readKey(PREV_KEY)
}

export function clearPreviousBackup() {
  try {
    localStorage.removeItem(PREV_KEY)
  } catch {}
}

/** 是否有解析失败被留档的数据 */
export function hasCorruptBackup() {
  try {
    return !!localStorage.getItem(CORRUPT_KEY)
  } catch {
    return false
  }
}

export function loadCorruptBackup() {
  return readKey(CORRUPT_KEY)
}

/* ---------------- 导入导出 ---------------- */

export function exportBackup(data) {
  const payload = { app: 'habit-checkin', exportedAt: new Date().toISOString(), ...data }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const d = new Date()
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate(),
  ).padStart(2, '0')}`
  a.href = url
  a.download = `打卡备份-${stamp}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function parseBackup(text) {
  const parsed = JSON.parse(text)
  if (!parsed || !Array.isArray(parsed.habits) || !Array.isArray(parsed.checkins)) {
    throw new Error('这不是有效的备份文件')
  }
  return normalize(parsed)
}

/* ---------------- 初始数据 ---------------- */

/** 全新安装时是空的，所有事项由用户自己添加 */
export function createEmptyData() {
  return { version: 2, habits: [], checkins: [], memos: [] }
}
