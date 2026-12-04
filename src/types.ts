
export type UserRole = 'admin' | 'technician';

export interface User {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  createdAt: any;
}

export type RepairStatus = 'recibido' | 'diagnostico' | 'esperando_piezas' | 'reparado' | 'entregado';
export type EquipmentType = 'PC' | 'Laptop' | 'Celular' | 'Impresora' | 'Tablet' | 'Otro';

export interface Repair {
  id: string;
  customerId: string;
  customerName?: string; // Denormalized for easier search
  client?: any; // Full client info
  equipment: {
    type: EquipmentType;
    brand: string;
    model: string;
    serial: string;
  };
  accessories?: string[];
  passcode?: string;
  physicalCondition?: string;
  status: RepairStatus;
  diagnostic?: string;
  actionsPerformed?: string[];
  parts?: {
    name: string;
    serial?: string;
    price: number;
    quantity: number;
  }[];
  quote?: {
    total: number;
    labor: number;
    authorized: boolean;
    authorizedAt?: any;
    notes?: string;
  };
  notes: string;
  photos: string[];
  createdAt: any;
  updatedAt: any;
  technicianId: string;
}

export type SaleStatus = 'cotizacion' | 'vendido';

export interface Sale {
  id: string;
  customerId?: string;
  items: {
    productId?: string;
    name: string;
    price: number;
    quantity: number;
  }[];
  total: number;
  status: SaleStatus;
  createdAt: any;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  sku?: string;
  price: number;
  stock: number;
  minStock?: number;
}

export interface Activity {
  id: string;
  userId: string;
  userName: string;
  action: string;
  details: string;
  timestamp: any;
}

export type PaperSize = 'letter' | 'a4';
export type PdfFontScale = 'compact' | 'normal' | 'large';
export type PdfDensity = 'relaxed' | 'normal' | 'compact';
export type PageLayoutMode = 'auto' | 'fit-one' | 'two-pages';
export type ReceiptTemplateType = 'reception' | 'service';

export type TemplateBlockId =
  | 'client'
  | 'equipment'
  | 'intakeChecklist'
  | 'notesOrDiagnostic'
  | 'actions'
  | 'parts'
  | 'photos'
  | 'terms'
  | 'signatures';

export interface ReceiptTemplateSections {
  showLogo: boolean;
  showBusinessDetails: boolean;
  showRfc: boolean;
  showDate: boolean;
  showQrCode: boolean;
  showClientSection: boolean;
  showEquipmentSection: boolean;
  showAccessories: boolean;
  showPasscode: boolean;
  showPhysicalCondition: boolean;
  showNotesOrDiagnostic: boolean;
  showActionsPerformed: boolean;
  showPartsTable: boolean;
  showPhotos: boolean;
  showStatusBadge: boolean;
  showTerms: boolean;
  showCustomMessage: boolean;
  showSignatures: boolean;
}

export interface ReceiptTemplateSectionTitles {
  client: string;
  equipment: string;
  intakeChecklist: string;
  notesOrDiagnostic: string;
  actions: string;
  parts: string;
  photos: string;
  terms: string;
}

export interface ReceiptTemplateConfig {
  paperSize: PaperSize;
  pageLayoutMode: PageLayoutMode;
  density: PdfDensity;
  keepSectionsTogether: boolean;
  sectionOrder: TemplateBlockId[];
  pageBreakBefore: Partial<Record<TemplateBlockId, boolean>>;
  documentTitle: string;
  subtitle: string;
  folioLabel: string;
  fontSize: PdfFontScale;
  qrContentTemplate: string;
  qrCaption: string;
  sections: ReceiptTemplateSections;
  sectionTitles: ReceiptTemplateSectionTitles;
  termsAndConditions: string;
  customMessage: string;
  signatureLeftLabel: string;
  signatureRightLabel: string;
}

export interface BusinessSettings {
  name: string;
  rfc: string;
  address: string;
  phone: string;
  logo?: string;
  customMessage?: string;
  pdfPrimaryColor?: string;
  pdfAccentColor?: string;
  pdfTermsAndConditions?: string;
  whatsappDefaultPrefix?: string;
  receiptTemplates?: {
    reception?: ReceiptTemplateConfig;
    service?: ReceiptTemplateConfig;
  };
}

