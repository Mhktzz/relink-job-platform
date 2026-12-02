import { useState, useEffect, useRef } from 'react'
import relinkIcon from '../../assets/main-relink-1.svg'
import Icon from '../common/Icon.jsx'
import technicianPhoto from '../../assets/technician.jpg'
import {
  initialNearbyWorkers,
  initialTaskBoard,
  initialEscrowTransactions,
} from './mockData.js'
import {
  fetchTasksFromDb,
  insertTaskToDb,
  fetchEscrowFromDb,
  insertEscrowToDb,
  updateEscrowStatusInDb,
  updateTaskInDb,
  deleteTaskFromDb,
  approveProofOfWorkInDb,
  fetchNearbyWorkersFromDb,
  getDeletedTaskIds,
  markTaskAsDeleted,
  unmarkDeletedTask,
  isTaskActive,
} from '../../lib/databaseService.js'
import { supabase } from '../../lib/supabaseClient.js'
import { appPath } from '../../lib/routes.js'
import BerandaView from './views/BerandaView.jsx'
import KanbanView from './views/KanbanView.jsx'
import RadarMitraView from './views/RadarMitraView.jsx'
import PostingTugasView from './views/PostingTugasView.jsx'
import DanaEscrowView from './views/DanaEscrowView.jsx'
import PusatBantuanView from './views/PusatBantuanView.jsx'
import DataTugasView from './views/DataTugasView.jsx'
import PengaturanView from './views/PengaturanView.jsx'
import ProofModal from './modals/ProofModal.jsx'
import EscrowDetailModal from './modals/EscrowDetailModal.jsx'
import DisputeModal from './modals/DisputeModal.jsx'
import TaskDetailView from './views/TaskDetailView.jsx'
import EditTaskModal from './modals/EditTaskModal.jsx'
import DeleteTaskModal from './modals/DeleteTaskModal.jsx'
import OnboardingScreen from '../common/OnboardingScreen.jsx'
import TaskChatView from '../common/TaskChatView.jsx'
import {
  buildChatRoomKey,
  fetchChatMessages,
  readLocalChatMessages,
  subscribeToRealtimeChat,
} from '../../lib/chatService.js'
import { completeOnboarding, getStoredUser, hasPendingOnboarding, isDemoUser } from '../../lib/userSession.js'
import { fetchUserSettings, saveUserSettings } from '../../lib/userSettingsService.js'
import './ClientDashboard.css'

