const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const MONTH_NAMES_IT = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'
];

const WEEKDAY_NAMES_IT = [
  'Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'
];

const LOGO_PATH = path.join(__dirname, '..', 'assets', 'logo-primola-tight.png');

const slugify = (val) => {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

const formatEuro = (val) => {
  const num = Number(val || 0);
  return `€ ${num.toFixed(2).replace('.', ',')}`;
};

const formatDateIt = (isoDate) => {
  if (!isoDate) return '-';
  const str = String(isoDate).slice(0, 10);
  const parts = str.split('-');
  if (parts.length !== 3) return str;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const getWeekdayIt = (isoDate) => {
  if (!isoDate) return '-';
  const str = String(isoDate).slice(0, 10);
  const [y, m, d] = str.split('-').map(Number);
  if (!y || !m || !d) return '-';
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAY_NAMES_IT[dateObj.getUTCDay()] || '-';
};

const getMonthLabelIt = (month, year) => {
  const m = Number(month);
  const name = MONTH_NAMES_IT[m - 1] || `Mese ${m}`;
  return `${name} ${year}`;
};

const formatPaymentMethod = (method) => {
  const map = {
    CONTANTI: 'Contanti',
    POS: 'POS',
    BONIFICO: 'Bonifico'
  };
  return map[String(method || '').toUpperCase()] || (method || '-');
};

const buildStudentSummaryFilename = (summary) => {
  const lastName = slugify(summary?.student?.last_name) || 'studente';
  const firstName = slugify(summary?.student?.first_name) || '';
  const namePart = firstName ? `${lastName}-${firstName}` : lastName;
  const year = summary?.period?.year || new Date().getFullYear();
  const month = String(summary?.period?.month || (new Date().getMonth() + 1)).padStart(2, '0');
  return `riepilogo-doposcuola-${namePart}-${year}-${month}.pdf`;
};

const buildPdfSectionsModel = (summary, options = {}) => {
  const includeAmounts = options.includeAmounts !== false;
  const rawNotes = typeof options.familyNotes === 'string' ? options.familyNotes.trim() : '';
  const familyNotes = rawNotes.length > 0 ? rawNotes : null;

  return {
    includeAmounts,
    familyNotes,
    periodLabel: getMonthLabelIt(summary?.period?.month, summary?.period?.year),
    financials: includeAmounts ? (summary?.financials || null) : null,
    assignedPackages: includeAmounts ? (Array.isArray(summary?.assigned_packages) ? summary.assigned_packages : []) : [],
    payments: includeAmounts ? (Array.isArray(summary?.payments) ? summary.payments : []) : [],
    dailyAttendances: Array.isArray(summary?.daily_attendances) ? summary.daily_attendances : []
  };
};

const drawSectionTitle = (doc, title, y, pageWidth, margin) => {
  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#1e293b')
    .text(title, margin, y, { width: pageWidth });
  const lineY = y + 16;
  doc
    .moveTo(margin, lineY)
    .lineTo(margin + pageWidth, lineY)
    .lineWidth(0.75)
    .strokeColor('#cbd5e1')
    .stroke();
  return lineY + 8;
};

const drawDailyTableHeader = (doc, y, margin, cols) => {
  doc.rect(margin, y, cols.totalWidth, 20).fill('#f1f5f9');
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#475569');
  let x = margin + 6;
  doc.text('Data', x, y + 6, { width: cols.date - 8 });
  x += cols.date;
  doc.text('Giorno', x, y + 6, { width: cols.weekday - 8 });
  x += cols.weekday;
  doc.text('Stato', x, y + 6, { width: cols.status - 8 });
  x += cols.status;
  doc.text('Mensa', x, y + 6, { width: cols.canteen - 8, align: 'center' });
  x += cols.canteen;
  doc.text('Note', x, y + 6, { width: cols.notes - 10 });
  return y + 20;
};

const buildStudentSummaryPdfBuffer = (summary, options = {}) => {
  const model = buildPdfSectionsModel(summary, options);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
      info: {
        Title: `Riepilogo Mensile Doposcuola - ${summary?.student?.last_name || ''} ${summary?.student?.first_name || ''} - ${model.periodLabel}`.trim(),
        Author: 'Primola'
      }
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const margin = 40;
    const pageWidth = doc.page.width - margin * 2;
    const bottomLimit = doc.page.height - 55;
    let y = margin;

    const ensureSpace = (neededHeight) => {
      if (y + neededHeight > bottomLimit) {
        doc.addPage();
        y = margin;
        return true;
      }
      return false;
    };

    // Header
    const hasLogo = fs.existsSync(LOGO_PATH);
    if (hasLogo) {
      try {
        doc.image(LOGO_PATH, margin, y, { fit: [130, 42] });
      } catch {
        // Skip logo if unreadable
      }
    }

    const titleX = hasLogo ? margin + 145 : margin;
    const titleWidth = pageWidth - (hasLogo ? 145 : 0);
    doc
      .font('Helvetica-Bold')
      .fontSize(17)
      .fillColor('#0f172a')
      .text('Riepilogo Mensile Doposcuola', titleX, y, { width: titleWidth, align: hasLogo ? 'right' : 'left' });

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#3857f1')
      .text(model.periodLabel, titleX, y + 22, { width: titleWidth, align: hasLogo ? 'right' : 'left' });

    const generatedStr = formatDateIt(new Date().toISOString().slice(0, 10));
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#64748b')
      .text(`Generato il ${generatedStr}`, titleX, y + 37, { width: titleWidth, align: hasLogo ? 'right' : 'left' });

    y += 58;
    doc.moveTo(margin, y).lineTo(margin + pageWidth, y).lineWidth(1.2).strokeColor('#e2e8f0').stroke();
    y += 14;

    // Student & Tutor Box
    const infoBoxHeight = 56;
    doc.roundedRect(margin, y, pageWidth, infoBoxHeight, 6).fillAndStroke('#f8fafc', '#e2e8f0');

    const studentName = `${summary?.student?.last_name || ''} ${summary?.student?.first_name || ''}`.trim() || 'N/D';
    const school = summary?.student?.school || 'Non specificata';
    const tutor = summary?.student?.main_tutor;
    const tutorName = tutor?.full_name || 'Non indicato';
    const tutorContacts = [tutor?.phone, tutor?.email].filter(Boolean).join(' · ') || 'Nessun recapito';

    const halfWidth = pageWidth / 2 - 16;
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748b').text('STUDENTE', margin + 12, y + 10, { width: halfWidth });
    doc.font('Helvetica-Bold').fontSize(11.5).fillColor('#0f172a').text(studentName, margin + 12, y + 21, { width: halfWidth });
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(`Scuola: ${school}`, margin + 12, y + 37, { width: halfWidth });

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748b').text('TUTORE PRINCIPALE', margin + pageWidth / 2 + 4, y + 10, { width: halfWidth });
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text(tutorName, margin + pageWidth / 2 + 4, y + 21, { width: halfWidth });
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(tutorContacts, margin + pageWidth / 2 + 4, y + 37, { width: halfWidth });

    y += infoBoxHeight + 16;

    // KPI Metrics Grid (2 rows x 3 cols)
    y = drawSectionTitle(doc, 'Riepilogo Presenze e Pasti', y, pageWidth, margin);
    const m = summary?.metrics || {};
    const kpis = [
      { label: 'Presenze pagate', value: String(m.paid_covered_days ?? 0), sub: 'Da pacchetti saldati', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
      { label: 'Assegnate non saldate', value: String(m.unpaid_covered_days ?? 0), sub: 'Pacchetti da saldare', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
      { label: 'Presenze effettuate', value: String(m.days_present ?? 0), sub: `Su ${m.total_covered_days ?? 0} gg coperti`, color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' },
      { label: 'Presenze extra', value: String(m.extra_days_count ?? 0), sub: 'Oltre la copertura', color: '#c2410c', bg: '#fff7ed', border: '#fed7aa' },
      { label: 'Assenze', value: String(m.days_absent ?? 0), sub: 'Registrate nel mese', color: '#be123c', bg: '#fff1f2', border: '#fecdd3' },
      { label: 'Pasti consumati / pagati', value: `${m.meals_count ?? 0} / ${m.meals_paid_count ?? 0}`, sub: m.meals_paid ? 'Saldati' : 'Da completare', color: '#0f172a', bg: '#f8fafc', border: '#cbd5e1' }
    ];

    const gap = 8;
    const cardW = (pageWidth - gap * 2) / 3;
    const cardH = 52;
    for (let i = 0; i < kpis.length; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const cx = margin + col * (cardW + gap);
      const cy = y + row * (cardH + gap);
      const kpi = kpis[i];
      doc.roundedRect(cx, cy, cardW, cardH, 5).fillAndStroke(kpi.bg, kpi.border);
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#64748b').text(kpi.label.toUpperCase(), cx + 8, cy + 7, { width: cardW - 16 });
      doc.font('Helvetica-Bold').fontSize(15).fillColor(kpi.color).text(kpi.value, cx + 8, cy + 20, { width: cardW - 16 });
      doc.font('Helvetica').fontSize(7.5).fillColor('#64748b').text(kpi.sub, cx + 8, cy + 38, { width: cardW - 16 });
    }
    y += 2 * cardH + gap + 18;

    // Optional Financial Summary
    if (model.includeAmounts && model.financials) {
      ensureSpace(130);
      y = drawSectionTitle(doc, 'Riepilogo Economico', y, pageWidth, margin);

      const f = model.financials;
      const finRows = [
        { label: 'Pacchetti mensili', due: f.packages_total, paid: f.packages_paid_total, residual: f.packages_unpaid_total },
        { label: 'Presenze extra', due: f.extra_days_total, paid: f.extra_allocated, residual: f.extra_residual },
        { label: 'Pasti mensa', due: f.meals_total, paid: f.meals_allocated, residual: f.meals_residual }
      ];

      const colLabel = pageWidth * 0.43;
      const colNum = (pageWidth - colLabel) / 3;

      doc.rect(margin, y, pageWidth, 19).fill('#f1f5f9');
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#475569');
      doc.text('Voce', margin + 8, y + 5.5, { width: colLabel - 10 });
      doc.text('Dovuto', margin + colLabel, y + 5.5, { width: colNum - 8, align: 'right' });
      doc.text('Pagato', margin + colLabel + colNum, y + 5.5, { width: colNum - 8, align: 'right' });
      doc.text('Residuo', margin + colLabel + colNum * 2, y + 5.5, { width: colNum - 8, align: 'right' });
      y += 19;

      for (const row of finRows) {
        doc.font('Helvetica').fontSize(9).fillColor('#1e293b');
        doc.text(row.label, margin + 8, y + 5, { width: colLabel - 10 });
        doc.text(formatEuro(row.due), margin + colLabel, y + 5, { width: colNum - 8, align: 'right' });
        doc.fillColor('#047857').text(formatEuro(row.paid), margin + colLabel + colNum, y + 5, { width: colNum - 8, align: 'right' });
        doc.fillColor(Number(row.residual || 0) > 0 ? '#be123c' : '#334155').text(formatEuro(row.residual), margin + colLabel + colNum * 2, y + 5, { width: colNum - 8, align: 'right' });
        y += 20;
        doc.moveTo(margin, y).lineTo(margin + pageWidth, y).lineWidth(0.4).strokeColor('#e2e8f0').stroke();
      }

      if (Number(f.arrears_total || 0) > 0) {
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#b45309');
        doc.text('Arretrati mesi precedenti', margin + 8, y + 5, { width: colLabel - 10 });
        doc.text(formatEuro(f.arrears_total), margin + colLabel + colNum * 2, y + 5, { width: colNum - 8, align: 'right' });
        y += 20;
        doc.moveTo(margin, y).lineTo(margin + pageWidth, y).lineWidth(0.4).strokeColor('#fde68a').stroke();
      }

      const monthResidual = Number(f.packages_unpaid_total || 0) + Number(f.extra_residual || 0) + Number(f.meals_residual || 0);
      const totalResidualWithArrears = monthResidual + Number(f.arrears_total || 0);
      doc.rect(margin, y, pageWidth, 22).fill('#f8fafc');
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0f172a');
      doc.text('Totale residuo complessivo', margin + 8, y + 6, { width: colLabel + colNum * 2 - 12 });
      doc.fillColor(totalResidualWithArrears > 0 ? '#be123c' : '#047857');
      doc.text(formatEuro(totalResidualWithArrears), margin + colLabel + colNum * 2, y + 6, { width: colNum - 8, align: 'right' });
      y += 30;

      // Assigned Packages
      if (model.assignedPackages.length > 0) {
        ensureSpace(40 + model.assignedPackages.length * 16);
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text('Pacchetti assegnati nel mese', margin, y);
        y += 14;
        for (const pkg of model.assignedPackages) {
          const statusLabel = pkg.is_paid ? 'Pagato' : 'Da saldare';
          const pkgLine = `• ${pkg.package_name || 'Pacchetto'} — ${pkg.covered_days ?? 0} gg — ${formatEuro(pkg.amount_paid)} (${statusLabel}${pkg.is_paid && pkg.paid_at ? ` il ${formatDateIt(pkg.paid_at)}` : ''})`;
          doc.font('Helvetica').fontSize(8.5).fillColor(pkg.is_paid ? '#047857' : '#b45309').text(pkgLine, margin + 6, y, { width: pageWidth - 12 });
          y += 14;
        }
        y += 6;
      }

      // Payments in month
      if (model.payments.length > 0) {
        ensureSpace(40 + model.payments.length * 15);
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text('Pagamenti registrati nel mese', margin, y);
        y += 14;
        for (const pay of model.payments) {
          const line = `• ${formatDateIt(pay.payment_date)} — ${formatEuro(pay.total_amount)} (${formatPaymentMethod(pay.payment_method)})${pay.receipt_reference ? ` · Rif. ${pay.receipt_reference}` : ''}`;
          doc.font('Helvetica').fontSize(8.5).fillColor('#475569').text(line, margin + 6, y, { width: pageWidth - 12 });
          y += 14;
        }
        y += 8;
      } else {
        y += 6;
      }
    }

    // Daily Attendances Table
    ensureSpace(60);
    y = drawSectionTitle(doc, 'Dettaglio Giornaliero Presenze e Mensa', y, pageWidth, margin);

    const cols = {
      totalWidth: pageWidth,
      date: 72,
      weekday: 76,
      status: 72,
      canteen: 52,
      notes: pageWidth - (72 + 76 + 72 + 52)
    };

    if (model.dailyAttendances.length === 0) {
      doc.font('Helvetica-Oblique').fontSize(9).fillColor('#64748b').text('Nessuna presenza o assenza registrata nel mese selezionato.', margin, y + 4);
      y += 26;
    } else {
      y = drawDailyTableHeader(doc, y, margin, cols);

      for (let i = 0; i < model.dailyAttendances.length; i++) {
        const day = model.dailyAttendances[i];
        const noteText = day.notes || '-';
        const noteHeight = doc.font('Helvetica').fontSize(8.5).heightOfString(noteText, { width: cols.notes - 10 });
        const rowHeight = Math.max(18, Math.ceil(noteHeight) + 8);

        if (y + rowHeight > bottomLimit) {
          doc.addPage();
          y = margin;
          y = drawDailyTableHeader(doc, y, margin, cols);
        }

        if (i % 2 === 1) {
          doc.rect(margin, y, cols.totalWidth, rowHeight).fill('#f8fafc');
        }

        let x = margin + 6;
        doc.font('Helvetica').fontSize(8.5).fillColor('#1e293b');
        doc.text(formatDateIt(day.date), x, y + 5, { width: cols.date - 8 });
        x += cols.date;
        doc.fillColor('#475569').text(getWeekdayIt(day.date), x, y + 5, { width: cols.weekday - 8 });
        x += cols.weekday;
        const isPresent = day.status === 'PRESENT' || day.is_present;
        doc.font('Helvetica-Bold').fillColor(isPresent ? '#047857' : '#be123c');
        doc.text(isPresent ? 'Presente' : 'Assente', x, y + 5, { width: cols.status - 8 });
        x += cols.status;
        doc.font('Helvetica').fillColor(day.canteen_used ? '#1d4ed8' : '#94a3b8');
        doc.text(day.canteen_used ? 'Sì' : 'No', x, y + 5, { width: cols.canteen - 8, align: 'center' });
        x += cols.canteen;
        doc.fillColor('#475569').text(noteText, x, y + 5, { width: cols.notes - 10 });

        y += rowHeight;
        doc.moveTo(margin, y).lineTo(margin + pageWidth, y).lineWidth(0.3).strokeColor('#e2e8f0').stroke();
      }
      y += 14;
    }

    // Optional Family Notes
    if (model.familyNotes) {
      doc.font('Helvetica').fontSize(9);
      const notesH = doc.heightOfString(model.familyNotes, { width: pageWidth - 24 });
      const boxH = Math.max(46, Math.ceil(notesH) + 30);
      ensureSpace(boxH + 10);

      doc.roundedRect(margin, y, pageWidth, boxH, 6).fillAndStroke('#eff6ff', '#bfdbfe');
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1e40af').text('NOTE PER LA FAMIGLIA', margin + 12, y + 9, { width: pageWidth - 24 });
      doc.font('Helvetica').fontSize(9).fillColor('#1e293b').text(model.familyNotes, margin + 12, y + 23, { width: pageWidth - 24 });
      y += boxH + 10;
    }

    // Footer on every page
    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      const footerY = doc.page.height - 32;
      doc.moveTo(margin, footerY - 6).lineTo(margin + pageWidth, footerY - 6).lineWidth(0.5).strokeColor('#e2e8f0').stroke();
      doc.font('Helvetica').fontSize(7.5).fillColor('#94a3b8');
      doc.text('Primola — Riepilogo mensile doposcuola', margin, footerY, { width: pageWidth / 2 });
      doc.text(`Pagina ${i + 1} di ${pages.count}`, margin + pageWidth / 2, footerY, { width: pageWidth / 2, align: 'right' });
    }

    doc.end();
  });
};

module.exports = {
  buildStudentSummaryFilename,
  buildPdfSectionsModel,
  buildStudentSummaryPdfBuffer
};
