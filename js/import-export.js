// ==================== Excel & PDF Export (2 Layouts + Preview) and Anti-Duplicate Import ====================

let pendingExportPreviewState = null;

// ==================== EKSPOR & IMPOR DATA ====================
function openExportModal(format) {
  setVal('export-target-format', format);
  const iconWrap = document.getElementById('export-modal-icon-wrap');
  const iconEl = document.getElementById('export-modal-icon');
  const titleEl = document.getElementById('export-modal-title');
  const subdesc = document.getElementById('export-yearly-subdesc');

  if (format === 'excel') {
    if (iconWrap) iconWrap.className = 'p-2 bg-emerald-50 text-emerald-600 rounded-xl shrink-0';
    if (iconEl) iconEl.setAttribute('data-lucide', 'file-spreadsheet');
    if (titleEl) titleEl.textContent = 'Opsi Ekspor Excel (.xlsx)';
    if (subdesc) subdesc.textContent = 'Excel: 12 sheet terpisah per bulan secara rapi.';
  } else {
    if (iconWrap) iconWrap.className = 'p-2 bg-rose-50 text-rose-600 rounded-xl shrink-0';
    if (iconEl) iconEl.setAttribute('data-lucide', 'file-text');
    if (titleEl) titleEl.textContent = 'Opsi Ekspor PDF (.pdf)';
    if (subdesc) subdesc.textContent = 'PDF: Rekap tahunan 12 bulan + mutasi transaksi lengkap.';
  }

  onExportTypeChange();
  openModal('export-options-modal');
  lucide.createIcons();
}

function onExportTypeChange() {
  const val = document.querySelector('input[name="export-scope-type"]:checked')?.value || 'yearly';
  const yearWrap = document.getElementById('export-year-picker-wrap');
  const monthWrap = document.getElementById('export-month-picker-wrap');

  if (val === 'yearly') {
    if (yearWrap) yearWrap.classList.remove('hidden');
    if (monthWrap) monthWrap.classList.add('hidden');
  } else if (val === 'monthly') {
    if (monthWrap) monthWrap.classList.remove('hidden');
    if (yearWrap) yearWrap.classList.add('hidden');
  } else {
    if (yearWrap) yearWrap.classList.add('hidden');
    if (monthWrap) monthWrap.classList.add('hidden');
  }
}

function getExportAccountsUsedInTxs(txList) {
  const usedIds = new Set();
  (txList || []).forEach(tx => {
    if (tx.accountId) usedIds.add(String(tx.accountId));
    if (tx.type === 'transfer' && tx.toAccountId) usedIds.add(String(tx.toAccountId));
  });
  // Sertakan semua rekening yang tercatat pada transaksi periode ini, baik disembunyikan di Dashboard ataupun tidak
  return accounts.filter(a => usedIds.has(String(a.id)));
}

function computeExportAccountBalances() {
  const balances = {};
  accounts.forEach(a => {
    balances[a.id] = parseFloat(a.initialBalance || 0) || 0;
  });

  transactions.forEach(tx => {
    const amt = parseFloat(tx.amount) || 0;
    const fee = parseFloat(tx.adminFee) || 0;
    if (tx.type === 'income') {
      if (balances[tx.accountId] !== undefined) balances[tx.accountId] += amt;
    } else if (tx.type === 'expense') {
      if (balances[tx.accountId] !== undefined) balances[tx.accountId] -= amt;
    } else if (tx.type === 'transfer') {
      if (balances[tx.accountId] !== undefined) balances[tx.accountId] -= (amt + fee);
      if (balances[tx.toAccountId] !== undefined) balances[tx.toAccountId] += amt;
    }
  });

  return balances;
}

function computeExportTxSummary(txList) {
  let totalIn = 0;
  let totalOut = 0;
  txList.forEach(t => {
    const amt = parseFloat(t.amount) || 0;
    const fee = parseFloat(t.adminFee) || 0;
    if (t.type === 'income') totalIn += amt;
    else if (t.type === 'expense') totalOut += amt;
    else if (t.type === 'transfer' && fee > 0) totalOut += fee;
  });
  return {
    count: txList.length,
    totalIn,
    totalOut,
    net: totalIn - totalOut
  };
}

function formatSignedCurrency(val) {
  const num = parseFloat(val) || 0;
  if (num > 0) return `+${formatCurrency(num)}`;
  if (num < 0) return `-${formatCurrency(Math.abs(num))}`;
  return formatCurrency(0);
}

function getAccountDeltaForTx(tx, accountId) {
  const amt = parseFloat(tx.amount) || 0;
  const fee = parseFloat(tx.adminFee) || 0;

  if (tx.type === 'income') {
    return tx.accountId === accountId ? amt : null;
  }
  if (tx.type === 'expense') {
    return tx.accountId === accountId ? -amt : null;
  }
  if (tx.type === 'transfer') {
    let delta = 0;
    let touched = false;
    if (tx.accountId === accountId) {
      delta -= (amt + fee);
      touched = true;
    }
    if (tx.toAccountId === accountId) {
      delta += amt;
      touched = true;
    }
    return touched ? delta : null;
  }
  return null;
}

function formatTxSplitParts(t) {
  if (!t || t.type === 'transfer' || !Array.isArray(t.splits) || t.splits.length < 2) return null;
  return t.splits.map(s => {
    const c = resolveEffectiveTxCategory(t.type, s.categoryId);
    const cName = c ? c.name : 'Kategori';
    const sub = (s.subcategory || '').trim();
    return `${cName}${sub ? ` (${sub})` : ''}: ${formatCurrency(s.amount || 0)}`;
  });
}

function formatTxRow(t, layoutMode = 'standard') {
  const acc = accounts.find(a => a.id === t.accountId)?.name || 'Unknown';
  let accStr = acc;
  let catStr = resolveEffectiveTxCategory(t.type, t.categoryId)?.name || 'Unknown';
  let subStr = t.subcategory || '';
  let typeStr = (t.type || 'expense').toUpperCase();
  const amt = parseFloat(t.amount) || 0;
  const fee = parseFloat(t.adminFee) || 0;

  if (t.type === 'transfer') {
    const toAcc = accounts.find(a => a.id === t.toAccountId)?.name || 'Unknown';
    accStr = `${acc} -> ${toAcc}`;
    catStr = 'Transfer Antar Rekening';
    typeStr = 'TRANSFER';
  } else {
    const splitParts = formatTxSplitParts(t);
    if (splitParts) {
      catStr = `Split (${splitParts.length} Kategori)`;
      subStr = splitParts.join(' | ');
    }
  }

  const tagList = normalizeTxTags(t.tags);
  const tagNote = tagList.length > 0 ? `[Tags: ${tagList.map(tg => `#${tg}`).join(' ')}]` : '';
  const fullNote = t.note ? (tagNote ? `${t.note} ${tagNote}` : t.note) : tagNote;

  let nominalVal = amt;
  if (layoutMode === 'per_account') {
    if (t.type === 'expense') nominalVal = -amt;
    else if (t.type === 'income') nominalVal = amt;
    else nominalVal = amt;
  }

  const row = {
    'Tanggal': t.date || '',
    'Tipe': typeStr
  };
  if (layoutMode !== 'per_account') {
    row['Sumber Rekening'] = accStr;
  }
  row['Kategori'] = catStr;
  row['Subkategori'] = subStr;
  row['Nominal (IDR)'] = nominalVal;
  row['Biaya Admin (IDR)'] = fee;
  row['Catatan'] = fullNote;
  return row;
}

function formatPdfDetailRow(t, layoutMode = 'standard') {
  const acc = accounts.find(a => a.id === t.accountId)?.name || '-';
  let accText = acc;
  let catText = resolveEffectiveTxCategory(t.type, t.categoryId)?.name || '-';
  let subcatText = t.subcategory || '-';
  let amtText = '';

  const amt = parseFloat(t.amount) || 0;
  const fee = parseFloat(t.adminFee) || 0;

  if (t.type === 'transfer') {
    const toAcc = accounts.find(a => a.id === t.toAccountId)?.name || '-';
    accText = `${acc} -> ${toAcc}`;
    catText = 'Transfer';
    subcatText = 'Pindah Dana';
    amtText = formatCurrency(amt);
    if (fee > 0) {
      amtText += `\n(Admin: ${formatCurrency(fee)})`;
    }
  } else {
    const splitParts = formatTxSplitParts(t);
    if (splitParts) {
      catText = `Split (${splitParts.length})`;
      subcatText = splitParts.join('\n');
    }
    if (t.type === 'income') {
      amtText = '+' + formatCurrency(amt);
    } else {
      amtText = '-' + formatCurrency(amt);
    }
  }

  const tagList = normalizeTxTags(t.tags);
  const tagText = tagList.length > 0 ? tagList.map(tg => `#${tg}`).join(' ') : '';
  const noteText = t.note ? (tagText ? `${t.note}\n${tagText}` : t.note) : (tagText || '-');

  if (layoutMode === 'per_account') {
    return [t.date || '-', catText, subcatText, noteText, amtText];
  }
  return [t.date || '-', accText, catText, subcatText, noteText, amtText];
}

function sortTxsDescByDate(txList) {
  return txList
    .map((tx, idx) => ({ tx, idx }))
    .sort((a, b) => {
      const dA = a.tx.date || '';
      const dB = b.tx.date || '';
      if (dB !== dA) return dB.localeCompare(dA);
      const cA = Number(a.tx.createdAt) || 0;
      const cB = Number(b.tx.createdAt) || 0;
      if (cB !== cA) return cB - cA;
      return b.idx - a.idx;
    })
    .map(item => item.tx);
}

function sanitizeExcelSheetName(name) {
  return String(name || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Sheet';
}

// ==================== EXCEL STYLING, BORDER, MERGE & AUTO-FIT HELPER (xlsx-js-style) ====================
function buildExcelThinBorder(rgbHex = 'CBD5E1') {
  const edge = { style: 'thin', color: { rgb: rgbHex } };
  return { top: edge, bottom: edge, left: edge, right: edge };
}

function applyWorksheetStyling(ws, aoa, opts = {}) {
  const {
    merges = [],
    headerRows = new Set(),
    bannerRows = new Set(),
    balanceRowIdx = -1,
    summaryRows = new Set(),
    blankRows = new Set(),
    headerFill = '059669',
    bannerFill = '065F46',
    rowHeaderFills = {},
    rowBannerFills = {},
    rightCols = new Set(),
    centerCols = new Set(),
    signedCols = new Set(),
    wrapCols = new Set(),
    colCount = 0,
    minColWidths = {},
    maxColWidth = 44
  } = opts;

  const totalCols = colCount || Math.max(1, ...aoa.map(r => (r ? r.length : 0)));
  const totalRows = aoa.length;

  // Bangun peta sel tergabung agar sel non-utama ikut diberi border & fill yang seragam
  const mergeSpanByOrigin = new Map();
  const shadowedCells = new Set();
  merges.forEach(m => {
    const key = `${m.s.r},${m.s.c}`;
    mergeSpanByOrigin.set(key, (m.e.c - m.s.c) + 1);
    for (let r = m.s.r; r <= m.e.r; r++) {
      for (let c = m.s.c; c <= m.e.c; c++) {
        if (r !== m.s.r || c !== m.s.c) {
          shadowedCells.add(`${r},${c}`);
        }
      }
    }
  });

  if (merges.length > 0) {
    ws['!merges'] = merges;
  }

  const thinBorder = buildExcelThinBorder('CBD5E1');
  const headerBorder = buildExcelThinBorder('047857');
  const darkHeaderBorder = buildExcelThinBorder('334155');

  const computedWidths = new Array(totalCols).fill(10);
  const rowHeights = [];

  for (let r = 0; r < totalRows; r++) {
    const rowArr = aoa[r] || [];
    const isBlank = blankRows.has(r) || (rowArr.length === 0 || rowArr.every(v => v === '' || v === null || v === undefined));

    if (isBlank) {
      rowHeights.push({ hpt: 11 });
      continue;
    }

    const isBanner = bannerRows.has(r);
    const isHeader = headerRows.has(r);
    const isBalance = (r === balanceRowIdx);
    const isSummary = summaryRows.has(r);

    let maxLinesInRow = 1;

    for (let c = 0; c < totalCols; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (!ws[addr]) {
        const rawVal = rowArr[c];
        ws[addr] = { t: typeof rawVal === 'number' ? 'n' : 's', v: rawVal !== undefined && rawVal !== null ? rawVal : '' };
      }
      const cell = ws[addr];
      const val = cell.v;

      const isRight = typeof rightCols === 'function' ? rightCols(r, c, val) : rightCols.has(c);
      const isCenter = typeof centerCols === 'function' ? centerCols(r, c, val) : centerCols.has(c);
      const isSigned = typeof signedCols === 'function' ? signedCols(r, c, val) : signedCols.has(c);
      const isWrap = wrapCols.has(c);

      // Hitung perkiraan panjang karakter untuk lebar kolom otomatis
      const span = mergeSpanByOrigin.get(`${r},${c}`) || 1;
      const isShadowed = shadowedCells.has(`${r},${c}`);
      if (!isShadowed && span === 1) {
        let displayStr = '';
        if (typeof val === 'number') {
          if (Math.abs(val) >= 100 || isRight) {
            displayStr = (val < 0 ? '-' : (isSigned && val > 0 ? '+' : '')) + Math.abs(Math.round(val)).toLocaleString('id-ID');
          } else {
            displayStr = String(val);
          }
        } else {
          displayStr = String(val ?? '');
        }
        const lines = displayStr.split('\n');
        const longestLine = Math.max(...lines.map(l => l.length), 0);
        if (lines.length > maxLinesInRow) maxLinesInRow = lines.length;
        const padded = Math.min(maxColWidth, longestLine + (isHeader ? 5 : 4));
        if (padded > computedWidths[c]) computedWidths[c] = padded;
      } else if (!isShadowed && span > 1 && !isBanner) {
        const strLen = String(val ?? '').length + 4;
        const perCol = Math.ceil(strLen / span);
        for (let mc = c; mc < Math.min(totalCols, c + span); mc++) {
          if (perCol > computedWidths[mc]) computedWidths[mc] = Math.min(maxColWidth, perCol);
        }
      }

      // Format angka IDR bertanda atau standar
      if (typeof val === 'number' && !cell.z) {
        if (isSigned) {
          cell.z = '+#,##0;-#,##0;0';
        } else if (Math.abs(val) >= 100 || isRight) {
          cell.z = '#,##0;-#,##0;0';
        }
      }

      // Terapkan styling sel lengkap (warna background, font, rata teks, border)
      if (isBanner) {
        const activeBannerFill = rowBannerFills[r] || bannerFill;
        cell.s = {
          fill: { patternType: 'solid', fgColor: { rgb: activeBannerFill } },
          font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: 'FFFFFF' } },
          alignment: { horizontal: isRight ? 'right' : 'left', vertical: 'center', wrapText: true },
          border: headerBorder
        };
      } else if (isHeader) {
        const activeHeaderFill = rowHeaderFills[r] || headerFill;
        cell.s = {
          fill: { patternType: 'solid', fgColor: { rgb: activeHeaderFill } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: 'FFFFFF' } },
          alignment: { horizontal: isRight ? 'right' : (isCenter ? 'center' : 'left'), vertical: 'center', wrapText: true },
          border: activeHeaderFill === '059669' ? headerBorder : darkHeaderBorder
        };
      } else if (isBalance) {
        let txtColor = '065F46';
        if (typeof val === 'number' && val < 0) txtColor = 'BE123C';
        cell.s = {
          fill: { patternType: 'solid', fgColor: { rgb: 'ECFDF5' } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: txtColor } },
          alignment: { horizontal: isRight ? 'right' : (isCenter ? 'center' : 'left'), vertical: 'center', wrapText: true },
          border: {
            top: { style: 'thin', color: { rgb: '6EE7B7' } },
            bottom: { style: 'medium', color: { rgb: '10B981' } },
            left: { style: 'thin', color: { rgb: 'A7F3D0' } },
            right: { style: 'thin', color: { rgb: 'A7F3D0' } }
          }
        };
      } else if (isSummary) {
        let txtColor = '0F172A';
        if (typeof val === 'number' && isSigned) {
          if (val > 0) txtColor = '047857';
          else if (val < 0) txtColor = 'BE123C';
        }
        cell.s = {
          fill: { patternType: 'solid', fgColor: { rgb: 'E2E8F0' } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: txtColor } },
          alignment: { horizontal: isRight ? 'right' : (isCenter ? 'center' : 'left'), vertical: 'center', wrapText: true },
          border: {
            top: { style: 'medium', color: { rgb: '64748B' } },
            bottom: { style: 'medium', color: { rgb: '64748B' } },
            left: thinBorder.left,
            right: thinBorder.right
          }
        };
      } else {
        const zebra = (r % 2 === 1) ? 'FFFFFF' : 'F8FAFC';
        let txtColor = '1E293B';
        let isBold = false;
        if (typeof val === 'number' && isSigned) {
          if (val > 0) { txtColor = '059669'; isBold = true; }
          else if (val < 0) { txtColor = 'E11D48'; isBold = true; }
        } else if (typeof val === 'string' && val.startsWith('+') && isSigned) {
          txtColor = '059669'; isBold = true;
        } else if (typeof val === 'string' && val.startsWith('-Rp') && isSigned) {
          txtColor = 'E11D48'; isBold = true;
        }

        cell.s = {
          fill: { patternType: 'solid', fgColor: { rgb: zebra } },
          font: { name: 'Calibri', sz: 10, bold: isBold, color: { rgb: txtColor } },
          alignment: {
            horizontal: isRight ? 'right' : (isCenter ? 'center' : 'left'),
            vertical: 'center',
            wrapText: isWrap || (typeof val === 'string' && val.includes('\n'))
          },
          border: thinBorder
        };
      }
    }

    if (isBanner) rowHeights.push({ hpt: 28 });
    else if (isHeader) rowHeights.push({ hpt: 25 });
    else if (isBalance || isSummary) rowHeights.push({ hpt: 24 });
    else rowHeights.push({ hpt: Math.max(20, Math.min(54, maxLinesInRow * 15 + 4)) });
  }

  ws['!cols'] = computedWidths.map((w, idx) => ({
    wch: Math.max(minColWidths[idx] || 11, Math.min(maxColWidth, w))
  }));
  ws['!rows'] = rowHeights;
}

// ==================== PDF STYLING, A4 HEADER/FOOTER & PAGE-BREAK ENGINE ====================
const PDF_PAGE_MARGINS = { top: 24, right: 14, bottom: 20, left: 14 };

function ensurePdfSpace(doc, currentY, minNeededMm = 32) {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + minNeededMm > pageHeight - PDF_PAGE_MARGINS.bottom) {
    doc.addPage();
    return PDF_PAGE_MARGINS.top + 2;
  }
  return currentY;
}

function drawPdfHeroHeader(doc, title, badgeText, subtitleText, accentRgb = [5, 150, 105]) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PDF_PAGE_MARGINS.left - PDF_PAGE_MARGINS.right;

  // Garis aksen atas & kotak tajuk
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(PDF_PAGE_MARGINS.left, 10, contentWidth, 20, 2, 2, 'F');
  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.rect(PDF_PAGE_MARGINS.left, 10, 2.5, 20, 'F');

  doc.setFontSize(7.5);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.text('FINTRACK  •  LAPORAN KEUANGAN PRIBADI', PDF_PAGE_MARGINS.left + 6, 15.2);

  if (badgeText) {
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(badgeText, pageWidth - PDF_PAGE_MARGINS.right - 3, 15.2, { align: 'right' });
  }

  doc.setFontSize(13);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(String(title || ''), PDF_PAGE_MARGINS.left + 6, 21.5);

  doc.setFontSize(8);
  doc.setFont(undefined, 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(String(subtitleText || ''), PDF_PAGE_MARGINS.left + 6, 26.8);

  return 34;
}

function drawPdfSectionIntro(doc, currentY, sectionTitle, description, accentRgb = [5, 150, 105], estimatedTableHeightMm = 28) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PDF_PAGE_MARGINS.left - PDF_PAGE_MARGINS.right;

  doc.setFontSize(8);
  const descLines = description ? doc.splitTextToSize(description, contentWidth - 4) : [];
  const introHeight = 7 + (descLines.length * 3.8);

  let y = ensurePdfSpace(doc, currentY, introHeight + estimatedTableHeightMm);

  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.roundedRect(PDF_PAGE_MARGINS.left, y, 2, 4.4, 0.5, 0.5, 'F');

  doc.setFontSize(10);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(sectionTitle, PDF_PAGE_MARGINS.left + 4, y + 3.7);
  y += 6.2;

  if (descLines.length > 0) {
    doc.setFontSize(8);
    doc.setFont(undefined, 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(descLines, PDF_PAGE_MARGINS.left + 4, y + 2);
    y += descLines.length * 3.8 + 1.5;
  }

  return y;
}

