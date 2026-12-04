import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  BusinessSettings,
  PdfDensity,
  PdfFontScale,
  ReceiptTemplateConfig,
  TemplateBlockId,
} from '../types';
import { buildQrPayload, resolveTemplateConfig } from './receiptTemplates';

export interface ReceiptData {
  id?: string;
  client: {
    name: string;
    phone: string;
  };
  equipment: {
    type: string;
    brand: string;
    model: string;
    serial: string;
  };
  accessories?: string[];
  passcode?: string;
  physicalCondition?: string;
  notes: string;
  business?: Partial<BusinessSettings>;
  photos?: string[];
}

export const MANUAL_LOGO_BASE64 = '';

const FONT_SCALE_MAP: Record<
  PdfFontScale,
  { body: number; small: number; section: number; title: number; subtitle: number; table: number }
> = {
  compact: { body: 8.5, small: 7.5, section: 9.5, title: 12, subtitle: 8, table: 8 },
  normal: { body: 9.5, small: 8, section: 10.5, title: 13.5, subtitle: 8.5, table: 9 },
  large: { body: 10.5, small: 9, section: 11.5, title: 15, subtitle: 9.5, table: 10 },
};

const DENSITY_MAP: Record<
  PdfDensity,
  { marginX: number; marginTop: number; marginBottom: number; sectionGap: number; cellPadding: number; photoSize: number; headerPad: number; sigGap: number }
> = {
  relaxed: { marginX: 18, marginTop: 18, marginBottom: 18, sectionGap: 8, cellPadding: 2.6, photoSize: 32, headerPad: 16, sigGap: 12 },
  normal: { marginX: 16, marginTop: 16, marginBottom: 16, sectionGap: 6.5, cellPadding: 2.1, photoSize: 28, headerPad: 14, sigGap: 9 },
  compact: { marginX: 12, marginTop: 12, marginBottom: 12, sectionGap: 4.5, cellPadding: 1.5, photoSize: 22, headerPad: 11, sigGap: 6 },
};

const STATUS_LABELS: Record<string, string> = {
  recibido: 'RECIBIDO',
  diagnostico: 'EN DIAGNÓSTICO',
  esperando_piezas: 'ESPERANDO PIEZAS',
  reparado: 'REPARADO',
  entregado: 'ENTREGADO',
};

const loadImage = (url: string): Promise<HTMLImageElement | null> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.src = url;
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
  });
};

const hexToRgb = (hex?: string, defaultColor: [number, number, number] = [15, 23, 42]): [number, number, number] => {
  if (!hex) return defaultColor;
  const cleanHex = hex.replace('#', '');
  if (cleanHex.length < 6) return defaultColor;
  const r = parseInt(cleanHex.substring(0, 2), 16);
  const g = parseInt(cleanHex.substring(2, 4), 16);
  const b = parseInt(cleanHex.substring(4, 6), 16);
  return [
    isNaN(r) ? defaultColor[0] : r,
    isNaN(g) ? defaultColor[1] : g,
    isNaN(b) ? defaultColor[2] : b,
  ];
};

export const generateQrDataUrl = async (payload: string): Promise<string | null> => {
  try {
    return await QRCode.toDataURL(payload, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });
  } catch (err) {
    console.warn('Failed generating QR code:', err);
    return null;
  }
};

interface CompressionProfile {
  marginX: number;
  marginTop: number;
  marginBottom: number;
  sectionGap: number;
  cellPadding: number;
  photoSize: number;
  headerPad: number;
  sigGap: number;
  fontDelta: number;
}

interface LayoutContext {
  doc: any;
  pageWidth: number;
  pageHeight: number;
  marginX: number;
  marginTop: number;
  marginBottom: number;
  contentWidth: number;
  cursorY: number;
  sectionGap: number;
  cellPadding: number;
  photoSize: number;
  headerPad: number;
  sigGap: number;
  primaryColor: [number, number, number];
  accentColor: [number, number, number];
  fonts: { body: number; small: number; section: number; title: number; subtitle: number; table: number };
}

const getRemainingHeight = (ctx: LayoutContext): number => {
  return ctx.pageHeight - ctx.marginBottom - ctx.cursorY;
};

const startNewPage = (ctx: LayoutContext) => {
  ctx.doc.addPage();
  ctx.cursorY = ctx.marginTop;
};

const ensureSpace = (ctx: LayoutContext, requiredHeight: number) => {
  if (ctx.cursorY + requiredHeight > ctx.pageHeight - ctx.marginBottom) {
    // Only add a new page if we're not already near the very top of a fresh page
    if (ctx.cursorY > ctx.marginTop + 4) {
      startNewPage(ctx);
    }
  }
};

