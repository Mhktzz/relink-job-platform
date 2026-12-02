import { useState } from 'react'
import Icon from '../../common/Icon.jsx'

function PostingTugasView({
  setCurrentMenu,
  handleCreateTask,
  newTaskTitle,
  setNewTaskTitle,
  newTaskCategory,
  setNewTaskCategory,
  customCategories = [],
  onAddCustomCategory = () => { },
  defaultTaskCategory = 'operasional',
  onSetDefaultCategory = () => { },
  businessCategory = '',
  newTaskLocation = '',
  setNewTaskLocation = () => { },
  newTaskDueDate = 'Hari ini, 18:00 WIB',
  setNewTaskDueDate = () => { },
  newTaskWorkersNeeded,
  setNewTaskWorkersNeeded,
  setNewTaskIsTandem,
  selectedTierLevel,
  setSelectedTierLevel,
  newTaskChecklist,
  removeChecklistItem,
  newChecklistInput,
  setNewChecklistInput,
  addChecklistItem,
  estimatedBudget,
  invitedWorker = null,
  onClearInvitedWorker = () => { },
}) {
  const [isAddingCustomCategory, setIsAddingCustomCategory] = useState(false)
  const [customCategoryInput, setCustomCategoryInput] = useState('')

  const handleSaveCustomCategory = async () => {
    const trimmed = customCategoryInput.trim()
    if (!trimmed) return
    await onAddCustomCategory(trimmed)
    setCustomCategoryInput('')
    setIsAddingCustomCategory(false)
  }

  return (
    <main className="dashboard-content-flow">
      <div className="content-heading-bar">
        <div>
          <h1>Smart Task Posting</h1>
          <p>Formulir posting kebutuhan UMKM dengan penyesuaian tier dan opsi Paket Tandem.</p>
        </div>
      </div>

      {invitedWorker && (
        <div className="tandem-callout" style={{ marginBottom: 0 }}>
          <div className="tandem-callout__top" style={{ justifyContent: 'space-between', width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <Icon name="star" size={20} />
              <div>
                <strong>Mitra Dipilih dari Radar: {invitedWorker.name} ({invitedWorker.tier})</strong>
                <p>Keahlian: {(invitedWorker.skills || []).join(', ')} · Tarif estimasi Rp{Number(invitedWorker.ratePerTask || 0).toLocaleString('id-ID')}/tugas</p>
              </div>
            </div>
            <button
              className="button button--outline-dark button--sm"
              onClick={onClearInvitedWorker}
              type="button"
            >
              Ganti / Umum
            </button>
          </div>
        </div>
      )}

      <div className="task-posting-layout">
        <form className="task-posting-form" onSubmit={handleCreateTask}>
          <div className="form-group">
            <label htmlFor="task-title">Judul Kebutuhan Pekerjaan</label>
            <input
              id="task-title"
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Contoh: Packing 150 Boks Kue / Perbaikan Mesin Kasir Toko"
              required
              type="text"
              value={newTaskTitle}
            />
            <small className="form-help">Tulis ringkas kebutuhan Anda agar mitra langsung memahami.</small>
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="task-category">Kategori Bidang</label>
              <select
                id="task-category"
                onChange={(e) => {
                  const val = e.target.value
                  if (val === '__add_custom__') {
                    setIsAddingCustomCategory(true)
                    return
                  }
                  setNewTaskCategory(val)
                }}
                required
                value={newTaskCategory}
              >
                <option value="">
                  {customCategories.length === 0
                    ? '-- Belum ada kategori --'
                    : '-- Pilih Kategori Bidang --'}
                </option>
                {customCategories.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
                <option value="__add_custom__">+ Tambah Kategori Bidang Baru...</option>
              </select>

              {isAddingCustomCategory && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    marginTop: '8px',
                    padding: '12px',
                    borderRadius: '14px',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <input
                    autoFocus
                    onChange={(e) => setCustomCategoryInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleSaveCustomCategory()
                      } else if (e.key === 'Escape') {
                        setIsAddingCustomCategory(false)
                        setCustomCategoryInput('')
                      }
                    }}
                    placeholder="Contoh: Desain Kemasan, Kurir, Kebersihan"
                    style={{ width: '100%', minHeight: '40px' }}
                    type="text"
                    value={customCategoryInput}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'flex-end' }}>
                    <button
                      className="button button--outline-dark button--sm"
                      onClick={() => {
                        setIsAddingCustomCategory(false)
                        setCustomCategoryInput('')
                      }}
                      style={{ minHeight: '34px', padding: '6px 14px', fontSize: '12px' }}
                      type="button"
                    >
                      Batal
                    </button>
                    <button
                      className="button button--pink button--sm"
                      disabled={!customCategoryInput.trim()}
                      onClick={handleSaveCustomCategory}
                      style={{ minHeight: '34px', padding: '6px 16px', fontSize: '12px' }}
                      type="button"
                    >
                      Simpan
                    </button>
                  </div>
                </div>
              )}

              <div
                className="form-help"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  marginTop: '6px',
                  flexWrap: 'wrap',
                }}
              >
                {newTaskCategory && newTaskCategory === defaultTaskCategory ? (
                  <span style={{ color: '#0b6148', fontWeight: 600 }}>
                    ✓ Kategori default{businessCategory ? ` (${businessCategory})` : ''}
                  </span>
                ) : newTaskCategory ? (
                  <button
                    onClick={() => onSetDefaultCategory(newTaskCategory)}
                    style={{
                      background: 'transparent',
                      border: 0,
                      padding: 0,
                      color: 'var(--pink)',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                    type="button"
                  >
                    Jadikan kategori default
                  </button>
                ) : (
                  <span style={{ color: '#64748b' }}>
                    Belum ada kategori bidang yang ditambahkan
                  </span>
                )}
                {!isAddingCustomCategory && (
                  <button
                    onClick={() => setIsAddingCustomCategory(true)}
                    style={{
                      background: 'transparent',
                      border: 0,
                      padding: 0,
                      color: 'var(--navy)',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                    type="button"
                  >
                    + Tambah kategori
                  </button>
                )}
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="task-workers">Jumlah Pekerja Dibutuhkan</label>
              <input
                id="task-workers"
                max="10"
                min="1"
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10) || 1
                  setNewTaskWorkersNeeded(val)
                  if (val >= 2) {
                    setNewTaskIsTandem(true)
                  } else {
                    setNewTaskIsTandem(false)
                  }
                }}
                type="number"
                value={newTaskWorkersNeeded}
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label htmlFor="task-location">Lokasi Pengerjaan Tugas</label>
              <input
                id="task-location"
                onChange={(e) => setNewTaskLocation(e.target.value)}
                placeholder="Contoh: Toko Kue Bu Rina, Jl. Tebet Timur No. 12"
                required
                type="text"
                value={newTaskLocation}
              />
            </div>

            <div className="form-group">
              <label htmlFor="task-due-date">Target Selesai (Tenggat)</label>
              <select
                id="task-due-date"
                onChange={(e) => setNewTaskDueDate(e.target.value)}
                value={newTaskDueDate}
              >
                <option value="Hari ini, 15:00 WIB">Hari ini, 15:00 WIB</option>
                <option value="Hari ini, 18:00 WIB">Hari ini, 18:00 WIB</option>
                <option value="Hari ini, 21:00 WIB">Hari ini, 21:00 WIB</option>
                <option value="Besok, 09:00 WIB">Besok, 09:00 WIB</option>
                <option value="Besok, 17:00 WIB">Besok, 17:00 WIB</option>
              </select>
            </div>
          </div>

          {newTaskWorkersNeeded >= 2 && (
            <div className="tandem-callout">
              <div className="tandem-callout__top">
                <Icon name="users" size={20} />
                <div>
                  <strong>Paket Tandem Otomatis Aktif (1 Lead + {newTaskWorkersNeeded - 1} Anggota)</strong>
                  <p>1 Mitra Tier 3 (Pro) bertindak sebagai Quality Lead mendampingi pekerja Tier 1. Lebih hemat dan hasil terkontrol!</p>
                </div>
              </div>
            </div>
          )}

          <div className="form-group">
            <label>Pilihan Tingkat Kualifikasi Mitra (Auto-Leveling)</label>
            <div className="tier-selector-grid">
              <button
                className={`tier-option-card${selectedTierLevel === 'tier_1' ? ' tier-option-card--selected' : ''}`}
                onClick={() => setSelectedTierLevel('tier_1')}
                type="button"
              >
                <span className="badge-tag-discount">HEMAT 45%</span>
                <h4>Tier 1 (Basic)</h4>
                <p>Tugas standar & operasional. Dilindungi Garansi 100% Relink.</p>
                <strong>Mulai Rp35.000/tugas</strong>
              </button>

              <button
                className={`tier-option-card${selectedTierLevel === 'tier_2' ? ' tier-option-card--selected' : ''}`}
                onClick={() => setSelectedTierLevel('tier_2')}
                type="button"
              >
                <h4>Tier 2 (Terverifikasi)</h4>
                <p>Tugas teknis menengah. Rekam jejak rating ≥ 4.8.</p>
                <strong>Mulai Rp45.000/tugas</strong>
              </button>

              <button
                className={`tier-option-card${selectedTierLevel === 'tier_3' ? ' tier-option-card--selected' : ''}`}
                onClick={() => setSelectedTierLevel('tier_3')}
                type="button"
              >
                <h4>Tier 3 (Pro)</h4>
                <p>Keahlian tinggi & problem-solving teknis kompleks.</p>
                <strong>Mulai Rp60.000/tugas</strong>
              </button>
            </div>
          </div>

          <div className="form-group">
            <label>Checklist Kriteria Serah Terima (Acceptance Criteria)</label>
            <div className="checklist-builder">
              {newTaskChecklist.map((item, idx) => (
                <div className="checklist-item-row" key={idx}>
                  <span>✓ {item}</span>
                  <button
                    className="btn-remove-check"
                    onClick={() => removeChecklistItem(idx)}
                    title="Hapus kriteria"
                    type="button"
                  >
                    ✕
                  </button>
                </div>
              ))}

              <div className="add-checklist-row">
                <input
                  onChange={(e) => setNewChecklistInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addChecklistItem()
                    }
                  }}
                  placeholder="Tambah kriteria hasil kerja..."
                  type="text"
                  value={newChecklistInput}
                />
                <button className="button button--outline-dark button--sm" onClick={addChecklistItem} type="button">
                  Tambah
                </button>
              </div>
            </div>
          </div>

          <div className="form-submit-row">
            <button className="button button--pink button--lg" type="submit">
              Setor ke Escrow (Rp{estimatedBudget.toLocaleString('id-ID')}) & Posting
            </button>
          </div>
        </form>

        <aside className="task-posting-summary">
          <div className="summary-card">
            <h3>Rangkuman Biaya & Proteksi</h3>
            <div className="summary-row">
              <span>Estimasi Biaya Jasa:</span>
              <strong>Rp{estimatedBudget.toLocaleString('id-ID')}</strong>
            </div>
            <div className="summary-row">
              <span>Biaya Layanan Escrow:</span>
              <span>Rp2.500</span>
            </div>
            <div className="summary-divider" />
            <div className="summary-row summary-row--total">
              <span>Total Deposit Escrow:</span>
              <strong>Rp{(estimatedBudget + 2500).toLocaleString('id-ID')}</strong>
            </div>
          </div>
        </aside>
      </div>
    </main>
  )
}

export default PostingTugasView
