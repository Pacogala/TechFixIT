import {
  BusinessSettings,
  ReceiptTemplateConfig,
  ReceiptTemplateType,
  TemplateBlockId,
} from '../types';

export const DEFAULT_SECTION_ORDER: TemplateBlockId[] = [
  'client',
  'equipment',
  'intakeChecklist',
  'notesOrDiagnostic',
  'actions',
  'parts',
  'photos',
  'terms',
  'signatures',
];

export const TEMPLATE_BLOCK_LABELS: Record<TemplateBlockId, string> = {
  client: 'Datos del Cliente',
  equipment: 'Ficha del Equipo',
  intakeChecklist: 'Accesorios, Contraseña y Estado Físico',
  notesOrDiagnostic: 'Falla / Diagnóstico Técnico',
  actions: 'Acciones Realizadas',
  parts: 'Tabla de Refacciones y Costos',
  photos: 'Evidencia Fotográfica',
  terms: 'Términos y Mensaje Destacado',
  signatures: 'Bloque de Doble Firma',
};

export const DEFAULT_RECEPTION_TEMPLATE: ReceiptTemplateConfig = {
  paperSize: 'letter',
  pageLayoutMode: 'auto',
  density: 'normal',
  keepSectionsTogether: true,
  sectionOrder: [...DEFAULT_SECTION_ORDER],
  pageBreakBefore: {},
  documentTitle: 'RECIBO DE RECEPCIÓN',
  subtitle: 'Comprobante de ingreso de equipo a taller',
  folioLabel: 'FOLIO',
  fontSize: 'normal',
  qrContentTemplate: 'ORDEN:{folio} | CLIENTE:{cliente} | EQUIPO:{equipo}',
  qrCaption: 'Código de seguimiento',
  sections: {
    showLogo: true,
    showBusinessDetails: true,
    showRfc: true,
    showDate: true,
    showQrCode: true,
    showClientSection: true,
    showEquipmentSection: true,
    showAccessories: true,
    showPasscode: true,
    showPhysicalCondition: true,
    showNotesOrDiagnostic: true,
    showActionsPerformed: false,
    showPartsTable: false,
    showPhotos: true,
    showStatusBadge: false,
    showTerms: true,
    showCustomMessage: true,
    showSignatures: true,
  },
  sectionTitles: {
    client: 'DATOS DEL CLIENTE',
    equipment: 'DETALLES DEL EQUIPO',
    intakeChecklist: 'ACCESORIOS Y ESTADO FÍSICO AL RECIBIR',
    notesOrDiagnostic: 'FALLA REPORTADA / OBSERVACIONES',
    actions: 'ACCIONES REALIZADAS',
    parts: 'REFACCIONES Y SERVICIO',
    photos: 'EVIDENCIA FOTOGRÁFICA',
    terms: 'TÉRMINOS Y CONDICIONES',
  },
  termsAndConditions:
    '1. El equipo se recibe para diagnóstico inicial.\n2. No nos hacemos responsables por pérdida de información; respalde sus datos antes de entregar.\n3. El tiempo estimado de diagnóstico es de 24 a 48 horas hábiles.',
  customMessage: '¡Gracias por su confianza! Conserve este recibo para recoger su equipo.',
  signatureLeftLabel: 'Firma del Técnico',
  signatureRightLabel: 'Firma del Cliente',
};

export const DEFAULT_SERVICE_TEMPLATE: ReceiptTemplateConfig = {
  paperSize: 'letter',
  pageLayoutMode: 'auto',
  density: 'normal',
  keepSectionsTogether: true,
  sectionOrder: [...DEFAULT_SECTION_ORDER],
  pageBreakBefore: {},
  documentTitle: 'COMPROBANTE DE SERVICIO Y SALIDA',
  subtitle: 'Resumen técnico de reparación y entrega',
  folioLabel: 'TICKET',
  fontSize: 'normal',
  qrContentTemplate: 'SERVICIO:{folio} | CLIENTE:{cliente} | EQUIPO:{equipo}',
  qrCaption: 'Validación de orden',
  sections: {
    showLogo: true,
    showBusinessDetails: true,
    showRfc: true,
    showDate: true,
    showQrCode: true,
    showClientSection: true,
    showEquipmentSection: true,
    showAccessories: true,
    showPasscode: false,
    showPhysicalCondition: true,
    showNotesOrDiagnostic: true,
    showActionsPerformed: true,
    showPartsTable: true,
    showPhotos: true,
    showStatusBadge: true,
    showTerms: true,
    showCustomMessage: true,
    showSignatures: true,
  },
  sectionTitles: {
    client: 'DATOS DEL CLIENTE',
    equipment: 'EQUIPO ATENDIDO',
    intakeChecklist: 'ACCESORIOS Y CONDICIÓN DE ENTREGA',
    notesOrDiagnostic: 'DIAGNÓSTICO TÉCNICO',
    actions: 'TRABAJOS Y ACCIONES REALIZADAS',
    parts: 'DESGLOSE DE REFACCIONES Y MANO DE OBRA',
    photos: 'EVIDENCIA FOTOGRÁFICA',
    terms: 'GARANTÍA Y CONDICIONES DE SALIDA',
  },
  termsAndConditions:
    '1. El equipo se entrega revisado y funcionando conforme al diagnóstico.\n2. Garantía de 15 días únicamente sobre mano de obra y refacciones instaladas.\n3. La garantía no cubre daños por golpes, humedad o variaciones eléctricas.',
  customMessage: 'Este documento sirve como comprobante de los trabajos realizados y garantía del servicio.',
  signatureLeftLabel: 'Entregado por (Técnico)',
  signatureRightLabel: 'Recibí de Conformidad (Cliente)',
};