const drawSectionTitle = (ctx: LayoutContext, title: string, minFollowingHeight = 10) => {
  ensureSpace(ctx, 8 + minFollowingHeight);
  ctx.doc.setFont('helvetica', 'bold');
  ctx.doc.setFontSize(ctx.fonts.section);
  ctx.doc.setTextColor(...ctx.primaryColor);
  ctx.doc.text(title.toUpperCase(), ctx.marginX, ctx.cursorY);
  ctx.doc.setDrawColor(203, 213, 225);
  ctx.doc.setLineWidth(0.35);
  ctx.doc.line(ctx.marginX, ctx.cursorY + 1.8, ctx.marginX + ctx.contentWidth, ctx.cursorY + 1.8);
  ctx.cursorY += 6;
};

const drawWrappedParagraph = (
  ctx: LayoutContext,
  text: string,
  options?: { color?: [number, number, number]; bold?: boolean; fontSize?: number; indent?: number }
) => {
  const fontSize = options?.fontSize ?? ctx.fonts.body;
  const indent = options?.indent ?? 0;
  const lineH = Math.max(3.1, fontSize * 0.43);
  ctx.doc.setFont('helvetica', options?.bold ? 'bold' : 'normal');
  ctx.doc.setFontSize(fontSize);
  ctx.doc.setTextColor(...(options?.color ?? [51, 65, 85]));

  const paragraphs = (text || '').split('\n');
  for (const para of paragraphs) {
    if (!para.trim()) {
      ctx.cursorY += lineH * 0.5;
      continue;
    }
    const lines: string[] = ctx.doc.splitTextToSize(para, ctx.contentWidth - indent);
    for (const line of lines) {
      ensureSpace(ctx, lineH + 0.8);
      ctx.doc.text(line, ctx.marginX + indent, ctx.cursorY);
      ctx.cursorY += lineH;
    }
  }
};

const estimateWrappedHeight = (
  doc: any,
  text: string,
  maxWidth: number,
  fontSize: number
): number => {
  const lineH = Math.max(3.1, fontSize * 0.43);
  doc.setFontSize(fontSize);
  let total = 0;
  for (const para of (text || '').split('\n')) {
    if (!para.trim()) {
      total += lineH * 0.5;
      continue;
    }
    const lines: string[] = doc.splitTextToSize(para, maxWidth);
    total += lines.length * lineH;
  }
  return total;
};

interface PreloadedAssets {
  logoImg: HTMLImageElement | null;
  qrDataUrl: string | null;
  loadedPhotos: { img: HTMLImageElement; format: 'PNG' | 'JPEG' }[];
}

interface RenderPayload {
  kind: 'reception' | 'service';
  folio: string;
  dateStr: string;
  client: { name: string; phone: string };
  equipment: { type: string; brand: string; model: string; serial?: string };
  accessories?: string[];
  passcode?: string;
  physicalCondition?: string;
  notesOrDiagnostic: string;
  actionsPerformed?: string[];
  parts?: any[];
  labor?: number;
  totalAmount?: number;
  status?: string;
}