function applyPdfRunningHeaderAndFooter(doc, title, periodLabel, accentRgb = [5, 150, 105]) {
  const totalPages = doc.getNumberOfPages();
  const printStamp = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Header berulang halaman 2 ke atas
    if (p > 1) {
      doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      doc.rect(PDF_PAGE_MARGINS.left, 9, 2, 7.5, 'F');
      doc.setFontSize(8.5);
      doc.setFont(undefined, 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(`FinTrack  •  ${title}`, PDF_PAGE_MARGINS.left + 4, 13.8);

      if (periodLabel) {
        doc.setFontSize(8);
        doc.setFont(undefined, 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text(String(periodLabel), pageWidth - PDF_PAGE_MARGINS.right, 13.8, { align: 'right' });
      }

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(PDF_PAGE_MARGINS.left, 18.5, pageWidth - PDF_PAGE_MARGINS.right, 18.5);
    }

    // Footer di setiap halaman
    const footerLineY = pageHeight - 13.5;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(PDF_PAGE_MARGINS.left, footerLineY, pageWidth - PDF_PAGE_MARGINS.right, footerLineY);

    doc.setFontSize(7.5);
    doc.setFont(undefined, 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`FinTrack — Laporan Keuangan Pribadi  |  Dicetak: ${printStamp}`, PDF_PAGE_MARGINS.left, pageHeight - 8.5);

    doc.setFont(undefined, 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - PDF_PAGE_MARGINS.right, pageHeight - 8.5, { align: 'right' });
  }
}

function buildExcelExportPackage(type, layoutMode) {
  const workbook = XLSX.utils.book_new();
  const accountBalances = computeExportAccountBalances();
  const exportTimeLabel = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  const standardHeaders = ['Tanggal', 'Tipe', 'Sumber Rekening', 'Kategori', 'Subkategori', 'Nominal (IDR)', 'Biaya Admin (IDR)', 'Catatan'];
  const perAccountBaseHeaders = ['Tanggal', 'Tipe', 'Kategori', 'Subkategori', 'Nominal (IDR)', 'Biaya Admin (IDR)', 'Catatan'];

  const sheets = [];
  let filename = '';
  let scopeTxsAll = [];
  const suffixLayout = layoutMode === 'per_account' ? '_Format_Rekening' : '_Format_Standar';

  const buildSheetEntry = (sheetName, txList) => {
    const sorted = sortTxsDescByDate(txList);
    // Hanya tampilkan rekening yang bertransaksi di sheet/bulan ini (baik tersembunyi atau tidak)
    const sheetAccounts = layoutMode === 'per_account' ? getExportAccountsUsedInTxs(sorted) : [];
    const fullHeaders = layoutMode === 'per_account'
      ? [...perAccountBaseHeaders, ...sheetAccounts.map(a => a.name)]
      : standardHeaders;

    if (layoutMode === 'standard') {
      const aoa = [fullHeaders];
      let periodNetFlow = 0;
      let periodAdminTotal = 0;

      const previewRows = sorted.map(t => {
        const r = formatTxRow(t, 'standard');
        const amt = parseFloat(t.amount) || 0;
        const fee = parseFloat(t.adminFee) || 0;
        if (t.type === 'income') periodNetFlow += amt;
        else if (t.type === 'expense') periodNetFlow -= amt;
        periodAdminTotal += fee;

        const rowArr = [
          r['Tanggal'],
          r['Tipe'],
          r['Sumber Rekening'],
          r['Kategori'],
          r['Subkategori'],
          r['Nominal (IDR)'],
          r['Biaya Admin (IDR)'],
          r['Catatan']
        ];
        aoa.push(rowArr);
        return { rawType: t.type, cells: rowArr };
      });

      const summaryCells = sorted.length > 0
        ? ['TOTAL MUTASI', `${sorted.length} Tx`, '', '', '', periodNetFlow, periodAdminTotal, '']
        : null;
      const merges = [];
      if (summaryCells) {
        const sumRowIdx = aoa.length;
        aoa.push(summaryCells);
        merges.push({ s: { r: sumRowIdx, c: 2 }, e: { r: sumRowIdx, c: 4 } });
      }

      const worksheet = XLSX.utils.aoa_to_sheet(aoa);
      applyWorksheetStyling(worksheet, aoa, {
        merges,
        headerRows: new Set([0]),
        headerFill: '059669',
        summaryRows: summaryCells ? new Set([aoa.length - 1]) : new Set(),
        rightCols: new Set([5, 6]),
        centerCols: new Set([0, 1]),
        signedCols: (r, c) => summaryCells && r === (aoa.length - 1) && c === 5,
        wrapCols: new Set([7]),
        colCount: fullHeaders.length,
        minColWidths: { 0: 13, 1: 11, 2: 22, 3: 18, 4: 18, 5: 16, 6: 16, 7: 26 }
      });

      XLSX.utils.book_append_sheet(workbook, worksheet, sanitizeExcelSheetName(sheetName));

      return {
        name: sheetName,
        txCount: sorted.length,
        headers: fullHeaders,
        accounts: [],
        merges,
        balanceRow: null,
        summaryRow: summaryCells,
        rows: previewRows
      };
    }

    // VERSI 2: KOLOM REKENING YANG BERTRANSAKSI (+/- & SALDO SAAT EKSPOR), TERMASUK REKENING TERSEMBUNYI
    const aoa = [fullHeaders];
    const merges = [];

    // Baris Saldo Saat Ekspor (merge kolom 2..6 agar rapi seperti preview)
    const balanceCells = [
      'SALDO SAAT EKSPOR',
      exportTimeLabel,
      sheetAccounts.length > 0
        ? 'Saldo rekening yang bertransaksi pada periode ini (termasuk rekening tersembunyi)'
        : 'Tidak ada rekening yang melakukan transaksi pada periode ini',
      '',
      '',
      '',
      '',
      ...sheetAccounts.map(a => accountBalances[a.id] || 0)
    ];
    aoa.push(balanceCells);
    merges.push({ s: { r: 1, c: 2 }, e: { r: 1, c: 6 } });

    const periodAccTotals = {};
    sheetAccounts.forEach(a => { periodAccTotals[a.id] = 0; });
    let periodNetFlow = 0;
    let periodAdminTotal = 0;

    const previewRows = sorted.map(t => {
      const r = formatTxRow(t, 'per_account');
      const amt = parseFloat(t.amount) || 0;
      const fee = parseFloat(t.adminFee) || 0;
      if (t.type === 'income') periodNetFlow += amt;
      else if (t.type === 'expense') periodNetFlow -= amt;
      periodAdminTotal += fee;

      const accCells = sheetAccounts.map(a => {
        const delta = getAccountDeltaForTx(t, a.id);
        if (delta === null) return '';
        periodAccTotals[a.id] += delta;
        return delta;
      });

      const rowArr = [
        r['Tanggal'],
        r['Tipe'],
        r['Kategori'],
        r['Subkategori'],
        r['Nominal (IDR)'],
        r['Biaya Admin (IDR)'],
        r['Catatan'],
        ...accCells
      ];
      aoa.push(rowArr);

      return {
        rawType: t.type,
        cells: rowArr
      };
    });

    const summaryCells = [
      'TOTAL MUTASI',
      `${sorted.length} Tx`,
      '',
      '',
      periodNetFlow,
      periodAdminTotal,
      '',
      ...sheetAccounts.map(a => periodAccTotals[a.id] || 0)
    ];
    let hasSummary = false;
    if (sorted.length > 0) {
      hasSummary = true;
      const sumRowIdx = aoa.length;
      aoa.push(summaryCells);
      merges.push({ s: { r: sumRowIdx, c: 2 }, e: { r: sumRowIdx, c: 3 } });
    }

    const worksheet = XLSX.utils.aoa_to_sheet(aoa);
    applyWorksheetStyling(worksheet, aoa, {
      merges,
      headerRows: new Set([0]),
      headerFill: '4F46E5',
      balanceRowIdx: 1,
      summaryRows: hasSummary ? new Set([aoa.length - 1]) : new Set(),
      rightCols: (r, c) => c === 4 || c === 5 || c >= 7,
      centerCols: new Set([0, 1]),
      signedCols: (r, c) => r !== 1 && (c === 4 || c >= 7),
      wrapCols: new Set([6]),
      colCount: fullHeaders.length,
      minColWidths: { 0: 19, 1: 15, 2: 18, 3: 18, 4: 16, 5: 16, 6: 26 }
    });

    XLSX.utils.book_append_sheet(workbook, worksheet, sanitizeExcelSheetName(sheetName));

    return {
      name: sheetName,
      txCount: sorted.length,
      headers: fullHeaders,
      accounts: sheetAccounts,
      merges,
      balanceRow: balanceCells,
      summaryRow: hasSummary ? summaryCells : null,
      rows: previewRows
    };
  };

  if (type === 'yearly') {
    const year = document.getElementById('export-year-select')?.value || String(curYear);
    scopeTxsAll = transactions.filter(t => t.date && t.date.startsWith(year));
    for (let m = 1; m <= 12; m++) {
      const monthKey = `${year}-${String(m).padStart(2, '0')}`;
      const monthName = monthNamesID[m - 1];
      const monthTxs = scopeTxsAll.filter(t => t.date && t.date.startsWith(monthKey));
      sheets.push(buildSheetEntry(monthName, monthTxs));
    }
    filename = `FinTrack_Laporan_Transaksi_Tahunan_${year}${suffixLayout}.xlsx`;
  } else if (type === 'monthly') {
    const monthVal = document.getElementById('export-month-input')?.value || dashboardSelectedMonth;
    const parts = monthVal.split('-').map(Number);
    const y = parts[0] || curYear;
    const m = parts[1] || 1;
    scopeTxsAll = transactions.filter(t => t.date && t.date.startsWith(monthVal));
    sheets.push(buildSheetEntry(`${monthNamesID[m - 1]} ${y}`, scopeTxsAll));
    filename = `FinTrack_Laporan_Transaksi_Bulanan_${monthVal}${suffixLayout}.xlsx`;
  } else {
    scopeTxsAll = [...transactions];
    sheets.push(buildSheetEntry('Semua Transaksi', scopeTxsAll));
    filename = `FinTrack_Laporan_Transaksi_Semua_Waktu_${getLocalDateStr()}${suffixLayout}.xlsx`;
  }

  const activeAccounts = layoutMode === 'per_account' ? getExportAccountsUsedInTxs(scopeTxsAll) : [];

  return {
    format: 'excel',
    scopeType: type,
    layoutMode,
    filename,
    summary: computeExportTxSummary(scopeTxsAll),
    activeAccounts,
    accountBalances,
    exportTimeLabel,
    sheets,
    activeSheetIndex: 0,
    workbook
  };
}

function buildPdfExportPackage(type, layoutMode) {
  const { jsPDF } = window.jspdf;
  const accountBalances = computeExportAccountBalances();
  const exportTimeLabel = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  const isPerAccount = layoutMode === 'per_account';

  let scopeTxs = [];
  let title = '';
  let periodBadge = '';
  let filename = '';
  let monthlyRows = [];
  const suffixLayout = isPerAccount ? '_Format_Rekening' : '_Format_Standar';

  if (type === 'yearly') {
    const year = document.getElementById('export-year-select')?.value || String(curYear);
    scopeTxs = transactions.filter(t => t.date && t.date.startsWith(year));
    title = `Laporan Keuangan Tahunan (${year})`;
    periodBadge = `Tahun ${year}`;
    filename = `FinTrack_Laporan_Transaksi_Tahunan_${year}${suffixLayout}.pdf`;

    for (let m = 1; m <= 12; m++) {
      const mKey = `${year}-${String(m).padStart(2, '0')}`;
      let inM = 0, outM = 0;
      const monthTxCount = scopeTxs.filter(t => t.date && t.date.startsWith(mKey)).length;
      scopeTxs.filter(t => t.date && t.date.startsWith(mKey)).forEach(t => {
        const amt = parseFloat(t.amount) || 0;
        const fee = parseFloat(t.adminFee) || 0;
        if (t.type === 'income') inM += amt;
        else if (t.type === 'expense') outM += amt;
        else if (t.type === 'transfer' && fee > 0) outM += fee;
      });
      monthlyRows.push([monthNamesID[m - 1], String(monthTxCount), formatCurrency(inM), formatCurrency(outM), formatSignedCurrency(inM - outM)]);
    }
  } else if (type === 'monthly') {
    const monthVal = document.getElementById('export-month-input')?.value || dashboardSelectedMonth;
    const parts = monthVal.split('-').map(Number);
    const y = parts[0] || curYear;
    const m = parts[1] || 1;
    const monthName = `${monthNamesID[m - 1]} ${y}`;
    scopeTxs = transactions.filter(t => t.date && t.date.startsWith(monthVal));
    title = `Laporan Keuangan Bulanan — ${monthName}`;
    periodBadge = monthName;
    filename = `FinTrack_Laporan_Transaksi_Bulanan_${monthVal}${suffixLayout}.pdf`;
  } else {
    scopeTxs = [...transactions];
    title = 'Laporan Riwayat Keuangan (Semua Waktu)';
    periodBadge = 'Semua Waktu';
    filename = `FinTrack_Laporan_Transaksi_Semua_Waktu_${getLocalDateStr()}${suffixLayout}.pdf`;
  }

  // Filter rekening HANYA yang melakukan transaksi pada periode ini (termasuk rekening tersembunyi)
  const activeAccounts = isPerAccount ? getExportAccountsUsedInTxs(scopeTxs) : [];
  const orientation = (isPerAccount && activeAccounts.length > 0) ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const accentRgb = isPerAccount ? [79, 70, 229] : (type === 'yearly' ? [37, 99, 235] : [5, 150, 105]);

  const standardHead = ['Tanggal', 'Rekening', 'Kategori', 'Subkategori', 'Catatan', 'Nominal'];
  const perAccountBaseHead = ['Tanggal', 'Kategori', 'Subkategori', 'Catatan', 'Nominal'];
  const fullHead = isPerAccount
    ? [...perAccountBaseHead, ...activeAccounts.map(a => a.name)]
    : standardHead;

  const baseColumnStyles = isPerAccount
    ? {
        0: { cellWidth: 20 },
        1: { cellWidth: 26 },
        2: { cellWidth: 24 },
        3: { cellWidth: 34 },
        4: { cellWidth: 26, halign: 'right', fontStyle: 'bold' }
      }
    : {
        0: { cellWidth: 21 },
        1: { cellWidth: 36 },
        2: { cellWidth: 27 },
        3: { cellWidth: 25 },
        4: { cellWidth: 41 },
        5: { cellWidth: 32, halign: 'right', fontStyle: 'bold' }
      };

  if (isPerAccount) {
    activeAccounts.forEach((_, idx) => {
      baseColumnStyles[5 + idx] = { halign: 'right', fontStyle: 'bold' };
    });
  }

  const summary = computeExportTxSummary(scopeTxs);
  const subtitle = `Dicetak: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}  •  ${isPerAccount ? 'Mode Versi 2 (Per Rekening)' : 'Mode Versi 1 (Standar)'}`;

  let curY = drawPdfHeroHeader(doc, title, periodBadge, subtitle, accentRgb);

  // 1. Ringkasan Arus Kas Periode
  curY = drawPdfSectionIntro(
    doc,
    curY,
    '1. Ringkasan Arus Kas Periode',
    'Ikhtisar jumlah transaksi, total pemasukan, total pengeluaran (termasuk biaya admin transfer), serta selisih arus kas bersih pada periode laporan.',
    accentRgb,
    20
  );

  doc.autoTable({
    startY: curY,
    margin: PDF_PAGE_MARGINS,
    head: [['Jumlah Transaksi', 'Total Pemasukan', 'Total Pengeluaran (inc. Admin)', 'Arus Kas Bersih']],
    body: [[
      `${summary.count} Data`,
      `+${formatCurrency(summary.totalIn)}`,
      `-${formatCurrency(summary.totalOut)}`,
      formatSignedCurrency(summary.net)
    ]],
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: { fontSize: 8.5, cellPadding: 2.5, lineColor: [226, 232, 240], lineWidth: 0.25 },
    headStyles: { fillColor: [241, 245, 249], textColor: [51, 65, 85], fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', fontStyle: 'bold' },
      1: { halign: 'right', textColor: [5, 150, 105], fontStyle: 'bold' },
      2: { halign: 'right', textColor: [225, 29, 72], fontStyle: 'bold' },
      3: { halign: 'right', fontStyle: 'bold' }
    }
  });
  curY = doc.lastAutoTable.finalY + 6;

  // 2. Rekap Bulanan (jika mode Tahunan)
  if (type === 'yearly' && monthlyRows.length > 0) {
    curY = drawPdfSectionIntro(
      doc,
      curY,
      '2. Rekapitulasi Arus Kas per Bulan (Januari – Desember)',
      'Perbandingan jumlah transaksi, pemasukan, pengeluaran, dan surplus/defisit bersih di setiap bulan dalam tahun terpilih.',
      [16, 185, 129],
      96
    );
    doc.autoTable({
      startY: curY,
      margin: PDF_PAGE_MARGINS,
      head: [['Bulan', 'Trx', 'Pemasukan', 'Pengeluaran (inc. Admin)', 'Arus Kas Bersih']],
      body: monthlyRows,
      theme: 'striped',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 8, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'center' },
        2: { halign: 'right', textColor: [5, 150, 105] },
        3: { halign: 'right', textColor: [225, 29, 72] },
        4: { halign: 'right', fontStyle: 'bold' }
      }
    });
    curY = doc.lastAutoTable.finalY + 6;
  }

  // 3. Tabel Saldo Rekening Bertransaksi (khusus Versi 2)
  if (isPerAccount) {
    const accSecNum = type === 'yearly' ? '3' : '2';
    const accEstH = Math.max(24, (activeAccounts.length + 2) * 7.5);
    curY = drawPdfSectionIntro(
      doc,
      curY,
      `${accSecNum}. Rekening Sumber Dana Aktif Transaksi & Saldo Saat Ekspor`,
      'Menampilkan rekening yang memiliki transaksi pada periode ini (termasuk rekening yang disembunyikan) beserta saldo aktual saat ekspor; rekening tanpa transaksi tidak ditampilkan.',
      [79, 70, 229],
      accEstH
    );

    if (activeAccounts.length > 0) {
      doc.autoTable({
        startY: curY,
        margin: PDF_PAGE_MARGINS,
        head: [['Nama Rekening', 'Jenis', 'Status Tampilan', 'Saldo Saat Ekspor']],
        body: activeAccounts.map(a => [
          a.name,
          a.type || 'Rekening',
          (a.showOnDashboard === false) ? 'Disembunyikan di Dashboard' : 'Tampil di Dashboard',
          formatCurrency(accountBalances[a.id] || 0)
        ]),
        theme: 'grid',
        rowPageBreak: 'avoid',
        showHead: 'everyPage',
        styles: { fontSize: 8, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
        headStyles: { fillColor: [238, 242, 255], textColor: [55, 48, 163], fontStyle: 'bold' },
        columnStyles: { 3: { halign: 'right', fontStyle: 'bold', textColor: [6, 95, 70] } }
      });
      curY = doc.lastAutoTable.finalY + 6;
    } else {
      doc.autoTable({
        startY: curY,
        margin: PDF_PAGE_MARGINS,
        body: [['Tidak ada rekening yang tercatat melakukan transaksi pada periode ini.']],
        theme: 'plain',
        styles: { fontSize: 8, fontStyle: 'italic', textColor: [100, 116, 139] }
      });
      curY = doc.lastAutoTable.finalY + 5;
    }
  }

  // 4. Rincian Mutasi Transaksi
  const sortedTxs = sortTxsDescByDate(scopeTxs);
  const periodAccTotals = {};
  activeAccounts.forEach(a => { periodAccTotals[a.id] = 0; });
  let periodNetFlow = 0;

  let balanceRow = null;
  const detailRows = sortedTxs.map(t => {
    const baseRow = formatPdfDetailRow(t, layoutMode);
    const amt = parseFloat(t.amount) || 0;
    if (t.type === 'income') periodNetFlow += amt;
    else if (t.type === 'expense') periodNetFlow -= amt;

    if (!isPerAccount) {
      return { rawType: t.type, cells: baseRow };
    }

    const accCells = activeAccounts.map(a => {
      const delta = getAccountDeltaForTx(t, a.id);
      if (delta === null) return '-';
      periodAccTotals[a.id] += delta;
      return formatSignedCurrency(delta);
    });

    return {
      rawType: t.type,
      cells: [...baseRow, ...accCells]
    };
  });

  const pdfBody = [];
  if (isPerAccount && activeAccounts.length > 0) {
    balanceRow = [
      'SALDO SAAT EKSPOR',
      exportTimeLabel,
      'Rekening Bertransaksi',
      'Posisi saldo saat ekspor',
      '-',
      ...activeAccounts.map(a => formatCurrency(accountBalances[a.id] || 0))
    ];
    pdfBody.push(balanceRow);
  }

  detailRows.forEach(r => pdfBody.push(r.cells));

  let summaryRow = null;
  if (isPerAccount && sortedTxs.length > 0) {
    summaryRow = [
      'TOTAL MUTASI',
      `${sortedTxs.length} Transaksi`,
      '',
      '',
      formatSignedCurrency(periodNetFlow),
      ...activeAccounts.map(a => formatSignedCurrency(periodAccTotals[a.id] || 0))
    ];
    pdfBody.push(summaryRow);
  }

  const mutasiSecNum = isPerAccount ? (type === 'yearly' ? '4' : '3') : (type === 'yearly' ? '3' : '2');
  curY = drawPdfSectionIntro(
    doc,
    curY,
    `${mutasiSecNum}. Rincian Mutasi Transaksi (Urutan Terbaru di Atas)`,
    'Daftar lengkap mutasi diurutkan dari tanggal terbaru. Tanda (+) menandakan pemasukan/transfer masuk, sedangkan (-) menandakan pengeluaran/transfer keluar.',
    accentRgb,
    36
  );

  const tableFontSize = isPerAccount && activeAccounts.length >= 4 ? 6.5 : 7.5;
  const amountStartCol = isPerAccount ? 4 : 5;
  doc.autoTable({
    startY: curY,
    margin: PDF_PAGE_MARGINS,
    head: [fullHead],
    body: pdfBody.length > 0 ? pdfBody : [[{ content: 'Belum ada transaksi tercatat pada periode ini.', colSpan: fullHead.length, styles: { halign: 'center', fontStyle: 'italic', textColor: [148, 163, 184] } }]],
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: tableFontSize, cellPadding: 2, overflow: 'linebreak', lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: baseColumnStyles,
    didParseCell: function(data) {
      if (data.section !== 'body' || pdfBody.length === 0) return;
      const isBalanceRow = Boolean(balanceRow) && data.row.index === 0;
      const isTotalRow = Boolean(summaryRow) && data.row.index === (pdfBody.length - 1);

      if (isBalanceRow) {
        data.cell.styles.fillColor = [236, 253, 245];
        data.cell.styles.textColor = [6, 95, 70];
        data.cell.styles.fontStyle = 'bold';
        return;
      }
      if (isTotalRow) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = 'bold';
      }

      if (data.column.index >= amountStartCol) {
        const txt = String(data.cell.raw || '');
        if (txt.startsWith('+')) {
          data.cell.styles.textColor = [5, 150, 105];
        } else if (txt.startsWith('-Rp') || txt.startsWith('-')) {
          if (txt !== '-') data.cell.styles.textColor = [225, 29, 72];
        }
      }
    }
  });

  // Terapkan Header halaman lanjutan & Footer bernomor pada seluruh halaman A4
  applyPdfRunningHeaderAndFooter(doc, title, periodBadge, accentRgb);

  const pdfBlob = doc.output('blob');
  const pdfBlobUrl = URL.createObjectURL(pdfBlob);

  return {
    format: 'pdf',
    scopeType: type,
    layoutMode,
    filename,
    title,
    subtitle,
    summary,
    activeAccounts,
    accountBalances,
    exportTimeLabel,
    monthlyRows,
    head: fullHead,
    balanceRow,
    detailRows,
    summaryRow,
    doc,
    pdfBlobUrl,
    viewMode: 'table'
  };
}

function cleanupPendingExportPreviewUrl() {
  if (pendingExportPreviewState && pendingExportPreviewState.pdfBlobUrl) {
    try {
      URL.revokeObjectURL(pendingExportPreviewState.pdfBlobUrl);
    } catch (_) {}
    pendingExportPreviewState.pdfBlobUrl = null;
  }
}

function previewDocumentExport() {
  const format = document.getElementById('export-target-format')?.value || 'excel';
  const scopeType = document.querySelector('input[name="export-scope-type"]:checked')?.value || 'yearly';
  const layoutMode = document.querySelector('input[name="export-layout-mode"]:checked')?.value || 'standard';

  cleanupPendingExportPreviewUrl();

  try {
    pendingExportPreviewState = (format === 'excel')
      ? buildExcelExportPackage(scopeType, layoutMode)
      : buildPdfExportPackage(scopeType, layoutMode);
  } catch (err) {
    console.error('Gagal menyusun pratinjau ekspor:', err);
    showAppAlert('Gagal menyiapkan pratinjau dokumen ekspor. Silakan coba lagi.');
    return;
  }

  closeModal('export-options-modal');
  renderExportPreviewModal();
  openModal('export-preview-modal');
  lucide.createIcons();
}

function executeDocumentExport() {
  previewDocumentExport();
}

