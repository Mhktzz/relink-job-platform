import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import {
  buildChatRoomKey,
  markRoomMessagesAsRead,
  normalizeTaskCode,
  sendChatMessage,
  sendTypingStatus,
} from '../../lib/chatService.js'
import './TaskChatView.css'

function formatMessageTime(isoStr) {
  if (!isoStr) return ''
  try {
    return new Date(isoStr).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

function formatStatusLabel(rawStatus) {
  const s = String(rawStatus || '').toLowerCase()
  if (s.includes('review') || s.includes('tunggu')) return { label: 'Review Bukti', tone: 'review' }
  if (s.includes('complete') || s.includes('selesai')) return { label: 'Selesai', tone: 'done' }
  if (s.includes('progress') || s.includes('en_route') || s.includes('berjalan')) {
    return { label: 'Berjalan', tone: 'active' }
  }
  return { label: 'Terbuka', tone: 'default' }
}

function extractChecklistStrings(task) {
  const raw = task?.acceptanceChecklist || task?.checklist || []
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => (typeof item === 'string' ? item : item?.text || ''))
    .filter(Boolean)
}

function TaskChatView({
  viewerRole = 'mitra', // 'mitra' | 'klien'
  currentUser = {},
  tasks = [],
  activeTask = null,
  messages = [],
  selectedRoomKey: controlledRoomKey = '',
  onSelectRoom,
  useSupabase = true,
  typingState = null,
  onNavigateTaskAction,
  onShowToast,
}) {
  const isWorker = viewerRole === 'mitra'
  const [roomSearch, setRoomSearch] = useState('')
  const [roomFilter, setRoomFilter] = useState('all') // 'all' | 'active' | 'unread'
  const [internalRoomKey, setInternalRoomKey] = useState(controlledRoomKey || '')
  const [mobileShowThread, setMobileShowThread] = useState(Boolean(controlledRoomKey))
  const [showGuidePanel, setShowGuidePanel] = useState(true)
  const [draftText, setDraftText] = useState('')
  const [isSending, setIsSending] = useState(false)

  const messagesEndRef = useRef(null)
  const typingTimeoutRef = useRef(null)

  // Bangun daftar percakapan dari activeTask, tasks/availableJobs, dan riwayat pesan masuk
  const rooms = useMemo(() => {
    const map = new Map()

    const upsertRoomFromTask = (task, { isCurrentActive = false } = {}) => {
      if (!task) return
      const code = normalizeTaskCode(task)
      const roomKey = buildChatRoomKey(task)
      const checklist = extractChecklistStrings(task)
      const statusBadge = task.statusBadge || task.status || 'Open'
      const clientName =
        task.clientName ||
        task.business_name ||
        (!isWorker ? currentUser.business_name || currentUser.full_name : '') ||
        'Perusahaan UMKM'
      const workerName =
        task.workerName ||
        task.worker_name ||
        (isWorker ? currentUser.name || currentUser.full_name : '') ||
        'Menunggu Mitra'

      const existing = map.get(roomKey)
      map.set(roomKey, {
        roomKey,
        taskId: task.db_id || null,
        taskCode: code,
        taskTitle: task.title || existing?.taskTitle || 'Koordinasi Tugas',
        category: task.category || existing?.category || 'Operasional Toko',
        clientId: task.client_id || task.clientId || existing?.clientId || null,
        clientName,
        workerId: task.workerId || task.worker_id || existing?.workerId || null,
        workerName,
        location: task.location || task.location_address || existing?.location || 'Lokasi UMKM terdaftar',
        dueDate: task.dueDate || task.due_date || task.deadline || task.dateRange || existing?.dueDate || 'Hari ini',
        instructions: task.instructions || task.description || existing?.instructions || '',
        budget: Number(task.netHonor || task.budget || task.grossHonor || existing?.budget || 0),
        checklist: checklist.length > 0 ? checklist : existing?.checklist || [],
        statusBadge: isCurrentActive ? 'Sedang Berjalan' : statusBadge,
        isCurrentActive: Boolean(isCurrentActive || existing?.isCurrentActive),
        rawTask: task,
      })
    }

    if (activeTask) {
      upsertRoomFromTask(activeTask, { isCurrentActive: true })
    }

    if (Array.isArray(tasks)) {
      tasks.forEach((t) => upsertRoomFromTask(t))
    }

    // Pastikan pesan realtime yang belum ada di daftar task lokal tetap tampil sebagai room
    messages.forEach((msg) => {
      if (!msg?.room_key) return
      if (!map.has(msg.room_key)) {
        map.set(msg.room_key, {
          roomKey: msg.room_key,
          taskId: msg.task_id || null,
          taskCode: msg.task_code || normalizeTaskCode(msg.room_key.replace(/^task:/, '')),
          taskTitle: msg.task_title || `Tugas #${msg.task_code || 'Relink'}`,
          category: 'Koordinasi Tugas',
          clientId: msg.client_id || null,
          clientName: msg.client_name || 'Perusahaan UMKM',
          workerId: msg.worker_id || null,
          workerName: msg.worker_name || (msg.sender_role === 'mitra' ? msg.sender_name : 'Mitra Pekerja'),
          location: msg.metadata?.location || 'Lokasi UMKM terdaftar',
          dueDate: msg.metadata?.dueDate || 'Sesuai jadwal tugas',
          instructions: '',
          budget: 0,
          checklist: Array.isArray(msg.metadata?.checklist) ? msg.metadata.checklist : [],
          statusBadge: 'In Progress',
          isCurrentActive: false,
          rawTask: null,
        })
      } else {
        const room = map.get(msg.room_key)
        if ((!room.workerName || room.workerName === 'Menunggu Mitra') && msg.sender_role === 'mitra') {
          room.workerName = msg.sender_name || msg.worker_name || room.workerName
          room.workerId = room.workerId || msg.worker_id || msg.sender_id
        }
        if ((!room.clientName || room.clientName === 'Perusahaan UMKM') && msg.sender_role === 'klien') {
          room.clientName = msg.sender_name || msg.client_name || room.clientName
          room.clientId = room.clientId || msg.client_id || msg.sender_id
        }
      }
    })

    // Gabungkan statistik pesan terakhir & unread per room
    const enriched = Array.from(map.values()).map((room) => {
      const roomMessages = messages.filter((m) => m.room_key === room.roomKey)
      const lastMessage = roomMessages[roomMessages.length - 1] || null
      const unreadCount = roomMessages.filter(
        (m) => m.sender_role !== viewerRole && !m.is_read
      ).length

      return {
        ...room,
        messagesCount: roomMessages.length,
        lastMessage,
        unreadCount,
        lastTimestamp: lastMessage ? new Date(lastMessage.created_at || 0).getTime() : 0,
      }
    })

    return enriched.sort((a, b) => {
      if (a.unreadCount !== b.unreadCount) return b.unreadCount - a.unreadCount
      if (a.lastTimestamp !== b.lastTimestamp) return b.lastTimestamp - a.lastTimestamp
      if (a.isCurrentActive !== b.isCurrentActive) return a.isCurrentActive ? -1 : 1
      return String(a.taskTitle).localeCompare(String(b.taskTitle))
    })
  }, [activeTask, currentUser.business_name, currentUser.full_name, currentUser.name, isWorker, messages, tasks, viewerRole])

  const activeKeyCandidate = controlledRoomKey || internalRoomKey
  const selectedRoomKey = useMemo(() => {
    if (rooms.length === 0) return ''
    if (activeKeyCandidate && rooms.some((r) => r.roomKey === activeKeyCandidate)) {
      return activeKeyCandidate
    }
    return rooms[0].roomKey
  }, [activeKeyCandidate, rooms])

  function handleSelectRoom(roomKey) {
    setInternalRoomKey(roomKey)
    onSelectRoom?.(roomKey)
    setMobileShowThread(true)
  }

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase()
    return rooms.filter((room) => {
      if (roomFilter === 'active') {
        const s = String(room.statusBadge || '').toLowerCase()
        const isActive =
          room.isCurrentActive ||
          s.includes('progress') ||
          s.includes('berjalan') ||
          s.includes('review')
        if (!isActive) return false
      }
      if (roomFilter === 'unread' && room.unreadCount === 0) {
        return false
      }
      if (!q) return true
      const partner = isWorker ? room.clientName : room.workerName
      return (
        String(partner || '').toLowerCase().includes(q) ||
        String(room.taskTitle || '').toLowerCase().includes(q) ||
        String(room.taskCode || '').toLowerCase().includes(q)
      )
    })
  }, [isWorker, roomFilter, roomSearch, rooms])

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.roomKey === selectedRoomKey) || null,
    [rooms, selectedRoomKey]
  )

  const currentMessages = useMemo(() => {
    if (!selectedRoom) return []
    return messages.filter((m) => m.room_key === selectedRoom.roomKey)
  }, [messages, selectedRoom])

  // Tandai terbaca saat membuka thread
  useEffect(() => {
    if (!selectedRoom || selectedRoom.unreadCount === 0) return
    markRoomMessagesAsRead({
      roomKey: selectedRoom.roomKey,
      readerRole: viewerRole,
      useSupabase,
    })
  }, [selectedRoom, useSupabase, viewerRole])

  // Auto-scroll ke pesan paling bawah saat pesan baru masuk
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [currentMessages.length, selectedRoom?.roomKey])

  const totalUnreadCount = useMemo(
    () => rooms.reduce((sum, r) => sum + r.unreadCount, 0),
    [rooms]
  )

  const isPartnerTyping = Boolean(
    typingState &&
      selectedRoom &&
      typingState.room_key === selectedRoom.roomKey &&
      typingState.sender_role !== viewerRole &&
      typingState.is_typing
  )

  async function handleSendText(textToSend, { messageType = 'text', metadata = {} } = {}) {
    if (!selectedRoom || isSending) return
    const cleaned = String(textToSend || '').trim()
    if (!cleaned) return

    setIsSending(true)
    const senderName = isWorker
      ? currentUser.name || currentUser.full_name || 'Mitra Pekerja'
      : currentUser.business_name || currentUser.full_name || 'Perusahaan UMKM'

    try {
      const result = await sendChatMessage({
        roomKey: selectedRoom.roomKey,
        taskId: selectedRoom.taskId,
        taskCode: selectedRoom.taskCode,
        taskTitle: selectedRoom.taskTitle,
        clientId: selectedRoom.clientId || (!isWorker ? currentUser.id : null),
        clientName: selectedRoom.clientName,
        workerId: selectedRoom.workerId || (isWorker ? currentUser.id : null),
        workerName: selectedRoom.workerName,
        senderId: currentUser.id || (isWorker ? 'worker-guest' : 'client-guest'),
        senderRole: viewerRole,
        senderName,
        messageType,
        content: cleaned,
        metadata,
        useSupabase,
      })

      if (result.success) {
        if (messageType === 'text') setDraftText('')
        sendTypingStatus({
          roomKey: selectedRoom.roomKey,
          senderRole: viewerRole,
          senderName,
          isTyping: false,
        })
      } else {
        onShowToast?.(result.error || 'Pesan gagal dikirim.')
      }
    } finally {
      setIsSending(false)
    }
  }

  async function handleShareGuidanceCard() {
    if (!selectedRoom) return
    const checklist = selectedRoom.checklist || []
    const content = isWorker
      ? `Halo ${selectedRoom.clientName}, saya ingin mengonfirmasi panduan pengerjaan & checklist SOP untuk tugas "${selectedRoom.taskTitle}" agar sesuai standar toko.`
      : `Panduan & SOP Resmi Tugas #${selectedRoom.taskCode || 'Relink'}: Harap selesaikan seluruh butir checklist berikut dan lampirkan foto bukti setelah selesai.`

    await handleSendText(content, {
      messageType: 'guidance',
      metadata: {
        location: selectedRoom.location,
        dueDate: selectedRoom.dueDate,
        checklist:
          checklist.length > 0
            ? checklist
            : [
                'Datang tepat waktu dan konfirmasi kedatangan via chat',
                'Ikuti instruksi operasional dan keselamatan kerja',
                'Serahkan foto bukti hasil pengerjaan di akhir tugas',
              ],
      },
    })
    onShowToast?.('Panduan tugas & SOP berhasil dibagikan ke ruang chat.')
  }

  function handleDraftChange(e) {
    const val = e.target.value
    setDraftText(val)
    if (!selectedRoom) return

    const senderName = isWorker
      ? currentUser.name || currentUser.full_name || 'Mitra Pekerja'
      : currentUser.business_name || currentUser.full_name || 'Perusahaan UMKM'

    sendTypingStatus({
      roomKey: selectedRoom.roomKey,
      senderRole: viewerRole,
      senderName,
      isTyping: Boolean(val.trim()),
    })

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    typingTimeoutRef.current = setTimeout(() => {
      sendTypingStatus({
        roomKey: selectedRoom.roomKey,
        senderRole: viewerRole,
        senderName,
        isTyping: false,
      })
    }, 2200)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendText(draftText)
    }
  }

  const quickTemplates = isWorker
    ? [
        'Halo, mohon arahan panduan & titik lokasi tugas.',
        'Saya sedang menuju lokasi sekarang.',
        'Saya sudah tiba di lokasi dan mulai mengerjakan SOP.',
        'Pekerjaan sudah beres, siap saya kirimkan bukti hasilnya.',
      ]
    : [
        'Halo, lokasi toko sudah siap. Kabari saat tiba ya.',
        'Pastikan seluruh butir checklist SOP terpenuhi sebelum submit bukti.',
        'Jika ada kendala alat atau stok di lapangan, langsung kabari di sini.',
        'Terima kasih! Bukti kerja sedang kami tinjau untuk pencairan escrow.',
      ]

  const partnerName = selectedRoom
    ? isWorker
      ? selectedRoom.clientName
      : selectedRoom.workerName !== 'Menunggu Mitra'
        ? selectedRoom.workerName
        : 'Kandidat / Mitra Tugas'
    : ''

  return (
    <main className="chat-workspace-wrapper">
      {/* 1. HEADER */}
      <header className="chat-workspace-header">
        <div className="chat-workspace-header__title-group">
          <span className="chat-eyebrow">
            {isWorker ? 'KOMUNIKASI & KOORDINASI TUGAS' : 'KOORDINASI MITRA REALTIME'}
          </span>
          <h1 className="chat-main-title">
            {isWorker ? 'Chat Perusahaan' : 'Chat Mitra Pekerja'}
          </h1>
          <p className="chat-main-subtitle">
            {isWorker
              ? 'Diskusikan panduan tugas, lokasi kerja, dan pembaruan progres secara realtime dengan perusahaan.'
              : 'Kirim panduan SOP, koordinasikan instruksi lapangan, dan berkomunikasi langsung dengan mitra secara realtime.'}
          </p>
        </div>

        <div className="chat-realtime-status-pill">
          <span className="chat-realtime-dot" />
          <span>Realtime Aktif</span>
          {totalUnreadCount > 0 && (
            <span style={{ opacity: 0.85 }}>• {totalUnreadCount} belum dibaca</span>
          )}
        </div>
      </header>

      {/* 2. WORKSPACE CHAT SHELL */}
      <div
        className={`chat-shell-grid${!showGuidePanel || !selectedRoom ? ' chat-shell-grid--no-guide' : ''}${mobileShowThread ? ' chat-shell-grid--mobile-thread' : ''}`}
      >
        {/* Kolom Kiri: Daftar Ruang Chat per Tugas/Perusahaan */}
        <aside className="chat-rooms-pane" aria-label="Daftar Percakapan">
          <div className="chat-rooms-top">
            <div className="chat-search-box">
              <Icon name="search" size={15} />
              <input
                aria-label="Cari percakapan"
                onChange={(e) => setRoomSearch(e.target.value)}
                placeholder={isWorker ? 'Cari toko atau tugas...' : 'Cari mitra atau tugas...'}
                type="text"
                value={roomSearch}
              />
            </div>

            <div className="chat-filter-pills">
              <button
                className={`chat-filter-pill${roomFilter === 'all' ? ' chat-filter-pill--active' : ''}`}
                onClick={() => setRoomFilter('all')}
                type="button"
              >
                Semua ({rooms.length})
              </button>
              <button
                className={`chat-filter-pill${roomFilter === 'active' ? ' chat-filter-pill--active' : ''}`}
                onClick={() => setRoomFilter('active')}
                type="button"
              >
                Berjalan
              </button>
              <button
                className={`chat-filter-pill${roomFilter === 'unread' ? ' chat-filter-pill--active' : ''}`}
                onClick={() => setRoomFilter('unread')}
                type="button"
              >
                Belum Dibaca
              </button>
            </div>
          </div>

          <div className="chat-rooms-list">
            {filteredRooms.length === 0 ? (
              <div className="chat-empty-state" style={{ padding: '28px 16px' }}>
                <p style={{ fontSize: '12.5px' }}>
                  {rooms.length === 0
                    ? isWorker
                      ? 'Belum ada tugas atau perusahaan yang terhubung. Ambil tugas di Peluang Tugas untuk mulai koordinasi.'
                      : 'Belum ada tugas aktif untuk dihubungi. Posting tugas baru untuk berkoordinasi dengan mitra.'
                    : 'Tidak ada percakapan yang cocok dengan filter pencarian.'}
                </p>
              </div>
            ) : (
              filteredRooms.map((room) => {
                const partner = isWorker ? room.clientName : room.workerName
                const initials = String(partner || 'RL')
                  .split(' ')
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join('')
                  .toUpperCase()
                const statusInfo = formatStatusLabel(room.statusBadge)
                const previewText = room.lastMessage
                  ? room.lastMessage.message_type === 'guidance'
                    ? '📋 Panduan Tugas & Checklist SOP'
                    : room.lastMessage.content
                  : 'Klik untuk mulai koordinasi tugas...'

                return (
                  <button
                    key={room.roomKey}
                    className={`chat-room-item${selectedRoom?.roomKey === room.roomKey ? ' chat-room-item--active' : ''}`}
                    onClick={() => handleSelectRoom(room.roomKey)}
                    type="button"
                  >
                    <div className={`chat-avatar${room.isCurrentActive ? ' chat-avatar--pink' : ''}`}>
                      {initials}
                      <span className="chat-avatar-online" />
                    </div>

                    <div className="chat-room-meta">
                      <div className="chat-room-top-row">
                        <span className="chat-room-partner">{partner}</span>
                        <span className="chat-room-time">
                          {room.lastMessage ? formatMessageTime(room.lastMessage.created_at) : ''}
                        </span>
                      </div>
                      <div className="chat-room-task-line">
                        #{room.taskCode || 'TSK'} • {room.taskTitle}
                      </div>
                      <div className="chat-room-bottom-row">
                        <span className="chat-room-preview">{previewText}</span>
                        {room.unreadCount > 0 && (
                          <span className="chat-room-unread">{room.unreadCount}</span>
                        )}
                      </div>
                      <div className="chat-room-badge-row">
                        <span
                          className={`chat-mini-status${
                            statusInfo.tone === 'active'
                              ? ' chat-mini-status--active'
                              : statusInfo.tone === 'review'
                                ? ' chat-mini-status--review'
                                : ''
                          }`}
                        >
                          {statusInfo.label}
                        </span>
                        {room.isCurrentActive && (
                          <span className="chat-mini-status chat-mini-status--active">Tugas Saya</span>
                        )}
                      </div>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </aside>

        {/* Kolom Tengah: Thread Percakapan Realtime */}
        <section className="chat-thread-pane" aria-label="Ruang Percakapan">
          {selectedRoom ? (
            <>
              <div className="chat-thread-header">
                <div className="chat-thread-partner-box">
                  <button
                    aria-label="Kembali ke daftar chat"
                    className="chat-mobile-back-btn"
                    onClick={() => setMobileShowThread(false)}
                    type="button"
                  >
                    <Icon name="chevron-left" size={18} />
                  </button>

                  <div className={`chat-avatar${selectedRoom.isCurrentActive ? ' chat-avatar--pink' : ''}`}>
                    {String(partnerName || 'RL')
                      .split(' ')
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join('')
                      .toUpperCase()}
                    <span className="chat-avatar-online" />
                  </div>

                  <div className="chat-thread-title-wrap">
                    <div className="chat-thread-title-row">
                      <h2>{partnerName}</h2>
                      <span className="chat-role-badge">
                        {isWorker ? 'Perusahaan / UMKM' : 'Mitra Pekerja'}
                      </span>
                    </div>
                    <p className="chat-thread-task-sub">
                      #{selectedRoom.taskCode || 'TSK'} • {selectedRoom.taskTitle}
                    </p>
                  </div>
                </div>

                <div className="chat-header-actions">
                  <button
                    className={`chat-toggle-guide-btn${showGuidePanel ? ' chat-toggle-guide-btn--active' : ''}`}
                    onClick={() => setShowGuidePanel((prev) => !prev)}
                    type="button"
                  >
                    <Icon name="clipboard" size={14} />
                    <span>Panduan Tugas</span>
                  </button>
                </div>
              </div>

              {/* Stream Pesan */}
              <div className="chat-messages-scroll">
                {currentMessages.length === 0 ? (
                  <div className="chat-empty-state">
                    <div className="chat-empty-icon">
                      <Icon name="chat" size={26} />
                    </div>
                    <h3>Mulai Koordinasi Tugas Secara Realtime</h3>
                    <p>
                      {isWorker
                        ? `Tanyakan detail lokasi, perlengkapan yang perlu dibawa, atau panduan pengerjaan kepada ${selectedRoom.clientName}.`
                        : `Bagikan panduan SOP dan koordinasikan arahan pengerjaan untuk tugas "${selectedRoom.taskTitle}".`}
                    </p>
                    <button
                      className="clean-btn-pill clean-btn-pill--primary"
                      onClick={handleShareGuidanceCard}
                      type="button"
                    >
                      <Icon name="clipboard" size={14} />
                      <span>
                        {isWorker ? 'Kirim Konfirmasi Panduan SOP' : 'Kirim Panduan & SOP Tugas'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="chat-date-divider">
                      <span>Ruang Koordinasi Tugas #{selectedRoom.taskCode || 'Relink'}</span>
                    </div>

                    {currentMessages.map((msg) => {
                      const isMine = msg.sender_role === viewerRole
                      const isGuidance = msg.message_type === 'guidance'
                      const checklist = Array.isArray(msg.metadata?.checklist)
                        ? msg.metadata.checklist
                        : []

                      return (
                        <div
                          key={msg.client_msg_id || msg.id}
                          className={`chat-msg-row ${isMine ? 'chat-msg-row--mine' : 'chat-msg-row--theirs'}`}
                        >
                          <span className="chat-msg-sender-label">
                            {isMine ? 'Anda' : msg.sender_name} •{' '}
                            {msg.sender_role === 'klien' ? 'Perusahaan' : 'Mitra'}
                          </span>

                          {isGuidance ? (
                            <div className="chat-guidance-card">
                              <span className="chat-guidance-card__badge">
                                <Icon name="clipboard" size={12} /> PANDUAN &amp; SOP TUGAS
                              </span>
                              <p className="chat-guidance-card__text">{msg.content}</p>
                              {checklist.length > 0 && (
                                <ul className="chat-guidance-checklist">
                                  {checklist.map((step, i) => (
                                    <li key={i}>
                                      <span className="chat-guidance-check-dot">✓</span>
                                      <span>{step}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {(msg.metadata?.location || msg.metadata?.dueDate) && (
                                <div className="chat-guidance-meta-line">
                                  {msg.metadata.location && (
                                    <span>📍 {msg.metadata.location}</span>
                                  )}
                                  {msg.metadata.dueDate && <span>⏰ {msg.metadata.dueDate}</span>}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="chat-bubble">{msg.content}</div>
                          )}

                          <div className="chat-msg-meta">
                            <span>{formatMessageTime(msg.created_at)} WIB</span>
                            {isMine && (
                              <span className="chat-msg-read-icon" title={msg.is_read ? 'Dibaca' : 'Terkirim'}>
                                <Icon name={msg.is_read ? 'check-double' : 'check'} size={12} />
                              </span>
                            )}
                          </div>
                        </div>
                      )
                    })}

                    {isPartnerTyping && (
                      <div className="chat-typing-indicator">
                        <span>{typingState.sender_name || partnerName} sedang mengetik...</span>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </>
                )}
              </div>

              {/* Composer Area */}
              <div className="chat-composer-area">
                <div className="chat-quick-chips" aria-label="Template pesan cepat">
                  <button
                    className="chat-quick-chip chat-quick-chip--guide"
                    onClick={handleShareGuidanceCard}
                    type="button"
                  >
                    + Bagikan Panduan SOP
                  </button>
                  {quickTemplates.map((tpl) => (
                    <button
                      key={tpl}
                      className="chat-quick-chip"
                      onClick={() => setDraftText(tpl)}
                      type="button"
                    >
                      {tpl}
                    </button>
                  ))}
                </div>

                <form
                  className="chat-input-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    handleSendText(draftText)
                  }}
                >
                  <textarea
                    aria-label="Tulis pesan koordinasi tugas"
                    className="chat-input-textarea"
                    onChange={handleDraftChange}
                    onKeyDown={handleKeyDown}
                    placeholder={
                      isWorker
                        ? `Tulis pesan atau tanya panduan ke ${selectedRoom.clientName}...`
                        : `Tulis arahan tugas atau balas pesan ${partnerName}...`
                    }
                    rows={1}
                    value={draftText}
                  />
                  <button
                    aria-label="Kirim pesan"
                    className="chat-send-btn"
                    disabled={!draftText.trim() || isSending}
                    type="submit"
                  >
                    <Icon name="send" size={15} />
                    <span>Kirim</span>
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="chat-empty-state">
              <div className="chat-empty-icon">
                <Icon name="chat" size={26} />
              </div>
              <h3>Pilih Tugas untuk Mulai Berkomunikasi</h3>
              <p>
                {isWorker
                  ? 'Pilih perusahaan/tugas di sebelah kiri untuk menanyakan panduan kerja atau koordinasi lapangan secara realtime.'
                  : 'Pilih tugas di sebelah kiri untuk mengirim panduan SOP dan membalas pesan mitra secara realtime.'}
              </p>
            </div>
          )}
        </section>

        {/* Kolom Kanan: Panel Panduan Tugas & Checklist SOP */}
        {showGuidePanel && selectedRoom && (
          <aside className="chat-guide-pane" aria-label="Panduan Tugas">
            <div className="chat-guide-header">
              <h3>Panduan &amp; SOP Tugas</h3>
              <span className="clean-badge clean-badge--navy" style={{ fontSize: '10.5px', padding: '3px 8px' }}>
                #{selectedRoom.taskCode || 'TSK'}
              </span>
            </div>

            <div className="chat-guide-section">
              <span className="chat-guide-label">Informasi Utama</span>
              <div className="chat-guide-box">
                <strong style={{ display: 'block', color: 'var(--navy)', marginBottom: '4px' }}>
                  {selectedRoom.taskTitle}
                </strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', color: '#475569' }}>
                  <span>📍 {selectedRoom.location}</span>
                  <span>⏰ {selectedRoom.dueDate}</span>
                  {selectedRoom.budget > 0 && (
                    <span>💰 Honor: Rp{selectedRoom.budget.toLocaleString('id-ID')}</span>
                  )}
                </div>
              </div>
            </div>

            {selectedRoom.instructions && (
              <div className="chat-guide-section">
                <span className="chat-guide-label">Instruksi Perusahaan</span>
                <div className="chat-guide-box">{selectedRoom.instructions}</div>
              </div>
            )}

            <div className="chat-guide-section">
              <span className="chat-guide-label">
                Checklist SOP ({selectedRoom.checklist.length})
              </span>
              {selectedRoom.checklist.length > 0 ? (
                <ul className="chat-guide-sop-list">
                  {selectedRoom.checklist.map((item, idx) => (
                    <li key={idx} className="chat-guide-sop-item">
                      <span className="chat-guide-sop-num">{idx + 1}</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="chat-guide-box" style={{ color: '#64748b' }}>
                  Ikuti instruksi operasional standar dan lampirkan foto bukti saat serah terima.
                </div>
              )}
            </div>

            <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '8px' }}>
              <button
                className="chat-guide-share-btn"
                onClick={handleShareGuidanceCard}
                type="button"
              >
                <Icon name="send" size={14} />
                <span>Kirim Panduan ke Chat</span>
              </button>

              {onNavigateTaskAction && (
                <button
                  className="chat-guide-nav-btn"
                  onClick={() => onNavigateTaskAction(selectedRoom)}
                  type="button"
                >
                  <span>
                    {isWorker
                      ? selectedRoom.isCurrentActive
                        ? 'Buka Halaman Pekerjaan Saya →'
                        : 'Lihat Detail di Peluang Tugas →'
                      : 'Buka Detail & Kanban Tugas →'}
                  </span>
                </button>
              )}
            </div>
          </aside>
        )}
      </div>
    </main>
  )
}

export default TaskChatView