const drawHeaderAndMetadata = (
  ctx: LayoutContext,
  template: ReceiptTemplateConfig,
  business: Partial<BusinessSettings> | undefined,
  payload: RenderPayload,
  assets: PreloadedAssets
) => {
  const { doc, pageWidth, marginX, contentWidth, primaryColor, accentColor, fonts } = ctx;
  const businessName = (business?.name || 'TechCRM Solutions').toUpperCase();
  const businessPhone = business?.phone || '';
  const businessAddress = business?.address || '';
  const businessRFC = business?.rfc ? `RFC: ${business.rfc}` : '';

  const logoImg = template.sections.showLogo ? assets.logoImg : null;
  const logoSize = Math.min(18, ctx.photoSize * 0.65);
  const logoGap = logoImg ? logoSize + 4 : 0;
  const leftColWidth = contentWidth * 0.52;
  const leftTextWidth = Math.max(40, leftColWidth - logoGap);
  const rightColWidth = contentWidth * 0.44;
  const rightX = marginX + contentWidth;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.max(10.5, fonts.title - 0.5));
  const nameLines: string[] = doc.splitTextToSize(businessName, leftTextWidth);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fonts.small);
  const contactParts: string[] = [];
  if (template.sections.showBusinessDetails) {
    if (businessPhone) contactParts.push(`Tel: ${businessPhone}`);
    if (businessAddress) contactParts.push(businessAddress);
  }
  const contactLines: string[] = contactParts.length
    ? doc.splitTextToSize(contactParts.join('  •  '), leftTextWidth)
    : [];

  const leftTextHeight = nameLines.length * 4.8 + (contactLines.length ? contactLines.length * 3.5 + 1 : 0);
  const leftBlockHeight = Math.max(logoImg ? logoSize : 0, leftTextHeight);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fonts.title);
  const titleLines: string[] = doc.splitTextToSize(
    (template.documentTitle || 'COMPROBANTE').toUpperCase(),
    rightColWidth
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(fonts.small);
  const subtitleLines: string[] = template.subtitle
    ? doc.splitTextToSize(template.subtitle, rightColWidth)
    : [];

  const folioLine = `${template.folioLabel || 'FOLIO'}: ${payload.folio}`;
  const rfcLine = template.sections.showRfc && businessRFC ? businessRFC : '';

  const rightBlockHeight =
    titleLines.length * (fonts.title * 0.42) +
    (subtitleLines.length ? subtitleLines.length * 3.4 + 1 : 0) +
    4.5 +
    (rfcLine ? 4 : 0);

  const headerHeight = Math.max(26, Math.max(leftBlockHeight, rightBlockHeight) + ctx.headerPad);

  doc.setFillColor(...primaryColor);
  doc.rect(0, 0, pageWidth, headerHeight, 'F');

  doc.setFillColor(...accentColor);
  doc.rect(0, headerHeight - 1.4, pageWidth, 1.4, 'F');

  const topPad = Math.max(5.5, ctx.headerPad * 0.55);
  if (logoImg) {
    try {
      const imgY = topPad + Math.max(0, (leftBlockHeight - logoSize) / 2);
      doc.addImage(logoImg, 'PNG', marginX, imgY, logoSize, logoSize);
    } catch (e) {
      console.warn('Failed drawing logo image in PDF:', e);
    }
  }

  let leftY = topPad + 3.5;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.max(10.5, fonts.title - 0.5));
  for (const line of nameLines) {
    doc.text(line, marginX + logoGap, leftY);
    leftY += 4.8;
  }

  if (contactLines.length > 0) {
    leftY += 0.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fonts.small);
    doc.setTextColor(226, 232, 240);
    for (const line of contactLines) {
      doc.text(line, marginX + logoGap, leftY);
      leftY += 3.5;
    }
  }

  let rightY = topPad + 3.5;
  doc.setTextColor(...accentColor);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fonts.title);
  for (const line of titleLines) {
    doc.text(line, rightX, rightY, { align: 'right' });
    rightY += fonts.title * 0.42;
  }

  if (subtitleLines.length > 0) {
    doc.setTextColor(203, 213, 225);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fonts.small);
    for (const line of subtitleLines) {
      doc.text(line, rightX, rightY, { align: 'right' });
      rightY += 3.4;
    }
    rightY += 0.8;
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.max(8, fonts.body));
  doc.text(folioLine, rightX, rightY + 0.8, { align: 'right' });
  rightY += 4.5;

  if (rfcLine) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fonts.small);
    doc.setTextColor(203, 213, 225);
    doc.text(rfcLine, rightX, rightY + 0.8, { align: 'right' });
  }

  ctx.cursorY = headerHeight + ctx.sectionGap;

  // Metadata + QR Tracking Row
  const hasQr = template.sections.showQrCode;
  const hasMeta = template.sections.showDate || (template.sections.showStatusBadge && Boolean(payload.status));
  if (hasQr || hasMeta) {
    const qrBoxSize = Math.min(21, Math.max(15, ctx.photoSize * 0.72));
    let metaLeftY = ctx.cursorY + 2.5;
    const metaRightEdge = hasQr ? marginX + contentWidth - qrBoxSize - 8 : marginX + contentWidth;

    if (template.sections.showDate) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(fonts.small);
      doc.setTextColor(100, 116, 139);
      doc.text('FECHA DE EMISIÓN:', marginX, metaLeftY);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fonts.body);
      doc.setTextColor(15, 23, 42);
      const dateLines = doc.splitTextToSize(payload.dateStr, Math.max(40, metaRightEdge - marginX - 35));
      doc.text(dateLines, marginX + 34, metaLeftY);
      metaLeftY += Math.max(4.8, dateLines.length * 4.1);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fonts.small);
    doc.setTextColor(100, 116, 139);
    doc.text(`${(template.folioLabel || 'FOLIO').toUpperCase()}:`, marginX, metaLeftY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fonts.body);
    doc.setTextColor(...primaryColor);
    doc.text(`#${payload.folio}`, marginX + 34, metaLeftY);
    metaLeftY += 5.0;

    if (template.sections.showStatusBadge && payload.status) {
      const statusText = STATUS_LABELS[payload.status] || payload.status.toUpperCase();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(fonts.small);
      doc.setTextColor(100, 116, 139);
      doc.text('ESTADO ACTUAL:', marginX, metaLeftY);
      doc.setTextColor(...accentColor);
      doc.setFontSize(fonts.body);
      doc.text(statusText, marginX + 34, metaLeftY);
      metaLeftY += 5.0;
    }

    let qrBottomY = ctx.cursorY;
    if (hasQr) {
      const qrX = marginX + contentWidth - qrBoxSize;
      const qrY = ctx.cursorY - 1.5;

      doc.setDrawColor(226, 232, 240);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(qrX - 1.8, qrY - 1, qrBoxSize + 3.6, qrBoxSize + 6.2, 1.5, 1.5, 'FD');

      if (assets.qrDataUrl) {
        doc.addImage(assets.qrDataUrl, 'PNG', qrX, qrY, qrBoxSize, qrBoxSize);
      }

      if (template.qrCaption) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(Math.max(5.5, fonts.small - 1.5));
        doc.setTextColor(100, 116, 139);
        const capLines = doc.splitTextToSize(template.qrCaption, qrBoxSize + 3.6);
        doc.text(capLines[0], qrX + qrBoxSize / 2, qrY + qrBoxSize + 3.2, { align: 'center' });
      }
      qrBottomY = qrY + qrBoxSize + 7;
    }

    ctx.cursorY = Math.max(metaLeftY + 1, qrBottomY + 1);
  }
};

