import { supabase } from './supabaseClient.js'

const CHAT_STORAGE_KEY = 'relink_chat_messages_v1'
const CHAT_EVENT_NAME = 'relink_chat_updated'
const CHAT_BROADCAST_CHANNEL = 'relink_chat_realtime_v1'
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let sharedRealtimeChannel = null
let activeChannelSubscribers = 0
const broadcastListeners = new Set()
const typingListeners = new Set()
const readListeners = new Set()

function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim())
}

export function normalizeTaskCode(taskOrCode) {
  if (!taskOrCode) return ''
  if (typeof taskOrCode === 'string') {
    return taskOrCode.replace(/^#/, '').trim().toUpperCase()
  }
  const raw =
    taskOrCode.task_code ||
    taskOrCode.id ||
    taskOrCode.code ||
    taskOrCode.db_id ||
    ''
  return String(raw).replace(/^#/, '').trim().toUpperCase()
}

export function buildChatRoomKey(taskOrCode) {
  const code = normalizeTaskCode(taskOrCode)
  return code ? `task:${code}` : 'general:relink'
}

function getDemoSeedMessages() {
  const now = Date.now()
  return [
    {
      id: 'seed-msg-1',
      client_msg_id: 'seed-msg-1',
      room_key: 'task:TSK-102',
      task_code: 'TSK-102',
      task_title: 'Perbaikan Printer Kasir & Kalibrasi POS',
      client_id: 'a1111111-1111-1111-1111-111111111111',
      client_name: 'Toko Kue Bu Rina',
      worker_id: 'w-1',
      worker_name: 'Dimas Prasetyo',
      sender_id: 'a1111111-1111-1111-1111-111111111111',
      sender_role: 'klien',
      sender_name: 'Toko Kue Bu Rina',
      message_type: 'guidance',
      content:
        'Halo Mas Dimas, silakan ikuti panduan pengerjaan berikut saat tiba di toko agar perbaikan printer kasir & kalibrasi POS berjalan lancar.',
      metadata: {
        location: 'Jl. Cempaka Putih Raya No. 14, Jakarta Pusat',
        dueDate: 'Hari ini, maks. 17.00 WIB',
        checklist: [
          'Cek koneksi printer Bluetooth & kabel power POS',
          'Bersihkan rol penarik kertas struk yang tersumbat',
          'Tes cetak 5 struk transaksi berhasil tanpa macet',
          'Area meja kasir toko dibersihkan kembali setelah servis',
        ],
      },
      is_read: false,
      created_at: new Date(now - 1000 * 60 * 14).toISOString(),
    },
    {
      id: 'seed-msg-2',
      client_msg_id: 'seed-msg-2',
      room_key: 'task:TSK-102',
      task_code: 'TSK-102',
      task_title: 'Perbaikan Printer Kasir & Kalibrasi POS',
      client_id: 'a1111111-1111-1111-1111-111111111111',
      client_name: 'Toko Kue Bu Rina',
      worker_id: 'w-1',
      worker_name: 'Dimas Prasetyo',
      sender_id: 'a1111111-1111-1111-1111-111111111111',
      sender_role: 'klien',
      sender_name: 'Toko Kue Bu Rina',
      message_type: 'text',
      content:
        'Jika sudah dekat lokasi, kabari lewat chat ini ya agar kasir kami bisa menyiapkan meja dan akses terminal POS.',
      metadata: {},
      is_read: false,
      created_at: new Date(now - 1000 * 60 * 8).toISOString(),
    },
  ]
}

export function readLocalChatMessages({ includeDemoSeed = false } = {}) {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed
      }
    }
    if (includeDemoSeed) {
      const seeded = getDemoSeedMessages()
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(seeded))
      return seeded
    }
    return []
  } catch (err) {
    console.warn('[Relink Chat] Gagal membaca cache chat lokal:', err)
    return includeDemoSeed ? getDemoSeedMessages() : []
  }
}

