import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

function waitForImages(root: HTMLElement): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img'));
  return Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      });
    })
  ).then(() => undefined);
}

/**
 * Generates a razor-sharp multi-page A4 PDF from explicit `.voucher-a4-page` nodes.
 * Uses 2.5× lossless PNG capture and strips Tailwind v4 oklch() tokens on the clone
 * so borders, thin Urdu diacritics, and embedded QR codes stay crisp with zero clipping.
 */
export async function exportVoucherPagesToPdf(
  container: HTMLElement,
  filename: string
): Promise<void> {
  const pages = Array.from(container.querySelectorAll<HTMLElement>('.voucher-a4-page'));
  if (pages.length === 0) {
    throw new Error('No voucher pages found to export.');
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  await waitForImages(container);

  // Brief settle tick ensures Urdu Nastaliq webfont glyphs finish layout before capture
  await new Promise((resolve) => window.setTimeout(resolve, 120));

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  for (let i = 0; i < pages.length; i += 1) {
    const pageEl = pages[i];
    const canvas = await html2canvas(pageEl, {
      scale: 2.5,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      width: 794,
      height: 1123,
      windowWidth: 900,
      onclone: (clonedDoc) => {
        const styleTags = Array.from(clonedDoc.querySelectorAll('style'));
        styleTags.forEach((tag) => {
          if (tag.textContent && tag.textContent.includes('oklch(')) {
            tag.textContent = tag.textContent.replace(/oklch\([^)]*\)/g, '#1f2937');
          }
        });
        clonedDoc.documentElement.style.background = '#ffffff';
        clonedDoc.body.style.background = '#ffffff';
        const clonedPages = Array.from(clonedDoc.querySelectorAll<HTMLElement>('.voucher-a4-page'));
        clonedPages.forEach((p) => {
          p.style.boxShadow = 'none';
          p.style.border = 'none';
          p.style.margin = '0';
        });
      },
    });

    const imgData = canvas.toDataURL('image/png');
    if (i > 0) {
      pdf.addPage('a4', 'portrait');
    }
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
  }

  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'Umrah_Voucher.pdf';
  pdf.save(safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`);
}

export function triggerPrintVoucher(): void {
  if (typeof window !== 'undefined') {
    window.print();
  }
}

/**
 * Generates a compact multi-page A4 Landscape PDF from `.manifest-a4-page` nodes
 * for authorized airport staff verification sheets containing all 13 passenger columns.
 */
export async function exportManifestPagesToPdf(
  container: HTMLElement,
  filename: string
): Promise<void> {
  const pages = Array.from(container.querySelectorAll<HTMLElement>('.manifest-a4-page'));
  if (pages.length === 0) {
    throw new Error('No airport manifest pages found to export.');
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  await waitForImages(container);
  await new Promise((resolve) => window.setTimeout(resolve, 120));

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  for (let i = 0; i < pages.length; i += 1) {
    const pageEl = pages[i];
    const canvas = await html2canvas(pageEl, {
      scale: 2.2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: '#ffffff',
      logging: false,
      width: 1123,
      height: 794,
      windowWidth: 1200,
      onclone: (clonedDoc) => {
        const styleTags = Array.from(clonedDoc.querySelectorAll('style'));
        styleTags.forEach((tag) => {
          if (tag.textContent && tag.textContent.includes('oklch(')) {
            tag.textContent = tag.textContent.replace(/oklch\([^)]*\)/g, '#1f2937');
          }
        });
        clonedDoc.documentElement.style.background = '#ffffff';
        clonedDoc.body.style.background = '#ffffff';
        const clonedPages = Array.from(clonedDoc.querySelectorAll<HTMLElement>('.manifest-a4-page'));
        clonedPages.forEach((p) => {
          p.style.boxShadow = 'none';
          p.style.border = 'none';
          p.style.margin = '0';
        });
      },
    });

    const imgData = canvas.toDataURL('image/png');
    if (i > 0) {
      pdf.addPage('a4', 'landscape');
    }
    pdf.addImage(imgData, 'PNG', 0, 0, 297, 210, undefined, 'FAST');
  }

  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'Airport_Manifest.pdf';
  pdf.save(safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`);
}