const isBlockVisible = (
  blockId: TemplateBlockId,
  template: ReceiptTemplateConfig,
  payload: RenderPayload,
  assets: PreloadedAssets
): boolean => {
  switch (blockId) {
    case 'client':
      return template.sections.showClientSection;
    case 'equipment':
      return template.sections.showEquipmentSection;
    case 'intakeChecklist':
      return (
        template.sections.showAccessories ||
        template.sections.showPasscode ||
        template.sections.showPhysicalCondition
      );
    case 'notesOrDiagnostic':
      return template.sections.showNotesOrDiagnostic;
    case 'actions':
      return payload.kind === 'service' && template.sections.showActionsPerformed;
    case 'parts':
      return payload.kind === 'service' && template.sections.showPartsTable;
    case 'photos':
      return template.sections.showPhotos && assets.loadedPhotos.length > 0;
    case 'terms':
      return (
        (template.sections.showTerms && Boolean(template.termsAndConditions?.trim())) ||
        (template.sections.showCustomMessage && Boolean(template.customMessage?.trim()))
      );
    case 'signatures':
      return template.sections.showSignatures;
    default:
      return false;
  }
};

const renderBlock = (
  blockId: TemplateBlockId,
  ctx: LayoutContext,
  template: ReceiptTemplateConfig,
  payload: RenderPayload,
  assets: PreloadedAssets
) => {
  const { doc, marginX, contentWidth, primaryColor, accentColor, fonts, cellPadding, sectionGap } = ctx;
  const keepTogether = template.keepSectionsTogether !== false;

  switch (blockId) {
    case 'client': {
      if (keepTogether) {
        ensureSpace(ctx, 22);
      }
      drawSectionTitle(ctx, template.sectionTitles.client, 14);
      autoTable(doc, {
        startY: ctx.cursorY,
        margin: { left: marginX, right: marginX, top: ctx.marginTop, bottom: ctx.marginBottom },
        tableWidth: contentWidth,
        theme: 'plain',
        styles: {
          fontSize: fonts.table,
          cellPadding: Math.max(1, cellPadding * 0.8),
          overflow: 'linebreak',
          textColor: [30, 41, 59],
        },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 34, textColor: [71, 85, 105] },
          1: { cellWidth: contentWidth - 34 },
        },
        body: [
          ['Nombre:', payload.client?.name || 'N/A'],
          ['Teléfono:', payload.client?.phone || 'N/A'],
        ],
      });
      ctx.cursorY = doc.lastAutoTable.finalY + sectionGap;
      break;
    }

    case 'equipment': {
      if (keepTogether) {
        ensureSpace(ctx, 38);
      }
      drawSectionTitle(ctx, template.sectionTitles.equipment, 26);
      autoTable(doc, {
        startY: ctx.cursorY,
        margin: { left: marginX, right: marginX, top: ctx.marginTop, bottom: ctx.marginBottom },
        tableWidth: contentWidth,
        theme: 'grid',
        headStyles: { fillColor: primaryColor, textColor: 255, fontSize: fonts.table },
        styles: {
          fontSize: fonts.table,
          cellPadding,
          overflow: 'linebreak',
          textColor: [30, 41, 59],
        },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 46 },
          1: { cellWidth: contentWidth - 46 },
        },
        head: [['Campo', 'Información']],
        body: [
          ['Tipo de Equipo', payload.equipment?.type || 'N/A'],
          ['Marca', payload.equipment?.brand || 'N/A'],
          ['Modelo', payload.equipment?.model || 'N/A'],
          ['Número de Serie', payload.equipment?.serial || 'N/A'],
        ],
      });
      ctx.cursorY = doc.lastAutoTable.finalY + sectionGap;
      break;
    }

    case 'intakeChecklist': {
      const rows: string[][] = [];
      if (template.sections.showAccessories) {
        const accText =
          payload.accessories && payload.accessories.length > 0
            ? payload.accessories.join(', ')
            : 'Sin accesorios adicionales';
        rows.push(['Accesorios entregados', accText]);
      }
      if (template.sections.showPasscode) {
        rows.push([
          'Contraseña / Acceso',
          payload.passcode?.trim() ? payload.passcode : 'No especificada / Sin bloqueo',
        ]);
      }
      if (template.sections.showPhysicalCondition) {
        rows.push([
          'Estado físico al recibir',
          payload.physicalCondition?.trim()
            ? payload.physicalCondition
            : 'Sin observaciones físicas particulares',
        ]);
      }
      if (rows.length === 0) break;

      if (keepTogether) {
        const estTextHeight = rows.reduce(
          (acc, r) => acc + Math.max(6, estimateWrappedHeight(doc, r[1], contentWidth - 54, fonts.table) + cellPadding * 2),
          12
        );
        if (estTextHeight < ctx.pageHeight - ctx.marginTop - ctx.marginBottom) {
          ensureSpace(ctx, estTextHeight);
        }
      }

      drawSectionTitle(ctx, template.sectionTitles.intakeChecklist, 16);
      autoTable(doc, {
        startY: ctx.cursorY,
        margin: { left: marginX, right: marginX, top: ctx.marginTop, bottom: ctx.marginBottom },
        tableWidth: contentWidth,
        theme: 'grid',
        styles: {
          fontSize: fonts.table,
          cellPadding,
          overflow: 'linebreak',
          textColor: [30, 41, 59],
        },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 48, fillColor: [248, 250, 252], textColor: [51, 65, 85] },
          1: { cellWidth: contentWidth - 48 },
        },
        body: rows,
      });
      ctx.cursorY = doc.lastAutoTable.finalY + sectionGap;
      break;
    }

    case 'notesOrDiagnostic': {
      const text = payload.notesOrDiagnostic || 'Sin observaciones adicionales registradas.';
      if (keepTogether) {
        const estH = 10 + estimateWrappedHeight(doc, text, contentWidth, fonts.body);
        if (estH < (ctx.pageHeight - ctx.marginTop - ctx.marginBottom) * 0.65) {
          ensureSpace(ctx, estH);
        }
      }
      drawSectionTitle(ctx, template.sectionTitles.notesOrDiagnostic, 12);
      drawWrappedParagraph(ctx, text);
      ctx.cursorY += Math.max(3, sectionGap * 0.65);
      break;
    }

    case 'actions': {
      const actions = payload.actionsPerformed || [];
      if (keepTogether) {
        const estH =
          10 +
          (actions.length > 0
            ? actions.reduce(
                (acc, a) => acc + estimateWrappedHeight(doc, `• ${a}`, contentWidth - 2, fonts.body),
                0
              )
            : 6);
        if (estH < (ctx.pageHeight - ctx.marginTop - ctx.marginBottom) * 0.65) {
          ensureSpace(ctx, estH);
        }
      }
      drawSectionTitle(ctx, template.sectionTitles.actions, 12);
      if (actions.length > 0) {
        for (const action of actions) {
          drawWrappedParagraph(ctx, `• ${action}`, { indent: 2 });
        }
      } else {
        drawWrappedParagraph(ctx, 'Sin acciones registradas.');
      }
      ctx.cursorY += Math.max(3, sectionGap * 0.65);
      break;
    }

    case 'parts': {
      const parts = payload.parts || [];
      const body = parts.map((p: any) => [
        p.name + (p.serial ? ` (S/N: ${p.serial})` : ''),
        String(p.quantity ?? 1),
        `$${Number(p.price || 0).toLocaleString()}`,
        `$${(Number(p.price || 0) * Number(p.quantity || 1)).toLocaleString()}`,
      ]);

      if (payload.labor) {
        body.push([
          'Mano de Obra / Servicio Técnico',
          '1',
          `$${Number(payload.labor).toLocaleString()}`,
          `$${Number(payload.labor).toLocaleString()}`,
        ]);
      }

      if (body.length === 0) {
        body.push(['Servicio Técnico General', '1', '$0', '$0']);
      }

      if (keepTogether) {
        const estTableHeight = 18 + body.length * (fonts.table * 0.55 + cellPadding * 2);
        if (estTableHeight < (ctx.pageHeight - ctx.marginTop - ctx.marginBottom) * 0.75) {
          ensureSpace(ctx, estTableHeight);
        }
      }

      drawSectionTitle(ctx, template.sectionTitles.parts, 22);
      autoTable(doc, {
        startY: ctx.cursorY,
        margin: { left: marginX, right: marginX, top: ctx.marginTop, bottom: ctx.marginBottom },
        tableWidth: contentWidth,
        head: [['Descripción / Refacción', 'Cant.', 'P. Unit', 'Total']],
        body,
        headStyles: { fillColor: primaryColor, textColor: 255, fontSize: fonts.table },
        styles: {
          fontSize: fonts.table,
          cellPadding,
          overflow: 'linebreak',
          textColor: [30, 41, 59],
        },
        columnStyles: {
          0: { cellWidth: 'auto' },
          1: { cellWidth: 16, halign: 'center' },
          2: { cellWidth: 26, halign: 'right' },
          3: { cellWidth: 28, halign: 'right' },
        },
        foot: [['TOTAL', '', '', `$${Number(payload.totalAmount || 0).toLocaleString()}`]],
        footStyles: {
          fillColor: [241, 245, 249],
          textColor: primaryColor,
          fontStyle: 'bold',
          fontSize: fonts.table + 0.5,
          halign: 'right',
        },
      });
      ctx.cursorY = doc.lastAutoTable.finalY + sectionGap;
      break;
    }

    case 'photos': {
      if (assets.loadedPhotos.length === 0) break;
      const photoSize = ctx.photoSize;
      const gap = 4.5;
      const maxPerRow = Math.max(1, Math.floor((contentWidth + gap) / (photoSize + gap)));

      if (keepTogether) {
        ensureSpace(ctx, photoSize + 14);
      }
      drawSectionTitle(ctx, template.sectionTitles.photos, photoSize + 6);

      for (let i = 0; i < assets.loadedPhotos.length; i += maxPerRow) {
        const rowPhotos = assets.loadedPhotos.slice(i, i + maxPerRow);
        ensureSpace(ctx, photoSize + 5);
        let photoX = marginX;
        for (const item of rowPhotos) {
          try {
            doc.setDrawColor(226, 232, 240);
            doc.rect(photoX - 0.5, ctx.cursorY - 0.5, photoSize + 1, photoSize + 1);
            doc.addImage(item.img, item.format, photoX, ctx.cursorY, photoSize, photoSize);
          } catch (err) {
            console.warn('Failed rendering photo in PDF:', err);
          }
          photoX += photoSize + gap;
        }
        ctx.cursorY += photoSize + 5;
      }
      ctx.cursorY += 2;
      break;
    }

    case 'terms': {
      const hasTerms = template.sections.showTerms && Boolean(template.termsAndConditions?.trim());
      const hasCustom = template.sections.showCustomMessage && Boolean(template.customMessage?.trim());
      if (!hasTerms && !hasCustom) break;

      if (keepTogether) {
        const termsH = hasTerms
          ? 10 + estimateWrappedHeight(doc, template.termsAndConditions, contentWidth, fonts.small)
          : 0;
        const customH = hasCustom
          ? 4 + estimateWrappedHeight(doc, template.customMessage, contentWidth, fonts.body)
          : 0;
        if (termsH + customH < (ctx.pageHeight - ctx.marginTop - ctx.marginBottom) * 0.6) {
          ensureSpace(ctx, termsH + customH);
        }
      }

      if (hasTerms) {
        drawSectionTitle(ctx, template.sectionTitles.terms, 10);
        drawWrappedParagraph(ctx, template.termsAndConditions, {
          color: [100, 116, 139],
          fontSize: fonts.small,
        });
        ctx.cursorY += 2.5;
      }

      if (hasCustom) {
        ensureSpace(ctx, 8);
        drawWrappedParagraph(ctx, template.customMessage, {
          color: accentColor,
          bold: true,
          fontSize: fonts.body,
        });
        ctx.cursorY += 3;
      }
      break;
    }

    case 'signatures': {
      const neededHeight = ctx.sigGap + 12;
      ensureSpace(ctx, neededHeight);
      ctx.cursorY += ctx.sigGap;

      const sigLineWidth = Math.min(62, contentWidth * 0.36);
      const leftLineStart = marginX + 8;
      const rightLineStart = marginX + contentWidth - 8 - sigLineWidth;

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.35);
      doc.line(leftLineStart, ctx.cursorY, leftLineStart + sigLineWidth, ctx.cursorY);
      doc.line(rightLineStart, ctx.cursorY, rightLineStart + sigLineWidth, ctx.cursorY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fonts.small);
      doc.setTextColor(100, 116, 139);

      const leftLabel = template.signatureLeftLabel || 'Firma del Técnico';
      const rightLabel = template.signatureRightLabel || 'Firma del Cliente';
      doc.text(leftLabel, leftLineStart + sigLineWidth / 2, ctx.cursorY + 4.5, {
        align: 'center',
        maxWidth: sigLineWidth + 8,
      });
      doc.text(rightLabel, rightLineStart + sigLineWidth / 2, ctx.cursorY + 4.5, {
        align: 'center',
        maxWidth: sigLineWidth + 8,
      });
      ctx.cursorY += 8;
      break;
    }
  }
};

