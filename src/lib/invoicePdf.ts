import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { InvoiceRecord } from '../types.ts';

function formatInr(amount: number): string {
  const formatted = Number.isInteger(amount)
    ? amount.toLocaleString('en-IN')
    : amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `Rs. ${formatted}`;
}

export function downloadInvoicePdf(invoice: InvoiceRecord): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;

  // Forest-green masthead band
  doc.setFillColor(17, 60, 43); // #113C2B
  doc.rect(0, 0, pageWidth, 42, 'F');

  doc.setTextColor(246, 244, 237); // #F6F4ED
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(21);
  doc.text('Twiggy Genie', margin, 18);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(168, 217, 108); // #A8D96C fresh lime
  doc.text('Cravings Meet Intelligence', margin, 24);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(200, 224, 212);
  doc.text('Official Tax Invoice & Order Receipt · Automated Commerce Engine', margin, 30);

  // Right-aligned invoice identifier & payment status
  doc.setTextColor(132, 204, 22); // #84CC16
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  const statusLabel =
    invoice.paymentStatus === 'REFUNDED'
      ? 'STATUS: REFUNDED'
      : invoice.paymentStatus === 'COD_PENDING'
        ? 'STATUS: COD PENDING'
        : invoice.paymentStatus === 'PENDING'
          ? 'STATUS: PENDING'
          : invoice.paymentStatus === 'FAILED'
            ? 'STATUS: FAILED'
            : 'STATUS: PAID';
  doc.text(statusLabel, pageWidth - margin, 16, {
    align: 'right',
  });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.text(invoice.invoiceNumber, pageWidth - margin, 23, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(220, 232, 225);
  const issuedDate = new Date(invoice.issuedAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  doc.text(`Issued: ${issuedDate}`, pageWidth - margin, 29.5, { align: 'right' });
  doc.text(`Order: ${invoice.orderId}`, pageWidth - margin, 34.5, { align: 'right' });

  // Warm cream metadata band
  const metaY = 50;
  doc.setFillColor(246, 244, 237);
  doc.roundedRect(margin, metaY, pageWidth - margin * 2, 34, 3, 3, 'F');
  doc.setDrawColor(226, 223, 211);
  doc.roundedRect(margin, metaY, pageWidth - margin * 2, 34, 3, 3, 'S');

  const colLeftX = margin + 6;
  const colRightX = pageWidth / 2 + 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(17, 60, 43);
  doc.text('BILLED TO', colLeftX, metaY + 8);
  doc.text('FULFILLED BY', colRightX, metaY + 8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(24, 32, 28);
  doc.text(invoice.customerName || 'Valued Guest', colLeftX, metaY + 14.5);
  doc.text(invoice.restaurantName, colRightX, metaY + 14.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(85, 97, 91);
  if (invoice.customerEmail) {
    doc.text(invoice.customerEmail, colLeftX, metaY + 20);
  }
  const addrLines = doc.splitTextToSize(invoice.deliveryAddress, pageWidth / 2 - margin - 12);
  doc.text(addrLines.slice(0, 2), colLeftX, metaY + (invoice.customerEmail ? 25 : 20));

  doc.text(`${invoice.restaurantId} · ${invoice.restaurantCity}`, colRightX, metaY + 20);
  doc.text(`Delivery Distance: ${invoice.distanceKm} km`, colRightX, metaY + 25);
  doc.text(
    `Payment: ${invoice.paymentMethod}${invoice.paymentRef ? ` (${invoice.paymentRef.slice(0, 18)})` : ''}`,
    colRightX,
    metaY + 30,
  );

  // Itemized dish table
  const tableRows = invoice.items.map((item, index) => [
    String(index + 1),
    `${item.name}${item.jainFriendly ? ' (Jain)' : ''}`,
    String(item.quantity),
    formatInr(item.unitPrice),
    formatInr(item.lineTotal),
  ]);

  autoTable(doc, {
    startY: metaY + 42,
    head: [['#', 'Dish Description', 'Qty', 'Unit Price', 'Amount']],
    body: tableRows,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9.5,
      cellPadding: 3.8,
      textColor: [24, 32, 28],
      lineColor: [226, 223, 211],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [17, 60, 43],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    alternateRowStyles: {
      fillColor: [250, 249, 244],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 12 },
      1: { halign: 'left' },
      2: { halign: 'center', cellWidth: 16 },
      3: { halign: 'right', cellWidth: 32 },
      4: { halign: 'right', cellWidth: 34, fontStyle: 'bold' },
    },
  });

  // Totals summary box positioned below table
  const finalTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 150;
  let y = finalTableY + 10;

  if (y > 235) {
    doc.addPage();
    y = 20;
  }

  const boxWidth = 88;
  const boxX = pageWidth - margin - boxWidth;

  const summaryRows: Array<{ label: string; value: string; accent?: 'discount' | 'total' }> = [
    { label: 'Item Subtotal', value: formatInr(invoice.subtotal) },
  ];

  if (invoice.discountAmount > 0) {
    summaryRows.push({
      label: invoice.discountLabel ? `Discount (${invoice.discountLabel})` : 'Discount',
      value: `- ${formatInr(invoice.discountAmount)}`,
      accent: 'discount',
    });
  }

  if ((invoice.rewardDiscount ?? 0) > 0) {
    summaryRows.push({
      label: invoice.rewardCode ? `Genie Reward (${invoice.rewardCode})` : 'Genie Reward Voucher',
      value: `- ${formatInr(invoice.rewardDiscount!)}`,
      accent: 'discount',
    });
  }

  if ((invoice.coinsDiscount ?? 0) > 0) {
    summaryRows.push({
      label: `Genie Coins (${invoice.coinsRedeemed ?? 0} coins)`,
      value: `- ${formatInr(invoice.coinsDiscount!)}`,
      accent: 'discount',
    });
  }

  if (
    invoice.discountAmount > 0 ||
    (invoice.rewardDiscount ?? 0) > 0 ||
    (invoice.coinsDiscount ?? 0) > 0
  ) {
    summaryRows.push({ label: 'Taxable Amount', value: formatInr(invoice.taxableAmount) });
  }

  summaryRows.push(
    { label: 'CGST (2.5%)', value: formatInr(invoice.cgst) },
    { label: 'SGST (2.5%)', value: formatInr(invoice.sgst) },
    { label: `Delivery Charges (${invoice.distanceKm} km)`, value: formatInr(invoice.deliveryFee) },
  );

  // Draw summary rows
  doc.setFontSize(9.2);
  const labelMaxWidth = boxWidth - 32;
  for (const row of summaryRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(row.accent === 'discount' ? 17 : 85, row.accent === 'discount' ? 96 : 97, row.accent === 'discount' ? 60 : 91);
    const wrapped = doc.splitTextToSize(row.label, labelMaxWidth) as string[];
    doc.text(wrapped, boxX, y);

    doc.setFont('helvetica', row.accent === 'discount' ? 'bold' : 'normal');
    doc.setTextColor(row.accent === 'discount' ? 17 : 24, row.accent === 'discount' ? 96 : 32, row.accent === 'discount' ? 60 : 28);
    doc.text(row.value, pageWidth - margin, y, { align: 'right' });
    y += Math.max(6.2, wrapped.length * 4.5 + 1.5);
  }

  // Final payable band
  y += 2;
  doc.setFillColor(17, 60, 43);
  doc.roundedRect(boxX - 4, y - 5, boxWidth + 4, 12.5, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Final Payable', boxX, y + 3);
  doc.setTextColor(132, 204, 22);
  doc.setFontSize(11.5);
  doc.text(formatInr(invoice.finalTotal), pageWidth - margin - 2, y + 3, { align: 'right' });

  // Left-side payment verification note
  doc.setTextColor(85, 97, 91);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('PAYMENT & VERIFICATION', margin, finalTableY + 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const noteText =
    invoice.paymentStatus === 'REFUNDED'
      ? 'This order was cancelled and the bill status is marked REFUNDED. No further payment is due.'
      : invoice.paymentStatus === 'COD_PENDING'
        ? 'Cash on Delivery selected. Please pay the final payable amount upon arrival. Invoice status updates to PAID upon delivery.'
        : 'Thank you for ordering with Twiggy Genie. Every dish was checked against your saved dietary and allergen rules before confirmation.';
  doc.text(doc.splitTextToSize(noteText, pageWidth - boxWidth - margin * 2 - 10), margin, finalTableY + 16.5);

  // Quiet footer
  const footerY = doc.internal.pageSize.getHeight() - 14;
  doc.setDrawColor(226, 223, 211);
  doc.line(margin, footerY - 5, pageWidth - margin, footerY - 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(110, 120, 114);
  doc.text(
    'This is a computer-generated invoice issued automatically by Twiggy Genie and requires no physical signature.',
    pageWidth / 2,
    footerY,
    { align: 'center' },
  );

  doc.save(`TwiggyGenie-Invoice-${invoice.invoiceNumber}.pdf`);
}
