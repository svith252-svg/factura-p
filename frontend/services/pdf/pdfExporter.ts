import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { buildQuoteA4Html, type QuotePdfSnapshot } from '@/services/pdf/quoteA4Html';
import { buildReceiptA4Html, type ReceiptPdfSnapshot } from '@/services/pdf/receiptA4Html';
import { buildReceiptTicketHtml } from '@/services/pdf/receiptTicketHtml';

async function renderAndShareHtml(html: string, title: string, widthPx?: number, heightPx?: number): Promise<string> {
  const { uri } = await Print.printToFileAsync({
    html,
    width: widthPx,
    height: heightPx,
  });
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: title,
      UTI: 'com.adobe.pdf',
    });
  }
  return uri;
}

export async function exportQuoteA4Pdf(snapshot: QuotePdfSnapshot): Promise<string> {
  const html = buildQuoteA4Html(snapshot);
  return renderAndShareHtml(html, `Presupuesto ${snapshot.quoteMeta.quoteNumber || snapshot.quoteMeta.localCode}`);
}

export async function exportReceiptA4Pdf(snapshot: ReceiptPdfSnapshot): Promise<string> {
  const html = buildReceiptA4Html(snapshot);
  return renderAndShareHtml(html, `Comprobante ${snapshot.documentMeta.fullNumber || snapshot.documentMeta.localReceiptCode}`);
}

export async function exportReceiptTicketPdf(snapshot: ReceiptPdfSnapshot, widthMm: 80 | 58 = 80): Promise<string> {
  const html = buildReceiptTicketHtml(snapshot, widthMm);
  const widthPts = widthMm === 58 ? 164 : 226;
  return renderAndShareHtml(
    html,
    `Ticket ${snapshot.documentMeta.fullNumber || snapshot.documentMeta.localReceiptCode}`,
    widthPts
  );
}