const buildPdfWithProfile = (
  template: ReceiptTemplateConfig,
  business: Partial<BusinessSettings> | undefined,
  payload: RenderPayload,
  assets: PreloadedAssets,
  profile: CompressionProfile
) => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: template.paperSize,
  }) as any;

  const baseFonts = FONT_SCALE_MAP[template.fontSize || 'normal'];
  const minFont = 6.5;
  const fonts = {
    body: Math.max(minFont, baseFonts.body + profile.fontDelta),
    small: Math.max(5.8, baseFonts.small + profile.fontDelta * 0.8),
    section: Math.max(7.2, baseFonts.section + profile.fontDelta * 0.9),
    title: Math.max(9.5, baseFonts.title + profile.fontDelta),
    subtitle: Math.max(6.2, baseFonts.subtitle + profile.fontDelta * 0.7),
    table: Math.max(minFont, baseFonts.table + profile.fontDelta * 0.9),
  };

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const defaultAccent: [number, number, number] =
    payload.kind === 'service' ? [16, 185, 129] : [59, 130, 246];

  const ctx: LayoutContext = {
    doc,
    pageWidth,
    pageHeight,
    marginX: profile.marginX,
    marginTop: profile.marginTop,
    marginBottom: profile.marginBottom,
    contentWidth: pageWidth - profile.marginX * 2,
    cursorY: profile.marginTop,
    sectionGap: profile.sectionGap,
    cellPadding: profile.cellPadding,
    photoSize: profile.photoSize,
    headerPad: profile.headerPad,
    sigGap: profile.sigGap,
    primaryColor: hexToRgb(business?.pdfPrimaryColor, [15, 23, 42]),
    accentColor: hexToRgb(business?.pdfAccentColor, defaultAccent),
    fonts,
  };

  drawHeaderAndMetadata(ctx, template, business, payload, assets);

  const visibleBlocks = template.sectionOrder.filter((id) =>
    isBlockVisible(id, template, payload, assets)
  );

  // Determine whether any manual page break exists
  const hasExplicitBreaks = visibleBlocks.some(
    (id, index) => index > 0 && Boolean(template.pageBreakBefore?.[id])
  );

  let hasBrokenToPage2 = false;

  for (let i = 0; i < visibleBlocks.length; i++) {
    const blockId = visibleBlocks[i];
    const shouldBreakManual =
      template.pageLayoutMode !== 'fit-one' &&
      i > 0 &&
      Boolean(template.pageBreakBefore?.[blockId]);

    // In 'two-pages' mode without explicit breaks, split cleanly before photos/terms/signatures
    const shouldBreakAutoTwoPages =
      template.pageLayoutMode === 'two-pages' &&
      !hasExplicitBreaks &&
      !hasBrokenToPage2 &&
      i > 0 &&
      (blockId === 'photos' || blockId === 'terms' || blockId === 'signatures');

    if (shouldBreakManual || shouldBreakAutoTwoPages) {
      if (doc.getNumberOfPages() < 2 || shouldBreakManual) {
        startNewPage(ctx);
        hasBrokenToPage2 = true;
      }
    }

    renderBlock(blockId, ctx, template, payload, assets);

    // Track if natural overflow pushed us to page 2
    if (doc.getNumberOfPages() >= 2) {
      hasBrokenToPage2 = true;
    }
  }

  return doc;
};