function ClientDashboard() {
  const storedUser = getStoredUser()
  const demoAccount = isDemoUser(storedUser)
  const [showOnboarding, setShowOnboarding] = useState(() => hasPendingOnboarding(storedUser))

  const [currentMenu, setCurrentMenu] = useState(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search)
      const menuFromUrl = urlParams.get('menu')
      if (menuFromUrl) return menuFromUrl
      const saved = sessionStorage.getItem('relink_client_menu')
      return saved || 'beranda'
    } catch {
      return 'beranda'
    }
  }) // 'beranda' | 'kanban' | 'data_tugas' | 'radar' | 'new_task' | 'escrow' | 'bantuan' | 'task_detail'
  const [previousMenu, setPreviousMenu] = useState('kanban')
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(true)

  // Sinkronisasi menu aktif ke sessionStorage & URL query agar saat refresh tetap di halaman tersebut
  useEffect(() => {
    try {
      sessionStorage.setItem('relink_client_menu', currentMenu)
      const url = new URL(window.location)
      if (url.searchParams.get('menu') !== currentMenu) {
        url.searchParams.set('menu', currentMenu)
        window.history.replaceState({}, '', url)
      }
    } catch { }
  }, [currentMenu])

  // Inisialisasi tasks dari localStorage agar aksi hapus/edit bertahan saat refresh
  const [tasks, setTasks] = useState(() => {
    try {
      const deletedIds = getDeletedTaskIds()
      const saved = localStorage.getItem('relink_tasks')
      if (saved !== null) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (task) =>
              isTaskActive(task, deletedIds) &&
              (demoAccount || String(task.client_id) === String(storedUser?.id))
          )
        }
      }
      return demoAccount
        ? initialTaskBoard.filter((t) => isTaskActive(t, deletedIds))
        : []
    } catch {
      return []
    }
  })

  // Sinkronisasi persistensi setiap ada perubahan tasks
  useEffect(() => {
    try {
      localStorage.setItem('relink_tasks', JSON.stringify(tasks))
      window.dispatchEvent(new CustomEvent('relink_tasks_updated', { detail: tasks }))
    } catch (e) {
      console.warn('Gagal sinkron tasks ke localStorage:', e)
    }
  }, [tasks])
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedProofTask, setSelectedProofTask] = useState(null)
  const [selectedTaskForDetail, setSelectedTaskForDetail] = useState(null)
  const [signatureApproved, setSignatureApproved] = useState(false)
  const [showProofModal, setShowProofModal] = useState(false)
  const [actionSuccessMsg, setActionSuccessMsg] = useState('')
  const [releaseSuccess, setReleaseSuccess] = useState(null)
  const [isReleasingEscrow, setIsReleasingEscrow] = useState(false)

  // State Modal Edit & Hapus Tugas Global (Dinamis untuk semua tampilan)
  const [taskToEdit, setTaskToEdit] = useState(null)
  const [taskToDelete, setTaskToDelete] = useState(null)
  const [isProcessingTask, setIsProcessingTask] = useState(false)

  // Navigasi ke Detail Task di Main Section (bukan modal overlay)
  const handleOpenTaskDetail = (task, fromMenu = 'kanban') => {
    setSelectedTaskForDetail(task)
    setPreviousMenu(fromMenu)
    setCurrentMenu('task_detail')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Handler: Simpan Edit Tugas secara Global & Dinamis
  async function handleSaveEditTask(taskId, updatedFields) {
    setIsProcessingTask(true)
    await updateTaskInDb(taskId, updatedFields)
    setTasks((prev) =>
      prev.map((item) => {
        if (item.id === taskId || item.task_code === taskId) {
          const updated = {
            ...item,
            title: updatedFields.title,
            category:
              updatedFields.category === 'teknis'
                ? 'Teknis & Perangkat'
                : updatedFields.category === 'administrasi'
                  ? 'Administrasi'
                  : 'Operasional Toko',
            tier: updatedFields.tier,
            budget: Number(updatedFields.budget),
            statusBadge: updatedFields.status,
            column:
              updatedFields.status === 'Completed'
                ? 'overdue'
                : updatedFields.status === 'Proof Review'
                  ? 'due_week'
                  : 'current',
            checklist: updatedFields.checklist,
            acceptanceChecklist: updatedFields.checklist.map((txt, idx) => ({
              id: `c-edit-${idx}`,
              text: txt,
              done: item.acceptanceChecklist?.[idx]?.done || false,
            })),
          }
          if (selectedTaskForDetail?.id === taskId) {
            setSelectedTaskForDetail(updated)
          }
          return updated
        }
        return item
      })
    )
    setIsProcessingTask(false)
    setTaskToEdit(null)
    setActionSuccessMsg(`Perubahan data tugas #${taskId} berhasil disimpan!`)
    setTimeout(() => setActionSuccessMsg(''), 5000)
  }

  // Handler: Hapus Tugas secara Global & Dinamis (Permanen di Supabase & Local)
  async function handleConfirmDeleteTask(taskOrId) {
    setIsProcessingTask(true)
    const isObj = typeof taskOrId === 'object' && taskOrId !== null
    const targetId = isObj ? taskOrId.id : taskOrId
    const targetDbId = isObj ? taskOrId.db_id : null
    const targetCode = isObj ? (taskOrId.task_code || taskOrId.code) : null
    const displayLabel = targetCode || targetId

    // 1. Catat ke daftar ID yang terhapus permanen (tombstone)
    markTaskAsDeleted([targetId, targetDbId, targetCode, taskOrId])

    // 2. Filter state lokal dan perbarui relink_tasks di localStorage
    const deletedIds = getDeletedTaskIds()
    const updated = tasks.filter((item) => isTaskActive(item, deletedIds))
    setTasks(updated)
    try {
      localStorage.setItem('relink_tasks', JSON.stringify(updated))
    } catch (e) {
      console.warn('Gagal simpan ke localStorage:', e)
    }

    // Bersihkan juga transaksi escrow yang terikat dengan tugas yang dihapus
    const targetTitle = isObj ? taskOrId.title : null
    setEscrowTransactions((prev) =>
      prev.filter(
        (e) =>
          e.taskId !== targetId &&
          e.taskId !== targetDbId &&
          e.taskId !== targetCode &&
          (!targetTitle || e.taskTitle !== targetTitle)
      )
    )

    // 3. Eksekusi penghapusan di Supabase
    await deleteTaskFromDb(taskOrId)

    if (
      selectedTaskForDetail?.id === targetId ||
      (targetDbId && selectedTaskForDetail?.db_id === targetDbId) ||
      (targetCode && selectedTaskForDetail?.code === targetCode)
    ) {
      setSelectedTaskForDetail(null)
      setCurrentMenu(previousMenu || 'kanban')
    }

    setIsProcessingTask(false)
    setTaskToDelete(null)
    setActionSuccessMsg(`Tugas #${String(displayLabel).replace(/^#/, '')} berhasil dihapus permanen dari sistem!`)
    setTimeout(() => setActionSuccessMsg(''), 5000)
  }

  // Handler: Toggle Checklist SOP secara Dinamis
  async function handleToggleChecklistItem(taskId, checklistIdx) {
    setTasks((prev) =>
      prev.map((item) => {
        if (item.id === taskId || item.task_code === taskId) {
          const currentList = item.acceptanceChecklist || []
          const updatedList = currentList.map((c, i) =>
            i === checklistIdx ? { ...c, done: !c.done } : c
          )
          const updated = { ...item, acceptanceChecklist: updatedList }
          if (selectedTaskForDetail?.id === taskId) {
            setSelectedTaskForDetail(updated)
          }
          updateTaskInDb(taskId, {
            checklist: updatedList.map((c) => (typeof c === 'string' ? c : c.text)),
          })
          return updated
        }
        return item
      })
    )
  }

  // Handler: Geser Status Papan Tugas Dinamis (misal di Kanban)
  async function handleMoveTaskStatus(taskId, newStatus) {
    if (newStatus === 'Proof Review') {
      const currentTask = tasks.find((t) => t.id === taskId || t.task_code === taskId)
      if (!currentTask?.proofSubmitted && !currentTask?.proofData) {
        setActionSuccessMsg('Tugas tidak dapat dipindahkan: Mitra pekerja harus mengirimkan bukti kerja terlebih dahulu.')
        setTimeout(() => setActionSuccessMsg(''), 4000)
        return
      }
    }

    const columnMapping = {
      Open: 'current',
      'In Progress': 'current',
      'Proof Review': 'due_week',
      Completed: 'overdue',
    }
    setTasks((prev) =>
      prev.map((item) => {
        if (item.id === taskId || item.task_code === taskId) {
          const updated = {
            ...item,
            statusBadge: newStatus,
            column: columnMapping[newStatus] || 'current',
          }
          if (selectedTaskForDetail?.id === taskId) {
            setSelectedTaskForDetail(updated)
          }
          updateTaskInDb(taskId, { status: newStatus })
          return updated
        }
        return item
      })
    )
    setActionSuccessMsg(`Status tugas #${taskId} dialihkan ke ${newStatus}!`)
    setTimeout(() => setActionSuccessMsg(''), 4000)
  }

  // State Rekening Escrow & Proteksi Transaksi (FR-401, FR-404, FR-501)
  const [escrowTransactions, setEscrowTransactions] = useState(
    demoAccount ? initialEscrowTransactions : []
  )
  const [escrowFilterTab, setEscrowFilterTab] = useState('all')
  const [escrowSearchQuery, setEscrowSearchQuery] = useState('')
  const [selectedEscrow, setSelectedEscrow] = useState(null)
  const [showEscrowModal, setShowEscrowModal] = useState(false)
  const [showDisputeModal, setShowDisputeModal] = useState(false)
  const [disputeReason, setDisputeReason] = useState('')

  // State Pengguna Aktif (dari Supabase / localStorage)
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('relink_user')
      return saved
        ? JSON.parse(saved)
        : { business_name: 'Toko Kue Bu Rina', full_name: 'Bu Rina', role: 'klien' }
    } catch {
      return { business_name: 'Toko Kue Bu Rina', full_name: 'Bu Rina', role: 'klien' }
    }
  })
  const [accountSettings, setAccountSettings] = useState(null)
  const [settingsLoaded, setSettingsLoaded] = useState(demoAccount)
  const [showUserMenu, setShowUserMenu] = useState(false)
  const [nearbyWorkers, setNearbyWorkers] = useState(initialNearbyWorkers)
  const [showNotifDropdown, setShowNotifDropdown] = useState(false)
  const [readNotifIds, setReadNotifIds] = useState([])
  const notifRef = useRef(null)
  const searchInputRef = useRef(null)
  const currentMenuRef = useRef(currentMenu)
  const typingTimerRef = useRef(null)

  const [chatMessages, setChatMessages] = useState(() =>
    readLocalChatMessages({ includeDemoSeed: demoAccount })
  )
  const [selectedChatRoomKey, setSelectedChatRoomKey] = useState('')
  const [chatTypingState, setChatTypingState] = useState(null)

  useEffect(() => {
    currentMenuRef.current = currentMenu
  }, [currentMenu])

  useEffect(() => {
    let isMounted = true

    async function loadInitialChat() {
      const list = await fetchChatMessages({
        includeDemoSeed: demoAccount,
        useSupabase: !demoAccount,
      })
      if (isMounted) setChatMessages(list)
    }

    loadInitialChat()

    const unsubscribe = subscribeToRealtimeChat({
      onMessagesChange: () => {
        if (!isMounted) return
        setChatMessages(readLocalChatMessages({ includeDemoSeed: demoAccount }))
      },
      onNewIncomingMessage: (msg) => {
        if (!isMounted || msg.sender_role !== 'mitra') return
        if (currentMenuRef.current !== 'chat') {
          setActionSuccessMsg(
            `Pesan baru dari ${msg.sender_name || 'Mitra'}: "${String(msg.content || '').slice(0, 60)}"`
          )
          setTimeout(() => setActionSuccessMsg(''), 5000)
        }
      },
      onTypingChange: (payload) => {
        if (!isMounted || payload.sender_role === 'klien') return
        setChatTypingState(payload.is_typing ? payload : null)
        if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
        if (payload.is_typing) {
          typingTimerRef.current = setTimeout(() => {
            if (isMounted) setChatTypingState(null)
          }, 3000)
        }
      },
    })

    return () => {
      isMounted = false
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
      unsubscribe()
    }
  }, [demoAccount])

  useEffect(() => {
    function handleOutsideClick(event) {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setShowNotifDropdown(false)
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setShowNotifDropdown(false)
        setShowUserMenu(false)
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  // Handler Keluar Akun (Logout)
  async function handleLogout() {
    try {
      await supabase.auth.signOut()
    } catch (e) {
      console.warn('Logout error', e)
    }
    localStorage.removeItem('relink_user')
    window.location.href = appPath('/masuk?peran=umkm')
  }

  // Handler Perbarui Profil & Pengaturan UMKM
  async function handleUpdateProfile(updatedData, settings) {
    const updatedUser = {
      ...currentUser,
      ...updatedData,
    }

    if (demoAccount) {
      setCurrentUser(updatedUser)
      setAccountSettings(settings)
      return
    }

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
    if (sessionError) throw sessionError
    const authUser = sessionData.session?.user
    if (!authUser || authUser.id !== currentUser.id) {
      throw new Error('Sesi login tidak valid. Silakan masuk kembali sebelum menyimpan pengaturan.')
    }

    const { error: profileError } = await supabase.from('profiles').upsert(
      {
        id: authUser.id,
        user_id: authUser.id,
        full_name: updatedUser.full_name,
        business_name: updatedUser.business_name,
        phone: updatedUser.phone,
        role: 'klien',
      },
      { onConflict: 'id' }
    )
    if (profileError) throw profileError

    await saveUserSettings(authUser.id, settings)
    setCurrentUser(updatedUser)
    setAccountSettings(settings)
    try {
      localStorage.setItem('relink_user', JSON.stringify(updatedUser))
    } catch (error) {
      console.warn('Profil tersimpan di Supabase, tetapi cache lokal gagal diperbarui:', error)
    }
    setActionSuccessMsg('Profil dan pengaturan toko berhasil diperbarui!')
    setTimeout(() => setActionSuccessMsg(''), 4000)
  }

  // Sinkronisasi data awal dari Supabase Database (dengan fallback data lokal)
  useEffect(() => {
    let isMounted = true

    // Cek session Supabase secara dinamis
    async function loadAccountData() {
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
        if (sessionError) throw sessionError
        const authUser = sessionData.session?.user

        if (!authUser || demoAccount) {
          if (isMounted) setSettingsLoaded(true)
          return
        }

        const [{ data: profile, error: profileError }, settings] = await Promise.all([
          supabase
            .from('profiles')
            .select('full_name, business_name, phone, role')
            .eq('id', authUser.id)
            .maybeSingle(),
          fetchUserSettings(authUser.id),
        ])
        if (profileError) throw profileError

        if (isMounted) {
          const meta = authUser.user_metadata || {}
          const rawProfileBiz = profile?.business_name
          const resolvedBusinessName =
            meta.business_name && (!rawProfileBiz || rawProfileBiz === 'Usaha Saya')
              ? meta.business_name
              : rawProfileBiz || meta.business_name || currentUser.business_name

          if (
            meta.business_name &&
            (!rawProfileBiz || rawProfileBiz === 'Usaha Saya')
          ) {
            supabase
              .from('profiles')
              .update({ business_name: meta.business_name })
              .eq('id', authUser.id)
              .then(() => { })
          }

          setCurrentUser((prev) => {
            const nextUser = {
              ...prev,
              id: authUser.id,
              email: authUser.email,
              business_name: resolvedBusinessName,
              full_name: profile?.full_name || meta.full_name || prev.full_name,
              phone: profile?.phone || meta.phone || prev.phone,
              role: profile?.role || prev.role,
            }
            try {
              localStorage.setItem('relink_user', JSON.stringify(nextUser))
            } catch { }
            return nextUser
          })
          setAccountSettings(settings)
        }
      } catch (error) {
        console.error('Gagal memuat profil dan pengaturan dari Supabase:', error)
        if (isMounted) {
          setActionSuccessMsg('Pengaturan belum dapat dimuat dari Supabase. Periksa konfigurasi dan tabel database.')
          setTimeout(() => {
            if (isMounted) setActionSuccessMsg('')
          }, 5000)
        }
      } finally {
        if (isMounted) setSettingsLoaded(true)
      }
    }

    loadAccountData()

    async function loadDataFromSupabase() {
      try {
        const [dbTasks, dbEscrow, dbWorkers] = await Promise.all([
          fetchTasksFromDb({
            clientId: demoAccount ? null : currentUser?.id,
            includeMockData: demoAccount,
          }),
          fetchEscrowFromDb({
            clientId: demoAccount ? null : currentUser?.id,
            includeMockData: demoAccount,
          }),
          fetchNearbyWorkersFromDb(),
        ])
        if (isMounted) {
          if (Array.isArray(dbWorkers) && dbWorkers.length > 0) {
            setNearbyWorkers(dbWorkers)
          }
          if (Array.isArray(dbTasks)) {
            const deletedIds = getDeletedTaskIds()
            const activeDbTasks = dbTasks.filter((t) => isTaskActive(t, deletedIds))
            const savedLocal = localStorage.getItem('relink_tasks')

            if (savedLocal !== null) {
              try {
                const parsed = JSON.parse(savedLocal).filter(
                  (t) =>
                    isTaskActive(t, deletedIds) &&
                    (demoAccount || String(t.client_id) === String(currentUser?.id))
                )
                const merged = new Map()
                  ;[...activeDbTasks, ...parsed].forEach((task) => {
                    merged.set(String(task.id || task.task_code), task)
                  })
                const accountTasks = Array.from(merged.values())
                setTasks(accountTasks)
                localStorage.setItem('relink_tasks', JSON.stringify(accountTasks))
              } catch {
                setTasks(activeDbTasks)
                localStorage.setItem('relink_tasks', JSON.stringify(activeDbTasks))
              }
            } else {
              setTasks(activeDbTasks)
              localStorage.setItem('relink_tasks', JSON.stringify(activeDbTasks))
            }
          }
          if (Array.isArray(dbEscrow) && dbEscrow.length > 0) {
            setEscrowTransactions(dbEscrow)
          }
        }
      } catch (err) {
        console.warn('[Relink Supabase] Menggunakan data lokal cadangan:', err)
      }
    }
    loadDataFromSupabase()

    // Realtime Supabase Channel untuk Sinkronisasi Otomatis Data Tugas & Escrow
    let realtimeChannel = null
    try {
      realtimeChannel = supabase
        .channel('relink_realtime_dashboard')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'tasks' },
          async () => {
            const freshTasks = await fetchTasksFromDb({
              clientId: demoAccount ? null : currentUser?.id,
              includeMockData: demoAccount,
            })
            if (isMounted && Array.isArray(freshTasks)) {
              const deletedIds = getDeletedTaskIds()
              const active = freshTasks.filter(
                (t) =>
                  isTaskActive(t, deletedIds) &&
                  (demoAccount || String(t.client_id) === String(currentUser?.id))
              )
              setTasks(active)
              localStorage.setItem('relink_tasks', JSON.stringify(active))
            }
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'escrow_transactions' },
          async () => {
            const freshEscrow = await fetchEscrowFromDb({
              clientId: demoAccount ? null : currentUser?.id,
              includeMockData: demoAccount,
            })
            if (isMounted && freshEscrow?.length > 0) setEscrowTransactions(freshEscrow)
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'proofs_of_work' },
          async () => {
            const freshTasks = await fetchTasksFromDb({
              clientId: demoAccount ? null : currentUser?.id,
              includeMockData: demoAccount,
            })
            if (isMounted && Array.isArray(freshTasks)) {
              const deletedIds = getDeletedTaskIds()
              const active = freshTasks.filter(
                (t) =>
                  isTaskActive(t, deletedIds) &&
                  (demoAccount || String(t.client_id) === String(currentUser?.id))
              )
              setTasks(active)
              localStorage.setItem('relink_tasks', JSON.stringify(active))
            }
          }
        )
        .subscribe()
    } catch (e) {
      console.warn('[Relink] Realtime subscription init error:', e)
    }

    return () => {
      isMounted = false
      if (realtimeChannel) supabase.removeChannel(realtimeChannel)
    }
  }, [currentUser?.id, demoAccount])

  function resolveDefaultTaskCategory(settingsObj, userObj) {
    let customList = Array.isArray(settingsObj?.customTaskCategories)
      ? settingsObj.customTaskCategories
      : []
    if (customList.length === 0) {
      try {
        const savedCats = localStorage.getItem(`relink_custom_task_cats_${userObj?.id || 'guest'}`)
        if (savedCats) {
          const parsed = JSON.parse(savedCats)
          if (Array.isArray(parsed)) customList = parsed
        }
      } catch { }
    }
    const savedDefault =
      settingsObj?.defaultTaskCategory ||
      (() => {
        try {
          return localStorage.getItem(`relink_default_task_cat_${userObj?.id || 'guest'}`) || ''
        } catch {
          return ''
        }
      })()
    if (savedDefault && customList.some((cat) => cat.value === savedDefault)) {
      return savedDefault
    }
    return ''
  }

  // Form State untuk Buat Tugas Baru
  const [customCategories, setCustomCategories] = useState(() => {
    if (
      Array.isArray(accountSettings?.customTaskCategories) &&
      accountSettings.customTaskCategories.length > 0
    ) {
      return accountSettings.customTaskCategories
    }
    try {
      const saved = localStorage.getItem(`relink_custom_task_cats_${currentUser?.id || 'guest'}`)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) return parsed
      }
    } catch { }
    return []
  })
  const [defaultTaskCategory, setDefaultTaskCategory] = useState(() =>
    resolveDefaultTaskCategory(accountSettings, currentUser)
  )
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskCategory, setNewTaskCategory] = useState(() =>
    resolveDefaultTaskCategory(accountSettings, currentUser)
  )
  const [newTaskLocation, setNewTaskLocation] = useState(
    () => (currentUser?.business_name ? `${currentUser.business_name}` : '')
  )
  const [newTaskDueDate, setNewTaskDueDate] = useState('Hari ini, 18:00 WIB')
  const [newTaskWorkersNeeded, setNewTaskWorkersNeeded] = useState(1)
  const [newTaskIsTandem, setNewTaskIsTandem] = useState(false)
  const [newTaskChecklist, setNewTaskChecklist] = useState([
    'Tugas diselesaikan sesuai instruksi operasional',
    'Area kerja dibersihkan setelah selesai',
  ])
  const [newChecklistInput, setNewChecklistInput] = useState('')
  const [selectedTierLevel, setSelectedTierLevel] = useState('tier_1')
  const [invitedWorker, setInvitedWorker] = useState(null)

  useEffect(() => {
    const resolvedDefault = resolveDefaultTaskCategory(accountSettings, currentUser)
    setDefaultTaskCategory(resolvedDefault)
    setNewTaskCategory(resolvedDefault)
  }, [accountSettings?.defaultTaskCategory, accountSettings?.customTaskCategories, currentUser?.id])

  useEffect(() => {
    if (
      Array.isArray(accountSettings?.customTaskCategories) &&
      accountSettings.customTaskCategories.length > 0
    ) {
      setCustomCategories(accountSettings.customTaskCategories)
    }
  }, [accountSettings?.customTaskCategories])

  async function handleAddCustomCategory(rawLabel) {
    const label = String(rawLabel || '').trim()
    if (!label) return null

    const existing = customCategories.find(
      (cat) => cat.label.toLowerCase() === label.toLowerCase()
    )
    if (existing) {
      setNewTaskCategory(existing.value)
      return existing.value
    }

    const slug =
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || `kategori-${Date.now()}`
    let value = `custom:${slug}`
    if (customCategories.some((cat) => cat.value === value)) {
      value = `custom:${slug}-${Date.now()}`
    }

    const updatedCustomCategories = [...customCategories, { value, label }]
    setCustomCategories(updatedCustomCategories)
    setNewTaskCategory(value)

    try {
      localStorage.setItem(
        `relink_custom_task_cats_${currentUser?.id || 'guest'}`,
        JSON.stringify(updatedCustomCategories)
      )
    } catch { }

    const nextSettings = {
      ...(accountSettings || {}),
      customTaskCategories: updatedCustomCategories,
    }
    setAccountSettings(nextSettings)
    if (!demoAccount && currentUser?.id) {
      try {
        await saveUserSettings(currentUser.id, nextSettings)
      } catch (err) {
        console.warn('Gagal menyimpan kategori kustom ke Supabase:', err)
      }
    }

    setActionSuccessMsg(`Kategori bidang "${label}" berhasil ditambahkan!`)
    setTimeout(() => setActionSuccessMsg(''), 4000)
    return value
  }

  async function handleSetDefaultTaskCategory(categoryValue) {
    setDefaultTaskCategory(categoryValue)
    try {
      localStorage.setItem(`relink_default_task_cat_${currentUser?.id || 'guest'}`, categoryValue)
    } catch { }
    const nextSettings = { ...(accountSettings || {}), defaultTaskCategory: categoryValue }
    setAccountSettings(nextSettings)
    if (!demoAccount && currentUser?.id) {
      try {
        await saveUserSettings(currentUser.id, nextSettings)
      } catch (err) {
        console.warn('Gagal menyimpan default kategori ke Supabase:', err)
      }
    }
    setActionSuccessMsg('Kategori bidang default untuk posting tugas berhasil disimpan!')
    setTimeout(() => setActionSuccessMsg(''), 4000)
  }

  useEffect(() => {
    if (accountSettings?.address || currentUser?.business_name) {
      const fullLocation = [
        currentUser?.business_name,
        accountSettings?.address,
        accountSettings?.city,
      ]
        .filter(Boolean)
        .join(', ')
      if (fullLocation && !newTaskLocation) {
        setNewTaskLocation(fullLocation)
      }
    }
  }, [accountSettings?.address, accountSettings?.city, currentUser?.business_name])

  const tierCategoryRateMap = {
    tier_1: { operasional: 35000, display: 35000, logistik: 40000, administrasi: 45000, teknis: 65000 },
    tier_2: { operasional: 45000, display: 45000, logistik: 50000, administrasi: 55000, teknis: 85000 },
    tier_3: { operasional: 60000, display: 60000, logistik: 65000, administrasi: 75000, teknis: 110000 },
  }
  const baseRate = tierCategoryRateMap[selectedTierLevel]?.[newTaskCategory] || 45000
  const estimatedBudget = newTaskIsTandem
    ? Math.round((baseRate * 1.5 + baseRate * 0.8 * (newTaskWorkersNeeded - 1)) * 1.0)
    : baseRate * newTaskWorkersNeeded

  // Filter tugas untuk Kanban
  const filteredTasks = tasks.filter((t) =>
    t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.workerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.code.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const currentTasks = filteredTasks.filter(
    (t) =>
      (t.column === 'current' || t.statusBadge === 'In Progress') &&
      t.statusBadge !== 'Proof Review' &&
      t.statusBadge !== 'Completed' &&
      t.status !== 'review' &&
      t.status !== 'completed'
  )
  const dueWeekTasks = filteredTasks.filter(
    (t) => t.column === 'due_week' || t.statusBadge === 'Proof Review' || t.status === 'review'
  )
  const overdueTasks = filteredTasks.filter(
    (t) => t.column === 'overdue' || t.statusBadge === 'Completed' || t.status === 'completed'
  )

  function markTaskCompletedLocally(task) {
    if (!task) return

    const identifiers = [task.id, task.db_id, task.task_code, task.code]
      .filter(Boolean)
      .map((value) => String(value).replace(/^#/, ''))
    const updatedTasks = tasks.map((item) => {
      const itemIdentifiers = [item.id, item.db_id, item.task_code, item.code]
        .filter(Boolean)
        .map((value) => String(value).replace(/^#/, ''))
      const matches = identifiers.some((identifier) => itemIdentifiers.includes(identifier))
        || item.title === task.title

      return matches
        ? { ...item, column: 'overdue', statusBadge: 'Completed', status: 'completed' }
        : item
    })

    setTasks(updatedTasks)
    try {
      localStorage.setItem('relink_tasks', JSON.stringify(updatedTasks))
      window.dispatchEvent(new CustomEvent('relink_tasks_updated', { detail: updatedTasks }))
    } catch (error) {
      console.warn('Gagal menyinkronkan tugas selesai ke dashboard mitra:', error)
    }
  }

  // Handler: Approve Bukti Kerja & TTD
  async function handleApproveProof(taskToApprove) {
    if (!signatureApproved) {
      setActionSuccessMsg('Silakan centang persetujuan tanda tangan digital sebelum mencairkan dana.')
      setTimeout(() => setActionSuccessMsg(''), 4000)
      return
    }

    const relatedEscrow = escrowTransactions.find(
      (item) =>
        item.taskId === taskToApprove.id ||
        item.taskId === taskToApprove.db_id ||
        item.taskId === taskToApprove.task_code ||
        item.taskTitle === taskToApprove.title
    )

    try {
      if (!demoAccount) {
        if (relatedEscrow) {
          const escrowResult = await updateEscrowStatusInDb(relatedEscrow.id, 'released')
          if (!escrowResult.success) throw new Error('Status dana escrow gagal diperbarui.')
        }

        const taskResult = await updateTaskInDb(
          taskToApprove.db_id || taskToApprove.id || taskToApprove.task_code,
          { status: 'completed' }
        )
        if (!taskResult.success) throw new Error(taskResult.error || 'Status pekerjaan gagal diperbarui.')

        await approveProofOfWorkInDb(
          taskToApprove.db_id || taskToApprove.id || taskToApprove.task_code,
          `Tertanda secara digital oleh ${currentUser?.full_name || 'Pemilik Usaha'} (${currentUser?.business_name || 'UMKM'})`
        )
      }

      markTaskCompletedLocally(taskToApprove)
      setEscrowTransactions((prev) =>
        prev.map((item) =>
          item.taskId === taskToApprove.id ||
            item.taskId === taskToApprove.db_id ||
            item.taskId === taskToApprove.task_code ||
            item.taskTitle === taskToApprove.title
            ? {
              ...item,
              status: 'released',
              statusLabel: 'Selesai & Dicairkan',
              statusBadgeColor: 'blue',
              autoReleaseHoursLeft: null,
            }
            : item
        )
      )

      setShowProofModal(false)
      setSelectedProofTask(null)
      setSignatureApproved(false)
      setReleaseSuccess({
        taskTitle: taskToApprove.title,
        workerName: taskToApprove.workerName || relatedEscrow?.workerName || 'Mitra',
        amount: Number(relatedEscrow?.amount || taskToApprove.budget) || 0,
      })
    } catch (error) {
      console.error('[Relink Escrow] Gagal menyelesaikan pekerjaan:', error)
      setActionSuccessMsg(`Pekerjaan belum dapat diselesaikan: ${error.message}`)
      setTimeout(() => setActionSuccessMsg(''), 5000)
    }
  }

  // Handler: Lepas Dana Escrow Langsung
  async function handleReleaseEscrow(escrowItem) {
    if (isReleasingEscrow) return
    setIsReleasingEscrow(true)

    try {
      const relatedTask = tasks.find((task) =>
        task.id === escrowItem.taskId ||
        task.db_id === escrowItem.taskId ||
        task.task_code === escrowItem.taskId ||
        task.title === escrowItem.taskTitle
      )

      if (!demoAccount) {
        const escrowResult = await updateEscrowStatusInDb(escrowItem.id, 'released')
        if (!escrowResult.success) throw new Error('Status dana escrow gagal diperbarui.')

        const taskId = relatedTask?.db_id || relatedTask?.id || escrowItem.taskId
        if (taskId) {
          const taskResult = await updateTaskInDb(taskId, { status: 'completed' })
          if (!taskResult.success) throw new Error(taskResult.error || 'Status pekerjaan gagal diperbarui.')
        }
      }

      markTaskCompletedLocally(
        relatedTask || { id: escrowItem.taskId, title: escrowItem.taskTitle }
      )
      setEscrowTransactions((prev) =>
        prev.map((item) =>
          item.id === escrowItem.id
            ? {
              ...item,
              status: 'released',
              statusLabel: 'Selesai & Dicairkan',
              statusBadgeColor: 'blue',
              autoReleaseHoursLeft: null,
            }
            : item
        )
      )
      setShowEscrowModal(false)
      setSelectedEscrow(null)
      setReleaseSuccess({
        taskTitle: escrowItem.taskTitle,
        workerName: escrowItem.workerName || 'Mitra',
        amount: Number(escrowItem.amount) || 0,
      })
    } catch (error) {
      console.error('[Relink Escrow] Gagal melepas dana:', error)
      setActionSuccessMsg(`Dana belum berhasil dilepas: ${error.message}`)
      setTimeout(() => setActionSuccessMsg(''), 5000)
    } finally {
      setIsReleasingEscrow(false)
    }
  }

  // Handler: Ajukan Sengketa / Klaim Garansi 100% Relink
  async function handleReportDispute(e) {
    e.preventDefault()
    if (!disputeReason.trim()) {
      setActionSuccessMsg('Silakan tuliskan kriteria yang belum sesuai atau kendala yang dihadapi.')
      setTimeout(() => setActionSuccessMsg(''), 4000)
      return
    }
    if (!demoAccount && selectedEscrow?.id) {
      await updateEscrowStatusInDb(selectedEscrow.id, 'disputed')
    }
    setEscrowTransactions((prev) =>
      prev.map((item) =>
        item.id === selectedEscrow.id
          ? {
            ...item,
            status: 'disputed',
            statusLabel: 'Dalam Mediasi Tim Relink',
            statusBadgeColor: 'pink',
            checklistSummary: `Laporan: ${disputeReason}`,
          }
          : item,
      ),
    )
    setShowDisputeModal(false)
    setShowEscrowModal(false)
    setDisputeReason('')
    setActionSuccessMsg(
      `Laporan kendala transaksi ${selectedEscrow.id} telah diterima. Garansi Perlindungan UMKM aktif — Tim Mediasi Relink akan menengahi dalam maks. 48 jam.`,
    )
    setTimeout(() => setActionSuccessMsg(''), 6000)
  }

  // Perhitungan Data Escrow Dinamis
  const totalHeldEscrow = (escrowTransactions || [])
    .filter((t) => t?.status === 'held' || t?.status === 'review' || t?.status === 'under_review')
    .reduce((sum, t) => sum + (Number(t?.amount) || 0), 0)
  const totalReviewEscrow = (escrowTransactions || [])
    .filter((t) => t?.status === 'review' || t?.status === 'under_review')
    .reduce((sum, t) => sum + (Number(t?.amount) || 0), 0)
  const reviewCount = (escrowTransactions || []).filter(
    (t) => t?.status === 'review' || t?.status === 'under_review'
  ).length
  const heldCount = (escrowTransactions || []).filter((t) => t?.status === 'held').length
  const releasedCount = (escrowTransactions || []).filter((t) => t?.status === 'released').length
  const disputeCount = (escrowTransactions || []).filter((t) => t?.status === 'disputed').length

  const releasedEscrowAmount = (escrowTransactions || [])
    .filter((t) => t?.status === 'released')
    .reduce((sum, t) => sum + (Number(t?.amount) || 0), 0)
  const additionalCompletedTasksAmount = (tasks || [])
    .filter((task) => task.column === 'overdue' || task.statusBadge === 'Completed' || task.status === 'completed')
    .filter((task) => !(escrowTransactions || []).some((tx) => tx.id === task.id || tx.taskId === task.id || tx.taskTitle === task.title))
    .reduce((sum, task) => sum + (Number(task.budget) || 0), 0)
  const totalReleasedAmount = releasedEscrowAmount + additionalCompletedTasksAmount

  const disputedAmount = (escrowTransactions || [])
    .filter((t) => t?.status === 'disputed')
    .reduce((sum, t) => sum + (Number(t?.amount) || 0), 0)

  // Saldo Dana Garansi (pool garansi awal Rp500.000 + kontribusi proteksi garansi 5% per tugas aktif/selesai - klaim sengketa)
  const accumulatedGuaranteeFee = Math.round(
    (tasks || []).reduce((sum, task) => sum + (Number(task.budget) || 0) * 0.05, 0)
  )
  const totalGuaranteeBalance = Math.max(0, 500000 + accumulatedGuaranteeFee - disputedAmount)

  const filteredEscrowTransactions = (escrowTransactions || []).filter((tx) => {
    if (!tx) return false
    const matchesTab =
      escrowFilterTab === 'all'
        ? true
        : tx.status === escrowFilterTab || (escrowFilterTab === 'review' && tx.status === 'under_review')
    const q = (escrowSearchQuery || searchQuery || '').toLowerCase()
    const id = (tx.id || '').toLowerCase()
    const taskTitle = (tx.taskTitle || '').toLowerCase()
    const workerName = (tx.workerName || tx.mitraName || '').toLowerCase()
    const paymentGatewayRef = (tx.paymentGatewayRef || '').toLowerCase()
    const matchesQuery =
      id.includes(q) ||
      taskTitle.includes(q) ||
      workerName.includes(q) ||
      paymentGatewayRef.includes(q)
    return matchesTab && matchesQuery
  })

  // Handler: Buat Tugas Baru
  async function handleCreateTask(e) {
    e.preventDefault()
    if (!newTaskTitle.trim()) {
      setActionSuccessMsg('Judul tugas tidak boleh kosong.')
      setTimeout(() => setActionSuccessMsg(''), 4000)
      return
    }
    if (!newTaskCategory) {
      setActionSuccessMsg('Silakan tambahkan dan pilih Kategori Bidang terlebih dahulu.')
      setTimeout(() => setActionSuccessMsg(''), 4000)
      return
    }

    const generatedCode = `TSK-${Math.floor(100 + Math.random() * 900)}`
    const generatedEscrowCode = `ESC-${Math.floor(1000 + Math.random() * 9000)}`
    const tierLabel = selectedTierLevel === 'tier_3' ? 'Tier 3' : selectedTierLevel === 'tier_2' ? 'Tier 2' : 'Tier 1'
    const resolvedLocation = newTaskLocation.trim() || currentUser?.business_name || 'Lokasi UMKM Terdaftar'
    const resolvedDueDate = newTaskDueDate || 'Hari ini, 18:00 WIB'
    unmarkDeletedTask(generatedCode)

    const createdTask = {
      id: generatedCode,
      task_code: generatedCode,
      client_id: currentUser?.id,
      code: `#${generatedCode}`,
      statusBadge: 'In Progress',
      title: newTaskTitle,
      category:
        customCategories.find((cat) => cat.value === newTaskCategory)?.label ||
        (newTaskCategory === 'teknis'
          ? 'Teknis & Perangkat'
          : newTaskCategory === 'administrasi'
            ? 'Administrasi & Data'
            : newTaskCategory === 'display'
              ? 'Penataan Display'
              : newTaskCategory === 'logistik'
                ? 'Logistik & Pengiriman'
                : 'Operasional Toko'),
      description: 'Tugas baru diposting ke radar mitra sekitar dalam radius 1–5 km.',
      priority: 'Urgent',
      tier: tierLabel,
      workersNeeded: newTaskWorkersNeeded,
      isTandem: newTaskIsTandem,
      location: resolvedLocation,
      dueDate: resolvedDueDate,
      createdAt: new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }),
      column: 'current',
      workerName: invitedWorker ? `${invitedWorker.name} (Undangan)` : 'Mitra Terdekat',
      workerPhoto: technicianPhoto,
      budget: estimatedBudget,
      dateRange: resolvedDueDate,
      acceptanceChecklist: newTaskChecklist.map((item, idx) => ({
        id: `c-new-${idx}`,
        text: item,
        done: false,
      })),
      proofData: null,
    }

    setTasks((prev) => [createdTask, ...prev])
    // Tambahkan pencatatan dana ke rekening escrow secara dinamis
    const newEscrow = {
      id: generatedEscrowCode,
      taskId: generatedCode,
      taskTitle: newTaskTitle,
      workerName: invitedWorker ? invitedWorker.name : 'Mitra Terdekat (Pencarian)',
      tier: tierLabel,
      amount: estimatedBudget,
      platformFee: 2500,
      guaranteeFee: 0,
      date: 'Hari ini',
      status: 'held',
      statusLabel: 'Tertahan di Escrow Relink',
      statusBadgeColor: 'mint',
      paymentGatewayRef: `PGW-${Math.floor(100000 + Math.random() * 900000)}`,
      releaseCondition: 'Otomatis cair setelah checklist diterima & bukti disetujui UMKM',
      checklistSummary: `${newTaskChecklist.length} butir acceptance criteria aktif`,
    }
    setEscrowTransactions((prev) => [newEscrow, ...prev])

    const dbTaskResult = await insertTaskToDb({
      taskCode: generatedCode,
      title: newTaskTitle,
      category: newTaskCategory,
      tier: tierLabel,
      budget: estimatedBudget,
      workersNeeded: newTaskWorkersNeeded,
      isTandem: newTaskIsTandem,
      checklist: newTaskChecklist,
      location: resolvedLocation,
      dueDate: resolvedDueDate,
      clientId: currentUser?.id,
    })

    if (dbTaskResult?.success && dbTaskResult.data?.id) {
      const insertedDbId = dbTaskResult.data.id
      setTasks((prev) =>
        prev.map((t) => (t.id === generatedCode ? { ...t, db_id: insertedDbId } : t))
      )
      if (!demoAccount) {
        await insertEscrowToDb({
          ...newEscrow,
          taskDbId: insertedDbId,
          clientId: currentUser?.id,
        })
      }
    }

    setNewTaskTitle('')
    setNewTaskWorkersNeeded(1)
    setNewTaskIsTandem(false)
    setInvitedWorker(null)
    setCurrentMenu('kanban')
    setActionSuccessMsg(`Tugas baru #${generatedCode} berhasil diposting! Dana Rp${estimatedBudget.toLocaleString('id-ID')} diamankan di Escrow Relink.`)
    setTimeout(() => setActionSuccessMsg(''), 5000)
  }

  function addChecklistItem() {
    if (newChecklistInput.trim()) {
      setNewTaskChecklist([...newTaskChecklist, newChecklistInput.trim()])
      setNewChecklistInput('')
    }
  }

  function removeChecklistItem(idx) {
    setNewTaskChecklist(newTaskChecklist.filter((_, i) => i !== idx))
  }

  // Notifikasi Dinamis untuk Topbar UMKM
  const clientNotifications = [
    ...dueWeekTasks.map((task) => ({
      id: `notif-review-${task.id}`,
      type: 'proof_submitted',
      title: 'Bukti Kerja Menunggu Review',
      message: `${task.workerName || 'Mitra'} telah mengirim bukti untuk tugas "${task.title}".`,
      createdAt: task.dueDate || 'Baru saja',
      action: () => {
        setSelectedProofTask(task)
        setShowProofModal(true)
      },
    })),
    ...escrowTransactions
      .filter((tx) => tx.status === 'disputed')
      .map((tx) => ({
        id: `notif-dispute-${tx.id}`,
        type: 'payout',
        title: 'Sengketa Dalam Mediasi',
        message: `Transaksi ${tx.id} (${tx.taskTitle}) sedang ditinjau tim mediasi Relink.`,
        createdAt: tx.createdAt || 'Hari ini',
        action: () => setCurrentMenu('escrow'),
      })),
    ...currentTasks.slice(0, 3).map((task) => {
      const hasAssignedWorker =
        Boolean(task.workerId) ||
        (task.workerName &&
          task.workerName !== 'Menunggu Mitra' &&
          task.workerName !== 'Mitra Terdekat')
      return {
        id: `notif-active-${task.id}`,
        type: 'info',
        title: hasAssignedWorker ? 'Tugas Sedang Berjalan' : 'Tugas Menunggu Mitra',
        message: hasAssignedWorker
          ? `"${task.title}" sedang dikerjakan oleh ${task.workerName}.`
          : `"${task.title}" sudah diposting dan menunggu mitra mengambil tugas.`,
        createdAt: task.createdAt || `Tenggat: ${task.dueDate || 'Hari ini'}`,
        action: () => handleOpenTaskDetail(task, 'beranda'),
      }
    }),
  ]
  const unreadClientNotifCount = clientNotifications.filter(
    (n) => !readNotifIds.includes(n.id)
  ).length

  const visibleClientChatRoomKeys = new Set(
    (tasks || []).filter(Boolean).map((t) => buildChatRoomKey(t))
  )
  const unreadChatCount = chatMessages.filter(
    (m) =>
      m.sender_role === 'mitra' &&
      !m.is_read &&
      (visibleClientChatRoomKeys.has(m.room_key) ||
        (currentUser?.id && String(m.client_id || '') === String(currentUser.id)))
  ).length

  return (
    <div className="admin-clean-app">
      {showOnboarding && (
        <OnboardingScreen
          onFinish={async () => {
            try {
              await completeOnboarding(currentUser)
              setShowOnboarding(false)
            } catch (error) {
              console.error('Gagal menyimpan penyelesaian onboarding UMKM:', error)
              setActionSuccessMsg(error.message || 'Status onboarding gagal disimpan.')
            }
          }}
          role="umkm"
        />
      )}
      {/* 1. SIDEBAR NAVY DENGAN PENGELOMPOKAN MENU */}
      <aside className={`admin-navy-sidebar${isSidebarExpanded ? ' admin-navy-sidebar--expanded' : ' admin-navy-sidebar--collapsed'}`}>
        <button
          aria-label={isSidebarExpanded ? 'Perkecil sidebar' : 'Perbesar sidebar'}
          className="sidebar-collapse-edge-btn"
          onClick={() => setIsSidebarExpanded(!isSidebarExpanded)}
          title={isSidebarExpanded ? 'Perkecil Sidebar' : 'Perbesar Sidebar'}
          type="button"
        >
          <Icon name={isSidebarExpanded ? 'chevron-left' : 'chevron-right'} size={14} />
        </button>

        {/* Brand Logo Header */}
        <div className="sidebar-brand-wrapper">
          <button
            aria-label="Relink Admin, kembali ke beranda dashboard"
            className="sidebar-brand-link"
            onClick={() => setCurrentMenu('beranda')}
            type="button"
          >
            <img
              alt="Relink Logo"
              className="sidebar-brand-icon"
              src={relinkIcon}
            />
            {isSidebarExpanded && <span className="sidebar-brand-name">Relink Admin</span>}
          </button>
        </div>

        {/* Menu Navigasi Berkelompok */}
        <nav className="sidebar-categories">
          <div className="sidebar-group">
            {isSidebarExpanded && <span className="group-label">Menu Utama</span>}
            <button
              className={`sidebar-nav-item${currentMenu === 'beranda' || (currentMenu === 'task_detail' && previousMenu === 'beranda') ? ' sidebar-nav-item--active' : ''}`}
              onClick={() => setCurrentMenu('beranda')}
              title="Dashboard Beranda"
              type="button"
            >
              <Icon name="home" size={18} />
              {isSidebarExpanded && <span>Beranda</span>}
            </button>

            <button
              className={`sidebar-nav-item${currentMenu === 'kanban' || (currentMenu === 'task_detail' && previousMenu === 'kanban') ? ' sidebar-nav-item--active' : ''}`}
              onClick={() => setCurrentMenu('kanban')}
              title="Kanban Tugas"
              type="button"
            >
              <Icon name="briefcase" size={18} />
              {isSidebarExpanded && <span>Kanban Tugas</span>}
              {isSidebarExpanded && <span className="nav-counter-pill">{tasks.length}</span>}
            </button>

            <button
              className={`sidebar-nav-item${currentMenu === 'data_tugas' || (currentMenu === 'task_detail' && previousMenu === 'data_tugas') ? ' sidebar-nav-item--active' : ''}`}
              onClick={() => setCurrentMenu('data_tugas')}
              title="Manajemen & Kelola Data Tugas"
              type="button"
            >
              <Icon name="sliders" size={18} />
              {isSidebarExpanded && <span>Data Tugas</span>}
              {isSidebarExpanded && <span className="nav-counter-pill">{tasks.length}</span>}
            </button>

            <button
              className={`sidebar-nav-item${currentMenu === 'radar' ? ' sidebar-nav-item--active' : ''}`}
              onClick={() => setCurrentMenu('radar')}
              title="Radar Mitra Terdekat"
              type="button"
            >
              <Icon name="pin" size={18} />
              {isSidebarExpanded && <span>Radar Mitra</span>}
            </button>

            <button
              className={`sidebar-nav-item${currentMenu === 'new_task' ? ' sidebar-nav-item--active' : ''}`}
              onClick={() => setCurrentMenu('new_task')}
              title="Posting Tugas Baru"
              type="button"
            >
              <Icon name="plus" size={18} />
              {isSidebarExpanded && <span>Posting Tugas</span>}
            </button>
          </div>

          <div className="sidebar-group">
            {isSidebarExpanded && <span className="group-label">Layanan</span>}
            <button
              className={`sidebar-nav-item${currentMenu === 'escrow' ? ' sidebar-nav-item--active' : ''}`}
              onClick={() => setCurrentMenu('escrow')}
              title="Dana Escrow & Proteksi Transaksi"
              type="button"
            >
              <Icon name="shield" size={18} />
              {isSidebarExpanded && <span>Dana Escrow</span>}
              {isSidebarExpanded && (
                <span className="nav-counter-pill nav-counter-pill--escrow">
                  {reviewCount + heldCount}
                </span>
              )}
            </button>

            <button
              className={`sidebar-nav-item${currentMenu === 'chat' ? ' sidebar-nav-item--active' : ''}`}
              onClick={() => setCurrentMenu('chat')}
              title="Chat & Koordinasi Panduan Tugas dengan Mitra"
              type="button"
            >
              <Icon name="chat" size={18} />
              {isSidebarExpanded && <span>Chat Mitra</span>}
              {isSidebarExpanded && unreadChatCount > 0 && (
                <span className="nav-counter-pill">{unreadChatCount}</span>
              )}
            </button>

            <button
              className={`sidebar-nav-item${currentMenu === 'bantuan' ? ' sidebar-nav-item--active' : ''}`}
              onClick={() => setCurrentMenu('bantuan')}
              title="Pusat Bantuan & Layanan Garansi"
              type="button"
            >
              <Icon name="users" size={18} />
              {isSidebarExpanded && <span>Pusat Bantuan</span>}
            </button>
          </div>

          <div className="sidebar-group sidebar-group--bottom">
            {isSidebarExpanded && <span className="group-label">Pengaturan</span>}
            <button
              className={`sidebar-nav-item${currentMenu === 'pengaturan' ? ' sidebar-nav-item--active' : ''}`}
              onClick={() => setCurrentMenu('pengaturan')}
              title="Pengaturan Profil UMKM, Jam Operasional & Escrow"
              type="button"
            >
              <Icon name="settings" size={18} />
              {isSidebarExpanded && <span>Pengaturan</span>}
            </button>
          </div>
        </nav>
      </aside>

      {/* 2. KONTEN KANVAS UTAMA */}
      <div className="admin-body-canvas">
        {/* TOP BAR NAVY MENYATU DENGAN SIDEBAR (STICKY TOP) */}
        <header className="admin-navy-topbar">
          <div className="topbar-brand-mobile">
            <button
              aria-label="Relink Admin, kembali ke beranda dashboard"
              className="topbar-brand-link"
              onClick={() => setCurrentMenu('beranda')}
              type="button"
            >
              <img
                alt="Relink Logo"
                className="topbar-brand-icon"
                src={relinkIcon}
              />
              <span className="topbar-brand-name">Relink Admin</span>
            </button>
          </div>

          <div className="topbar-search">
            <Icon name="search" size={16} />
            <input
              ref={searchInputRef}
              aria-label="Cari tugas atau mitra"
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search product, task, or mitra..."
              type="text"
              value={searchQuery}
            />
            <span className="search-shortcut-badge">⌘ K</span>
          </div>

          <div className="topbar-actions">
            <button
              aria-label="Chat Mitra"
              className={`topbar-action-icon${currentMenu === 'chat' ? ' topbar-action-icon--active' : ''}`}
              onClick={() => setCurrentMenu('chat')}
              title="Chat & Koordinasi Mitra Realtime"
              type="button"
            >
              <Icon name="chat" size={18} />
              {unreadChatCount > 0 && (
                <span className="topbar-notif-badge">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>

            <div className="topbar-notif-wrapper" ref={notifRef}>
              <button
                aria-expanded={showNotifDropdown}
                aria-label="Notifikasi"
                className={`topbar-action-icon${showNotifDropdown ? ' topbar-action-icon--active' : ''}`}
                onClick={() => {
                  setShowUserMenu(false)
                  setShowNotifDropdown((prev) => !prev)
                }}
                title="Notifikasi"
                type="button"
              >
                <Icon name="bell" size={18} />
                {unreadClientNotifCount > 0 && (
                  <span className="topbar-notif-badge">
                    {unreadClientNotifCount > 9 ? '9+' : unreadClientNotifCount}
                  </span>
                )}
              </button>

              {showNotifDropdown && (
                <div className="topbar-notif-dropdown" role="region" aria-label="Daftar Notifikasi UMKM">
                  <div className="notif-dropdown-header">
                    <div className="notif-dropdown-title-wrap">
                      <strong>Notifikasi</strong>
                      {unreadClientNotifCount > 0 && (
                        <span className="notif-unread-pill">{unreadClientNotifCount} baru</span>
                      )}
                    </div>
                    {unreadClientNotifCount > 0 && (
                      <button
                        className="notif-mark-all-btn"
                        onClick={() => setReadNotifIds(clientNotifications.map((n) => n.id))}
                        type="button"
                      >
                        Tandai dibaca
                      </button>
                    )}
                  </div>

                  <div className="notif-dropdown-list">
                    {clientNotifications.length === 0 ? (
                      <div className="notif-empty-state">
                        <div className="notif-empty-icon">
                          <Icon name="bell" size={20} />
                        </div>
                        <strong>Belum ada notifikasi</strong>
                        <p>
                          Update tugas baru, bukti kerja yang perlu di-ACC, dan status escrow akan tampil di sini.
                        </p>
                      </div>
                    ) : (
                      clientNotifications.map((notif) => {
                        const isUnread = !readNotifIds.includes(notif.id)
                        return (
                          <button
                            key={notif.id}
                            className={`notif-item ${isUnread ? 'notif-item--unread' : ''}`}
                            onClick={() => {
                              setReadNotifIds((prev) =>
                                prev.includes(notif.id) ? prev : [...prev, notif.id]
                              )
                              setShowNotifDropdown(false)
                              notif.action?.()
                            }}
                            type="button"
                          >
                            <div className={`notif-item-icon notif-item-icon--${notif.type}`}>
                              <Icon
                                name={
                                  notif.type === 'proof_submitted'
                                    ? 'check-circle'
                                    : notif.type === 'payout'
                                      ? 'shield'
                                      : 'briefcase'
                                }
                                size={16}
                              />
                            </div>
                            <div className="notif-item-content">
                              <div className="notif-item-top">
                                <strong>{notif.title}</strong>
                                {isUnread && <span className="notif-item-unread-dot" />}
                              </div>
                              <p>{notif.message}</p>
                              <div className="notif-item-meta">
                                <small>{notif.createdAt}</small>
                              </div>
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>

                  <div className="notif-dropdown-footer">
                    <button
                      className="notif-footer-link"
                      onClick={() => {
                        setShowNotifDropdown(false)
                        setCurrentMenu('kanban')
                      }}
                      type="button"
                    >
                      Lihat Semua Tugas di Kanban &rarr;
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              aria-label="Pusat Bantuan"
              className={`topbar-action-icon topbar-action-icon--help${currentMenu === 'bantuan' ? ' topbar-action-icon--active' : ''}`}
              onClick={() => setCurrentMenu('bantuan')}
              title="Pusat Bantuan & Layanan Garansi"
              type="button"
            >
              <Icon name="shield" size={18} />
            </button>

            <div className="topbar-user-wrapper">
              <button
                aria-expanded={showUserMenu}
                aria-label="Profil dan Pengaturan Akun"
                className="topbar-user-capsule"
                onClick={() => setShowUserMenu(!showUserMenu)}
                type="button"
              >
                <div className="topbar-avatar-circle">
                  {(currentUser.business_name || 'UMKM').slice(0, 2).toUpperCase()}
                </div>
                <div className="topbar-user-info">
                  <strong>{currentUser.business_name || 'Toko Kue Bu Rina'}</strong>
                  <small>{currentUser.full_name || 'Admin UMKM'}</small>
                </div>
                <Icon
                  className={`topbar-chevron ${showUserMenu ? 'topbar-chevron--open' : ''}`}
                  name="chevron-down"
                  size={14}
                />
              </button>

              {showUserMenu && (
                <div className="topbar-user-dropdown">
                  <div className="dropdown-user-header">
                    <strong>{currentUser.business_name}</strong>
                    <small>{currentUser.email || 'Akun UMKM Terverifikasi'}</small>
                  </div>
                  <div className="dropdown-divider" />
                  <button
                    className="dropdown-item"
                    onClick={() => {
                      setShowUserMenu(false)
                      setCurrentMenu('data_tugas')
                    }}
                    type="button"
                  >
                    <Icon name="sliders" size={16} />
                    <span>Kelola Data Tugas</span>
                  </button>
                  <button
                    className="dropdown-item"
                    onClick={() => {
                      setShowUserMenu(false)
                      setCurrentMenu('pengaturan')
                    }}
                    type="button"
                  >
                    <Icon name="settings" size={16} />
                    <span>Pengaturan Toko &amp; Akun</span>
                  </button>
                  <button
                    className="dropdown-item"
                    onClick={() => {
                      setShowUserMenu(false)
                      setCurrentMenu('bantuan')
                    }}
                    type="button"
                  >
                    <Icon name="users" size={16} />
                    <span>Pusat Bantuan & SOP</span>
                  </button>
                  <button
                    className="dropdown-item dropdown-item--logout"
                    onClick={handleLogout}
                    type="button"
                  >
                    <Icon name="logout" size={16} />
                    <span>Keluar Akun (Logout)</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* NOTIFIKASI TOAST */}
        {actionSuccessMsg && (
          <div aria-live="polite" className="admin-clean-toast">
            <Icon name="check" size={16} />
            <span>{actionSuccessMsg}</span>
          </div>
        )}

        {/* ======================================================== */}
        {/* MODULAR VIEWS PER MENU */}
        {/* ======================================================== */}
        {currentMenu === 'beranda' && (
          <BerandaView
            escrowTransactions={escrowTransactions}
            isDemoAccount={demoAccount}
            onDeleteTask={setTaskToDelete}
            onEditTask={setTaskToEdit}
            onOpenTaskDetail={(task) => handleOpenTaskDetail(task, 'beranda')}
            setCurrentMenu={setCurrentMenu}
            setSelectedProofTask={setSelectedProofTask}
            setShowProofModal={setShowProofModal}
            tasks={tasks}
            totalHeldEscrow={totalHeldEscrow}
          />
        )}

        {currentMenu === 'kanban' && (
          <KanbanView
            currentTasks={currentTasks}
            dueWeekTasks={dueWeekTasks}
            onDeleteTask={setTaskToDelete}
            onEditTask={setTaskToEdit}
            onMoveStatus={handleMoveTaskStatus}
            onOpenTaskDetail={(task) => handleOpenTaskDetail(task, 'kanban')}
            overdueTasks={overdueTasks}
            searchQuery={searchQuery}
            setCurrentMenu={setCurrentMenu}
            setSelectedProofTask={setSelectedProofTask}
            setSearchQuery={setSearchQuery}
            setShowProofModal={setShowProofModal}
          />
        )}

        {currentMenu === 'data_tugas' && (
          <DataTugasView
            globalSearchQuery={searchQuery}
            onDeleteTask={setTaskToDelete}
            onEditTask={setTaskToEdit}
            onOpenTaskDetail={(task) => handleOpenTaskDetail(task, 'data_tugas')}
            setActionSuccessMsg={setActionSuccessMsg}
            setCurrentMenu={setCurrentMenu}
            setSelectedProofTask={setSelectedProofTask}
            setShowProofModal={setShowProofModal}
            setTasks={setTasks}
            tasks={tasks}
          />
        )}

        {currentMenu === 'task_detail' && selectedTaskForDetail && (
          <TaskDetailView
            onBack={() => {
              setCurrentMenu(previousMenu || 'kanban')
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            onDeleteTask={setTaskToDelete}
            onEditTask={setTaskToEdit}
            onOpenChat={(task) => {
              setSelectedChatRoomKey(buildChatRoomKey(task))
              setCurrentMenu('chat')
            }}
            onOpenProofModal={(task) => {
              setSelectedProofTask(task)
              setShowProofModal(true)
            }}
            onToggleChecklist={handleToggleChecklistItem}
            previousMenu={previousMenu}
            setCurrentMenu={setCurrentMenu}
            task={selectedTaskForDetail}
          />
        )}

        {currentMenu === 'radar' && (
          <RadarMitraView
            globalSearchQuery={searchQuery}
            onSelectWorker={(worker) => {
              setInvitedWorker(worker)
              setNewTaskTitle(`Bantuan Jasa ${worker.role} bersama ${worker.name}`)
              setSelectedTierLevel(
                worker.tier === 'Tier 3' ? 'tier_3' : worker.tier === 'Tier 2' ? 'tier_2' : 'tier_1'
              )
              setCurrentMenu('new_task')
            }}
            setCurrentMenu={setCurrentMenu}
            setNewTaskTitle={setNewTaskTitle}
            workers={nearbyWorkers}
          />
        )}

        {currentMenu === 'new_task' && (
          <PostingTugasView
            addChecklistItem={addChecklistItem}
            businessCategory={accountSettings?.category || ''}
            customCategories={customCategories}
            defaultTaskCategory={defaultTaskCategory}
            estimatedBudget={estimatedBudget}
            handleCreateTask={handleCreateTask}
            invitedWorker={invitedWorker}
            newChecklistInput={newChecklistInput}
            onAddCustomCategory={handleAddCustomCategory}
            newTaskCategory={newTaskCategory}
            newTaskChecklist={newTaskChecklist}
            newTaskDueDate={newTaskDueDate}
            newTaskLocation={newTaskLocation}
            newTaskTitle={newTaskTitle}
            newTaskWorkersNeeded={newTaskWorkersNeeded}
            onClearInvitedWorker={() => setInvitedWorker(null)}
            onSetDefaultCategory={handleSetDefaultTaskCategory}
            removeChecklistItem={removeChecklistItem}
            selectedTierLevel={selectedTierLevel}
            setCurrentMenu={setCurrentMenu}
            setNewChecklistInput={setNewChecklistInput}
            setNewTaskCategory={setNewTaskCategory}
            setNewTaskDueDate={setNewTaskDueDate}
            setNewTaskIsTandem={setNewTaskIsTandem}
            setNewTaskLocation={setNewTaskLocation}
            setNewTaskTitle={setNewTaskTitle}
            setNewTaskWorkersNeeded={setNewTaskWorkersNeeded}
            setSelectedTierLevel={setSelectedTierLevel}
          />
        )}

        {currentMenu === 'escrow' && (
          <DanaEscrowView
            disputeCount={disputeCount}
            disputedAmount={disputedAmount}
            escrowFilterTab={escrowFilterTab}
            escrowSearchQuery={escrowSearchQuery}
            escrowTransactions={escrowTransactions}
            filteredEscrowTransactions={filteredEscrowTransactions}
            handleReleaseEscrow={handleReleaseEscrow}
            isReleasingEscrow={isReleasingEscrow}
            heldCount={heldCount}
            releasedCount={releasedCount}
            reviewCount={reviewCount}
            setEscrowFilterTab={setEscrowFilterTab}
            setEscrowSearchQuery={setEscrowSearchQuery}
            setSelectedEscrow={setSelectedEscrow}
            setShowEscrowModal={setShowEscrowModal}
            totalGuaranteeBalance={totalGuaranteeBalance}
            totalHeldEscrow={totalHeldEscrow}
            totalReleasedAmount={totalReleasedAmount}
            totalReviewEscrow={totalReviewEscrow}
          />
        )}

        {currentMenu === 'chat' && (
          <TaskChatView
            currentUser={currentUser}
            messages={chatMessages.filter(
              (m) =>
                visibleClientChatRoomKeys.has(m.room_key) ||
                (currentUser?.id && String(m.client_id || '') === String(currentUser.id))
            )}
            onNavigateTaskAction={(room) => {
              const matchedTask = tasks.find((t) => buildChatRoomKey(t) === room.roomKey)
              if (matchedTask) {
                handleOpenTaskDetail(matchedTask, 'chat')
              } else {
                setCurrentMenu('kanban')
              }
            }}
            onSelectRoom={setSelectedChatRoomKey}
            onShowToast={(msg) => {
              setActionSuccessMsg(msg)
              setTimeout(() => setActionSuccessMsg(''), 4000)
            }}
            selectedRoomKey={selectedChatRoomKey}
            tasks={tasks}
            typingState={chatTypingState}
            useSupabase={!demoAccount}
            viewerRole="klien"
          />
        )}

        {currentMenu === 'bantuan' && (
          <PusatBantuanView
            setActionSuccessMsg={setActionSuccessMsg}
            setCurrentMenu={setCurrentMenu}
            tasks={tasks}
          />
        )}

        {currentMenu === 'pengaturan' && (
          <PengaturanView
            key={`${currentUser.id || 'guest'}-${settingsLoaded ? 'loaded' : 'loading'}`}
            currentUser={currentUser}
            isDemoAccount={demoAccount}
            isSettingsLoaded={settingsLoaded}
            settings={accountSettings}
            onUpdateProfile={handleUpdateProfile}
            setActionSuccessMsg={setActionSuccessMsg}
          />
        )}
      </div>

      {/* 3. MOBILE & TABLET BOTTOM APP NAVIGATION BAR */}
      <nav aria-label="Navigasi Menu Aplikasi" className="mobile-bottom-nav">
        <button
          className={`bottom-nav-item${currentMenu === 'beranda' ? ' bottom-nav-item--active' : ''}`}
          onClick={() => {
            setCurrentMenu('beranda')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          type="button"
        >
          <Icon name="home" size={20} />
          <span>Beranda</span>
        </button>

        <button
          className={`bottom-nav-item${currentMenu === 'kanban' ? ' bottom-nav-item--active' : ''}`}
          onClick={() => {
            setCurrentMenu('kanban')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          type="button"
        >
          <div className="bottom-nav-icon-wrap">
            <Icon name="briefcase" size={20} />
            {tasks.length > 0 && <span className="bottom-nav-badge">{tasks.length}</span>}
          </div>
          <span>Kanban</span>
        </button>

        <button
          className={`bottom-nav-item bottom-nav-item--center${currentMenu === 'new_task' ? ' bottom-nav-item--active' : ''}`}
          onClick={() => {
            setCurrentMenu('new_task')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          title="Posting Tugas Baru"
          type="button"
        >
          <div className="bottom-nav-fab">
            <Icon name="plus" size={20} />
          </div>
          <span>Posting</span>
        </button>

        <button
          className={`bottom-nav-item${currentMenu === 'data_tugas' ? ' bottom-nav-item--active' : ''}`}
          onClick={() => {
            setCurrentMenu('data_tugas')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          type="button"
        >
          <Icon name="sliders" size={20} />
          <span>Data</span>
        </button>

        <button
          className={`bottom-nav-item${currentMenu === 'radar' ? ' bottom-nav-item--active' : ''}`}
          onClick={() => {
            setCurrentMenu('radar')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          type="button"
        >
          <Icon name="pin" size={20} />
          <span>Radar</span>
        </button>

        <button
          className={`bottom-nav-item${currentMenu === 'escrow' ? ' bottom-nav-item--active' : ''}`}
          onClick={() => {
            setCurrentMenu('escrow')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          type="button"
        >
          <div className="bottom-nav-icon-wrap">
            <Icon name="shield" size={20} />
            {reviewCount + heldCount > 0 && (
              <span className="bottom-nav-badge bottom-nav-badge--mint">
                {reviewCount + heldCount}
              </span>
            )}
          </div>
          <span>Escrow</span>
        </button>
      </nav>

      {/* ======================================================== */}
      {/* MODULAR MODALS */}
      {/* ======================================================== */}
      {showProofModal && selectedProofTask && (
        <ProofModal
          currentUser={currentUser}
          handleApproveProof={handleApproveProof}
          onOpenDispute={(task) => {
            const matchedEscrow = escrowTransactions.find(
              (item) =>
                item.taskId === task.id ||
                item.taskId === task.db_id ||
                item.taskId === task.task_code ||
                item.taskTitle === task.title
            )
            setSelectedEscrow(
              matchedEscrow || {
                id: task.task_code || task.id,
                taskId: task.id,
                taskTitle: task.title,
                workerName: task.workerName || 'Mitra Relink',
                amount: task.budget || 0,
              }
            )
            setShowProofModal(false)
            setShowDisputeModal(true)
          }}
          selectedProofTask={selectedProofTask}
          setShowProofModal={setShowProofModal}
          setSignatureApproved={setSignatureApproved}
          signatureApproved={signatureApproved}
        />
      )}

      {releaseSuccess && (
        <div className="proof-modal-overlay">
          <section
            aria-labelledby="release-success-title"
            aria-modal="true"
            className="proof-modal-card"
            role="alertdialog"
          >
            <header className="proof-modal-header">
              <div>
                <h2 id="release-success-title">Pekerjaan berhasil diselesaikan</h2>
                <small>Dana escrow telah dilepas untuk mitra</small>
              </div>
              <button
                aria-label="Tutup notifikasi"
                className="btn-close-modal"
                onClick={() => setReleaseSuccess(null)}
                type="button"
              >
                ✕
              </button>
            </header>
            <div className="escrow-modal-body">
              <div className="escrow-modal-alert escrow-modal-alert--success">
                <Icon name="check" size={18} />
                <div>
                  <strong>Dana berhasil dilepas</strong>
                  <p>
                    Pekerjaan <strong>{releaseSuccess.taskTitle}</strong> untuk{' '}
                    <strong>{releaseSuccess.workerName}</strong> telah ditandai selesai.
                    Dana escrow sebesar{' '}
                    <strong>Rp{releaseSuccess.amount.toLocaleString('id-ID')}</strong>{' '}
                    sudah dilepas.
                  </p>
                </div>
              </div>
            </div>
            <footer className="escrow-modal-footer">
              <button
                autoFocus
                className="button button--pink"
                onClick={() => setReleaseSuccess(null)}
                type="button"
              >
                Selesai
              </button>
            </footer>
          </section>
        </div>
      )}

      {showEscrowModal && selectedEscrow && (
        <EscrowDetailModal
          handleReleaseEscrow={handleReleaseEscrow}
          isReleasingEscrow={isReleasingEscrow}
          selectedEscrow={selectedEscrow}
          setSelectedEscrow={setSelectedEscrow}
          setShowDisputeModal={setShowDisputeModal}
          setShowEscrowModal={setShowEscrowModal}
        />
      )}

      {showDisputeModal && selectedEscrow && (
        <DisputeModal
          disputeReason={disputeReason}
          handleReportDispute={handleReportDispute}
          selectedEscrow={selectedEscrow}
          setDisputeReason={setDisputeReason}
          setShowDisputeModal={setShowDisputeModal}
        />
      )}

      {/* MODAL GLOBAL: EDIT TUGAS DINAMIS */}
      {taskToEdit && (
        <EditTaskModal
          isProcessing={isProcessingTask}
          onClose={() => setTaskToEdit(null)}
          onSave={handleSaveEditTask}
          task={taskToEdit}
        />
      )}

      {/* MODAL GLOBAL: HAPUS TUGAS DINAMIS */}
      {taskToDelete && (
        <DeleteTaskModal
          isProcessing={isProcessingTask}
          onClose={() => setTaskToDelete(null)}
          onConfirm={handleConfirmDeleteTask}
          task={taskToDelete}
        />
      )}
    </div>
  )
}

export default ClientDashboard
