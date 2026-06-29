/**
 * 試穿 Prompt 組裝器(純函式,顧客永不輸入自由文字)。
 *
 * 依各品項的 region 程式化組裝固定萬用模板:
 *   - 身份保留 + POSE LOCK(已於 POC 2026-06-17 實測定版,解決姿勢漂移)
 *   - 依類型放置規則 + 硬護欄(只有包可手拿、鞋永遠在腳)
 *   - REGION RESET:只清掉「有提供商品」的身體部位的原衣
 *   - 多色合照 fallback 時附 colorJp 色鎖
 *
 * 圖片順序約定:IMAGE 1 = 顧客 selfie,IMAGE 2..N+1 = items 依序。
 * 呼叫端必須以相同順序傳圖。
 */
import type { GarmentRegion, TryOnItem } from './types'

export const CURRENT_PROMPT_VERSION = 'v1'

const PLACEMENT_RULES: Record<GarmentRegion, string> = {
  top: 'worn on the torso as the base layer',
  outer:
    'worn OVER the inner top, OPEN/unbuttoned so the inner layer stays visible at the collar, sleeves and hem',
  bottom: 'worn on the legs',
  full: 'worn as a full-body dress covering the torso and legs',
  feet: 'worn on BOTH feet (footwear is ALWAYS worn on the feet, NEVER held in the hand)',
  head: 'worn on the head, fitted naturally to the hairline',
  carried:
    'carried — held in the hand or worn over the shoulder (a bag is the ONLY item that is carried, never worn on the body)',
}

const REGION_RESET_AREAS: Record<GarmentRegion, string[]> = {
  top: ['upper body'],
  outer: ['upper body'],
  full: ['upper body', 'lower body'],
  bottom: ['lower body'],
  feet: ['feet'],
  head: ['head'],
  carried: [],
}

export type AssembledPrompt = {
  promptText: string
  promptVersion: string
}

export function assembleTryOnPrompt(
  items: Pick<TryOnItem, 'region' | 'garmentLabel' | 'colorJp' | 'sourceImageStrategy'>[],
  promptVersion: string = CURRENT_PROMPT_VERSION,
): AssembledPrompt {
  const lines: string[] = []

  // 1. 身份保留
  lines.push(
    `You are editing IMAGE 1 (the first image), which is MY CUSTOMER. Keep the person's face, hair, skin tone, body shape, camera angle and background PIXEL-IDENTICAL. Treat this as a localized clothing edit of IMAGE 1, NOT generating a new person or a new photo.`,
  )

  // 2. POSE LOCK(POC 實測定版)
  lines.push(
    `\nPOSE LOCK (critical): Preserve the EXACT same pose as IMAGE 1 — identical posture, body orientation, head angle, gaze direction, leg stance, and especially the EXACT arm and hand positions. Do NOT move, raise, lower or reposition the arms or hands. The hands must remain exactly where they are in IMAGE 1. Conform every garment to the person's existing pose; never alter the pose to fit a garment.`,
  )

  // 3. 參考圖逐項放置(IMAGE 2 起)
  lines.push(
    `\nThe remaining images are clothing/accessory references (use ONLY the item itself; ignore any person, pose or background in them):`,
  )
  items.forEach((item, idx) => {
    const imageNo = idx + 2 // IMAGE 1 = selfie
    lines.push(`- IMAGE ${imageNo} = a ${item.garmentLabel} → ${PLACEMENT_RULES[item.region]}.`)
  })

  // 4. REGION RESET — 只清有提供商品的身體部位
  const resetAreas = Array.from(
    new Set(items.flatMap((i) => REGION_RESET_AREAS[i.region])),
  )
  if (resetAreas.length > 0) {
    lines.push(
      `\nREGION RESET: For ${resetAreas.join(
        ' and ',
      )} only, first REMOVE all of the person's existing clothing in that area (including any inner shirt, vest, jacket or layered pieces), then dress it with the reference item(s) above, innermost first. Leave every other body area and its clothing unchanged.`,
    )
  }

  // 5. 硬護欄
  lines.push(
    `\nHARD GUARDRAILS:\n- IDENTITY: The output MUST show the SAME single person as IMAGE 1 (MY CUSTOMER) — same face and body. NEVER output, copy, swap in, or recreate any person, face or body that appears in the reference images, even if a reference image prominently features a model wearing the garment. The reference images are GARMENT references only; extract just the clothing and ignore every human in them.\n- Only a bag is ever carried in the hand or on the shoulder. Footwear, tops, bottoms and everything else are WORN, never held.\n- Do not invent any garment that is not provided as a reference image.\n- Keep a single person; do not duplicate or add people.`,
  )

  // 6. STRICT
  lines.push(
    `\nSTRICT:\n- Reproduce every reference item EXACTLY: same color, print, logo, hardware, texture, length and fit. Keep oversized items oversized; keep open layers open.\n- Every provided item MUST appear in the result.\n- Do NOT change the face (only an area physically covered by a hat may change). Pose, arms, hands, body and background must be identical to IMAGE 1.\n- Photorealistic, with natural fabric draping and lighting consistent with IMAGE 1.`,
  )

  // 7. 多色合照色鎖(僅 fallback 品項)
  const colorLockItems = items.filter(
    (i) => i.sourceImageStrategy === 'color_lock_fallback' && i.colorJp,
  )
  colorLockItems.forEach((item, idx) => {
    // 對應的 IMAGE 編號需重新定位
    const imageNo = items.indexOf(item as never) + 2
    lines.push(
      `\nNote: IMAGE ${imageNo} may show the product in multiple colors. Use ONLY the "${item.colorJp}" colored version and ignore the other colors shown.`,
    )
    void idx
  })

  return { promptText: lines.join('\n'), promptVersion }
}
