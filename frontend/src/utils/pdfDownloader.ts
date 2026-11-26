import html2pdf from 'html2pdf.js';

function getHtml2Pdf(): any {
  if (typeof (html2pdf as any) === 'function') {
    return html2pdf;
  }
  if (typeof (html2pdf as any)?.default === 'function') {
    return (html2pdf as any).default;
  }
  if (typeof (window as any)?.html2pdf === 'function') {
    return (window as any).html2pdf;
  }
  return html2pdf;
}

export async function downloadLetterAsPdf(
  letterHtmlOrUrl: string,
  filename: string,
  serverDownloadUrl?: string
): Promise<void> {
  const safeFilename = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  let content = letterHtmlOrUrl || '';

  // If passed an API view or content URL (or empty with view URL), fetch full HTML
  if (content.startsWith('/api') || content.startsWith('http')) {
    try {
      const res = await fetch(content);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const fullText = await res.text();
      const parser = new DOMParser();
      const doc = parser.parseFromString(fullText, 'text/html');
      const inner = doc.querySelector('.container') || doc.querySelector('.legal-doc') || doc.body;
      content = inner.innerHTML;
    } catch (e) {
      console.warn('[PDF Download] Failed to fetch HTML by URL, falling back to server download', e);
      if (serverDownloadUrl) {
        triggerBrowserDownload(serverDownloadUrl, safeFilename);
        return;
      }
      throw e;
    }
  }

  // Create hidden on-viewport container so html2canvas computes exact A4 widths without clipping
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '0';
  host.style.top = '0';
  host.style.width = '680px';
  host.style.opacity = '0';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-1';
  host.style.overflow = 'visible';

  const container = document.createElement('div');
  container.className = 'pdf-export-wrapper';
  container.innerHTML = content;

  // Remove any action bars, buttons, scripts, or embedded style tags that conflict
  const removeElements = container.querySelectorAll('.action-bar, button, script, iframe');
  removeElements.forEach(el => el.remove());

  // Clean A4 printable typography matching print view
  container.style.width = '680px';
  container.style.maxWidth = '680px';
  container.style.padding = '8px 12px';
  container.style.boxSizing = 'border-box';
  container.style.backgroundColor = '#ffffff';
  container.style.color = '#000000';
  container.style.fontFamily = '"Times New Roman", Times, Georgia, serif';
  container.style.fontSize = '11.5pt';
  container.style.lineHeight = '1.4';

  // Normalize paragraphs and lists
  container.querySelectorAll('p').forEach(p => {
    const el = p as HTMLElement;
    if (!el.style.marginBottom) {
      el.style.marginBottom = '7pt';
    }
  });
  container.querySelectorAll('ul').forEach(ul => {
    const el = ul as HTMLElement;
    el.style.listStyleType = 'disc';
    el.style.paddingLeft = '20pt';
    el.style.marginBottom = '8pt';
  });
  container.querySelectorAll('ol').forEach(ol => {
    const el = ol as HTMLElement;
    el.style.listStyleType = 'decimal';
    el.style.paddingLeft = '20pt';
    el.style.marginBottom = '8pt';
  });
  container.querySelectorAll('li').forEach(li => {
    (li as HTMLElement).style.marginBottom = '4pt';
  });

  // Apply borders ONLY to statutory content tables (NOT invisible Place/Signature layout tables!)
  container.querySelectorAll('table').forEach(table => {
    const tbl = table as HTMLElement;
    tbl.style.width = '100%';
    tbl.style.borderCollapse = 'collapse';
    if (table.classList.contains('content-table') || table.closest('.letter-body-content')) {
      tbl.style.tableLayout = 'fixed';
      tbl.style.margin = '12pt 0';
      tbl.style.fontSize = '9.5pt';
      tbl.style.lineHeight = '1.25';
      table.querySelectorAll('th, td').forEach(c => {
        const cell = c as HTMLElement;
        cell.style.border = '1px solid #000000';
        cell.style.padding = '4pt 6pt';
        cell.style.textAlign = 'left';
        cell.style.verticalAlign = 'top';
        cell.style.wordWrap = 'break-word';
      });
    } else {
      // Layout table (e.g. Place/Date left + Signature right): keep borderless and avoid page split
      tbl.style.pageBreakInside = 'avoid';
      tbl.style.breakInside = 'avoid';
      table.querySelectorAll('th, td').forEach(c => {
        (c as HTMLElement).style.border = 'none';
      });
    }
  });

  container.querySelectorAll('tr').forEach(tr => {
    (tr as HTMLElement).style.pageBreakInside = 'avoid';
    (tr as HTMLElement).style.breakInside = 'avoid';
  });

  container.querySelectorAll('.signature-container').forEach(s => {
    const el = s as HTMLElement;
    el.style.height = '55px';
    el.style.maxWidth = '200px';
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'flex-start';
    el.style.margin = '4pt 0';
    el.style.pageBreakInside = 'avoid';
    el.style.breakInside = 'avoid';
  });

  container.querySelectorAll('.signature-container img, img').forEach(img => {
    const el = img as HTMLImageElement;
    el.style.maxHeight = '55px';
    el.style.maxWidth = '180px';
    el.style.objectFit = 'contain';
    el.style.verticalAlign = 'middle';
  });

  host.appendChild(container);
  document.body.appendChild(host);

  try {
    const opt = {
      margin: [18, 16, 18, 16], // Standard A4 margins in mm (top, left, bottom, right)
      filename: safeFilename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        scrollX: 0,
        scrollY: 0,
        windowWidth: 680
      },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.signature-container'] }
    };

    const h2p = getHtml2Pdf();
    if (typeof h2p !== 'function') {
      throw new Error('html2pdf function not available');
    }

    const worker = h2p().set(opt).from(container).toPdf();
    const pdf = await worker.get('pdf');
    const totalPages = pdf.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      pdf.setFont('times', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(80, 80, 80);
      pdf.text(`Page ${i} of ${totalPages}`, 16, 10);
    }
    pdf.save(safeFilename);
  } catch (err) {
    console.error('[html2pdf error, triggering server download fallback]:', err);
    if (serverDownloadUrl) {
      triggerBrowserDownload(serverDownloadUrl, safeFilename);
    } else {
      throw err;
    }
  } finally {
    if (document.body.contains(host)) {
      document.body.removeChild(host);
    }
  }
}

function triggerBrowserDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
