import { initDb, isDbReady } from '~~/packages/st-core/src/db.js'
import { initObjectStore } from '~~/packages/st-core/src/object-store.js'

export default defineNitroPlugin(async () => {
  let db = await initDb()
  const objectStore = await initObjectStore()
  console.log(`[nitro] siap (db=${db}, objectStore=${objectStore})`)

  if (!db) {
    const timer = setInterval(async () => {
      if (isDbReady()) {
        clearInterval(timer)
        return
      }
      try {
        db = await initDb()
        if (db) {
          clearInterval(timer)
          console.log('[nitro] PostgreSQL tersambung ulang')
        }
      } catch { /* coba lagi */ }
    }, 15000)
    if (typeof timer.unref === 'function') timer.unref()
  }
})