function renderExportPreviewModal() {
  const state = pendingExportPreviewState;
  if (!state) return;

  const isExcel = state.format === 'excel';
  const isPerAccount = state.layoutMode === 'per_account';

  const iconWrap = document.getElementById('export-preview-icon-wrap');
  const iconEl = document.getElementById('export-preview-icon');
  const titleEl = document.getElementById('export-preview-title');
  const badgeEl = document.getElementById('export-preview-layout-badge');
  const subEl = document.getElementById('export-preview-subtitle');
  const fnEl = document.getElementById('export-preview-filename');
  const dlLbl = document.getElementById('export-preview-download-label');

  const backBtn = document.getElementById('export-preview-back-btn');
  if (backBtn) backBtn.classList.toggle('hidden', Boolean(state.isCategoryExport));

  if (iconWrap) iconWrap.className = `p-2 rounded-xl shrink-0 ${isExcel ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`;
  if (iconEl) iconEl.setAttribute('data-lucide', isExcel ? 'file-spreadsheet' : 'file-text');
  if (titleEl) {
    titleEl.textContent = state.isCategoryExport
      ? 'Preview Ekspor Daftar Kategori (.xlsx)'
      : (isExcel ? 'Preview Ekspor Excel (.xlsx)' : 'Preview Ekspor PDF (.pdf)');
  }
  if (badgeEl) {
    if (state.isCategoryExport) {
      badgeEl.textContent = 'Daftar Kategori';
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200';
    } else if (state.isAnalysisExport) {
      badgeEl.textContent = state.scopeType === 'year_12_months'
        ? 'Tahunan Lengkap (12 Bln)'
        : (state.scopeType === 'year' ? 'Analisa Tahunan' : 'Analisa Bulanan');
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full border bg-indigo-50 text-indigo-700 border-indigo-200';
    } else {
      badgeEl.textContent = isPerAccount ? 'Format Rekening (+/-)' : 'Format Standar';
      badgeEl.className = `text-[10px] font-bold px-2 py-0.5 rounded-full border ${isPerAccount ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-slate-100 text-slate-700 border-slate-200'}`;
    }
  }
  if (subEl) {
    if (state.isCategoryExport) {
      subEl.textContent = 'Pratinjau daftar kategori & subkategori sebelum mengunduh file Excel.';
    } else if (state.isAnalysisExport) {
      subEl.textContent = `Pratinjau laporan analisa finansial (${state.analysisData?.periodLabel || ''}) sebelum mengunduh file.`;
    } else {
      subEl.textContent = isPerAccount
        ? 'Menampilkan kolom seluruh rekening yang bertransaksi pada periode ini (termasuk rekening tersembunyi) beserta saldo saat ekspor.'
        : 'Tinjau isi tabel sebelum menyimpan berkas.';
    }
  }
  if (fnEl) fnEl.textContent = state.filename;
  if (dlLbl) dlLbl.textContent = isExcel ? 'Unduh Excel (.xlsx)' : 'Unduh PDF (.pdf)';

  // Ringkasan KPI + Info Analisa / Saldo Rekening Bertransaksi / Daftar Kategori
  const summaryWrap = document.getElementById('export-preview-summary');
  if (summaryWrap) {
    if (state.isCategoryExport && state.categorySummary) {
      const cs = state.categorySummary;
      summaryWrap.innerHTML = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span class="text-[10px] text-slate-500 font-semibold block">Total Kategori</span>
            <strong class="text-sm text-slate-900">${cs.totalCategories} Kategori</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200">
            <span class="text-[10px] text-rose-700 font-semibold block">Kategori Pengeluaran</span>
            <strong class="text-sm text-rose-700">${cs.expenseCount} Kategori</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <span class="text-[10px] text-emerald-700 font-semibold block">Kategori Pemasukan</span>
            <strong class="text-sm text-emerald-700">${cs.incomeCount} Kategori</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
            <span class="text-[10px] text-indigo-700 font-semibold block">Total Subkategori</span>
            <strong class="text-sm text-indigo-700">${cs.totalSubcategories} Subkategori</strong>
          </div>
        </div>
      `;
    } else if (state.isAnalysisExport && state.analysisData) {
      const a = state.analysisData;
      summaryWrap.innerHTML = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span class="text-[10px] text-slate-500 font-semibold block">Rasio Tabungan</span>
            <strong class="text-sm text-slate-900">${a.savingRatio.toFixed(1)}% <span class="text-[10px] font-semibold text-emerald-700">(${escapeHtml(a.savingStatus)})</span></strong>
          </div>
          <div class="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <span class="text-[10px] text-emerald-700 font-semibold block">Total Pemasukan</span>
            <strong class="text-sm text-emerald-700">+${formatCurrency(a.totalInflow)}</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200">
            <span class="text-[10px] text-rose-700 font-semibold block">Total Pengeluaran</span>
            <strong class="text-sm text-rose-600">-${formatCurrency(a.totalOutflow)}</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span class="text-[10px] text-slate-500 font-semibold block">Arus Kas Bersih</span>
            <strong class="text-sm ${a.netCashFlow >= 0 ? 'text-slate-900' : 'text-rose-600'}">${formatSignedCurrency(a.netCashFlow)}</strong>
          </div>
        </div>
      `;
    } else {
      const s = state.summary;
      const activeSheet = isExcel ? (state.sheets[state.activeSheetIndex] || state.sheets[0]) : null;
      const displayAccounts = isPerAccount
        ? ((activeSheet && Array.isArray(activeSheet.accounts) && state.sheets.length > 1) ? activeSheet.accounts : state.activeAccounts)
        : [];
      const hiddenIncludedCount = displayAccounts.filter(a => a.showOnDashboard === false).length;

      const accChipsHtml = isPerAccount
        ? (displayAccounts.length > 0
          ? `
            <div class="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
              <div class="text-[11px] font-bold text-emerald-900 mb-1.5 flex items-center justify-between gap-2 flex-wrap">
                <span class="inline-flex items-center gap-1"><i data-lucide="landmark" class="w-3.5 h-3.5 text-emerald-600"></i> Rekening Bertransaksi${activeSheet && state.sheets.length > 1 ? ` (${escapeHtml(activeSheet.name)})` : ''} — Saldo Saat Ekspor</span>
                <span class="text-[10px] font-medium text-emerald-700">${displayAccounts.length} Rekening${hiddenIncludedCount > 0 ? ` (${hiddenIncludedCount} Tersembunyi ikut tampil)` : ''}</span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                ${displayAccounts.map(a => {
                  const bal = state.accountBalances[a.id] || 0;
                  return `
                    <span class="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1.5">
                      <span>${escapeHtml(a.name)}${a.showOnDashboard === false ? ' <em class="text-[9px] text-slate-400">(Tersembunyi)</em>' : ''}:</span>
                      <strong class="${bal >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${formatCurrency(bal)}</strong>
                    </span>
                  `;
                }).join('')}
              </div>
            </div>
          `
          : `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-medium">Tidak ada rekening yang melakukan transaksi pada periode${activeSheet ? ` "${escapeHtml(activeSheet.name)}"` : ''} ini, sehingga kolom rekening tidak ditampilkan.</div>`)
        : '';

      summaryWrap.innerHTML = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span class="text-[10px] text-slate-500 font-semibold block">Jumlah Transaksi</span>
            <strong class="text-sm text-slate-900">${s.count} Data</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <span class="text-[10px] text-emerald-700 font-semibold block">Total Pemasukan</span>
            <strong class="text-sm text-emerald-700">+${formatCurrency(s.totalIn)}</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200">
            <span class="text-[10px] text-rose-700 font-semibold block">Pengeluaran (inc. Admin)</span>
            <strong class="text-sm text-rose-600">-${formatCurrency(s.totalOut)}</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span class="text-[10px] text-slate-500 font-semibold block">Arus Kas Bersih</span>
            <strong class="text-sm ${s.net >= 0 ? 'text-slate-900' : 'text-rose-600'}">${formatSignedCurrency(s.net)}</strong>
          </div>
        </div>
        ${accChipsHtml}
      `;
    }
  }

  // Controls (Sheet tabs untuk Excel atau Mode switcher untuk PDF)
  const controlsWrap = document.getElementById('export-preview-controls');
  if (controlsWrap) {
    if (isExcel) {
      if (state.sheets.length > 1) {
        controlsWrap.classList.remove('hidden');
        controlsWrap.innerHTML = state.sheets.map((sh, idx) => `
          <button type="button" onclick="selectExcelPreviewSheet(${idx})" class="shrink-0 px-3 py-1.5 rounded-lg border text-xs font-bold transition whitespace-nowrap inline-flex items-center gap-1.5 ${
            idx === state.activeSheetIndex
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }">
            <span>${escapeHtml(sh.name)}</span>
            <span class="text-[10px] px-1.5 py-0.2 rounded-full ${idx === state.activeSheetIndex ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-500'}">${sh.txCount}</span>
          </button>
        `).join('');
      } else {
        controlsWrap.classList.add('hidden');
        controlsWrap.innerHTML = '';
      }
    } else {
      controlsWrap.classList.remove('hidden');
      controlsWrap.innerHTML = `
        <button type="button" onclick="switchPdfPreviewMode('table')" class="shrink-0 px-3 py-1.5 rounded-lg border text-xs font-bold transition inline-flex items-center gap-1.5 ${
          state.viewMode === 'table'
            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
        }">
          <i data-lucide="table" class="w-3.5 h-3.5"></i>
          <span>Pratinjau Tabel &amp; Halaman</span>
        </button>
        <button type="button" onclick="switchPdfPreviewMode('pdf')" class="shrink-0 px-3 py-1.5 rounded-lg border text-xs font-bold transition inline-flex items-center gap-1.5 ${
          state.viewMode === 'pdf'
            ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
        }">
          <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
          <span>Pratinjau Dokumen PDF (A4)</span>
        </button>
      `;
    }
  }

  renderExportPreviewBody();
}

function selectExcelPreviewSheet(idx) {
  if (!pendingExportPreviewState || pendingExportPreviewState.format !== 'excel') return;
  pendingExportPreviewState.activeSheetIndex = idx;
  renderExportPreviewModal();
  lucide.createIcons();
}

function switchPdfPreviewMode(mode) {
  if (!pendingExportPreviewState || pendingExportPreviewState.format !== 'pdf') return;
  pendingExportPreviewState.viewMode = mode;
  renderExportPreviewModal();
  lucide.createIcons();
}

function formatPreviewCellHtml(val, opts = {}) {
  const {
    isAmountOrAccountCol = false,
    isSignedCol = false,
    isBalanceRow = false,
    isSummaryRow = false
  } = opts;

  if (val === '' || val === null || val === undefined) {
    return `<span class="text-slate-300">-</span>`;
  }
  if (typeof val === 'number') {
    const cls = isBalanceRow
      ? (val >= 0 ? 'text-emerald-800 font-bold' : 'text-rose-700 font-bold')
      : (val > 0 && isSignedCol
          ? 'text-emerald-700 font-bold'
          : (val < 0 ? 'text-rose-600 font-bold' : 'text-slate-800 font-semibold'));

    if (!isBalanceRow && isSignedCol) {
      return `<span class="${cls}">${formatSignedCurrency(val)}</span>`;
    }
    return `<span class="${cls}">${formatCurrency(val)}</span>`;
  }

  const str = String(val);
  if (isAmountOrAccountCol && !isBalanceRow) {
    if (str.startsWith('+')) return `<span class="text-emerald-700 font-bold">${escapeHtml(str)}</span>`;
    if (str.startsWith('-Rp') || (str.startsWith('-') && str !== '-')) {
      return `<span class="text-rose-600 font-bold">${escapeHtml(str)}</span>`;
    }
  }
  if (isBalanceRow && isAmountOrAccountCol && str !== '-') {
    return `<span class="text-emerald-800 font-bold">${escapeHtml(str)}</span>`;
  }
  if (isSummaryRow && isAmountOrAccountCol) {
    if (str.startsWith('+')) return `<span class="text-emerald-700 font-bold">${escapeHtml(str)}</span>`;
    if (str.startsWith('-')) return `<span class="text-rose-600 font-bold">${escapeHtml(str)}</span>`;
  }
  return escapeHtml(str).replace(/\n/g, '<br/>');
}

function renderMergedRowCellsHtml(rowCells, rowIdx, merges, renderCellFn) {
  const mergeList = merges || [];
  let html = '';
  for (let c = 0; c < rowCells.length; c++) {
    const m = mergeList.find(item => item.s.r === rowIdx && item.s.c === c);
    const isShadowed = !m && mergeList.some(item => rowIdx >= item.s.r && rowIdx <= item.e.r && c >= item.s.c && c <= item.e.c);
    if (isShadowed) continue;
    const colspan = m ? (m.e.c - m.s.c + 1) : 1;
    html += renderCellFn(rowCells[c], c, colspan);
  }
  return html;
}

let pdfPreviewZoom = 1.0;
let pdfPreviewRenderSeq = 0;

function adjustPdfPreviewZoom(delta) {
  pdfPreviewZoom = Math.max(0.6, Math.min(2.0, Number((pdfPreviewZoom + delta).toFixed(2))));
  const zoomLbl = document.getElementById('export-preview-pdf-zoom-label');
  if (zoomLbl) zoomLbl.textContent = `${Math.round(pdfPreviewZoom * 100)}%`;
  if (pendingExportPreviewState && pendingExportPreviewState.format === 'pdf' && pendingExportPreviewState.viewMode === 'pdf') {
    renderPdfPagesPreview(pendingExportPreviewState);
  }
}

async function renderPdfPagesPreview(state) {
  const pagesWrap = document.getElementById('export-preview-pdf-pages');
  const pageInfoEl = document.getElementById('export-preview-pdf-page-info');
  const zoomLbl = document.getElementById('export-preview-pdf-zoom-label');
  if (!pagesWrap || !state || !state.doc) return;

  const seq = ++pdfPreviewRenderSeq;
  if (zoomLbl) zoomLbl.textContent = `${Math.round(pdfPreviewZoom * 100)}%`;

  if (typeof window.pdfjsLib === 'undefined') {
    if (pageInfoEl) pageInfoEl.textContent = 'Pratinjau Dokumen PDF (Offline Fallback)';
    pagesWrap.innerHTML = `
      <div class="max-w-md w-full my-auto p-5 rounded-2xl bg-white border border-slate-200 shadow-sm text-center space-y-3">
        <div class="text-sm font-bold text-slate-800">Renderer PDF Sedang Offline</div>
        <p class="text-xs text-slate-500">Halaman PDF lengkap siap diunduh, atau gunakan pratinjau tabel terstruktur untuk memeriksa seluruh isi laporan.</p>
        <button type="button" onclick="switchPdfPreviewMode('table')" class="h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition">Buka Pratinjau Tabel &amp; Halaman</button>
      </div>
    `;
    return;
  }

  if (pageInfoEl) pageInfoEl.textContent = 'Merender halaman A4...';
  pagesWrap.innerHTML = `<div class="py-12 text-xs text-slate-500 font-semibold">Menyiapkan halaman A4...</div>`;

  try {
    const rawBuf = state.doc.output('arraybuffer');
    const pdfBytes = new Uint8Array(rawBuf);
    const loadingTask = window.pdfjsLib.getDocument({
      data: pdfBytes,
      disableWorker: Boolean(window.pdfjsWorker)
    });
    const pdfDoc = await loadingTask.promise;
    if (seq !== pdfPreviewRenderSeq) return;

    const totalPages = pdfDoc.numPages;
    if (pageInfoEl) pageInfoEl.textContent = `Dokumen A4 • ${totalPages} Halaman`;
    pagesWrap.innerHTML = '';

    const containerWidth = Math.max(260, (pagesWrap.clientWidth || 720) - 36);
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    for (let p = 1; p <= totalPages; p++) {
      if (seq !== pdfPreviewRenderSeq) return;
      const page = await pdfDoc.getPage(p);
      if (seq !== pdfPreviewRenderSeq) return;

      const baseViewport = page.getViewport({ scale: 1 });
      const fitScale = Math.min(1.35, containerWidth / baseViewport.width);
      const cssScale = Math.max(0.4, fitScale * pdfPreviewZoom);
      const viewport = page.getViewport({ scale: cssScale * dpr });

      const card = document.createElement('div');
      card.className = 'bg-white rounded-md shadow-md border border-slate-300 overflow-hidden shrink-0 flex flex-col items-center';

      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${Math.floor(baseViewport.width * cssScale)}px`;
      canvas.style.height = `${Math.floor(baseViewport.height * cssScale)}px`;
      canvas.className = 'block bg-white';

      const pageCaption = document.createElement('div');
      pageCaption.className = 'w-full px-3 py-1 bg-slate-50 border-t border-slate-200 text-[10px] font-semibold text-slate-500 flex justify-between';
      pageCaption.innerHTML = `<span>Format A4</span><span>Halaman ${p} dari ${totalPages}</span>`;

      card.appendChild(canvas);
      card.appendChild(pageCaption);
      pagesWrap.appendChild(card);

      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;
    }
  } catch (err) {
    console.error('Gagal merender pratinjau PDF:', err);
    if (seq !== pdfPreviewRenderSeq) return;
    if (pageInfoEl) pageInfoEl.textContent = 'Pratinjau Dokumen PDF';
    pagesWrap.innerHTML = `
      <div class="max-w-md w-full my-auto p-5 rounded-2xl bg-white border border-rose-200 shadow-sm text-center space-y-3">
        <div class="text-sm font-bold text-rose-700">Gagal Menampilkan Canvas PDF</div>
        <p class="text-xs text-slate-500">Anda tetap dapat memeriksa isi lengkap di tab Pratinjau Tabel atau langsung mengunduh file PDF.</p>
        <button type="button" onclick="switchPdfPreviewMode('table')" class="h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition">Buka Pratinjau Tabel &amp; Halaman</button>
      </div>
    `;
  }
}

