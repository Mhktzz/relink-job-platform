/**
 * Helper untuk mengunduh file teks / dokumen ringkasan secara nyata di browser.
 */
export function downloadTextFile(filename, content, mimeType = 'text/plain;charset=utf-8;') {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function downloadEscrowReceipt(escrow) {
  if (!escrow) return
  const lines = [
    '========================================',
    'BUKTI TRANSAKSI ESCROW RESMI RELINK',
    '========================================',
    `ID Transaksi     : ${escrow.id || '-'}`,
    `ID Tugas         : ${escrow.taskId || '-'}`,
    `Judul Tugas      : ${escrow.taskTitle || '-'}`,
    `Mitra Pekerja    : ${escrow.workerName || '-'} (${escrow.tier || 'Tier 1'})`,
    `Referensi Gateway: ${escrow.paymentGatewayRef || '-'}`,
    `Status           : ${escrow.statusLabel || escrow.status || '-'}`,
    `Total Terproteksi: Rp${(Number(escrow.amount) || 0).toLocaleString('id-ID')}`,
    `Biaya Layanan    : Rp${(Number(escrow.platformFee) || 0).toLocaleString('id-ID')}`,
    `Waktu Dicetak    : ${new Date().toLocaleString('id-ID')}`,
    '========================================',
  ]
  downloadTextFile(`bukti-escrow-${escrow.id || 'relink'}.txt`, lines.join('\n'))
}

export function downloadTaskDocument(doc, task) {
  if (!doc) return
  const checklistText = Array.isArray(task?.acceptanceChecklist)
    ? task.acceptanceChecklist
        .map((c, idx) => `${idx + 1}. [${c.done ? 'x' : ' '}] ${typeof c === 'string' ? c : c.text}`)
        .join('\n')
    : '-'

  const lines = [
    '========================================',
    'RELINK JOB PLATFORM - DOKUMEN SERAH TERIMA',
    '========================================',
    `Nama Dokumen : ${doc.name || 'Dokumen Tugas'}`,
    `Deskripsi    : ${doc.description || '-'}`,
    `Kode Tugas   : ${task?.code || task?.id || '-'}`,
    `Judul Tugas  : ${task?.title || '-'}`,
    `Mitra        : ${task?.workerName || '-'}`,
    `Lokasi       : ${task?.location || '-'}`,
    `Anggaran     : Rp${(Number(task?.budget) || 0).toLocaleString('id-ID')}`,
    `Diunggah     : ${doc.uploadedAt || '-'}`,
    '',
    'CHECKLIST SOP SERAH TERIMA:',
    checklistText,
    '========================================',
  ]
  const safeName = String(doc.name || 'dokumen-relink').replace(/\.pdf$/i, '.txt')
  downloadTextFile(safeName, lines.join('\n'))
}