export const getDefaultTemplate = (type: ReceiptTemplateType): ReceiptTemplateConfig => {
  return type === 'reception'
    ? structuredClone(DEFAULT_RECEPTION_TEMPLATE)
    : structuredClone(DEFAULT_SERVICE_TEMPLATE);
};

const normalizeSectionOrder = (order?: TemplateBlockId[]): TemplateBlockId[] => {
  if (!Array.isArray(order) || order.length === 0) {
    return [...DEFAULT_SECTION_ORDER];
  }
  const seen = new Set<TemplateBlockId>();
  const cleaned: TemplateBlockId[] = [];
  for (const id of order) {
    if (DEFAULT_SECTION_ORDER.includes(id) && !seen.has(id)) {
      seen.add(id);
      cleaned.push(id);
    }
  }
  for (const fallbackId of DEFAULT_SECTION_ORDER) {
    if (!seen.has(fallbackId)) {
      cleaned.push(fallbackId);
    }
  }
  return cleaned;
};

export const resolveTemplateConfig = (
  type: ReceiptTemplateType,
  business?: Partial<BusinessSettings> | null,
  overrideTemplate?: Partial<ReceiptTemplateConfig> | null
): ReceiptTemplateConfig => {
  const base = getDefaultTemplate(type);
  const saved =
    type === 'reception'
      ? business?.receiptTemplates?.reception
      : business?.receiptTemplates?.service;

  const merged: ReceiptTemplateConfig = {
    ...base,
    ...(saved || {}),
    ...(overrideTemplate || {}),
    sectionOrder: normalizeSectionOrder(
      overrideTemplate?.sectionOrder || saved?.sectionOrder
    ),
    pageBreakBefore: {
      ...(saved?.pageBreakBefore || {}),
      ...(overrideTemplate?.pageBreakBefore || {}),
    },
    sections: {
      ...base.sections,
      ...(saved?.sections || {}),
      ...(overrideTemplate?.sections || {}),
    },
    sectionTitles: {
      ...base.sectionTitles,
      ...(saved?.sectionTitles || {}),
      ...(overrideTemplate?.sectionTitles || {}),
    },
  };

  if (!saved?.termsAndConditions && !overrideTemplate?.termsAndConditions && business?.pdfTermsAndConditions) {
    merged.termsAndConditions = business.pdfTermsAndConditions;
  }
  if (!saved?.customMessage && !overrideTemplate?.customMessage && business?.customMessage) {
    merged.customMessage = business.customMessage;
  }

  return merged;
};

export const buildQrPayload = (
  template: ReceiptTemplateConfig,
  folio: string,
  clientName: string,
  equipmentLabel: string
): string => {
  const raw = template.qrContentTemplate?.trim() || 'ORDEN:{folio}';
  return raw
    .replace(/\{folio\}/gi, folio)
    .replace(/\{cliente\}/gi, clientName || 'N/A')
    .replace(/\{equipo\}/gi, equipmentLabel || 'Equipo');
};

export const COMMON_ACCESSORIES = [
  'Cargador / Eliminador',
  'Cable de poder',
  'Cable USB / Datos',
  'Funda / Maletín',
  'Mouse',
  'Caja original',
  'Tarjeta SIM / SD',
  'Batería externa',
];

export const SAMPLE_PREVIEW_REPAIR = {
  id: 'REC-8492A',
  client: {
    name: 'Carlos Alejandro Mendoza Rivera',
    phone: '+52 55 4821 9034',
  },
  equipment: {
    type: 'Laptop',
    brand: 'Lenovo',
    model: 'ThinkPad X1 Carbon Gen 10',
    serial: 'PF3X9K2M-0982',
  },
  accessories: ['Cargador original USB-C 65W', 'Funda protectora negra', 'Mouse inalámbrico'],
  passcode: 'PIN: 4829 (Usuario: Admin)',
  physicalCondition:
    'Carcasa superior con rayones leves de uso cotidiano, goma inferior trasera desgastada, pantalla y bisagras en buen estado sin fisuras.',
  notes:
    'El equipo se apaga de forma intermitente tras 15 minutos de uso intenso y el ventilador produce ruido excesivo. Cliente solicita respaldo de carpeta Documentos antes de formatear si fuera necesario.',
  diagnostic:
    'Sobrecalentamiento severo en procesador (96°C en reposo) por obstrucción total de polvo en disipador y pasta térmica seca. Unidad SSD NVMe al 92% de salud sin sectores dañados.',
  actionsPerformed: [
    'Desarmado completo y limpieza ultrasónica de disipador y turbina',
    'Aplicación de pasta térmica de alto rendimiento Thermal Grizzly',
    'Actualización de BIOS, drivers de gestión térmica y pruebas de estrés de 2 horas',
  ],
  parts: [
    { name: 'Pasta Térmica Kryonaut Alto Rendimiento', serial: 'TG-2026-01', price: 320, quantity: 1 },
    { name: 'Almohadilla Térmica VRM 1.5mm', serial: '', price: 180, quantity: 2 },
  ],
  quote: {
    labor: 850,
    total: 1530,
    authorized: true,
  },
  status: 'reparado',
  photos: [] as string[],
};