function renderExportPreviewBody() {
  const state = pendingExportPreviewState;
  const tableWrap = document.getElementById('export-preview-table-wrap');
  const frameWrap = document.getElementById('export-preview-pdf-frame-wrap');
  if (!state || !tableWrap) return;

  if (state.format === 'pdf' && state.viewMode === 'pdf') {
    tableWrap.classList.add('hidden');
    if (frameWrap) frameWrap.classList.remove('hidden');
    renderPdfPagesPreview(state);
    return;
  }

  if (frameWrap) frameWrap.classList.add('hidden');
  tableWrap.classList.remove('hidden');

  if (state.isCategoryExport) {
    renderCategoryExportPreviewBody(state, tableWrap);
    return;
  }

  if (state.isAnalysisExport) {
    renderAnalysisExportPreviewBody(state, tableWrap);
    return;
  }

  const MAX_PREVIEW_ROWS = 250;
  const isPerAccount = state.layoutMode === 'per_account';

  if (state.format === 'excel') {
    const sheet = state.sheets[state.activeSheetIndex] || state.sheets[0];
    if (!sheet) {
      tableWrap.innerHTML = `<div class="py-10 text-center text-xs text-slate-400">Tidak ada data untuk ditampilkan.</div>`;
      return;
    }

    const totalRows = sheet.rows.length;
    const displayRows = sheet.rows.slice(0, MAX_PREVIEW_ROWS);
    const noteIdx = isPerAccount ? 6 : 7;
    const nomIdx = isPerAccount ? 4 : 5;
    const isRightCol = (idx) => idx >= nomIdx && idx !== noteIdx;
    const isSignedExcelCol = (idx) => isPerAccount && (idx === nomIdx || idx > noteIdx);
    const summaryRowIndex = isPerAccount ? (sheet.rows.length + 2) : (sheet.rows.length + 1);

    tableWrap.innerHTML = `
      <table class="w-full text-left text-[11px] sm:text-xs border-collapse">
        <thead class="sticky top-0 z-10 ${isPerAccount ? 'bg-indigo-600' : 'bg-emerald-600'} text-white shadow-2xs">
          <tr>
            ${sheet.headers.map((h, idx) => `
              <th class="px-3 py-2.5 font-bold whitespace-nowrap border border-white/20 ${isRightCol(idx) ? 'text-right' : ''}">${escapeHtml(h)}</th>
            `).join('')}
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-200 bg-white">
          ${sheet.balanceRow ? `
            <tr class="bg-emerald-50/90 border-b-2 border-emerald-300 font-semibold">
              ${renderMergedRowCellsHtml(sheet.balanceRow, 1, sheet.merges, (cell, idx, colspan) => `
                <td ${colspan > 1 ? `colspan="${colspan}"` : ''} class="px-3 py-2 border border-emerald-200 whitespace-nowrap ${isRightCol(idx) && colspan === 1 ? 'text-right' : ''} ${idx === 0 ? 'font-extrabold text-emerald-900' : 'text-emerald-800'}">
                  ${formatPreviewCellHtml(cell, { isAmountOrAccountCol: isRightCol(idx) && colspan === 1, isSignedCol: isSignedExcelCol(idx) && colspan === 1, isBalanceRow: true })}
                </td>
              `)}
            </tr>
          ` : ''}
          ${displayRows.length === 0 ? `
            <tr>
              <td colspan="${sheet.headers.length}" class="px-4 py-8 text-center text-slate-400 italic border border-slate-200">Tidak ada transaksi pada sheet ini.</td>
            </tr>
          ` : displayRows.map((r, rIdx) => `
            <tr class="${rIdx % 2 === 1 ? 'bg-slate-50/60' : 'bg-white'} hover:bg-emerald-50/40 transition">
              ${r.cells.map((cell, idx) => `
                <td class="px-3 py-2 border border-slate-200 ${idx === noteIdx ? 'min-w-[140px] max-w-[260px]' : 'whitespace-nowrap'} ${isRightCol(idx) ? 'text-right' : ''}">
                  ${formatPreviewCellHtml(cell, { isAmountOrAccountCol: isRightCol(idx), isSignedCol: isSignedExcelCol(idx) })}
                </td>
              `).join('')}
            </tr>
          `).join('')}
          ${sheet.summaryRow ? `
            <tr class="bg-slate-200/80 border-t-2 border-slate-400 font-bold">
              ${renderMergedRowCellsHtml(sheet.summaryRow, summaryRowIndex, sheet.merges, (cell, idx, colspan) => `
                <td ${colspan > 1 ? `colspan="${colspan}"` : ''} class="px-3 py-2.5 border border-slate-300 whitespace-nowrap ${isRightCol(idx) && colspan === 1 ? 'text-right' : ''}">
                  ${formatPreviewCellHtml(cell, { isAmountOrAccountCol: isRightCol(idx) && colspan === 1, isSignedCol: isSignedExcelCol(idx) && colspan === 1 || (!isPerAccount && idx === nomIdx), isSummaryRow: true })}
                </td>
              `)}
            </tr>
          ` : ''}
        </tbody>
      </table>
      ${totalRows > MAX_PREVIEW_ROWS ? `
        <div class="p-3 bg-amber-50 border-t border-amber-200 text-center text-[11px] font-semibold text-amber-800">
          Menampilkan ${MAX_PREVIEW_ROWS} dari ${totalRows} baris di pratinjau. Seluruh ${totalRows} transaksi lengkap akan dimasukkan ke file Excel yang diunduh.
        </div>
      ` : ''}
      ${isPerAccount ? `
        <div class="px-3 py-2 bg-slate-50 border-t border-slate-200 text-[10px] text-slate-500">
          Catatan: Kolom rekening menampilkan seluruh sumber rekening yang bertransaksi pada sheet ini (termasuk rekening tersembunyi). Nilai <strong>(-)</strong> adalah pengeluaran/transfer keluar dan <strong>(+)</strong> adalah pemasukan/transfer masuk.
        </div>
      ` : ''}
    `;
    return;
  }

  // PDF HTML TABLE & PAGE MIRROR PREVIEW
  const totalRows = state.detailRows.length;
  const displayRows = state.detailRows.slice(0, MAX_PREVIEW_ROWS);
  const pdfNoteIdx = isPerAccount ? 3 : 4;
  const pdfAmountStartIdx = isPerAccount ? 4 : 5;

  tableWrap.innerHTML = `
    <div class="p-3 sm:p-4 space-y-4 bg-white">
      <div class="border-l-4 ${isPerAccount ? 'border-indigo-600' : 'border-emerald-600'} bg-slate-50 rounded-r-xl p-3">
        <div class="text-[10px] font-bold uppercase tracking-wider ${isPerAccount ? 'text-indigo-600' : 'text-emerald-600'}">FinTrack • Format A4</div>
        <h4 class="text-sm sm:text-base font-extrabold text-slate-900 mt-0.5">${escapeHtml(state.title)}</h4>
        <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(state.subtitle)}</p>
      </div>

      ${state.monthlyRows && state.monthlyRows.length > 0 ? `
        <div class="space-y-1.5">
          <div>
            <div class="text-xs font-bold text-slate-800">Rekap Arus Kas Bulanan (Januari – Desember)</div>
            <p class="text-[10px] text-slate-500">Perbandingan kinerja pemasukan, pengeluaran, dan surplus/defisit setiap bulan pada tahun terpilih.</p>
          </div>
          <div class="overflow-x-auto border border-slate-200 rounded-xl">
            <table class="w-full text-left text-[11px] border-collapse">
              <thead class="bg-emerald-600 text-white">
                <tr>
                  <th class="px-3 py-2">Bulan</th>
                  <th class="px-3 py-2 text-center">Trx</th>
                  <th class="px-3 py-2 text-right">Pemasukan</th>
                  <th class="px-3 py-2 text-right">Pengeluaran (inc. Admin)</th>
                  <th class="px-3 py-2 text-right">Arus Kas Bersih</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${state.monthlyRows.map(mr => `
                  <tr class="hover:bg-slate-50">
                    <td class="px-3 py-1.5 font-semibold text-slate-800">${escapeHtml(mr[0])}</td>
                    <td class="px-3 py-1.5 text-center text-slate-500">${escapeHtml(mr[1])}</td>
                    <td class="px-3 py-1.5 text-right text-emerald-700">${escapeHtml(mr[2])}</td>
                    <td class="px-3 py-1.5 text-right text-rose-600">${escapeHtml(mr[3])}</td>
                    <td class="px-3 py-1.5 text-right font-bold text-slate-800">${escapeHtml(mr[4])}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      <div class="space-y-1.5">
        <div>
          <div class="text-xs font-bold text-slate-800">Rincian Mutasi Transaksi (Urutan Terbaru di Atas)</div>
          <p class="text-[10px] text-slate-500">Menampilkan daftar mutasi dari tanggal terbaru; tanda (+) menandakan dana masuk dan (-) menandakan dana keluar.</p>
        </div>
        <div class="overflow-x-auto border border-slate-200 rounded-xl">
          <table class="w-full text-left text-[11px] border-collapse">
            <thead class="${isPerAccount ? 'bg-indigo-600' : 'bg-emerald-600'} text-white">
              <tr>
                ${state.head.map((h, idx) => `
                  <th class="px-2.5 py-2 font-bold whitespace-nowrap ${idx >= pdfAmountStartIdx ? 'text-right' : ''}">${escapeHtml(h)}</th>
                `).join('')}
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              ${state.balanceRow ? `
                <tr class="bg-emerald-50 border-b-2 border-emerald-200 font-bold">
                  ${state.balanceRow.map((cell, idx) => `
                    <td class="px-2.5 py-2 whitespace-nowrap ${idx >= pdfAmountStartIdx ? 'text-right' : ''} text-emerald-900">
                      ${formatPreviewCellHtml(cell, { isAmountOrAccountCol: idx >= pdfAmountStartIdx, isBalanceRow: true })}
                    </td>
                  `).join('')}
                </tr>
              ` : ''}
              ${displayRows.length === 0 ? `
                <tr>
                  <td colspan="${state.head.length}" class="px-4 py-8 text-center text-slate-400 italic">Tidak ada transaksi pada periode ini.</td>
                </tr>
              ` : displayRows.map(r => `
                <tr class="hover:bg-slate-50">
                  ${r.cells.map((cell, idx) => `
                    <td class="px-2.5 py-1.5 ${idx === pdfNoteIdx ? 'min-w-[120px] max-w-[240px]' : 'whitespace-nowrap'} ${idx >= pdfAmountStartIdx ? 'text-right' : ''}">
                      ${formatPreviewCellHtml(cell, { isAmountOrAccountCol: idx >= pdfAmountStartIdx })}
                    </td>
                  `).join('')}
                </tr>
              `).join('')}
              ${state.summaryRow ? `
                <tr class="bg-slate-100 border-t-2 border-slate-300 font-bold">
                  ${state.summaryRow.map((cell, idx) => `
                    <td class="px-2.5 py-2 whitespace-nowrap ${idx >= pdfAmountStartIdx ? 'text-right' : ''}">
                      ${formatPreviewCellHtml(cell, { isAmountOrAccountCol: idx >= pdfAmountStartIdx, isSummaryRow: true })}
                    </td>
                  `).join('')}
                </tr>
              ` : ''}
            </tbody>
          </table>
        </div>
        ${totalRows > MAX_PREVIEW_ROWS ? `
          <div class="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-center text-[11px] font-semibold text-amber-800">
            Menampilkan ${MAX_PREVIEW_ROWS} dari ${totalRows} transaksi di pratinjau tabel. Seluruh ${totalRows} transaksi lengkap akan tercetak di file PDF.
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

function closeExportPreviewModal() {
  pdfPreviewRenderSeq++;
  const pagesWrap = document.getElementById('export-preview-pdf-pages');
  if (pagesWrap) pagesWrap.innerHTML = '';
  cleanupPendingExportPreviewUrl();
  pendingExportPreviewState = null;
  closeModal('export-preview-modal');
}

function backToExportOptionsFromPreview() {
  const wasAnalysis = Boolean(pendingExportPreviewState?.isAnalysisExport);
  closeExportPreviewModal();
  openModal(wasAnalysis ? 'analysis-export-modal' : 'export-options-modal');
  lucide.createIcons();
}

function confirmDownloadPreparedExport() {
  const state = pendingExportPreviewState;
  if (!state) return;

  try {
    if (state.format === 'excel' && state.workbook) {
      XLSX.writeFile(state.workbook, state.filename);
    } else if (state.format === 'pdf' && state.doc) {
      state.doc.save(state.filename);
    }
    showAppToast('Ekspor Berhasil', `File "${state.filename}" siap diunduh.`, {
      tone: 'emerald',
      duration: 5000
    });
  } catch (err) {
    console.error('Gagal mengunduh file ekspor:', err);
    showAppAlert('Terjadi kendala saat menyimpan file ekspor.');
    return;
  }

  closeExportPreviewModal();
}

function exportToPDF() {
  openExportModal('pdf');
}

// ==================== EKSPOR MENU ANALISA (EXCEL & PDF, BULANAN & TAHUNAN) ====================
function openAnalysisExportModal(format) {
  setVal('ana-export-target-format', format || 'excel');

  const iconWrap = document.getElementById('ana-export-icon-wrap');
  const iconEl = document.getElementById('ana-export-icon');
  const titleEl = document.getElementById('ana-export-modal-title');

  if (format === 'pdf') {
    if (iconWrap) iconWrap.className = 'p-2 bg-rose-50 text-rose-600 rounded-xl shrink-0';
    if (iconEl) iconEl.setAttribute('data-lucide', 'file-text');
    if (titleEl) titleEl.textContent = 'Ekspor Analisa ke PDF (.pdf)';
  } else {
    if (iconWrap) iconWrap.className = 'p-2 bg-emerald-50 text-emerald-600 rounded-xl shrink-0';
    if (iconEl) iconEl.setAttribute('data-lucide', 'file-spreadsheet');
    if (titleEl) titleEl.textContent = 'Ekspor Analisa ke Excel (.xlsx)';
  }

  // Sinkronkan default periode dengan tab Analisa yang sedang dibuka
  const curScope = (typeof analysisScope !== 'undefined' && analysisScope === 'year') ? 'year' : 'month';
  const targetRadio = document.querySelector(`input[name="ana-export-scope"][value="${curScope}"]`);
  if (targetRadio) targetRadio.checked = true;

  const curMonthVal = document.getElementById('analysis-month-picker')?.value || dashboardSelectedMonth;
  const curYearVal = document.getElementById('analysis-year-picker')?.value || String(curYear);
  setVal('ana-export-month-input', curMonthVal);
  setVal('ana-export-year-input', curYearVal);

  onAnalysisExportScopeChange();
  openModal('analysis-export-modal');
  lucide.createIcons();
}

function onAnalysisExportScopeChange() {
  const scope = document.querySelector('input[name="ana-export-scope"]:checked')?.value || 'month';
  const monthWrap = document.getElementById('ana-export-month-wrap');
  const yearWrap = document.getElementById('ana-export-year-wrap');

  if (scope === 'year' || scope === 'year_12_months') {
    if (yearWrap) yearWrap.classList.remove('hidden');
    if (monthWrap) monthWrap.classList.add('hidden');
  } else {
    if (monthWrap) monthWrap.classList.remove('hidden');
    if (yearWrap) yearWrap.classList.add('hidden');
  }
}

function previewAnalysisDocumentExport() {
  const format = document.getElementById('ana-export-target-format')?.value || 'excel';
  const scope = document.querySelector('input[name="ana-export-scope"]:checked')?.value || 'month';
  const isYearLike = (scope === 'year' || scope === 'year_12_months');
  const filterPrefix = isYearLike
    ? (document.getElementById('ana-export-year-input')?.value || String(curYear)).trim()
    : (document.getElementById('ana-export-month-input')?.value || dashboardSelectedMonth).trim();

  cleanupPendingExportPreviewUrl();

  try {
    pendingExportPreviewState = (format === 'excel')
      ? buildAnalysisExcelPackage(scope, filterPrefix)
      : buildAnalysisPdfPackage(scope, filterPrefix);
  } catch (err) {
    console.error('Gagal menyusun pratinjau ekspor analisa:', err);
    showAppAlert('Gagal menyiapkan pratinjau ekspor analisa. Silakan coba lagi.');
    return;
  }

  closeModal('analysis-export-modal');
  renderExportPreviewModal();
  openModal('export-preview-modal');
  lucide.createIcons();
}

function appendGroupedCategoriesToAnalysisAoa(aoa, merges, bannerRows, headerRows, summaryRows, rowBannerFills, rowHeaderFills, mData) {
  const appendSection = (sectionTitle, sectionBannerRgb, catHeaderRgb, catList, jenisLabel) => {
    if (!catList || catList.length === 0) return;
    aoa.push([]);
    const secIdx = aoa.length;
    aoa.push([sectionTitle, '', '', '', '']);
    merges.push({ s: { r: secIdx, c: 0 }, e: { r: secIdx, c: 4 } });
    bannerRows.add(secIdx);
    rowBannerFills[secIdx] = sectionBannerRgb;

    catList.forEach(cat => {
      aoa.push([]);
      const hdrIdx = aoa.length;
      aoa.push([jenisLabel, `Kategori: ${cat.name}`, 'Subkategori', 'Frekuensi', 'Nominal (IDR)']);
      headerRows.add(hdrIdx);
      rowHeaderFills[hdrIdx] = catHeaderRgb;

      if (cat.subcategories && cat.subcategories.length > 0) {
        cat.subcategories.forEach(sub => {
          aoa.push([jenisLabel, cat.name, sub.name, `${sub.count}x`, sub.total]);
        });
      } else {
        aoa.push([jenisLabel, cat.name, 'Tanpa Subkategori', `${cat.count}x`, cat.total]);
      }

      const totalIdx = aoa.length;
      aoa.push([`TOTAL KATEGORI: ${cat.name.toUpperCase()}`, '', '', `${cat.count}x (${cat.pct.toFixed(1)}%)`, cat.total]);
      merges.push({ s: { r: totalIdx, c: 0 }, e: { r: totalIdx, c: 2 } });
      summaryRows.add(totalIdx);
    });
  };

  appendSection('A. KELOMPOK KATEGORI PENGELUARAN', '9F1239', 'E11D48', mData.expenseCategories, 'Pengeluaran');

  if (mData.totalTransferAdminFee > 0) {
    aoa.push([]);
    const admHdrIdx = aoa.length;
    aoa.push(['Pengeluaran', 'Kategori: Biaya Admin Transfer', 'Rincian', 'Frekuensi', 'Nominal (IDR)']);
    headerRows.add(admHdrIdx);
    rowHeaderFills[admHdrIdx] = 'D97706';
    aoa.push(['Pengeluaran', 'Biaya Admin Transfer', 'Biaya Admin Pindah Dana', '-', mData.totalTransferAdminFee]);
    const admTotIdx = aoa.length;
    aoa.push(['TOTAL KATEGORI: BIAYA ADMIN TRANSFER', '', '', '-', mData.totalTransferAdminFee]);
    merges.push({ s: { r: admTotIdx, c: 0 }, e: { r: admTotIdx, c: 2 } });
    summaryRows.add(admTotIdx);
  }

  appendSection('B. KELOMPOK KATEGORI PEMASUKAN', '065F46', '059669', mData.incomeCategories, 'Pemasukan');
}

function buildAnalysisExcelPackage(scope, filterPrefix) {
  const isFull12Months = (scope === 'year_12_months');
  const baseScope = isFull12Months ? 'year' : scope;
  const data = computeAnalysisReportData(baseScope, filterPrefix);
  const workbook = XLSX.utils.book_new();
  const sheets = [];

  const addStyledAnalysisSheet = (sheetName, aoa, opts) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    applyWorksheetStyling(ws, aoa, opts);
    XLSX.utils.book_append_sheet(workbook, ws, sanitizeExcelSheetName(sheetName));
    sheets.push({
      name: sheetName,
      txCount: Math.max(0, aoa.length - 1),
      aoa,
      merges: opts.merges || [],
      bannerRows: opts.bannerRows || new Set(),
      headerRows: opts.headerRows || new Set(),
      summaryRows: opts.summaryRows || new Set(),
      rowBannerFills: opts.rowBannerFills || {},
      rowHeaderFills: opts.rowHeaderFills || {}
    });
  };

  // Sheet 1: Ringkasan Analisa
  const cmp = data.comparison || {};
  const cmpRows = [];
  if (!data.isYear) {
    const m = cmp.mom;
    cmpRows.push(['Perbandingan Bulan Sebelumnya (MoM)', cmp.momLabel || '-', m ? `Inflow: ${m.inflowPct >= 0 ? '+' : ''}${m.inflowPct.toFixed(1)}% | Outflow: ${m.outflowPct >= 0 ? '+' : ''}${m.outflowPct.toFixed(1)}%` : 'Belum ada data pembanding', m ? `Net: ${formatSignedCurrency(m.netDiff)} | Tabungan: ${m.savingDiffPts >= 0 ? '+' : ''}${m.savingDiffPts.toFixed(1)}% pts` : '']);
  } else {
    cmpRows.push(['Perbandingan Bulan Sebelumnya (MoM)', 'N/A (Tahunan)', isFull12Months ? 'Detail bulanan & MoM tersedia di sheet 01–12' : 'Tidak berlaku untuk laporan tahunan penuh', '']);
  }
  const y = cmp.yoy;
  cmpRows.push(['Perbandingan Tahun Sebelumnya (YoY)', cmp.yoyLabel || '-', y ? `Inflow: ${y.inflowPct >= 0 ? '+' : ''}${y.inflowPct.toFixed(1)}% | Outflow: ${y.outflowPct >= 0 ? '+' : ''}${y.outflowPct.toFixed(1)}%` : 'Belum ada data pembanding', y ? `Net: ${formatSignedCurrency(y.netDiff)} | Tabungan: ${y.savingDiffPts >= 0 ? '+' : ''}${y.savingDiffPts.toFixed(1)}% pts` : '']);

  const goalsSum = data.savingsGoalsSummary || { count: 0, totalTarget: 0, totalSaved: 0, overallPct: 0 };
  const invSum = data.investmentSummary || { count: 0, totalCost: 0, totalCurrent: 0, gain: 0, gainPct: 0 };

  const s1Aoa = [
    [`LAPORAN ANALISA KEUANGAN (${data.periodLabel})`, '', `${isFull12Months ? 'Mode Tahunan Lengkap (12 Bulan)' : (data.isYear ? 'Mode Tahunan' : 'Mode Bulanan')} • Dicetak: ${new Date().toLocaleDateString('id-ID')}`, '']
  ];
  const s1HeaderRows = new Set();
  const s1Merges = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } },
    { s: { r: 0, c: 2 }, e: { r: 0, c: 3 } }
  ];
  const mergeC2D2Rows = [];

  const pushMergedC2D2 = (row) => {
    const rIdx = s1Aoa.length;
    s1Aoa.push(row);
    mergeC2D2Rows.push(rIdx);
    return rIdx;
  };

  s1Aoa.push([]);
  const sec1Hdr = pushMergedC2D2(['1. KESEHATAN FINANSIAL & ARUS KAS', 'Nilai', 'Keterangan', '']);
  s1HeaderRows.add(sec1Hdr);
  pushMergedC2D2(['Total Transaksi Periode', data.txCount, `${data.txCount} transaksi tercatat`, '']);
  pushMergedC2D2(['Total Pemasukan', data.totalInflow, `Tetap: ${formatCurrency(data.fixedIncome)} | Dinamis: ${formatCurrency(data.dynamicIncome)}`, '']);
  pushMergedC2D2(['Total Pengeluaran (inc. Admin)', data.totalOutflow, `Biaya Admin Transfer: ${formatCurrency(data.totalTransferAdminFee)}`, '']);
  pushMergedC2D2(['Arus Kas Bersih (Net)', data.netCashFlow, data.netCashFlow >= 0 ? 'Surplus (Pemasukan melebihi pengeluaran)' : 'Defisit (Pengeluaran melebihi pemasukan)', '']);
  pushMergedC2D2(['Rasio Tabungan (%)', Number(data.savingRatio.toFixed(1)), data.savingStatus, '']);

  s1Aoa.push([]);
  const sec2Hdr = s1Aoa.length;
  s1HeaderRows.add(sec2Hdr);
  s1Aoa.push(['2. STRUKTUR PENGELUARAN', 'Nominal (IDR)', 'Persentase (%)', 'Keterangan']);
  s1Aoa.push(['Pengeluaran Tetap (Fixed)', data.fixedExpense, Number(data.fixedPct.toFixed(1)), 'Sewa, listrik, internet, air, cicilan wajib']);
  s1Aoa.push(['Pengeluaran Berkala (Periodic)', data.periodicExpense, Number(data.periodicPct.toFixed(1)), 'Langganan, asuransi, servis berkala']);
  const sec2LastRow = s1Aoa.length;
  s1Aoa.push(['Pengeluaran Dinamis (Dynamic)', data.dynamicExpense, Number(data.dynamicPct.toFixed(1)), 'Makan, belanja, hiburan, biaya admin']);

  s1Aoa.push([]);
  const sec3Hdr = pushMergedC2D2([data.isYear ? '3. EVALUASI BELANJA TAHUNAN' : '3. EVALUASI BELANJA HARIAN', 'Hasil', 'Keterangan', '']);
  s1HeaderRows.add(sec3Hdr);
  pushMergedC2D2([data.isYear ? `Hari Bebas Belanja (${data.filterPrefix})` : 'Hari Bebas Belanja', data.evalStats.noSpendLabel, 'Hari tanpa transaksi pengeluaran', '']);
  pushMergedC2D2([data.isYear ? 'Bulan Terboros' : 'Hari Terboros', data.evalStats.peakLabel, `Puncak pengeluaran: ${formatCurrency(data.evalStats.peakAmount)}`, '']);
  pushMergedC2D2([data.isYear ? 'Rata-Rata / Bulan Aktif' : 'Rata-Rata / Hari Aktif', data.evalStats.avgActiveLabel, 'Rata-rata pengeluaran pada periode aktif', '']);

  s1Aoa.push([]);
  const sec4Hdr = pushMergedC2D2([data.isYear ? '4. LAJU PENGELUARAN KUARTALAN' : '4. LAJU PENGELUARAN MINGGUAN', 'Pengeluaran (IDR)', 'Porsi (%)', '']);
  s1HeaderRows.add(sec4Hdr);
  data.cashflowBlocks.forEach(b => pushMergedC2D2([b.label, b.total, Number(b.pct.toFixed(1)), '']));

  s1Aoa.push([]);
  const sec5Hdr = pushMergedC2D2(['5. KETAHANAN DANA DARURAT (LIKUID)', 'Nilai', 'Status', '']);
  s1HeaderRows.add(sec5Hdr);
  pushMergedC2D2(['Total Saldo Likuid', data.totalLiquidAssets, 'Akumulasi saldo Bank, E-Wallet & Kas Tunai', '']);
  pushMergedC2D2(['Biaya Hidup Wajib / Bulan', Math.round(data.mandatoryMonthlyCost), data.isYear ? 'Rata-rata bulanan pengeluaran tetap + berkala' : 'Total pengeluaran tetap + berkala bulan ini', '']);
  pushMergedC2D2(['Ketahanan Dana Darurat (Bulan)', Number(data.survivalMonths.toFixed(1)), data.emergencyStatus, '']);

  s1Aoa.push([]);
  const sec6Hdr = pushMergedC2D2(['6. PERBANDINGAN PERIODE (MoM & YoY)', 'Periode Pembanding', 'Ringkasan Perubahan', '']);
  s1HeaderRows.add(sec6Hdr);
  cmpRows.forEach(cr => pushMergedC2D2([cr[0], cr[1], `${cr[2]}${cr[3] ? ` • ${cr[3]}` : ''}`, '']));

  s1Aoa.push([]);
  const sec7Hdr = pushMergedC2D2(['7. IKHTISAR TARGET TABUNGAN & INVESTASI', 'Nilai / Total', 'Keterangan', '']);
  s1HeaderRows.add(sec7Hdr);
  pushMergedC2D2(['Total Terkumpul Target Tabungan', goalsSum.totalSaved, `${goalsSum.count} Target (Target Total: ${formatCurrency(goalsSum.totalTarget)} • ${goalsSum.overallPct.toFixed(1)}%)`, '']);
  pushMergedC2D2(['Nilai Portofolio Aset Investasi', invSum.totalCurrent, `${invSum.count} Aset (Modal: ${formatCurrency(invSum.totalCost)} • Gain: ${invSum.gain >= 0 ? '+' : ''}${formatCurrency(invSum.gain)})`, '']);
  pushMergedC2D2(['Total Kekayaan Bersih (Likuid + Investasi)', data.totalLiquidAssets + invSum.totalCurrent, `Likuid: ${formatCurrency(data.totalLiquidAssets)} + Non-Likuid: ${formatCurrency(invSum.totalCurrent)}`, '']);

  mergeC2D2Rows.forEach(r => s1Merges.push({ s: { r, c: 2 }, e: { r, c: 3 } }));

  addStyledAnalysisSheet('Ringkasan Analisa', s1Aoa, {
    merges: s1Merges,
    bannerRows: new Set([0]),
    headerRows: s1HeaderRows,
    headerFill: '059669',
    bannerFill: '064E3B',
    rightCols: (r, c, val) => (c === 1 && typeof val === 'number') || (c === 2 && r > sec2Hdr && r <= sec2LastRow && typeof val === 'number'),
    colCount: 4,
    minColWidths: { 0: 34, 1: 22, 2: 26, 3: 30 }
  });

  // Sheet 2: Rincian Kategori / Arus Kas 12 Bulan
  if (data.isYear) {
    const avgStartIdx = 4 + data.monthlyBreakdown12.length;
    const s2Aoa = [
      [`REKAP ARUS KAS 12 BULAN — Tahun ${data.filterPrefix}`, '', '', '', ''],
      ['Bulan', 'Jumlah Transaksi', 'Pemasukan (IDR)', 'Pengeluaran (IDR)', 'Arus Kas Bersih (IDR)'],
      ...data.monthlyBreakdown12.map(m => [m.monthName, m.txCount, m.inSum, m.outSum, m.net]),
      ['TOTAL TAHUNAN', data.txCount, data.totalInflow, data.totalOutflow, data.netCashFlow],
      [],
      ['RATA-RATA KATEGORI PER BULAN', 'Tipe', 'Total Tahunan (IDR)', 'Rata-Rata / Bulan (IDR)', ''],
      ...data.yearlyCatAverages.map(c => [c.name, c.type === 'income' ? 'Pemasukan' : 'Pengeluaran', c.total, Math.round(c.avgMonthly), ''])
    ];
    const s2Merges = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }
    ];
    for (let r = avgStartIdx; r < s2Aoa.length; r++) {
      if (s2Aoa[r].length > 0) {
        s2Merges.push({ s: { r, c: 3 }, e: { r, c: 4 } });
      }
    }
    const totalRowIdx = 2 + data.monthlyBreakdown12.length;
    addStyledAnalysisSheet('Arus Kas 12 Bulan', s2Aoa, {
      merges: s2Merges,
      bannerRows: new Set([0]),
      headerRows: new Set([1, avgStartIdx]),
      summaryRows: new Set([totalRowIdx]),
      headerFill: '2563EB',
      bannerFill: '1E3A8A',
      rightCols: (r, c, val) => typeof val === 'number' && c >= 2,
      centerCols: (r, c) => r <= totalRowIdx && c === 1,
      signedCols: (r, c) => (r <= totalRowIdx && c === 4),
      colCount: 5,
      minColWidths: { 0: 26, 1: 18, 2: 20, 3: 20, 4: 22 }
    });
  } else {
    const s2Aoa = [
      [`RINCIAN KATEGORI & SUBKATEGORI — ${data.periodLabel}`, '', '', '', '']
    ];
    const s2Merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }];
    const s2BannerRows = new Set([0]);
    const s2HeaderRows = new Set();
    const s2SummaryRows = new Set();
    const s2RowBannerFills = {};
    const s2RowHeaderFills = {};

    appendGroupedCategoriesToAnalysisAoa(s2Aoa, s2Merges, s2BannerRows, s2HeaderRows, s2SummaryRows, s2RowBannerFills, s2RowHeaderFills, data);

    if (s2Aoa.length === 1) {
      s2Aoa.push([]);
      s2Aoa.push(['Jenis', 'Kategori', 'Subkategori', 'Frekuensi', 'Nominal (IDR)']);
      s2HeaderRows.add(2);
      s2Aoa.push(['-', 'Belum ada kategori transaksi pada periode ini', '-', '-', 0]);
    }

    addStyledAnalysisSheet('Rincian Kategori', s2Aoa, {
      merges: s2Merges,
      bannerRows: s2BannerRows,
      headerRows: s2HeaderRows,
      summaryRows: s2SummaryRows,
      rowBannerFills: s2RowBannerFills,
      rowHeaderFills: s2RowHeaderFills,
      headerFill: '2563EB',
      bannerFill: '1E3A8A',
      rightCols: new Set([4]),
      centerCols: (r, c) => (c === 0 && !s2SummaryRows.has(r)) || c === 3,
      colCount: 5,
      minColWidths: { 0: 15, 1: 26, 2: 26, 3: 18, 4: 20 }
    });
  }

  // Sheet 3: Frekuensi Tertinggi (>1x), Top 5 Pengeluaran, Anomali Lonjakan
  const freqRows = data.topFrequencies.length > 0
    ? data.topFrequencies.map((f, idx) => [`#${idx + 1}`, f.name, `${f.count}x`, f.total, Math.round(f.avgTicket)])
    : [['-', 'Belum ada pengeluaran berulang (>1x) bersubkategori', '-', 0, 0]];
  const top5Rows = data.top5Expenses.length > 0
    ? data.top5Expenses.map((e, idx) => [`#${idx + 1}`, e.date, e.category, e.note, e.amount])
    : [['-', '-', 'Belum ada pengeluaran', '-', 0]];
  const abnRows = data.abnormalExpenses.length > 0
    ? data.abnormalExpenses.map(ab => [ab.date, ab.category, ab.note, `${ab.ratio.toFixed(1)}x (Rata2: ${formatCurrency(ab.avgCategory)})`, ab.amount])
    : [['-', 'Tidak ada lonjakan tidak wajar', '-', '-', 0]];

  const top5BannerIdx = 2 + freqRows.length + 1;
  const top5HeaderIdx = top5BannerIdx + 1;
  const abnBannerIdx = top5HeaderIdx + top5Rows.length + 2;
  const abnHeaderIdx = abnBannerIdx + 1;

  const s3Aoa = [
    [`${data.isYear ? 'FREKUENSI TERTINGGI (>1x, MAKS. 20 ITEM)' : 'FREKUENSI TERTINGGI (>1x)'} — ${data.periodLabel}`, '', '', '', ''],
    ['Peringkat', 'Subkategori', 'Frekuensi', 'Total Nominal (IDR)', 'Rata-Rata / Transaksi (IDR)'],
    ...freqRows,
    [],
    ['PERINGKAT PENGELUARAN TERBESAR (TOP 5)', '', '', '', ''],
    ['Peringkat', 'Tanggal', 'Kategori', 'Catatan', 'Nominal (IDR)'],
    ...top5Rows,
    [],
    ['DETEKSI TRANSAKSI ABNORMAL / LONJAKAN (>2.5x RATA-RATA)', '', '', '', ''],
    ['Tanggal', 'Kategori', 'Catatan', 'Lonjakan vs Rata-Rata', 'Nominal (IDR)'],
    ...abnRows
  ];
  addStyledAnalysisSheet('Frekuensi & Top 5', s3Aoa, {
    merges: [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
      { s: { r: top5BannerIdx, c: 0 }, e: { r: top5BannerIdx, c: 4 } },
      { s: { r: abnBannerIdx, c: 0 }, e: { r: abnBannerIdx, c: 4 } }
    ],
    bannerRows: new Set([0, top5BannerIdx, abnBannerIdx]),
    headerRows: new Set([1, top5HeaderIdx, abnHeaderIdx]),
    headerFill: 'D97706',
    bannerFill: '92400E',
    rightCols: (r, c, val) => typeof val === 'number' && (c === 3 || c === 4),
    centerCols: (r, c) => c === 0 || (r > 1 && r < top5BannerIdx && c === 2) || (r > top5HeaderIdx && r < abnBannerIdx && c === 1),
    colCount: 5,
    minColWidths: { 0: 14, 1: 24, 2: 18, 3: 30, 4: 24 }
  });

  // Sheet 4: Ringkasan Tag Lintas Kategori, Target Tabungan & Portofolio Investasi
  const tagRows = (data.tagBreakdown && data.tagBreakdown.length > 0)
    ? data.tagBreakdown.map(t => [`#${t.name}`, `${t.count}x`, t.totalIn, t.totalOut, t.totalIn - t.totalOut])
    : [['Belum ada #tag tercatat pada periode ini', '-', 0, 0, 0]];
  const goalRows = (goalsSum.items && goalsSum.items.length > 0)
    ? goalsSum.items.map(g => [g.name, g.deadlineDate || 'Tanpa Deadline', g.currentAmount, g.targetAmount, Number(g.pct.toFixed(1))])
    : [['Belum ada target tabungan terdaftar', '-', 0, 0, 0]];
  const invRows = (invSum.items && invSum.items.length > 0)
    ? invSum.items.map(a => [a.name, `${a.assetType}${a.units ? ` (${a.units})` : ''}`, a.initialValue, a.currentValue, a.gain])
    : [['Belum ada aset investasi / non-likuid', '-', 0, 0, 0]];

  const s4Aoa = [
    [`RINGKASAN TAG, TARGET TABUNGAN & INVESTASI — ${data.periodLabel}`, '', '', '', ''],
    [],
    ['A. RINGKASAN TAG / LABEL LINTAS KATEGORI', 'Frekuensi', 'Pemasukan (IDR)', 'Pengeluaran (IDR)', 'Arus Bersih (IDR)'],
    ...tagRows,
    [],
    ['B. TARGET TABUNGAN (SINKING FUNDS)', 'Tenggat Waktu', 'Terkumpul (IDR)', 'Target (IDR)', 'Progres (%)'],
    ...goalRows,
    [],
    ['C. PORTOFOLIO ASET INVESTASI & NON-LIKUID', 'Jenis / Unit', 'Modal Awal (IDR)', 'Nilai Saat Ini (IDR)', 'Gain / Loss (IDR)'],
    ...invRows
  ];
  const s4HdrTags = 2;
  const s4HdrGoals = 4 + tagRows.length;
  const s4HdrInv = s4HdrGoals + 2 + goalRows.length;

  addStyledAnalysisSheet('Tag & Kekayaan', s4Aoa, {
    merges: [{ s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }],
    bannerRows: new Set([0]),
    headerRows: new Set([s4HdrTags, s4HdrGoals, s4HdrInv]),
    rowHeaderFills: {
      [s4HdrTags]: '4F46E5',
      [s4HdrGoals]: '059669',
      [s4HdrInv]: '0F766E'
    },
    bannerFill: '3730A3',
    rightCols: (r, c, val) => typeof val === 'number' && c >= 2,
    centerCols: (r, c) => c === 1,
    signedCols: (r, c) => (c === 4 && r > s4HdrTags && r < s4HdrGoals - 1) || (c === 4 && r > s4HdrInv),
    colCount: 5,
    minColWidths: { 0: 30, 1: 18, 2: 20, 3: 20, 4: 20 }
  });

  // Tambahan Sheet 12 Bulan Lengkap ('01 Januari' .. '12 Desember') jika memilih Tahunan Lengkap
  const yearNum = parseInt(String(filterPrefix || curYear).split('-')[0], 10) || curYear;
  if (isFull12Months) {
    const monthlyFullDataList = [];
    for (let m = 1; m <= 12; m++) {
      const mKey = `${yearNum}-${String(m).padStart(2, '0')}`;
      const mData = computeAnalysisReportData('month', mKey);
      monthlyFullDataList.push(mData);

      const sheetTitle = `${String(m).padStart(2, '0')} ${monthNamesID[m - 1]}`;
      const mAoa = [
        [`ANALISA LENGKAP BULAN ${mData.periodLabel.toUpperCase()}`, '', '', `${mData.txCount} Transaksi`, '']
      ];
      const mMerges = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 2 } },
        { s: { r: 0, c: 3 }, e: { r: 0, c: 4 } }
      ];
      const mBannerRows = new Set([0]);
      const mHeaderRows = new Set();
      const mSummaryRows = new Set();
      const mRowBannerFills = { 0: '064E3B' };
      const mRowHeaderFills = {};

      const pushRowMerge24 = (row) => {
        const idx = mAoa.length;
        mAoa.push(row);
        mMerges.push({ s: { r: idx, c: 2 }, e: { r: idx, c: 4 } });
        return idx;
      };

      mAoa.push([]);
      const kpiHdr = pushRowMerge24(['1. RINGKASAN ARUS KAS & DANA DARURAT', 'Nilai / Nominal', 'Keterangan', '', '']);
      mHeaderRows.add(kpiHdr);
      mRowHeaderFills[kpiHdr] = '059669';
      pushRowMerge24(['Total Pemasukan', mData.totalInflow, `Tetap: ${formatCurrency(mData.fixedIncome)} | Dinamis: ${formatCurrency(mData.dynamicIncome)}`, '', '']);
      pushRowMerge24(['Total Pengeluaran (inc. Admin)', mData.totalOutflow, `Biaya Admin Transfer: ${formatCurrency(mData.totalTransferAdminFee)}`, '', '']);
      pushRowMerge24(['Arus Kas Bersih (Net)', mData.netCashFlow, mData.netCashFlow >= 0 ? 'Surplus' : 'Defisit', '', '']);
      pushRowMerge24(['Rasio Tabungan (%)', Number(mData.savingRatio.toFixed(1)), mData.savingStatus, '', '']);
      pushRowMerge24(['Ketahanan Dana Darurat (Bln)', Number(mData.survivalMonths.toFixed(1)), mData.emergencyStatus, '', '']);

      mAoa.push([]);
      const strHdr = mAoa.length;
      mAoa.push(['2. STRUKTUR PENGELUARAN & EVALUASI HARIAN', 'Nominal (IDR)', 'Porsi (%)', 'Evaluasi / Periode', 'Keterangan']);
      mHeaderRows.add(strHdr);
      mRowHeaderFills[strHdr] = '4F46E5';
      mAoa.push(['Pengeluaran Tetap (Fixed)', mData.fixedExpense, Number(mData.fixedPct.toFixed(1)), 'Hari Bebas Belanja', mData.evalStats.noSpendLabel]);
      mAoa.push(['Pengeluaran Berkala (Periodic)', mData.periodicExpense, Number(mData.periodicPct.toFixed(1)), 'Hari Terboros', `${mData.evalStats.peakLabel} (${formatCurrency(mData.evalStats.peakAmount)})`]);
      mAoa.push(['Pengeluaran Dinamis (Dynamic)', mData.dynamicExpense, Number(mData.dynamicPct.toFixed(1)), 'Rata-Rata Aktif', mData.evalStats.avgActiveLabel]);

      mAoa.push([]);
      const wkHdr = pushRowMerge24(['LAJU PENGELUARAN MINGGUAN', 'Nominal (IDR)', 'Porsi (%) & Keterangan', '', '']);
      mHeaderRows.add(wkHdr);
      mRowHeaderFills[wkHdr] = '334155';
      mData.cashflowBlocks.forEach(b => {
        pushRowMerge24([b.label, b.total, `${b.pct.toFixed(1)}% dari total pengeluaran bulan ini`, '', '']);
      });

      appendGroupedCategoriesToAnalysisAoa(mAoa, mMerges, mBannerRows, mHeaderRows, mSummaryRows, mRowBannerFills, mRowHeaderFills, mData);

      if (mData.expenseCategories.length === 0 && mData.incomeCategories.length === 0 && mData.totalTransferAdminFee === 0) {
        mAoa.push([]);
        const emptyHdr = pushRowMerge24(['RINCIAN KATEGORI', 'Nominal', 'Keterangan', '', '']);
        mHeaderRows.add(emptyHdr);
        mRowHeaderFills[emptyHdr] = '64748B';
        pushRowMerge24(['-', 0, 'Belum ada transaksi tercatat pada bulan ini', '', '']);
      }

      if (mData.topFrequencies.length > 0 || mData.top5Expenses.length > 0) {
        mAoa.push([]);
        const topBan = mAoa.length;
        mAoa.push(['C. TOP 5 PENGELUARAN & KEBIASAAN BERULANG (>1x)', '', '', '', '']);
        mMerges.push({ s: { r: topBan, c: 0 }, e: { r: topBan, c: 4 } });
        mBannerRows.add(topBan);
        mRowBannerFills[topBan] = '92400E';

        if (mData.top5Expenses.length > 0) {
          const t5Hdr = mAoa.length;
          mAoa.push(['Peringkat', 'Tanggal', 'Kategori', 'Catatan', 'Nominal (IDR)']);
          mHeaderRows.add(t5Hdr);
          mRowHeaderFills[t5Hdr] = 'D97706';
          mData.top5Expenses.forEach((e, i) => {
            mAoa.push([`#${i + 1}`, e.date, e.category, e.note, e.amount]);
          });
        }
        if (mData.topFrequencies.length > 0) {
          mAoa.push([]);
          const fHdr = mAoa.length;
          mAoa.push(['Frekuensi', 'Subkategori', 'Jumlah Transaksi', 'Rata-Rata / Trx (IDR)', 'Total Nominal (IDR)']);
          mHeaderRows.add(fHdr);
          mRowHeaderFills[fHdr] = 'B45309';
          mData.topFrequencies.forEach((f, i) => {
            mAoa.push([`#${i + 1}`, f.name, `${f.count}x`, Math.round(f.avgTicket), f.total]);
          });
        }
      }

      addStyledAnalysisSheet(sheetTitle, mAoa, {
        merges: mMerges,
        bannerRows: mBannerRows,
        headerRows: mHeaderRows,
        summaryRows: mSummaryRows,
        rowBannerFills: mRowBannerFills,
        rowHeaderFills: mRowHeaderFills,
        headerFill: '2563EB',
        bannerFill: '1E3A8A',
        rightCols: (r, c, val) => typeof val === 'number' && (c === 1 || c === 2 || c === 3 || c === 4),
        centerCols: (r, c) => (c === 3 && mSummaryRows.has(r)),
        colCount: 5,
        minColWidths: { 0: 26, 1: 22, 2: 24, 3: 24, 4: 22 }
      });
    }
    data.monthlyFullDataList = monthlyFullDataList;
  }

  const safePeriodSlug = data.filterPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const scopeLabel = isFull12Months ? 'Tahunan_Lengkap' : (data.isYear ? 'Tahunan' : 'Bulanan');
  const filename = `FinTrack_Laporan_Analisa_${scopeLabel}_${safePeriodSlug}.xlsx`;

  return {
    format: 'excel',
    isAnalysisExport: true,
    scopeType: scope,
    layoutMode: 'analysis',
    filename,
    analysisData: data,
    sheets,
    activeSheetIndex: 0,
    workbook
  };
}