const preloadAssets = async (
  template: ReceiptTemplateConfig,
  business: Partial<BusinessSettings> | undefined,
  folio: string,
  clientName: string,
  equipmentLabel: string,
  photos?: string[]
): Promise<PreloadedAssets> => {
  const logoUrl = business?.logo || MANUAL_LOGO_BASE64;
  const logoPromise =
    template.sections.showLogo && logoUrl ? loadImage(logoUrl) : Promise.resolve(null);

  const qrPromise = template.sections.showQrCode
    ? generateQrDataUrl(buildQrPayload(template, folio, clientName, equipmentLabel))
    : Promise.resolve(null);

  const photoUrls = template.sections.showPhotos && photos ? photos.slice(0, 8) : [];
  const photosPromise = Promise.all(
    photoUrls.map(async (url) => {
      if (!url) return null;
      const img = await loadImage(url);
      if (!img) return null;
      const fmt: 'PNG' | 'JPEG' =
        url.toLowerCase().includes('.png') || url.toLowerCase().includes('image/png')
          ? 'PNG'
          : 'JPEG';
      return { img, format: fmt };
    })
  );

  const [logoImg, qrDataUrl, loadedPhotoResults] = await Promise.all([
    logoPromise,
    qrPromise,
    photosPromise,
  ]);

  return {
    logoImg,
    qrDataUrl,
    loadedPhotos: loadedPhotoResults.filter(
      (item): item is { img: HTMLImageElement; format: 'PNG' | 'JPEG' } => item !== null
    ),
  };
};