export function writeLocalChatMessages(messages, { notify = true } = {}) {
  try {
    const deduped = mergeAndSortMessages(messages, [])
    localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(deduped.slice(-400)))
    if (notify) {
      window.dispatchEvent(new CustomEvent(CHAT_EVENT_NAME, { detail: deduped }))
    }
    return deduped
  } catch (err) {
    console.warn('[Relink Chat] Gagal menyimpan cache chat lokal:', err)
    return messages
  }
}

export function mergeAndSortMessages(primaryList = [], secondaryList = []) {
  const byKey = new Map()
  ;[...primaryList, ...secondaryList].forEach((msg) => {
    if (!msg || !msg.room_key || !msg.content) return
    const key = msg.client_msg_id || msg.id || `${msg.room_key}:${msg.created_at}:${msg.sender_id}`
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, {
        ...msg,
        id: msg.id || key,
        client_msg_id: msg.client_msg_id || key,
        metadata: msg.metadata || {},
        is_read: Boolean(msg.is_read),
      })
    } else {
      byKey.set(key, {
        ...existing,
        ...msg,
        is_read: Boolean(existing.is_read || msg.is_read),
        metadata: msg.metadata && Object.keys(msg.metadata).length > 0 ? msg.metadata : existing.metadata || {},
      })
    }
  })

  return Array.from(byKey.values()).sort(
    (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
  )
}

export async function fetchChatMessages({ includeDemoSeed = false, useSupabase = true } = {}) {
  const localMessages = readLocalChatMessages({ includeDemoSeed })
  if (!useSupabase) return localMessages

  try {
    const { data: sessionData } = await supabase.auth.getSession()
    if (!sessionData?.session?.user) {
      return localMessages
    }

    const { data, error } = await supabase
      .from('task_messages')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(300)

    if (error) {
      return localMessages
    }

    const merged = mergeAndSortMessages(localMessages, data || [])
    writeLocalChatMessages(merged, { notify: false })
    return merged
  } catch (err) {
    console.warn('[Relink Chat] Fallback ke pesan lokal:', err)
    return localMessages
  }
}

function ensureSharedChannel() {
  if (sharedRealtimeChannel) return sharedRealtimeChannel

  sharedRealtimeChannel = supabase
    .channel(CHAT_BROADCAST_CHANNEL, {
      config: {
        broadcast: { self: false },
      },
    })
    .on('broadcast', { event: 'chat_message' }, ({ payload }) => {
      if (!payload || !payload.room_key) return
      const existing = readLocalChatMessages({ includeDemoSeed: false })
      const merged = mergeAndSortMessages(existing, [payload])
      writeLocalChatMessages(merged, { notify: true })
      broadcastListeners.forEach((cb) => cb(payload))
    })
    .on('broadcast', { event: 'chat_typing' }, ({ payload }) => {
      if (!payload || !payload.room_key) return
      typingListeners.forEach((cb) => cb(payload))
    })
    .on('broadcast', { event: 'chat_read' }, ({ payload }) => {
      if (!payload || !payload.room_key) return
      const existing = readLocalChatMessages({ includeDemoSeed: false })
      const updated = existing.map((msg) =>
        msg.room_key === payload.room_key && msg.sender_role !== payload.reader_role
          ? { ...msg, is_read: true }
          : msg
      )
      writeLocalChatMessages(updated, { notify: true })
      readListeners.forEach((cb) => cb(payload))
    })
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'task_messages' },
      (change) => {
        const row = change?.new
        if (!row || !row.room_key) return
        const existing = readLocalChatMessages({ includeDemoSeed: false })
        const merged = mergeAndSortMessages(existing, [row])
        writeLocalChatMessages(merged, { notify: true })
        broadcastListeners.forEach((cb) => cb(row))
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'task_messages' },
      (change) => {
        const row = change?.new
        if (!row || !row.room_key) return
        const existing = readLocalChatMessages({ includeDemoSeed: false })
        const merged = mergeAndSortMessages(existing, [row])
        writeLocalChatMessages(merged, { notify: true })
        readListeners.forEach((cb) => cb({ room_key: row.room_key }))
      }
    )
    .subscribe()

  return sharedRealtimeChannel
}