function buildAnalysisPdfPackage(scope, filterPrefix) {
  const { jsPDF } = window.jspdf;
  const isFull12Months = (scope === 'year_12_months');
  const baseScope = isFull12Months ? 'year' : scope;
  const data = computeAnalysisReportData(baseScope, filterPrefix);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const accentRgb = [5, 150, 105];

  const title = `Laporan Analisa Keuangan (${isFull12Months ? 'Tahunan Lengkap 12 Bulan' : (data.isYear ? 'Tahunan' : 'Bulanan')})`;
  const subtitle = `Periode: ${data.periodLabel}  •  Dicetak: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}`;

  let curY = drawPdfHeroHeader(doc, title, data.periodLabel, subtitle, accentRgb);

  // 1. Ringkasan Kesehatan Finansial & Dana Darurat
  curY = drawPdfSectionIntro(
    doc,
    curY,
    '1. Kesehatan Finansial, Rasio Tabungan & Dana Darurat',
    'Mengukur keseimbangan arus kas masuk-keluar, porsi pendapatan yang berhasil ditabung, serta daya tahan saldo likuid untuk menutup biaya hidup wajib.',
    [16, 185, 129],
    44
  );

  doc.autoTable({
    startY: curY,
    margin: PDF_PAGE_MARGINS,
    head: [['Indikator Kesehatan Finansial', 'Nilai', 'Keterangan']],
    body: [
      ['Total Pemasukan', `+${formatCurrency(data.totalInflow)}`, `Tetap: ${formatCurrency(data.fixedIncome)} | Dinamis: ${formatCurrency(data.dynamicIncome)}`],
      ['Total Pengeluaran (inc. Admin)', `-${formatCurrency(data.totalOutflow)}`, `Admin Transfer: ${formatCurrency(data.totalTransferAdminFee)}`],
      ['Arus Kas Bersih (Net)', formatSignedCurrency(data.netCashFlow), data.netCashFlow >= 0 ? 'Surplus Arus Kas' : 'Defisit Arus Kas'],
      ['Rasio Tabungan', `${data.savingRatio.toFixed(1)}%`, data.savingStatus],
      ['Ketahanan Dana Darurat', `${data.survivalMonths.toFixed(1)} Bulan`, `${data.emergencyStatus} (Likuid: ${formatCurrency(data.totalLiquidAssets)})`]
    ],
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 8, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
  });
  curY = doc.lastAutoTable.finalY + 6;

  // 1B. Perbandingan Periode (MoM & YoY)
  const cmp = data.comparison || {};
  const cmpBody = [];
  if (!data.isYear) {
    const m = cmp.mom;
    cmpBody.push([
      `MoM (${cmp.momLabel || '-'})`,
      m ? `${m.inflowPct >= 0 ? '+' : ''}${m.inflowPct.toFixed(1)}%` : 'Belum ada data',
      m ? `${m.outflowPct >= 0 ? '+' : ''}${m.outflowPct.toFixed(1)}%` : '-',
      m ? `${m.savingDiffPts >= 0 ? '+' : ''}${m.savingDiffPts.toFixed(1)}% pts` : '-'
    ]);
  }
  const yCmp = cmp.yoy;
  cmpBody.push([
    `YoY (${cmp.yoyLabel || '-'})`,
    yCmp ? `${yCmp.inflowPct >= 0 ? '+' : ''}${yCmp.inflowPct.toFixed(1)}%` : 'Belum ada data',
    yCmp ? `${yCmp.outflowPct >= 0 ? '+' : ''}${yCmp.outflowPct.toFixed(1)}%` : '-',
    yCmp ? `${yCmp.savingDiffPts >= 0 ? '+' : ''}${yCmp.savingDiffPts.toFixed(1)}% pts` : '-'
  ]);

  curY = drawPdfSectionIntro(
    doc,
    curY,
    '2. Perbandingan Kinerja Periode (MoM & YoY)',
    'Membandingkan pergerakan pemasukan, pengeluaran, dan rasio tabungan terhadap bulan lalu (MoM) serta periode sama tahun lalu (YoY).',
    [13, 148, 136],
    30
  );
  doc.autoTable({
    startY: curY,
    margin: PDF_PAGE_MARGINS,
    head: [['Pembanding', 'Pemasukan', 'Pengeluaran', 'Rasio Tabungan']],
    body: cmpBody,
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 8, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [13, 148, 136], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' }, 2: { halign: 'right', fontStyle: 'bold' }, 3: { halign: 'right', fontStyle: 'bold' } }
  });
  curY = doc.lastAutoTable.finalY + 6;

  // 3. Struktur Pengeluaran
  curY = drawPdfSectionIntro(
    doc,
    curY,
    '3. Struktur Klasifikasi Pengeluaran',
    'Memetakan porsi pengeluaran antara kewajiban rutin (Tetap), pengeluaran terjadwal (Berkala), dan belanja konsumsi/gaya hidup (Dinamis).',
    [79, 70, 229],
    34
  );

  doc.autoTable({
    startY: curY,
    margin: PDF_PAGE_MARGINS,
    head: [['Klasifikasi Biaya', 'Nominal', 'Porsi', 'Penjelasan Singkat']],
    body: [
      ['Pengeluaran Tetap (Fixed)', formatCurrency(data.fixedExpense), `${data.fixedPct.toFixed(1)}%`, 'Tagihan wajib rutin: sewa, listrik, internet, cicilan'],
      ['Pengeluaran Berkala (Periodic)', formatCurrency(data.periodicExpense), `${data.periodicPct.toFixed(1)}%`, 'Kebutuhan berkala: langganan, asuransi, servis'],
      ['Pengeluaran Dinamis (Dynamic)', formatCurrency(data.dynamicExpense), `${data.dynamicPct.toFixed(1)}%`, 'Konsumsi harian, belanja, hiburan & biaya admin']
    ],
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 8, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' }, 2: { halign: 'right' } }
  });
  curY = doc.lastAutoTable.finalY + 6;

  // 4. Evaluasi Belanja & Cashflow Blocks
  const evalRows = [
    [data.isYear ? 'Hari Bebas Belanja Setahun' : 'Hari Bebas Belanja', data.evalStats.noSpendLabel, 'Jumlah hari tanpa transaksi pengeluaran'],
    [data.isYear ? 'Bulan Terboros' : 'Hari Terboros', data.evalStats.peakLabel, `Puncak belanja tertinggi: ${formatCurrency(data.evalStats.peakAmount)}`],
    [data.isYear ? 'Rata-Rata / Bulan Aktif' : 'Rata-Rata / Hari Aktif', data.evalStats.avgActiveLabel, 'Rata-rata belanja saat periode aktif bertransaksi'],
    ...data.cashflowBlocks.map(b => [b.label, formatCurrency(b.total), `${b.pct.toFixed(1)}% dari total pengeluaran periode`])
  ];
  curY = drawPdfSectionIntro(
    doc,
    curY,
    data.isYear ? '4. Evaluasi Belanja Tahunan & Laju Kuartalan' : '4. Evaluasi Belanja Harian & Laju Mingguan',
    data.isYear
      ? 'Menunjukkan konsistensi hari tanpa belanja, bulan dengan pengeluaran puncak, serta distribusi arus keluar per kuartal (Q1–Q4).'
      : 'Menunjukkan hari bebas belanja, hari terboros, rata-rata pengeluaran per hari aktif, dan distribusi belanja per minggu.',
    [51, 65, 85],
    12 + (evalRows.length * 7)
  );

  doc.autoTable({
    startY: curY,
    margin: PDF_PAGE_MARGINS,
    head: [[data.isYear ? 'Indikator Evaluasi Tahunan' : 'Indikator Evaluasi Harian', 'Hasil / Nominal', 'Keterangan']],
    body: evalRows,
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 8, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
  });
  curY = doc.lastAutoTable.finalY + 6;

  // 5. Rincian Arus 12 Bulan (Tahunan) atau Kategori (Bulanan)
  if (data.isYear) {
    curY = drawPdfSectionIntro(
      doc,
      curY,
      '5. Rekapitulasi Arus Kas 12 Bulan',
      'Rincian performa pemasukan, pengeluaran, jumlah transaksi, serta surplus/defisit setiap bulan sepanjang tahun.',
      [37, 99, 235],
      94
    );

    doc.autoTable({
      startY: curY,
      margin: PDF_PAGE_MARGINS,
      head: [['Bulan', 'Trx', 'Pemasukan', 'Pengeluaran', 'Arus Kas Bersih']],
      body: data.monthlyBreakdown12.map(m => [
        m.monthName,
        String(m.txCount),
        `+${formatCurrency(m.inSum)}`,
        `-${formatCurrency(m.outSum)}`,
        formatSignedCurrency(m.net)
      ]),
      theme: 'striped',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7.5, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'center' },
        2: { halign: 'right', textColor: [5, 150, 105] },
        3: { halign: 'right', textColor: [225, 29, 72] },
        4: { halign: 'right', fontStyle: 'bold' }
      }
    });
    curY = doc.lastAutoTable.finalY + 6;
  } else {
    const catBody = [];
    data.expenseCategories.forEach(c => catBody.push(['Pengeluaran', c.name, `${c.count}x`, `${c.pct.toFixed(1)}%`, formatCurrency(c.total)]));
    if (data.totalTransferAdminFee > 0) catBody.push(['Pengeluaran', 'Biaya Admin Transfer', '-', '-', formatCurrency(data.totalTransferAdminFee)]);
    data.incomeCategories.forEach(c => catBody.push(['Pemasukan', c.name, `${c.count}x`, `${c.pct.toFixed(1)}%`, formatCurrency(c.total)]));
    if (catBody.length === 0) catBody.push(['-', 'Belum ada kategori transaksi di bulan ini', '-', '-', '-']);

    curY = drawPdfSectionIntro(
      doc,
      curY,
      '5. Rincian Arus Kas per Kategori',
      'Kontribusi setiap kategori pengeluaran dan pemasukan beserta frekuensi transaksi dan porsi persentasenya.',
      [37, 99, 235],
      Math.min(85, 14 + (catBody.length * 6.5))
    );

    doc.autoTable({
      startY: curY,
      margin: PDF_PAGE_MARGINS,
      head: [['Jenis', 'Kategori', 'Frek.', 'Porsi', 'Total Nominal']],
      body: catBody,
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7.5, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: { 2: { halign: 'center' }, 3: { halign: 'right' }, 4: { halign: 'right', fontStyle: 'bold' } }
    });
    curY = doc.lastAutoTable.finalY + 6;
  }

  // 6. Frekuensi Tertinggi (>1x)
  const freqBody = data.topFrequencies.length > 0
    ? data.topFrequencies.map((f, i) => [`#${i + 1} ${f.name}`, `${f.count}x`, formatCurrency(f.total), formatCurrency(Math.round(f.avgTicket))])
    : [['Belum ada pengeluaran berulang (>1x) bersubkategori', '-', '-', '-']];
  curY = drawPdfSectionIntro(
    doc,
    curY,
    data.isYear ? '6. Kebiasaan & Frekuensi Pengeluaran Tertinggi (>1x, Maks. 20)' : '6. Kebiasaan & Frekuensi Pengeluaran Tertinggi (>1x)',
    'Daftar subkategori pengeluaran yang paling sering berulang beserta total nominal dan rata-rata per transaksi.',
    [217, 119, 6],
    Math.min(90, 14 + (freqBody.length * 6.5))
  );

  doc.autoTable({
    startY: curY,
    margin: PDF_PAGE_MARGINS,
    head: [['Subkategori', 'Frek.', 'Total', 'Rata-Rata / Trx']],
    body: freqBody,
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 7.5, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right' }, 3: { halign: 'right' } }
  });
  curY = doc.lastAutoTable.finalY + 6;

  // 7. Top 5 Pengeluaran Terbesar
  const top5Body = data.top5Expenses.length > 0
    ? data.top5Expenses.map((e, i) => [`#${i + 1} ${e.note}`, e.date, e.category, formatCurrency(e.amount)])
    : [['Belum ada pengeluaran pada periode ini', '-', '-', '-']];
  curY = drawPdfSectionIntro(
    doc,
    curY,
    '7. Peringkat Top 5 Pengeluaran Terbesar',
    'Lima transaksi pengeluaran tunggal bernilai paling besar selama periode laporan untuk evaluasi prioritas belanja.',
    [225, 29, 72],
    14 + (top5Body.length * 6.5)
  );

  doc.autoTable({
    startY: curY,
    margin: PDF_PAGE_MARGINS,
    head: [['Keterangan Transaksi', 'Tanggal', 'Kategori', 'Nominal']],
    body: top5Body,
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 7.5, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 3: { halign: 'right', fontStyle: 'bold' } }
  });
  curY = doc.lastAutoTable.finalY + 6;

  // 8. Deteksi Lonjakan / Transaksi Abnormal
  const abnBody = data.abnormalExpenses.length > 0
    ? data.abnormalExpenses.map(ab => [ab.date, ab.category, ab.note, `${ab.ratio.toFixed(1)}x (Rata2: ${formatCurrency(ab.avgCategory)})`, formatCurrency(ab.amount)])
    : [['-', '-', 'Tidak ditemukan lonjakan pengeluaran di atas 2.5x rata-rata kategori.', '-', '-']];
  curY = drawPdfSectionIntro(
    doc,
    curY,
    '8. Deteksi Transaksi Lonjakan / Abnormal (>2.5x Rata-Rata)',
    'Transaksi yang nilainya melonjak signifikan melampaui 2.5x rata-rata historis pada kategori terkait.',
    [124, 58, 237],
    Math.min(60, 14 + (abnBody.length * 6.5))
  );

  doc.autoTable({
    startY: curY,
    margin: PDF_PAGE_MARGINS,
    head: [['Tanggal', 'Kategori', 'Catatan', 'Rasio Lonjakan', 'Nominal']],
    body: abnBody,
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 7.5, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [124, 58, 237], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } }
  });
  curY = doc.lastAutoTable.finalY + 6;

  // 9. Ringkasan Tag Lintas Kategori (jika ada)
  if (data.tagBreakdown && data.tagBreakdown.length > 0) {
    const tagBody = data.tagBreakdown.map(t => [`#${t.name}`, `${t.count}x`, `+${formatCurrency(t.totalIn)}`, `-${formatCurrency(t.totalOut)}`]);
    curY = drawPdfSectionIntro(
      doc,
      curY,
      '9. Ringkasan Tag / Label Lintas Kategori',
      'Akumulasi pemasukan dan pengeluaran berdasarkan label hashtag untuk memantau proyek atau acara khusus.',
      [79, 70, 229],
      Math.min(70, 14 + (tagBody.length * 6.5))
    );
    doc.autoTable({
      startY: curY,
      margin: PDF_PAGE_MARGINS,
      head: [['Tag', 'Frek.', 'Pemasukan', 'Pengeluaran']],
      body: tagBody,
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7.5, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right', textColor: [5, 150, 105] }, 3: { halign: 'right', textColor: [225, 29, 72] } }
    });
    curY = doc.lastAutoTable.finalY + 6;
  }

  // 10. Ikhtisar Target Tabungan & Portofolio Investasi
  const goalsSum = data.savingsGoalsSummary || { count: 0, totalTarget: 0, totalSaved: 0, overallPct: 0, items: [] };
  const invSum = data.investmentSummary || { count: 0, totalCost: 0, totalCurrent: 0, gain: 0, items: [] };
  if (goalsSum.count > 0 || invSum.count > 0) {
    const wealthRows = [
      ['Target Tabungan', `${goalsSum.count} Target (${goalsSum.overallPct.toFixed(1)}%)`, formatCurrency(goalsSum.totalSaved), `Target: ${formatCurrency(goalsSum.totalTarget)}`],
      ['Aset Investasi / Non-Likuid', `${invSum.count} Aset`, formatCurrency(invSum.totalCurrent), `Gain: ${invSum.gain >= 0 ? '+' : ''}${formatCurrency(invSum.gain)}`],
      ['Total Kekayaan Bersih', 'Likuid + Investasi', formatCurrency(data.totalLiquidAssets + invSum.totalCurrent), `Likuid: ${formatCurrency(data.totalLiquidAssets)}`]
    ];
    curY = drawPdfSectionIntro(
      doc,
      curY,
      data.tagBreakdown && data.tagBreakdown.length > 0 ? '10. Ikhtisar Target Tabungan & Portofolio Investasi' : '9. Ikhtisar Target Tabungan & Portofolio Investasi',
      'Posisi akumulasi target tabungan, nilai aset non-likuid saat ini, serta total kekayaan bersih keseluruhan.',
      [15, 118, 110],
      36
    );
    doc.autoTable({
      startY: curY,
      margin: PDF_PAGE_MARGINS,
      head: [['Komponen Kekayaan', 'Jumlah / Status', 'Nilai Terkini', 'Keterangan']],
      body: wealthRows,
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7.5, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: { 2: { halign: 'right', fontStyle: 'bold' } }
    });
    curY = doc.lastAutoTable.finalY + 6;
  }

  // Lampiran Detail Analisa 12 Bulan (Januari – Desember) jika memilih Tahunan Lengkap
  const yearNum = parseInt(String(filterPrefix || curYear).split('-')[0], 10) || curYear;
  if (isFull12Months) {
    const monthlyFullDataList = [];
    for (let m = 1; m <= 12; m++) {
      const mKey = `${yearNum}-${String(m).padStart(2, '0')}`;
      const mData = computeAnalysisReportData('month', mKey);
      monthlyFullDataList.push(mData);

      doc.addPage();
      const mSubtitle = `Bulan ${m} dari 12  •  ${mData.txCount} Transaksi  •  Arus Kas Bersih: ${formatSignedCurrency(mData.netCashFlow)}`;
      let mY = drawPdfHeroHeader(doc, `Analisa Bulanan: ${mData.periodLabel}`, `Bulan ${String(m).padStart(2, '0')}/12`, mSubtitle, [37, 99, 235]);

      doc.autoTable({
        startY: mY,
        margin: PDF_PAGE_MARGINS,
        head: [['Ringkasan Bulan Ini', 'Nilai / Nominal', 'Detail / Struktur']],
        body: [
          ['Total Pemasukan', `+${formatCurrency(mData.totalInflow)}`, `Tetap: ${formatCurrency(mData.fixedIncome)} | Dinamis: ${formatCurrency(mData.dynamicIncome)}`],
          ['Total Pengeluaran (inc. Admin)', `-${formatCurrency(mData.totalOutflow)}`, `Tetap ${mData.fixedPct.toFixed(0)}% • Berkala ${mData.periodicPct.toFixed(0)}% • Dinamis ${mData.dynamicPct.toFixed(0)}%`],
          ['Arus Kas Bersih & Rasio Tabungan', `${formatSignedCurrency(mData.netCashFlow)} (${mData.savingRatio.toFixed(1)}%)`, `${mData.savingStatus} • Bebas Belanja: ${mData.evalStats.noSpendLabel}`]
        ],
        theme: 'grid',
        rowPageBreak: 'avoid',
        showHead: 'everyPage',
        styles: { fontSize: 7.5, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
        headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }
      });
      mY = doc.lastAutoTable.finalY + 5;

      const catRows = [];
      const appendPdfGrouped = (list, label) => {
        (list || []).forEach(c => {
          if (c.subcategories && c.subcategories.length > 0) {
            c.subcategories.forEach(s => {
              catRows.push([label, c.name, s.name, `${s.count}x`, formatCurrency(s.total)]);
            });
          } else {
            catRows.push([label, c.name, 'Tanpa Subkategori', `${c.count}x`, formatCurrency(c.total)]);
          }
          catRows.push([`TOTAL: ${c.name.toUpperCase()}`, '', '', `${c.count}x (${c.pct.toFixed(1)}%)`, formatCurrency(c.total)]);
        });
      };
      appendPdfGrouped(mData.expenseCategories, 'Pengeluaran');
      if (mData.totalTransferAdminFee > 0) {
        catRows.push(['Pengeluaran', 'Biaya Admin Transfer', 'Pindah Dana', '-', formatCurrency(mData.totalTransferAdminFee)]);
      }
      appendPdfGrouped(mData.incomeCategories, 'Pemasukan');
      if (catRows.length === 0) {
        catRows.push(['-', 'Belum ada transaksi tercatat pada bulan ini.', '-', '-', '-']);
      }

      mY = drawPdfSectionIntro(
        doc,
        mY,
        `Rincian Kategori & Subkategori (${mData.periodLabel})`,
        'Rincian per kategori lengkap dengan subkategori serta total agregasi tiap kategori.',
        [37, 99, 235],
        Math.min(75, 14 + (catRows.length * 5.8))
      );
      doc.autoTable({
        startY: mY,
        margin: PDF_PAGE_MARGINS,
        head: [['Jenis', 'Kategori', 'Subkategori', 'Frek.', 'Nominal']],
        body: catRows,
        theme: 'grid',
        rowPageBreak: 'avoid',
        showHead: 'everyPage',
        styles: { fontSize: 7.2, cellPadding: 1.8, lineColor: [226, 232, 240], lineWidth: 0.2 },
        headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: { 3: { halign: 'center' }, 4: { halign: 'right', fontStyle: 'bold' } },
        didParseCell: (hookData) => {
          if (hookData.section === 'body' && String(hookData.row.raw[0] || '').startsWith('TOTAL: ')) {
            hookData.cell.styles.fillColor = [241, 245, 249];
            hookData.cell.styles.fontStyle = 'bold';
            hookData.cell.styles.textColor = [15, 23, 42];
          }
        }
      });
      mY = doc.lastAutoTable.finalY + 5;

      if (mData.top5Expenses.length > 0) {
        mY = drawPdfSectionIntro(
          doc,
          mY,
          `Top Pengeluaran (${mData.periodLabel})`,
          'Pengeluaran terbesar selama bulan ini.',
          [225, 29, 72],
          Math.min(50, 12 + (mData.top5Expenses.length * 5.8))
        );
        doc.autoTable({
          startY: mY,
          margin: PDF_PAGE_MARGINS,
          head: [['Keterangan', 'Tanggal', 'Kategori', 'Nominal']],
          body: mData.top5Expenses.map((e, i) => [`#${i + 1} ${e.note}`, e.date, e.category, formatCurrency(e.amount)]),
          theme: 'grid',
          rowPageBreak: 'avoid',
          showHead: 'everyPage',
          styles: { fontSize: 7.2, cellPadding: 1.8, lineColor: [226, 232, 240], lineWidth: 0.2 },
          headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255], fontStyle: 'bold' },
          columnStyles: { 3: { halign: 'right', fontStyle: 'bold' } }
        });
      }
    }
    data.monthlyFullDataList = monthlyFullDataList;
  }

  // Terapkan Header lanjutan & Footer bernomor di setiap halaman A4
  applyPdfRunningHeaderAndFooter(doc, title, data.periodLabel, accentRgb);

  const pdfBlob = doc.output('blob');
  const pdfBlobUrl = URL.createObjectURL(pdfBlob);
  const safePeriodSlug = data.filterPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const scopeLabel = isFull12Months ? 'Tahunan_Lengkap' : (data.isYear ? 'Tahunan' : 'Bulanan');
  const filename = `FinTrack_Laporan_Analisa_${scopeLabel}_${safePeriodSlug}.pdf`;

  return {
    format: 'pdf',
    isAnalysisExport: true,
    scopeType: scope,
    layoutMode: 'analysis',
    filename,
    title: `${title} — ${data.periodLabel}`,
    subtitle,
    analysisData: data,
    doc,
    pdfBlobUrl,
    viewMode: 'table'
  };
}

