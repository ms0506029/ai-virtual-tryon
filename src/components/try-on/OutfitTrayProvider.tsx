'use client'
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

import type { GarmentRegion } from '@/lib/try-on/types'
import { OutfitTray } from './OutfitTray'
import { OutfitTrayTrigger } from './OutfitTrayTrigger'

export type OutfitTrayItem = {
  productId: string
  variantId: string | null
  title: string
  slug: string
  colorLabel?: string
  thumbUrl?: string
  region?: GarmentRegion
  garmentLabel?: string
  addedAt: number
}

const STORAGE_KEY = 'tmj.outfitTray.v1'
const HARD_MAX = 8

type AddResult = { ok: boolean; reason?: 'duplicate' | 'full' }

interface OutfitTrayContextValue {
  items: OutfitTrayItem[]
  count: number
  isOpen: boolean
  enabled: boolean
  maxItems: number
  add: (item: OutfitTrayItem) => AddResult
  remove: (productId: string, variantId: string | null) => void
  clear: () => void
  has: (productId: string, variantId: string | null) => boolean
  openTray: () => void
  closeTray: () => void
}

const keyOf = (p: string, v: string | null) => `${p}::${v ?? ''}`

const Ctx = createContext<OutfitTrayContextValue | null>(null)

const EMPTY_TRAY: OutfitTrayContextValue = {
  items: [],
  count: 0,
  isOpen: false,
  enabled: false,
  maxItems: HARD_MAX,
  add: () => ({ ok: false }),
  remove: () => {},
  clear: () => {},
  has: () => false,
  openTray: () => {},
  closeTray: () => {},
}

export function useOutfitTray(): OutfitTrayContextValue {
  // 降級安全:外部消費者(如外部の浮動ウィジェット)即使在 provider 外也不崩潰
  return useContext(Ctx) ?? EMPTY_TRAY
}

export function OutfitTrayProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<OutfitTrayItem[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [maxItems, setMaxItems] = useState(HARD_MAX)
  const hydrated = useRef(false)
  const pathname = usePathname()

  // 一次性 hydrate localStorage(mount 後,避免 SSR mismatch)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) setItems(parsed)
      }
    } catch {
      /* 無痕模式/壞 JSON → 空托盤 */
    }
    hydrated.current = true
  }, [])

  // items 變動即持久化
  useEffect(() => {
    if (!hydrated.current) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      /* 忽略 */
    }
  }, [items])

  // 讀 feature flag + maxItemsPerLook
  useEffect(() => {
    let active = true
    fetch('/api/try-on/config', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => {
        if (!active) return
        setEnabled(Boolean(j?.data?.pdpButtonEnabled))
        const m = Number(j?.data?.maxItemsPerLook)
        if (m > 0) setMaxItems(Math.min(m, HARD_MAX))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  // 路由變更關閉托盤(同 CartDrawerProvider)
  useEffect(() => {
    setIsOpen(false)
  }, [pathname])

  const has = useCallback(
    (p: string, v: string | null) => items.some((i) => keyOf(i.productId, i.variantId) === keyOf(p, v)),
    [items],
  )

  const add = useCallback(
    (item: OutfitTrayItem): AddResult => {
      const k = keyOf(item.productId, item.variantId)
      if (items.some((i) => keyOf(i.productId, i.variantId) === k)) return { ok: false, reason: 'duplicate' }
      if (items.length >= maxItems) return { ok: false, reason: 'full' }
      setItems((prev) => {
        if (prev.some((i) => keyOf(i.productId, i.variantId) === k)) return prev
        if (prev.length >= maxItems) return prev
        return [...prev, item]
      })
      return { ok: true }
    },
    [items, maxItems],
  )

  const remove = useCallback((p: string, v: string | null) => {
    const k = keyOf(p, v)
    setItems((prev) => prev.filter((i) => keyOf(i.productId, i.variantId) !== k))
  }, [])

  const clear = useCallback(() => setItems([]), [])
  const openTray = useCallback(() => setIsOpen(true), [])
  const closeTray = useCallback(() => setIsOpen(false), [])

  return (
    <Ctx.Provider
      value={{ items, count: items.length, isOpen, enabled, maxItems, add, remove, clear, has, openTray, closeTray }}
    >
      {children}
      <OutfitTray />
      <OutfitTrayTrigger />
    </Ctx.Provider>
  )
}
