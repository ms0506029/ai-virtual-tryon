/**
 * TryOnJobs — 虛擬試穿任務(佇列 + 結果合一)
 *
 * 一個 job = 一次試穿請求 = 一張生成圖。仿 OutfitPosts(UGC)+ notification-queue(outbox)。
 * 結果為私人(per-user),不自動公開。佇列由 cron `try-on-process-queue` 處理。
 */
import type { CollectionConfig } from 'payload'

const isAdminUser = (user: any): boolean => {
  const roles = user?.roles || []
  return roles.includes('admin') || roles.includes('super-admin')
}

export const TryOnJobs: CollectionConfig = {
  slug: 'try-on-jobs',
  labels: { singular: '試穿任務', plural: '試穿任務' },
  admin: {
    group: '試穿',
    useAsTitle: 'id',
    defaultColumns: ['user', 'status', 'mode', 'createdAt'],
    description: 'AI 虛擬試穿任務與結果(私人,不公開)',
  },
  access: {
    // 只能讀自己的(admin 全讀)
    read: ({ req }) => {
      const user = req.user
      if (!user) return false
      if (isAdminUser(user)) return true
      return { user: { equals: user.id } }
    },
    create: ({ req }) => isAdminUser(req.user), // 一般流程走 server overrideAccess
    update: ({ req }) => isAdminUser(req.user),
    delete: ({ req }) => {
      const user = req.user
      if (!user) return false
      if (isAdminUser(user)) return true
      return { user: { equals: user.id } } // 顧客可刪自己的(隱私)
    },
  },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
      admin: { readOnly: true },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'queued',
      index: true,
      options: [
        { label: '排隊中', value: 'queued' },
        { label: '處理中', value: 'processing' },
        { label: '完成', value: 'succeeded' },
        { label: '失敗', value: 'failed' },
        { label: '被擋', value: 'blocked' },
      ],
    },
    {
      name: 'mode',
      type: 'select',
      defaultValue: 'single',
      options: [
        { label: '單件', value: 'single' },
        { label: '試衣間/疊穿', value: 'fittingroom' },
        { label: '穿搭牆整套', value: 'look' },
      ],
    },
    { name: 'inputSelfie', type: 'upload', relationTo: 'media', required: true },
    {
      name: 'items',
      type: 'array',
      maxRows: 8,
      fields: [
        { name: 'product', type: 'relationship', relationTo: 'products' },
        { name: 'variantId', type: 'text' },
        { name: 'colorJp', type: 'text' },
        { name: 'region', type: 'text' },
        { name: 'garmentLabel', type: 'text' },
        { name: 'sourceImage', type: 'upload', relationTo: 'media' },
        { name: 'sourceImageUrl', type: 'text' },
        {
          name: 'sourceImageStrategy',
          type: 'select',
          options: [
            { label: 'gallery 變體色圖', value: 'gallery_variant' },
            { label: '後台指定', value: 'admin_designated' },
            { label: '色鎖 fallback', value: 'color_lock_fallback' },
          ],
        },
      ],
    },
    { name: 'resultImage', type: 'upload', relationTo: 'media' },
    { name: 'promptVersion', type: 'text' },
    { name: 'cacheKey', type: 'text', index: true },
    { name: 'savedToFittingRoom', type: 'checkbox', defaultValue: false, index: true },
    // 顧客「刪除」改 soft-delete:標記隱藏並清掉結果圖(隱私),但保留此列供數據統計
    { name: 'hiddenByUser', type: 'checkbox', defaultValue: false, index: true },
    { name: 'lookSourcePost', type: 'relationship', relationTo: 'outfit-posts' },
    // ── 佇列機制 ──
    { name: 'attempts', type: 'number', defaultValue: 0 },
    { name: 'lastAttemptAt', type: 'date' },
    { name: 'lastError', type: 'text' },
    { name: 'completedAt', type: 'date' },
    { name: 'deadLetterAt', type: 'date' },
    // ── 觀測 ──
    { name: 'geminiLatencyMs', type: 'number' },
    { name: 'quotaRefunded', type: 'checkbox', defaultValue: false },
    {
      name: 'blockReason',
      type: 'select',
      options: [
        { label: '安全擋', value: 'SAFETY' },
        { label: '無影像', value: 'NO_IMAGE' },
        { label: '未知', value: 'UNKNOWN' },
      ],
    },
  ],
}