function getPreviewRowClassFromExcelHex(hex, fallbackCls) {
  if (hex === '9F1239') return 'bg-rose-800 text-white font-bold';
  if (hex === 'E11D48') return 'bg-rose-600 text-white font-bold';
  if (hex === '065F46' || hex === '064E3B') return 'bg-emerald-800 text-white font-bold';
  if (hex === '059669') return 'bg-emerald-600 text-white font-bold';
  if (hex === 'D97706') return 'bg-amber-600 text-white font-bold';
  if (hex === '92400E') return 'bg-amber-800 text-white font-bold';
  if (hex === '1E3A8A') return 'bg-blue-900 text-white font-bold';
  if (hex === '2563EB') return 'bg-blue-600 text-white font-bold';
  if (hex === '3730A3') return 'bg-indigo-800 text-white font-bold';
  if (hex === '4F46E5') return 'bg-indigo-600 text-white font-bold';
  if (hex === '0F766E') return 'bg-teal-700 text-white font-bold';
  return fallbackCls;
}

function renderCategoryExportPreviewBody(state, tableWrap) {
  const sheet = state.sheets[0];
  if (!sheet || !sheet.rows || sheet.rows.length === 0) {
    tableWrap.innerHTML = `<div class="py-10 text-center text-xs text-slate-400">Belum ada kategori untuk diekspor.</div>`;
    return;
  }

  tableWrap.innerHTML = `
    <table class="w-full text-left text-[11px] sm:text-xs border-collapse bg-white">
      <thead class="sticky top-0 z-10 bg-emerald-600 text-white shadow-2xs">
        <tr>
          ${sheet.headers.map((h, idx) => `
            <th class="px-3 py-2.5 font-bold whitespace-nowrap border border-white/20 ${idx === 1 || idx === 2 ? 'text-center' : ''}">${escapeHtml(h)}</th>
          `).join('')}
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-200">
        ${sheet.rows.map((r, rIdx) => {
          const isIncome = r[1] === 'Pemasukan';
          return `
            <tr class="${rIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'} hover:bg-emerald-50/40 transition">
              <td class="px-3 py-2 border border-slate-200 font-semibold text-slate-900">${escapeHtml(r[0])}</td>
              <td class="px-3 py-2 border border-slate-200 text-center">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isIncome ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}">${escapeHtml(r[1])}</span>
              </td>
              <td class="px-3 py-2 border border-slate-200 text-center text-slate-600 font-medium">${escapeHtml(r[2])}</td>
              <td class="px-3 py-2 border border-slate-200 text-slate-700">${escapeHtml(r[3])}</td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;
}