export function subscribeToRealtimeChat({
  onMessagesChange,
  onNewIncomingMessage,
  onTypingChange,
  onReadChange,
} = {}) {
  activeChannelSubscribers += 1
  ensureSharedChannel()

  const handleMessageBroadcast = (msg) => {
    onNewIncomingMessage?.(msg)
    onMessagesChange?.()
  }
  const handleTypingBroadcast = (payload) => {
    onTypingChange?.(payload)
  }
  const handleReadBroadcast = (payload) => {
    onReadChange?.(payload)
    onMessagesChange?.()
  }
  const handleLocalOrStorageUpdate = () => {
    onMessagesChange?.()
  }

  broadcastListeners.add(handleMessageBroadcast)
  typingListeners.add(handleTypingBroadcast)
  readListeners.add(handleReadBroadcast)
  window.addEventListener(CHAT_EVENT_NAME, handleLocalOrStorageUpdate)
  window.addEventListener('storage', handleLocalOrStorageUpdate)

  return () => {
    broadcastListeners.delete(handleMessageBroadcast)
    typingListeners.delete(handleTypingBroadcast)
    readListeners.delete(handleReadBroadcast)
    window.removeEventListener(CHAT_EVENT_NAME, handleLocalOrStorageUpdate)
    window.removeEventListener('storage', handleLocalOrStorageUpdate)

    activeChannelSubscribers = Math.max(0, activeChannelSubscribers - 1)
    if (activeChannelSubscribers === 0 && sharedRealtimeChannel) {
      supabase.removeChannel(sharedRealtimeChannel)
      sharedRealtimeChannel = null
    }
  }
}

