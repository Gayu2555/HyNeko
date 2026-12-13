// Route guard: halaman dengan meta.auth = true wajib login bila
// deployment mewajibkan auth (YUME_REQUIRE_AUTH / token statis).
// Di mode lokal tanpa-auth (default pengembangan), guard tidak pernah
// memblokir — aplikasi tetap jalan tanpa login seperti sebelumnya.
// Redirect membawa ?next= agar setelah login pengguna kembali ke tujuan.
export default defineNuxtRouteMiddleware(async (to) => {
  if (!to.meta.auth) return

  // Halaman auth sendiri tidak pernah diblokir (cegah loop).
  if (to.path === '/login' || to.path === '/register') return

  import.meta.client
  const { account, ensureChecked } = useAuth()
  const current = await ensureChecked()
  void account

  // Mode tanpa-auth: /api/auth/me melaporkan authRequired=false dan
  // tidak ada akun — biarkan lewat (data user 'default' di server).
  const { fetchMe } = useApi()
  let authRequired = false
  try {
    const me = await fetchMe()
    authRequired = Boolean((me as any)?.authRequired)
  } catch { /* abaikan: anggap tidak wajib */ }

  if (!authRequired) return
  if (current) return
  return navigateTo({ path: '/login', query: { next: to.fullPath } })
})
