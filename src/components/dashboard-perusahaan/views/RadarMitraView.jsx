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

      <div className="data-tugas-toolbar" style={{ marginBottom: '4px' }}>
        <div className="data-filter-tabs">
          {[
            { id: 'all', label: `Semua Tier (${workers.length})` },
            { id: 'Tier 1', label: 'Tier 1 (Basic)' },
            { id: 'Tier 2', label: 'Tier 2 (Terverifikasi)' },
            { id: 'Tier 3', label: 'Tier 3 (Pro)' },
          ].map((tab) => (
            <button
              key={tab.id}
              className={`filter-tab-btn${tierFilter === tab.id ? ' filter-tab-btn--active' : ''}`}
              onClick={() => setTierFilter(tab.id)}
              type="button"
            >
              {tab.label}
            </button>
          ))}
          <button
            className={`filter-tab-btn${instantOnly ? ' filter-tab-btn--active' : ''}`}
            onClick={() => setInstantOnly((prev) => !prev)}
            type="button"
          >
            Siap Kerja Instan
          </button>
        </div>

        <div className="task-search-pill">
          <Icon name="search" size={14} />
          <input
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Cari nama mitra atau keahlian..."
            type="text"
            value={localSearch}
          />
        </div>
      </div>

      {filteredWorkers.length === 0 ? (
        <div className="recent-orders-card" style={{ padding: '40px 24px', textAlign: 'center' }}>
          <h3 style={{ margin: '0 0 6px', color: 'var(--navy)' }}>Belum ada mitra yang cocok dengan filter</h3>
          <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: '13.5px' }}>
            Coba ubah filter Tier atau hapus kata kunci pencarian untuk melihat semua mitra di sekitar toko Anda.
          </p>
        </div>
      ) : (
      <div className="nearby-workers-grid">
        {filteredWorkers.map((worker) => (
          <article
            className={`worker-card${worker.isRisingStar ? ' worker-card--rising-star' : ''}`}
            key={worker.id}
          >
            {worker.isRisingStar && (
              <div className="rising-star-banner">
                <Icon name="star" size={14} />
                <span>SLOT RISING STAR (30%) · TES SKOR 100%</span>
              </div>
            )}

            <div className="worker-card__top">
              <img alt={worker.name} className="worker-card__photo" src={worker.photo} />
              <div className="worker-card__info">
                <div className="worker-tier-badge">
                  <span className={`badge-pill badge-pill--${worker.tier.toLowerCase().replace(' ', '-')}`}>
                    {worker.tier}
                  </span>
                  <span className="worker-distance">{worker.distance}</span>
                </div>
                <h3>{worker.name}</h3>
                <p className="worker-role">{worker.role}</p>
                <div className="worker-rating">
                  Rating: <strong>{worker.rating}</strong> ({worker.completedJobs} tugas selesai)
                </div>
              </div>
            </div>

            <div className="worker-card__badges">
              {worker.verifiedBadges.map((badge) => (
                <span className="verified-tag" key={badge}>
                  ✓ {badge}
                </span>
              ))}
            </div>

            <div className="worker-card__skills">
              {worker.skills.map((skill) => (
                <span className="skill-pill" key={skill}>
                  {skill}
                </span>
              ))}
            </div>

            <div className="worker-card__footer">
              <div className="worker-rate">
                <small>Estimasi Tarif</small>
                <strong>Rp{worker.ratePerTask.toLocaleString('id-ID')}<small>/tugas</small></strong>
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
                Pilih Mitra Ini
              </button>
            </div>
          </article>
        ))}
      </div>
      )}
    </main>
  )
}

export default RadarMitraView
