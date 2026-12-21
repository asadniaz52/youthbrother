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
 * Generates a print-ready multi-page A4 PDF from explicit `.voucher-a4-page` nodes.
 * Preserves crisp Urdu RTL shaping, classic black table borders, repeating headers,
 * embedded Youth Brothers logo, and high-resolution QR code.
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

  const pdf = new jsPDF({
    orientation: 'portrait',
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
      onclone: (clonedDoc) => {
        // Remove Tailwind v4 oklch CSS variables from cloned root so html2canvas never throws parsing errors
        const styleTags = Array.from(clonedDoc.querySelectorAll('style'));
        styleTags.forEach((tag) => {
          if (tag.textContent && tag.textContent.includes('oklch(')) {
            tag.textContent = tag.textContent.replace(/oklch\([^)]*\)/g, '#1f2937');
          }
        });
        clonedDoc.documentElement.style.background = '#ffffff';
        clonedDoc.body.style.background = '#ffffff';
      },
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    if (i > 0) {
      pdf.addPage('a4', 'portrait');
    }
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  }

  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'Umrah_Voucher.pdf';
  pdf.save(safeName.endsWith('.pdf') ? safeName : `${safeName}.pdf`);
}

export function triggerPrintVoucher(): void {
  if (typeof window !== 'undefined') {
    window.print();
  }
}
