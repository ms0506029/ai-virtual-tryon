'use client'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { X, Trash2, Sparkles } from 'lucide-react'
import { toast } from 'sonner'

import { useAuth } from '@/providers/Auth'
import { REGION_LABEL_ZH } from '@/lib/try-on/types'
import { useOutfitTray } from './OutfitTrayProvider'
import { SelfieUpload } from './SelfieUpload'
import { AiTryOnReminder } from './AiTryOnReminder'
import { CurrentSelfieRow } from './CurrentSelfieRow'
import { TryOnResultViewer } from './TryOnResultViewer'
import { TryOnQuotaBadge, type TryOnQuota } from './TryOnQuotaBadge'

type Phase = 'idle' | 'need-selfie' | 'generating' | 'done' | 'blocked' | 'error'

const POLL_INTERVAL = 2500
const POLL_MAX = 28

// 托盤顯示排序(後端 prompt 自行分層,這只是可讀性)
const REGION_RANK: Record<string, number> = {
  top: 0,
  outer: 1,
  bottom: 2,
  full: 3,
  feet: 4,
  head: 5,
  carried: 6,
}

export function OutfitTray() {
  const { items, count, isOpen, closeTray, remove, clear, maxItems } = useOutfitTray()
  const { status } = useAuth()

  const [phase, setPhase] = useState<Phase>('idle')
  const [reminder, setReminder] = useState('')
  const [resultUrl, setResultUrl] = useState<string | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(false)
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null)
  const [hasConsented, setHasConsented] = useState(false)
  const [quota, setQuota] = useState<TryOnQuota | null>(null)
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingGenerateRef = useRef(false)
  const returnPhaseRef = useRef<Phase>('idle')

  // 開啟時讀提醒文字 + 目前自拍 + 回到列表
  useEffect(() => {
    if (!isOpen) return
    setPhase('idle')
    fetch('/api/try-on/config', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => {
        setReminder(j?.data?.reminderText || '')
        setSelfieUrl(j?.data?.selfieUrl || null)
        setHasConsented(Boolean(j?.data?.hasConsented))
        setQuota(j?.data?.quota ?? null)
      })
      .catch(() => {})
  }, [isOpen])

  useEffect(() => () => { if (pollRef.current) clearTimeout(pollRef.current) }, [])

  const sortedItems = useMemo(
    () => [...items].sort((a, b) => (REGION_RANK[a.region ?? ''] ?? 9) - (REGION_RANK[b.region ?? ''] ?? 9)),
    [items],
  )

  // 同部位衝突 / 連身覆蓋 軟提示
  const conflictHint = useMemo(() => {
    const regions = items.map((i) => i.region).filter(Boolean) as string[]
    const dupRegion = ['top', 'bottom', 'full'].find((r) => regions.filter((x) => x === r).length >= 2)
    if (dupRegion) return '偵測到多件同部位單品,AI 可能只會穿上其中一件'
    if (regions.includes('full') && (regions.includes('top') || regions.includes('bottom')))
      return '連身單品可能會蓋過上下身單品'
    return null
  }, [items])

  const stopPolling = () => {
    if (pollRef.current) clearTimeout(pollRef.current)
    pollRef.current = null
  }

  const poll = (id: string, attempt = 0) => {
    pollRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/try-on/jobs/${id}`, { credentials: 'include' })
        const json = await res.json()
        const s = json?.data?.status
        if (json?.data?.quota) setQuota(json.data.quota)
        if (s === 'succeeded') {
          setResultUrl(json.data.resultUrl)
          setPhase('done')
          return
        }
        if (s === 'blocked') {
          setMessage('此搭配可能不適合 AI 試衣(如泳裝等),已退還今日額度')
          setPhase('blocked')
          return
        }
        if (s === 'failed') {
          setMessage('生成失敗,已退還今日額度,請稍後再試')
          setPhase('error')
          return
        }
        if (attempt >= POLL_MAX) {
          setMessage('生成時間較長,請稍後到「我的試衣間」查看')
          setPhase('error')
          return
        }
        poll(id, attempt + 1)
      } catch {
        poll(id, attempt + 1)
      }
    }, POLL_INTERVAL)
  }

  const startGenerate = async (force = false) => {
    if (items.length === 0) return
    setPhase('generating')
    setResultUrl(null)
    setSaved(false)
    setMessage('')
    try {
      const res = await fetch('/api/try-on/generate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'fittingroom',
          items: items.map((i) => ({ productId: i.productId, variantId: i.variantId ?? undefined })),
          force,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        const code = json?.error?.code
        if (json?.data?.quota) setQuota(json.data.quota)
        if (code === 'NO_SELFIE') {
          pendingGenerateRef.current = true
          returnPhaseRef.current = 'idle'
          setPhase('need-selfie')
          return
        }
        setMessage(json?.error?.message || '無法生成')
        setPhase(code === 'EXCLUDED_CATEGORY' || code === 'QUOTA_EXCEEDED' ? 'blocked' : 'error')
        return
      }
      if (json?.data?.quota) setQuota(json.data.quota)
      if (json.data.status === 'succeeded' && json.data.resultUrl) {
        if (json.data.jobId) setJobId(json.data.jobId)
        setResultUrl(json.data.resultUrl)
        setPhase('done')
        return
      }
      if (json.data.status === 'blocked') {
        setMessage('此搭配可能不適合 AI 試衣(如泳裝等),已退還今日額度')
        setPhase('blocked')
        return
      }
      setJobId(json.data.jobId)
      poll(json.data.jobId)
    } catch (e) {
      setMessage((e as Error).message)
      setPhase('error')
    }
  }

  const exhausted = Boolean(quota && !quota.unlimited && quota.remaining <= 0)

  const onTryOn = () => {
    if (status !== 'loggedIn') {
      toast.error('請先登入才能試穿')
      return
    }
    if (exhausted) {
      setMessage('今日試穿次數已用完,明日 00:00 重置')
      setPhase('blocked')
      return
    }
    startGenerate(false)
  }

  const onSelfieUploaded = (data: { mediaId: string; url: string }) => {
    setSelfieUrl(data.url)
    setHasConsented(true)
    if (pendingGenerateRef.current) {
      pendingGenerateRef.current = false
      startGenerate(false)
    } else {
      setPhase(returnPhaseRef.current)
    }
  }

  const onChangeSelfie = () => {
    pendingGenerateRef.current = false
    returnPhaseRef.current = phase
    setPhase('need-selfie')
  }

  const save = async () => {
    if (!jobId) {
      toast.error('無法儲存,請重新生成一次')
      return
    }
    try {
      const res = await fetch(`/api/try-on/jobs/${jobId}/save`, { method: 'POST', credentials: 'include' })
      if (!res.ok) throw new Error()
      toast.success('已存到我的試衣間')
      setSaved(true)
    } catch {
      toast.error('儲存失敗')
    }
  }

  const onOpenChange = (v: boolean) => {
    if (!v) {
      stopPolling()
      closeTray()
    }
  }

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        className="flex w-full flex-col gap-4 bg-white px-4 sm:max-w-md"
        style={{
          paddingTop: 'max(1rem, env(safe-area-inset-top))',
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        }}
      >
        <SheetHeader className="shrink-0">
          <div className="flex items-center justify-between gap-2">
            <SheetTitle className="font-display text-base">搭配試穿（{count} 件）</SheetTitle>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="關閉"
              className="flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-[#E8E4E0] px-3 text-sm text-[#5C5651] hover:bg-[#FAF8F5]"
            >
              <X className="h-4 w-4" /> 關閉
            </button>
          </div>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain">
          <AiTryOnReminder text={reminder} />

          {phase !== 'generating' && <TryOnQuotaBadge quota={quota} />}

          {selfieUrl && phase !== 'need-selfie' && phase !== 'generating' && (
            <CurrentSelfieRow selfieUrl={selfieUrl} onChange={onChangeSelfie} />
          )}

          {phase === 'idle' && (
            <>
              {count === 0 ? (
                <div className="rounded-lg border border-dashed border-[#E8E4E0] py-12 text-center text-sm text-[#8294A5]">
                  還沒有加入單品。到商品頁點「加入搭配」開始組合一套吧。
                </div>
              ) : (
                <>
                  <ul className="flex flex-col gap-2">
                    {sortedItems.map((item) => (
                      <li
                        key={`${item.productId}::${item.variantId ?? ''}`}
                        className="flex items-center gap-3 rounded-lg border border-[#F0EDE9] p-2"
                      >
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded bg-[#F0EDE9]">
                          {item.thumbUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.thumbUrl} alt={item.title} className="h-full w-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm text-[#2D2926]">{item.title}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {item.region && (
                              <span className="rounded-full bg-[#F0EDE9] px-2 py-0.5 text-[11px] text-[#5C5651]">
                                {REGION_LABEL_ZH[item.region]}
                              </span>
                            )}
                            {item.colorLabel && (
                              <span className="text-[11px] text-[#8294A5]">{item.colorLabel}</span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => remove(item.productId, item.variantId)}
                          aria-label="移除"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#8294A5] hover:bg-[#FAF8F5]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>

                  {conflictHint && (
                    <p className="rounded-lg bg-[#FBF3E8] px-3 py-2 text-xs text-[#9A6A2F]">{conflictHint}</p>
                  )}

                  <button type="button" onClick={clear} className="self-start text-xs text-[#8294A5] underline">
                    清空搭配
                  </button>

                  <Button onClick={onTryOn} disabled={exhausted} className="min-h-[48px] w-full gap-1.5">
                    <Sparkles className="h-4 w-4" />
                    {exhausted ? '今日次數已用完' : `試穿整套（${count} 件）`}
                  </Button>
                  {count >= maxItems && (
                    <p className="text-center text-[11px] text-[#8294A5]">搭配已滿(最多 {maxItems} 件)</p>
                  )}
                </>
              )}
            </>
          )}

          {phase === 'need-selfie' && (
            <SelfieUpload onUploaded={onSelfieUploaded} defaultConsent={hasConsented} />
          )}

          {(phase === 'generating' || phase === 'done' || phase === 'blocked' || phase === 'error') && (
            <>
              <TryOnResultViewer
                phase={phase}
                resultUrl={resultUrl}
                message={message}
                saved={saved}
                onSave={save}
                onRetry={() => startGenerate(phase === 'done')}
              />
              {phase !== 'generating' && (
                <button
                  type="button"
                  onClick={() => setPhase('idle')}
                  className="self-center text-xs text-[#C89B6D] underline"
                >
                  返回搭配
                </button>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