export async function sendChatMessage({
  roomKey,
  taskId = null,
  taskCode = null,
  taskTitle = '',
  clientId = null,
  clientName = '',
  workerId = null,
  workerName = '',
  senderId,
  senderRole,
  senderName,
  messageType = 'text',
  content,
  metadata = {},
  useSupabase = true,
}) {
  const cleanContent = String(content || '').trim()
  if (!cleanContent || !roomKey) {
    return { success: false, error: 'Pesan tidak boleh kosong.' }
  }

  const clientMsgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const nowIso = new Date().toISOString()

  const localMessage = {
    id: clientMsgId,
    client_msg_id: clientMsgId,
    room_key: roomKey,
    task_id: isValidUuid(taskId) ? taskId : null,
    task_code: taskCode ? String(taskCode).replace(/^#/, '') : null,
    task_title: taskTitle || '',
    client_id: isValidUuid(clientId) ? clientId : null,
    client_name: clientName || '',
    worker_id: isValidUuid(workerId) ? workerId : null,
    worker_name: workerName || '',
    sender_id: String(senderId || 'guest'),
    sender_role: senderRole === 'klien' ? 'klien' : 'mitra',
    sender_name: senderName || (senderRole === 'klien' ? 'Perusahaan UMKM' : 'Mitra Pekerja'),
    message_type: messageType,
    content: cleanContent,
    metadata: metadata || {},
    is_read: false,
    created_at: nowIso,
  }

  // 1. Simpan ke localStorage & notify same/cross tab
  const current = readLocalChatMessages({ includeDemoSeed: false })
  writeLocalChatMessages([...current, localMessage], { notify: true })

  // 2. Broadcast realtime via Supabase Realtime
  try {
    const channel = ensureSharedChannel()
    await channel.send({
      type: 'broadcast',
      event: 'chat_message',
      payload: localMessage,
    })
  } catch (err) {
    console.warn('[Relink Chat] Broadcast fallback:', err)
  }

  // 3. Simpan ke tabel Postgres task_messages jika user terautentikasi
  if (useSupabase) {
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const authUid = sessionData?.session?.user?.id
      if (authUid) {
        let resolvedTaskUuid = isValidUuid(taskId) ? taskId : null
        if (!resolvedTaskUuid && localMessage.task_code) {
          const { data: taskRow } = await supabase
            .from('tasks')
            .select('id, client_id, worker_id')
            .eq('task_code', localMessage.task_code)
            .maybeSingle()
          if (taskRow?.id) {
            resolvedTaskUuid = taskRow.id
            if (!localMessage.client_id && isValidUuid(taskRow.client_id)) {
              localMessage.client_id = taskRow.client_id
            }
            if (!localMessage.worker_id && isValidUuid(taskRow.worker_id)) {
              localMessage.worker_id = taskRow.worker_id
            }
          }
        }

        const { data, error } = await supabase
          .from('task_messages')
          .insert([
            {
              client_msg_id: clientMsgId,
              room_key: roomKey,
              task_id: resolvedTaskUuid,
              task_code: localMessage.task_code,
              task_title: localMessage.task_title,
              client_id:
                localMessage.client_id ||
                (localMessage.sender_role === 'klien' && isValidUuid(authUid) ? authUid : null),
              client_name: localMessage.client_name,
              worker_id:
                localMessage.worker_id ||
                (localMessage.sender_role === 'mitra' && isValidUuid(authUid) ? authUid : null),
              worker_name: localMessage.worker_name,
              sender_id: String(authUid),
              sender_role: localMessage.sender_role,
              sender_name: localMessage.sender_name,
              message_type: localMessage.message_type,
              content: localMessage.content,
              metadata: localMessage.metadata,
              is_read: false,
            },
          ])
          .select()
          .maybeSingle()

        if (!error && data) {
          const updated = mergeAndSortMessages(
            readLocalChatMessages({ includeDemoSeed: false }),
            [data]
          )
          writeLocalChatMessages(updated, { notify: true })
          return { success: true, data }
        }
      }
    } catch (err) {
      console.warn('[Relink Chat] Persist Supabase warning (pesan tetap terkirim via realtime):', err)
    }
  }

  return { success: true, data: localMessage }
}

export async function sendTypingStatus({ roomKey, senderRole, senderName, isTyping }) {
  if (!roomKey) return
  try {
    const channel = ensureSharedChannel()
    await channel.send({
      type: 'broadcast',
      event: 'chat_typing',
      payload: {
        room_key: roomKey,
        sender_role: senderRole,
        sender_name: senderName,
        is_typing: Boolean(isTyping),
        timestamp: Date.now(),
      },
    })
  } catch {
    // Ignore typing broadcast failures
  }
}

export async function markRoomMessagesAsRead({ roomKey, readerRole, useSupabase = true }) {
  if (!roomKey) return
  const existing = readLocalChatMessages({ includeDemoSeed: false })
  let hasUnreadChange = false
  const updated = existing.map((msg) => {
    if (msg.room_key === roomKey && msg.sender_role !== readerRole && !msg.is_read) {
      hasUnreadChange = true
      return { ...msg, is_read: true }
    }
    return msg
  })

  if (hasUnreadChange) {
    writeLocalChatMessages(updated, { notify: true })
    try {
      const channel = ensureSharedChannel()
      await channel.send({
        type: 'broadcast',
        event: 'chat_read',
        payload: { room_key: roomKey, reader_role: readerRole },
      })
    } catch (err) {
      console.warn('[Relink Chat] Broadcast read receipt skipped:', err)
    }

    if (useSupabase) {
      try {
        const { data: sessionData } = await supabase.auth.getSession()
        if (sessionData?.session?.user) {
          await supabase
            .from('task_messages')
            .update({ is_read: true })
            .eq('room_key', roomKey)
            .neq('sender_role', readerRole)
            .eq('is_read', false)
        }
      } catch (err) {
        console.warn('[Relink Chat] Update read receipt skipped:', err)
      }
    }
  }
}
