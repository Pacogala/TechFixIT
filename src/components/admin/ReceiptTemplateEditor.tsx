import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  QrCode,
  RotateCcw,
  Download,
  Save,
  Check,
  Eye,
  SlidersHorizontal,
  ShieldAlert,
  ArrowUp,
  ArrowDown,
  CornerDownRight,
  Layers,
} from 'lucide-react';
import {
  BusinessSettings,
  PageLayoutMode,
  PaperSize,
  PdfDensity,
  PdfFontScale,
  ReceiptTemplateConfig,
  ReceiptTemplateSections,
  ReceiptTemplateSectionTitles,
  ReceiptTemplateType,
  TemplateBlockId,
} from '../../types';
import {
  getDefaultTemplate,
  resolveTemplateConfig,
  buildQrPayload,
  SAMPLE_PREVIEW_REPAIR,
  TEMPLATE_BLOCK_LABELS,
} from '../../lib/receiptTemplates';
import {
  generateQrDataUrl,
  generateReceptionReceipt,
  generateRepairReceipt,
} from '../../lib/pdfService';

interface ReceiptTemplateEditorProps {
  business: BusinessSettings;
  isAdmin: boolean;
  onSaveTemplates: (
    reception: ReceiptTemplateConfig,
    service: ReceiptTemplateConfig
  ) => Promise<void>;
}

const FONT_SIZE_CLASSES: Record<
  PdfFontScale,
  { base: string; section: string; table: string; small: string }
> = {
  compact: { base: 'text-[9px] leading-snug', section: 'text-[9.5px]', table: 'text-[8.5px]', small: 'text-[7.5px]' },
  normal: { base: 'text-[10px] leading-normal', section: 'text-[10.5px]', table: 'text-[9.5px]', small: 'text-[8px]' },
  large: { base: 'text-[11px] leading-relaxed', section: 'text-[11.5px]', table: 'text-[10.5px]', small: 'text-[9px]' },
};

const DENSITY_PREVIEW_PADDING: Record<PdfDensity, { bodyPad: string; blockGap: string; cellPad: string }> = {
  relaxed: { bodyPad: 'p-7', blockGap: 'space-y-5', cellPad: 'p-2' },
  normal: { bodyPad: 'p-6', blockGap: 'space-y-4', cellPad: 'p-1.5' },
  compact: { bodyPad: 'p-4', blockGap: 'space-y-2.5', cellPad: 'p-1' },
};

