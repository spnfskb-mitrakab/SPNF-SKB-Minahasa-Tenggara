import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { InstitutionProfile } from '../types';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export interface OfficialDocSection {
  heading: string;
  body: string;
}

export interface OfficialTableData {
  headers: string[];
  rows: Array<Array<string | number>>;
}

export interface OfficialDocumentPayload {
  filename: string;
  title: string;
  subtitle?: string;
  metadataPairs?: Array<[string, string]>;
  sections?: OfficialDocSection[];
  table?: OfficialTableData;
  signatureLeftLabel?: string;
  signatureLeftName?: string;
  signatureLeftNip?: string;
  signatureRightLabel?: string;
  signatureRightName?: string;
  signatureRightNip?: string;
  orientation?: 'portrait' | 'landscape';
}

export async function exportOfficialPdf(
  institution: InstitutionProfile | null,
  payload: OfficialDocumentPayload
): Promise<void> {
  const doc = new jsPDF({
    orientation: payload.orientation || 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 18;
  let cursorY = 16;

  // Kop Surat
  if (institution?.logoDataUrl) {
    try {
      const imgType = institution.logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(institution.logoDataUrl, imgType, margin, cursorY - 2, 18, 18);
    } catch {
      // skip invalid logo image safely
    }
  }

  const textCenterX = pageWidth / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(23, 54, 93);
  doc.text('PEMERINTAH KABUPATEN MINAHASA TENGGARA', textCenterX, cursorY, { align: 'center' });
  cursorY += 5;

  doc.setFontSize(13);
  doc.text((institution?.name || 'SPNF SKB MINAHASA TENGGARA').toUpperCase(), textCenterX, cursorY, {
    align: 'center',
  });
  cursorY += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const subLine = [
    institution?.documentHeaderNote || 'Satuan Pendidikan Nonformal Sanggar Kegiatan Belajar',
    institution?.npsn ? `NPSN: ${institution.npsn}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  doc.text(subLine, textCenterX, cursorY, { align: 'center' });
  cursorY += 4.5;

  const contactLine = [
    institution?.address || 'Kabupaten Minahasa Tenggara, Sulawesi Utara',
    institution?.email || '',
    institution?.phone || '',
  ]
    .filter(Boolean)
    .join(' | ');
  doc.text(contactLine, textCenterX, cursorY, { align: 'center', maxWidth: pageWidth - margin * 2 - 20 });
  cursorY += 5;

  doc.setDrawColor(23, 54, 93);
  doc.setLineWidth(0.7);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);
  doc.setLineWidth(0.2);
  doc.line(margin, cursorY + 1.2, pageWidth - margin, cursorY + 1.2);
  cursorY += 9;

  // Judul Dokumen
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(payload.title.toUpperCase(), textCenterX, cursorY, { align: 'center' });
  cursorY += 5.5;

  if (payload.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(payload.subtitle, textCenterX, cursorY, { align: 'center' });
    cursorY += 6;
  }

  // Metadata Table
  if (payload.metadataPairs && payload.metadataPairs.length > 0) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      theme: 'plain',
      styles: { fontSize: 9, cellPadding: 1.5, textColor: [30, 41, 59] },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 46 },
        1: { cellWidth: 'auto' },
      },
      body: payload.metadataPairs.map(([k, v]) => [k, `: ${v || '-'}`]),
    });
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  }

  // Sections
  if (payload.sections && payload.sections.length > 0) {
    for (const sec of payload.sections) {
      if (cursorY > pageHeight - 35) {
        doc.addPage();
        cursorY = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(23, 54, 93);
      doc.text(sec.heading, margin, cursorY);
      cursorY += 4.5;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(sec.body || '-', pageWidth - margin * 2);
      for (const line of lines) {
        if (cursorY > pageHeight - 25) {
          doc.addPage();
          cursorY = 20;
        }
        doc.text(line, margin, cursorY);
        cursorY += 4.3;
      }
      cursorY += 3;
    }
  }

  // Data Table
  if (payload.table && payload.table.headers.length > 0) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [payload.table.headers],
      body: payload.table.rows.map((r) => r.map((c) => String(c ?? '-'))),
      styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [15, 23, 42] },
      headStyles: { fillColor: [23, 54, 93], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // Signature block
  if (payload.signatureLeftLabel || payload.signatureRightLabel) {
    if (cursorY > pageHeight - 45) {
      doc.addPage();
      cursorY = 24;
    }
    const todayStr = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const place = institution?.signaturePlace || 'Ratahan';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);

    const leftX = margin;
    const rightX = pageWidth - margin - 65;

    if (payload.signatureLeftLabel) {
      doc.text('Mengetahui,', leftX, cursorY);
      doc.text(payload.signatureLeftLabel, leftX, cursorY + 5);
      doc.setFont('helvetica', 'bold');
      doc.text(payload.signatureLeftName || institution?.headName || '_______________________', leftX, cursorY + 25);
      doc.setFont('helvetica', 'normal');
      if (payload.signatureLeftNip || institution?.headNip) {
        doc.text(`NIP. ${payload.signatureLeftNip || institution?.headNip}`, leftX, cursorY + 30);
      }
    }

    if (payload.signatureRightLabel) {
      doc.text(`${place}, ${todayStr}`, rightX, cursorY);
      doc.text(payload.signatureRightLabel, rightX, cursorY + 5);
      doc.setFont('helvetica', 'bold');
      doc.text(payload.signatureRightName || '_______________________', rightX, cursorY + 25);
      doc.setFont('helvetica', 'normal');
      if (payload.signatureRightNip) {
        doc.text(`NIP. ${payload.signatureRightNip}`, rightX, cursorY + 30);
      }
    }
  }

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SIMPEL SKB MITRA · ${institution?.name || 'SPNF SKB Minahasa Tenggara'}`,
      margin,
      pageHeight - 8
    );
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  const finalName = payload.filename.endsWith('.pdf') ? payload.filename : `${payload.filename}.pdf`;
  try {
    const pdfBlob = doc.output('blob');
    triggerDownload(pdfBlob, finalName);
  } catch {
    doc.save(finalName);
  }
}

export async function exportOfficialDocx(
  institution: InstitutionProfile | null,
  payload: OfficialDocumentPayload
): Promise<void> {
  const children: Array<Paragraph | Table> = [];

  // Optional Logo
  if (institution?.logoDataUrl) {
    const imgBytes = dataUrlToUint8Array(institution.logoDataUrl);
    if (imgBytes) {
      try {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new ImageRun({
                data: imgBytes,
                transformation: { width: 56, height: 56 },
                type: institution.logoDataUrl.includes('image/png') ? 'png' : 'jpg',
              }),
            ],
          })
        );
      } catch {
        // ignore logo parse failure
      }
    }
  }

  // Kop Surat Header
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: 'PEMERINTAH KABUPATEN MINAHASA TENGGARA',
          bold: true,
          size: 22,
          color: '17365D',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: (institution?.name || 'SPNF SKB MINAHASA TENGGARA').toUpperCase(),
          bold: true,
          size: 26,
          color: '17365D',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      border: {
        bottom: { color: '17365D', space: 4, style: BorderStyle.DOUBLE, size: 12 },
      },
      children: [
        new TextRun({
          text: `${institution?.address || 'Kabupaten Minahasa Tenggara, Sulawesi Utara'}${institution?.npsn ? ` · NPSN ${institution.npsn}` : ''}${institution?.email ? ` · ${institution.email}` : ''}`,
          size: 18,
          color: '475569',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 200, after: 80 },
      children: [new TextRun({ text: payload.title.toUpperCase(), bold: true, size: 24 })],
    })
  );

  if (payload.subtitle) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [new TextRun({ text: payload.subtitle, size: 20, color: '475569' })],
      })
    );
  }

  if (payload.metadataPairs && payload.metadataPairs.length > 0) {
    const metaRows = payload.metadataPairs.map(
      ([label, value]) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 32, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.NONE },
                bottom: { style: BorderStyle.NONE },
                left: { style: BorderStyle.NONE },
                right: { style: BorderStyle.NONE },
              },
              children: [new Paragraph({ children: [new TextRun({ text: label, bold: true, size: 20 })] })],
            }),
            new TableCell({
              width: { size: 68, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.NONE },
                bottom: { style: BorderStyle.NONE },
                left: { style: BorderStyle.NONE },
                right: { style: BorderStyle.NONE },
              },
              children: [new Paragraph({ children: [new TextRun({ text: `: ${value || '-'}`, size: 20 })] })],
            }),
          ],
        })
    );
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: metaRows,
      })
    );
    children.push(new Paragraph({ text: '', spacing: { after: 140 } }));
  }

  if (payload.sections) {
    for (const sec of payload.sections) {
      children.push(
        new Paragraph({
          spacing: { before: 140, after: 60 },
          children: [new TextRun({ text: sec.heading, bold: true, size: 21, color: '17365D' })],
        }),
        new Paragraph({
          spacing: { after: 120 },
          children: [new TextRun({ text: sec.body || '-', size: 20 })],
        })
      );
    }
  }

  if (payload.table && payload.table.headers.length > 0) {
    const headerRow = new TableRow({
      tableHeader: true,
      children: payload.table.headers.map(
        (h) =>
          new TableCell({
            shading: { fill: '17365D' },
            children: [
              new Paragraph({
                children: [new TextRun({ text: h, bold: true, color: 'FFFFFF', size: 18 })],
              }),
            ],
          })
      ),
    });

    const dataRows = payload.table.rows.map(
      (row) =>
        new TableRow({
          children: row.map(
            (cell) =>
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: String(cell ?? '-'), size: 18 })] })],
              })
          ),
        })
    );

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [headerRow, ...dataRows],
      })
    );
  }

  if (payload.signatureLeftLabel || payload.signatureRightLabel) {
    const todayStr = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const place = institution?.signaturePlace || 'Ratahan';

    children.push(new Paragraph({ text: '', spacing: { before: 240 } }));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                borders: {
                  top: { style: BorderStyle.NONE },
                  bottom: { style: BorderStyle.NONE },
                  left: { style: BorderStyle.NONE },
                  right: { style: BorderStyle.NONE },
                },
                children: payload.signatureLeftLabel
                  ? [
                      new Paragraph({ children: [new TextRun({ text: 'Mengetahui,', size: 20 })] }),
                      new Paragraph({
                        spacing: { after: 600 },
                        children: [new TextRun({ text: payload.signatureLeftLabel, size: 20 })],
                      }),
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: payload.signatureLeftName || institution?.headName || '_______________________',
                            bold: true,
                            size: 20,
                          }),
                        ],
                      }),
                      new Paragraph({
                        children: [
                          new TextRun({
                            text:
                              payload.signatureLeftNip || institution?.headNip
                                ? `NIP. ${payload.signatureLeftNip || institution?.headNip}`
                                : '',
                            size: 18,
                          }),
                        ],
                      }),
                    ]
                  : [new Paragraph({ text: '' })],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                borders: {
                  top: { style: BorderStyle.NONE },
                  bottom: { style: BorderStyle.NONE },
                  left: { style: BorderStyle.NONE },
                  right: { style: BorderStyle.NONE },
                },
                children: payload.signatureRightLabel
                  ? [
                      new Paragraph({ children: [new TextRun({ text: `${place}, ${todayStr}`, size: 20 })] }),
                      new Paragraph({
                        spacing: { after: 600 },
                        children: [new TextRun({ text: payload.signatureRightLabel, size: 20 })],
                      }),
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: payload.signatureRightName || '_______________________',
                            bold: true,
                            size: 20,
                          }),
                        ],
                      }),
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: payload.signatureRightNip ? `NIP. ${payload.signatureRightNip}` : '',
                            size: 18,
                          }),
                        ],
                      }),
                    ]
                  : [new Paragraph({ text: '' })],
              }),
            ],
          }),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size:
              payload.orientation === 'landscape'
                ? { width: 16838, height: 11906, orientation: PageOrientation.LANDSCAPE }
                : { width: 11906, height: 16838, orientation: PageOrientation.PORTRAIT }, // A4 in twips
            margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 }, // 2cm margins
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: `SIMPEL SKB MITRA · Halaman `, size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B' }),
                  new TextRun({ text: ` dari `, size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, payload.filename.endsWith('.docx') ? payload.filename : `${payload.filename}.docx`);
}

export function exportExcelWorkbook(
  filename: string,
  sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }>
): void {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = XLSX.utils.json_to_sheet(sheet.rows);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  }
  const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export async function parseExcelFile(file: File): Promise<Array<Record<string, unknown>>> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran berkas Excel melebihi batas maksimal 5 MB.');
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return [];
  const ws = wb.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  return rawRows.map((row) => {
    const cleanRow: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      cleanRow[k] = v;
    }
    return cleanRow;
  });
}
