/**
 * Navigasi "kembali" yang selalu bekerja.
 *
 * router.back() diam-diam gagal kalau halaman dibuka langsung lewat URL
 * (deep link / refresh / tab baru) karena tidak ada entry history sebelumnya:
 * tombolnya kelihatan hidup tapi tidak terjadi apa-apa.
 *
 * useBack() mengembalikan ke entry history yang memang ada di dalam app,
 * dan kalau tidak ada, navigasi ke route induk (fallback).
 */
export function useBack(fallback: string = '/') {
  const router = useRouter()

  function goBack() {
    const state = typeof window === 'undefined'
      ? null
      : (window.history.state as { back?: string | null } | null)

    // history.state.back diisi vue-router saat navigasi in-app.
    const hasAppHistory = Boolean(state?.back) && window.history.length > 1
    if (hasAppHistory) {
      router.back()
      return
    }
    // Tidak ada history: langsung ke route induk.
    router.replace(fallback)
  }

  return { goBack }
}