const generatePdfWithLayoutMode = async (
  template: ReceiptTemplateConfig,
  business: Partial<BusinessSettings> | undefined,
  payload: RenderPayload,
  photos?: string[]
) => {
  const equipmentLabel = `${payload.equipment?.brand || ''} ${payload.equipment?.model || ''}`.trim();
  const assets = await preloadAssets(
    template,
    business,
    payload.folio,
    payload.client?.name || 'N/A',
    equipmentLabel,
    photos
  );

  const baseDensity = DENSITY_MAP[template.density || 'normal'];
  const baseProfile: CompressionProfile = { ...baseDensity, fontDelta: 0 };

  if (template.pageLayoutMode !== 'fit-one') {
    return buildPdfWithProfile(template, business, payload, assets, baseProfile);
  }

  // Fit-one mode: try user's profile first, then progressively compact until 1 page fits
  const compressionSteps: CompressionProfile[] = [
    baseProfile,
    {
      marginX: Math.min(baseProfile.marginX, 12),
      marginTop: Math.min(baseProfile.marginTop, 11),
      marginBottom: Math.min(baseProfile.marginBottom, 11),
      sectionGap: Math.min(baseProfile.sectionGap, 4.2),
      cellPadding: Math.min(baseProfile.cellPadding, 1.5),
      photoSize: Math.min(baseProfile.photoSize, 22),
      headerPad: Math.min(baseProfile.headerPad, 10),
      sigGap: Math.min(baseProfile.sigGap, 6),
      fontDelta: -0.6,
    },
    {
      marginX: 10,
      marginTop: 9,
      marginBottom: 9,
      sectionGap: 3.0,
      cellPadding: 1.15,
      photoSize: 18,
      headerPad: 8,
      sigGap: 4.5,
      fontDelta: -1.3,
    },
    {
      marginX: 9,
      marginTop: 8,
      marginBottom: 8,
      sectionGap: 2.2,
      cellPadding: 0.9,
      photoSize: 15,
      headerPad: 7,
      sigGap: 3.5,
      fontDelta: -2.0,
    },
    {
      marginX: 8,
      marginTop: 7,
      marginBottom: 7,
      sectionGap: 1.8,
      cellPadding: 0.75,
      photoSize: 13,
      headerPad: 6,
      sigGap: 2.5,
      fontDelta: -2.6,
    },
  ];

  let finalDoc = buildPdfWithProfile(template, business, payload, assets, compressionSteps[0]);
  for (let i = 1; i < compressionSteps.length; i++) {
    if (finalDoc.getNumberOfPages() <= 1) {
      break;
    }
    finalDoc = buildPdfWithProfile(template, business, payload, assets, compressionSteps[i]);
  }
  return finalDoc;
};

