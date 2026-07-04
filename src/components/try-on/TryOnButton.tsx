'use client'
import type { Product, Variant } from '@/payload-types'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Sparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import { SelfieUpload } from './SelfieUpload'
import { AiTryOnReminder } from './AiTryOnReminder'
import { CurrentSelfieRow } from './CurrentSelfieRow'
import { TryOnResultViewer } from './TryOnResultViewer'
import { TryOnQuotaBadge, type TryOnQuota } from './TryOnQuotaBadge'
import { getColorChoices, type ColorChoice } from '@/lib/try-on/variant-display'
import { useAuth } from '@/providers/Auth'

type Phase = 'idle' | 'choose-color' | 'need-selfie' | 'generating' | 'done' | 'blocked' | 'error'

interface TryOnButtonProps {
  product: Product
  selectedVariant?: Variant | null
}

const POLL_INTERVAL = 2500
const POLL_MAX = 28 // ~70s

export function TryOnButton({ product, selectedVariant }: TryOnButtonProps) {
  const { status } = useAuth()
  const [visible, setVisible] = useState(false)
  const [reminder, setReminder] = useState('')
  const [hasSelfie, setHasSelfie] = useState(false)
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [resultUrl, setResultUrl] = useState<string | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(false)
  const [activeVariantId, setActiveVariantId] = useState<string | null>(null)
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null)
  const [hasConsented, setHasConsented] = useState(false)
  const [quota, setQuota] = useState<TryOnQuota | null>(null)
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingGenerateRef = useRef(false)
  const returnPhaseRef = useRef<Phase>('idle')

  const colorChoices = useMemo(() => getColorChoices(product), [product])

  useEffect(() => {
    let active = true
    fetch('/api/try-on/config', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => {
        if (!active) return
        if (j?.data?.pdpButtonEnabled) setVisible(true)
        setReminder(j?.data?.reminderText || '')
        setHasSelfie(Boolean(j?.data?.hasSelfie))
        setSelfieUrl(j?.data?.selfieUrl || null)
        setHasConsented(Boolean(j?.data?.hasConsented))
        setQuota(j?.data?.quota ?? null)
      })
      .catch(() => {})
    return () => {
      active = false
      if (pollRef.current) clearTimeout(pollRef.current)
    }
  }, [])

  const stopPolling = () => {
    if (pollRef.current) clearTimeout(pollRef.current)
    pollRef.current = null
  }

  const poll = (id: string, attempt = 0) => {
    pollRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/try-on/jobs/${id}`, { credentials: 'include' })
        const json = await res.json()
        const status = json?.data?.status
        if (json?.data?.quota) setQuota(json.data.quota)
        if (status === 'succeeded') {
          setResultUrl(json.data.resultUrl)
          setPhase('done')
          return
        }
        if (status === 'blocked') {
          setMessage('此商品可能不適合 AI 試衣(如泳裝等),已退還今日額度')
          setPhase('blocked')
          return
        }
        if (status === 'failed') {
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

  const startGenerate = async (variantId: string | null, force = false) => {
    setActiveVariantId(variantId)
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
          mode: 'single',
          items: [{ productId: String(product.id), variantId: variantId || undefined }],
          force, // 「再試一次」跳過快取
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        const code = json?.error?.code
        if (json?.data?.quota) setQuota(json.data.quota)
        if (code === 'NO_SELFIE') {
          setHasSelfie(false)
          setPhase('need-selfie')
          return
        }
        setMessage(json?.error?.message || '無法生成')
        setPhase(code === 'EXCLUDED_CATEGORY' || code === 'QUOTA_EXCEEDED' ? 'blocked' : 'error')
        return
      }
      if (json?.data?.quota) setQuota(json.data.quota)
      // 同步路徑:generate 已 await 完成,直接拿到結果
      if (json.data.status === 'succeeded' && json.data.resultUrl) {
        if (json.data.jobId) setJobId(json.data.jobId) // 存檔需要 jobId
        setResultUrl(json.data.resultUrl)
        setPhase('done')
        return
      }
      if (json.data.status === 'blocked') {
        setMessage('此商品可能不適合 AI 試衣(如泳裝等),已退還今日額度')
        setPhase('blocked')
        return
      }
      // 仍在 queued/processing(被並發守衛延後)→ 輪詢後援
      setJobId(json.data.jobId)
      poll(json.data.jobId)
    } catch (e) {
      setMessage((e as Error).message)
      setPhase('error')
    }
  }

  // 決定要不要先選色,然後進入 selfie/generate
  const proceed = (variantId: string | null) => {
    if (!hasSelfie) {
      setActiveVariantId(variantId)
      pendingGenerateRef.current = true
      returnPhaseRef.current = 'idle'
      setPhase('need-selfie')
      return
    }
    startGenerate(variantId)
  }

  const onClickButton = () => {
    // 會員硬限制:訪客先提示登入,不開生成流程
    if (status !== 'loggedIn') {
      toast.error('登入會員即可使用 AI 試穿')
      window.location.href = `/login?warning=${encodeURIComponent('請先登入會員以使用 AI 試穿')}`
      return
    }
    setOpen(true)
    setSaved(false)
    // 額度用完(非 admin)→ 開彈窗顯示提示,不進入生成
    if (quota && !quota.unlimited && quota.remaining <= 0) {
      setMessage('今日試穿次數已用完,明日 00:00 重置')
      setPhase('blocked')
      return
    }
    // 已在 PDP 選好色 → 直接用;單色或無色 → 直接用;多色未選 → 先選色
    if (selectedVariant?.id) {
      proceed(String(selectedVariant.id))
    } else if (colorChoices.length > 1) {
      setPhase('choose-color')
    } else {
      proceed(colorChoices[0]?.variantId ?? null)
    }
  }

  const onPickColor = (c: ColorChoice) => proceed(c.variantId)

  const onSelfieUploaded = (data: { mediaId: string; url: string }) => {
    setHasSelfie(true)
    setSelfieUrl(data.url)
    setHasConsented(true)
    if (pendingGenerateRef.current) {
      pendingGenerateRef.current = false
      startGenerate(activeVariantId)
    } else {
      setPhase(returnPhaseRef.current)
    }
  }

  // 手動更換照片(非生成觸發)→ 上傳後回到原狀態,不自動生成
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
    setOpen(v)
    if (!v) {
      stopPolling()
      setPhase('idle')
    }
  }

  if (!visible) return null

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={onClickButton}
        className="min-h-[44px] gap-1.5 border-[#C89B6D] text-[#C89B6D] hover:bg-[#FAF8F5]"
      >
        <Sparkles className="h-4 w-4" />
        AI 試穿
      </Button>

      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          className="flex w-full flex-col gap-4 bg-white px-4 sm:max-w-md"
          style={{
            paddingTop: 'max(1rem, env(safe-area-inset-top))',
            paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
          }}
        >
          <SheetHeader className="shrink-0">
            <div className="flex items-center justify-between gap-2">
              <SheetTitle className="font-display text-base">AI 試穿 — {product.title}</SheetTitle>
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

          {/* 只有這個 body 區捲動,標題列+關閉鈕固定可見(修手機看不到上半部) */}
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain">
          <AiTryOnReminder text={reminder} />

          {phase !== 'generating' && <TryOnQuotaBadge quota={quota} />}

          {hasSelfie && phase !== 'need-selfie' && phase !== 'generating' && (
            <CurrentSelfieRow selfieUrl={selfieUrl} onChange={onChangeSelfie} />
          )}

          {phase === 'choose-color' && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-[#5C5651]">請選擇顏色</p>
              <div className="grid grid-cols-3 gap-2">
                {colorChoices.map((c) => (
                  <button
                    key={c.variantId}
                    type="button"
                    onClick={() => onPickColor(c)}
                    className="flex min-h-[44px] flex-col items-center gap-1 rounded-lg border border-[#E8E4E0] p-2 hover:border-[#C89B6D]"
                  >
                    {c.thumbUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.thumbUrl} alt={c.label} className="h-16 w-16 rounded object-cover" />
                    ) : (
                      <div className="h-16 w-16 rounded bg-[#F0EDE9]" />
                    )}
                    <span className="text-[11px] text-[#5C5651]">{c.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {phase === 'need-selfie' && (
            <SelfieUpload onUploaded={onSelfieUploaded} defaultConsent={hasConsented} />
          )}

          {(phase === 'generating' || phase === 'done' || phase === 'blocked' || phase === 'error') && (
            <TryOnResultViewer
              phase={phase}
              resultUrl={resultUrl}
              message={message}
              saved={saved}
              onSave={save}
              onRetry={() => startGenerate(activeVariantId, phase === 'done')}
              onChangeColor={
                phase === 'done' && colorChoices.length > 1 ? () => setPhase('choose-color') : undefined
              }
            />
          )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
