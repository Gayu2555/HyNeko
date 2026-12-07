import { defineEventHandler } from 'h3'
import { isDbReady } from '~~/packages/st-core/src/db.js'
import { isObjectStoreReady } from '~~/packages/st-core/src/object-store.js'

export default defineEventHandler(() => ({
  pkgVersion: 'yume-rewrite',
  source: 'nitro',
  db: isDbReady(),
  objectStore: isObjectStoreReady(),
}))
