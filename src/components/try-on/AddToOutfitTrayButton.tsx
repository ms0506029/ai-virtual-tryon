'use client'
import type { Product, Variant } from '@/payload-types'
import React from 'react'
import { Button } from '@/components/ui/button'
import { Plus, Check } from 'lucide-react'
import { toast } from 'sonner'

import { useOutfitTray } from './OutfitTrayProvider'
import { getVariantDisplay } from '@/lib/try-on/variant-display'
import { deriveGarmentType } from '@/lib/try-on/garment-type'

interface AddToOutfitTrayButtonProps {
  product: Product
  selectedVariant?: Variant | null
}

/** PDP「加入搭配 / 已加入」切換鈕(沿用 tryOn 功能旗標,訪客也可加) */
export function AddToOutfitTrayButton({ product, selectedVariant }: AddToOutfitTrayButtonProps) {
  const { enabled, has, add, remove, count, maxItems } = useOutfitTray()
  if (!enabled) return null

  const variantId = selectedVariant?.id ? String(selectedVariant.id) : null
  const inTray = has(String(product.id), variantId)

  const onClick = () => {
    if (inTray) {
      remove(String(product.id), variantId)
      toast('已從搭配移除')
      return
    }
    const { colorLabel, thumbUrl } = getVariantDisplay(product, variantId)
    const garment = deriveGarmentType(product as any)
    const res = add({
      productId: String(product.id),
      variantId,
      title: product.title,
      slug: (product as any).slug || '',
      colorLabel,
      thumbUrl,
      region: garment?.region,
      garmentLabel: garment?.label,
      addedAt: Date.now(),
    })
    if (!res.ok) {
      if (res.reason === 'full') toast.error(`搭配已滿(最多 ${maxItems} 件)`)
      else toast('已在搭配中')
      return
    }
    toast.success(`已加入搭配(共 ${count + 1} 件)`)
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      className={`min-h-[44px] gap-1.5 hover:bg-[#FAF8F5] ${
        inTray ? 'border-[#7C9A72] text-[#7C9A72]' : 'border-[#C89B6D] text-[#C89B6D]'
      }`}
    >
      {inTray ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
      {inTray ? '已加入搭配' : '加入搭配'}
    </Button>
  )
}
