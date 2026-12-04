import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import type { jsPDF as JsPDFInstance } from 'jspdf'
import type { RowInput } from 'jspdf-autotable'
import { formatCurrency, formatDate } from '@/utils/format'
import { isNativeApp } from '@/utils/platform'
import i18n from '@/i18n'
import type { DebtAccount } from '@/types'

export interface DebtPdfRow {
  description: string
  notes?: string
  installment: string
  date: string
  typeLabel: string
  isPayable: boolean
  amount: number
}

export interface DebtPdfParams {
  account: DebtAccount
  pendingRows: DebtPdfRow[]
  settledRows: DebtPdfRow[]
  settledTotal: number
  receivable: number
  payable: number
  balance: number
  includeSettled: boolean
}

type PdfLibs = {
  jsPDF: typeof import('jspdf').jsPDF
  autoTable: typeof import('jspdf-autotable').default
}

let cachedLibsPromise: Promise<PdfLibs> | null = null

export function preloadDebtPdfLibs(): Promise<PdfLibs> {
  if (!cachedLibsPromise) {
    cachedLibsPromise = Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]).then(([jspdfMod, autoTableMod]) => ({
      jsPDF: jspdfMod.jsPDF,
      autoTable: autoTableMod.default,
    }))
  }
  return cachedLibsPromise
}

function sanitizeFileName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'conta'
}

function getLastAutoTableY(doc: JsPDFInstance, fallback: number): number {
  const withTable = doc as JsPDFInstance & { lastAutoTable?: { finalY?: number } }
  return withTable.lastAutoTable?.finalY ?? fallback
}