export const generateReceptionReceipt = async (
  data: ReceiptData,
  overrideTemplate?: Partial<ReceiptTemplateConfig>
) => {
  const template = resolveTemplateConfig('reception', data.business, overrideTemplate);
  const ticketId = data.id || `REC-${Math.floor(1000 + Math.random() * 9000)}`;
  const dateStr = format(new Date(), "dd 'de' MMMM, yyyy • HH:mm", { locale: es });

  const payload: RenderPayload = {
    kind: 'reception',
    folio: ticketId,
    dateStr,
    client: data.client || { name: 'N/A', phone: 'N/A' },
    equipment: data.equipment || { type: 'Equipo', brand: '', model: '', serial: 'N/A' },
    accessories: data.accessories,
    passcode: data.passcode,
    physicalCondition: data.physicalCondition,
    notesOrDiagnostic: data.notes || 'Sin observaciones adicionales registradas.',
  };

  const doc = await generatePdfWithLayoutMode(template, data.business, payload, data.photos);
  doc.save(`${ticketId}-Recibo.pdf`);
};

export const generateRepairReceipt = async (
  repair: any,
  business?: Partial<BusinessSettings>,
  overrideTemplate?: Partial<ReceiptTemplateConfig>
) => {
  const template = resolveTemplateConfig('service', business, overrideTemplate);
  const ticketId = (repair.id || 'SRV-0000').substring(0, 8).toUpperCase();
  const dateStr = format(new Date(), "dd 'de' MMMM, yyyy • HH:mm", { locale: es });
  const parts = repair.parts || [];
  const labor = Number(repair.quote?.labor || 0);
  const totalAmount =
    repair.quote?.total !== undefined
      ? Number(repair.quote.total)
      : parts.reduce(
          (acc: number, p: any) => acc + Number(p.price || 0) * Number(p.quantity || 1),
          0
        ) + labor;

  const payload: RenderPayload = {
    kind: 'service',
    folio: ticketId,
    dateStr,
    client: repair.client || { name: 'N/A', phone: 'N/A' },
    equipment: repair.equipment || { type: 'Equipo', brand: '', model: '', serial: 'N/A' },
    accessories: repair.accessories,
    passcode: repair.passcode,
    physicalCondition: repair.physicalCondition,
    notesOrDiagnostic: repair.diagnostic || repair.notes || 'No especificado',
    actionsPerformed: repair.actionsPerformed || [],
    parts,
    labor,
    totalAmount,
    status: repair.status,
  };

  const doc = await generatePdfWithLayoutMode(template, business, payload, repair.photos);
  doc.save(`${ticketId}-Servicio.pdf`);
};
