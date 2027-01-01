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

  const effBalTxs = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global', transactions) : transactions;
  effBalTxs.forEach(tx => {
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
  const effList = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global', txList) : txList;
  effList.forEach(t => {
    const amt = parseFloat(t.amount) || 0;
    const fee = parseFloat(t.adminFee) || 0;
    if (t.type === 'income') totalIn += amt;
    else if (t.type === 'expense') totalOut += amt;
    else if (t.type === 'transfer' && fee > 0) totalOut += fee;
  });
  return {
    count: effList.length,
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
  const maxBodyY = pageHeight - PDF_PAGE_MARGINS.bottom;
  if (currentY + minNeededMm > maxBodyY) {
    doc.addPage();
    return PDF_PAGE_MARGINS.top + 2;
  }
  return Math.max(currentY, PDF_PAGE_MARGINS.top);
}

function drawPdfHeroHeader(doc, title, badgeText, subtitleText, accentRgb = [5, 150, 105]) {
  if (!doc._heroHeaderPages) doc._heroHeaderPages = new Set();
  doc._heroHeaderPages.add(doc.internal.getNumberOfPages());

  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PDF_PAGE_MARGINS.left - PDF_PAGE_MARGINS.right;
  const textMaxW = Math.max(60, contentWidth - 11);

  doc.setFontSize(12.5);
  doc.setFont(undefined, 'bold');
  const titleLines = doc.splitTextToSize(String(title || ''), textMaxW);

  doc.setFontSize(7.8);
  doc.setFont(undefined, 'normal');
  const subLines = subtitleText ? doc.splitTextToSize(String(subtitleText), textMaxW) : [];

  const titleH = Math.max(1, titleLines.length) * 5.0;
  const subH = subLines.length * 3.6;
  const boxHeight = Math.max(20, 9.5 + titleH + (subH > 0 ? subH + 1.5 : 0) + 2.5);

  // Garis aksen atas & kotak tajuk dinamis agar teks panjang tidak pernah keluar kotak
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(PDF_PAGE_MARGINS.left, 10, contentWidth, boxHeight, 2, 2, 'F');
  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.rect(PDF_PAGE_MARGINS.left, 10, 2.5, boxHeight, 'F');

  doc.setFontSize(7.2);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.text('FINTRACK  •  LAPORAN KEUANGAN PRIBADI', PDF_PAGE_MARGINS.left + 6, 15.0);

  if (badgeText) {
    doc.setFontSize(7.2);
    doc.setFont(undefined, 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(String(badgeText), pageWidth - PDF_PAGE_MARGINS.right - 3, 15.0, { align: 'right' });
  }

  let textY = 20.6;
  doc.setFontSize(12.5);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(titleLines, PDF_PAGE_MARGINS.left + 6, textY);
  textY += titleH + 0.6;

  if (subLines.length > 0) {
    doc.setFontSize(7.8);
    doc.setFont(undefined, 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(subLines, PDF_PAGE_MARGINS.left + 6, textY);
  }

  return 10 + boxHeight + 5;
}

function drawPdfSectionIntro(doc, currentY, sectionTitle, description, accentRgb = [5, 150, 105], estimatedTableHeightMm = 28) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PDF_PAGE_MARGINS.left - PDF_PAGE_MARGINS.right;

  doc.setFontSize(10);
  doc.setFont(undefined, 'bold');
  const titleLines = doc.splitTextToSize(String(sectionTitle || ''), contentWidth - 6);

  doc.setFontSize(8);
  doc.setFont(undefined, 'normal');
  const descLines = description ? doc.splitTextToSize(String(description), contentWidth - 6) : [];

  const titleH = Math.max(1, titleLines.length) * 4.5;
  const descH = descLines.length > 0 ? (descLines.length * 3.7) + 2 : 0;
  const introHeight = titleH + descH + 2.5;
  const needed = Math.min(220, introHeight + estimatedTableHeightMm);

  let y = ensurePdfSpace(doc, currentY, needed);

  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.roundedRect(PDF_PAGE_MARGINS.left, y, 2, 4.4, 0.5, 0.5, 'F');

  doc.setFontSize(10);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(titleLines, PDF_PAGE_MARGINS.left + 4, y + 3.6);
  y += titleH + 1.5;

  if (descLines.length > 0) {
    doc.setFontSize(8);
    doc.setFont(undefined, 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(descLines, PDF_PAGE_MARGINS.left + 4, y + 1.8);
    y += descLines.length * 3.7 + 2;
  }

  return y;
}

function drawPdfChartCard(doc, currentY, chartObj, accentRgb = [79, 70, 229]) {
  if (!chartObj || !chartObj.dataUrl) return currentY;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PDF_PAGE_MARGINS.left - PDF_PAGE_MARGINS.right;
  const ratio = chartObj.height && chartObj.width ? (chartObj.height / chartObj.width) : (440 / 1360);
  const imgW = contentWidth - 4;
  const imgH = Math.min(82, Math.max(36, imgW * ratio));
  const captionH = chartObj.caption ? 4.5 : 0;
  const cardH = imgH + 4 + captionH;

  let y = ensurePdfSpace(doc, currentY, cardH + 5);

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(PDF_PAGE_MARGINS.left, y, contentWidth, cardH, 1.8, 1.8, 'FD');

  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.rect(PDF_PAGE_MARGINS.left, y, contentWidth, 0.9, 'F');

  doc.addImage(chartObj.dataUrl, 'PNG', PDF_PAGE_MARGINS.left + 2, y + 2.2, imgW, imgH, undefined, 'FAST');

  if (chartObj.caption) {
    doc.setFontSize(7);
    doc.setFont(undefined, 'italic');
    doc.setTextColor(100, 116, 139);
    doc.text(String(chartObj.caption), PDF_PAGE_MARGINS.left + 2.5, y + imgH + 5.2, {
      maxWidth: contentWidth - 5
    });
  }

  return y + cardH + 3.5;
}

function drawPdfInsightBox(doc, currentY, lines, accentRgb = [79, 70, 229], boxTitle = 'Analisa & Penjelasan Tren') {
  const cleanLines = (Array.isArray(lines) ? lines : [lines]).map(l => String(l || '').trim()).filter(Boolean);
  if (cleanLines.length === 0) return currentY;

  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PDF_PAGE_MARGINS.left - PDF_PAGE_MARGINS.right;
  doc.setFontSize(7.6);
  doc.setFont(undefined, 'normal');

  const wrappedBlocks = cleanLines.map(line => doc.splitTextToSize(`• ${line}`, contentWidth - 9));
  const totalTextLines = wrappedBlocks.reduce((acc, arr) => acc + arr.length, 0);
  const boxH = 7.5 + (totalTextLines * 3.55) + 2;

  let y = ensurePdfSpace(doc, currentY, boxH + 4);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.roundedRect(PDF_PAGE_MARGINS.left, y, contentWidth, boxH, 1.5, 1.5, 'FD');

  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.rect(PDF_PAGE_MARGINS.left, y, 2, boxH, 'F');

  doc.setFontSize(7.6);
  doc.setFont(undefined, 'bold');
  doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.text(boxTitle, PDF_PAGE_MARGINS.left + 4.5, y + 4.5);

  let textY = y + 8.3;
  doc.setFontSize(7.5);
  doc.setFont(undefined, 'normal');
  doc.setTextColor(30, 41, 59);
  wrappedBlocks.forEach(block => {
    doc.text(block, PDF_PAGE_MARGINS.left + 4.5, textY);
    textY += block.length * 3.55;
  });

  return y + boxH + 3.5;
}

function applyPdfRunningHeaderAndFooter(doc, title, periodLabel, accentRgb = [5, 150, 105]) {
  const totalPages = doc.getNumberOfPages();
  const printStamp = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  const heroPages = doc._heroHeaderPages instanceof Set ? doc._heroHeaderPages : new Set([1]);

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const contentWidth = pageWidth - PDF_PAGE_MARGINS.left - PDF_PAGE_MARGINS.right;

    // Header berulang hanya pada halaman lanjutan yang tidak memakai Hero Header
    if (p > 1 && !heroPages.has(p)) {
      doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      doc.rect(PDF_PAGE_MARGINS.left, 9, 2, 7.5, 'F');

      let rightW = 0;
      if (periodLabel) {
        doc.setFontSize(8);
        doc.setFont(undefined, 'normal');
        doc.setTextColor(100, 116, 139);
        const periodTxt = String(periodLabel);
        rightW = doc.getTextWidth(periodTxt);
        doc.text(periodTxt, pageWidth - PDF_PAGE_MARGINS.right, 13.8, { align: 'right' });
      }

      doc.setFontSize(8.5);
      doc.setFont(undefined, 'bold');
      doc.setTextColor(15, 23, 42);
      const maxLeftW = Math.max(50, contentWidth - rightW - 10);
      let leftTxt = `FinTrack  •  ${String(title || '')}`;
      while (leftTxt.length > 14 && doc.getTextWidth(leftTxt) > maxLeftW) {
        leftTxt = leftTxt.slice(0, -4).trimEnd() + '...';
      }
      doc.text(leftTxt, PDF_PAGE_MARGINS.left + 4, 13.8);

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
    const effTxList = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global', txList) : txList;
    const sorted = sortTxsDescByDate(effTxList);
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
        else if (t.type === 'transfer' && fee > 0) periodNetFlow -= fee;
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
      else if (t.type === 'transfer' && fee > 0) periodNetFlow -= fee;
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

  const paydaySpec = typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : { isCustom: false };
  const matchesExportPeriod = (txDate, periodKey) => {
    if (!txDate || !periodKey) return false;
    if (typeof isDateInReportingPeriod === 'function') {
      return isDateInReportingPeriod(txDate, periodKey, paydaySpec);
    }
    return String(txDate).startsWith(String(periodKey));
  };

  if (type === 'yearly') {
    const year = document.getElementById('export-year-select')?.value || String(curYear);
    scopeTxsAll = transactions.filter(t => matchesExportPeriod(t.date, year));
    for (let m = 1; m <= 12; m++) {
      const monthKey = `${year}-${String(m).padStart(2, '0')}`;
      const monthName = monthNamesID[m - 1];
      const monthTxs = scopeTxsAll.filter(t => matchesExportPeriod(t.date, monthKey));
      sheets.push(buildSheetEntry(monthName, monthTxs));
    }
    filename = `FinTrack_Laporan_Transaksi_Tahunan_${year}${suffixLayout}.xlsx`;
  } else if (type === 'monthly') {
    const monthVal = document.getElementById('export-month-input')?.value || dashboardSelectedMonth;
    const parts = monthVal.split('-').map(Number);
    const y = parts[0] || curYear;
    const m = parts[1] || 1;
    scopeTxsAll = transactions.filter(t => matchesExportPeriod(t.date, monthVal));
    sheets.push(buildSheetEntry(`${monthNamesID[m - 1]} ${y}`, scopeTxsAll));
    filename = `FinTrack_Laporan_Transaksi_Bulanan_${monthVal}${suffixLayout}.xlsx`;
  } else {
    scopeTxsAll = [...transactions];
    sheets.push(buildSheetEntry('Semua Transaksi', scopeTxsAll));
    filename = `FinTrack_Laporan_Transaksi_Semua_Waktu_${getLocalDateStr()}${suffixLayout}.xlsx`;
  }

  const scopeEffAll = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global', scopeTxsAll) : scopeTxsAll;
  const activeAccounts = layoutMode === 'per_account' ? getExportAccountsUsedInTxs(scopeEffAll) : [];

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
  const paydaySpec = typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : { isCustom: false };
  const matchesExportPeriod = (txDate, periodKey) => {
    if (!txDate || !periodKey) return false;
    if (typeof isDateInReportingPeriod === 'function') {
      return isDateInReportingPeriod(txDate, periodKey, paydaySpec);
    }
    return String(txDate).startsWith(String(periodKey));
  };

  let scopeTxs = [];
  let title = '';
  let periodBadge = '';
  let filename = '';
  let monthlyRows = [];
  const suffixLayout = isPerAccount ? '_Format_Rekening' : '_Format_Standar';

  if (type === 'yearly') {
    const year = document.getElementById('export-year-select')?.value || String(curYear);
    const yearRange = typeof getReportingYearRange === 'function' ? getReportingYearRange(year, paydaySpec) : null;
    scopeTxs = transactions.filter(t => matchesExportPeriod(t.date, year));
    title = `Laporan Keuangan Tahunan (${year})`;
    periodBadge = (yearRange && yearRange.isCustomCycle)
      ? `Tahun ${year} (${yearRange.shortRangeLabel})`
      : `Tahun ${year}`;
    filename = `FinTrack_Laporan_Transaksi_Tahunan_${year}${suffixLayout}.pdf`;

    for (let m = 1; m <= 12; m++) {
      const mKey = `${year}-${String(m).padStart(2, '0')}`;
      let inM = 0, outM = 0;
      const monthTxs = scopeTxs.filter(t => matchesExportPeriod(t.date, mKey));
      const effMonthTxs = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global', monthTxs) : monthTxs;
      effMonthTxs.forEach(t => {
        const amt = parseFloat(t.amount) || 0;
        const fee = parseFloat(t.adminFee) || 0;
        if (t.type === 'income') inM += amt;
        else if (t.type === 'expense') outM += amt;
        else if (t.type === 'transfer' && fee > 0) outM += fee;
      });
      monthlyRows.push([monthNamesID[m - 1], String(effMonthTxs.length), formatCurrency(inM), formatCurrency(outM), formatSignedCurrency(inM - outM)]);
    }
  } else if (type === 'monthly') {
    const monthVal = document.getElementById('export-month-input')?.value || dashboardSelectedMonth;
    const parts = monthVal.split('-').map(Number);
    const y = parts[0] || curYear;
    const m = parts[1] || 1;
    const monthName = `${monthNamesID[m - 1]} ${y}`;
    const mRange = typeof getReportingPeriodRange === 'function' ? getReportingPeriodRange(monthVal, paydaySpec) : null;
    scopeTxs = transactions.filter(t => matchesExportPeriod(t.date, monthVal));
    title = `Laporan Keuangan Bulanan — ${monthName}`;
    periodBadge = (mRange && mRange.isCustomCycle) ? `${monthName} (${mRange.shortRangeLabel})` : monthName;
    filename = `FinTrack_Laporan_Transaksi_Bulanan_${monthVal}${suffixLayout}.pdf`;
  } else {
    scopeTxs = [...transactions];
    title = 'Laporan Riwayat Keuangan (Semua Waktu)';
    periodBadge = 'Semua Waktu';
    filename = `FinTrack_Laporan_Transaksi_Semua_Waktu_${getLocalDateStr()}${suffixLayout}.pdf`;
  }

  const effScopeTxs = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global', scopeTxs) : scopeTxs;
  // Filter rekening HANYA yang melakukan transaksi pada periode ini (termasuk rekening tersembunyi)
  const activeAccounts = isPerAccount ? getExportAccountsUsedInTxs(effScopeTxs) : [];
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
  const sortedTxs = sortTxsDescByDate(effScopeTxs);
  const periodAccTotals = {};
  activeAccounts.forEach(a => { periodAccTotals[a.id] = 0; });
  let periodNetFlow = 0;

  let balanceRow = null;
  const detailRows = sortedTxs.map(t => {
    const baseRow = formatPdfDetailRow(t, layoutMode);
    const amt = parseFloat(t.amount) || 0;
    const fee = parseFloat(t.adminFee) || 0;
    if (t.type === 'income') periodNetFlow += amt;
    else if (t.type === 'expense') periodNetFlow -= amt;
    else if (t.type === 'transfer' && fee > 0) periodNetFlow -= fee;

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

async function previewDocumentExport() {
  const format = document.getElementById('export-target-format')?.value || 'excel';
  const scopeType = document.querySelector('input[name="export-scope-type"]:checked')?.value || 'yearly';
  const layoutMode = document.querySelector('input[name="export-layout-mode"]:checked')?.value || 'standard';

  cleanupPendingExportPreviewUrl();

  try {
    if (format === 'excel' && typeof ensureXlsxLoaded === 'function') {
      await ensureXlsxLoaded();
    } else if (format !== 'excel' && typeof ensureJsPdfLoaded === 'function') {
      await ensureJsPdfLoaded();
    }
    pendingExportPreviewState = (format === 'excel')
      ? buildExcelExportPackage(scopeType, layoutMode)
      : buildPdfExportPackage(scopeType, layoutMode);
  } catch (err) {
    console.error('Gagal menyusun pratinjau ekspor:', err);
    showAppAlert('Gagal menyiapkan pratinjau dokumen ekspor. Pastikan perangkat terhubung ke internet lalu coba lagi.');
    return;
  }

  closeModal('export-options-modal', { skipHistoryBack: true });
  openModal('export-preview-modal');
  renderExportPreviewModal();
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
  if (backBtn) {
    backBtn.classList.toggle('hidden', Boolean(state.isCategoryExport));
    const backLbl = backBtn.querySelector('span');
    if (backLbl) backLbl.textContent = state.isManualBookExport ? 'Kembali ke Panduan' : 'Ubah Opsi';
  }

  if (iconWrap) iconWrap.className = `p-2 rounded-xl shrink-0 ${isExcel ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`;
  if (iconEl) iconEl.setAttribute('data-lucide', isExcel ? 'file-spreadsheet' : 'file-text');
  if (titleEl) {
    titleEl.textContent = state.isManualBookExport
      ? (state.title || 'Preview Manual Book FinTrack (.pdf)')
      : state.isCategoryExport
        ? 'Preview Ekspor Daftar Kategori (.xlsx)'
        : (isExcel ? 'Preview Ekspor Excel (.xlsx)' : 'Preview Ekspor PDF (.pdf)');
  }
  if (badgeEl) {
    if (state.isManualBookExport) {
      badgeEl.textContent = state.manualDocData?.editionLabel || (state.manualEdition === 'compact' ? 'Versi Ringkas' : 'Versi Lengkap');
      badgeEl.className = `text-[10px] font-bold px-2 py-0.5 rounded-full border ${state.manualEdition === 'compact' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`;
    } else if (state.isCategoryExport) {
      badgeEl.textContent = 'Daftar Kategori';
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200';
    } else if (state.isAnalysisExport) {
      const baseScopeLbl = state.scopeType === 'year_12_months'
        ? 'Tahunan Lengkap (12 Bln)'
        : (state.scopeType === 'year' ? 'Analisa Tahunan' : 'Analisa Bulanan');
      badgeEl.textContent = state.includeTrends ? `${baseScopeLbl} + Tren` : baseScopeLbl;
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full border bg-indigo-50 text-indigo-700 border-indigo-200';
    } else {
      badgeEl.textContent = isPerAccount ? 'Format Rekening (+/-)' : 'Format Standar';
      badgeEl.className = `text-[10px] font-bold px-2 py-0.5 rounded-full border ${isPerAccount ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-slate-100 text-slate-700 border-slate-200'}`;
    }
  }
  if (subEl) {
    if (state.isManualBookExport) {
      subEl.textContent = state.subtitle || 'Pratinjau Manual Book FinTrack bergambar lengkap sebelum mengunduh PDF.';
    } else if (state.isCategoryExport) {
      subEl.textContent = 'Pratinjau daftar kategori & subkategori sebelum mengunduh file Excel.';
    } else if (state.isAnalysisExport) {
      subEl.textContent = `Pratinjau laporan analisa finansial${state.includeTrends ? ' beserta Analisa Tren relevan' : ''} (${state.analysisData?.periodLabel || ''}) sebelum mengunduh file.`;
    } else {
      subEl.textContent = isPerAccount
        ? 'Menampilkan kolom seluruh rekening yang bertransaksi pada periode ini (termasuk rekening tersembunyi) beserta saldo saat ekspor.'
        : 'Tinjau isi tabel sebelum menyimpan berkas.';
    }
  }
  if (fnEl) fnEl.textContent = state.filename;
  if (dlLbl) dlLbl.textContent = isExcel ? 'Unduh Excel (.xlsx)' : 'Unduh PDF (.pdf)';

  // Ringkasan KPI + Info Analisa / Saldo Rekening Bertransaksi / Daftar Kategori / Manual Book
  const summaryWrap = document.getElementById('export-preview-summary');
  if (summaryWrap) {
    if (state.isManualBookExport && state.manualDocData) {
      const md = state.manualDocData;
      const totalPlates = (md.chapters || []).reduce((acc, ch) => acc + (Array.isArray(ch.plates) ? ch.plates.length : 0), 0);
      summaryWrap.innerHTML = `
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span class="text-[10px] text-slate-500 font-semibold block">Edisi Panduan</span>
            <strong class="text-sm text-slate-900">${escapeHtml(md.editionLabel)}</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <span class="text-[10px] text-emerald-700 font-semibold block">Total Bab</span>
            <strong class="text-sm text-emerald-700">${md.chapters.length} Bab</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200">
            <span class="text-[10px] text-blue-700 font-semibold block">Diagram Visual UI</span>
            <strong class="text-sm text-blue-700">${totalPlates} Ilustrasi Anotasi</strong>
          </div>
          <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span class="text-[10px] text-slate-500 font-semibold block">Versi Sinkron</span>
            <strong class="text-sm text-slate-900">${escapeHtml(md.meta?.version || 'v1.5.13')}</strong>
          </div>
        </div>
      `;
    } else if (state.isCategoryExport && state.categorySummary) {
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

  if (typeof window.pdfjsLib === 'undefined' && typeof ensurePdfJsLoaded === 'function') {
    if (pageInfoEl) pageInfoEl.textContent = 'Memuat renderer PDF...';
    pagesWrap.innerHTML = `<div class="py-12 text-xs text-slate-500 font-semibold">Memuat penampil halaman A4...</div>`;
    try {
      await ensurePdfJsLoaded();
    } catch (_) {}
    if (seq !== pdfPreviewRenderSeq) return;
  }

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

    let waits = 0;
    while (!pagesWrap.clientWidth && waits < 8 && typeof requestAnimationFrame === 'function') {
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (seq !== pdfPreviewRenderSeq) return;
      waits++;
    }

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

  if (state.isManualBookExport && typeof renderManualBookPreviewTableBody === 'function') {
    renderManualBookPreviewTableBody(state, tableWrap);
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
  const backBtn = document.getElementById('export-preview-back-btn');
  if (backBtn) {
    backBtn.classList.remove('hidden');
    const backLbl = backBtn.querySelector('span');
    if (backLbl) backLbl.textContent = 'Ubah Opsi';
  }
  cleanupPendingExportPreviewUrl();
  pendingExportPreviewState = null;
  closeModal('export-preview-modal');
}

function backToExportOptionsFromPreview() {
  const isManualBook = Boolean(pendingExportPreviewState?.isManualBookExport);
  const manualEdition = pendingExportPreviewState?.manualEdition || null;
  const wasAnalysis = Boolean(pendingExportPreviewState?.isAnalysisExport);
  closeExportPreviewModal();
  if (isManualBook && typeof openManualBookModal === 'function') {
    openManualBookModal(manualEdition);
  } else {
    openModal(wasAnalysis ? 'analysis-export-modal' : 'export-options-modal');
  }
  lucide.createIcons();
}

async function confirmDownloadPreparedExport() {
  const state = pendingExportPreviewState;
  if (!state) return;

  try {
    if (state.format === 'excel' && state.workbook && typeof ensureXlsxLoaded === 'function') {
      await ensureXlsxLoaded();
    }
    if (typeof NativeBridge !== 'undefined' && NativeBridge.isAndroidNative()) {
      let binaryData = null;
      if (state.format === 'excel' && state.workbook) {
        binaryData = XLSX.write(state.workbook, { bookType: 'xlsx', type: 'array' });
      } else if (state.format === 'pdf' && state.doc) {
        binaryData = state.doc.output('arraybuffer');
      }
      if (binaryData) {
        const res = await NativeBridge.saveAndShareExportFile(state.filename, binaryData, {
          title: state.title || state.filename,
          dialogTitle: 'Simpan / Bagikan Laporan FinTrack'
        });
        showAppToast('Ekspor Berhasil', `File "${state.filename}" disimpan di ${res?.locationText || 'Documents/FinTrack'}.`, {
          tone: 'emerald',
          duration: 5000
        });
        closeExportPreviewModal();
        return;
      }
    }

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

  const includeTrends = Boolean(document.getElementById('ana-export-include-trends')?.checked);
  const badgeEl = document.getElementById('ana-export-trends-badge');
  const hintEl = document.getElementById('ana-export-trends-hint');
  const isYearLike = (scope === 'year' || scope === 'year_12_months');

  if (badgeEl) {
    if (!includeTrends) {
      badgeEl.textContent = 'Tidak Disertakan';
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200';
    } else if (isYearLike) {
      badgeEl.textContent = 'Otomatis: Tahunan & YoY';
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200';
    } else {
      badgeEl.textContent = 'Otomatis: Bulanan (MoM)';
      badgeEl.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200';
    }
  }

  if (hintEl) {
    if (!includeTrends) {
      hintEl.textContent = 'Ekspor hanya menyertakan laporan analisa utama tanpa lampiran tabel analisa tren.';
    } else if (isYearLike) {
      hintEl.textContent = 'Otomatis menyertakan tren tahunan: Tren Saldo Rekening (Jan–Des), Arus Kas Bersih & Savings Rate (+ YoY), Tren Kategori Tahunan (+ YoY), Klasifikasi Biaya (+ YoY), dan Parameter Kustom.';
    } else {
      hintEl.textContent = 'Otomatis menyertakan tren bulanan: Perbandingan Kategori & Klasifikasi Biaya vs Bulan Lalu (MoM), Laju Belanja 7 Hari & Target Anggaran, serta Perubahan Saldo Rekening (MoM).';
    }
  }
}

async function previewAnalysisDocumentExport() {
  const format = document.getElementById('ana-export-target-format')?.value || 'excel';
  const scope = document.querySelector('input[name="ana-export-scope"]:checked')?.value || 'month';
  const includeTrends = Boolean(document.getElementById('ana-export-include-trends')?.checked);
  const isYearLike = (scope === 'year' || scope === 'year_12_months');
  const filterPrefix = isYearLike
    ? (document.getElementById('ana-export-year-input')?.value || String(curYear)).trim()
    : (document.getElementById('ana-export-month-input')?.value || dashboardSelectedMonth).trim();

  cleanupPendingExportPreviewUrl();

  try {
    if (format === 'excel' && typeof ensureXlsxLoaded === 'function') {
      await ensureXlsxLoaded();
    } else if (format !== 'excel' && typeof ensureJsPdfLoaded === 'function') {
      await ensureJsPdfLoaded();
    }
    pendingExportPreviewState = (format === 'excel')
      ? buildAnalysisExcelPackage(scope, filterPrefix, { includeTrends })
      : buildAnalysisPdfPackage(scope, filterPrefix, { includeTrends });
  } catch (err) {
    console.error('Gagal menyusun pratinjau ekspor analisa:', err);
    showAppAlert('Gagal menyiapkan pratinjau ekspor analisa. Pastikan koneksi internet tersedia lalu coba lagi.');
    return;
  }

  closeModal('analysis-export-modal', { skipHistoryBack: true });
  openModal('export-preview-modal');
  renderExportPreviewModal();
  lucide.createIcons();
}

function buildAnalysisTrendBundle(scope, filterPrefix, analysisData) {
  const isYearLike = (scope === 'year' || scope === 'year_12_months');
  const paydaySpec = typeof getCustomPaydaySpec === 'function' ? getCustomPaydaySpec() : { isCustom: false };
  const todayStr = typeof getLocalDateStr === 'function' ? getLocalDateStr() : new Date().toISOString().slice(0, 10);

  const txInPeriod = (txDate, periodKey) => {
    if (!txDate || !periodKey) return false;
    if (typeof isDateInReportingPeriod === 'function') {
      return isDateInReportingPeriod(txDate, periodKey, paydaySpec);
    }
    return String(txDate).startsWith(String(periodKey));
  };

  const getMonthMeta = (mKey) => {
    if (typeof getReportingPeriodRange === 'function') return getReportingPeriodRange(mKey, paydaySpec);
    const [yy, mm] = String(mKey).split('-').map(Number);
    const y = yy || curYear;
    const m = mm || 1;
    const lastDay = new Date(y, m, 0).getDate();
    return {
      monthKey: mKey,
      year: y,
      month: m,
      startDate: `${mKey}-01`,
      endDate: `${mKey}-${String(lastDay).padStart(2, '0')}`,
      daysInPeriod: lastDay,
      isCustomCycle: false,
      shortRangeLabel: `1–${lastDay} ${monthShortID[m - 1]} ${y}`
    };
  };

  const getYearMeta = (yVal) => {
    if (typeof getReportingYearRange === 'function') return getReportingYearRange(yVal, paydaySpec);
    const y = parseInt(yVal, 10) || curYear;
    return {
      year: y,
      yearKey: String(y),
      startDate: `${y}-01-01`,
      endDate: `${y}-12-31`,
      isCustomCycle: false,
      shortRangeLabel: `1 Jan – 31 Des ${y}`
    };
  };

  const calcDeltaStats = (curVal, prevVal) => {
    const diff = curVal - prevVal;
    if (Math.abs(prevVal) < 0.01 && Math.abs(curVal) < 0.01) {
      return { diff: 0, pct: 0, pctText: '0.0%', status: 'Stabil' };
    }
    if (Math.abs(prevVal) < 0.01) {
      return {
        diff,
        pct: null,
        pctText: curVal > 0 ? 'Baru' : '-100.0%',
        status: curVal > 0 ? 'Baru' : 'Turun'
      };
    }
    const pct = (diff / Math.abs(prevVal)) * 100;
    const sign = pct > 0 ? '+' : '';
    let status = 'Stabil';
    if (pct > 3) status = 'Naik';
    else if (pct < -3) status = 'Turun';
    return { diff, pct, pctText: `${sign}${pct.toFixed(1)}%`, status };
  };

  const getClassLabel = (cls) => {
    if (cls === 'fixed') return 'Tetap';
    if (cls === 'periodic') return 'Berkala';
    return 'Dinamis';
  };

  const reportGlobalEffTxs = typeof getEffectiveTransactions === 'function' ? getEffectiveTransactions('global', transactions) : transactions;

  const getAccountBalanceAtDate = (acc, cutoffDate) => {
    let bal = parseFloat(acc.initialBalance) || 0;
    reportGlobalEffTxs.forEach(tx => {
      if (!tx || !tx.date) return;
      const txDate = String(tx.date).slice(0, 10);
      if (txDate > cutoffDate) return;
      const amt = parseFloat(tx.amount) || 0;
      const fee = parseFloat(tx.adminFee) || 0;
      if (tx.accountId === acc.id) {
        if (tx.type === 'income') bal += amt;
        else if (tx.type === 'expense') bal -= amt;
        else if (tx.type === 'transfer') bal -= (amt + fee);
      }
      if (tx.type === 'transfer' && tx.toAccountId === acc.id) {
        bal += amt;
      }
    });
    return bal;
  };

  const getPeriodAggregate = (periodKey) => {
    let inflow = 0;
    let outflow = 0;
    let fixed = 0;
    let periodic = 0;
    let dynamic = 0;
    let adminFee = 0;
    let txCount = 0;
    const catTotals = {};

    reportGlobalEffTxs.forEach(tx => {
      if (!tx || !tx.date) return;
      if (!txInPeriod(tx.date, periodKey)) return;
      txCount++;
      const amt = parseFloat(tx.amount) || 0;
      const fee = parseFloat(tx.adminFee) || 0;

      if (tx.type === 'income') {
        inflow += amt;
      } else if (tx.type === 'expense') {
        outflow += amt;
        const entries = typeof getTxCategoryEntries === 'function'
          ? getTxCategoryEntries(tx)
          : [{ categoryId: tx.categoryId, subcategory: tx.subcategory || '', amount: amt }];
        let allocated = 0;
        entries.forEach(en => {
          const cat = typeof resolveEffectiveTxCategory === 'function' ? resolveEffectiveTxCategory('expense', en.categoryId) : categories.find(c => c.id === en.categoryId);
          const cls = cat?.expenseClass || 'dynamic';
          const cid = cat ? cat.id : (en.categoryId || '__uncat__');
          if (cls === 'fixed') fixed += en.amount;
          else if (cls === 'periodic') periodic += en.amount;
          else dynamic += en.amount;
          allocated += en.amount;
          catTotals[cid] = (catTotals[cid] || 0) + en.amount;
        });
        if (amt > allocated) {
          dynamic += (amt - allocated);
        }
      } else if (tx.type === 'transfer' && fee > 0) {
        outflow += fee;
        dynamic += fee;
        adminFee += fee;
      }
    });

    const net = inflow - outflow;
    const savingsRate = inflow > 0 ? (net / inflow) * 100 : (outflow > 0 ? -100 : null);
    return { inflow, outflow, net, savingsRate, fixed, periodic, dynamic, adminFee, txCount, catTotals };
  };

  const expenseCatMetaMap = new Map();
  categories.filter(c => c.type === 'expense').forEach(c => {
    expenseCatMetaMap.set(c.id, {
      id: c.id,
      name: c.name,
      expenseClass: c.expenseClass || 'dynamic',
      expenseClassLabel: getClassLabel(c.expenseClass || 'dynamic')
    });
  });

  const getIncludedAccountsForRange = (cutoffDate) => {
    const touchedIds = new Set();
    transactions.forEach(tx => {
      if (!tx || !tx.date) return;
      if (String(tx.date).slice(0, 10) <= cutoffDate) {
        if (tx.accountId) touchedIds.add(String(tx.accountId));
        if (tx.type === 'transfer' && tx.toAccountId) touchedIds.add(String(tx.toAccountId));
      }
    });
    return accounts.filter(a => !a.isArchived || touchedIds.has(String(a.id)) || (parseFloat(a.initialBalance) || 0) !== 0);
  };

  const customSeriesAll = typeof extractCustomParamSeriesData === 'function'
    ? Array.from(extractCustomParamSeriesData().values())
    : [];

  if (isYearLike) {
    const targetYear = parseInt(String(filterPrefix || curYear).split('-')[0], 10) || curYear;
    const prevYear = targetYear - 1;
    const prevYearMeta = getYearMeta(prevYear);

    const monthSlots = [];
    for (let m = 1; m <= 12; m++) {
      const mKey = `${targetYear}-${String(m).padStart(2, '0')}`;
      const range = getMonthMeta(mKey);
      const hasTx = transactions.some(tx => tx && tx.date && txInPeriod(tx.date, mKey));
      monthSlots.push({
        idx: m - 1,
        key: mKey,
        shortLabel: monthShortID[m - 1],
        fullLabel: `${monthNamesID[m - 1]} ${targetYear}`,
        range,
        isElapsed: range.startDate <= todayStr || hasTx
      });
    }

    const monthlyAggs = monthSlots.map(slot => (slot.isElapsed ? getPeriodAggregate(slot.key) : null));
    const curYearAgg = getPeriodAggregate(String(targetYear));
    const prevYearAgg = getPeriodAggregate(String(prevYear));

    // 1. Tren Saldo Rekening (Jan–Des + Perubahan Tahun)
    const endCutoff = monthSlots[11].range.endDate;
    const startCutoff = prevYearMeta.endDate;
    const includedAccs = getIncludedAccountsForRange(endCutoff);
    const totalMonthlyBalances = new Array(12).fill(0);
    let totalStartBal = 0;
    let totalLatestBal = 0;
    let lastElapsedIdx = -1;
    monthSlots.forEach((s, idx) => { if (s.isElapsed) lastElapsedIdx = idx; });

    const accountRows = includedAccs.map(acc => {
      const startBal = getAccountBalanceAtDate(acc, startCutoff);
      totalStartBal += startBal;
      const monthly = monthSlots.map((slot, idx) => {
        if (!slot.isElapsed) return null;
        const b = getAccountBalanceAtDate(acc, slot.range.endDate);
        totalMonthlyBalances[idx] += b;
        return b;
      });
      const latestBal = lastElapsedIdx >= 0 ? monthly[lastElapsedIdx] : startBal;
      totalLatestBal += latestBal;
      const delta = calcDeltaStats(latestBal, startBal);
      return {
        id: acc.id,
        name: acc.name,
        type: acc.type || 'Rekening',
        startBal,
        monthly,
        latestBal,
        yearlyDiff: delta.diff,
        yearlyPctText: delta.pctText
      };
    });

    const totalAccDelta = calcDeltaStats(totalLatestBal, totalStartBal);
    const accountBalances = {
      monthLabels: monthSlots.map(s => s.shortLabel),
      lastElapsedIdx,
      lastElapsedLabel: lastElapsedIdx >= 0 ? monthSlots[lastElapsedIdx].shortLabel : 'Des',
      rows: accountRows,
      totalRow: {
        startBal: totalStartBal,
        monthly: monthSlots.map((s, idx) => (s.isElapsed ? totalMonthlyBalances[idx] : null)),
        latestBal: totalLatestBal,
        yearlyDiff: totalAccDelta.diff,
        yearlyPctText: totalAccDelta.pctText
      }
    };

    // 2. Tren Arus Kas Bersih, Savings Rate & Perbandingan Lintas Tahun (YoY)
    const cashflowMonthly = monthSlots.map((slot, idx) => {
      const agg = monthlyAggs[idx];
      if (!agg) {
        return {
          key: slot.key,
          shortLabel: slot.shortLabel,
          fullLabel: slot.fullLabel,
          isElapsed: false,
          inflow: null,
          outflow: null,
          net: null,
          savingsRate: null,
          momNetDiff: null
        };
      }
      const prevAgg = idx > 0 ? monthlyAggs[idx - 1] : null;
      return {
        key: slot.key,
        shortLabel: slot.shortLabel,
        fullLabel: slot.fullLabel,
        isElapsed: true,
        inflow: agg.inflow,
        outflow: agg.outflow,
        net: agg.net,
        savingsRate: agg.savingsRate,
        momNetDiff: prevAgg ? (agg.net - prevAgg.net) : null
      };
    });

    const elapsedCf = cashflowMonthly.filter(c => c.isElapsed && c.net !== null);
    const activeCf = elapsedCf.filter(c => c.inflow > 0 || c.outflow > 0);
    const statPool = activeCf.length > 0 ? activeCf : elapsedCf;
    let peakNet = null;
    let lowNet = null;
    statPool.forEach(c => {
      if (!peakNet || c.net > peakNet.net) peakNet = c;
      if (!lowNet || c.net < lowNet.net) lowNet = c;
    });

    let srTrendText = 'Belum cukup data rasio tabungan';
    const srWindow = statPool.filter(c => c.savingsRate !== null).slice(-3);
    if (srWindow.length >= 2) {
      const first = srWindow[0];
      const last = srWindow[srWindow.length - 1];
      const srDiff = last.savingsRate - first.savingsRate;
      const creep = last.inflow > first.inflow * 1.03 && last.outflow > first.outflow * 1.05 && srDiff < -2;
      const sign = srDiff > 0 ? '+' : '';
      srTrendText = creep
        ? `Waspada lifestyle creep (${sign}${srDiff.toFixed(1)} pp -> ${last.savingsRate.toFixed(1)}%)`
        : `${srDiff >= 1 ? 'Membaik' : (srDiff <= -1 ? 'Melemah' : 'Stabil')} (${sign}${srDiff.toFixed(1)} pp, terkini ${last.savingsRate.toFixed(1)}%)`;
    } else if (srWindow.length === 1) {
      srTrendText = `Savings Rate ${srWindow[0].shortLabel}: ${srWindow[0].savingsRate.toFixed(1)}%`;
    }

    const availableYearsRaw = typeof getAvailableTransactionYears === 'function'
      ? getAvailableTransactionYears(3, paydaySpec)
      : [targetYear - 2, targetYear - 1, targetYear];
    const yearSet = new Set(availableYearsRaw.filter(y => y <= Math.max(targetYear, curYear)));
    yearSet.add(targetYear);
    if (prevYearAgg.txCount > 0) yearSet.add(prevYear);
    const yoyYearsList = Array.from(yearSet).sort((a, b) => a - b);

    const yoyRows = yoyYearsList.map((yr, idx) => {
      const yAgg = yr === targetYear ? curYearAgg : (yr === prevYear ? prevYearAgg : getPeriodAggregate(String(yr)));
      const prevYrAgg = idx > 0 ? (yoyYearsList[idx - 1] === targetYear ? curYearAgg : (yoyYearsList[idx - 1] === prevYear ? prevYearAgg : getPeriodAggregate(String(yoyYearsList[idx - 1])))) : null;
      const inCmp = prevYrAgg ? calcDeltaStats(yAgg.inflow, prevYrAgg.inflow) : null;
      const outCmp = prevYrAgg ? calcDeltaStats(yAgg.outflow, prevYrAgg.outflow) : null;
      return {
        year: yr,
        txCount: yAgg.txCount,
        inflow: yAgg.inflow,
        outflow: yAgg.outflow,
        net: yAgg.net,
        savingsRate: yAgg.savingsRate,
        yoyInflowText: inCmp ? inCmp.pctText : '-',
        yoyOutflowText: outCmp ? outCmp.pctText : '-',
        yoyNetDiff: prevYrAgg ? (yAgg.net - prevYrAgg.net) : null
      };
    });

    const elapsedPeriodDivisor = Math.max(1, typeof getElapsedReportingPeriodsCount === 'function'
      ? getElapsedReportingPeriodsCount(targetYear, paydaySpec)
      : elapsedCf.length || 12);
    const annualProjNet = (curYearAgg.net / elapsedPeriodDivisor) * 12;

    // 3. Tren Kategori Pengeluaran Tahunan & YoY
    const allCatIds = new Set([
      ...Object.keys(curYearAgg.catTotals),
      ...Object.keys(prevYearAgg.catTotals)
    ]);
    const elapsedMonthsDiv = Math.max(1, elapsedCf.length || 12);
    const categoryYearlyRows = [];
    allCatIds.forEach(cid => {
      const curTotal = curYearAgg.catTotals[cid] || 0;
      const prevTotal = prevYearAgg.catTotals[cid] || 0;
      if (curTotal <= 0 && prevTotal <= 0) return;
      const meta = expenseCatMetaMap.get(cid) || { name: 'Lainnya', expenseClassLabel: 'Dinamis' };
      const months = monthlyAggs.map((mAgg, idx) => (monthSlots[idx].isElapsed ? (mAgg?.catTotals[cid] || 0) : null));
      let peakMIdx = -1;
      let peakMVal = 0;
      months.forEach((v, idx) => {
        if (v !== null && v > peakMVal) {
          peakMVal = v;
          peakMIdx = idx;
        }
      });
      const delta = calcDeltaStats(curTotal, prevTotal);
      categoryYearlyRows.push({
        id: cid,
        name: meta.name,
        classLabel: meta.expenseClassLabel,
        months,
        curTotal,
        prevTotal,
        avgMonthly: curTotal / elapsedMonthsDiv,
        peakMonthLabel: peakMIdx >= 0 ? `${monthSlots[peakMIdx].shortLabel}` : '-',
        peakMonthVal: peakMVal,
        yoyDiff: delta.diff,
        yoyPctText: delta.pctText,
        status: delta.status
      });
    });

    if (curYearAgg.adminFee > 0 || prevYearAgg.adminFee > 0) {
      const months = monthlyAggs.map((mAgg, idx) => (monthSlots[idx].isElapsed ? (mAgg?.adminFee || 0) : null));
      let peakMIdx = -1;
      let peakMVal = 0;
      months.forEach((v, idx) => {
        if (v !== null && v > peakMVal) { peakMVal = v; peakMIdx = idx; }
      });
      const delta = calcDeltaStats(curYearAgg.adminFee, prevYearAgg.adminFee);
      categoryYearlyRows.push({
        id: '__admin_fee__',
        name: 'Biaya Admin Transfer',
        classLabel: 'Dinamis',
        months,
        curTotal: curYearAgg.adminFee,
        prevTotal: prevYearAgg.adminFee,
        avgMonthly: curYearAgg.adminFee / elapsedMonthsDiv,
        peakMonthLabel: peakMIdx >= 0 ? `${monthSlots[peakMIdx].shortLabel}` : '-',
        peakMonthVal: peakMVal,
        yoyDiff: delta.diff,
        yoyPctText: delta.pctText,
        status: delta.status
      });
    }

    categoryYearlyRows.sort((a, b) => b.curTotal - a.curTotal || b.prevTotal - a.prevTotal);

    // 4. Tren Klasifikasi Biaya Tahunan & YoY
    const classKeys = [
      { key: 'fixed', label: 'Biaya Tetap (Fixed)' },
      { key: 'periodic', label: 'Biaya Berkala (Periodic)' },
      { key: 'dynamic', label: 'Biaya Dinamis (Dynamic)' }
    ];
    const classMonthly = monthSlots.map((slot, idx) => {
      const mAgg = monthlyAggs[idx];
      if (!mAgg) return { shortLabel: slot.shortLabel, isElapsed: false, fixed: null, periodic: null, dynamic: null, total: null };
      return {
        shortLabel: slot.shortLabel,
        isElapsed: true,
        fixed: mAgg.fixed,
        periodic: mAgg.periodic,
        dynamic: mAgg.dynamic,
        total: mAgg.outflow
      };
    });
    const classYoyRows = classKeys.map(ck => {
      const curV = curYearAgg[ck.key] || 0;
      const prevV = prevYearAgg[ck.key] || 0;
      const delta = calcDeltaStats(curV, prevV);
      const curShare = curYearAgg.outflow > 0 ? (curV / curYearAgg.outflow) * 100 : 0;
      const prevShare = prevYearAgg.outflow > 0 ? (prevV / prevYearAgg.outflow) * 100 : 0;
      return {
        key: ck.key,
        label: ck.label,
        prevTotal: prevV,
        curTotal: curV,
        curShare,
        prevShare,
        yoyDiff: delta.diff,
        yoyPctText: delta.pctText
      };
    });

    // 5. Tren Parameter Kustom Numerik Tahun Terpilih
    const customParamRows = [];
    customSeriesAll.forEach(s => {
      const yearPts = s.points.filter(pt => txInPeriod(pt.date, String(targetYear)));
      if (yearPts.length === 0) return;
      const validVals = yearPts.map(pt => pt.unitCost).filter(v => v !== null && isFinite(v));
      const useQtyFallback = validVals.length === 0;
      const vals = useQtyFallback
        ? yearPts.map(pt => pt.quantity).filter(v => v !== null && isFinite(v))
        : validVals;
      if (vals.length === 0) return;
      const avgV = vals.reduce((a, b) => a + b, 0) / vals.length;
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const firstV = vals[0];
      const latestV = vals[vals.length - 1];
      const delta = vals.length >= 2 ? calcDeltaStats(latestV, firstV) : { pctText: '-' };
      customParamRows.push({
        subName: s.subName,
        paramName: s.paramName,
        unit: s.unit,
        metricType: useQtyFallback ? 'Volume' : 'Biaya/Unit',
        count: yearPts.length,
        avgVal: avgV,
        minVal: minV,
        maxVal: maxV,
        latestVal: latestV,
        latestDate: yearPts[yearPts.length - 1].date,
        deltaPctText: delta.pctText,
        seriesPoints: yearPts.map(pt => ({
          date: pt.date,
          val: useQtyFallback ? pt.quantity : pt.unitCost
        })).filter(p => p.val !== null && isFinite(p.val))
      });
    });

    const yearBundle = {
      isYearLike: true,
      targetYear,
      prevYear,
      periodLabel: analysisData.periodLabel,
      monthLabels: monthSlots.map(s => s.shortLabel),
      curYearAgg,
      prevYearAgg,
      accountBalances,
      cashflow: {
        monthly: cashflowMonthly,
        peakNet,
        lowNet,
        srTrendText,
        annualProjNet,
        elapsedPeriodDivisor,
        yoyRows
      },
      categoryYearly: {
        rows: categoryYearlyRows,
        totalCur: curYearAgg.outflow,
        totalPrev: prevYearAgg.outflow,
        totalDelta: calcDeltaStats(curYearAgg.outflow, prevYearAgg.outflow)
      },
      expenseClasses: {
        monthly: classMonthly,
        yoyRows: classYoyRows,
        totalDelta: calcDeltaStats(curYearAgg.outflow, prevYearAgg.outflow)
      },
      customParams: customParamRows
    };
    attachTrendVisualsAndInsights(yearBundle);
    return yearBundle;
  }

  // ==================== MODE BULANAN (MoM & LAJU HARIAN / ANGGARAN) ====================
  const monthKey = String(filterPrefix || `${curYear}-${curMonth}`).slice(0, 7);
  const [mY, mM] = monthKey.split('-').map(Number);
  const prevDateObj = new Date(mY || curYear, (mM || 1) - 2, 1);
  const prevMonthKey = `${prevDateObj.getFullYear()}-${String(prevDateObj.getMonth() + 1).padStart(2, '0')}`;
  const curRange = getMonthMeta(monthKey);
  const prevRange = getMonthMeta(prevMonthKey);
  const prevPeriodLabel = `${monthNamesID[prevDateObj.getMonth()]} ${prevDateObj.getFullYear()}`;

  const curAgg = getPeriodAggregate(monthKey);
  const prevAgg = getPeriodAggregate(prevMonthKey);

  // 1. Perbandingan Kategori Pengeluaran vs Bulan Lalu (MoM)
  const allMonthCatIds = new Set([
    ...Object.keys(curAgg.catTotals),
    ...Object.keys(prevAgg.catTotals)
  ]);
  const categoryMomRows = [];
  allMonthCatIds.forEach(cid => {
    const curV = curAgg.catTotals[cid] || 0;
    const prevV = prevAgg.catTotals[cid] || 0;
    if (curV <= 0 && prevV <= 0) return;
    const meta = expenseCatMetaMap.get(cid) || { name: 'Lainnya', expenseClassLabel: 'Dinamis' };
    const delta = calcDeltaStats(curV, prevV);
    categoryMomRows.push({
      id: cid,
      name: meta.name,
      classLabel: meta.expenseClassLabel,
      prevVal: prevV,
      curVal: curV,
      diff: delta.diff,
      pctText: delta.pctText,
      status: delta.status
    });
  });

  if (curAgg.adminFee > 0 || prevAgg.adminFee > 0) {
    const delta = calcDeltaStats(curAgg.adminFee, prevAgg.adminFee);
    categoryMomRows.push({
      id: '__admin_fee__',
      name: 'Biaya Admin Transfer',
      classLabel: 'Dinamis',
      prevVal: prevAgg.adminFee,
      curVal: curAgg.adminFee,
      diff: delta.diff,
      pctText: delta.pctText,
      status: delta.status
    });
  }
  categoryMomRows.sort((a, b) => b.curVal - a.curVal || Math.abs(b.diff) - Math.abs(a.diff));
  const categoryMomTotalDelta = calcDeltaStats(curAgg.outflow, prevAgg.outflow);

  // 2. Laju Belanja Harian (7 Hari Terakhir vs Sebelumnya) & Realisasi Anggaran Bulan Ini
  const dailyInfo = typeof getPeriodDailyDates === 'function'
    ? getPeriodDailyDates(monthKey, paydaySpec)
    : (() => {
        const days = [];
        for (let d = 1; d <= (curRange.daysInPeriod || 30); d++) {
          const dStr = `${monthKey}-${String(d).padStart(2, '0')}`;
          days.push({ dateStr: dStr, label: `Tgl ${d}`, isFuture: dStr > todayStr });
        }
        return { days, daysInPeriod: days.length, elapsedDaysCount: days.filter(x => !x.isFuture).length };
      })();

  const dailyTotalsByDate = {};
  reportGlobalEffTxs.forEach(tx => {
    if (!tx || !tx.date || !txInPeriod(tx.date, monthKey)) return;
    const dStr = String(tx.date).slice(0, 10);
    if (tx.type === 'expense') dailyTotalsByDate[dStr] = (dailyTotalsByDate[dStr] || 0) + (parseFloat(tx.amount) || 0);
    else if (tx.type === 'transfer' && (parseFloat(tx.adminFee) || 0) > 0) {
      dailyTotalsByDate[dStr] = (dailyTotalsByDate[dStr] || 0) + (parseFloat(tx.adminFee) || 0);
    }
  });

  const elapsedDayItems = dailyInfo.days.filter(d => !d.isFuture).map(d => ({
    dateStr: d.dateStr,
    label: d.label,
    val: dailyTotalsByDate[d.dateStr] || 0
  }));
  const elapsedDaysCount = Math.max(1, elapsedDayItems.length || dailyInfo.daysInPeriod || 1);
  const daysInPeriod = Math.max(1, dailyInfo.daysInPeriod || 30);
  const activeSpendDaysCount = elapsedDayItems.filter(d => d.val > 0).length;
  const avgPerElapsedDay = curAgg.outflow / elapsedDaysCount;
  const projectedMonthTotal = (elapsedDayItems.length > 0 && elapsedDayItems.length < daysInPeriod)
    ? avgPerElapsedDay * daysInPeriod
    : curAgg.outflow;

  let paceTitle = 'Laju 7 Hari Terakhir vs Sebelumnya';
  let paceValText = '0.0%';
  let paceDetailText = 'Belum cukup hari berjalan untuk membandingkan laju.';
  let recent7Avg = 0;
  let prev7Avg = 0;
  if (elapsedDayItems.length >= 8) {
    const recentSlice = elapsedDayItems.slice(-7);
    const prevSlice = elapsedDayItems.slice(-14, -7);
    recent7Avg = recentSlice.reduce((s, x) => s + x.val, 0) / recentSlice.length;
    prev7Avg = prevSlice.reduce((s, x) => s + x.val, 0) / Math.max(1, prevSlice.length);
    const paceCmp = calcDeltaStats(recent7Avg, prev7Avg);
    paceValText = paceCmp.pctText;
    paceDetailText = `Rata2 7 hr terakhir ${formatCurrency(Math.round(recent7Avg))}/hr vs ${formatCurrency(Math.round(prev7Avg))}/hr (7 hr lalu)`;
  } else if (elapsedDayItems.length >= 2 && typeof getTrendLinearSlope === 'function') {
    paceTitle = `Kemiringan Belanja (${elapsedDayItems.length} Hari Awal)`;
    const vals = elapsedDayItems.map(i => i.val);
    const meanV = vals.reduce((s, v) => s + v, 0) / vals.length;
    const slope = getTrendLinearSlope(vals);
    const pct = meanV > 0 ? ((slope * (vals.length - 1)) / meanV) * 100 : 0;
    paceValText = `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
    paceDetailText = `Rata2 ${formatCurrency(Math.round(meanV))}/hari selama ${elapsedDayItems.length} hari berjalan`;
  }

  const weeklyBlocks = (analysisData.cashflowBlocks || []).map((b, idx, arr) => {
    const prevB = idx > 0 ? arr[idx - 1] : null;
    const wCmp = prevB ? calcDeltaStats(b.total, prevB.total) : null;
    return {
      label: b.label,
      total: b.total,
      pctOfMonth: b.pct,
      deltaVsPrevWeek: prevB ? (b.total - prevB.total) : null,
      pctVsPrevWeekText: wCmp ? wCmp.pctText : '-'
    };
  });

  // Realisasi Anggaran Bulan Terpilih
  const monthBudgets = (typeof budgets !== 'undefined' && budgets && budgets[monthKey]) ? budgets[monthKey] : {};
  const budgetRows = [];
  let totalBudgetLimit = 0;
  let totalBudgetRealized = 0;
  categories.filter(c => c.type === 'expense').forEach(cat => {
    const limit = parseFloat(monthBudgets[cat.id]) || 0;
    if (limit <= 0) return;
    const realized = curAgg.catTotals[cat.id] || 0;
    const remaining = limit - realized;
    const usagePct = (realized / limit) * 100;
    let status = 'Aman';
    if (usagePct > 100) status = 'Melebihi Batas';
    else if (usagePct >= 80) status = 'Waspada';
    totalBudgetLimit += limit;
    totalBudgetRealized += realized;
    budgetRows.push({
      catName: cat.name,
      limit,
      realized,
      remaining,
      usagePct,
      status
    });
  });
  budgetRows.sort((a, b) => b.usagePct - a.usagePct);

  // 3. Tren Klasifikasi Biaya Bulanan vs Bulan Lalu (MoM)
  const classMomRows = [
    { key: 'fixed', label: 'Biaya Tetap (Fixed)' },
    { key: 'periodic', label: 'Biaya Berkala (Periodic)' },
    { key: 'dynamic', label: 'Biaya Dinamis (Dynamic)' }
  ].map(ck => {
    const curV = curAgg[ck.key] || 0;
    const prevV = prevAgg[ck.key] || 0;
    const delta = calcDeltaStats(curV, prevV);
    return {
      label: ck.label,
      prevVal: prevV,
      curVal: curV,
      curShare: curAgg.outflow > 0 ? (curV / curAgg.outflow) * 100 : 0,
      diff: delta.diff,
      pctText: delta.pctText
    };
  });

  // 4. Tren Perubahan Saldo Rekening (Akhir Bulan Lalu vs Bulan Ini)
  const includedMonthAccs = getIncludedAccountsForRange(curRange.endDate);
  let totalPrevAccBal = 0;
  let totalCurAccBal = 0;
  const accountMomRows = includedMonthAccs.map(acc => {
    const prevBal = getAccountBalanceAtDate(acc, prevRange.endDate);
    const curBal = getAccountBalanceAtDate(acc, curRange.endDate);
    totalPrevAccBal += prevBal;
    totalCurAccBal += curBal;
    const delta = calcDeltaStats(curBal, prevBal);
    return {
      name: acc.name,
      type: acc.type || 'Rekening',
      prevBal,
      netDelta: delta.diff,
      curBal,
      pctText: delta.pctText
    };
  });
  const totalAccMomDelta = calcDeltaStats(totalCurAccBal, totalPrevAccBal);

  // 5. Parameter Kustom Numerik Bulan Ini vs Historis
  const monthCustomParams = [];
  customSeriesAll.forEach(s => {
    const mPts = s.points.filter(pt => txInPeriod(pt.date, monthKey));
    if (mPts.length === 0) return;
    const allVals = s.points.map(pt => pt.unitCost).filter(v => v !== null && isFinite(v));
    const mVals = mPts.map(pt => pt.unitCost).filter(v => v !== null && isFinite(v));
    const useQty = mVals.length === 0 || allVals.length === 0;
    const curArr = useQty ? mPts.map(pt => pt.quantity).filter(v => v !== null && isFinite(v)) : mVals;
    const histArr = useQty ? s.points.map(pt => pt.quantity).filter(v => v !== null && isFinite(v)) : allVals;
    if (curArr.length === 0) return;
    const curAvg = curArr.reduce((a, b) => a + b, 0) / curArr.length;
    const histAvg = histArr.length > 0 ? (histArr.reduce((a, b) => a + b, 0) / histArr.length) : curAvg;
    const cmp = calcDeltaStats(curAvg, histAvg);
    monthCustomParams.push({
      subName: s.subName,
      paramName: s.paramName,
      unit: s.unit,
      metricType: useQty ? 'Volume' : 'Biaya/Unit',
      count: mPts.length,
      curAvg,
      histAvg,
      deltaPctText: cmp.pctText
    });
  });

  const monthBundle = {
    isYearLike: false,
    monthKey,
    prevMonthKey,
    periodLabel: analysisData.periodLabel,
    prevPeriodLabel,
    categoryMom: {
      rows: categoryMomRows,
      totalPrev: prevAgg.outflow,
      totalCur: curAgg.outflow,
      totalDiff: categoryMomTotalDelta.diff,
      totalPctText: categoryMomTotalDelta.pctText
    },
    dailyPacing: {
      daysInPeriod,
      elapsedDaysCount: elapsedDayItems.length || elapsedDaysCount,
      activeSpendDaysCount,
      avgPerElapsedDay,
      projectedMonthTotal,
      paceTitle,
      paceValText,
      paceDetailText,
      weeklyBlocks,
      dailySeries: elapsedDayItems
    },
    budgetTracking: {
      rows: budgetRows,
      totalLimit: totalBudgetLimit,
      totalRealized: totalBudgetRealized,
      totalRemaining: totalBudgetLimit - totalBudgetRealized,
      totalUsagePct: totalBudgetLimit > 0 ? (totalBudgetRealized / totalBudgetLimit) * 100 : 0
    },
    classMom: {
      rows: classMomRows,
      totalPrev: prevAgg.outflow,
      totalCur: curAgg.outflow,
      totalDiff: categoryMomTotalDelta.diff,
      totalPctText: categoryMomTotalDelta.pctText
    },
    accountMom: {
      rows: accountMomRows,
      totalRow: {
        prevBal: totalPrevAccBal,
        netDelta: totalAccMomDelta.diff,
        curBal: totalCurAccBal,
        pctText: totalAccMomDelta.pctText
      }
    },
    customParams: monthCustomParams,
    curAgg,
    prevAgg
  };
  attachTrendVisualsAndInsights(monthBundle);
  return monthBundle;
}

function formatCompactChartTick(val, isCurrency = true) {
  const num = Number(val);
  if (!isFinite(num)) return String(val ?? '');
  if (!isCurrency) {
    return num.toLocaleString('id-ID', { maximumFractionDigits: 2 });
  }
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}Rp ${(abs / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })}M`;
  if (abs >= 1e6) return `${sign}Rp ${(abs / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })}Jt`;
  if (abs >= 1e3) return `${sign}Rp ${Math.round(abs / 1e3).toLocaleString('id-ID')}Rb`;
  return `${sign}Rp ${Math.round(abs)}`;
}

function renderExportChartFallback2D(ctx, W, H, spec) {
  const labels = spec.labels || [];
  const datasets = spec.datasets || [];
  const stacked = Boolean(spec.stacked);
  const isCurrency = spec.isCurrency !== false;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Title & Legend
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(String(spec.title || ''), 36, 36);

  let legX = 36;
  const legY = 64;
  ctx.font = 'bold 16px sans-serif';
  datasets.forEach(ds => {
    const color = ds.borderColor || ds.backgroundColor || '#4F46E5';
    const cStr = Array.isArray(color) ? color[0] : color;
    ctx.fillStyle = cStr;
    ctx.fillRect(legX, legY - 12, 18, 12);
    ctx.fillStyle = '#334155';
    const lbl = String(ds.label || '');
    ctx.fillText(lbl, legX + 24, legY);
    legX += ctx.measureText(lbl).width + 48;
  });

  const padL = 104, padR = 28, padT = 84, padB = 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  let minV = 0;
  let maxV = 0;
  if (stacked) {
    for (let i = 0; i < labels.length; i++) {
      let posSum = 0;
      datasets.forEach(ds => {
        const v = Number(ds.data?.[i]);
        if (isFinite(v) && v > 0) posSum += v;
      });
      if (posSum > maxV) maxV = posSum;
    }
  } else {
    datasets.forEach(ds => {
      (ds.data || []).forEach(raw => {
        const v = Number(raw);
        if (!isFinite(v) || raw === null) return;
        if (v > maxV) maxV = v;
        if (v < minV) minV = v;
      });
    });
  }
  if (maxV === minV) maxV = minV + 100;
  const rangeV = (maxV - minV) * 1.12 || 1;
  const yMax = maxV >= 0 ? maxV * 1.1 : maxV;
  const yMin = minV < 0 ? minV * 1.1 : 0;
  const valSpan = Math.max(1, yMax - yMin);
  const toY = (v) => padT + plotH - ((v - yMin) / valSpan) * plotH;

  // Grid & Y ticks
  const steps = 4;
  ctx.font = '15px sans-serif';
  ctx.textAlign = 'right';
  for (let s = 0; s <= steps; s++) {
    const val = yMin + (valSpan * s) / steps;
    const py = toY(val);
    ctx.strokeStyle = Math.abs(val) < 0.01 ? '#94A3B8' : '#E2E8F0';
    ctx.lineWidth = Math.abs(val) < 0.01 ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(padL, py);
    ctx.lineTo(padL + plotW, py);
    ctx.stroke();
    ctx.fillStyle = '#64748B';
    ctx.fillText(formatCompactChartTick(val, isCurrency), padL - 10, py + 5);
  }

  const n = Math.max(1, labels.length);
  const slotW = plotW / n;
  const zeroY = toY(Math.max(yMin, Math.min(yMax, 0)));

  // Draw bars first
  const barDatasets = datasets.filter(d => (d.type || spec.chartType) === 'bar');
  if (barDatasets.length > 0) {
    if (stacked) {
      const bw = Math.min(44, slotW * 0.56);
      for (let i = 0; i < n; i++) {
        let curBase = 0;
        barDatasets.forEach(ds => {
          const raw = ds.data?.[i];
          if (raw === null || raw === undefined) return;
          const v = Number(raw) || 0;
          const yTop = toY(curBase + v);
          const yBot = toY(curBase);
          const c = Array.isArray(ds.backgroundColor) ? ds.backgroundColor[i] : (ds.backgroundColor || '#4F46E5');
          ctx.fillStyle = c;
          ctx.fillRect(padL + i * slotW + (slotW - bw) / 2, yTop, bw, Math.max(1, yBot - yTop));
          curBase += v;
        });
      }
    } else {
      const groupW = Math.min(54, slotW * 0.72);
      const bw = Math.max(4, (groupW - (barDatasets.length - 1) * 3) / barDatasets.length);
      for (let i = 0; i < n; i++) {
        const startX = padL + i * slotW + (slotW - groupW) / 2;
        barDatasets.forEach((ds, bIdx) => {
          const raw = ds.data?.[i];
          if (raw === null || raw === undefined) return;
          const v = Number(raw) || 0;
          const yV = toY(v);
          const topY = Math.min(yV, zeroY);
          const h = Math.max(1, Math.abs(zeroY - yV));
          const c = Array.isArray(ds.backgroundColor) ? ds.backgroundColor[i] : (ds.backgroundColor || '#10B981');
          ctx.fillStyle = c;
          ctx.fillRect(startX + bIdx * (bw + 3), topY, bw, h);
        });
      }
    }
  }

  // Draw lines
  const lineDatasets = datasets.filter(d => (d.type || spec.chartType) === 'line');
  lineDatasets.forEach(ds => {
    const color = ds.borderColor || '#4F46E5';
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = ds.borderWidth || 3;
    if (Array.isArray(ds.borderDash)) ctx.setLineDash(ds.borderDash);
    ctx.beginPath();
    let started = false;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const raw = ds.data?.[i];
      if (raw === null || raw === undefined || !isFinite(Number(raw))) {
        started = false;
        continue;
      }
      const px = padL + i * slotW + slotW / 2;
      const py = toY(Number(raw));
      pts.push([px, py]);
      if (!started) { ctx.moveTo(px, py); started = true; }
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    if ((ds.pointRadius ?? 3) > 0) {
      ctx.fillStyle = color;
      pts.forEach(([px, py]) => {
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  });

  // X labels
  ctx.fillStyle = '#475569';
  ctx.font = '15px sans-serif';
  ctx.textAlign = 'center';
  const stepSkip = n > 16 ? Math.ceil(n / 12) : 1;
  for (let i = 0; i < n; i += stepSkip) {
    const px = padL + i * slotW + slotW / 2;
    const lbl = String(labels[i] || '').slice(0, 14);
    ctx.fillText(lbl, px, padT + plotH + 26);
  }
}

function renderExportTrendChartImage(spec) {
  if (!spec || !Array.isArray(spec.labels) || spec.labels.length === 0) return null;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;

  const width = spec.width || 1360;
  const height = spec.height || 440;
  let canvas;
  let ctx;
  try {
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    if (canvas.style) {
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  } catch (_) {
    return null;
  }
  if (!ctx) return { title: spec.title, caption: spec.caption, width, height, dataUrl: null };

  const isCurrency = spec.isCurrency !== false;
  const stacked = Boolean(spec.stacked);

  if (typeof Chart !== 'undefined') {
    let chartInst = null;
    try {
      const whiteBgPlugin = {
        id: 'finTrackPdfExportWhiteBg',
        beforeDraw(ch) {
          const c = ch.ctx;
          c.save();
          c.fillStyle = '#FFFFFF';
          c.fillRect(0, 0, ch.width, ch.height);
          c.restore();
        }
      };
      chartInst = new Chart(ctx, {
        type: spec.chartType === 'line' ? 'line' : 'bar',
        data: {
          labels: spec.labels,
          datasets: spec.datasets
        },
        options: {
          responsive: false,
          animation: false,
          maintainAspectRatio: false,
          devicePixelRatio: 1,
          layout: { padding: { top: 14, right: 20, bottom: 10, left: 12 } },
          plugins: {
            title: {
              display: Boolean(spec.title),
              text: String(spec.title || ''),
              align: 'start',
              color: '#0F172A',
              font: { size: 21, weight: 'bold', family: 'sans-serif' },
              padding: { bottom: 10 }
            },
            legend: {
              display: true,
              position: 'top',
              align: 'start',
              labels: {
                color: '#334155',
                boxWidth: 16,
                boxHeight: 10,
                padding: 16,
                font: { size: 16, weight: '600', family: 'sans-serif' }
              }
            },
            tooltip: { enabled: false }
          },
          scales: {
            x: {
              stacked,
              grid: { display: false },
              ticks: {
                color: '#475569',
                maxRotation: 0,
                autoSkip: true,
                maxTicksLimit: 14,
                font: { size: 15, family: 'sans-serif' }
              }
            },
            y: {
              stacked,
              beginAtZero: spec.beginAtZero !== false,
              grid: { color: '#E2E8F0' },
              ticks: {
                color: '#64748B',
                maxTicksLimit: 6,
                font: { size: 15, family: 'sans-serif' },
                callback: (v) => formatCompactChartTick(v, isCurrency)
              }
            }
          }
        },
        plugins: [whiteBgPlugin]
      });
      if (typeof chartInst.resize === 'function') chartInst.resize(width, height);
      if (typeof chartInst.update === 'function') chartInst.update('none');
      if (typeof chartInst.draw === 'function') chartInst.draw();
      const dataUrl = canvas.toDataURL('image/png');
      chartInst.destroy();
      return { title: spec.title, caption: spec.caption, width, height, dataUrl };
    } catch (err) {
      if (chartInst) {
        try { chartInst.destroy(); } catch (_) {}
      }
      console.warn('Chart.js offscreen render fallback ke Canvas 2D:', err);
    }
  }

  try {
    renderExportChartFallback2D(ctx, width, height, spec);
    const dataUrl = typeof canvas.toDataURL === 'function' ? canvas.toDataURL('image/png') : null;
    return { title: spec.title, caption: spec.caption, width, height, dataUrl };
  } catch (_) {
    return { title: spec.title, caption: spec.caption, width, height, dataUrl: null };
  }
}

function attachTrendVisualsAndInsights(tb) {
  if (!tb) return;
  const chartPalette = ['#059669', '#2563EB', '#E11D48', '#D97706', '#7C3AED', '#0D9488'];
  const insights = {};
  const charts = {};

  if (tb.isYearLike) {
    // 1. Insight & Chart Arus Kas Bulanan + YoY
    const cf = tb.cashflow;
    const curY = tb.curYearAgg || { inflow: 0, outflow: 0, net: 0, savingsRate: null };
    const prevY = tb.prevYearAgg || { inflow: 0, outflow: 0, net: 0, txCount: 0 };
    const cfInsights = [
      `Sepanjang ${tb.targetYear}, total pemasukan tercatat ${formatCurrency(curY.inflow)} dan pengeluaran ${formatCurrency(curY.outflow)}, menghasilkan arus kas bersih ${formatSignedCurrency(curY.net)} (Savings Rate: ${curY.savingsRate !== null ? curY.savingsRate.toFixed(1) + '%' : '-'}).`
    ];
    if (cf.peakNet && cf.lowNet) {
      cfInsights.push(`Performa terbaik terjadi pada ${cf.peakNet.fullLabel} (${formatSignedCurrency(cf.peakNet.net)}), sedangkan tekanan arus kas terendah pada ${cf.lowNet.fullLabel} (${formatSignedCurrency(cf.lowNet.net)}).`);
    }
    cfInsights.push(`Arah Rasio Tabungan: ${cf.srTrendText}; dengan laju ${cf.elapsedPeriodDivisor}/12 periode berjalan, proyeksi arus kas bersih setahun penuh mencapai ${formatSignedCurrency(Math.round(cf.annualProjNet))}.`);
    if (prevY.txCount > 0) {
      const netDiff = curY.net - prevY.net;
      cfInsights.push(`Dibanding tahun ${tb.prevYear}, total pengeluaran berubah ${tb.categoryYearly.totalDelta.pctText} dan selisih arus kas bersih bergeser ${formatSignedCurrency(netDiff)}.`);
    }
    insights.cashflow = cfInsights;

    charts.cashflowMonthly = renderExportTrendChartImage({
      chartType: 'bar',
      title: `Tren Arus Kas Bulanan (${tb.monthLabels[0]}–${tb.monthLabels[11]} ${tb.targetYear})`,
      caption: 'Batang hijau menampilkan pemasukan, batang merah menampilkan pengeluaran, dan garis ungu menandai arus kas bersih tiap bulan.',
      labels: tb.monthLabels,
      datasets: [
        { type: 'bar', label: 'Pemasukan', data: cf.monthly.map(m => m.inflow === null ? null : Math.round(m.inflow)), backgroundColor: 'rgba(16, 185, 129, 0.82)', borderRadius: 4 },
        { type: 'bar', label: 'Pengeluaran', data: cf.monthly.map(m => m.outflow === null ? null : Math.round(m.outflow)), backgroundColor: 'rgba(244, 63, 94, 0.82)', borderRadius: 4 },
        { type: 'line', label: 'Arus Bersih (Net)', data: cf.monthly.map(m => m.net === null ? null : Math.round(m.net)), borderColor: '#4F46E5', backgroundColor: '#4F46E5', borderWidth: 3.5, tension: 0.25, pointRadius: 4 }
      ]
    });

    if (cf.yoyRows && cf.yoyRows.length >= 2) {
      charts.cashflowYoy = renderExportTrendChartImage({
        chartType: 'bar',
        height: 380,
        title: `Perbandingan Lintas Tahun (YoY): ${cf.yoyRows[0].year}–${cf.yoyRows[cf.yoyRows.length - 1].year}`,
        caption: 'Perbandingan agregat pemasukan, pengeluaran, dan surplus/defisit bersih antar tahun.',
        labels: cf.yoyRows.map(y => String(y.year)),
        datasets: [
          { label: 'Pemasukan', data: cf.yoyRows.map(y => Math.round(y.inflow)), backgroundColor: 'rgba(16, 185, 129, 0.85)', borderRadius: 4 },
          { label: 'Pengeluaran', data: cf.yoyRows.map(y => Math.round(y.outflow)), backgroundColor: 'rgba(244, 63, 94, 0.85)', borderRadius: 4 },
          { label: 'Arus Bersih', data: cf.yoyRows.map(y => Math.round(y.net)), backgroundColor: 'rgba(79, 70, 229, 0.85)', borderRadius: 4 }
        ]
      });
    }

    // 2. Insight & Chart Saldo Rekening
    const ab = tb.accountBalances;
    if (ab.rows.length > 0) {
      const tr = ab.totalRow;
      const sortedGrow = [...ab.rows].sort((a, b) => b.yearlyDiff - a.yearlyDiff);
      const topGrow = sortedGrow[0];
      const topDrop = sortedGrow[sortedGrow.length - 1];
      const accInsights = [
        `Total saldo gabungan seluruh sumber dana bergerak dari ${formatCurrency(tr.startBal)} (awal ${tb.targetYear}) menjadi ${formatCurrency(tr.latestBal)} pada posisi ${ab.lastElapsedLabel} (${formatSignedCurrency(tr.yearlyDiff)} / ${tr.yearlyPctText}).`
      ];
      if (topGrow && topGrow.yearlyDiff > 0) {
        accInsights.push(`Pertumbuhan saldo terbesar dicatat rekening ${topGrow.name} sebesar ${formatSignedCurrency(topGrow.yearlyDiff)} (${topGrow.yearlyPctText}).`);
      }
      if (topDrop && topDrop.yearlyDiff < 0) {
        accInsights.push(`Penurunan saldo terbesar terjadi pada rekening ${topDrop.name} sebesar ${formatSignedCurrency(topDrop.yearlyDiff)} (${topDrop.yearlyPctText}).`);
      }
      insights.accountBalances = accInsights;

      const topAccRows = [...ab.rows].sort((a, b) => Math.abs(b.latestBal) - Math.abs(a.latestBal)).slice(0, 6);
      charts.accountBalances = renderExportTrendChartImage({
        chartType: 'line',
        title: `Pergerakan Saldo Akhir Bulan per Rekening (${tb.targetYear})`,
        caption: 'Menampilkan posisi saldo akhir tiap bulan untuk sumber dana utama sepanjang tahun berjalan.',
        labels: ab.monthLabels,
        beginAtZero: false,
        datasets: topAccRows.map((ar, idx) => ({
          label: ar.name,
          data: ar.monthly.map(v => (v === null ? null : Math.round(v))),
          borderColor: chartPalette[idx % chartPalette.length],
          backgroundColor: chartPalette[idx % chartPalette.length],
          borderWidth: 3,
          tension: 0.25,
          pointRadius: 3.5,
          fill: false
        }))
      });
    } else {
      insights.accountBalances = ['Belum ada rekening aktif dengan riwayat saldo pada periode tahun terpilih.'];
    }

    // 3. Insight & Chart Kategori Pengeluaran Tahunan & YoY
    const cy = tb.categoryYearly;
    if (cy.rows.length > 0) {
      const topCat = cy.rows[0];
      const sharePct = cy.totalCur > 0 ? (topCat.curTotal / cy.totalCur) * 100 : 0;
      const catInsights = [
        `Total pengeluaran kategori tahun ${tb.targetYear} mencapai ${formatCurrency(cy.totalCur)} (${cy.totalDelta.pctText} YoY dibanding ${formatCurrency(cy.totalPrev)} di tahun ${tb.prevYear}).`,
        `Pos belanja terbesar adalah ${topCat.name} senilai ${formatCurrency(topCat.curTotal)} (${sharePct.toFixed(1)}% dari total belanja) dengan puncak di bulan ${topCat.peakMonthLabel} (${formatCurrency(topCat.peakMonthVal)}).`
      ];
      const maxJump = [...cy.rows].filter(r => r.yoyDiff > 0).sort((a, b) => b.yoyDiff - a.yoyDiff)[0];
      const maxSave = [...cy.rows].filter(r => r.yoyDiff < 0).sort((a, b) => a.yoyDiff - b.yoyDiff)[0];
      if (maxJump && cy.totalPrev > 0) {
        catInsights.push(`Kenaikan YoY tertinggi terjadi pada kategori ${maxJump.name} (${formatSignedCurrency(maxJump.yoyDiff)} / ${maxJump.yoyPctText}).`);
      }
      if (maxSave && cy.totalPrev > 0) {
        catInsights.push(`Penghematan YoY terbesar tercatat pada ${maxSave.name} (${formatSignedCurrency(maxSave.yoyDiff)} / ${maxSave.yoyPctText}).`);
      }
      insights.categoryYearly = catInsights;

      const topLineCats = cy.rows.filter(r => r.curTotal > 0).slice(0, 5);
      if (topLineCats.length > 0) {
        charts.categoryMonthly = renderExportTrendChartImage({
          chartType: 'line',
          title: `Tren Bulanan 5 Kategori Pengeluaran Terbesar (${tb.targetYear})`,
          caption: 'Memperlihatkan fluktuasi belanja tiap bulan dan bulan puncak masing-masing kategori utama.',
          labels: tb.monthLabels,
          datasets: topLineCats.map((cr, idx) => ({
            label: cr.name,
            data: cr.months.map(v => (v === null ? null : Math.round(v))),
            borderColor: chartPalette[idx % chartPalette.length],
            backgroundColor: chartPalette[idx % chartPalette.length],
            borderWidth: 3,
            tension: 0.25,
            pointRadius: 3.5,
            fill: false
          }))
        });
      }

      if (cy.totalPrev > 0) {
        const topYoyCats = cy.rows.slice(0, 7);
        charts.categoryYoy = renderExportTrendChartImage({
          chartType: 'bar',
          height: 390,
          title: `Perbandingan Kategori YoY (${tb.prevYear} vs ${tb.targetYear})`,
          caption: 'Membandingkan total pengeluaran kategori utama tahun lalu terhadap tahun berjalan.',
          labels: topYoyCats.map(r => r.name.length > 16 ? r.name.slice(0, 15) + '…' : r.name),
          datasets: [
            { label: `Tahun ${tb.prevYear}`, data: topYoyCats.map(r => Math.round(r.prevTotal)), backgroundColor: 'rgba(148, 163, 184, 0.85)', borderRadius: 4 },
            { label: `Tahun ${tb.targetYear}`, data: topYoyCats.map(r => Math.round(r.curTotal)), backgroundColor: 'rgba(225, 29, 72, 0.85)', borderRadius: 4 }
          ]
        });
      }
    } else {
      insights.categoryYearly = ['Belum ada transaksi pengeluaran berkategori pada dua tahun pembanding ini.'];
    }

    // 4. Insight & Chart Klasifikasi Biaya
    const ec = tb.expenseClasses;
    const fixedR = ec.yoyRows[0] || { curTotal: 0, curShare: 0, yoyPctText: '0.0%' };
    const perR = ec.yoyRows[1] || { curTotal: 0, curShare: 0, yoyPctText: '0.0%' };
    const dynR = ec.yoyRows[2] || { curTotal: 0, curShare: 0, yoyPctText: '0.0%' };
    const mandatoryPct = fixedR.curShare + perR.curShare;
    insights.expenseClasses = [
      `Struktur pengeluaran tahun ${tb.targetYear} didominasi biaya Dinamis (${dynR.curShare.toFixed(1)}%), diikuti Tetap (${fixedR.curShare.toFixed(1)}%) dan Berkala (${perR.curShare.toFixed(1)}%).`,
      `Total komitmen wajib (Tetap + Berkala) sebesar ${mandatoryPct.toFixed(1)}% dari pengeluaran (${mandatoryPct <= 60 ? 'masih dalam batas fleksibel yang sehat' : 'cukup tinggi, perlu menjaga ruang likuiditas'}).`,
      `Perubahan YoY dibanding ${tb.prevYear}: Tetap ${fixedR.yoyPctText}, Berkala ${perR.yoyPctText}, dan Dinamis ${dynR.yoyPctText}.`
    ];

    charts.expenseClasses = renderExportTrendChartImage({
      chartType: 'bar',
      stacked: true,
      title: `Komposisi Klasifikasi Biaya per Bulan (${tb.targetYear})`,
      caption: 'Grafik batang bertumpuk memperlihatkan proporsi Biaya Tetap, Berkala, dan Dinamis setiap bulan.',
      labels: tb.monthLabels,
      datasets: [
        { label: 'Tetap (Fixed)', data: ec.monthly.map(m => m.fixed === null ? null : Math.round(m.fixed)), backgroundColor: '#4F46E5' },
        { label: 'Berkala (Periodic)', data: ec.monthly.map(m => m.periodic === null ? null : Math.round(m.periodic)), backgroundColor: '#F59E0B' },
        { label: 'Dinamis (Dynamic)', data: ec.monthly.map(m => m.dynamic === null ? null : Math.round(m.dynamic)), backgroundColor: '#F43F5E' }
      ]
    });

    // 5. Parameter Kustom (jika ada)
    if (tb.customParams && tb.customParams.length > 0) {
      const topCp = tb.customParams[0];
      insights.customParams = tb.customParams.slice(0, 3).map(cp =>
        `${cp.subName} (${cp.paramName}): rata-rata ${cp.metricType === 'Biaya/Unit' ? formatCurrency(Math.round(cp.avgVal)) : cp.avgVal.toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' ' + cp.unit} dari ${cp.count} catatan (${cp.deltaPctText} dari awal ke catatan terakhir).`
      );
      if (topCp.seriesPoints && topCp.seriesPoints.length >= 2) {
        charts.customParams = renderExportTrendChartImage({
          chartType: 'line',
          height: 380,
          isCurrency: topCp.metricType === 'Biaya/Unit',
          beginAtZero: false,
          title: `Tren ${topCp.subName} — ${topCp.paramName} (${topCp.metricType})`,
          caption: `Pergerakan nilai ${topCp.metricType.toLowerCase()} sepanjang ${tb.targetYear} (${topCp.count} transaksi tercatat).`,
          labels: topCp.seriesPoints.map(p => p.date.slice(5)),
          datasets: [{
            label: `${topCp.paramName} (${topCp.metricType === 'Biaya/Unit' ? 'Rp' : topCp.unit})`,
            data: topCp.seriesPoints.map(p => Math.round(p.val * 100) / 100),
            borderColor: '#D97706',
            backgroundColor: '#D97706',
            borderWidth: 3,
            tension: 0.2,
            pointRadius: 4,
            fill: false
          }]
        });
      }
    }

    tb.insights = insights;
    tb.charts = charts;
    return;
  }

  // ==================== BULANAN: CHARTS & INSIGHTS ====================
  const dp = tb.dailyPacing;
  const peakWeek = [...(dp.weeklyBlocks || [])].sort((a, b) => b.total - a.total)[0];
  insights.dailyPacing = [
    `${dp.paceTitle}: ${dp.paceValText} (${dp.paceDetailText}).`,
    `Rata-rata pengeluaran harian berjalan sebesar ${formatCurrency(Math.round(dp.avgPerElapsedDay))}/hari (${dp.activeSpendDaysCount} hari bertransaksi dari ${dp.elapsedDaysCount} hari berjalan), dengan proyeksi akhir periode ${formatCurrency(Math.round(dp.projectedMonthTotal))}.`,
    peakWeek ? `Blok minggu terpadat adalah ${peakWeek.label} senilai ${formatCurrency(peakWeek.total)} (${peakWeek.pctOfMonth.toFixed(1)}% dari total pengeluaran bulan ini).` : 'Belum ada distribusi pengeluaran mingguan pada bulan ini.'
  ];

  if (dp.dailySeries && dp.dailySeries.length > 0) {
    const avgRound = Math.round(dp.avgPerElapsedDay);
    charts.dailyPacing = renderExportTrendChartImage({
      chartType: 'bar',
      title: `Tren Laju Pengeluaran Harian (${tb.periodLabel})`,
      caption: 'Batang merah menandai hari belanja di atas 1,5x rata-rata harian; garis putus-putus jingga adalah rata-rata harian berjalan.',
      labels: dp.dailySeries.map(d => d.label.replace(/^Tgl\s+/i, '')),
      datasets: [
        {
          type: 'bar',
          label: 'Pengeluaran Harian',
          data: dp.dailySeries.map(d => Math.round(d.val)),
          backgroundColor: dp.dailySeries.map(d => (avgRound > 0 && d.val > avgRound * 1.5 ? 'rgba(225, 29, 72, 0.85)' : 'rgba(16, 185, 129, 0.82)')),
          borderRadius: 3
        },
        {
          type: 'line',
          label: `Rata2/Hari (${formatCompactChartTick(avgRound, true)})`,
          data: dp.dailySeries.map(() => avgRound),
          borderColor: '#D97706',
          backgroundColor: '#D97706',
          borderWidth: 2.5,
          borderDash: [8, 5],
          pointRadius: 0
        }
      ]
    });
  }

  const bt = tb.budgetTracking;
  if (bt.rows.length > 0) {
    const overList = bt.rows.filter(r => r.usagePct > 100);
    const warnList = bt.rows.filter(r => r.usagePct >= 80 && r.usagePct <= 100);
    const safeList = bt.rows.filter(r => r.usagePct < 80);
    insights.budgetTracking = [
      `Total realisasi anggaran kategori mencapai ${formatCurrency(bt.totalRealized)} dari batas ${formatCurrency(bt.totalLimit)} (serapan ${bt.totalUsagePct.toFixed(1)}%, sisa ${formatSignedCurrency(bt.totalRemaining)}).`,
      `Status kategori: ${safeList.length} Aman, ${warnList.length} Waspada (>=80%), dan ${overList.length} Melebihi Batas.${overList.length > 0 ? ` Kategori paling melampaui batas: ${overList[0].catName} (${overList[0].usagePct.toFixed(1)}%).` : ''}`
    ];

    const topBudgets = bt.rows.slice(0, 8);
    charts.budgetTracking = renderExportTrendChartImage({
      chartType: 'bar',
      height: 380,
      title: `Realisasi vs Batas Anggaran Kategori (${tb.periodLabel})`,
      caption: 'Membandingkan pagu anggaran dengan realisasi belanja aktual tiap kategori.',
      labels: topBudgets.map(b => b.catName.length > 16 ? b.catName.slice(0, 15) + '…' : b.catName),
      datasets: [
        { label: 'Batas Anggaran', data: topBudgets.map(b => Math.round(b.limit)), backgroundColor: 'rgba(148, 163, 184, 0.8)', borderRadius: 4 },
        {
          label: 'Realisasi',
          data: topBudgets.map(b => Math.round(b.realized)),
          backgroundColor: topBudgets.map(b => (b.usagePct > 100 ? 'rgba(225, 29, 72, 0.88)' : (b.usagePct >= 80 ? 'rgba(217, 119, 6, 0.88)' : 'rgba(5, 150, 105, 0.88)'))),
          borderRadius: 4
        }
      ]
    });
  }

  // 2. Category MoM
  const cm = tb.categoryMom;
  if (cm.rows.length > 0) {
    const catMomInsights = [
      `Total pengeluaran bulan ${tb.periodLabel} tercatat ${formatCurrency(cm.totalCur)} dibanding ${formatCurrency(cm.totalPrev)} pada ${tb.prevPeriodLabel} (selisih MoM: ${formatSignedCurrency(cm.totalDiff)} / ${cm.totalPctText}).`
    ];
    const biggestRise = [...cm.rows].filter(r => r.diff > 0).sort((a, b) => b.diff - a.diff)[0];
    const biggestDrop = [...cm.rows].filter(r => r.diff < 0).sort((a, b) => a.diff - b.diff)[0];
    if (biggestRise) {
      catMomInsights.push(`Kenaikan MoM terbesar terjadi pada ${biggestRise.name} (+${formatCurrency(biggestRise.diff)} / ${biggestRise.pctText}).`);
    }
    if (biggestDrop) {
      catMomInsights.push(`Penghematan MoM terbesar pada ${biggestDrop.name} (${formatSignedCurrency(biggestDrop.diff)} / ${biggestDrop.pctText}).`);
    }
    insights.categoryMom = catMomInsights;

    const topMomCats = cm.rows.slice(0, 8);
    charts.categoryMom = renderExportTrendChartImage({
      chartType: 'bar',
      height: 410,
      title: `Perbandingan Kategori Pengeluaran: ${tb.prevPeriodLabel} vs ${tb.periodLabel}`,
      caption: 'Batang abu menunjukkan bulan sebelumnya dan batang merah menunjukkan bulan laporan.',
      labels: topMomCats.map(r => r.name.length > 16 ? r.name.slice(0, 15) + '…' : r.name),
      datasets: [
        { label: tb.prevPeriodLabel, data: topMomCats.map(r => Math.round(r.prevVal)), backgroundColor: 'rgba(148, 163, 184, 0.85)', borderRadius: 4 },
        { label: tb.periodLabel, data: topMomCats.map(r => Math.round(r.curVal)), backgroundColor: 'rgba(225, 29, 72, 0.85)', borderRadius: 4 }
      ]
    });
  } else {
    insights.categoryMom = ['Belum ada pengeluaran kategori pada dua bulan pembanding ini.'];
  }

  // 3. Class MoM
  const clm = tb.classMom;
  const fM = clm.rows[0] || { curShare: 0, diff: 0, pctText: '0%' };
  const pM = clm.rows[1] || { curShare: 0, diff: 0, pctText: '0%' };
  const dM = clm.rows[2] || { curShare: 0, diff: 0, pctText: '0%' };
  const topShiftCls = [...clm.rows].sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0];
  insights.classMom = [
    `Komposisi bulan ${tb.periodLabel}: Biaya Tetap ${fM.curShare.toFixed(1)}%, Berkala ${pM.curShare.toFixed(1)}%, dan Dinamis ${dM.curShare.toFixed(1)}%.`,
    topShiftCls ? `Pergeseran terbesar vs ${tb.prevPeriodLabel} berada di ${topShiftCls.label} sebesar ${formatSignedCurrency(topShiftCls.diff)} (${topShiftCls.pctText}).` : ''
  ].filter(Boolean);

  charts.classMom = renderExportTrendChartImage({
    chartType: 'bar',
    height: 360,
    title: `Tren Klasifikasi Biaya (MoM): ${tb.prevPeriodLabel} vs ${tb.periodLabel}`,
    caption: 'Membandingkan perubahan beban Tetap, Berkala, dan Dinamis terhadap bulan lalu.',
    labels: clm.rows.map(c => c.label.replace(/\s*\([^)]*\)/, '')),
    datasets: [
      { label: tb.prevPeriodLabel, data: clm.rows.map(c => Math.round(c.prevVal)), backgroundColor: 'rgba(148, 163, 184, 0.85)', borderRadius: 4 },
      { label: tb.periodLabel, data: clm.rows.map(c => Math.round(c.curVal)), backgroundColor: 'rgba(79, 70, 229, 0.85)', borderRadius: 4 }
    ]
  });

  // 4. Account MoM
  const am = tb.accountMom;
  if (am.rows.length > 0) {
    const atr = am.totalRow;
    const sortedAcc = [...am.rows].sort((a, b) => b.netDelta - a.netDelta);
    const accGrow = sortedAcc[0];
    const accDrop = sortedAcc[sortedAcc.length - 1];
    const amInsights = [
      `Total saldo likuid bergerak dari ${formatCurrency(atr.prevBal)} (akhir ${tb.prevPeriodLabel}) menjadi ${formatCurrency(atr.curBal)} pada akhir ${tb.periodLabel} (${formatSignedCurrency(atr.netDelta)} / ${atr.pctText}).`
    ];
    if (accGrow && accGrow.netDelta > 0) {
      amInsights.push(`Akumulasi dana positif terbesar pada ${accGrow.name} (+${formatCurrency(accGrow.netDelta)}).`);
    }
    if (accDrop && accDrop.netDelta < 0) {
      amInsights.push(`Arus keluar bersih terbesar tercatat pada ${accDrop.name} (${formatSignedCurrency(accDrop.netDelta)}).`);
    }
    insights.accountMom = amInsights;

    const topMomAccs = [...am.rows].sort((a, b) => Math.abs(b.curBal) - Math.abs(a.curBal)).slice(0, 8);
    charts.accountMom = renderExportTrendChartImage({
      chartType: 'bar',
      height: 380,
      title: `Perubahan Posisi Saldo Rekening (MoM)`,
      caption: `Saldo akhir ${tb.prevPeriodLabel} dibandingkan posisi akhir ${tb.periodLabel} per sumber dana.`,
      labels: topMomAccs.map(a => a.name.length > 16 ? a.name.slice(0, 15) + '…' : a.name),
      datasets: [
        { label: `Akhir ${tb.prevPeriodLabel}`, data: topMomAccs.map(a => Math.round(a.prevBal)), backgroundColor: 'rgba(148, 163, 184, 0.85)', borderRadius: 4 },
        { label: `Akhir ${tb.periodLabel}`, data: topMomAccs.map(a => Math.round(a.curBal)), backgroundColor: 'rgba(37, 99, 235, 0.88)', borderRadius: 4 }
      ]
    });
  } else {
    insights.accountMom = ['Belum ada rekening aktif untuk dibandingkan pada periode ini.'];
  }

  // 5. Custom Params (jika ada)
  if (tb.customParams && tb.customParams.length > 0) {
    insights.customParams = tb.customParams.slice(0, 3).map(cp =>
      `${cp.subName} (${cp.paramName}): rata-rata bulan ini ${cp.metricType === 'Biaya/Unit' ? formatCurrency(Math.round(cp.curAvg)) : cp.curAvg.toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' ' + cp.unit} dibanding rata-rata historis ${cp.metricType === 'Biaya/Unit' ? formatCurrency(Math.round(cp.histAvg)) : cp.histAvg.toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' ' + cp.unit} (${cp.deltaPctText}).`
    );
    const sameType = tb.customParams.filter(p => p.metricType === tb.customParams[0].metricType).slice(0, 6);
    charts.customParams = renderExportTrendChartImage({
      chartType: 'bar',
      height: 360,
      isCurrency: sameType[0].metricType === 'Biaya/Unit',
      title: `Parameter Kustom: Bulan Ini vs Rata-Rata Historis (${sameType[0].metricType})`,
      caption: 'Membandingkan efisiensi biaya per unit atau volume bulan ini terhadap rata-rata historis.',
      labels: sameType.map(p => `${p.subName} (${p.paramName})`.slice(0, 18)),
      datasets: [
        { label: 'Rata2 Historis', data: sameType.map(p => Math.round(p.histAvg * 100) / 100), backgroundColor: 'rgba(148, 163, 184, 0.85)', borderRadius: 4 },
        { label: 'Bulan Ini', data: sameType.map(p => Math.round(p.curAvg * 100) / 100), backgroundColor: 'rgba(217, 119, 6, 0.88)', borderRadius: 4 }
      ]
    });
  }

  tb.insights = insights;
  tb.charts = charts;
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

function appendTrendSheetsToAnalysisExcel(addStyledAnalysisSheet, tb) {
  if (!tb) return;

  const fmtUnitNumber = (val, metricType, unit) => {
    if (val === null || val === undefined || isNaN(val)) return '-';
    if (metricType === 'Biaya/Unit') return formatCurrency(Math.round(val));
    return `${Number(val).toLocaleString('id-ID', { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`;
  };

  // ==================== SHEET: ANALISA TREN (RINGKASAN & PERBANDINGAN) ====================
  const tAoa = [
    [`ANALISA TREN ${tb.isYearLike ? 'TAHUNAN & YOY' : 'BULANAN & MOM'} — ${tb.periodLabel}`, '', '', '', '', '']
  ];
  const tMerges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }];
  const tBannerRows = new Set([0]);
  const tHeaderRows = new Set();
  const tSummaryRows = new Set();
  const tRowBannerFills = { 0: '3730A3' };
  const tRowHeaderFills = {};
  const tRightCells = new Set();
  const tCenterCells = new Set();
  const tSignedCells = new Set();

  const markCell = (r, c, { right = false, center = false, signed = false } = {}) => {
    const key = `${r},${c}`;
    if (right) tRightCells.add(key);
    if (center) tCenterCells.add(key);
    if (signed) tSignedCells.add(key);
  };

  const pushExcelInsightRows = (lines) => {
    const list = (Array.isArray(lines) ? lines : []).map(l => String(l || '').trim()).filter(Boolean);
    if (list.length === 0) return;
    list.forEach((line, idx) => {
      const rIdx = tAoa.length;
      tAoa.push([idx === 0 ? 'Analisa Tren' : '', `• ${line}`, '', '', '', '']);
      tMerges.push({ s: { r: rIdx, c: 1 }, e: { r: rIdx, c: 5 } });
      markCell(rIdx, 0, { center: idx === 0 });
    });
  };
  const tInsights = tb.insights || {};

  if (tb.isYearLike) {
    // 1. Tren Arus Kas Bersih & Savings Rate (+ YoY)
    tAoa.push([]);
    const cfBan = tAoa.length;
    tAoa.push([`1. TREN ARUS KAS BERSIH, SAVINGS RATE & YOY (${tb.targetYear})`, '', '', '', '', '']);
    tMerges.push({ s: { r: cfBan, c: 0 }, e: { r: cfBan, c: 5 } });
    tBannerRows.add(cfBan);
    tRowBannerFills[cfBan] = '065F46';
    pushExcelInsightRows(tInsights.cashflow);

    const hiHdr = tAoa.length;
    tAoa.push(['Indikator Arus Kas Tahun Ini', 'Periode / Nilai', 'Keterangan', '', '', '']);
    tMerges.push({ s: { r: hiHdr, c: 2 }, e: { r: hiHdr, c: 5 } });
    tHeaderRows.add(hiHdr);
    tRowHeaderFills[hiHdr] = '059669';

    const pushHiRow = (lbl, val, note) => {
      const idx = tAoa.length;
      tAoa.push([lbl, val, note, '', '', '']);
      tMerges.push({ s: { r: idx, c: 2 }, e: { r: idx, c: 5 } });
      markCell(idx, 1, { right: typeof val === 'number', signed: typeof val === 'number' });
    };
    pushHiRow(
      'Surplus Tertinggi (Peak Net)',
      tb.cashflow.peakNet ? tb.cashflow.peakNet.net : 0,
      tb.cashflow.peakNet ? `${tb.cashflow.peakNet.fullLabel} (${tb.cashflow.peakNet.savingsRate !== null ? tb.cashflow.peakNet.savingsRate.toFixed(1) + '% SR' : '-'})` : 'Belum ada data'
    );
    pushHiRow(
      'Arus Kas Terendah (Low Net)',
      tb.cashflow.lowNet ? tb.cashflow.lowNet.net : 0,
      tb.cashflow.lowNet ? `${tb.cashflow.lowNet.fullLabel} (${tb.cashflow.lowNet.savingsRate !== null ? tb.cashflow.lowNet.savingsRate.toFixed(1) + '% SR' : '-'})` : 'Belum ada data'
    );
    pushHiRow('Tren Rasio Tabungan (3 Bln Aktif)', tb.cashflow.srTrendText, 'Deteksi konsistensi tabungan & lifestyle creep');
    pushHiRow('Proyeksi Net Akhir Tahun', Math.round(tb.cashflow.annualProjNet), `Estimasi run-rate berdasarkan ${tb.cashflow.elapsedPeriodDivisor}/12 periode berjalan`);

    // 1B. Tabel Perbandingan Lintas Tahun (YoY)
    tAoa.push([]);
    const yoyHdr = tAoa.length;
    tAoa.push(['Tahun', 'Pemasukan (IDR)', 'Pengeluaran (IDR)', 'Arus Kas Bersih (IDR)', 'Savings Rate', 'YoY Keluar / Net']);
    tHeaderRows.add(yoyHdr);
    tRowHeaderFills[yoyHdr] = '0F766E';
    tb.cashflow.yoyRows.forEach(yr => {
      const rIdx = tAoa.length;
      const yoyDesc = yr.yoyNetDiff === null
        ? 'Tahun dasar'
        : `${yr.yoyOutflowText} (Net: ${formatSignedCurrency(yr.yoyNetDiff)})`;
      tAoa.push([
        String(yr.year),
        Math.round(yr.inflow),
        Math.round(yr.outflow),
        Math.round(yr.net),
        yr.savingsRate !== null ? `${yr.savingsRate.toFixed(1)}%` : '-',
        yoyDesc
      ]);
      markCell(rIdx, 0, { center: true });
      markCell(rIdx, 1, { right: true });
      markCell(rIdx, 2, { right: true });
      markCell(rIdx, 3, { right: true, signed: true });
      markCell(rIdx, 4, { right: true });
    });

    // 2. Ringkasan Tren Saldo Sumber Dana / Rekening (Awal Tahun, Tengah/Q2, Akhir Periode)
    tAoa.push([]);
    const accBan = tAoa.length;
    tAoa.push([`2. TREN SALDO SUMBER DANA (${tb.targetYear}) — Detail 12 Bulan di Sheet Matriks`, '', '', '', '', '']);
    tMerges.push({ s: { r: accBan, c: 0 }, e: { r: accBan, c: 5 } });
    tBannerRows.add(accBan);
    tRowBannerFills[accBan] = '1E3A8A';
    pushExcelInsightRows(tInsights.accountBalances);

    const accHdr = tAoa.length;
    tAoa.push(['Nama Rekening', 'Jenis', `Awal ${tb.targetYear} (IDR)`, `Saldo (${tb.accountBalances.lastElapsedLabel}) (IDR)`, 'Perubahan Tahun (IDR)', 'Perubahan (%)']);
    tHeaderRows.add(accHdr);
    tRowHeaderFills[accHdr] = '2563EB';
    if (tb.accountBalances.rows.length > 0) {
      tb.accountBalances.rows.forEach(ar => {
        const rIdx = tAoa.length;
        tAoa.push([ar.name, ar.type, Math.round(ar.startBal), Math.round(ar.latestBal), Math.round(ar.yearlyDiff), ar.yearlyPctText]);
        markCell(rIdx, 1, { center: true });
        markCell(rIdx, 2, { right: true });
        markCell(rIdx, 3, { right: true });
        markCell(rIdx, 4, { right: true, signed: true });
        markCell(rIdx, 5, { right: true });
      });
      const accTotIdx = tAoa.length;
      const tr = tb.accountBalances.totalRow;
      tAoa.push(['TOTAL SELURUH REKENING', '-', Math.round(tr.startBal), Math.round(tr.latestBal), Math.round(tr.yearlyDiff), tr.yearlyPctText]);
      tSummaryRows.add(accTotIdx);
      markCell(accTotIdx, 1, { center: true });
      markCell(accTotIdx, 2, { right: true });
      markCell(accTotIdx, 3, { right: true });
      markCell(accTotIdx, 4, { right: true, signed: true });
      markCell(accTotIdx, 5, { right: true });
    } else {
      tAoa.push(['Belum ada rekening aktif', '-', 0, 0, 0, '-']);
    }

    // 3. Tren Kategori Pengeluaran Tahunan & YoY
    tAoa.push([]);
    const catBan = tAoa.length;
    tAoa.push([`3. TREN KATEGORI PENGELUARAN TAHUNAN & YOY (${tb.targetYear} vs ${tb.prevYear})`, '', '', '', '', '']);
    tMerges.push({ s: { r: catBan, c: 0 }, e: { r: catBan, c: 5 } });
    tBannerRows.add(catBan);
    tRowBannerFills[catBan] = '9F1239';
    pushExcelInsightRows(tInsights.categoryYearly);

    const catHdr = tAoa.length;
    tAoa.push(['Kategori Pengeluaran', 'Klasifikasi', `Tahun ${tb.prevYear} (IDR)`, `Tahun ${tb.targetYear} (IDR)`, 'Selisih YoY (IDR)', 'YoY (%) / Puncak']);
    tHeaderRows.add(catHdr);
    tRowHeaderFills[catHdr] = 'E11D48';
    if (tb.categoryYearly.rows.length > 0) {
      tb.categoryYearly.rows.forEach(cr => {
        const rIdx = tAoa.length;
        const peakNote = cr.peakMonthVal > 0 ? `${cr.yoyPctText} (Puncak: ${cr.peakMonthLabel})` : cr.yoyPctText;
        tAoa.push([cr.name, cr.classLabel, Math.round(cr.prevTotal), Math.round(cr.curTotal), Math.round(cr.yoyDiff), peakNote]);
        markCell(rIdx, 1, { center: true });
        markCell(rIdx, 2, { right: true });
        markCell(rIdx, 3, { right: true });
        markCell(rIdx, 4, { right: true, signed: true });
        markCell(rIdx, 5, { right: true });
      });
      const catTotIdx = tAoa.length;
      tAoa.push(['TOTAL PENGELUARAN KATEGORI', '-', Math.round(tb.categoryYearly.totalPrev), Math.round(tb.categoryYearly.totalCur), Math.round(tb.categoryYearly.totalDelta.diff), tb.categoryYearly.totalDelta.pctText]);
      tSummaryRows.add(catTotIdx);
      markCell(catTotIdx, 1, { center: true });
      markCell(catTotIdx, 2, { right: true });
      markCell(catTotIdx, 3, { right: true });
      markCell(catTotIdx, 4, { right: true, signed: true });
      markCell(catTotIdx, 5, { right: true });
    } else {
      tAoa.push(['Belum ada data pengeluaran kategori', '-', 0, 0, 0, '-']);
    }

    // 4. Tren Klasifikasi Biaya & YoY
    tAoa.push([]);
    const clsBan = tAoa.length;
    tAoa.push([`4. TREN KLASIFIKASI BIAYA & PERBANDINGAN YOY (${tb.targetYear} vs ${tb.prevYear})`, '', '', '', '', '']);
    tMerges.push({ s: { r: clsBan, c: 0 }, e: { r: clsBan, c: 5 } });
    tBannerRows.add(clsBan);
    tRowBannerFills[clsBan] = '3730A3';
    pushExcelInsightRows(tInsights.expenseClasses);

    const clsHdr = tAoa.length;
    tAoa.push(['Klasifikasi Biaya', 'Porsi Tahun Ini', `Tahun ${tb.prevYear} (IDR)`, `Tahun ${tb.targetYear} (IDR)`, 'Selisih YoY (IDR)', 'Perubahan YoY (%)']);
    tHeaderRows.add(clsHdr);
    tRowHeaderFills[clsHdr] = '4F46E5';
    tb.expenseClasses.yoyRows.forEach(cl => {
      const rIdx = tAoa.length;
      tAoa.push([cl.label, `${cl.curShare.toFixed(1)}%`, Math.round(cl.prevTotal), Math.round(cl.curTotal), Math.round(cl.yoyDiff), cl.yoyPctText]);
      markCell(rIdx, 1, { right: true });
      markCell(rIdx, 2, { right: true });
      markCell(rIdx, 3, { right: true });
      markCell(rIdx, 4, { right: true, signed: true });
      markCell(rIdx, 5, { right: true });
    });

    // 5. Tren Parameter Kustom Numerik (jika tersedia)
    if (tb.customParams && tb.customParams.length > 0) {
      tAoa.push([]);
      const cpBan = tAoa.length;
      tAoa.push([`5. TREN PARAMETER KUSTOM NUMERIK (${tb.targetYear})`, '', '', '', '', '']);
      tMerges.push({ s: { r: cpBan, c: 0 }, e: { r: cpBan, c: 5 } });
      tBannerRows.add(cpBan);
      tRowBannerFills[cpBan] = '92400E';
      pushExcelInsightRows(tInsights.customParams);

      const cpHdr = tAoa.length;
      tAoa.push(['Subkategori — Parameter', 'Metrik / Jml', 'Rata-Rata', 'Terendah – Tertinggi', 'Nilai Terbaru', 'Tren Awal -> Akhir']);
      tHeaderRows.add(cpHdr);
      tRowHeaderFills[cpHdr] = 'D97706';
      tb.customParams.forEach(cp => {
        const rIdx = tAoa.length;
        tAoa.push([
          `${cp.subName} — ${cp.paramName}`,
          `${cp.metricType} (${cp.count}x)`,
          fmtUnitNumber(cp.avgVal, cp.metricType, cp.unit),
          `${fmtUnitNumber(cp.minVal, cp.metricType, cp.unit)} – ${fmtUnitNumber(cp.maxVal, cp.metricType, cp.unit)}`,
          `${fmtUnitNumber(cp.latestVal, cp.metricType, cp.unit)} (${cp.latestDate})`,
          cp.deltaPctText
        ]);
        markCell(rIdx, 1, { center: true });
        markCell(rIdx, 2, { right: true });
        markCell(rIdx, 5, { right: true });
      });
    }

    addStyledAnalysisSheet('Analisa Tren', tAoa, {
      merges: tMerges,
      bannerRows: tBannerRows,
      headerRows: tHeaderRows,
      summaryRows: tSummaryRows,
      rowBannerFills: tRowBannerFills,
      rowHeaderFills: tRowHeaderFills,
      headerFill: '4F46E5',
      bannerFill: '3730A3',
      rightCols: (r, c) => tRightCells.has(`${r},${c}`),
      currencyCols: (r, c) => tRightCells.has(`${r},${c}`),
      centerCols: (r, c) => tCenterCells.has(`${r},${c}`),
      signedCols: (r, c) => tSignedCells.has(`${r},${c}`),
      colCount: 6,
      minColWidths: { 0: 30, 1: 18, 2: 20, 3: 20, 4: 20, 5: 24 }
    });

    // ==================== SHEET: MATRIKS TREN 12 BULAN (JAN-DES) ====================
    const mAoa = [
      [`MATRIKS TREN 12 BULAN (${tb.monthLabels.join(' – ')}) — Tahun ${tb.targetYear}`, ...new Array(13).fill('')]
    ];
    const mMerges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 13 } }];
    const mBannerRows = new Set([0]);
    const mHeaderRows = new Set();
    const mSummaryRows = new Set();
    const mRowBannerFills = { 0: '1E3A8A' };
    const mRowHeaderFills = {};

    const toMatCell = (val) => (val === null || val === undefined ? '-' : Math.round(val));

    // A. Matriks Saldo Akhir Bulan Rekening (Jan–Des)
    mAoa.push([]);
    const mbBan = mAoa.length;
    mAoa.push([`A. MATRIKS TREN SALDO REKENING PER BULAN (${tb.targetYear})`, ...new Array(13).fill('')]);
    mMerges.push({ s: { r: mbBan, c: 0 }, e: { r: mbBan, c: 13 } });
    mBannerRows.add(mbBan);
    mRowBannerFills[mbBan] = '065F46';

    const mbHdr = mAoa.length;
    mAoa.push(['Sumber Dana / Rekening', ...tb.monthLabels, `Akhir (${tb.accountBalances.lastElapsedLabel})`]);
    mHeaderRows.add(mbHdr);
    mRowHeaderFills[mbHdr] = '059669';
    tb.accountBalances.rows.forEach(ar => {
      mAoa.push([ar.name, ...ar.monthly.map(toMatCell), Math.round(ar.latestBal)]);
    });
    if (tb.accountBalances.rows.length > 0) {
      const tr = tb.accountBalances.totalRow;
      const totR = mAoa.length;
      mAoa.push(['TOTAL SALDO REKENING', ...tr.monthly.map(toMatCell), Math.round(tr.latestBal)]);
      mSummaryRows.add(totR);
    }

    // B. Matriks Tren Kategori Pengeluaran Per Bulan (Jan–Des)
    mAoa.push([]);
    const mcBan = mAoa.length;
    mAoa.push([`B. MATRIKS TREN KATEGORI PENGELUARAN PER BULAN (${tb.targetYear})`, ...new Array(13).fill('')]);
    mMerges.push({ s: { r: mcBan, c: 0 }, e: { r: mcBan, c: 13 } });
    mBannerRows.add(mcBan);
    mRowBannerFills[mcBan] = '9F1239';

    const mcHdr = mAoa.length;
    mAoa.push(['Kategori Pengeluaran', ...tb.monthLabels, `Total ${tb.targetYear}`]);
    mHeaderRows.add(mcHdr);
    mRowHeaderFills[mcHdr] = 'E11D48';
    tb.categoryYearly.rows.forEach(cr => {
      mAoa.push([cr.name, ...cr.months.map(toMatCell), Math.round(cr.curTotal)]);
    });

    // C. Matriks Tren Klasifikasi Biaya Per Bulan (Jan–Des)
    mAoa.push([]);
    const mclBan = mAoa.length;
    mAoa.push([`C. MATRIKS TREN KLASIFIKASI BIAYA PER BULAN (${tb.targetYear})`, ...new Array(13).fill('')]);
    mMerges.push({ s: { r: mclBan, c: 0 }, e: { r: mclBan, c: 13 } });
    mBannerRows.add(mclBan);
    mRowBannerFills[mclBan] = '3730A3';

    const mclHdr = mAoa.length;
    mAoa.push(['Klasifikasi Biaya', ...tb.monthLabels, `Total ${tb.targetYear}`]);
    mHeaderRows.add(mclHdr);
    mRowHeaderFills[mclHdr] = '4F46E5';
    mAoa.push(['Biaya Tetap (Fixed)', ...tb.expenseClasses.monthly.map(m => toMatCell(m.fixed)), Math.round(tb.expenseClasses.yoyRows[0]?.curTotal || 0)]);
    mAoa.push(['Biaya Berkala (Periodic)', ...tb.expenseClasses.monthly.map(m => toMatCell(m.periodic)), Math.round(tb.expenseClasses.yoyRows[1]?.curTotal || 0)]);
    mAoa.push(['Biaya Dinamis (Dynamic)', ...tb.expenseClasses.monthly.map(m => toMatCell(m.dynamic)), Math.round(tb.expenseClasses.yoyRows[2]?.curTotal || 0)]);
    const mclTot = mAoa.length;
    mAoa.push(['TOTAL PENGELUARAN', ...tb.expenseClasses.monthly.map(m => toMatCell(m.total)), Math.round(tb.categoryYearly.totalCur)]);
    mSummaryRows.add(mclTot);

    addStyledAnalysisSheet('Matriks Tren 12Bln', mAoa, {
      merges: mMerges,
      bannerRows: mBannerRows,
      headerRows: mHeaderRows,
      summaryRows: mSummaryRows,
      rowBannerFills: mRowBannerFills,
      rowHeaderFills: mRowHeaderFills,
      headerFill: '2563EB',
      bannerFill: '1E3A8A',
      rightCols: (r, c, val) => c >= 1 && typeof val === 'number',
      currencyCols: (r, c, val) => c >= 1 && typeof val === 'number',
      centerCols: (r, c, val) => c >= 1 && val === '-',
      colCount: 14,
      minColWidths: {
        0: 26, 1: 15, 2: 15, 3: 15, 4: 15, 5: 15, 6: 15,
        7: 15, 8: 15, 9: 15, 10: 15, 11: 15, 12: 15, 13: 18
      }
    });
    return;
  }

  // ==================== BULANAN: ANALISA TREN (MOM, LAJU HARIAN, ANGGARAN & SALDO) ====================
  // 1. Tren Laju Belanja Harian & Mingguan
  tAoa.push([]);
  const dpBan = tAoa.length;
  tAoa.push([`1. TREN LAJU BELANJA HARIAN & MINGGUAN (${tb.periodLabel})`, '', '', '', '', '']);
  tMerges.push({ s: { r: dpBan, c: 0 }, e: { r: dpBan, c: 5 } });
  tBannerRows.add(dpBan);
  tRowBannerFills[dpBan] = '065F46';
  pushExcelInsightRows(tInsights.dailyPacing);

  const dpHdr = tAoa.length;
  tAoa.push(['Indikator Laju Belanja', 'Nilai / Proyeksi', 'Keterangan', '', '', '']);
  tMerges.push({ s: { r: dpHdr, c: 2 }, e: { r: dpHdr, c: 5 } });
  tHeaderRows.add(dpHdr);
  tRowHeaderFills[dpHdr] = '059669';

  const pushDpRow = (lbl, val, note) => {
    const rIdx = tAoa.length;
    tAoa.push([lbl, val, note, '', '', '']);
    tMerges.push({ s: { r: rIdx, c: 2 }, e: { r: rIdx, c: 5 } });
    markCell(rIdx, 1, { right: true });
  };
  pushDpRow(tb.dailyPacing.paceTitle, tb.dailyPacing.paceValText, tb.dailyPacing.paceDetailText);
  pushDpRow('Rata-Rata Pengeluaran / Hari Berjalan', Math.round(tb.dailyPacing.avgPerElapsedDay), `${tb.dailyPacing.elapsedDaysCount} dari ${tb.dailyPacing.daysInPeriod} hari periode berjalan (${tb.dailyPacing.activeSpendDaysCount} hari bertransaksi)`);
  pushDpRow('Proyeksi Pengeluaran Akhir Bulan', Math.round(tb.dailyPacing.projectedMonthTotal), 'Estimasi total akhir bulan berdasarkan laju harian berjalan');

  const wkHdr = tAoa.length;
  tAoa.push(['Blok Mingguan', 'Pengeluaran (IDR)', 'Porsi (%)', 'Selisih vs Minggu Lalu (IDR)', 'Perubahan (%)', '']);
  tMerges.push({ s: { r: wkHdr, c: 4 }, e: { r: wkHdr, c: 5 } });
  tHeaderRows.add(wkHdr);
  tRowHeaderFills[wkHdr] = '0F766E';
  tb.dailyPacing.weeklyBlocks.forEach(wb => {
    const rIdx = tAoa.length;
    tAoa.push([wb.label, Math.round(wb.total), `${wb.pctOfMonth.toFixed(1)}%`, wb.deltaVsPrevWeek === null ? '-' : Math.round(wb.deltaVsPrevWeek), wb.pctVsPrevWeekText, '']);
    tMerges.push({ s: { r: rIdx, c: 4 }, e: { r: rIdx, c: 5 } });
    markCell(rIdx, 1, { right: true });
    markCell(rIdx, 2, { right: true });
    markCell(rIdx, 3, { right: wb.deltaVsPrevWeek !== null, center: wb.deltaVsPrevWeek === null, signed: wb.deltaVsPrevWeek !== null });
    markCell(rIdx, 4, { right: true });
  });

  // 1B. Realisasi vs Target Anggaran (jika ada)
  if (tb.budgetTracking.rows.length > 0) {
    tAoa.push([]);
    pushExcelInsightRows(tInsights.budgetTracking);
    const bdHdr = tAoa.length;
    tAoa.push(['Target Anggaran Kategori', 'Batas Anggaran (IDR)', 'Realisasi (IDR)', 'Sisa / Selisih (IDR)', 'Serapan (%)', 'Status']);
    tHeaderRows.add(bdHdr);
    tRowHeaderFills[bdHdr] = 'D97706';
    tb.budgetTracking.rows.forEach(br => {
      const rIdx = tAoa.length;
      tAoa.push([br.catName, Math.round(br.limit), Math.round(br.realized), Math.round(br.remaining), `${br.usagePct.toFixed(1)}%`, br.status]);
      markCell(rIdx, 1, { right: true });
      markCell(rIdx, 2, { right: true });
      markCell(rIdx, 3, { right: true, signed: true });
      markCell(rIdx, 4, { right: true });
      markCell(rIdx, 5, { center: true });
    });
    const bdTotIdx = tAoa.length;
    tAoa.push(['TOTAL ANGGARAN TERDAFTAR', Math.round(tb.budgetTracking.totalLimit), Math.round(tb.budgetTracking.totalRealized), Math.round(tb.budgetTracking.totalRemaining), `${tb.budgetTracking.totalUsagePct.toFixed(1)}%`, '-']);
    tSummaryRows.add(bdTotIdx);
    markCell(bdTotIdx, 1, { right: true });
    markCell(bdTotIdx, 2, { right: true });
    markCell(bdTotIdx, 3, { right: true, signed: true });
    markCell(bdTotIdx, 4, { right: true });
    markCell(bdTotIdx, 5, { center: true });
  }

  // 2. Perbandingan Kategori Pengeluaran vs Bulan Lalu (MoM)
  tAoa.push([]);
  const cmBan = tAoa.length;
  tAoa.push([`2. PERBANDINGAN KATEGORI VS BULAN LALU (${tb.periodLabel} vs ${tb.prevPeriodLabel})`, '', '', '', '', '']);
  tMerges.push({ s: { r: cmBan, c: 0 }, e: { r: cmBan, c: 5 } });
  tBannerRows.add(cmBan);
  tRowBannerFills[cmBan] = '9F1239';
  pushExcelInsightRows(tInsights.categoryMom);

  const cmHdr = tAoa.length;
  tAoa.push(['Kategori Pengeluaran', 'Klasifikasi', `${tb.prevPeriodLabel} (IDR)`, `${tb.periodLabel} (IDR)`, 'Selisih MoM (IDR)', 'Perubahan MoM (%)']);
  tHeaderRows.add(cmHdr);
  tRowHeaderFills[cmHdr] = 'E11D48';
  if (tb.categoryMom.rows.length > 0) {
    tb.categoryMom.rows.forEach(cr => {
      const rIdx = tAoa.length;
      tAoa.push([cr.name, cr.classLabel, Math.round(cr.prevVal), Math.round(cr.curVal), Math.round(cr.diff), `${cr.pctText} (${cr.status})`]);
      markCell(rIdx, 1, { center: true });
      markCell(rIdx, 2, { right: true });
      markCell(rIdx, 3, { right: true });
      markCell(rIdx, 4, { right: true, signed: true });
      markCell(rIdx, 5, { right: true });
    });
    const cmTotIdx = tAoa.length;
    tAoa.push(['TOTAL PENGELUARAN', '-', Math.round(tb.categoryMom.totalPrev), Math.round(tb.categoryMom.totalCur), Math.round(tb.categoryMom.totalDiff), tb.categoryMom.totalPctText]);
    tSummaryRows.add(cmTotIdx);
    markCell(cmTotIdx, 1, { center: true });
    markCell(cmTotIdx, 2, { right: true });
    markCell(cmTotIdx, 3, { right: true });
    markCell(cmTotIdx, 4, { right: true, signed: true });
    markCell(cmTotIdx, 5, { right: true });
  } else {
    tAoa.push(['Belum ada data pengeluaran kategori pada 2 bulan ini', '-', 0, 0, 0, '-']);
  }

  // 3. Tren Klasifikasi Biaya Bulanan vs Bulan Lalu (MoM)
  tAoa.push([]);
  const clmBan = tAoa.length;
  tAoa.push([`3. TREN KLASIFIKASI BIAYA BULANAN VS BULAN LALU (MoM)`, '', '', '', '', '']);
  tMerges.push({ s: { r: clmBan, c: 0 }, e: { r: clmBan, c: 5 } });
  tBannerRows.add(clmBan);
  tRowBannerFills[clmBan] = '3730A3';
  pushExcelInsightRows(tInsights.classMom);

  const clmHdr = tAoa.length;
  tAoa.push(['Klasifikasi Biaya', 'Porsi Bln Ini', `${tb.prevPeriodLabel} (IDR)`, `${tb.periodLabel} (IDR)`, 'Selisih MoM (IDR)', 'Perubahan (%)']);
  tHeaderRows.add(clmHdr);
  tRowHeaderFills[clmHdr] = '4F46E5';
  tb.classMom.rows.forEach(cl => {
    const rIdx = tAoa.length;
    tAoa.push([cl.label, `${cl.curShare.toFixed(1)}%`, Math.round(cl.prevVal), Math.round(cl.curVal), Math.round(cl.diff), cl.pctText]);
    markCell(rIdx, 1, { right: true });
    markCell(rIdx, 2, { right: true });
    markCell(rIdx, 3, { right: true });
    markCell(rIdx, 4, { right: true, signed: true });
    markCell(rIdx, 5, { right: true });
  });

  // 4. Tren Perubahan Saldo Rekening (MoM)
  tAoa.push([]);
  const amBan = tAoa.length;
  tAoa.push([`4. TREN PERUBAHAN SALDO REKENING (AKHIR ${tb.prevPeriodLabel.toUpperCase()} -> ${tb.periodLabel.toUpperCase()})`, '', '', '', '', '']);
  tMerges.push({ s: { r: amBan, c: 0 }, e: { r: amBan, c: 5 } });
  tBannerRows.add(amBan);
  tRowBannerFills[amBan] = '1E3A8A';
  pushExcelInsightRows(tInsights.accountMom);

  const amHdr = tAoa.length;
  tAoa.push(['Nama Rekening', 'Jenis', `Saldo ${tb.prevPeriodLabel} (IDR)`, `Saldo ${tb.periodLabel} (IDR)`, 'Perubahan Saldo (IDR)', 'Perubahan (%)']);
  tHeaderRows.add(amHdr);
  tRowHeaderFills[amHdr] = '2563EB';
  if (tb.accountMom.rows.length > 0) {
    tb.accountMom.rows.forEach(ar => {
      const rIdx = tAoa.length;
      tAoa.push([ar.name, ar.type, Math.round(ar.prevBal), Math.round(ar.curBal), Math.round(ar.netDelta), ar.pctText]);
      markCell(rIdx, 1, { center: true });
      markCell(rIdx, 2, { right: true });
      markCell(rIdx, 3, { right: true });
      markCell(rIdx, 4, { right: true, signed: true });
      markCell(rIdx, 5, { right: true });
    });
    const amTotIdx = tAoa.length;
    const atr = tb.accountMom.totalRow;
    tAoa.push(['TOTAL SELURUH REKENING', '-', Math.round(atr.prevBal), Math.round(atr.curBal), Math.round(atr.netDelta), atr.pctText]);
    tSummaryRows.add(amTotIdx);
    markCell(amTotIdx, 1, { center: true });
    markCell(amTotIdx, 2, { right: true });
    markCell(amTotIdx, 3, { right: true });
    markCell(amTotIdx, 4, { right: true, signed: true });
    markCell(amTotIdx, 5, { right: true });
  } else {
    tAoa.push(['Belum ada rekening aktif', '-', 0, 0, 0, '-']);
  }

  // 5. Tren Parameter Kustom Numerik Bulan Ini (jika ada)
  if (tb.customParams && tb.customParams.length > 0) {
    tAoa.push([]);
    const cpBan = tAoa.length;
    tAoa.push([`5. TREN PARAMETER KUSTOM BULAN INI VS RATA-RATA HISTORIS`, '', '', '', '', '']);
    tMerges.push({ s: { r: cpBan, c: 0 }, e: { r: cpBan, c: 5 } });
    tBannerRows.add(cpBan);
    tRowBannerFills[cpBan] = '92400E';
    pushExcelInsightRows(tInsights.customParams);

    const cpHdr = tAoa.length;
    tAoa.push(['Subkategori — Parameter', 'Metrik / Frek.', 'Rata2 Bulan Ini', 'Rata2 Historis', 'Selisih vs Historis', '']);
    tMerges.push({ s: { r: cpHdr, c: 4 }, e: { r: cpHdr, c: 5 } });
    tHeaderRows.add(cpHdr);
    tRowHeaderFills[cpHdr] = 'D97706';
    tb.customParams.forEach(cp => {
      const rIdx = tAoa.length;
      tAoa.push([
        `${cp.subName} — ${cp.paramName}`,
        `${cp.metricType} (${cp.count}x)`,
        fmtUnitNumber(cp.curAvg, cp.metricType, cp.unit),
        fmtUnitNumber(cp.histAvg, cp.metricType, cp.unit),
        cp.deltaPctText,
        ''
      ]);
      tMerges.push({ s: { r: rIdx, c: 4 }, e: { r: rIdx, c: 5 } });
      markCell(rIdx, 1, { center: true });
      markCell(rIdx, 2, { right: true });
      markCell(rIdx, 3, { right: true });
      markCell(rIdx, 4, { right: true });
    });
  }

  addStyledAnalysisSheet('Analisa Tren', tAoa, {
    merges: tMerges,
    bannerRows: tBannerRows,
    headerRows: tHeaderRows,
    summaryRows: tSummaryRows,
    rowBannerFills: tRowBannerFills,
    rowHeaderFills: tRowHeaderFills,
    headerFill: '4F46E5',
    bannerFill: '3730A3',
    rightCols: (r, c) => tRightCells.has(`${r},${c}`),
    currencyCols: (r, c) => tRightCells.has(`${r},${c}`),
    centerCols: (r, c) => tCenterCells.has(`${r},${c}`),
    signedCols: (r, c) => tSignedCells.has(`${r},${c}`),
    colCount: 6,
    minColWidths: { 0: 30, 1: 18, 2: 20, 3: 20, 4: 20, 5: 22 }
  });
}

function buildAnalysisExcelPackage(scope, filterPrefix, opts = {}) {
  const isFull12Months = (scope === 'year_12_months');
  const includeTrends = opts.includeTrends === true;
  const baseScope = isFull12Months ? 'year' : scope;
  const data = computeAnalysisReportData(baseScope, filterPrefix);
  const trendBundle = includeTrends ? buildAnalysisTrendBundle(scope, filterPrefix, data) : null;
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
      rowHeaderFills: opts.rowHeaderFills || {},
      rightCols: opts.rightCols,
      currencyCols: opts.currencyCols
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

  if (includeTrends && trendBundle) {
    appendTrendSheetsToAnalysisExcel(addStyledAnalysisSheet, trendBundle);
  }

  const safePeriodSlug = data.filterPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const scopeLabel = isFull12Months ? 'Tahunan_Lengkap' : (data.isYear ? 'Tahunan' : 'Bulanan');
  const trendSlug = includeTrends ? '_Plus_Tren' : '';
  const filename = `FinTrack_Laporan_Analisa_${scopeLabel}_${safePeriodSlug}${trendSlug}.xlsx`;

  return {
    format: 'excel',
    isAnalysisExport: true,
    scopeType: scope,
    includeTrends,
    layoutMode: 'analysis',
    filename,
    analysisData: data,
    trendBundle,
    sheets,
    activeSheetIndex: 0,
    workbook
  };
}

function appendTrendSectionsToAnalysisPdf(doc, tb) {
  if (!tb) return;

  const fmtUnitNumber = (val, metricType, unit) => {
    if (val === null || val === undefined || isNaN(val)) return '-';
    if (metricType === 'Biaya/Unit') return formatCurrency(Math.round(val));
    return `${Number(val).toLocaleString('id-ID', { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`;
  };

  const colorizeSignedCell = (hookData, targetColIndices) => {
    if (hookData.section !== 'body') return;
    if (!targetColIndices.includes(hookData.column.index)) return;
    const raw = String(hookData.cell.raw || '');
    if (raw.startsWith('+')) {
      hookData.cell.styles.textColor = [5, 150, 105];
      hookData.cell.styles.fontStyle = 'bold';
    } else if (raw.startsWith('-') && raw !== '-') {
      hookData.cell.styles.textColor = [225, 29, 72];
      hookData.cell.styles.fontStyle = 'bold';
    }
  };

  doc.addPage();
  const trendHeroTitle = tb.isYearLike
    ? `Lampiran Analisa Tren Tahunan & YoY (${tb.targetYear})`
    : `Lampiran Analisa Tren Bulanan & MoM (${tb.periodLabel})`;
  const trendHeroSub = tb.isYearLike
    ? 'Disaring otomatis untuk cakupan tahunan: tren saldo rekening, arus kas & YoY, tren kategori tahunan, klasifikasi biaya, dan parameter kustom.'
    : `Disaring otomatis untuk cakupan bulanan: laju harian & anggaran, perbandingan kategori & klasifikasi biaya vs ${tb.prevPeriodLabel}, serta tren saldo rekening.`;
  let tY = drawPdfHeroHeader(doc, trendHeroTitle, tb.isYearLike ? 'Tren Tahunan' : 'Tren Bulanan', trendHeroSub, [79, 70, 229]);
  const charts = tb.charts || {};
  const insights = tb.insights || {};

  if (tb.isYearLike) {
    // T1. Tren Arus Kas Bersih, Savings Rate & Perbandingan Lintas Tahun (YoY)
    tY = drawPdfSectionIntro(
      doc,
      tY,
      `T1. Tren Arus Kas Bersih, Savings Rate & Lintas Tahun (YoY)`,
      'Visualisasi grafik arus kas bulanan, evaluasi puncak/terendah, arah rasio tabungan, serta perbandingan kinerja lintas tahun.',
      [5, 150, 105],
      charts.cashflowMonthly?.dataUrl ? 78 : 48
    );
    tY = drawPdfChartCard(doc, tY, charts.cashflowMonthly, [5, 150, 105]);
    tY = drawPdfInsightBox(doc, tY, insights.cashflow, [5, 150, 105], 'Analisa & Penjelasan Arus Kas');

    tY = ensurePdfSpace(doc, tY, 28);
    doc.autoTable({
      startY: tY,
      margin: PDF_PAGE_MARGINS,
      head: [['Indikator Tren Arus Kas', 'Nilai / Proyeksi', 'Keterangan']],
      body: [
        [
          'Surplus Tertinggi (Peak)',
          tb.cashflow.peakNet ? formatSignedCurrency(tb.cashflow.peakNet.net) : '-',
          tb.cashflow.peakNet ? `${tb.cashflow.peakNet.fullLabel} (${tb.cashflow.peakNet.savingsRate !== null ? tb.cashflow.peakNet.savingsRate.toFixed(1) + '% SR' : '-'})` : '-'
        ],
        [
          'Arus Kas Terendah (Low)',
          tb.cashflow.lowNet ? formatSignedCurrency(tb.cashflow.lowNet.net) : '-',
          tb.cashflow.lowNet ? `${tb.cashflow.lowNet.fullLabel} (${tb.cashflow.lowNet.savingsRate !== null ? tb.cashflow.lowNet.savingsRate.toFixed(1) + '% SR' : '-'})` : '-'
        ],
        ['Tren Rasio Tabungan', tb.cashflow.srTrendText, 'Deteksi tren rasio tabungan 3 bulan aktif terakhir'],
        ['Proyeksi Net Akhir Tahun', formatSignedCurrency(Math.round(tb.cashflow.annualProjNet)), `Estimasi laju ${tb.cashflow.elapsedPeriodDivisor}/12 periode berjalan`]
      ],
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7.5, cellPadding: 2, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
      didParseCell: (hd) => colorizeSignedCell(hd, [1])
    });
    tY = doc.lastAutoTable.finalY + 5;

    if (charts.cashflowYoy && charts.cashflowYoy.dataUrl) {
      tY = drawPdfChartCard(doc, tY, charts.cashflowYoy, [15, 118, 110]);
    }
    tY = ensurePdfSpace(doc, tY, 26);
    doc.autoTable({
      startY: tY,
      margin: PDF_PAGE_MARGINS,
      head: [['Tahun', 'Pemasukan', 'Pengeluaran', 'Arus Kas Bersih', 'Savings Rate', 'YoY Keluar / Net']],
      body: tb.cashflow.yoyRows.map(yr => [
        String(yr.year),
        formatCurrency(yr.inflow),
        formatCurrency(yr.outflow),
        formatSignedCurrency(yr.net),
        yr.savingsRate !== null ? `${yr.savingsRate.toFixed(1)}%` : '-',
        yr.yoyNetDiff === null ? 'Tahun dasar' : `${yr.yoyOutflowText} (${formatSignedCurrency(yr.yoyNetDiff)})`
      ]),
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7.3, cellPadding: 1.9, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { halign: 'center', fontStyle: 'bold' },
        1: { halign: 'right', textColor: [5, 150, 105] },
        2: { halign: 'right', textColor: [225, 29, 72] },
        3: { halign: 'right', fontStyle: 'bold' },
        4: { halign: 'right' },
        5: { halign: 'right' }
      },
      didParseCell: (hd) => colorizeSignedCell(hd, [3])
    });
    tY = doc.lastAutoTable.finalY + 6;

    // T2. Tren Saldo Sumber Dana / Rekening (Awal, Q1-Q3, Akhir & Perubahan Tahun)
    const fmtBalCell = (v) => (v === null || v === undefined ? '-' : formatCurrency(v));
    const accRowsPdf = tb.accountBalances.rows.map(ar => [
      ar.name,
      formatCurrency(ar.startBal),
      fmtBalCell(ar.monthly[2]),
      fmtBalCell(ar.monthly[5]),
      fmtBalCell(ar.monthly[8]),
      formatCurrency(ar.latestBal),
      `${formatSignedCurrency(ar.yearlyDiff)} (${ar.yearlyPctText})`
    ]);
    if (tb.accountBalances.rows.length > 0) {
      const tr = tb.accountBalances.totalRow;
      accRowsPdf.push([
        'TOTAL REKENING',
        formatCurrency(tr.startBal),
        fmtBalCell(tr.monthly[2]),
        fmtBalCell(tr.monthly[5]),
        fmtBalCell(tr.monthly[8]),
        formatCurrency(tr.latestBal),
        `${formatSignedCurrency(tr.yearlyDiff)} (${tr.yearlyPctText})`
      ]);
    } else {
      accRowsPdf.push(['Belum ada rekening aktif', '-', '-', '-', '-', '-', '-']);
    }

    tY = drawPdfSectionIntro(
      doc,
      tY,
      `T2. Tren Saldo Sumber Dana / Rekening (${tb.targetYear})`,
      `Grafik pergerakan saldo bulanan dan posisi tiap sumber dana dari awal tahun, akhir Q1–Q3, hingga ${tb.accountBalances.lastElapsedLabel} ${tb.targetYear}.`,
      [37, 99, 235],
      charts.accountBalances?.dataUrl ? 78 : Math.min(75, 14 + (accRowsPdf.length * 6))
    );
    tY = drawPdfChartCard(doc, tY, charts.accountBalances, [37, 99, 235]);
    tY = drawPdfInsightBox(doc, tY, insights.accountBalances, [37, 99, 235], 'Analisa & Penjelasan Saldo Rekening');

    tY = ensurePdfSpace(doc, tY, 26);
    doc.autoTable({
      startY: tY,
      margin: PDF_PAGE_MARGINS,
      head: [['Sumber Dana', 'Awal Thn', 'Mar (Q1)', 'Jun (Q2)', 'Sep (Q3)', `Akhir (${tb.accountBalances.lastElapsedLabel})`, 'Perubahan Thn']],
      body: accRowsPdf,
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 6.8, cellPadding: 1.8, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
        6: { halign: 'right', fontStyle: 'bold' }
      },
      didParseCell: (hd) => {
        if (hd.section === 'body' && String(hd.row.raw[0] || '') === 'TOTAL REKENING') {
          hd.cell.styles.fillColor = [241, 245, 249];
          hd.cell.styles.fontStyle = 'bold';
        }
        colorizeSignedCell(hd, [6]);
      }
    });
    tY = doc.lastAutoTable.finalY + 6;

    // T3. Tren Kategori Pengeluaran Tahunan & YoY
    const catYoyBody = tb.categoryYearly.rows.length > 0
      ? [
          ...tb.categoryYearly.rows.map(cr => [
            `${cr.name} (${cr.classLabel})`,
            formatCurrency(cr.prevTotal),
            formatCurrency(cr.curTotal),
            formatCurrency(Math.round(cr.avgMonthly)),
            cr.peakMonthVal > 0 ? `${cr.peakMonthLabel} (${formatCurrency(cr.peakMonthVal)})` : '-',
            `${cr.yoyPctText}`
          ]),
          [
            'TOTAL PENGELUARAN',
            formatCurrency(tb.categoryYearly.totalPrev),
            formatCurrency(tb.categoryYearly.totalCur),
            '-',
            '-',
            `${formatSignedCurrency(tb.categoryYearly.totalDelta.diff)} (${tb.categoryYearly.totalDelta.pctText})`
          ]
        ]
      : [['Belum ada data pengeluaran kategori', '-', '-', '-', '-', '-']];

    tY = drawPdfSectionIntro(
      doc,
      tY,
      `T3. Tren Kategori Pengeluaran Tahunan & YoY (${tb.targetYear} vs ${tb.prevYear})`,
      'Grafik tren bulanan kategori utama, perbandingan YoY tahun lalu, beserta rata-rata bulanan dan bulan puncak.',
      [225, 29, 72],
      (charts.categoryMonthly?.dataUrl || charts.categoryYoy?.dataUrl) ? 78 : Math.min(85, 14 + (catYoyBody.length * 5.8))
    );
    tY = drawPdfChartCard(doc, tY, charts.categoryMonthly, [225, 29, 72]);
    if (charts.categoryYoy && charts.categoryYoy.dataUrl) {
      tY = drawPdfChartCard(doc, tY, charts.categoryYoy, [225, 29, 72]);
    }
    tY = drawPdfInsightBox(doc, tY, insights.categoryYearly, [225, 29, 72], 'Analisa & Penjelasan Kategori Pengeluaran');

    tY = ensurePdfSpace(doc, tY, 26);
    doc.autoTable({
      startY: tY,
      margin: PDF_PAGE_MARGINS,
      head: [['Kategori (Klasifikasi)', `Thn ${tb.prevYear}`, `Thn ${tb.targetYear}`, 'Rata2/Bln', 'Bulan Puncak', 'YoY (%)']],
      body: catYoyBody,
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7, cellPadding: 1.8, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right', fontStyle: 'bold' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' }
      },
      didParseCell: (hd) => {
        if (hd.section === 'body' && String(hd.row.raw[0] || '') === 'TOTAL PENGELUARAN') {
          hd.cell.styles.fillColor = [241, 245, 249];
          hd.cell.styles.fontStyle = 'bold';
        }
        colorizeSignedCell(hd, [5]);
      }
    });
    tY = doc.lastAutoTable.finalY + 6;

    // T4. Tren Klasifikasi Biaya & YoY
    tY = drawPdfSectionIntro(
      doc,
      tY,
      `T4. Tren Klasifikasi Biaya Tahunan & YoY (${tb.targetYear} vs ${tb.prevYear})`,
      'Pergerakan komponen pengeluaran Tetap, Berkala, dan Dinamis per bulan serta dibanding tahun sebelumnya.',
      [79, 70, 229],
      charts.expenseClasses?.dataUrl ? 78 : 38
    );
    tY = drawPdfChartCard(doc, tY, charts.expenseClasses, [79, 70, 229]);
    tY = drawPdfInsightBox(doc, tY, insights.expenseClasses, [79, 70, 229], 'Analisa & Penjelasan Klasifikasi Biaya');

    tY = ensurePdfSpace(doc, tY, 26);
    doc.autoTable({
      startY: tY,
      margin: PDF_PAGE_MARGINS,
      head: [['Klasifikasi Biaya', `Thn ${tb.prevYear}`, `Thn ${tb.targetYear}`, 'Porsi', 'Selisih YoY', 'YoY (%)']],
      body: tb.expenseClasses.yoyRows.map(cl => [
        cl.label,
        formatCurrency(cl.prevTotal),
        formatCurrency(cl.curTotal),
        `${cl.curShare.toFixed(1)}%`,
        formatSignedCurrency(cl.yoyDiff),
        cl.yoyPctText
      ]),
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7.3, cellPadding: 1.9, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right', fontStyle: 'bold' },
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right', fontStyle: 'bold' }
      },
      didParseCell: (hd) => colorizeSignedCell(hd, [4, 5])
    });
    tY = doc.lastAutoTable.finalY + 6;

    // T5. Parameter Kustom (jika ada)
    if (tb.customParams && tb.customParams.length > 0) {
      tY = drawPdfSectionIntro(
        doc,
        tY,
        `T5. Tren Parameter Kustom Numerik (${tb.targetYear})`,
        'Grafik dan ringkasan biaya per unit atau volume konsumsi berdasarkan parameter kustom yang tercatat pada transaksi.',
        [217, 119, 6],
        charts.customParams?.dataUrl ? 74 : Math.min(65, 14 + (tb.customParams.length * 6))
      );
      tY = drawPdfChartCard(doc, tY, charts.customParams, [217, 119, 6]);
      tY = drawPdfInsightBox(doc, tY, insights.customParams, [217, 119, 6], 'Analisa & Penjelasan Parameter Kustom');

      tY = ensurePdfSpace(doc, tY, 24);
      doc.autoTable({
        startY: tY,
        margin: PDF_PAGE_MARGINS,
        head: [['Subkategori — Parameter', 'Frek.', 'Rata-Rata', 'Min – Maks', 'Terbaru', 'Tren']],
        body: tb.customParams.map(cp => [
          `${cp.subName} — ${cp.paramName}`,
          `${cp.count}x`,
          fmtUnitNumber(cp.avgVal, cp.metricType, cp.unit),
          `${fmtUnitNumber(cp.minVal, cp.metricType, cp.unit)} – ${fmtUnitNumber(cp.maxVal, cp.metricType, cp.unit)}`,
          fmtUnitNumber(cp.latestVal, cp.metricType, cp.unit),
          cp.deltaPctText
        ]),
        theme: 'grid',
        rowPageBreak: 'avoid',
        showHead: 'everyPage',
        styles: { fontSize: 7.1, cellPadding: 1.8, lineColor: [226, 232, 240], lineWidth: 0.2 },
        headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right' }, 4: { halign: 'right', fontStyle: 'bold' }, 5: { halign: 'right' } },
        didParseCell: (hd) => colorizeSignedCell(hd, [5])
      });
    }
    return;
  }

  // ==================== PDF TREN BULANAN (MOM, LAJU HARIAN, ANGGARAN & SALDO) ====================
  // T1. Laju Belanja Harian, Mingguan & Anggaran
  tY = drawPdfSectionIntro(
    doc,
    tY,
    `T1. Tren Laju Belanja Harian & Target Anggaran (${tb.periodLabel})`,
    'Grafik pengeluaran harian terhadap garis rata-rata, evaluasi intensitas belanja, proyeksi akhir bulan, dan serapan anggaran.',
    [5, 150, 105],
    charts.dailyPacing?.dataUrl ? 78 : 52
  );
  tY = drawPdfChartCard(doc, tY, charts.dailyPacing, [5, 150, 105]);
  tY = drawPdfInsightBox(doc, tY, insights.dailyPacing, [5, 150, 105], 'Analisa & Penjelasan Laju Belanja');

  tY = ensurePdfSpace(doc, tY, 28);
  doc.autoTable({
    startY: tY,
    margin: PDF_PAGE_MARGINS,
    head: [['Indikator Laju Bulanan', 'Hasil / Nilai', 'Detail Penjelasan']],
    body: [
      [tb.dailyPacing.paceTitle, tb.dailyPacing.paceValText, tb.dailyPacing.paceDetailText],
      ['Rata-Rata per Hari Berjalan', formatCurrency(Math.round(tb.dailyPacing.avgPerElapsedDay)), `${tb.dailyPacing.elapsedDaysCount}/${tb.dailyPacing.daysInPeriod} hari periode (${tb.dailyPacing.activeSpendDaysCount} hari bertransaksi)`],
      ['Proyeksi Belanja Akhir Bulan', formatCurrency(Math.round(tb.dailyPacing.projectedMonthTotal)), 'Estimasi total akhir bulan berdasarkan rata-rata laju berjalan'],
      ...tb.dailyPacing.weeklyBlocks.map(wb => [
        wb.label,
        formatCurrency(wb.total),
        `${wb.pctOfMonth.toFixed(1)}% porsi bulan • vs minggu lalu: ${wb.deltaVsPrevWeek === null ? '-' : `${formatSignedCurrency(wb.deltaVsPrevWeek)} (${wb.pctVsPrevWeekText})`}`
      ])
    ],
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 7.4, cellPadding: 1.9, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
    didParseCell: (hd) => colorizeSignedCell(hd, [1])
  });
  tY = doc.lastAutoTable.finalY + 5;

  if (tb.budgetTracking.rows.length > 0) {
    if (charts.budgetTracking && charts.budgetTracking.dataUrl) {
      tY = drawPdfChartCard(doc, tY, charts.budgetTracking, [217, 119, 6]);
    }
    tY = drawPdfInsightBox(doc, tY, insights.budgetTracking, [217, 119, 6], 'Analisa & Penjelasan Serapan Anggaran');

    tY = ensurePdfSpace(doc, tY, 26);
    doc.autoTable({
      startY: tY,
      margin: PDF_PAGE_MARGINS,
      head: [['Anggaran Kategori', 'Batas Anggaran', 'Realisasi', 'Sisa / Selisih', 'Serapan', 'Status']],
      body: [
        ...tb.budgetTracking.rows.map(br => [
          br.catName,
          formatCurrency(br.limit),
          formatCurrency(br.realized),
          formatSignedCurrency(br.remaining),
          `${br.usagePct.toFixed(1)}%`,
          br.status
        ]),
        [
          'TOTAL ANGGARAN',
          formatCurrency(tb.budgetTracking.totalLimit),
          formatCurrency(tb.budgetTracking.totalRealized),
          formatSignedCurrency(tb.budgetTracking.totalRemaining),
          `${tb.budgetTracking.totalUsagePct.toFixed(1)}%`,
          '-'
        ]
      ],
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7.2, cellPadding: 1.8, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right', fontStyle: 'bold' },
        3: { halign: 'right', fontStyle: 'bold' },
        4: { halign: 'right' },
        5: { halign: 'center' }
      },
      didParseCell: (hd) => {
        if (hd.section === 'body' && String(hd.row.raw[0] || '') === 'TOTAL ANGGARAN') {
          hd.cell.styles.fillColor = [241, 245, 249];
          hd.cell.styles.fontStyle = 'bold';
        }
        colorizeSignedCell(hd, [3]);
      }
    });
    tY = doc.lastAutoTable.finalY + 6;
  }

  // T2. Perbandingan Pengeluaran Kategori vs Bulan Lalu (MoM)
  const catMomBody = tb.categoryMom.rows.length > 0
    ? [
        ...tb.categoryMom.rows.map(cr => [
          cr.name,
          formatCurrency(cr.prevVal),
          formatCurrency(cr.curVal),
          formatSignedCurrency(cr.diff),
          cr.pctText,
          cr.status
        ]),
        [
          'TOTAL PENGELUARAN',
          formatCurrency(tb.categoryMom.totalPrev),
          formatCurrency(tb.categoryMom.totalCur),
          formatSignedCurrency(tb.categoryMom.totalDiff),
          tb.categoryMom.totalPctText,
          '-'
        ]
      ]
    : [['Belum ada pengeluaran kategori pada 2 bulan pembanding', '-', '-', '-', '-', '-']];

  tY = drawPdfSectionIntro(
    doc,
    tY,
    `T2. Perbandingan Pengeluaran Kategori vs Bulan Lalu (MoM)`,
    `Grafik dan rincian perubahan belanja tiap kategori pada ${tb.periodLabel} terhadap ${tb.prevPeriodLabel}.`,
    [225, 29, 72],
    charts.categoryMom?.dataUrl ? 78 : Math.min(85, 14 + (catMomBody.length * 5.8))
  );
  tY = drawPdfChartCard(doc, tY, charts.categoryMom, [225, 29, 72]);
  tY = drawPdfInsightBox(doc, tY, insights.categoryMom, [225, 29, 72], 'Analisa & Penjelasan Kategori (MoM)');

  tY = ensurePdfSpace(doc, tY, 26);
  doc.autoTable({
    startY: tY,
    margin: PDF_PAGE_MARGINS,
    head: [['Kategori Pengeluaran', tb.prevPeriodLabel, tb.periodLabel, 'Selisih MoM', 'MoM (%)', 'Arah']],
    body: catMomBody,
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 7.2, cellPadding: 1.8, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right', fontStyle: 'bold' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'center' }
    },
    didParseCell: (hd) => {
      if (hd.section === 'body' && String(hd.row.raw[0] || '') === 'TOTAL PENGELUARAN') {
        hd.cell.styles.fillColor = [241, 245, 249];
        hd.cell.styles.fontStyle = 'bold';
      }
      colorizeSignedCell(hd, [3, 4]);
    }
  });
  tY = doc.lastAutoTable.finalY + 6;

  // T3. Klasifikasi Biaya Bulanan vs Bulan Lalu (MoM)
  tY = drawPdfSectionIntro(
    doc,
    tY,
    `T3. Tren Klasifikasi Biaya vs Bulan Lalu (MoM)`,
    `Grafik pergeseran struktur pengeluaran Tetap, Berkala, dan Dinamis dibanding ${tb.prevPeriodLabel}.`,
    [79, 70, 229],
    charts.classMom?.dataUrl ? 74 : 38
  );
  tY = drawPdfChartCard(doc, tY, charts.classMom, [79, 70, 229]);
  tY = drawPdfInsightBox(doc, tY, insights.classMom, [79, 70, 229], 'Analisa & Penjelasan Klasifikasi Biaya (MoM)');

  tY = ensurePdfSpace(doc, tY, 24);
  doc.autoTable({
    startY: tY,
    margin: PDF_PAGE_MARGINS,
    head: [['Klasifikasi Biaya', tb.prevPeriodLabel, tb.periodLabel, 'Porsi', 'Selisih MoM', 'MoM (%)']],
    body: tb.classMom.rows.map(cl => [
      cl.label,
      formatCurrency(cl.prevVal),
      formatCurrency(cl.curVal),
      `${cl.curShare.toFixed(1)}%`,
      formatSignedCurrency(cl.diff),
      cl.pctText
    ]),
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 7.3, cellPadding: 1.9, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right', fontStyle: 'bold' }
    },
    didParseCell: (hd) => colorizeSignedCell(hd, [4, 5])
  });
  tY = doc.lastAutoTable.finalY + 6;

  // T4. Tren Perubahan Saldo Rekening (MoM)
  const accMomPdf = tb.accountMom.rows.length > 0
    ? [
        ...tb.accountMom.rows.map(ar => [
          ar.name,
          formatCurrency(ar.prevBal),
          formatSignedCurrency(ar.netDelta),
          formatCurrency(ar.curBal),
          ar.pctText
        ]),
        [
          'TOTAL SALDO REKENING',
          formatCurrency(tb.accountMom.totalRow.prevBal),
          formatSignedCurrency(tb.accountMom.totalRow.netDelta),
          formatCurrency(tb.accountMom.totalRow.curBal),
          tb.accountMom.totalRow.pctText
        ]
      ]
    : [['Belum ada rekening aktif', '-', '-', '-', '-']];

  tY = drawPdfSectionIntro(
    doc,
    tY,
    `T4. Tren Perubahan Saldo Rekening (MoM)`,
    `Grafik posisi saldo akhir ${tb.prevPeriodLabel} dibandingkan ${tb.periodLabel} beserta arus bersih tiap rekening.`,
    [37, 99, 235],
    charts.accountMom?.dataUrl ? 76 : Math.min(75, 14 + (accMomPdf.length * 6))
  );
  tY = drawPdfChartCard(doc, tY, charts.accountMom, [37, 99, 235]);
  tY = drawPdfInsightBox(doc, tY, insights.accountMom, [37, 99, 235], 'Analisa & Penjelasan Saldo Rekening (MoM)');

  tY = ensurePdfSpace(doc, tY, 26);
  doc.autoTable({
    startY: tY,
    margin: PDF_PAGE_MARGINS,
    head: [['Rekening', `Akhir ${tb.prevPeriodLabel}`, 'Arus Bersih Bln Ini', `Akhir ${tb.periodLabel}`, 'Perubahan (%)']],
    body: accMomPdf,
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    styles: { fontSize: 7.2, cellPadding: 1.8, lineColor: [226, 232, 240], lineWidth: 0.2 },
    headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right', fontStyle: 'bold' },
      4: { halign: 'right', fontStyle: 'bold' }
    },
    didParseCell: (hd) => {
      if (hd.section === 'body' && String(hd.row.raw[0] || '') === 'TOTAL SALDO REKENING') {
        hd.cell.styles.fillColor = [241, 245, 249];
        hd.cell.styles.fontStyle = 'bold';
      }
      colorizeSignedCell(hd, [2, 4]);
    }
  });
  tY = doc.lastAutoTable.finalY + 6;

  // T5. Parameter Kustom Bulan Ini (jika ada)
  if (tb.customParams && tb.customParams.length > 0) {
    tY = drawPdfSectionIntro(
      doc,
      tY,
      `T5. Parameter Kustom Bulan Ini vs Historis`,
      'Grafik perbandingan rata-rata biaya/unit atau volume bulan ini terhadap rata-rata historis.',
      [217, 119, 6],
      charts.customParams?.dataUrl ? 72 : Math.min(60, 14 + (tb.customParams.length * 6))
    );
    tY = drawPdfChartCard(doc, tY, charts.customParams, [217, 119, 6]);
    tY = drawPdfInsightBox(doc, tY, insights.customParams, [217, 119, 6], 'Analisa & Penjelasan Parameter Kustom');

    tY = ensurePdfSpace(doc, tY, 24);
    doc.autoTable({
      startY: tY,
      margin: PDF_PAGE_MARGINS,
      head: [['Subkategori — Parameter', 'Frek.', 'Rata2 Bulan Ini', 'Rata2 Historis', 'Selisih (%)']],
      body: tb.customParams.map(cp => [
        `${cp.subName} — ${cp.paramName}`,
        `${cp.count}x`,
        fmtUnitNumber(cp.curAvg, cp.metricType, cp.unit),
        fmtUnitNumber(cp.histAvg, cp.metricType, cp.unit),
        cp.deltaPctText
      ]),
      theme: 'grid',
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
      styles: { fontSize: 7.2, cellPadding: 1.8, lineColor: [226, 232, 240], lineWidth: 0.2 },
      headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right', fontStyle: 'bold' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
      didParseCell: (hd) => colorizeSignedCell(hd, [4])
    });
  }
}

function buildAnalysisPdfPackage(scope, filterPrefix, opts = {}) {
  const { jsPDF } = window.jspdf;
  const isFull12Months = (scope === 'year_12_months');
  const includeTrends = opts.includeTrends === true;
  const baseScope = isFull12Months ? 'year' : scope;
  const data = computeAnalysisReportData(baseScope, filterPrefix);
  const trendBundle = includeTrends ? buildAnalysisTrendBundle(scope, filterPrefix, data) : null;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const accentRgb = [5, 150, 105];

  const title = `Laporan Analisa Keuangan (${isFull12Months ? 'Tahunan Lengkap 12 Bulan' : (data.isYear ? 'Tahunan' : 'Bulanan')})${includeTrends ? ' + Analisa Tren' : ''}`;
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

  // Lampiran Analisa Tren (Otomatis sesuai cakupan) jika dicentang
  if (includeTrends && trendBundle) {
    appendTrendSectionsToAnalysisPdf(doc, trendBundle);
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
  const trendSlug = includeTrends ? '_Plus_Tren' : '';
  const filename = `FinTrack_Laporan_Analisa_${scopeLabel}_${safePeriodSlug}${trendSlug}.pdf`;

  return {
    format: 'pdf',
    isAnalysisExport: true,
    scopeType: scope,
    includeTrends,
    layoutMode: 'analysis',
    filename,
    title: `${title} — ${data.periodLabel}`,
    subtitle,
    analysisData: data,
    trendBundle,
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
                  const isExplicitCurrency = isNum && typeof sheet.currencyCols === 'function' && sheet.currencyCols(rIdx, cIdx, cell);
                  const formatted = isNum
                    ? (isExplicitCurrency || Math.abs(cell) >= 100 || (cIdx >= 2 && isSummary) ? formatCurrency(cell) : String(cell))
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
  const tb = state.includeTrends ? state.trendBundle : null;

  const renderTrendPreviewMirror = (bundle) => {
    if (!bundle) return '';
    const charts = bundle.charts || {};
    const insights = bundle.insights || {};

    const renderChartPreviewBlock = (chartObj) => {
      if (!chartObj || !chartObj.dataUrl) return '';
      return `
        <div class="bg-white border border-slate-200 rounded-lg p-2.5 shadow-2xs">
          <img src="${chartObj.dataUrl}" alt="${escapeHtml(chartObj.title || 'Grafik Tren')}" class="w-full h-auto rounded border border-slate-100" />
          ${chartObj.caption ? `<p class="text-[10px] italic text-slate-500 mt-1.5">${escapeHtml(chartObj.caption)}</p>` : ''}
        </div>
      `;
    };

    const renderInsightPreviewBlock = (lines, borderCls = 'border-indigo-500', labelCls = 'text-indigo-700', titleTxt = 'Analisa & Penjelasan Tren') => {
      const clean = (Array.isArray(lines) ? lines : []).map(l => String(l || '').trim()).filter(Boolean);
      if (clean.length === 0) return '';
      return `
        <div class="bg-white border border-slate-200 border-l-4 ${borderCls} rounded-r-lg p-2.5">
          <div class="text-[10px] font-bold uppercase tracking-wide ${labelCls} mb-1">${escapeHtml(titleTxt)}</div>
          <ul class="space-y-1 text-[11px] text-slate-700 list-disc pl-4">
            ${clean.map(item => `<li>${escapeHtml(item)}</li>`).join('')}
          </ul>
        </div>
      `;
    };

    const fmtUnitPreview = (val, metricType, unit) => {
      if (val === null || val === undefined || isNaN(val)) return '-';
      if (metricType === 'Biaya/Unit') return formatCurrency(Math.round(val));
      return `${Number(val).toLocaleString('id-ID', { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`;
    };

    if (bundle.isYearLike) {
      return `
        <div class="border border-indigo-200 rounded-xl overflow-hidden">
          <div class="bg-indigo-700 text-white text-[11px] font-bold px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
            <span>Lampiran Analisa Tren Tahunan &amp; YoY (${escapeHtml(bundle.periodLabel)})</span>
            <span class="text-[10px] font-semibold bg-white/15 px-2 py-0.5 rounded-md">Auto-Filter Tahunan</span>
          </div>
          <div class="p-3 space-y-4 bg-slate-50/40 text-[11px]">
            <div class="space-y-2">
              <div class="text-xs font-bold text-emerald-800">T1. Tren Arus Kas Bersih, Savings Rate &amp; Lintas Tahun (YoY)</div>
              ${renderChartPreviewBlock(charts.cashflowMonthly)}
              ${renderInsightPreviewBlock(insights.cashflow, 'border-emerald-500', 'text-emerald-700', 'Analisa & Penjelasan Arus Kas')}
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div class="p-2.5 bg-white border border-slate-200 rounded-lg">
                  <div class="text-[10px] font-semibold text-slate-500">Surplus Tertinggi &amp; Terendah</div>
                  <div class="mt-1 flex justify-between"><span>Peak:</span><strong class="text-emerald-700">${bundle.cashflow.peakNet ? `${formatSignedCurrency(bundle.cashflow.peakNet.net)} (${escapeHtml(bundle.cashflow.peakNet.shortLabel)})` : '-'}</strong></div>
                  <div class="flex justify-between"><span>Low:</span><strong class="text-rose-600">${bundle.cashflow.lowNet ? `${formatSignedCurrency(bundle.cashflow.lowNet.net)} (${escapeHtml(bundle.cashflow.lowNet.shortLabel)})` : '-'}</strong></div>
                </div>
                <div class="p-2.5 bg-white border border-slate-200 rounded-lg">
                  <div class="text-[10px] font-semibold text-slate-500">Tren Savings Rate &amp; Proyeksi</div>
                  <div class="mt-1 font-bold text-slate-800">${escapeHtml(bundle.cashflow.srTrendText)}</div>
                  <div class="text-[10px] text-slate-600 mt-0.5">Proyeksi Net Thn: <strong>${formatSignedCurrency(Math.round(bundle.cashflow.annualProjNet))}</strong></div>
                </div>
              </div>
              ${renderChartPreviewBlock(charts.cashflowYoy)}
              <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                <table class="w-full text-left text-[11px]">
                  <thead class="bg-teal-600 text-white">
                    <tr>
                      <th class="px-2.5 py-1.5">Tahun (YoY)</th>
                      <th class="px-2.5 py-1.5 text-right">Pemasukan</th>
                      <th class="px-2.5 py-1.5 text-right">Pengeluaran</th>
                      <th class="px-2.5 py-1.5 text-right">Arus Bersih</th>
                      <th class="px-2.5 py-1.5 text-right">Savings Rate</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${bundle.cashflow.yoyRows.map(yr => `
                      <tr>
                        <td class="px-2.5 py-1 font-bold">${yr.year}</td>
                        <td class="px-2.5 py-1 text-right text-emerald-700">${formatCurrency(yr.inflow)}</td>
                        <td class="px-2.5 py-1 text-right text-rose-600">${formatCurrency(yr.outflow)}</td>
                        <td class="px-2.5 py-1 text-right font-bold">${formatSignedCurrency(yr.net)}</td>
                        <td class="px-2.5 py-1 text-right">${yr.savingsRate !== null ? `${yr.savingsRate.toFixed(1)}%` : '-'}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>

            ${bundle.accountBalances.rows.length > 0 ? `
              <div class="space-y-2 pt-2 border-t border-slate-200">
                <div class="text-xs font-bold text-blue-800">T2. Tren Saldo Sumber Dana / Rekening (${bundle.targetYear})</div>
                ${renderChartPreviewBlock(charts.accountBalances)}
                ${renderInsightPreviewBlock(insights.accountBalances, 'border-blue-500', 'text-blue-700', 'Analisa & Penjelasan Saldo Rekening')}
                <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                  <table class="w-full text-left text-[11px]">
                    <thead class="bg-blue-600 text-white">
                      <tr>
                        <th class="px-2.5 py-1.5">Sumber Dana</th>
                        <th class="px-2.5 py-1.5 text-right">Awal Thn</th>
                        <th class="px-2.5 py-1.5 text-right">Akhir (${escapeHtml(bundle.accountBalances.lastElapsedLabel)})</th>
                        <th class="px-2.5 py-1.5 text-right">Perubahan Thn</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${bundle.accountBalances.rows.map(ar => `
                        <tr>
                          <td class="px-2.5 py-1 font-semibold">${escapeHtml(ar.name)}</td>
                          <td class="px-2.5 py-1 text-right">${formatCurrency(ar.startBal)}</td>
                          <td class="px-2.5 py-1 text-right font-bold">${formatCurrency(ar.latestBal)}</td>
                          <td class="px-2.5 py-1 text-right font-bold ${ar.yearlyDiff >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${formatSignedCurrency(ar.yearlyDiff)} (${escapeHtml(ar.yearlyPctText)})</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            ` : ''}

            ${bundle.categoryYearly.rows.length > 0 ? `
              <div class="space-y-2 pt-2 border-t border-slate-200">
                <div class="text-xs font-bold text-rose-800">T3. Tren Kategori Pengeluaran Tahunan &amp; YoY (${bundle.targetYear} vs ${bundle.prevYear})</div>
                ${renderChartPreviewBlock(charts.categoryMonthly)}
                ${renderChartPreviewBlock(charts.categoryYoy)}
                ${renderInsightPreviewBlock(insights.categoryYearly, 'border-rose-500', 'text-rose-700', 'Analisa & Penjelasan Kategori Pengeluaran')}
                <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                  <table class="w-full text-left text-[11px]">
                    <thead class="bg-rose-600 text-white">
                      <tr>
                        <th class="px-2.5 py-1.5">Kategori</th>
                        <th class="px-2.5 py-1.5 text-right">${bundle.prevYear}</th>
                        <th class="px-2.5 py-1.5 text-right">${bundle.targetYear}</th>
                        <th class="px-2.5 py-1.5 text-right">YoY</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${bundle.categoryYearly.rows.slice(0, 8).map(cr => `
                        <tr>
                          <td class="px-2.5 py-1 font-semibold">${escapeHtml(cr.name)} <span class="text-[10px] text-slate-400">(${escapeHtml(cr.classLabel)})</span></td>
                          <td class="px-2.5 py-1 text-right">${formatCurrency(cr.prevTotal)}</td>
                          <td class="px-2.5 py-1 text-right font-bold">${formatCurrency(cr.curTotal)}</td>
                          <td class="px-2.5 py-1 text-right font-bold ${cr.yoyDiff <= 0 ? 'text-emerald-700' : 'text-rose-600'}">${escapeHtml(cr.yoyPctText)}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            ` : ''}

            <div class="space-y-2 pt-2 border-t border-slate-200">
              <div class="text-xs font-bold text-indigo-800">T4. Tren Klasifikasi Biaya Tahunan &amp; YoY (${bundle.targetYear} vs ${bundle.prevYear})</div>
              ${renderChartPreviewBlock(charts.expenseClasses)}
              ${renderInsightPreviewBlock(insights.expenseClasses, 'border-indigo-500', 'text-indigo-700', 'Analisa & Penjelasan Klasifikasi Biaya')}
              <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                <table class="w-full text-left text-[11px]">
                  <thead class="bg-indigo-600 text-white">
                    <tr>
                      <th class="px-2.5 py-1.5">Klasifikasi Biaya</th>
                      <th class="px-2.5 py-1.5 text-right">${bundle.prevYear}</th>
                      <th class="px-2.5 py-1.5 text-right">${bundle.targetYear}</th>
                      <th class="px-2.5 py-1.5 text-right">Porsi</th>
                      <th class="px-2.5 py-1.5 text-right">YoY</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${bundle.expenseClasses.yoyRows.map(cl => `
                      <tr>
                        <td class="px-2.5 py-1 font-semibold">${escapeHtml(cl.label)}</td>
                        <td class="px-2.5 py-1 text-right">${formatCurrency(cl.prevTotal)}</td>
                        <td class="px-2.5 py-1 text-right font-bold">${formatCurrency(cl.curTotal)}</td>
                        <td class="px-2.5 py-1 text-right">${cl.curShare.toFixed(1)}%</td>
                        <td class="px-2.5 py-1 text-right font-bold ${cl.yoyDiff <= 0 ? 'text-emerald-700' : 'text-rose-600'}">${escapeHtml(cl.yoyPctText)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>

            ${bundle.customParams && bundle.customParams.length > 0 ? `
              <div class="space-y-2 pt-2 border-t border-slate-200">
                <div class="text-xs font-bold text-amber-800">T5. Tren Parameter Kustom Numerik (${bundle.targetYear})</div>
                ${renderChartPreviewBlock(charts.customParams)}
                ${renderInsightPreviewBlock(insights.customParams, 'border-amber-500', 'text-amber-700', 'Analisa & Penjelasan Parameter Kustom')}
                <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                  <table class="w-full text-left text-[11px]">
                    <thead class="bg-amber-600 text-white">
                      <tr>
                        <th class="px-2.5 py-1.5">Subkategori — Parameter</th>
                        <th class="px-2.5 py-1.5 text-center">Frek.</th>
                        <th class="px-2.5 py-1.5 text-right">Rata-Rata</th>
                        <th class="px-2.5 py-1.5 text-right">Terbaru</th>
                        <th class="px-2.5 py-1.5 text-right">Tren</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      ${bundle.customParams.map(cp => `
                        <tr>
                          <td class="px-2.5 py-1 font-semibold">${escapeHtml(cp.subName)} — ${escapeHtml(cp.paramName)}</td>
                          <td class="px-2.5 py-1 text-center">${cp.count}x</td>
                          <td class="px-2.5 py-1 text-right">${escapeHtml(fmtUnitPreview(cp.avgVal, cp.metricType, cp.unit))}</td>
                          <td class="px-2.5 py-1 text-right font-bold">${escapeHtml(fmtUnitPreview(cp.latestVal, cp.metricType, cp.unit))}</td>
                          <td class="px-2.5 py-1 text-right font-bold">${escapeHtml(cp.deltaPctText)}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      `;
    }

    return `
      <div class="border border-emerald-200 rounded-xl overflow-hidden">
        <div class="bg-emerald-700 text-white text-[11px] font-bold px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
          <span>Lampiran Analisa Tren Bulanan &amp; MoM (${escapeHtml(bundle.periodLabel)})</span>
          <span class="text-[10px] font-semibold bg-white/15 px-2 py-0.5 rounded-md">Auto-Filter Bulanan</span>
        </div>
        <div class="p-3 space-y-4 bg-slate-50/40 text-[11px]">
          <div class="space-y-2">
            <div class="text-xs font-bold text-emerald-800">T1. Tren Laju Belanja Harian &amp; Target Anggaran (${escapeHtml(bundle.periodLabel)})</div>
            ${renderChartPreviewBlock(charts.dailyPacing)}
            ${renderInsightPreviewBlock(insights.dailyPacing, 'border-emerald-500', 'text-emerald-700', 'Analisa & Penjelasan Laju Belanja')}
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div class="p-2.5 bg-white border border-slate-200 rounded-lg">
                <div class="text-[10px] font-semibold text-slate-500">${escapeHtml(bundle.dailyPacing.paceTitle)}</div>
                <div class="text-sm font-extrabold text-slate-900 mt-0.5">${escapeHtml(bundle.dailyPacing.paceValText)}</div>
                <div class="text-[10px] text-slate-500 mt-0.5">${escapeHtml(bundle.dailyPacing.paceDetailText)}</div>
              </div>
              <div class="p-2.5 bg-white border border-slate-200 rounded-lg">
                <div class="text-[10px] font-semibold text-slate-500">Rata-Rata Harian &amp; Proyeksi Akhir Bulan</div>
                <div class="mt-0.5 flex justify-between"><span>Rata2/Hari Berjalan:</span><strong>${formatCurrency(Math.round(bundle.dailyPacing.avgPerElapsedDay))}</strong></div>
                <div class="flex justify-between"><span>Proyeksi Akhir Bulan:</span><strong>${formatCurrency(Math.round(bundle.dailyPacing.projectedMonthTotal))}</strong></div>
              </div>
            </div>
            ${bundle.budgetTracking.rows.length > 0 ? `
              ${renderChartPreviewBlock(charts.budgetTracking)}
              ${renderInsightPreviewBlock(insights.budgetTracking, 'border-amber-500', 'text-amber-700', 'Analisa & Penjelasan Serapan Anggaran')}
              <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                <table class="w-full text-left text-[11px]">
                  <thead class="bg-amber-600 text-white">
                    <tr>
                      <th class="px-2.5 py-1.5">Anggaran Kategori</th>
                      <th class="px-2.5 py-1.5 text-right">Batas</th>
                      <th class="px-2.5 py-1.5 text-right">Realisasi</th>
                      <th class="px-2.5 py-1.5 text-right">Serapan</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${bundle.budgetTracking.rows.map(br => `
                      <tr>
                        <td class="px-2.5 py-1 font-semibold">${escapeHtml(br.catName)}</td>
                        <td class="px-2.5 py-1 text-right">${formatCurrency(br.limit)}</td>
                        <td class="px-2.5 py-1 text-right font-bold">${formatCurrency(br.realized)}</td>
                        <td class="px-2.5 py-1 text-right font-bold ${br.usagePct > 100 ? 'text-rose-600' : 'text-emerald-700'}">${br.usagePct.toFixed(1)}% (${escapeHtml(br.status)})</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}
          </div>

          ${bundle.categoryMom.rows.length > 0 ? `
            <div class="space-y-2 pt-2 border-t border-slate-200">
              <div class="text-xs font-bold text-rose-800">T2. Perbandingan Kategori vs ${escapeHtml(bundle.prevPeriodLabel)} (MoM)</div>
              ${renderChartPreviewBlock(charts.categoryMom)}
              ${renderInsightPreviewBlock(insights.categoryMom, 'border-rose-500', 'text-rose-700', 'Analisa & Penjelasan Kategori (MoM)')}
              <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                <table class="w-full text-left text-[11px]">
                  <thead class="bg-rose-600 text-white">
                    <tr>
                      <th class="px-2.5 py-1.5">Kategori Pengeluaran</th>
                      <th class="px-2.5 py-1.5 text-right">Bln Lalu</th>
                      <th class="px-2.5 py-1.5 text-right">Bln Ini</th>
                      <th class="px-2.5 py-1.5 text-right">Selisih (MoM)</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${bundle.categoryMom.rows.slice(0, 8).map(cr => `
                      <tr>
                        <td class="px-2.5 py-1 font-semibold">${escapeHtml(cr.name)}</td>
                        <td class="px-2.5 py-1 text-right">${formatCurrency(cr.prevVal)}</td>
                        <td class="px-2.5 py-1 text-right font-bold">${formatCurrency(cr.curVal)}</td>
                        <td class="px-2.5 py-1 text-right font-bold ${cr.diff <= 0 ? 'text-emerald-700' : 'text-rose-600'}">${formatSignedCurrency(cr.diff)} (${escapeHtml(cr.pctText)})</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}

          <div class="space-y-2 pt-2 border-t border-slate-200">
            <div class="text-xs font-bold text-indigo-800">T3. Tren Klasifikasi Biaya vs ${escapeHtml(bundle.prevPeriodLabel)} (MoM)</div>
            ${renderChartPreviewBlock(charts.classMom)}
            ${renderInsightPreviewBlock(insights.classMom, 'border-indigo-500', 'text-indigo-700', 'Analisa & Penjelasan Klasifikasi Biaya (MoM)')}
            <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
              <table class="w-full text-left text-[11px]">
                <thead class="bg-indigo-600 text-white">
                  <tr>
                    <th class="px-2.5 py-1.5">Klasifikasi Biaya</th>
                    <th class="px-2.5 py-1.5 text-right">Bln Lalu</th>
                    <th class="px-2.5 py-1.5 text-right">Bln Ini</th>
                    <th class="px-2.5 py-1.5 text-right">MoM</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${bundle.classMom.rows.map(cl => `
                    <tr>
                      <td class="px-2.5 py-1 font-semibold">${escapeHtml(cl.label)}</td>
                      <td class="px-2.5 py-1 text-right">${formatCurrency(cl.prevVal)}</td>
                      <td class="px-2.5 py-1 text-right font-bold">${formatCurrency(cl.curVal)}</td>
                      <td class="px-2.5 py-1 text-right font-bold ${cl.diff <= 0 ? 'text-emerald-700' : 'text-rose-600'}">${escapeHtml(cl.pctText)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>

          ${bundle.accountMom.rows.length > 0 ? `
            <div class="space-y-2 pt-2 border-t border-slate-200">
              <div class="text-xs font-bold text-blue-800">T4. Perubahan Saldo Rekening (MoM)</div>
              ${renderChartPreviewBlock(charts.accountMom)}
              ${renderInsightPreviewBlock(insights.accountMom, 'border-blue-500', 'text-blue-700', 'Analisa & Penjelasan Saldo Rekening (MoM)')}
              <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                <table class="w-full text-left text-[11px]">
                  <thead class="bg-blue-600 text-white">
                    <tr>
                      <th class="px-2.5 py-1.5">Rekening</th>
                      <th class="px-2.5 py-1.5 text-right">Akhir ${escapeHtml(bundle.prevPeriodLabel)}</th>
                      <th class="px-2.5 py-1.5 text-right">Arus Bersih</th>
                      <th class="px-2.5 py-1.5 text-right">Akhir ${escapeHtml(bundle.periodLabel)}</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${bundle.accountMom.rows.map(ar => `
                      <tr>
                        <td class="px-2.5 py-1 font-semibold">${escapeHtml(ar.name)}</td>
                        <td class="px-2.5 py-1 text-right">${formatCurrency(ar.prevBal)}</td>
                        <td class="px-2.5 py-1 text-right font-bold ${ar.netDelta >= 0 ? 'text-emerald-700' : 'text-rose-600'}">${formatSignedCurrency(ar.netDelta)}</td>
                        <td class="px-2.5 py-1 text-right font-bold">${formatCurrency(ar.curBal)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}

          ${bundle.customParams && bundle.customParams.length > 0 ? `
            <div class="space-y-2 pt-2 border-t border-slate-200">
              <div class="text-xs font-bold text-amber-800">T5. Parameter Kustom Bulan Ini vs Historis</div>
              ${renderChartPreviewBlock(charts.customParams)}
              ${renderInsightPreviewBlock(insights.customParams, 'border-amber-500', 'text-amber-700', 'Analisa & Penjelasan Parameter Kustom')}
              <div class="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                <table class="w-full text-left text-[11px]">
                  <thead class="bg-amber-600 text-white">
                    <tr>
                      <th class="px-2.5 py-1.5">Subkategori — Parameter</th>
                      <th class="px-2.5 py-1.5 text-center">Frek.</th>
                      <th class="px-2.5 py-1.5 text-right">Rata2 Bulan Ini</th>
                      <th class="px-2.5 py-1.5 text-right">Rata2 Historis</th>
                      <th class="px-2.5 py-1.5 text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100">
                    ${bundle.customParams.map(cp => `
                      <tr>
                        <td class="px-2.5 py-1 font-semibold">${escapeHtml(cp.subName)} — ${escapeHtml(cp.paramName)}</td>
                        <td class="px-2.5 py-1 text-center">${cp.count}x</td>
                        <td class="px-2.5 py-1 text-right font-bold">${escapeHtml(fmtUnitPreview(cp.curAvg, cp.metricType, cp.unit))}</td>
                        <td class="px-2.5 py-1 text-right">${escapeHtml(fmtUnitPreview(cp.histAvg, cp.metricType, cp.unit))}</td>
                        <td class="px-2.5 py-1 text-right font-bold">${escapeHtml(cp.deltaPctText)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  };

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

      ${renderTrendPreviewMirror(tb)}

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
  const usedImportIds = new Set(Array.isArray(transactions) ? transactions.map(t => String(t.id)) : []);

  (candidateRows || []).forEach((r, idx) => {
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
    const splits = Array.isArray(r.splits) ? r.splits : undefined;
    const pendingNewCatName = r.pendingNewCatName || '';

    if (!dateStr || amount <= 0 || !accountId) return;

    const splitSig = Array.isArray(splits) && splits.length >= 2
      ? splits.map(s => `${(s.pendingNewCatName || s.categoryId || '').toLowerCase()}:${(s.subcategory || '').toLowerCase()}:${Math.round(parseFloat(s.amount) || 0)}`).join('|')
      : '';

    const isDuplicateLocal = transactions.some(t => {
      if (t.date !== dateStr) return false;
      if (Math.abs((parseFloat(t.amount) || 0) - amount) >= 0.01) return false;
      if (t.type !== type || t.accountId !== accountId) return false;
      if ((t.toAccountId || null) !== (toAccountId || null)) return false;
      if (Math.abs((parseFloat(t.adminFee) || 0) - adminFee) >= 0.01) return false;
      if ((t.note || '').trim().toLowerCase() !== note.trim().toLowerCase()) return false;
      if (splitSig) {
        const localSplitSig = Array.isArray(t.splits) && t.splits.length >= 2
          ? t.splits.map(s => `${(s.categoryId || '').toLowerCase()}:${(s.subcategory || '').toLowerCase()}:${Math.round(parseFloat(s.amount) || 0)}`).join('|')
          : '';
        return localSplitSig === splitSig;
      }
      return (t.subcategory || '').trim().toLowerCase() === subcategory.trim().toLowerCase();
    });

    const txFingerprint = `${dateStr}_${amount}_${type}_${accountId}_${toAccountId || ''}_${adminFee}_${note.trim().toLowerCase()}_${splitSig || subcategory.trim().toLowerCase()}`;
    const isDuplicateInFile = seenInImport.has(txFingerprint);

    if (isDuplicateLocal || isDuplicateInFile) {
      duplicateCount++;
    } else {
      seenInImport.add(txFingerprint);
      let rowId = (r.id !== undefined && r.id !== null) ? String(r.id).trim() : '';
      if (!rowId || usedImportIds.has(rowId)) {
        rowId = typeof generateUniqueTxId === 'function'
          ? generateUniqueTxId()
          : ('tx-' + Date.now() + '-' + idx + '-' + Math.random().toString(36).slice(2, 6));
        while (usedImportIds.has(rowId)) {
          rowId = typeof generateUniqueTxId === 'function'
            ? generateUniqueTxId()
            : ('tx-' + Date.now() + '-' + idx + '-' + Math.random().toString(36).slice(2, 8));
        }
      }
      usedImportIds.add(rowId);
      newRows.push({
        id: rowId,
        date: dateStr,
        type,
        accountId,
        toAccountId,
        categoryId,
        pendingNewCatName,
        subcategory,
        splits,
        tags,
        amount,
        adminFee,
        note,
        accName: r.accName || (accounts.find(a => a.id === accountId)?.name || 'Rekening'),
        catName: r.catName || (type === 'transfer' ? 'Transfer' : (pendingNewCatName || categories.find(c => c.id === categoryId)?.name || 'Kategori'))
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
        if (!toAccountId && acc) {
          toAccountId = fallbackAccounts.find(a => a.id !== acc.id)?.id
            || accounts.find(a => a.id !== acc.id)?.id
            || null;
        }
        if (acc && (!toAccountId || toAccountId === acc.id)) {
          type = 'expense';
          toAccountId = null;
        }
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
      let subcategory = String(r['Subkategori'] || r.Subcategory || '').trim();
      let catId = '';
      let pendingNewCatName = '';
      let parsedSplits = undefined;

      if (type !== 'transfer') {
        if (/^Split\s*\(\d+\s*Kategori\)$/i.test(catName) && subcategory.includes('|')) {
          const splitItems = [];
          subcategory.split('|').forEach(seg => {
            const cleanSeg = seg.trim();
            const colonIdx = cleanSeg.lastIndexOf(':');
            if (colonIdx <= 0) return;
            const left = cleanSeg.slice(0, colonIdx).trim();
            const right = cleanSeg.slice(colonIdx + 1).trim();
            const splitAmtNum = typeof parseFlexibleNumber === 'function' ? parseFlexibleNumber(right) : parseFloat(right.replace(/[^\d.-]/g, ''));
            const splitAmt = Math.abs(Number.isFinite(splitAmtNum) ? splitAmtNum : 0);
            if (splitAmt <= 0) return;

            let sCatName = left;
            let sSub = '';
            const parenMatch = left.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
            if (parenMatch) {
              sCatName = parenMatch[1].trim();
              sSub = parenMatch[2].trim();
            }
            const existingSplitCat = categories.find(c => c.name.toLowerCase() === sCatName.toLowerCase() && c.type === type);
            splitItems.push({
              categoryId: existingSplitCat ? existingSplitCat.id : '',
              pendingNewCatName: existingSplitCat ? '' : sCatName,
              subcategory: sSub,
              amount: splitAmt
            });
          });
          if (splitItems.length >= 2) {
            parsedSplits = splitItems;
            const primary = [...splitItems].sort((a, b) => b.amount - a.amount)[0];
            catId = primary.categoryId;
            pendingNewCatName = primary.pendingNewCatName;
            subcategory = primary.subcategory;
          }
        }

        if (!parsedSplits) {
          const cat = categories.find(c => c.name.toLowerCase() === catName.toLowerCase() && c.type === type);
          if (cat) {
            catId = cat.id;
          } else {
            pendingNewCatName = catName;
          }
        }
      }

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
        pendingNewCatName,
        subcategory,
        splits: parsedSplits,
        tags: extractedTags,
        amount,
        adminFee,
        note,
        accName: acc.name,
        catName: parsedSplits ? `Split (${parsedSplits.length} Kategori)` : catName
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
    reader.onload = async function(evt) {
      try {
        if (typeof ensureXlsxLoaded === 'function') {
          await ensureXlsxLoaded();
        }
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
    if (typeof syncSearchableSelectDisplay === 'function') syncSearchableSelectDisplay('ext-default-account');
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
      const existing = categories.find(c => c.type === item.type && c.name.toLowerCase() === item.newCategoryName.toLowerCase());
      if (existing) {
        item.categoryId = existing.id;
        item.catName = existing.name;
      } else {
        item.pendingNewCatName = item.newCategoryName;
        item.catName = item.newCategoryName;
      }
    }
  });

  closeModal('external-import-mapper-modal');
  prepareTxImportPreview(mapped, dataRowsCount);
}

function resolveOrCreateImportCategoryId(type, categoryId, pendingName) {
  if (categoryId && categories.some(c => c.id === categoryId)) return categoryId;
  const rawName = String(pendingName || '').trim() || 'Lain-lain';
  const cleanName = typeof toSmartTitleCase === 'function' ? toSmartTitleCase(rawName) : rawName;
  let existing = categories.find(c => c.type === type && c.name.toLowerCase() === cleanName.toLowerCase());
  if (!existing) {
    existing = {
      id: typeof generateUniqueTxId === 'function'
        ? generateUniqueTxId('cat')
        : ('cat-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
      name: cleanName,
      type,
      expenseClass: type === 'income' ? 'fixed' : 'dynamic',
      subcategories: []
    };
    categories.push(existing);
  }
  return existing.id;
}

function executeConfirmedTxImport() {
  if (!pendingTxImportList || pendingTxImportList.length === 0) {
    closeModal('import-tx-preview-modal');
    return;
  }

  const nowTs = Date.now();
  const nowIso = new Date(nowTs).toISOString();
  let importedCount = 0;

  pendingTxImportList.forEach((t, idx) => {
    let effType = t.type || 'expense';
    let effToAccId = effType === 'transfer' ? (t.toAccountId || null) : null;
    if (effType === 'transfer' && (!effToAccId || String(effToAccId) === String(t.accountId))) {
      effType = 'expense';
      effToAccId = null;
    }

    let finalCatId = t.categoryId || '';
    let finalSplits = undefined;
    if (effType !== 'transfer') {
      if (Array.isArray(t.splits) && t.splits.length >= 2) {
        finalSplits = t.splits.map(s => ({
          categoryId: resolveOrCreateImportCategoryId(effType, s.categoryId, s.pendingNewCatName),
          subcategory: s.subcategory || '',
          amount: s.amount || 0
        }));
        const primary = [...finalSplits].sort((a, b) => b.amount - a.amount)[0];
        finalCatId = primary.categoryId;
      } else {
        finalCatId = resolveOrCreateImportCategoryId(effType, t.categoryId, t.pendingNewCatName);
      }
    }
    const rawTxObj = {
      id: t.id,
      date: t.date,
      type: effType,
      accountId: t.accountId,
      toAccountId: effToAccId,
      categoryId: effType === 'transfer' ? '' : finalCatId,
      subcategory: effType === 'transfer' ? '' : (t.subcategory || ''),
      tags: Array.isArray(t.tags) ? [...t.tags] : [],
      amount: t.amount,
      adminFee: effType === 'transfer' ? (parseFloat(t.adminFee) || 0) : 0,
      note: t.note,
      createdAt: nowTs + idx,
      updatedAt: nowIso
    };
    if (finalSplits) rawTxObj.splits = finalSplits;
    const txObj = typeof sanitizeTxRecord === 'function' ? sanitizeTxRecord(rawTxObj) : rawTxObj;
    if (txObj && !transactions.some(existing => existing.id === txObj.id)) {
      transactions.unshift(txObj);
      importedCount++;
    }
  });

  pendingTxImportList = [];

  persistState(true);
  if (typeof DesktopBridge !== 'undefined' && DesktopBridge.isTauriDesktopRuntime?.()) {
    DesktopBridge.notifyDataChanged();
  }
  renderAll();
  closeModal('import-tx-preview-modal');
  showAppAlert(`Berhasil mengimpor ${importedCount} transaksi baru. Seluruh data duplikat berhasil dilewati!`, 'Impor Selesai');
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

async function exportCategoriesToExcel() {
  cleanupPendingExportPreviewUrl();
  try {
    if (typeof ensureXlsxLoaded === 'function') {
      await ensureXlsxLoaded();
    }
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
  reader.onload = async function(evt) {
    try {
      if (typeof ensureXlsxLoaded === 'function') {
        await ensureXlsxLoaded();
      }
      const data = new Uint8Array(evt.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet);

      if (rows.length === 0) {
        showAppAlert('File Excel kategori kosong.');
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
                newSubcategories.push({ catName: existing.name, catType: existing.type, subName: sub });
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
                <span class="text-[10px] text-emerald-700">${c.subcategories.length > 0 ? `Sub: ${c.subcategories.map(s => escapeHtml(s)).join(', ')}` : 'Tanpa subkategori awal'}</span>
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
      showAppAlert('Gagal membaca file Excel kategori.');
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

  // 2. Tambah subkategori baru ke kategori yang sudah ada (cocokkan nama dan tipe)
  newSubcategories.forEach(s => {
    const cat = categories.find(c =>
      c.name.toLowerCase() === s.catName.toLowerCase() &&
      (!s.catType || c.type === s.catType)
    );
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
  showAppAlert(`Berhasil mengimpor! ${totalAdded} item baru berhasil ditambahkan.`, 'Impor Kategori Selesai');
}