export async function generateDebtStatementPdf(params: DebtPdfParams): Promise<{
  blob: Blob
  fileName: string
}> {
  const { jsPDF, autoTable } = await preloadDebtPdfLibs()
  const {
    account,
    pendingRows,
    settledRows,
    settledTotal,
    receivable,
    payable,
    balance,
    includeSettled,
  } = params

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  })

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 12
  const contentWidth = pageWidth - margin * 2
  let y = 14

  // ── Cabeçalho ────────────────────────────────────────────────
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(49, 46, 129) // indigo-900
  doc.text(i18n.t('debts.statement.docTitle'), margin, y)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(15, 23, 42) // slate-900
  doc.text(account.name, pageWidth - margin, y, { align: 'right' })

  y += 5.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(71, 85, 105) // slate-600
  doc.text(i18n.t('debts.statement.issuedAt', { date: formatDate(new Date()) }), margin, y)

  if (account.phone) {
    doc.text(i18n.t('debts.statement.phonePrefix', { phone: account.phone }), pageWidth - margin, y, { align: 'right' })
  }

  y += 3.5
  doc.setDrawColor(203, 213, 225) // slate-300
  doc.setLineWidth(0.3)
  doc.line(margin, y, pageWidth - margin, y)

  // ── Resumo Financeiro (ótica do destinatário) ────────────────
  y += 5
  const boxHeight = 11
  doc.setFillColor(248, 250, 252) // slate-50
  doc.setDrawColor(226, 232, 240) // slate-200
  doc.roundedRect(margin, y, contentWidth, boxHeight, 2, 2, 'FD')

  const boxTextY = y + 7
  let leftX = margin + 4
  doc.setFontSize(9)

  const hasToPay = receivable > 0.005
  const hasToReceive = payable > 0.005

  if (hasToPay) {
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(71, 85, 105)
    const label = i18n.t('debts.statement.toPayColon')
    doc.text(label, leftX, boxTextY)
    leftX += doc.getTextWidth(label)

    doc.setFont('helvetica', 'bold')
    doc.setTextColor(190, 18, 60) // rose-700
    const val = formatCurrency(receivable)
    doc.text(val, leftX, boxTextY)
    leftX += doc.getTextWidth(val) + 6
  }

  if (hasToReceive) {
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(71, 85, 105)
    const label = i18n.t('debts.statement.toReceiveColon')
    doc.text(label, leftX, boxTextY)
    leftX += doc.getTextWidth(label)

    doc.setFont('helvetica', 'bold')
    doc.setTextColor(4, 120, 87) // emerald-700
    const val = formatCurrency(payable)
    doc.text(val, leftX, boxTextY)
  }

  // Saldo à direita
  const saldoValueText =
    balance > 0.005
      ? i18n.t('debts.statement.balanceToPay', { amount: formatCurrency(balance) })
      : balance < -0.005
      ? i18n.t('debts.statement.balanceToReceive', { amount: formatCurrency(Math.abs(balance)) })
      : i18n.t('debts.statement.balanceSettled')

  doc.setFont('helvetica', 'bold')
  const saldoValueWidth = doc.getTextWidth(saldoValueText)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(71, 85, 105)
  doc.text(i18n.t('debts.statement.balanceColon'), pageWidth - margin - 4 - saldoValueWidth, boxTextY, { align: 'right' })

  doc.setFont('helvetica', 'bold')
  if (balance > 0.005) {
    doc.setTextColor(190, 18, 60) // rose-700
  } else if (balance < -0.005) {
    doc.setTextColor(4, 120, 87) // emerald-700
  } else {
    doc.setTextColor(30, 41, 59) // slate-800
  }
  doc.text(saldoValueText, pageWidth - margin - 4, boxTextY, { align: 'right' })

  y += boxHeight + 7

  // ── Pendências em Aberto ─────────────────────────────────────
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(49, 46, 129) // indigo-900
  doc.text(i18n.t('debts.statement.pendingHeadingUpper', { count: pendingRows.length }), margin, y)
  y += 3

  if (pendingRows.length === 0) {
    y += 4
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(8.5)
    doc.setTextColor(100, 116, 139)
    doc.text(i18n.t('debts.statement.emptyPending'), margin, y)
    y += 6
  } else {
    const body: RowInput[] = pendingRows.map(row => [
      row.notes ? `${row.description}\n${row.notes}` : row.description,
      row.installment,
      row.date,
      row.typeLabel,
      formatCurrency(row.amount),
    ])

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [[
        i18n.t('debts.statement.colDescUpper'),
        i18n.t('debts.statement.colInstallmentUpper'),
        i18n.t('debts.statement.colDueUpper'),
        i18n.t('debts.statement.colTypeUpper'),
        i18n.t('debts.statement.colAmountUpper'),
      ]],
      body,
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: { top: 2.4, right: 2.5, bottom: 2.4, left: 2.5 },
        textColor: [15, 23, 42],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [241, 245, 249], // slate-100
        textColor: [51, 65, 85], // slate-700
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      columnStyles: {
        0: { cellWidth: 'auto', fontStyle: 'bold' },
        1: { cellWidth: 36, textColor: [49, 46, 129] },
        2: { cellWidth: 25, textColor: [71, 85, 105] },
        3: { cellWidth: 22 },
        4: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: data => {
        if (data.section === 'head' && data.column.index === 4) {
          data.cell.styles.halign = 'right'
        }
        if (data.section === 'body') {
          const row = pendingRows[data.row.index]
          if (!row) return
          if (data.column.index === 3 || data.column.index === 4) {
            data.cell.styles.textColor = row.isPayable
              ? [190, 18, 60] // rose-700
              : [4, 120, 87] // emerald-700
          }
        }
      },
    })

    y = getLastAutoTableY(doc, y + 10) + 7
  }

  // ── Itens Quitados (opcional) ────────────────────────────────
  if (includeSettled && settledRows.length > 0) {
    if (y > pageHeight - 35) {
      doc.addPage()
      y = 14
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(51, 65, 85) // slate-700
    doc.text(i18n.t('debts.statement.settledHeadingUpper', { count: settledRows.length }), margin, y)
    y += 3

    const settledBody: RowInput[] = settledRows.map(row => [
      row.description,
      row.installment,
      row.date,
      row.typeLabel,
      formatCurrency(row.amount),
    ])

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [[
        i18n.t('debts.statement.colDescUpper'),
        i18n.t('debts.statement.colInstallmentUpper'),
        i18n.t('debts.statement.colDuePaidUpper'),
        i18n.t('debts.statement.colTypeUpper'),
        i18n.t('debts.statement.colAmountUpper'),
      ]],
      body: settledBody,
      foot: [['', '', '', i18n.t('debts.statement.totalSettled'), formatCurrency(settledTotal)]],
      theme: 'plain',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: { top: 2.2, right: 2.5, bottom: 2.2, left: 2.5 },
        textColor: [100, 116, 139], // slate-500
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [51, 65, 85],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      footStyles: {
        fillColor: [255, 255, 255],
        textColor: [51, 65, 85],
        fontStyle: 'bold',
        fontSize: 8.5,
        lineColor: [203, 213, 225],
        lineWidth: { top: 0.35, bottom: 0, left: 0, right: 0 },
      },
      columnStyles: {
        0: { cellWidth: 'auto' },
        1: { cellWidth: 36 },
        2: { cellWidth: 28 },
        3: { cellWidth: 22 },
        4: { cellWidth: 28, halign: 'right' },
      },
      didParseCell: data => {
        if (data.section === 'head' && data.column.index === 4) {
          data.cell.styles.halign = 'right'
        }
        if (data.section === 'foot' && (data.column.index === 3 || data.column.index === 4)) {
          data.cell.styles.halign = 'right'
        }
        if (data.section === 'body' && data.column.index === 3) {
          const row = settledRows[data.row.index]
          if (!row) return
          data.cell.styles.textColor = row.isPayable
            ? [159, 18, 57] // rose-800
            : [6, 95, 70] // emerald-800
        }
      },
    })

    y = getLastAutoTableY(doc, y + 10) + 6
  }

  // ── Rodapé ───────────────────────────────────────────────────
  if (y > pageHeight - 16) {
    doc.addPage()
    y = 14
  }

  doc.setDrawColor(203, 213, 225)
  doc.setLineWidth(0.25)
  doc.line(margin, y, pageWidth - margin, y)

  y += 4.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(100, 116, 139)
  doc.text(i18n.t('debts.statement.footerNote'), margin, y)
  doc.setFont('helvetica', 'bold')
  doc.text('Fin', pageWidth - margin, y, { align: 'right' })

  const blob = doc.output('blob')
  const dateStamp = new Date().toISOString().slice(0, 10)
  const fileName = `${i18n.t('debts.statement.filePrefix')}-${sanitizeFileName(account.name)}-${dateStamp}.pdf`

  return { blob, fileName }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const base64 = result.includes(',') ? result.split(',')[1] : result
      resolve(base64)
    }
    reader.onerror = () => reject(reader.error ?? new Error(i18n.t('debts.statement.pdfReadError')))
    reader.readAsDataURL(blob)
  })
}

export async function exportDebtStatementPdf(
  params: DebtPdfParams
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const { blob, fileName } = await generateDebtStatementPdf(params)

  if (isNativeApp()) {
    try {
      const base64 = await blobToBase64(blob)
      const written = await Filesystem.writeFile({
        path: fileName,
        data: base64,
        directory: Directory.Cache,
      })
      await Share.share({
        title: i18n.t('debts.statement.shareTitle', { name: params.account.name }),
        url: written.uri,
        dialogTitle: i18n.t('debts.statement.shareDialogTitle'),
      })
      return 'shared'
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : ''
      if (msg.includes('cancel')) {
        return 'cancelled'
      }
      throw err
    }
  }

  const file = new File([blob], fileName, { type: 'application/pdf' })

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: i18n.t('debts.statement.shareTitle', { name: params.account.name }),
      })
      return 'shared'
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled'
      }
      // Fallback para download direto caso o share nativo falhe
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)

  return 'downloaded'
}
