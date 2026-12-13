// State login global. Sesi disimpan di cookie HttpOnly, jadi klien hanya perlu
// tahu SIAPA yang login, bukan menyimpan tokennya.
export interface AuthAccount {
  id: string
  email: string
  username: string
  birth_date: string
}

export function useAuth() {
  const account = useState<AuthAccount | null>('auth-account', () => null)
  const checked = useState<boolean>('auth-checked', () => false)
  /** True bila deployment mewajibkan login (server: YUME_REQUIRE_AUTH / token statis). */
  const authRequired = useState<boolean>('auth-required', () => false)

  /** Cek sesi sekali; aman dipanggil berulang. */
  async function refresh() {
    const { fetchMe } = useApi()
    try {
      const result = await fetchMe()
      account.value = result?.user ?? null
      authRequired.value = Boolean((result as any)?.authRequired)
    } catch {
      account.value = null
    } finally {
      checked.value = true
    }
    return account.value
  }

  async function ensureChecked() {
    if (!checked.value) await refresh()
    return account.value
  }

  async function login(email: string, password: string) {
    const { loginAccount } = useApi()
    const result = await loginAccount(email, password)
    account.value = result.user
    checked.value = true
    return result.user
  }

  async function register(input: { email: string; username: string; password: string; birthDate: string }) {
    const { registerAccount } = useApi()
    const result = await registerAccount(input)
    account.value = result.user
    checked.value = true
    return result
  }

  async function logout() {
    const { logoutAccount } = useApi()
    await logoutAccount().catch(() => {})
    account.value = null
  }

  return { account, checked, authRequired, refresh, ensureChecked, login, register, logout }
}
