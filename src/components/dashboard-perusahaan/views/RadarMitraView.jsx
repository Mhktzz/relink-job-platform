import { useState } from 'react'
import Icon from '../../common/Icon.jsx'
import { initialNearbyWorkers } from '../mockData.js'

function RadarMitraView({
  workers = initialNearbyWorkers,
  setCurrentMenu,
  setNewTaskTitle,
  onSelectWorker,
  globalSearchQuery = '',
}) {
  const [tierFilter, setTierFilter] = useState('all')
  const [instantOnly, setInstantOnly] = useState(false)
  const [localSearch, setLocalSearch] = useState('')

  const effectiveQuery = (localSearch || globalSearchQuery).toLowerCase().trim()
  const filteredWorkers = workers.filter((worker) => {
    if (tierFilter !== 'all' && worker.tier !== tierFilter) return false
    if (instantOnly && worker.status !== 'Siap Kerja Instan') return false
    if (!effectiveQuery) return true
    return (
      (worker.name || '').toLowerCase().includes(effectiveQuery) ||
      (worker.role || '').toLowerCase().includes(effectiveQuery) ||
      (worker.tier || '').toLowerCase().includes(effectiveQuery) ||
      (worker.skills || []).some((skill) => skill.toLowerCase().includes(effectiveQuery))
    )
  })

  return (
    <main className="dashboard-content-flow">
      <div className="content-heading-bar">
        <div>
          <h1>Radar Mitra Terdekat (1–5 km)</h1>
          <p>Mitra berkeahlian di sekitar toko Anda. 30% slot teratas dicadangkan untuk Rising Star.</p>
        </div>
      </div>

      <section className="radar-filter-toolbar">
        <div className="escrow-ledger-header">
          <div className="escrow-filter-tabs">
            {[
              { id: 'all', label: `Semua Tier (${workers.length})` },
              { id: 'Tier 1', label: 'Tier 1 (Basic)' },
              { id: 'Tier 2', label: 'Tier 2 (Terverifikasi)' },
              { id: 'Tier 3', label: 'Tier 3 (Pro)' },
            ].map((tab) => (
              <button
                key={tab.id}
                className={`escrow-tab-btn${tierFilter === tab.id ? ' escrow-tab-btn--active' : ''}`}
                onClick={() => setTierFilter(tab.id)}
                type="button"
              >
                {tab.label}
              </button>
            ))}
            <button
              className={`escrow-tab-btn${instantOnly ? ' escrow-tab-btn--active' : ''}`}
              onClick={() => setInstantOnly((prev) => !prev)}
              type="button"
            >
              Siap Kerja Instan
            </button>
          </div>

          <div className="escrow-search-box">
            <Icon name="search" size={15} />
            <input
              aria-label="Cari mitra terdekat"
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Cari nama mitra atau keahlian..."
              type="text"
              value={localSearch}
            />
            {localSearch && (
              <button
                aria-label="Hapus pencarian mitra"
                className="btn-clear-escrow-search"
                onClick={() => setLocalSearch('')}
                type="button"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </section>

      {filteredWorkers.length === 0 ? (
        <div className="recent-orders-card" style={{ padding: '40px 24px', textAlign: 'center' }}>
          <h3 style={{ margin: '0 0 6px', color: 'var(--navy)' }}>Belum ada mitra yang cocok dengan filter</h3>
          <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: '13.5px' }}>
            Coba ubah filter Tier atau hapus kata kunci pencarian untuk melihat semua mitra di sekitar toko Anda.
          </p>
        </div>
      ) : (
      <div className="nearby-workers-grid">
        {filteredWorkers.map((worker) => {
          const isInstant = worker.status === 'Siap Kerja Instan'
          const tierSlug = worker.tier.toLowerCase().replace(/\s+/g, '-')

          return (
            <article
              className={`worker-card${worker.isRisingStar ? ' worker-card--rising-star' : ''}`}
              key={worker.id}
            >
              {/* Header: Avatar + Nama + Badge Status */}
              <div className="worker-card__header">
                <div className="worker-card__identity">
                  <div className="worker-avatar-wrap">
                    <img alt={worker.name} className="worker-card__photo" src={worker.photo} />
                    {isInstant && (
                      <span
                        className="worker-online-dot"
                        title="Siap Kerja Instan"
                      />
                    )}
                  </div>

                  <div className="worker-card__title-group">
                    <div className="worker-name-row">
                      <h3>{worker.name}</h3>
                      <span
                        className="worker-verified-icon"
                        title="KTP & Kuis SOP Terverifikasi"
                      >
                        <Icon name="check-circle" size={14} />
                      </span>
                    </div>
                    <p className="worker-role">{worker.role}</p>
                  </div>
                </div>

                <div className="worker-card__top-badges">
                  {worker.isRisingStar && (
                    <span className="rising-star-chip">
                      <Icon name="star" size={11} />
                      <span>Rising Star</span>
                    </span>
                  )}
                  <span className={`badge-pill badge-pill--${tierSlug}`}>
                    {worker.tier}
                  </span>
                </div>
              </div>

              {/* Meta Ringkas: Rating, Pengalaman, Jarak, Ketersediaan */}
              <div className="worker-meta-strip">
                <span className="worker-meta-item worker-meta-item--rating">
                  <Icon name="star" size={13} />
                  <strong>{worker.rating}</strong>
                  <small>({worker.completedJobs} tugas)</small>
                </span>
                <span className="worker-meta-dot" />
                <span className="worker-meta-item">
                  <Icon name="pin" size={13} />
                  <span>{worker.distance}</span>
                </span>
                {isInstant && (
                  <>
                    <span className="worker-meta-dot" />
                    <span className="worker-meta-item worker-meta-item--instant">
                      <Icon name="bolt" size={12} />
                      <span>Siap Instan</span>
                    </span>
                  </>
                )}
              </div>

              {/* Keahlian Utama */}
              <div className="worker-card__skills">
                {worker.skills.map((skill) => (
                  <span className="skill-pill" key={skill}>
                    {skill}
                  </span>
                ))}
              </div>

              {/* Footer: Tarif & Aksi */}
              <div className="worker-card__footer">
                <div className="worker-rate">
                  <small>Estimasi Tarif</small>
                  <strong>
                    Rp{worker.ratePerTask.toLocaleString('id-ID')}
                    <small>/tugas</small>
                  </strong>
                </div>
                <button
                  className="button button--pink button--sm"
                  onClick={() => {
                    if (onSelectWorker) {
                      onSelectWorker(worker)
                    } else {
                      setNewTaskTitle(`Bantuan Jasa bersama ${worker.name}`)
                      setCurrentMenu('new_task')
                    }
                  }}
                  type="button"
                >
                  Pilih Mitra
                </button>
              </div>
            </article>
          )
        })}
      </div>
      )}
    </main>
  )
}

export default RadarMitraView