function renderAnalysisExportPreviewBody(state, tableWrap) {
  const a = state.analysisData;
  if (!a) return;

  if (state.format === 'excel') {
    const sheet = state.sheets[state.activeSheetIndex] || state.sheets[0];
    if (!sheet) {
      tableWrap.innerHTML = `<div class="py-10 text-center text-xs text-slate-400">Tidak ada data analisa.</div>`;
      return;
    }

    const totalCols = Math.max(1, ...(sheet.aoa || []).map(r => (r ? r.length : 0)));
    tableWrap.innerHTML = `
      <table class="w-full text-left text-[11px] sm:text-xs border-collapse bg-white">
        <tbody class="divide-y divide-slate-200">
          ${sheet.aoa.map((row, rIdx) => {
            if (!row || row.length === 0) {
              return `<tr class="h-3.5 bg-slate-100/80"><td colspan="${totalCols}"></td></tr>`;
            }
            const isBanner = sheet.bannerRows && sheet.bannerRows.has(rIdx);
            const isHeader = sheet.headerRows && sheet.headerRows.has(rIdx);
            const isSummary = sheet.summaryRows && sheet.summaryRows.has(rIdx);
            const customBannerHex = sheet.rowBannerFills ? sheet.rowBannerFills[rIdx] : '';
            const customHeaderHex = sheet.rowHeaderFills ? sheet.rowHeaderFills[rIdx] : '';
            const rowCls = isBanner
              ? getPreviewRowClassFromExcelHex(customBannerHex, 'bg-emerald-800 text-white font-bold')
              : (isHeader
                  ? getPreviewRowClassFromExcelHex(customHeaderHex, 'bg-emerald-600 text-white font-bold')
                  : (isSummary ? 'bg-slate-200 text-slate-900 font-bold border-t-2 border-slate-400' : (rIdx % 2 === 1 ? 'bg-slate-50/70 hover:bg-emerald-50/30' : 'bg-white hover:bg-emerald-50/30')));

            return `
              <tr class="${rowCls}">
                ${renderMergedRowCellsHtml(row, rIdx, sheet.merges, (cell, cIdx, colspan) => {
                  const isNum = typeof cell === 'number';
                  const formatted = isNum
                    ? (Math.abs(cell) >= 100 || (cIdx >= 2 && isSummary) ? formatCurrency(cell) : String(cell))
                    : escapeHtml(String(cell ?? ''));
                  return `<td ${colspan > 1 ? `colspan="${colspan}"` : ''} class="px-3 py-2 border border-slate-200/80 ${isNum ? 'text-right font-semibold whitespace-nowrap' : ''}">${formatted}</td>`;
                })}
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
    return;
  }

  // PDF HTML TABLE MIRROR FOR ANALISA
  const cmp = a.comparison || {};
  const goalsSum = a.savingsGoalsSummary || { count: 0, totalTarget: 0, totalSaved: 0, overallPct: 0 };
  const invSum = a.investmentSummary || { count: 0, totalCost: 0, totalCurrent: 0, gain: 0 };

  tableWrap.innerHTML = `
    <div class="p-3 sm:p-4 space-y-4 bg-white">
      <div class="border-l-4 border-emerald-600 bg-slate-50 rounded-r-xl p-3">
        <div class="text-[10px] font-bold uppercase tracking-wider text-emerald-600">FinTrack • Format A4</div>
        <h4 class="text-sm sm:text-base font-extrabold text-slate-900 mt-0.5">${escapeHtml(state.title)}</h4>
        <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(state.subtitle)}</p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <div class="bg-indigo-600 text-white text-[11px] font-bold px-3 py-2">Struktur Pengeluaran &amp; Dana Darurat</div>
          <div class="px-3 pt-2 text-[10px] text-slate-500 border-b border-slate-100 pb-1.5">Distribusi belanja Tetap, Berkala, Dinamis dan kecukupan dana darurat.</div>
          <div class="p-3 space-y-1.5 text-xs">
            <div class="flex justify-between"><span>Tetap (Fixed):</span><strong>${formatCurrency(a.fixedExpense)} (${a.fixedPct.toFixed(1)}%)</strong></div>
            <div class="flex justify-between"><span>Berkala (Periodic):</span><strong>${formatCurrency(a.periodicExpense)} (${a.periodicPct.toFixed(1)}%)</strong></div>
            <div class="flex justify-between"><span>Dinamis (Dynamic):</span><strong>${formatCurrency(a.dynamicExpense)} (${a.dynamicPct.toFixed(1)}%)</strong></div>
            <div class="flex justify-between border-t border-slate-100 pt-1.5 mt-1.5"><span>Dana Darurat (${a.survivalMonths.toFixed(1)} Bln):</span><strong class="text-indigo-700">${escapeHtml(a.emergencyStatus)}</strong></div>
          </div>
        </div>

        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <div class="bg-slate-700 text-white text-[11px] font-bold px-3 py-2">${a.isYear ? 'Evaluasi Tahunan &amp; Arus Kuartalan' : 'Evaluasi Harian &amp; Arus Mingguan'}</div>
          <div class="px-3 pt-2 text-[10px] text-slate-500 border-b border-slate-100 pb-1.5">Konsistensi bebas belanja, puncak pengeluaran, dan laju arus keluar.</div>
          <div class="p-3 space-y-1.5 text-xs">
            <div class="flex justify-between"><span>Bebas Belanja:</span><strong>${escapeHtml(a.evalStats.noSpendLabel)}</strong></div>
            <div class="flex justify-between"><span>${a.isYear ? 'Bulan Terboros' : 'Hari Terboros'}:</span><strong>${escapeHtml(a.evalStats.peakLabel)} (${formatCurrency(a.evalStats.peakAmount)})</strong></div>
            <div class="flex justify-between"><span>Rata-Rata Aktif:</span><strong>${escapeHtml(a.evalStats.avgActiveLabel)}</strong></div>
            <div class="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100">
              ${a.cashflowBlocks.map(b => `<div class="text-[11px] bg-slate-50 px-2 py-1 rounded border border-slate-200 flex justify-between"><span>${escapeHtml(b.label.split(' ')[0])} ${escapeHtml(b.label.split(' ')[1] || '')}</span><strong>${formatCurrency(b.total)}</strong></div>`).join('')}
            </div>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <div class="bg-teal-600 text-white text-[11px] font-bold px-3 py-2">Perbandingan Periode (MoM &amp; YoY)</div>
          <div class="p-3 space-y-1.5 text-xs">
            ${!a.isYear ? `<div class="flex justify-between"><span>MoM (${escapeHtml(cmp.momLabel || '-')}):</span><strong>${cmp.mom ? `In ${cmp.mom.inflowPct >= 0 ? '+' : ''}${cmp.mom.inflowPct.toFixed(1)}% • Out ${cmp.mom.outflowPct >= 0 ? '+' : ''}${cmp.mom.outflowPct.toFixed(1)}%` : 'Belum ada data'}</strong></div>` : ''}
            <div class="flex justify-between"><span>YoY (${escapeHtml(cmp.yoyLabel || '-')}):</span><strong>${cmp.yoy ? `In ${cmp.yoy.inflowPct >= 0 ? '+' : ''}${cmp.yoy.inflowPct.toFixed(1)}% • Out ${cmp.yoy.outflowPct >= 0 ? '+' : ''}${cmp.yoy.outflowPct.toFixed(1)}%` : 'Belum ada data'}</strong></div>
          </div>
        </div>
        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <div class="bg-emerald-700 text-white text-[11px] font-bold px-3 py-2">Target Tabungan &amp; Aset Investasi</div>
          <div class="p-3 space-y-1.5 text-xs">
            <div class="flex justify-between"><span>Target Tabungan (${goalsSum.count}):</span><strong>${formatCurrency(goalsSum.totalSaved)} (${goalsSum.overallPct.toFixed(1)}%)</strong></div>
            <div class="flex justify-between"><span>Aset Investasi (${invSum.count}):</span><strong>${formatCurrency(invSum.totalCurrent)} (${invSum.gain >= 0 ? '+' : ''}${formatCurrency(invSum.gain)})</strong></div>
          </div>
        </div>
      </div>

      ${a.isYear ? `
        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <div class="bg-blue-600 text-white text-[11px] font-bold px-3 py-2">Rangkuman Arus Kas 12 Bulan (${escapeHtml(a.periodLabel)})</div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-[11px]">
              <thead class="bg-slate-50 text-slate-600 border-b">
                <tr>
                  <th class="px-3 py-1.5">Bulan</th>
                  <th class="px-3 py-1.5 text-center">Trx</th>
                  <th class="px-3 py-1.5 text-right">Pemasukan</th>
                  <th class="px-3 py-1.5 text-right">Pengeluaran</th>
                  <th class="px-3 py-1.5 text-right">Arus Kas Bersih</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${a.monthlyBreakdown12.map(m => `
                  <tr>
                    <td class="px-3 py-1.5 font-semibold">${escapeHtml(m.monthName)}</td>
                    <td class="px-3 py-1.5 text-center">${m.txCount}</td>
                    <td class="px-3 py-1.5 text-right text-emerald-700">+${formatCurrency(m.inSum)}</td>
                    <td class="px-3 py-1.5 text-right text-rose-600">-${formatCurrency(m.outSum)}</td>
                    <td class="px-3 py-1.5 text-right font-bold">${formatSignedCurrency(m.net)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : `
        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <div class="bg-blue-600 text-white text-[11px] font-bold px-3 py-2">Rincian Kategori (${escapeHtml(a.periodLabel)})</div>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-[11px]">
              <thead class="bg-slate-50 text-slate-600 border-b">
                <tr>
                  <th class="px-3 py-1.5">Jenis</th>
                  <th class="px-3 py-1.5">Kategori</th>
                  <th class="px-3 py-1.5 text-center">Frek.</th>
                  <th class="px-3 py-1.5 text-right">Porsi</th>
                  <th class="px-3 py-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${a.expenseCategories.map(c => `<tr><td class="px-3 py-1.5 text-rose-600 font-semibold">Pengeluaran</td><td class="px-3 py-1.5 font-semibold">${escapeHtml(c.name)}</td><td class="px-3 py-1.5 text-center">${c.count}x</td><td class="px-3 py-1.5 text-right">${c.pct.toFixed(1)}%</td><td class="px-3 py-1.5 text-right font-bold">${formatCurrency(c.total)}</td></tr>`).join('')}
                ${a.incomeCategories.map(c => `<tr><td class="px-3 py-1.5 text-emerald-700 font-semibold">Pemasukan</td><td class="px-3 py-1.5 font-semibold">${escapeHtml(c.name)}</td><td class="px-3 py-1.5 text-center">${c.count}x</td><td class="px-3 py-1.5 text-right">${c.pct.toFixed(1)}%</td><td class="px-3 py-1.5 text-right font-bold">${formatCurrency(c.total)}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}

      ${a.tagBreakdown && a.tagBreakdown.length > 0 ? `
        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <div class="bg-indigo-600 text-white text-[11px] font-bold px-3 py-2">Ringkasan Tag Lintas Kategori (${a.tagBreakdown.length} Tag)</div>
          <div class="divide-y divide-slate-100 text-[11px]">
            ${a.tagBreakdown.map(t => `<div class="px-3 py-1.5 flex justify-between"><span><strong>#${escapeHtml(t.name)}</strong> (${t.count}x)</span><span>Masuk: <strong class="text-emerald-700">+${formatCurrency(t.totalIn)}</strong> • Keluar: <strong class="text-rose-600">-${formatCurrency(t.totalOut)}</strong></span></div>`).join('')}
          </div>
        </div>
      ` : ''}

      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <div class="bg-amber-600 text-white text-[11px] font-bold px-3 py-2">${a.isYear ? 'Frekuensi Tertinggi (&gt;1x, Maks. 20)' : 'Frekuensi Tertinggi (&gt;1x)'}</div>
          <div class="divide-y divide-slate-100 max-h-56 overflow-y-auto text-[11px]">
            ${a.topFrequencies.length > 0
              ? a.topFrequencies.map((f, i) => `<div class="px-3 py-1.5 flex justify-between"><span><strong>#${i + 1} ${escapeHtml(f.name)}</strong> (${f.count}x)</span><strong>${formatCurrency(f.total)}</strong></div>`).join('')
              : `<div class="p-4 text-center text-slate-400 italic">Belum ada pengeluaran berulang (&gt;1x).</div>`}
          </div>
        </div>

        <div class="border border-slate-200 rounded-xl overflow-hidden">
          <div class="bg-rose-600 text-white text-[11px] font-bold px-3 py-2">Top 5 Pengeluaran Terbesar</div>
          <div class="divide-y divide-slate-100 max-h-56 overflow-y-auto text-[11px]">
            ${a.top5Expenses.length > 0
              ? a.top5Expenses.map((e, i) => `<div class="px-3 py-1.5 flex justify-between gap-2"><span class="truncate"><strong>#${i + 1} ${escapeHtml(e.note)}</strong> (${e.date})</span><strong class="shrink-0">${formatCurrency(e.amount)}</strong></div>`).join('')
              : `<div class="p-4 text-center text-slate-400 italic">Belum ada pengeluaran.</div>`}
          </div>
        </div>
      </div>

      ${Array.isArray(a.monthlyFullDataList) && a.monthlyFullDataList.length > 0 ? `
        <div class="border border-blue-200 rounded-xl overflow-hidden">
          <div class="bg-blue-800 text-white text-[11px] font-bold px-3 py-2">Lampiran Analisa Lengkap 12 Bulan (${escapeHtml(a.periodLabel)})</div>
          <div class="p-3 space-y-3 bg-slate-50/50">
            ${a.monthlyFullDataList.map((mData, mIdx) => `
              <div class="border border-slate-200 rounded-xl bg-white overflow-hidden">
                <div class="bg-slate-800 text-white px-3 py-1.5 flex items-center justify-between gap-2 flex-wrap text-[11px]">
                  <span class="font-bold">${String(mIdx + 1).padStart(2, '0')}. ${escapeHtml(mData.periodLabel)} (${mData.txCount} Trx)</span>
                  <div class="flex items-center gap-3 text-[10px]">
                    <span class="text-emerald-300 font-semibold">Masuk: +${formatCurrency(mData.totalInflow)}</span>
                    <span class="text-rose-300 font-semibold">Keluar: -${formatCurrency(mData.totalOutflow)}</span>
                    <span class="font-bold text-white">Net: ${formatSignedCurrency(mData.netCashFlow)}</span>
                  </div>
                </div>
                ${mData.txCount === 0
                  ? `<div class="px-3 py-2 text-[11px] text-slate-400 italic">Tidak ada transaksi tercatat pada bulan ini.</div>`
                  : `
                    <div class="overflow-x-auto">
                      <table class="w-full text-left text-[11px]">
                        <thead class="bg-slate-50 text-slate-600 border-b">
                          <tr>
                            <th class="px-3 py-1">Jenis</th>
                            <th class="px-3 py-1">Kategori</th>
                            <th class="px-3 py-1 text-center">Frek.</th>
                            <th class="px-3 py-1 text-right">Porsi</th>
                            <th class="px-3 py-1 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100">
                          ${mData.expenseCategories.map(c => `<tr><td class="px-3 py-1 text-rose-600 font-semibold">Pengeluaran</td><td class="px-3 py-1 font-semibold">${escapeHtml(c.name)}</td><td class="px-3 py-1 text-center">${c.count}x</td><td class="px-3 py-1 text-right">${c.pct.toFixed(1)}%</td><td class="px-3 py-1 text-right font-bold">${formatCurrency(c.total)}</td></tr>`).join('')}
                          ${mData.totalTransferAdminFee > 0 ? `<tr><td class="px-3 py-1 text-amber-600 font-semibold">Admin Transfer</td><td class="px-3 py-1 font-semibold">Biaya Admin Transfer</td><td class="px-3 py-1 text-center">-</td><td class="px-3 py-1 text-right">-</td><td class="px-3 py-1 text-right font-bold">${formatCurrency(mData.totalTransferAdminFee)}</td></tr>` : ''}
                          ${mData.incomeCategories.map(c => `<tr><td class="px-3 py-1 text-emerald-700 font-semibold">Pemasukan</td><td class="px-3 py-1 font-semibold">${escapeHtml(c.name)}</td><td class="px-3 py-1 text-center">${c.count}x</td><td class="px-3 py-1 text-right">${c.pct.toFixed(1)}%</td><td class="px-3 py-1 text-right font-bold">${formatCurrency(c.total)}</td></tr>`).join('')}
                        </tbody>
                      </table>
                    </div>
                  `}
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

// ==================== 1. IMPOR TRANSAKSI: ANTI-DUPLIKAT, PEMETAAN EKSTERNAL & PRATINJAU ====================
let pendingTxImportList = [];

function prepareTxImportPreview(candidateRows, totalSourceRows = candidateRows.length) {
  const newRows = [];
  let duplicateCount = 0;
  const seenInImport = new Set();

  (candidateRows || []).forEach(r => {
    const dateStr = String(r.date || '').substring(0, 10);
    const amount = Math.abs(parseFloat(r.amount)) || 0;
    const adminFee = Math.abs(parseFloat(r.adminFee)) || 0;
    const type = r.type || 'expense';
    const accountId = r.accountId || '';
    const toAccountId = r.toAccountId || null;
    const categoryId = r.categoryId || '';
    const subcategory = String(r.subcategory || '');
    const note = String(r.note || '');
    const tags = Array.isArray(r.tags) ? [...r.tags] : [];

    if (!dateStr || amount <= 0 || !accountId) return;

    const isDuplicateLocal = transactions.some(t =>
      t.date === dateStr &&
      Math.abs((parseFloat(t.amount) || 0) - amount) < 0.01 &&
      t.type === type &&
      t.accountId === accountId &&
      (t.note || '').trim().toLowerCase() === note.trim().toLowerCase() &&
      (t.subcategory || '').trim().toLowerCase() === subcategory.trim().toLowerCase()
    );

    const txFingerprint = `${dateStr}_${amount}_${type}_${accountId}_${note.trim().toLowerCase()}_${subcategory.trim().toLowerCase()}`;
    const isDuplicateInFile = seenInImport.has(txFingerprint);

    if (isDuplicateLocal || isDuplicateInFile) {
      duplicateCount++;
    } else {
      seenInImport.add(txFingerprint);
      newRows.push({
        id: r.id || ('tx-' + Date.now() + Math.random().toString().slice(2, 6)),
        date: dateStr,
        type,
        accountId,
        toAccountId,
        categoryId,
        subcategory,
        tags,
        amount,
        adminFee,
        note,
        accName: r.accName || (accounts.find(a => a.id === accountId)?.name || 'Rekening'),
        catName: r.catName || (type === 'transfer' ? 'Transfer' : (categories.find(c => c.id === categoryId)?.name || 'Kategori'))
      });
    }
  });

  pendingTxImportList = newRows;

  setText('preview-tx-total', totalSourceRows);
  setText('preview-tx-valid', newRows.length);
  setText('preview-tx-duplicate', duplicateCount);

  const listEl = document.getElementById('preview-tx-list');
  const confirmBtn = document.getElementById('btn-confirm-import-tx');
  if (listEl) {
    if (newRows.length === 0) {
      listEl.innerHTML = `<div class="py-8 text-center text-slate-400 italic">Semua transaksi di file ini sudah ada (duplikat) dan akan dilewati.</div>`;
      if (confirmBtn) confirmBtn.disabled = true;
    } else {
      if (confirmBtn) confirmBtn.disabled = false;
      listEl.innerHTML = newRows.slice(0, 50).map(t => `
        <div class="pt-2 pb-1 flex items-start justify-between gap-2">
          <div class="space-y-0.5 truncate">
            <span class="font-bold text-slate-800 block truncate">${escapeHtml(t.note || t.catName)}</span>
            <span class="text-[10px] text-slate-400">${escapeHtml(t.date)} • ${escapeHtml(t.accName)} ${t.subcategory ? `• ${escapeHtml(t.subcategory)}` : ''}</span>
          </div>
          <span class="font-bold text-xs ${t.type === 'expense' ? 'text-rose-600' : (t.type === 'transfer' ? 'text-blue-600' : 'text-emerald-600')} shrink-0">
            ${formatCurrency(t.amount)}
          </span>
        </div>
      `).join('') + (newRows.length > 50 ? `<div class="text-center text-[10px] text-slate-400 pt-1">... dan ${newRows.length - 50} data baru lainnya.</div>` : '');
    }
  }

  openModal('import-tx-preview-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function isFinTrackNativeHeaderKeys(keys) {
  const norm = (keys || []).map(k => String(k || '').trim().toLowerCase());
  const hasDate = norm.includes('tanggal') || norm.includes('date');
  const hasNominalIdr = norm.includes('nominal (idr)') || norm.includes('nominal') || norm.includes('amount');
  const hasFinTrackTypeOrCat = norm.includes('tipe') || norm.includes('type') || norm.includes('kategori') || norm.includes('category') || norm.includes('sumber rekening');
  return hasDate && hasNominalIdr && hasFinTrackTypeOrCat;
}

function matrixRowsToObjectRows(rowsMatrix) {
  if (!Array.isArray(rowsMatrix) || rowsMatrix.length < 2) return [];
  const headers = rowsMatrix[0].map(h => String(h ?? '').trim());
  const out = [];
  for (let i = 1; i < rowsMatrix.length; i++) {
    const row = rowsMatrix[i];
    if (!Array.isArray(row) || !row.some(c => String(c ?? '').trim() !== '')) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = row[idx] !== undefined ? row[idx] : '';
    });
    out.push(obj);
  }
  return out;
}

function parseFinTrackRawRowsToCandidates(rawRows) {
  const fallbackAccounts = (typeof getActiveAccounts === 'function' && getActiveAccounts().length > 0)
    ? getActiveAccounts()
    : accounts;
  const candidateRows = [];

  (rawRows || []).forEach(r => {
    const rawAmount = r['Nominal (IDR)'] !== undefined ? r['Nominal (IDR)'] : (r.Nominal !== undefined ? r.Nominal : r.Amount);
    const rawDate = r['Tanggal'] || r.Date;
    const rawDateUpper = String(rawDate || '').trim().toUpperCase();
    if (rawDateUpper.startsWith('SALDO SAAT EKSPOR') || rawDateUpper.startsWith('TOTAL MUTASI')) {
      return;
    }

    if (rawAmount !== undefined && rawAmount !== null && String(rawAmount).trim() !== '' && rawDate) {
      const parsedDate = typeof parseFlexibleDate === 'function' ? parseFlexibleDate(rawDate) : '';
      const dateStr = parsedDate || String(rawDate).substring(0, 10);
      const parsedAmtNum = typeof parseFlexibleNumber === 'function' ? parseFlexibleNumber(rawAmount) : parseFloat(rawAmount);
      const amount = Math.abs(Number.isFinite(parsedAmtNum) ? parsedAmtNum : (parseFloat(rawAmount) || 0));
      const rawFee = r['Biaya Admin (IDR)'] || r['Biaya Admin'] || r.AdminFee || 0;
      const parsedFeeNum = typeof parseFlexibleNumber === 'function' ? parseFlexibleNumber(rawFee) : parseFloat(rawFee);
      const adminFee = Math.abs(Number.isFinite(parsedFeeNum) ? parsedFeeNum : (parseFloat(rawFee) || 0));
      const rawType = String(r['Tipe'] || r.Type || '').toLowerCase();
      let type = 'expense';
      let toAccountId = null;

      const accName = r['Sumber Rekening'] || r.Account || '';
      let acc = accName ? accounts.find(a => a.name.toLowerCase() === String(accName).toLowerCase()) : null;

      const getAccColNum = (colName) => {
        const rawV = r[colName];
        if (typeof rawV === 'number') return rawV;
        if (typeof rawV === 'string' && rawV.trim() !== '' && typeof parseFlexibleNumber === 'function') {
          const n = parseFlexibleNumber(rawV);
          return Number.isFinite(n) ? n : NaN;
        }
        return NaN;
      };

      if (rawType.includes('transfer')) {
        type = 'transfer';
        if (String(accName).includes('->')) {
          const parts = String(accName).split('->').map(s => s.trim());
          const fromA = accounts.find(a => a.name.toLowerCase() === parts[0].toLowerCase());
          const toA = accounts.find(a => a.name.toLowerCase() === parts[1].toLowerCase());
          if (fromA) acc = fromA;
          if (toA) toAccountId = toA.id;
        } else {
          for (const candidateAcc of accounts) {
            const colVal = getAccColNum(candidateAcc.name);
            if (Number.isFinite(colVal) && colVal < 0 && !acc) acc = candidateAcc;
            if (Number.isFinite(colVal) && colVal > 0 && !toAccountId) toAccountId = candidateAcc.id;
          }
        }
        if (!acc) acc = fallbackAccounts[0];
        if (!toAccountId && acc) toAccountId = fallbackAccounts.find(a => a.id !== acc.id)?.id || acc.id;
      } else if (rawType.includes('masuk') || rawType.includes('income')) {
        type = 'income';
        if (!acc) {
          acc = accounts.find(candidateAcc => {
            const v = getAccColNum(candidateAcc.name);
            return Number.isFinite(v) && v > 0;
          }) || fallbackAccounts[0];
        }
      } else {
        if (!acc) {
          acc = accounts.find(candidateAcc => {
            const v = getAccColNum(candidateAcc.name);
            return Number.isFinite(v) && v < 0;
          }) || fallbackAccounts[0];
        }
      }
      if (!acc) acc = fallbackAccounts[0];
      if (!acc || !dateStr || amount <= 0) return;

      const catName = String(r['Kategori'] || r.Category || 'Lain-lain').trim() || 'Lain-lain';
      let catId = '';
      if (type !== 'transfer') {
        let cat = categories.find(c => c.name.toLowerCase() === catName.toLowerCase() && c.type === type);
        if (!cat) {
          cat = {
            id: 'cat-' + Date.now() + Math.random().toString().slice(2, 6),
            name: catName,
            type,
            expenseClass: (type === 'income' ? 'fixed' : 'dynamic'),
            subcategories: []
          };
          categories.push(cat);
        }
        catId = cat.id;
      }

      const subcategory = String(r['Subkategori'] || r.Subcategory || '').trim();
      let note = String(r['Catatan'] || r.Description || '').trim();
      const extractedTags = [];
      const tagBlockMatch = note.match(/\[Tags:\s*([^\]]+)\]/i);
      if (tagBlockMatch) {
        tagBlockMatch[1].split(/\s+/).forEach(tok => {
          const cleanTag = tok.replace(/^#/, '').trim();
          if (cleanTag) extractedTags.push(cleanTag);
        });
        note = note.replace(tagBlockMatch[0], '').trim();
      }

      candidateRows.push({
        date: dateStr,
        type,
        accountId: acc.id,
        toAccountId,
        categoryId: catId,
        subcategory,
        tags: extractedTags,
        amount,
        adminFee,
        note,
        accName: acc.name,
        catName
      });
    }
  });

  return candidateRows;
}

// ==================== IMPOR TERPADU TRANSAKSI (EXCEL FINTRACK & MUTASI CSV/EXCEL EKSTERNAL) ====================
let externalImportState = {
  filename: '',
  rows: []
};

function openExternalMapperWithRows(rowsMatrix, filename = 'mutasi_eksternal') {
  const cleanRows = (rowsMatrix || [])
    .map(r => Array.isArray(r) ? r.map(c => (c === null || c === undefined ? '' : String(c).trim())) : [])
    .filter(r => r.some(cell => cell !== ''));

  if (cleanRows.length === 0) {
    showAppAlert('File impor kosong atau tidak memiliki baris data.');
    return;
  }

  externalImportState = {
    filename: filename || 'mutasi_eksternal',
    rows: cleanRows
  };

  const hasHeaderChk = document.getElementById('ext-has-header-chk');
  if (hasHeaderChk) hasHeaderChk.checked = true;
  setText('ext-mapper-filename', `Berkas: ${externalImportState.filename} (${cleanRows.length} baris terbaca)`);

  renderExternalMapperUi();
  openModal('external-import-mapper-modal');
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function handleUnifiedTxImportFile(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;

  const activeAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts() : accounts.filter(a => !a.isArchived);
  if (activeAccs.length === 0 && accounts.length === 0) {
    showAppAlert('Belum ada rekening terdaftar. Tambahkan rekening terlebih dahulu sebelum mengimpor transaksi.');
    event.target.value = '';
    return;
  }

  const fileNameLower = String(file.name || '').toLowerCase();
  const isCsv = fileNameLower.endsWith('.csv') || file.type === 'text/csv';
  const reader = new FileReader();

  if (isCsv) {
    reader.onload = function(evt) {
      try {
        const parsed = parseCsvRows(String(evt.target.result || ''));
        const rowsMatrix = parsed.rows || [];
        if (rowsMatrix.length === 0) {
          showAppAlert('File CSV kosong atau tidak memiliki data.');
          return;
        }
        const headerKeys = rowsMatrix[0] || [];
        if (isFinTrackNativeHeaderKeys(headerKeys)) {
          const objRows = matrixRowsToObjectRows(rowsMatrix);
          const candidateRows = parseFinTrackRawRowsToCandidates(objRows);
          if (candidateRows.length > 0 || objRows.length > 0) {
            prepareTxImportPreview(candidateRows, objRows.length);
            return;
          }
        }
        if (activeAccs.length === 0) {
          showAppAlert('Semua rekening sedang diarsipkan. Aktifkan minimal satu rekening sebelum mengimpor mutasi eksternal.');
          return;
        }
        openExternalMapperWithRows(rowsMatrix, file.name);
      } catch (err) {
        showAppAlert('Gagal membaca file CSV transaksi.');
      }
    };
    reader.readAsText(file);
  } else {
    reader.onload = function(evt) {
      try {
        const data = new Uint8Array(evt.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        let rawObjectRows = [];
        let firstMatrix = [];
        let finTrackDetected = false;

        workbook.SheetNames.forEach(sheetName => {
          const ws = workbook.Sheets[sheetName];
          const objRows = XLSX.utils.sheet_to_json(ws);
          if (objRows.length > 0 && isFinTrackNativeHeaderKeys(Object.keys(objRows[0]))) {
            finTrackDetected = true;
          }
          rawObjectRows = rawObjectRows.concat(objRows);
          if (firstMatrix.length === 0) {
            const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
            if (matrix && matrix.length > 0) firstMatrix = matrix;
          }
        });

        if (finTrackDetected && rawObjectRows.length > 0) {
          const candidateRows = parseFinTrackRawRowsToCandidates(rawObjectRows);
          prepareTxImportPreview(candidateRows, rawObjectRows.length);
          return;
        }

        if (firstMatrix.length === 0) {
          showAppAlert('File Excel kosong atau tidak memiliki data.');
          return;
        }
        if (activeAccs.length === 0) {
          showAppAlert('Semua rekening sedang diarsipkan. Aktifkan minimal satu rekening sebelum mengimpor mutasi eksternal.');
          return;
        }
        openExternalMapperWithRows(firstMatrix, file.name);
      } catch (err) {
        showAppAlert('Gagal membaca file Excel. Pastikan format file tidak rusak.');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  event.target.value = '';
}

function importFromExcel(e) {
  handleUnifiedTxImportFile(e);
}

function handleExternalImportFile(event) {
  handleUnifiedTxImportFile(event);
}

function renderExternalMapperUi() {
  const rows = externalImportState.rows || [];
  if (rows.length === 0) return;

  const hasHeader = Boolean(document.getElementById('ext-has-header-chk')?.checked);
  const headerRow = rows[0] || [];
  const maxCols = Math.max(...rows.slice(0, 10).map(r => r.length), 1);

  const cols = Array.from({ length: maxCols }, (_, idx) => {
    const rawHeader = String(headerRow[idx] || '').trim();
    const sampleVal = String((rows[hasHeader ? 1 : 0] || [])[idx] || '').trim();
    const displayName = hasHeader
      ? (rawHeader || `Kolom ${idx + 1}`)
      : `Kolom ${idx + 1}${sampleVal ? ` ("${sampleVal.slice(0, 18)}")` : ''}`;
    return { idx: String(idx), headerLower: rawHeader.toLowerCase(), label: displayName };
  });

  const guessColIdx = (patterns, excludeIdxs = []) => {
    if (!hasHeader) return '';
    for (const pat of patterns) {
      const found = cols.find(c => !excludeIdxs.includes(c.idx) && pat.test(c.headerLower));
      if (found) return found.idx;
    }
    return '';
  };

  const populateColSelect = (selectId, selectedIdx, placeholderLabel = '-- Tidak Dipilih --') => {
    const el = document.getElementById(selectId);
    if (!el) return;
    el.innerHTML = `<option value="">${escapeHtml(placeholderLabel)}</option>` +
      cols.map(c => `<option value="${c.idx}">${escapeHtml(c.label)}</option>`).join('');
    if (selectedIdx !== '' && cols.some(c => c.idx === String(selectedIdx))) {
      el.value = String(selectedIdx);
    }
  };

  const gDate = guessColIdx([/^(tgl|tanggal|date|waktu|post.*date)/i, /tgl|tanggal|date/i]);
  const gNote = guessColIdx([/ket|keterangan|uraian|desc|description|catatan|memo|narasi|berita|remark/i], [gDate]);
  const gDebit = guessColIdx([/debit|debet|\bdb\b|keluar|pengeluaran|withdrawal/i], [gDate, gNote]);
  const gCredit = guessColIdx([/kredit|credit|\bcr\b|masuk|pemasukan|deposit|setoran/i], [gDate, gNote, gDebit]);
  const gAmount = guessColIdx([/nominal|amount|jumlah|nilai|mutasi|total/i], [gDate, gNote]);
  const gType = guessColIdx([/tipe|type|jenis|dk|d\/k|arus/i], [gDate, gNote, gAmount]);
  const gAcc = guessColIdx([/rekening|account|sumber|bank|dompet|wallet/i], [gDate, gNote]);
  const gCat = guessColIdx([/kategori|category/i], [gDate, gNote]);

  populateColSelect('ext-map-date', gDate || (cols[0]?.idx || ''), '-- Pilih Kolom Tanggal --');
  populateColSelect('ext-map-note', gNote || (cols[1]?.idx || ''), '-- Tidak Dipilih --');
  populateColSelect('ext-map-amount', gAmount, '-- Pilih Kolom Nominal --');
  populateColSelect('ext-map-type', gType, '-- Otomatis (+/-) --');
  populateColSelect('ext-map-debit', gDebit, '-- Kolom Debit/Keluar --');
  populateColSelect('ext-map-credit', gCredit, '-- Kolom Kredit/Masuk --');
  populateColSelect('ext-map-account', gAcc, '-- Gunakan Rekening Default --');
  populateColSelect('ext-map-category', gCat, '-- Gunakan Kategori Default --');

  const modeSelect = document.getElementById('ext-amount-mode');
  if (modeSelect) {
    modeSelect.value = (gDebit !== '' && gCredit !== '') ? 'split_dk' : 'single';
  }

  const activeAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts() : accounts.filter(a => !a.isArchived);
  const defAccEl = document.getElementById('ext-default-account');
  if (defAccEl) {
    defAccEl.innerHTML = activeAccs.map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${escapeHtml(a.type)})</option>`).join('');
    if (txPreferences.defaultAccountId && activeAccs.some(a => a.id === txPreferences.defaultAccountId)) {
      defAccEl.value = txPreferences.defaultAccountId;
    }
  }

  const expCats = categories.filter(c => c.type === 'expense').sort((a, b) => compareLabelsAsc(a.name, b.name));
  const fallbackCats = [...categories].sort((a, b) => compareLabelsAsc(a.name, b.name));
  const defCatEl = document.getElementById('ext-default-expense-cat');
  if (defCatEl) {
    defCatEl.innerHTML = (expCats.length > 0 ? expCats : fallbackCats)
      .map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    if (typeof syncSearchableSelectDisplay === 'function') {
      syncSearchableSelectDisplay('ext-default-expense-cat');
    }
  }

  onExtAmountModeChange();
}

function onExtAmountModeChange() {
  const mode = document.getElementById('ext-amount-mode')?.value || 'single';
  const singleWrap = document.getElementById('ext-single-amount-wrap');
  const dkWrap = document.getElementById('ext-dk-amount-wrap');
  if (mode === 'split_dk') {
    if (singleWrap) singleWrap.classList.add('hidden');
    if (dkWrap) dkWrap.classList.remove('hidden');
  } else {
    if (singleWrap) singleWrap.classList.remove('hidden');
    if (dkWrap) dkWrap.classList.add('hidden');
  }
  renderExternalMapperPreview();
}

function buildMappedExternalCandidates() {
  const rows = externalImportState.rows || [];
  const hasHeader = Boolean(document.getElementById('ext-has-header-chk')?.checked);
  const startRow = hasHeader ? 1 : 0;
  const dataRows = rows.slice(startRow);

  const amountMode = document.getElementById('ext-amount-mode')?.value || 'single';
  const dateIdx = document.getElementById('ext-map-date')?.value;
  const noteIdx = document.getElementById('ext-map-note')?.value;
  const amtIdx = document.getElementById('ext-map-amount')?.value;
  const typeIdx = document.getElementById('ext-map-type')?.value;
  const debitIdx = document.getElementById('ext-map-debit')?.value;
  const creditIdx = document.getElementById('ext-map-credit')?.value;
  const accIdx = document.getElementById('ext-map-account')?.value;
  const catIdx = document.getElementById('ext-map-category')?.value;

  const activeAccs = typeof getActiveAccounts === 'function' ? getActiveAccounts() : accounts.filter(a => !a.isArchived);
  const defaultAccId = document.getElementById('ext-default-account')?.value || activeAccs[0]?.id || accounts[0]?.id || '';
  const defaultExpCatId = document.getElementById('ext-default-expense-cat')?.value || categories.find(c => c.type === 'expense')?.id || '';
  const defaultIncCat = categories.find(c => c.type === 'income');

  let hasNegativeSignInSingle = false;
  if (amountMode === 'single' && amtIdx !== '' && amtIdx !== undefined) {
    const colNum = parseInt(amtIdx, 10);
    hasNegativeSignInSingle = dataRows.some(r => {
      const n = parseFlexibleNumber(r[colNum]);
      return Number.isFinite(n) && n < 0;
    });
  }

  const mapped = [];
  dataRows.forEach(row => {
    if (dateIdx === '' || dateIdx === undefined) return;
    const rawDate = row[parseInt(dateIdx, 10)];
    const dateStr = parseFlexibleDate(rawDate);
    if (!dateStr) return;

    let type = 'expense';
    let amount = 0;

    if (amountMode === 'split_dk') {
      const dNum = (debitIdx !== '' && debitIdx !== undefined) ? parseFlexibleNumber(row[parseInt(debitIdx, 10)]) : NaN;
      const cNum = (creditIdx !== '' && creditIdx !== undefined) ? parseFlexibleNumber(row[parseInt(creditIdx, 10)]) : NaN;
      const debVal = Number.isFinite(dNum) ? Math.abs(dNum) : 0;
      const credVal = Number.isFinite(cNum) ? Math.abs(cNum) : 0;
      if (credVal > 0 && debVal === 0) {
        type = 'income';
        amount = credVal;
      } else if (debVal > 0) {
        type = 'expense';
        amount = debVal;
      } else if (credVal > 0) {
        type = 'income';
        amount = credVal;
      } else {
        return;
      }
    } else {
      if (amtIdx === '' || amtIdx === undefined) return;
      const rawAmtStr = String(row[parseInt(amtIdx, 10)] ?? '').trim();
      const parsedNum = parseFlexibleNumber(rawAmtStr);
      if (!Number.isFinite(parsedNum) || parsedNum === 0) return;
      amount = Math.abs(parsedNum);

      const rawTypeStr = (typeIdx !== '' && typeIdx !== undefined) ? String(row[parseInt(typeIdx, 10)] || '').trim().toLowerCase() : '';
      if (rawTypeStr) {
        if (/^(cr|kredit|credit|masuk|income|pemasukan|in|\+|setor)/i.test(rawTypeStr) || /kredit|credit|masuk|income|pemasukan/.test(rawTypeStr)) {
          type = 'income';
        } else if (/^(db|debit|debet|keluar|expense|pengeluaran|out|-|tarik)/i.test(rawTypeStr) || /debit|debet|keluar|expense|pengeluaran/.test(rawTypeStr)) {
          type = 'expense';
        } else {
          type = parsedNum < 0 ? 'expense' : (hasNegativeSignInSingle ? 'income' : 'expense');
        }
      } else {
        if (parsedNum < 0) type = 'expense';
        else if (rawAmtStr.startsWith('+') || hasNegativeSignInSingle) type = 'income';
        else type = 'expense';
      }
    }

    let resolvedAcc = accounts.find(a => a.id === defaultAccId) || activeAccs[0] || accounts[0];
    if (accIdx !== '' && accIdx !== undefined) {
      const rawAccName = String(row[parseInt(accIdx, 10)] || '').trim();
      if (rawAccName) {
        const matchAcc = accounts.find(a => a.name.toLowerCase() === rawAccName.toLowerCase()) ||
          accounts.find(a => rawAccName.toLowerCase().includes(a.name.toLowerCase()));
        if (matchAcc) resolvedAcc = matchAcc;
      }
    }
    if (!resolvedAcc) return;

    const note = (noteIdx !== '' && noteIdx !== undefined) ? String(row[parseInt(noteIdx, 10)] || '').trim() : '';

    let resolvedCatId = type === 'income' ? (defaultIncCat?.id || '') : defaultExpCatId;
    let resolvedCatName = categories.find(c => c.id === resolvedCatId)?.name || (type === 'income' ? 'Pemasukan Lainnya' : 'Pengeluaran Lainnya');
    let newCategoryName = '';

    if (catIdx !== '' && catIdx !== undefined) {
      const rawCatName = String(row[parseInt(catIdx, 10)] || '').trim();
      if (rawCatName) {
        const matchCat = categories.find(c => c.type === type && c.name.toLowerCase() === rawCatName.toLowerCase());
        if (matchCat) {
          resolvedCatId = matchCat.id;
          resolvedCatName = matchCat.name;
        } else {
          resolvedCatId = '';
          resolvedCatName = rawCatName;
          newCategoryName = rawCatName;
        }
      }
    }

    mapped.push({
      date: dateStr,
      type,
      accountId: resolvedAcc.id,
      toAccountId: null,
      categoryId: resolvedCatId,
      subcategory: '',
      amount,
      adminFee: 0,
      note: note || resolvedCatName,
      accName: resolvedAcc.name,
      catName: resolvedCatName,
      newCategoryName
    });
  });

  return { dataRowsCount: dataRows.length, mapped };
}

function renderExternalMapperPreview() {
  const bodyEl = document.getElementById('ext-mapper-preview-body');
  const sumEl = document.getElementById('ext-mapper-valid-summary');
  const { dataRowsCount, mapped } = buildMappedExternalCandidates();

  if (sumEl) {
    sumEl.textContent = `${mapped.length} dari ${dataRowsCount} baris siap diimpor`;
  }
  if (!bodyEl) return;

  if (mapped.length === 0) {
    bodyEl.innerHTML = `<tr><td colspan="6" class="px-3 py-5 text-center text-slate-400 italic">Belum ada baris valid. Periksa pemetaan kolom Tanggal & Nominal.</td></tr>`;
    return;
  }

  bodyEl.innerHTML = mapped.slice(0, 5).map(item => `
    <tr>
      <td class="px-2.5 py-2 whitespace-nowrap font-medium text-slate-700">${escapeHtml(item.date)}</td>
      <td class="px-2.5 py-2 whitespace-nowrap">
        <span class="px-1.5 py-0.5 rounded font-bold text-[10px] ${item.type === 'income' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}">
          ${item.type === 'income' ? 'Masuk' : 'Keluar'}
        </span>
      </td>
      <td class="px-2.5 py-2 truncate max-w-[100px]">${escapeHtml(item.accName)}</td>
      <td class="px-2.5 py-2 truncate max-w-[110px]">${escapeHtml(item.catName)}${item.newCategoryName ? ' <span class="text-[9px] text-indigo-600 font-bold">(Baru)</span>' : ''}</td>
      <td class="px-2.5 py-2 truncate max-w-[140px]">${escapeHtml(item.note)}</td>
      <td class="px-2.5 py-2 text-right font-bold whitespace-nowrap ${item.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}">${formatCurrency(item.amount)}</td>
    </tr>
  `).join('');
}

function proceedExternalImportMapping() {
  const { dataRowsCount, mapped } = buildMappedExternalCandidates();
  if (mapped.length === 0) {
    showAppAlert('Tidak ada baris valid yang dapat dipetakan. Pastikan kolom Tanggal dan Nominal sudah dipilih dengan benar.');
    return;
  }

  mapped.forEach(item => {
    if (!item.categoryId && item.newCategoryName) {
      let existing = categories.find(c => c.type === item.type && c.name.toLowerCase() === item.newCategoryName.toLowerCase());
      if (!existing) {
        existing = {
          id: 'cat-' + Date.now() + Math.random().toString().slice(2, 6),
          name: item.newCategoryName,
          type: item.type,
          expenseClass: item.type === 'income' ? 'fixed' : 'dynamic',
          subcategories: []
        };
        categories.push(existing);
      }
      item.categoryId = existing.id;
      item.catName = existing.name;
    }
  });

  closeModal('external-import-mapper-modal');
  prepareTxImportPreview(mapped, dataRowsCount);
}

function executeConfirmedTxImport() {
  if (!pendingTxImportList || pendingTxImportList.length === 0) {
    closeModal('import-tx-preview-modal');
    return;
  }

  pendingTxImportList.forEach(t => {
    transactions.unshift({
      id: t.id,
      date: t.date,
      type: t.type,
      accountId: t.accountId,
      toAccountId: t.toAccountId,
      categoryId: t.categoryId,
      subcategory: t.subcategory,
      tags: Array.isArray(t.tags) ? [...t.tags] : [],
      amount: t.amount,
      adminFee: t.adminFee,
      note: t.note
    });
  });

  const count = pendingTxImportList.length;
  pendingTxImportList = [];

  persistState(true);
  renderAll();
  closeModal('import-tx-preview-modal');
  showAppAlert(`Berhasil mengimpor ${count} transaksi baru. Seluruh data duplikat berhasil dilewati!`, 'Impor Selesai');
}

function buildCategoryExcelPackage() {
  const headers = ['Nama Kategori', 'Tipe', 'Klasifikasi Arus', 'Subkategori'];
  const aoa = [headers];
  const rows = [];

  let expenseCount = 0;
  let incomeCount = 0;
  let totalSubcategories = 0;

  categories.forEach(c => {
    if (c.type === 'income') incomeCount++;
    else expenseCount++;

    const subsList = Array.isArray(c.subcategories) ? c.subcategories : [];
    totalSubcategories += subsList.length;

    let classLabel = 'Dinamis';
    if (c.expenseClass === 'fixed') classLabel = 'Tetap';
    else if (c.expenseClass === 'periodic') classLabel = 'Berkala';

    const subs = subsList.length > 0 ? subsList : ['-'];
    subs.forEach(sub => {
      const rowArr = [
        c.name,
        c.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
        classLabel,
        sub
      ];
      aoa.push(rowArr);
      rows.push(rowArr);
    });
  });

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  applyWorksheetStyling(worksheet, aoa, {
    headerRows: new Set([0]),
    headerFill: '059669',
    centerCols: new Set([1, 2]),
    colCount: 4,
    minColWidths: { 0: 24, 1: 15, 2: 18, 3: 28 }
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Daftar Kategori');

  return {
    format: 'excel',
    isCategoryExport: true,
    scopeType: 'category',
    layoutMode: 'category',
    filename: `FinTrack_Daftar_Kategori_${getLocalDateStr()}.xlsx`,
    categorySummary: {
      totalCategories: categories.length,
      expenseCount,
      incomeCount,
      totalSubcategories
    },
    sheets: [{
      name: 'Daftar Kategori',
      txCount: rows.length,
      headers,
      rows
    }],
    activeSheetIndex: 0,
    workbook
  };
}

function exportCategoriesToExcel() {
  cleanupPendingExportPreviewUrl();
  try {
    pendingExportPreviewState = buildCategoryExcelPackage();
  } catch (err) {
    console.error('Gagal menyusun pratinjau ekspor kategori:', err);
    showAppAlert('Gagal menyiapkan pratinjau ekspor kategori. Silakan coba lagi.');
    return;
  }
  renderExportPreviewModal();
  openModal('export-preview-modal');
  lucide.createIcons();
}

// ==================== 2. IMPOR KATEGORI: ANTI-DUPLIKAT & PRATINJAU ====================
let pendingCatImportPlan = { newCategories: [], newSubcategories: [], duplicateCount: 0 };

function importCategoriesFromExcel(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet);

      if (rows.length === 0) {
        alert('File Excel kategori kosong.');
        return;
      }

      const newCategories = [];
      const newSubcategories = [];
      let duplicateCount = 0;

      rows.forEach(r => {
        const name = (r['Nama Kategori'] || r.Kategori || r.Category || '').toString().trim();
        if (name) {
          const rawType = (r['Tipe'] || r.Type || 'expense').toString().toLowerCase();
          const type = (rawType.includes('masuk') || rawType.includes('income')) ? 'income' : 'expense';

          const rawClass = (r['Klasifikasi Arus'] || r.Klasifikasi || r.Class || 'dynamic').toString().toLowerCase();
          let expenseClass = 'dynamic';
          if (rawClass.includes('tetap') || rawClass.includes('fixed')) expenseClass = 'fixed';
          else if (rawClass.includes('berkala') || rawClass.includes('periodic')) expenseClass = 'periodic';

          const subRaw = (r['Subkategori'] || r['Daftar Subkategori'] || r.Subcategories || '').toString().trim();
          const subList = (subRaw && subRaw !== '-') ? subRaw.split(/[,;\n]/).map(s => s.trim()).filter(Boolean) : [];

          let existing = categories.find(c => 
            c.name.toLowerCase() === name.toLowerCase() &&
            c.type.toLowerCase() === type.toLowerCase()
          );

          if (existing) {
            let addedSubCount = 0;
            subList.forEach(sub => {
              if (!existing.subcategories.some(s => s.toLowerCase() === sub.toLowerCase())) {
                newSubcategories.push({ catName: existing.name, subName: sub });
                addedSubCount++;
              } else {
                duplicateCount++;
              }
            });
            if (subList.length === 0 || addedSubCount === 0) {
              duplicateCount++;
            }
          } else {
            newCategories.push({
              name,
              type,
              expenseClass,
              subcategories: subList
            });
          }
        }
      });

      pendingCatImportPlan = { newCategories, newSubcategories, duplicateCount };

      setText('preview-cat-new', newCategories.length);
      setText('preview-sub-new', newSubcategories.length);
      setText('preview-cat-duplicate', duplicateCount);

      const listEl = document.getElementById('preview-cat-list');
      if (listEl) {
        if (newCategories.length === 0 && newSubcategories.length === 0) {
          listEl.innerHTML = `<div class="py-8 text-center text-slate-400 italic">Semua kategori & subkategori di file ini sudah terdaftar. Tidak ada penambahan.</div>`;
          document.getElementById('btn-confirm-import-cat').disabled = true;
        } else {
          document.getElementById('btn-confirm-import-cat').disabled = false;
          let html = '';
          newCategories.forEach(c => {
            html += `
              <div class="p-2 rounded-xl bg-emerald-50 border border-emerald-200">
                <span class="font-bold text-emerald-950 block">+ Kategori Baru: ${escapeHtml(c.name)} (${c.type === 'income' ? 'Pemasukan' : 'Pengeluaran'})</span>
                <span class="text-[10px] text-emerald-700">${c.subcategories.length > 0 ? `Sub: ${c.subcategories.join(', ')}` : 'Tanpa subkategori awal'}</span>
              </div>
            `;
          });
          newSubcategories.forEach(s => {
            html += `
              <div class="p-2 rounded-xl bg-blue-50 border border-blue-200">
                <span class="font-bold text-blue-950 block">+ Subkategori Baru: ${escapeHtml(s.subName)}</span>
                <span class="text-[10px] text-blue-700">Ditambahkan ke kategori: ${escapeHtml(s.catName)}</span>
              </div>
            `;
          });
          listEl.innerHTML = html;
        }
      }

      openModal('import-cat-preview-modal');
      lucide.createIcons();
    } catch (err) {
      alert('Gagal membaca file Excel kategori.');
    }
    e.target.value = '';
  };
  reader.readAsArrayBuffer(file);
}
	
	function executeConfirmedCatImport() {
  const { newCategories, newSubcategories } = pendingCatImportPlan;

  // 1. Tambah kategori baru
  newCategories.forEach(c => {
    categories.push({
      id: 'cat-' + Date.now() + Math.random().toString().slice(2, 6),
      name: toSmartTitleCase(c.name),
      type: c.type,
      expenseClass: c.expenseClass,
      subcategories: c.subcategories.map(s => toSmartTitleCase(s)).sort((a, b) => a.localeCompare(b, 'id'))
    });
  });

  // 2. Tambah subkategori baru ke kategori yang sudah ada
  newSubcategories.forEach(s => {
    const cat = categories.find(c => c.name.toLowerCase() === s.catName.toLowerCase());
    if (cat) {
      cat.subcategories.push(toSmartTitleCase(s.subName));
      cat.subcategories.sort((a, b) => a.localeCompare(b, 'id'));
    }
  });

  const totalAdded = newCategories.length + newSubcategories.length;
  pendingCatImportPlan = { newCategories: [], newSubcategories: [], duplicateCount: 0 };

  persistState(true);
  renderAll();
  closeModal('import-cat-preview-modal');
  alert(`Berhasil mengimpor! ${totalAdded} item baru berhasil ditambahkan.`);
}