export default function ReceiptTemplateEditor({
  business,
  isAdmin,
  onSaveTemplates,
}: ReceiptTemplateEditorProps) {
  const [activeType, setActiveType] = useState<ReceiptTemplateType>('reception');
  const [receptionTemplate, setReceptionTemplate] = useState<ReceiptTemplateConfig>(() =>
    resolveTemplateConfig('reception', business)
  );
  const [serviceTemplate, setServiceTemplate] = useState<ReceiptTemplateConfig>(() =>
    resolveTemplateConfig('service', business)
  );
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testingPdf, setTestingPdf] = useState(false);

  useEffect(() => {
    setReceptionTemplate(resolveTemplateConfig('reception', business));
    setServiceTemplate(resolveTemplateConfig('service', business));
  }, [business]);

  const activeConfig = activeType === 'reception' ? receptionTemplate : serviceTemplate;

  const updateActiveConfig = (updater: (prev: ReceiptTemplateConfig) => ReceiptTemplateConfig) => {
    if (activeType === 'reception') {
      setReceptionTemplate(updater);
    } else {
      setServiceTemplate(updater);
    }
  };

  const toggleSection = (key: keyof ReceiptTemplateSections) => {
    updateActiveConfig((prev) => ({
      ...prev,
      sections: {
        ...prev.sections,
        [key]: !prev.sections[key],
      },
    }));
  };

  const updateSectionTitle = (key: keyof ReceiptTemplateSectionTitles, value: string) => {
    updateActiveConfig((prev) => ({
      ...prev,
      sectionTitles: {
        ...prev.sectionTitles,
        [key]: value,
      },
    }));
  };

  const isBlockApplicable = (blockId: TemplateBlockId): boolean => {
    if (activeType === 'reception' && (blockId === 'actions' || blockId === 'parts')) {
      return false;
    }
    return true;
  };

  const isBlockEnabledInPreview = (blockId: TemplateBlockId): boolean => {
    switch (blockId) {
      case 'client':
        return activeConfig.sections.showClientSection;
      case 'equipment':
        return activeConfig.sections.showEquipmentSection;
      case 'intakeChecklist':
        return (
          activeConfig.sections.showAccessories ||
          activeConfig.sections.showPasscode ||
          activeConfig.sections.showPhysicalCondition
        );
      case 'notesOrDiagnostic':
        return activeConfig.sections.showNotesOrDiagnostic;
      case 'actions':
        return activeType === 'service' && activeConfig.sections.showActionsPerformed;
      case 'parts':
        return activeType === 'service' && activeConfig.sections.showPartsTable;
      case 'photos':
        return activeConfig.sections.showPhotos;
      case 'terms':
        return (
          (activeConfig.sections.showTerms && Boolean(activeConfig.termsAndConditions.trim())) ||
          (activeConfig.sections.showCustomMessage && Boolean(activeConfig.customMessage.trim()))
        );
      case 'signatures':
        return activeConfig.sections.showSignatures;
      default:
        return false;
    }
  };

  const toggleBlockVisibility = (blockId: TemplateBlockId) => {
    switch (blockId) {
      case 'client':
        toggleSection('showClientSection');
        break;
      case 'equipment':
        toggleSection('showEquipmentSection');
        break;
      case 'intakeChecklist': {
        const anyOn =
          activeConfig.sections.showAccessories ||
          activeConfig.sections.showPasscode ||
          activeConfig.sections.showPhysicalCondition;
        updateActiveConfig((p) => ({
          ...p,
          sections: {
            ...p.sections,
            showAccessories: !anyOn,
            showPasscode: !anyOn,
            showPhysicalCondition: !anyOn,
          },
        }));
        break;
      }
      case 'notesOrDiagnostic':
        toggleSection('showNotesOrDiagnostic');
        break;
      case 'actions':
        toggleSection('showActionsPerformed');
        break;
      case 'parts':
        toggleSection('showPartsTable');
        break;
      case 'photos':
        toggleSection('showPhotos');
        break;
      case 'terms': {
        const anyFooter = activeConfig.sections.showTerms || activeConfig.sections.showCustomMessage;
        updateActiveConfig((p) => ({
          ...p,
          sections: {
            ...p.sections,
            showTerms: !anyFooter,
            showCustomMessage: !anyFooter,
          },
        }));
        break;
      }
      case 'signatures':
        toggleSection('showSignatures');
        break;
    }
  };

  const moveBlock = (blockId: TemplateBlockId, direction: -1 | 1) => {
    updateActiveConfig((prev) => {
      const order = [...prev.sectionOrder];
      const idx = order.indexOf(blockId);
      if (idx === -1) return prev;
      // Find next applicable index in direction
      let targetIdx = idx + direction;
      while (targetIdx >= 0 && targetIdx < order.length && !isBlockApplicable(order[targetIdx])) {
        targetIdx += direction;
      }
      if (targetIdx < 0 || targetIdx >= order.length) return prev;
      const [moved] = order.splice(idx, 1);
      order.splice(targetIdx, 0, moved);
      return { ...prev, sectionOrder: order };
    });
  };

  const togglePageBreakBefore = (blockId: TemplateBlockId) => {
    updateActiveConfig((prev) => {
      const currentVal = Boolean(prev.pageBreakBefore?.[blockId]);
      const nextBreaks = { ...(prev.pageBreakBefore || {}), [blockId]: !currentVal };
      return {
        ...prev,
        pageBreakBefore: nextBreaks,
      };
    });
  };

  const handlePageLayoutModeChange = (mode: PageLayoutMode) => {
    updateActiveConfig((prev) => {
      if (mode === 'two-pages') {
        const hasAnyBreak = Object.values(prev.pageBreakBefore || {}).some(Boolean);
        if (!hasAnyBreak) {
          const defaultSplitTarget: TemplateBlockId = prev.sections.showTerms
            ? 'terms'
            : 'signatures';
          return {
            ...prev,
            pageLayoutMode: mode,
            pageBreakBefore: { ...(prev.pageBreakBefore || {}), [defaultSplitTarget]: true },
          };
        }
      }
      return { ...prev, pageLayoutMode: mode };
    });
  };

  const qrPayload = useMemo(() => {
    const eq = `${SAMPLE_PREVIEW_REPAIR.equipment.brand} ${SAMPLE_PREVIEW_REPAIR.equipment.model}`;
    return buildQrPayload(
      activeConfig,
      SAMPLE_PREVIEW_REPAIR.id,
      SAMPLE_PREVIEW_REPAIR.client.name,
      eq
    );
  }, [activeConfig]);

  useEffect(() => {
    let mounted = true;
    if (!activeConfig.sections.showQrCode) {
      setQrPreviewUrl(null);
      return;
    }
    generateQrDataUrl(qrPayload).then((url) => {
      if (mounted) setQrPreviewUrl(url);
    });
    return () => {
      mounted = false;
    };
  }, [qrPayload, activeConfig.sections.showQrCode]);

  const handleResetDefault = () => {
    const fresh = getDefaultTemplate(activeType);
    if (activeType === 'reception') {
      setReceptionTemplate(fresh);
    } else {
      setServiceTemplate(fresh);
    }
  };

  const handleSave = async () => {
    if (!isAdmin) return;
    setSaving(true);
    try {
      await onSaveTemplates(receptionTemplate, serviceTemplate);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleTestPdf = async () => {
    setTestingPdf(true);
    try {
      const mergedBusiness: BusinessSettings = {
        ...business,
        receiptTemplates: {
          reception: receptionTemplate,
          service: serviceTemplate,
        },
      };
      if (activeType === 'reception') {
        await generateReceptionReceipt(
          {
            id: SAMPLE_PREVIEW_REPAIR.id,
            client: SAMPLE_PREVIEW_REPAIR.client,
            equipment: SAMPLE_PREVIEW_REPAIR.equipment,
            accessories: SAMPLE_PREVIEW_REPAIR.accessories,
            passcode: SAMPLE_PREVIEW_REPAIR.passcode,
            physicalCondition: SAMPLE_PREVIEW_REPAIR.physicalCondition,
            notes: SAMPLE_PREVIEW_REPAIR.notes,
            business: mergedBusiness,
            photos: [],
          },
          receptionTemplate
        );
      } else {
        await generateRepairReceipt(
          SAMPLE_PREVIEW_REPAIR,
          mergedBusiness,
          serviceTemplate
        );
      }
    } finally {
      setTestingPdf(false);
    }
  };

  // Group visible blocks into simulated preview pages
  const previewPages = useMemo(() => {
    const applicableOrder = activeConfig.sectionOrder.filter(
      (id) => isBlockApplicable(id) && isBlockEnabledInPreview(id)
    );

    if (activeConfig.pageLayoutMode === 'fit-one') {
      return [applicableOrder];
    }

    const pages: TemplateBlockId[][] = [[]];
    const hasExplicitBreaks = applicableOrder.some(
      (id, idx) => idx > 0 && Boolean(activeConfig.pageBreakBefore?.[id])
    );

    applicableOrder.forEach((blockId, idx) => {
      const manualBreak = idx > 0 && Boolean(activeConfig.pageBreakBefore?.[blockId]);
      const autoTwoPageBreak =
        activeConfig.pageLayoutMode === 'two-pages' &&
        !hasExplicitBreaks &&
        pages.length === 1 &&
        idx > 0 &&
        (blockId === 'photos' || blockId === 'terms' || blockId === 'signatures');

      if (manualBreak || autoTwoPageBreak) {
        pages.push([]);
      }
      pages[pages.length - 1].push(blockId);
    });

    return pages;
  }, [activeConfig, activeType]);

  const primaryColor = business.pdfPrimaryColor || '#0f172a';
  const accentColor =
    business.pdfAccentColor || (activeType === 'reception' ? '#3b82f6' : '#10b981');

  const effectiveDensity: PdfDensity =
    activeConfig.pageLayoutMode === 'fit-one' ? 'compact' : activeConfig.density || 'normal';
  const effectiveFontScaleKey: PdfFontScale =
    activeConfig.pageLayoutMode === 'fit-one' && activeConfig.fontSize === 'large'
      ? 'normal'
      : activeConfig.pageLayoutMode === 'fit-one' && activeConfig.fontSize === 'normal'
        ? 'compact'
        : activeConfig.fontSize || 'normal';

  const fontScale = FONT_SIZE_CLASSES[effectiveFontScaleKey];
  const densityStyles = DENSITY_PREVIEW_PADDING[effectiveDensity];

  const applicableOrderedBlocks = activeConfig.sectionOrder.filter(isBlockApplicable);

  const renderPreviewBlock = (blockId: TemplateBlockId) => {
    switch (blockId) {
      case 'client':
        return (
          <div key={blockId}>
            <h5
              className={`font-bold uppercase pb-1 border-b border-slate-300 mb-1.5 ${fontScale.section}`}
              style={{ color: primaryColor }}
            >
              {activeConfig.sectionTitles.client}
            </h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-slate-700">
              <p>
                <strong className="text-slate-600">Nombre:</strong>{' '}
                {SAMPLE_PREVIEW_REPAIR.client.name}
              </p>
              <p className="font-mono tabular-nums">
                <strong className="font-sans text-slate-600">Teléfono:</strong>{' '}
                {SAMPLE_PREVIEW_REPAIR.client.phone}
              </p>
            </div>
          </div>
        );

      case 'equipment':
        return (
          <div key={blockId}>
            <h5
              className={`font-bold uppercase pb-1 border-b border-slate-300 mb-1.5 ${fontScale.section}`}
              style={{ color: primaryColor }}
            >
              {activeConfig.sectionTitles.equipment}
            </h5>
            <table className={`w-full border-collapse border border-slate-300 ${fontScale.table}`}>
              <thead>
                <tr style={{ backgroundColor: primaryColor }} className="text-white">
                  <th className={`text-left border border-slate-300 w-36 ${densityStyles.cellPad}`}>Campo</th>
                  <th className={`text-left border border-slate-300 ${densityStyles.cellPad}`}>Información</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className={`border border-slate-300 font-semibold bg-slate-50 ${densityStyles.cellPad}`}>
                    Tipo de Equipo
                  </td>
                  <td className={`border border-slate-300 ${densityStyles.cellPad}`}>
                    {SAMPLE_PREVIEW_REPAIR.equipment.type}
                  </td>
                </tr>
                <tr>
                  <td className={`border border-slate-300 font-semibold bg-slate-50 ${densityStyles.cellPad}`}>
                    Marca / Modelo
                  </td>
                  <td className={`border border-slate-300 ${densityStyles.cellPad}`}>
                    {SAMPLE_PREVIEW_REPAIR.equipment.brand}{' '}
                    {SAMPLE_PREVIEW_REPAIR.equipment.model}
                  </td>
                </tr>
                <tr>
                  <td className={`border border-slate-300 font-semibold bg-slate-50 ${densityStyles.cellPad}`}>
                    Número de Serie
                  </td>
                  <td className={`border border-slate-300 font-mono ${densityStyles.cellPad}`}>
                    {SAMPLE_PREVIEW_REPAIR.equipment.serial}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        );

      case 'intakeChecklist':
        return (
          <div key={blockId}>
            <h5
              className={`font-bold uppercase pb-1 border-b border-slate-300 mb-1.5 ${fontScale.section}`}
              style={{ color: primaryColor }}
            >
              {activeConfig.sectionTitles.intakeChecklist}
            </h5>
            <table className={`w-full border-collapse border border-slate-300 ${fontScale.table}`}>
              <tbody>
                {activeConfig.sections.showAccessories && (
                  <tr>
                    <td className={`border border-slate-300 font-semibold bg-slate-50 w-40 align-top ${densityStyles.cellPad}`}>
                      Accesorios entregados
                    </td>
                    <td className={`border border-slate-300 ${densityStyles.cellPad}`}>
                      {SAMPLE_PREVIEW_REPAIR.accessories.join(', ')}
                    </td>
                  </tr>
                )}
                {activeConfig.sections.showPasscode && (
                  <tr>
                    <td className={`border border-slate-300 font-semibold bg-slate-50 w-40 align-top ${densityStyles.cellPad}`}>
                      Contraseña / Acceso
                    </td>
                    <td className={`border border-slate-300 font-mono ${densityStyles.cellPad}`}>
                      {SAMPLE_PREVIEW_REPAIR.passcode}
                    </td>
                  </tr>
                )}
                {activeConfig.sections.showPhysicalCondition && (
                  <tr>
                    <td className={`border border-slate-300 font-semibold bg-slate-50 w-40 align-top ${densityStyles.cellPad}`}>
                      Estado físico al recibir
                    </td>
                    <td className={`border border-slate-300 ${densityStyles.cellPad}`}>
                      {SAMPLE_PREVIEW_REPAIR.physicalCondition}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        );

      case 'notesOrDiagnostic':
        return (
          <div key={blockId}>
            <h5
              className={`font-bold uppercase pb-1 border-b border-slate-300 mb-1.5 ${fontScale.section}`}
              style={{ color: primaryColor }}
            >
              {activeConfig.sectionTitles.notesOrDiagnostic}
            </h5>
            <p className="text-slate-700 break-words">
              {activeType === 'reception'
                ? SAMPLE_PREVIEW_REPAIR.notes
                : SAMPLE_PREVIEW_REPAIR.diagnostic}
            </p>
          </div>
        );

      case 'actions':
        return (
          <div key={blockId}>
            <h5
              className={`font-bold uppercase pb-1 border-b border-slate-300 mb-1.5 ${fontScale.section}`}
              style={{ color: primaryColor }}
            >
              {activeConfig.sectionTitles.actions}
            </h5>
            <ul className="space-y-1 pl-2 text-slate-700">
              {SAMPLE_PREVIEW_REPAIR.actionsPerformed.map((act, idx) => (
                <li key={idx}>• {act}</li>
              ))}
            </ul>
          </div>
        );

      case 'parts':
        return (
          <div key={blockId}>
            <h5
              className={`font-bold uppercase pb-1 border-b border-slate-300 mb-1.5 ${fontScale.section}`}
              style={{ color: primaryColor }}
            >
              {activeConfig.sectionTitles.parts}
            </h5>
            <table className={`w-full border-collapse border border-slate-300 ${fontScale.table}`}>
              <thead>
                <tr style={{ backgroundColor: primaryColor }} className="text-white">
                  <th className={`text-left border border-slate-300 ${densityStyles.cellPad}`}>
                    Descripción / Refacción
                  </th>
                  <th className={`text-center border border-slate-300 w-12 ${densityStyles.cellPad}`}>Cant.</th>
                  <th className={`text-right border border-slate-300 w-20 ${densityStyles.cellPad}`}>P. Unit</th>
                  <th className={`text-right border border-slate-300 w-20 ${densityStyles.cellPad}`}>Total</th>
                </tr>
              </thead>
              <tbody>
                {SAMPLE_PREVIEW_REPAIR.parts.map((part, idx) => (
                  <tr key={idx}>
                    <td className={`border border-slate-300 ${densityStyles.cellPad}`}>
                      {part.name} {part.serial ? `(S/N: ${part.serial})` : ''}
                    </td>
                    <td className={`border border-slate-300 text-center font-mono tabular-nums ${densityStyles.cellPad}`}>
                      {part.quantity}
                    </td>
                    <td className={`border border-slate-300 text-right font-mono tabular-nums ${densityStyles.cellPad}`}>
                      ${part.price.toLocaleString()}
                    </td>
                    <td className={`border border-slate-300 text-right font-mono tabular-nums ${densityStyles.cellPad}`}>
                      ${(part.price * part.quantity).toLocaleString()}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className={`border border-slate-300 ${densityStyles.cellPad}`}>
                    Mano de Obra / Servicio Técnico
                  </td>
                  <td className={`border border-slate-300 text-center font-mono tabular-nums ${densityStyles.cellPad}`}>
                    1
                  </td>
                  <td className={`border border-slate-300 text-right font-mono tabular-nums ${densityStyles.cellPad}`}>
                    ${SAMPLE_PREVIEW_REPAIR.quote.labor.toLocaleString()}
                  </td>
                  <td className={`border border-slate-300 text-right font-mono tabular-nums ${densityStyles.cellPad}`}>
                    ${SAMPLE_PREVIEW_REPAIR.quote.labor.toLocaleString()}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold" style={{ color: primaryColor }}>
                  <td colSpan={3} className={`border border-slate-300 text-right ${densityStyles.cellPad}`}>
                    TOTAL
                  </td>
                  <td className={`border border-slate-300 text-right font-mono tabular-nums ${densityStyles.cellPad}`}>
                    ${SAMPLE_PREVIEW_REPAIR.quote.total.toLocaleString()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        );

      case 'photos':
        return (
          <div key={blockId}>
            <h5
              className={`font-bold uppercase pb-1 border-b border-slate-300 mb-1.5 ${fontScale.section}`}
              style={{ color: primaryColor }}
            >
              {activeConfig.sectionTitles.photos}
            </h5>
            <div className="flex gap-2">
              {[1, 2, 3].map((slot) => (
                <div
                  key={slot}
                  className="w-16 h-16 rounded border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[8px] text-slate-400 font-semibold"
                >
                  Foto {slot}
                </div>
              ))}
            </div>
          </div>
        );

      case 'terms':
        return (
          <div key={blockId} className="space-y-2">
            {activeConfig.sections.showTerms && activeConfig.termsAndConditions.trim() && (
              <div>
                <h5
                  className={`font-bold uppercase pb-1 border-b border-slate-300 mb-1.5 ${fontScale.section}`}
                  style={{ color: primaryColor }}
                >
                  {activeConfig.sectionTitles.terms}
                </h5>
                <div className={`text-slate-500 whitespace-pre-line ${fontScale.small}`}>
                  {activeConfig.termsAndConditions}
                </div>
              </div>
            )}
            {activeConfig.sections.showCustomMessage && activeConfig.customMessage.trim() && (
              <p className="font-bold break-words" style={{ color: accentColor }}>
                {activeConfig.customMessage}
              </p>
            )}
          </div>
        );

      case 'signatures':
        return (
          <div key={blockId} className="pt-6 grid grid-cols-2 gap-10 text-center text-slate-500">
            <div>
              <div className="border-t border-slate-400 pt-1.5 text-[8.5px]">
                {activeConfig.signatureLeftLabel || 'Firma del Técnico'}
              </div>
            </div>
            <div>
              <div className="border-t border-slate-400 pt-1.5 text-[8.5px]">
                {activeConfig.signatureRightLabel || 'Firma del Cliente'}
              </div>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-brand-bg rounded-xl border border-brand-border">
            <button
              type="button"
              onClick={() => setActiveType('reception')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                activeType === 'reception'
                  ? 'bg-brand-primary text-white'
                  : 'text-brand-text-dim hover:text-brand-text'
              }`}
            >
              Recibo de Recepción
            </button>
            <button
              type="button"
              onClick={() => setActiveType('service')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                activeType === 'service'
                  ? 'bg-brand-primary text-white'
                  : 'text-brand-text-dim hover:text-brand-text'
              }`}
            >
              Ticket de Servicio y Salida
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleResetDefault}
            className="btn-outline py-2 px-3.5 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="size-3.5" /> Restaurar
          </button>
          <button
            type="button"
            disabled={testingPdf}
            onClick={handleTestPdf}
            className="btn-outline py-2 px-3.5 text-xs flex items-center gap-1.5 border-brand-primary/40 text-brand-primary hover:bg-brand-primary/10 whitespace-nowrap shrink-0"
          >
            <Download className="size-3.5" /> {testingPdf ? 'Generando...' : 'Probar PDF Real'}
          </button>
          <button
            type="button"
            disabled={saving || !isAdmin}
            onClick={handleSave}
            className={`btn-primary py-2 px-5 text-xs flex items-center gap-2 whitespace-nowrap shrink-0 ${
              saved ? 'bg-brand-success' : ''
            }`}
          >
            {saving ? (
              <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            ) : saved ? (
              <>
                <Check className="size-4" /> Guardado
              </>
            ) : (
              <>
                <Save className="size-4" /> Guardar Plantillas
              </>
            )}
          </button>
        </div>
      </div>

      {!isAdmin && (
        <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-200 text-xs flex items-center gap-3">
          <ShieldAlert className="size-4 shrink-0 text-amber-400" />
          <span>Solo los administradores pueden guardar cambios globales en las plantillas.</span>
        </div>
      )}

      {/* Split Editor + Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <div className="xl:col-span-5 space-y-6">
          {/* Paper, Pagination & Density */}
          <section className="card space-y-5">
            <div className="flex items-center justify-between border-b border-brand-border pb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-text flex items-center gap-2">
                <SlidersHorizontal className="size-4 text-brand-primary" /> Formato y Hojas
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-brand-text-dim">
                {activeConfig.paperSize === 'letter' ? '215.9 × 279.4 mm' : '210 × 297 mm'}
              </span>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-brand-text-dim mb-1.5 block">
                Distribución en Hojas
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-brand-bg rounded-xl border border-brand-border">
                {(
                  [
                    { id: 'auto', label: 'Automático' },
                    { id: 'fit-one', label: 'Ajustar a 1 Hoja' },
                    { id: 'two-pages', label: 'En 2 Hojas' },
                  ] as { id: PageLayoutMode; label: string }[]
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => handlePageLayoutModeChange(mode.id)}
                    className={`py-2 px-2 text-[11px] font-bold rounded-lg transition-colors whitespace-nowrap ${
                      activeConfig.pageLayoutMode === mode.id
                        ? 'bg-brand-primary text-white'
                        : 'text-brand-text-dim hover:text-brand-text'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-brand-text-dim mt-1.5">
                {activeConfig.pageLayoutMode === 'fit-one'
                  ? 'Compacta márgenes, espacios y tamaño de texto automáticamente para caber en 1 sola página.'
                  : activeConfig.pageLayoutMode === 'two-pages'
                    ? 'Divide el contenido en 2 hojas. Usa el botón Hoja 2 en la lista de abajo para elegir dónde hacer el salto.'
                    : 'Fluye naturalmente y cambia de hoja solo cuando falta espacio o agregas un salto manual.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-semibold text-brand-text-dim mb-1.5 block">
                  Tamaño de Hoja
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-brand-bg rounded-xl border border-brand-border">
                  {(['letter', 'a4'] as PaperSize[]).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => updateActiveConfig((p) => ({ ...p, paperSize: size }))}
                      className={`py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                        activeConfig.paperSize === size
                          ? 'bg-brand-primary text-white'
                          : 'text-brand-text-dim hover:text-brand-text'
                      }`}
                    >
                      {size === 'letter' ? 'Carta' : 'A4'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-brand-text-dim mb-1.5 block">
                  Escala de Texto
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-brand-bg rounded-xl border border-brand-border">
                  {(
                    [
                      { id: 'compact', label: 'Comp.' },
                      { id: 'normal', label: 'Normal' },
                      { id: 'large', label: 'Grande' },
                    ] as { id: PdfFontScale; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateActiveConfig((p) => ({ ...p, fontSize: opt.id }))}
                      className={`py-1.5 text-[11px] font-bold rounded-lg transition-colors whitespace-nowrap ${
                        activeConfig.fontSize === opt.id
                          ? 'bg-brand-primary text-white'
                          : 'text-brand-text-dim hover:text-brand-text'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-brand-text-dim mb-1.5 block">
                Márgenes y Espaciado
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-brand-bg rounded-xl border border-brand-border">
                {(
                  [
                    { id: 'relaxed', label: 'Amplio' },
                    { id: 'normal', label: 'Estándar' },
                    { id: 'compact', label: 'Compacto' },
                  ] as { id: PdfDensity; label: string }[]
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => updateActiveConfig((p) => ({ ...p, density: d.id }))}
                    className={`py-1.5 text-[11px] font-bold rounded-lg transition-colors whitespace-nowrap ${
                      activeConfig.density === d.id
                        ? 'bg-brand-primary text-white'
                        : 'text-brand-text-dim hover:text-brand-text'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between py-2 px-3 rounded-xl bg-brand-bg/60 border border-brand-border cursor-pointer">
              <div>
                <span className="text-xs font-semibold text-brand-text block">
                  Proteger bloques contra cortes
                </span>
                <span className="text-[11px] text-brand-text-dim">
                  Si una sección no cabe completa, la mueve limpia a la siguiente hoja.
                </span>
              </div>
              <input
                type="checkbox"
                checked={activeConfig.keepSectionsTogether}
                onChange={() =>
                  updateActiveConfig((p) => ({
                    ...p,
                    keepSectionsTogether: !p.keepSectionsTogether,
                  }))
                }
                className="accent-brand-primary w-4 h-4 shrink-0 cursor-pointer"
              />
            </label>

            <div className="space-y-3 pt-2 border-t border-brand-border">
              <div>
                <label className="text-[11px] font-semibold text-brand-text-dim mb-1 block">
                  Título del Comprobante
                </label>
                <input
                  value={activeConfig.documentTitle}
                  onChange={(e) =>
                    updateActiveConfig((p) => ({ ...p, documentTitle: e.target.value }))
                  }
                  className="input-base py-2 text-xs"
                  placeholder="Ej. RECIBO DE RECEPCIÓN"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-brand-text-dim mb-1 block">
                    Subtítulo
                  </label>
                  <input
                    value={activeConfig.subtitle}
                    onChange={(e) =>
                      updateActiveConfig((p) => ({ ...p, subtitle: e.target.value }))
                    }
                    className="input-base py-2 text-xs"
                    placeholder="Opcional"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-brand-text-dim mb-1 block">
                    Etiqueta de Folio
                  </label>
                  <input
                    value={activeConfig.folioLabel}
                    onChange={(e) =>
                      updateActiveConfig((p) => ({ ...p, folioLabel: e.target.value }))
                    }
                    className="input-base py-2 text-xs"
                    placeholder="FOLIO / TICKET"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Manual Block Order & Page Assignment */}
          <section className="card space-y-4">
            <div className="border-b border-brand-border pb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-text flex items-center gap-2">
                <Layers className="size-4 text-brand-primary" /> Orden Manual y Saltos de Hoja
              </h3>
              <p className="text-[11px] text-brand-text-dim mt-1">
                Sube o baja cada sección para cambiar su posición, o márcala para pasarla a la siguiente hoja.
              </p>
            </div>

            <div className="space-y-2">
              {applicableOrderedBlocks.map((blockId, idx) => {
                const enabled = isBlockEnabledInPreview(blockId);
                const hasBreak = Boolean(activeConfig.pageBreakBefore?.[blockId]);
                const canBreak = activeConfig.pageLayoutMode !== 'fit-one' && idx > 0 && enabled;

                return (
                  <div
                    key={blockId}
                    className={`p-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2 ${
                      enabled
                        ? 'bg-brand-bg/60 border-brand-border'
                        : 'bg-brand-bg/25 border-brand-border/40 opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() => toggleBlockVisibility(blockId)}
                        className="accent-brand-primary w-4 h-4 shrink-0 cursor-pointer"
                      />
                      <span className="text-xs font-semibold text-brand-text truncate">
                        {TEMPLATE_BLOCK_LABELS[blockId]}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {activeConfig.pageLayoutMode !== 'fit-one' && idx > 0 && (
                        <button
                          type="button"
                          disabled={!canBreak}
                          onClick={() => togglePageBreakBefore(blockId)}
                          title="Iniciar este elemento en la siguiente hoja"
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 border transition-colors whitespace-nowrap ${
                            hasBreak && enabled
                              ? 'bg-brand-secondary/20 border-brand-secondary text-brand-secondary'
                              : 'bg-brand-card border-brand-border text-brand-text-dim hover:text-brand-text disabled:opacity-40'
                          }`}
                        >
                          <CornerDownRight className="size-3" />
                          {hasBreak ? 'Salto Hoja' : 'Hoja +'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveBlock(blockId, -1)}
                        title="Mover arriba"
                        className="p-1.5 rounded-lg bg-brand-card border border-brand-border text-brand-text-dim hover:text-brand-text disabled:opacity-30"
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === applicableOrderedBlocks.length - 1}
                        onClick={() => moveBlock(blockId, 1)}
                        title="Mover abajo"
                        className="p-1.5 rounded-lg bg-brand-card border border-brand-border text-brand-text-dim hover:text-brand-text disabled:opacity-30"
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* QR Tracking Config */}
          <section className="card space-y-4">
            <div className="flex items-center justify-between border-b border-brand-border pb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-text flex items-center gap-2">
                <QrCode className="size-4 text-brand-secondary" /> Código QR de Seguimiento
              </h3>
              <button
                type="button"
                onClick={() => toggleSection('showQrCode')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  activeConfig.sections.showQrCode
                    ? 'bg-brand-success/20 text-brand-success'
                    : 'bg-brand-bg text-brand-text-dim border border-brand-border'
                }`}
              >
                {activeConfig.sections.showQrCode ? 'Activo' : 'Oculto'}
              </button>
            </div>

            {activeConfig.sections.showQrCode && (
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-brand-text-dim">
                      Contenido o URL del QR
                    </label>
                    <div className="flex gap-1.5">
                      {['{folio}', '{cliente}', '{equipo}'].map((token) => (
                        <button
                          key={token}
                          type="button"
                          onClick={() =>
                            updateActiveConfig((p) => ({
                              ...p,
                              qrContentTemplate: `${p.qrContentTemplate} ${token}`.trim(),
                            }))
                          }
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-brand-bg border border-brand-border text-brand-primary hover:border-brand-primary"
                        >
                          +{token}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    value={activeConfig.qrContentTemplate}
                    onChange={(e) =>
                      updateActiveConfig((p) => ({ ...p, qrContentTemplate: e.target.value }))
                    }
                    className="input-base py-2 text-xs font-mono"
                    placeholder="ORDEN:{folio} | CLIENTE:{cliente}"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-brand-text-dim mb-1 block">
                    Texto debajo del QR
                  </label>
                  <input
                    value={activeConfig.qrCaption}
                    onChange={(e) =>
                      updateActiveConfig((p) => ({ ...p, qrCaption: e.target.value }))
                    }
                    className="input-base py-2 text-xs"
                    placeholder="Escanea para seguimiento"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Header Items, Section Titles & Texts */}
          <section className="card space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-text border-b border-brand-border pb-3 flex items-center gap-2">
              <FileText className="size-4 text-brand-primary" /> Textos, Títulos y Detalles
            </h3>

            <div className="space-y-2">
              {(
                [
                  { key: 'showLogo', label: 'Logo del negocio en encabezado' },
                  { key: 'showBusinessDetails', label: 'Teléfono y dirección del negocio' },
                  { key: 'showRfc', label: 'RFC / Tax ID en encabezado' },
                  { key: 'showDate', label: 'Fecha y hora de emisión' },
                  ...(activeType === 'service'
                    ? [{ key: 'showStatusBadge' as const, label: 'Estado actual de la orden' }]
                    : []),
                ] as { key: keyof ReceiptTemplateSections; label: string }[]
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-brand-bg/50 border border-brand-border/60 cursor-pointer hover:border-brand-border"
                >
                  <span className="text-xs text-brand-text">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={activeConfig.sections[item.key]}
                    onChange={() => toggleSection(item.key)}
                    className="accent-brand-primary w-4 h-4 cursor-pointer"
                  />
                </label>
              ))}
            </div>

            <div className="pt-2 border-t border-brand-border space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand-text-dim">
                Títulos Editables por Sección
              </p>

              {(
                [
                  { titleKey: 'client', label: 'Datos del Cliente' },
                  { titleKey: 'equipment', label: 'Ficha del Equipo' },
                  { titleKey: 'intakeChecklist', label: 'Accesorios y Estado Físico' },
                  {
                    titleKey: 'notesOrDiagnostic',
                    label: activeType === 'reception' ? 'Falla / Observaciones' : 'Diagnóstico Técnico',
                  },
                  ...(activeType === 'service'
                    ? [
                        { titleKey: 'actions' as const, label: 'Acciones Realizadas' },
                        { titleKey: 'parts' as const, label: 'Tabla de Refacciones' },
                      ]
                    : []),
                  { titleKey: 'photos', label: 'Evidencia Fotográfica' },
                ] as { titleKey: keyof ReceiptTemplateSectionTitles; label: string }[]
              ).map((row) => (
                <div key={row.titleKey}>
                  <label className="text-[10px] font-semibold text-brand-text-dim block mb-1">
                    {row.label}
                  </label>
                  <input
                    value={activeConfig.sectionTitles[row.titleKey]}
                    onChange={(e) => updateSectionTitle(row.titleKey, e.target.value)}
                    className="input-base py-1.5 px-2.5 text-xs"
                  />
                </div>
              ))}

              {/* Sub-toggles for Intake Checklist */}
              <div className="p-3 rounded-xl bg-brand-bg/60 border border-brand-border space-y-1.5">
                <p className="text-[11px] font-semibold text-brand-text mb-1">
                  Campos dentro de Accesorios y Estado Físico
                </p>
                {(
                  [
                    { key: 'showAccessories', label: 'Accesorios entregados' },
                    { key: 'showPasscode', label: 'Contraseña / PIN de acceso' },
                    { key: 'showPhysicalCondition', label: 'Estado físico del equipo' },
                  ] as { key: keyof ReceiptTemplateSections; label: string }[]
                ).map((sub) => (
                  <label
                    key={sub.key}
                    className="flex items-center justify-between text-xs text-brand-text-dim cursor-pointer py-1"
                  >
                    <span>{sub.label}</span>
                    <input
                      type="checkbox"
                      checked={activeConfig.sections[sub.key]}
                      onChange={() => toggleSection(sub.key)}
                      className="accent-brand-primary w-4 h-4 cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Terms, Message & Signatures */}
            <div className="pt-2 border-t border-brand-border space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand-text-dim">
                Pie de Página y Firmas
              </p>

              <div className="p-2.5 rounded-xl bg-brand-bg/50 border border-brand-border/60 space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-semibold text-brand-text">Términos y Condiciones</span>
                  <input
                    type="checkbox"
                    checked={activeConfig.sections.showTerms}
                    onChange={() => toggleSection('showTerms')}
                    className="accent-brand-primary w-4 h-4 cursor-pointer"
                  />
                </label>
                {activeConfig.sections.showTerms && (
                  <>
                    <input
                      value={activeConfig.sectionTitles.terms}
                      onChange={(e) => updateSectionTitle('terms', e.target.value)}
                      className="input-base py-1.5 px-2.5 text-xs"
                      placeholder="Título de términos"
                    />
                    <textarea
                      value={activeConfig.termsAndConditions}
                      onChange={(e) =>
                        updateActiveConfig((p) => ({ ...p, termsAndConditions: e.target.value }))
                      }
                      className="input-base py-2 px-2.5 text-xs min-h-[84px]"
                      placeholder="Escribe cada cláusula en una línea..."
                    />
                  </>
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-brand-bg/50 border border-brand-border/60 space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-semibold text-brand-text">Mensaje Destacado</span>
                  <input
                    type="checkbox"
                    checked={activeConfig.sections.showCustomMessage}
                    onChange={() => toggleSection('showCustomMessage')}
                    className="accent-brand-primary w-4 h-4 cursor-pointer"
                  />
                </label>
                {activeConfig.sections.showCustomMessage && (
                  <input
                    value={activeConfig.customMessage}
                    onChange={(e) =>
                      updateActiveConfig((p) => ({ ...p, customMessage: e.target.value }))
                    }
                    className="input-base py-1.5 px-2.5 text-xs"
                    placeholder="Mensaje de agradecimiento o aviso..."
                  />
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-brand-bg/50 border border-brand-border/60 space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-semibold text-brand-text">Bloque de Doble Firma</span>
                  <input
                    type="checkbox"
                    checked={activeConfig.sections.showSignatures}
                    onChange={() => toggleSection('showSignatures')}
                    className="accent-brand-primary w-4 h-4 cursor-pointer"
                  />
                </label>
                {activeConfig.sections.showSignatures && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={activeConfig.signatureLeftLabel}
                      onChange={(e) =>
                        updateActiveConfig((p) => ({ ...p, signatureLeftLabel: e.target.value }))
                      }
                      className="input-base py-1.5 px-2.5 text-xs"
                      placeholder="Firma izquierda"
                    />
                    <input
                      value={activeConfig.signatureRightLabel}
                      onChange={(e) =>
                        updateActiveConfig((p) => ({ ...p, signatureRightLabel: e.target.value }))
                      }
                      className="input-base py-1.5 px-2.5 text-xs"
                      placeholder="Firma derecha"
                    />
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Right Live Multi-Page Paper Preview */}
        <div className="xl:col-span-7 xl:sticky xl:top-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-xs font-bold text-brand-text-dim">
              <Eye className="size-4 text-brand-primary" />
              <span>Vista Previa en Vivo</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {activeConfig.paperSize === 'letter' ? 'Carta' : 'A4'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-brand-text">
                {previewPages.length} {previewPages.length === 1 ? 'hoja' : 'hojas'}
              </span>
            </div>
            <span className="text-[11px] text-brand-text-dim">
              {activeConfig.pageLayoutMode === 'fit-one'
                ? 'Ajuste automático a 1 hoja activo'
                : 'Usa Probar PDF Real para verificar medidas exactas'}
            </span>
          </div>

          <div className="bg-slate-950/60 border border-brand-border rounded-2xl p-4 sm:p-6 space-y-6 overflow-auto max-h-[82vh]">
            {previewPages.map((pageBlocks, pageIdx) => (
              <div key={pageIdx} className="space-y-2">
                <div className="flex items-center justify-between max-w-[660px] mx-auto px-1">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-brand-text-dim tabular-nums">
                    Hoja {pageIdx + 1} de {previewPages.length}
                  </span>
                </div>

                <div
                  className={`mx-auto bg-white text-slate-800 shadow-2xl rounded-sm overflow-hidden transition-all ${
                    activeConfig.paperSize === 'letter' ? 'max-w-[660px]' : 'max-w-[640px]'
                  }`}
                  style={{
                    minHeight: activeConfig.paperSize === 'letter' ? '740px' : '780px',
                  }}
                >
                  {/* Header only on Page 1 */}
                  {pageIdx === 0 && (
                    <div
                      className="px-6 py-4 flex items-start justify-between gap-4 border-b-4"
                      style={{
                        backgroundColor: primaryColor,
                        borderBottomColor: accentColor,
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0 max-w-[54%]">
                        {activeConfig.sections.showLogo && business.logo && (
                          <img
                            src={business.logo}
                            alt="Logo del negocio"
                            className="w-11 h-11 object-contain bg-white/10 rounded p-1 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <h4 className="text-white font-bold text-sm tracking-tight break-words leading-tight">
                            {(business.name || 'TechCRM Solutions').toUpperCase()}
                          </h4>
                          {activeConfig.sections.showBusinessDetails && (
                            <p className="text-slate-200 text-[9px] mt-1 break-words leading-snug">
                              {[
                                business.phone ? `Tel: ${business.phone}` : 'Tel: 55 1234 5678',
                                business.address || 'Av. Tecnológica #402, Col. Centro',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="text-right max-w-[44%] shrink-0">
                        <p
                          className="font-bold text-xs uppercase tracking-tight break-words leading-tight"
                          style={{ color: accentColor }}
                        >
                          {activeConfig.documentTitle || 'COMPROBANTE'}
                        </p>
                        {activeConfig.subtitle && (
                          <p className="text-slate-300 text-[8.5px] mt-0.5 break-words">
                            {activeConfig.subtitle}
                          </p>
                        )}
                        <p className="text-white font-mono tabular-nums font-bold text-[10px] mt-1">
                          {activeConfig.folioLabel || 'FOLIO'}: {SAMPLE_PREVIEW_REPAIR.id}
                        </p>
                        {activeConfig.sections.showRfc && business.rfc && (
                          <p className="text-slate-300 font-mono text-[8px]">RFC: {business.rfc}</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Page Body */}
                  <div className={`${densityStyles.bodyPad} ${densityStyles.blockGap} ${fontScale.base}`}>
                    {/* Metadata & QR on Page 1 */}
                    {pageIdx === 0 &&
                      (activeConfig.sections.showDate ||
                        activeConfig.sections.showQrCode ||
                        (activeType === 'service' && activeConfig.sections.showStatusBadge)) && (
                        <div className="flex items-start justify-between gap-4">
                          <div className="space-y-1">
                            {activeConfig.sections.showDate && (
                              <div className="flex gap-2">
                                <span className="font-bold text-slate-500 uppercase text-[8.5px]">
                                  Fecha de emisión:
                                </span>
                                <span className="text-slate-900">17 de noviembre, 2026 · 18:15</span>
                              </div>
                            )}
                            <div className="flex gap-2">
                              <span className="font-bold text-slate-500 uppercase text-[8.5px]">
                                {activeConfig.folioLabel || 'FOLIO'}:
                              </span>
                              <span
                                className="font-mono font-bold tabular-nums"
                                style={{ color: primaryColor }}
                              >
                                #{SAMPLE_PREVIEW_REPAIR.id}
                              </span>
                            </div>
                            {activeType === 'service' && activeConfig.sections.showStatusBadge && (
                              <div className="flex gap-2">
                                <span className="font-bold text-slate-500 uppercase text-[8.5px]">
                                  Estado actual:
                                </span>
                                <span className="font-bold" style={{ color: accentColor }}>
                                  REPARADO
                                </span>
                              </div>
                            )}
                          </div>

                          {activeConfig.sections.showQrCode && (
                            <div className="p-1.5 bg-slate-50 border border-slate-200 rounded text-center shrink-0">
                              {qrPreviewUrl ? (
                                <img
                                  src={qrPreviewUrl}
                                  alt="QR de seguimiento"
                                  className="w-14 h-14 mx-auto"
                                />
                              ) : (
                                <div className="w-14 h-14 bg-slate-200 flex items-center justify-center text-[8px] text-slate-500">
                                  QR
                                </div>
                              )}
                              {activeConfig.qrCaption && (
                                <p className="text-[7px] font-bold text-slate-500 mt-1 max-w-[68px] truncate">
                                  {activeConfig.qrCaption}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                    {pageBlocks.map((blockId) => renderPreviewBlock(blockId))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
