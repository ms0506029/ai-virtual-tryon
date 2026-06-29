/**
 * 虛擬試穿 — Feature flag + admin bypass(複製 style-wall/feature-flag 模式)
 *
 * 3 級可見度:
 *   1. 全關:tryOn.enabled = false → 所有顧客看不到
 *   2. 僅 admin:enabled = false 但使用者為 admin/super-admin → 內測預覽
 *   3. 全開:tryOn.enabled = true → 正式上線
 */
import 'server-only'
import { headers as getHeaders } from 'next/headers.js'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

async function getTryOnFlags() {
  try {
    const payload = await getPayload({ config: configPromise })
    const settings: any = await payload.findGlobal({ slug: 'siteSettings', depth: 0 })
    return {
      enabled: Boolean(settings?.tryOn?.enabled),
      pdpButtonEnabled: Boolean(settings?.tryOn?.pdpButtonEnabled),
    }
  } catch {
    return { enabled: false, pdpButtonEnabled: false }
  }
}

async function isAdmin(): Promise<boolean> {
  try {
    const headers = await getHeaders()
    const payload = await getPayload({ config: configPromise })
    const { user } = await payload.auth({ headers })
    if (!user) return false
    const roles = (user as any).roles || []
    return roles.includes('admin') || roles.includes('super-admin')
  } catch {
    return false
  }
}

/** 試穿功能是否可見(含 admin bypass) */
export async function isTryOnVisible(opts?: { skipAdminBypass?: boolean }): Promise<boolean> {
  const { enabled } = await getTryOnFlags()
  if (enabled) return true
  if (opts?.skipAdminBypass) return false
  return isAdmin()
}

/** PDP 試穿按鈕是否顯示(需 enabled 或 admin,且 pdpButtonEnabled) */
export async function isTryOnPdpButtonVisible(): Promise<boolean> {
  const { enabled, pdpButtonEnabled } = await getTryOnFlags()
  if (!pdpButtonEnabled) return false
  if (enabled) return true
  return isAdmin()
}
