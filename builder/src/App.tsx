import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { salesforceBridge, type Brand } from './bridge/salesforceBridge';
import { ActivityPage } from './components/ActivityPage';
import { AppHeader, Logo, type Page } from './components/AppHeader';
import { AutomationsPage } from './components/AutomationsPage';
import { BlocksPalette, blockLabel } from './components/BlocksPalette';
import { BrandPage } from './components/BrandPage';
import { BulkSendPage } from './components/BulkSendPage';
import { CampaignsPage } from './components/CampaignsPage';
import { EmailCanvas, type SelectedTarget } from './components/EmailCanvas';
import { FocusDialog } from './components/FocusPicker';
import { HomePage } from './components/HomePage';
import { HealthPage } from './components/HealthPage';
import { ImportDialog, ImportNotes } from './components/ImportDialog';
import type { ConvertedTemplate } from './data/importTemplate';
import { InspectorPanel } from './components/InspectorPanel';
import { PanelGrip } from './components/PanelGrip';
import { PreviewPane } from './components/PreviewPane';
import { SendTestModal } from './components/SendTestModal';
import { SetupGuideModal } from './components/SetupGuideModal';
import { StarterGalleryModal } from './components/StarterGalleryModal';
import { StudioTopBar, type StudioViewMode } from './components/StudioTopBar';
import { TemplateLibrary } from './components/TemplateLibrary';
import { FieldProvider } from './components/TokenField';
import { ConfirmDialog, type Confirmation } from './components/ui';
import { UseInFlowModal } from './components/UseInFlowModal';
import { Clouds, Welcome } from './components/Welcome';
import {
  applySampleValues,
  compileEmailHtml,
  compileEmailText,
  extractVariables,
  isValidSlug,
  slugifyName,
} from './compiler/compileEmail';
import {
  DEFAULT_THEME,
  STARTER_PRESETS,
  createBlock,
  createColumnChildBlock,
  nextBlockId,
  type StarterPreset,
} from './data/starters';
import { defaultBrand, recipes, starter } from './data/automations';
import { exampleValues, fieldLabel, suggestedFields } from './data/fieldLabels';
import { demoExample } from './state/demo';
import { fillCompany, unfinished } from './state/companyDetails';
import { preferences, sampleOrder } from './state/onboarding';
import { personalize, readFocus, type Focus } from './state/personalization';
import { useHistory } from './state/useHistory';
import type {
  ActivitySummary,
  BlockType,
  ColumnChildBlock,
  ConnectionInfo,
  EmailBlock,
  EmailDocument,
  EmailTheme,
  MergeFieldOption,
  OrgProfile,
  RecordSearchOption,
  SObjectOption,
  SampleRecordPayload,
  SyncStatus,
  TemplateRecord,
} from './types/template';

const BLANK_STARTER =
  STARTER_PRESETS.find((s) => s.id === 'blank') || STARTER_PRESETS[STARTER_PRESETS.length - 1];

function parseDesignJson(raw: string | undefined, fallbackHtml?: string): EmailDocument {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as EmailDocument;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.blocks)) {
        return {
          version: 1,
          theme: { ...DEFAULT_THEME, ...(parsed.theme || {}) },
          blocks: parsed.blocks,
        };
      }
    } catch {
      // fall through
    }
  }
  return {
    version: 1,
    theme: { ...DEFAULT_THEME },
    blocks: fallbackHtml
      ? [
          {
            ...(createBlock('html') as Extract<EmailBlock, { type: 'html' }>),
            html: fallbackHtml,
          },
        ]
      : BLANK_STARTER.document().blocks,
  };
}

function cloneBlockWithNewIds(block: EmailBlock): EmailBlock {
  const copy = JSON.parse(JSON.stringify(block)) as EmailBlock;
  copy.id = nextBlockId(copy.type);
  if (copy.type === 'keyValue') {
    copy.rows = copy.rows.map((r) => ({ ...r, id: nextBlockId('row') }));
  } else if (copy.type === 'columns') {
    copy.leftBlocks = copy.leftBlocks.map((c) => ({ ...c, id: nextBlockId(c.type) }));
    copy.rightBlocks = copy.rightBlocks.map((c) => ({ ...c, id: nextBlockId(c.type) }));
  }
  return copy;
}

/** Starter copy mentions Contact and Order fields, which stay empty when the email uses another object. */
function newBlock(type: BlockType, brandColor: string, fields: MergeFieldOption[]): EmailBlock {
  const block = createBlock(type, brandColor);
  if (block.type === 'heading') return { ...block, text: 'New heading' };
  if (block.type === 'text') return { ...block, text: 'Write your message here.' };
  if (block.type === 'callout') return { ...block, body: 'Add a detail people should notice.' };
  if (block.type === 'html') return { ...block, html: '<p style="margin:0;font-size:14px;">Your HTML</p>' };
  if (block.type === 'keyValue') {
    const rows = suggestedFields(fields, 3).map((f) => ({
      id: nextBlockId('row'),
      label: fieldLabel(f.mergeToken.replace(/[{}]/g, ''), fields),
      value: f.mergeToken,
    }));
    return { ...block, rows: rows.length ? rows : [{ id: nextBlockId('row'), label: 'Label', value: 'Value' }] };
  }
  return block;
}

export const App: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [lexOrigin, setLexOrigin] = useState<string | undefined>(undefined);
  const [orgName, setOrgName] = useState<string | undefined>(undefined);
  const [orgAddress, setOrgAddress] = useState<string | undefined>(undefined);
  const [orgProfile, setOrgProfile] = useState<OrgProfile | null>(null);
  const [sampleRecord, setSampleRecord] = useState<SampleRecordPayload | null>(null);
  const [activitySummary, setActivitySummary] = useState<ActivitySummary | undefined>(undefined);
  const [milestoneReached, setMilestoneReached] = useState(false);
  const [focus, setFocus] = useState<Focus>();
  const experience = useMemo(() => personalize(focus, orgProfile), [focus, orgProfile]);
  const [currentUserEmail, setCurrentUserEmail] = useState('');
  const [objects, setObjects] = useState<SObjectOption[]>([]);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [connection, setConnection] = useState<ConnectionInfo | null>(null);
  const [user, setUser] = useState('');
  const [checking, setChecking] = useState(false);
  const inFlight = useRef(false);
  const linked = connection?.connected && !connection.needsManageScope;
  const [importing, setImporting] = useState(false);
  const [importFrom, setImportFrom] = useState<'salesforce' | 'file' | null>(null);
  const [imported, setImported] = useState<{ list: ConvertedTemplate[]; saved: boolean } | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Navigation & modals
  const [page, setPage] = useState<Page>('templates');
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [ask, setAsk] = useState<Confirmation | null>(null);
  const [brand, setBrand] = useState<Brand>(defaultBrand);
  const [starterModalOpen, setStarterModalOpen] = useState(false);
  const [sendTestOpen, setSendTestOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [flowModalData, setFlowModalData] = useState<{
    slug: string;
    targetObject: string;
    variables: string[];
  } | null>(null);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Active template state
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [subject, setSubject] = useState('');
  const [preheader, setPreheader] = useState('');
  const [targetObject, setTargetObject] = useState('Contact');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('Local');
  const [customText, setCustomText] = useState<string | null>(null);
  const [detailsChanged, setDetailsChanged] = useState(false);
  const [saving, setSaving] = useState(false);

  // Studio UI state
  const [viewMode, setViewMode] = useState<StudioViewMode>('edit');
  const [previewRecordLabel, setPreviewRecordLabel] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedTarget | null>(null);
  const [fields, setFields] = useState<MergeFieldOption[]>([]);
  const [fieldsLoading, setFieldsLoading] = useState(false);
  const [sampleValues, setSampleValues] = useState<Record<string, string>>({});
  const [dragLabel, setDragLabel] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelWidth, setPanelWidth] = useState(320);

  const {
    state: doc,
    set: setDoc,
    reset: resetDoc,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useHistory<EmailDocument>(BLANK_STARTER.document());
  // Undoing back to the saved design counts as saved again.
  const savedDoc = useRef(doc);
  const dirty = detailsChanged || doc !== savedDoc.current;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const showBanner = useCallback((kind: 'success' | 'error' | 'info', text: string) => {
    setBanner({ kind, text });
    window.setTimeout(() => {
      setBanner((curr) => (curr?.text === text ? null : curr));
    }, 5000);
  }, []);

  const refreshConnection = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setChecking(true);
    try {
      const info = await salesforceBridge.checkConnection();
      setConnection(info);
    } catch {
      setConnection({connected:false, domains:[], issue:'unavailable'});
    } finally {
      setChecking(false);
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (linked) {
      preferences(user).write('connected', 'yes');
      preferences(user).write('step', '1');
    }
  }, [linked,user]);

  useEffect(() => {
    if (loading || bootError) return;
    let away = false;
    const check = () => {
      if (document.hidden) { away = true; return; }
      if (away) { away = false; void refreshConnection(); }
    };
    const blur = () => { away = true; };
    window.addEventListener('blur', blur);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [loading,bootError,refreshConnection]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const boot = await salesforceBridge.bootstrap();
        if (!active) return;
        if (boot.home) setPage('home');
        setUser(boot.userId || '');
        setFocus(readFocus(boot.userId || ''));
        setOrgName(boot.orgName);
        setOrgAddress(boot.orgAddress);
        setOrgProfile(boot.orgProfile ?? null);
        setSampleRecord(boot.sampleRecord ?? null);
        setActivitySummary(boot.activitySummary);
        setLexOrigin(boot.lexOrigin);
        setObjects(boot.objects);
        setTemplates(boot.templates);
        setCurrentUserEmail(boot.currentUserEmail);
        setIsStandalone(boot.isStandalone);
        setLoading(false);
        void refreshConnection();
        salesforceBridge
          .getBrand()
          .then((b) => {
            if (b && active) setBrand(b);
          })
          .catch(() => {});
      } catch (err) {
        if (!active) return;
        setBootError(err instanceof Error ? err.message : 'Failed to initialize FairMailer Studio');
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshConnection]);

  useEffect(() => {
    if (!editing) return;
    if (!targetObject) {
      setFields([]);
      return;
    }
    let active = true;
    setFieldsLoading(true);
    salesforceBridge
      .getObjectFields(targetObject)
      .then((list) => {
        if (active) setFields(list);
      })
      .catch(() => {
        if (active) setFields([]);
      })
      .finally(() => {
        if (active) setFieldsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [editing, targetObject]);

  const compiledHtml = useMemo(() => compileEmailHtml(doc, { preheader }), [doc, preheader]);

  const autoText = useMemo(() => compileEmailText(doc), [doc]);
  const finalText = customText !== null ? customText : autoText;

  const detectedVariables = useMemo(
    () => extractVariables(subject, preheader, compiledHtml, finalText),
    [subject, preheader, compiledHtml, finalText]
  );

  // Examples stand in until a record is chosen. Fields from another object stay missing, as they would when sending.
  const previewValues = useMemo(() => {
    const own = detectedVariables.filter((v) => !v.includes('.') || v.startsWith(`${targetObject}.`));
    const base = previewRecordLabel ? own.filter((v) => !v.includes('.')) : own;
    return { ...exampleValues(base), ...sampleValues };
  }, [detectedVariables, sampleValues, targetObject, previewRecordLabel]);

  const previewHtml = useMemo(
    () => compileEmailHtml(doc, { preheader, sampleValues: previewValues }),
    [doc, preheader, previewValues]
  );

  const selectedBlock: EmailBlock | null = useMemo(() => {
    if (!selected) return null;
    const parent = doc.blocks.find((b) => b.id === selected.blockId);
    if (!parent) return null;
    if (selected.childId && selected.columnSide && parent.type === 'columns') {
      const list = selected.columnSide === 'left' ? parent.leftBlocks : parent.rightBlocks;
      return list.find((c) => c.id === selected.childId) || null;
    }
    return parent;
  }, [doc.blocks, selected]);

  /** Brand settings come first. The Salesforce company profile fills what they leave out. */
  const personalizeStarterDoc = (input: EmailDocument): EmailDocument => {
    const own = brand.company?.trim();
    return fillCompany(input, {
      name: own && own !== defaultBrand.company ? own : orgName?.trim(),
      address: [brand.footer, orgAddress].find((value) => /\d/.test(value || '')),
      logo: brand.logo,
      sender: brand.defaultSender,
    });
  };

  const openEditorWithStarter = (
    preset: StarterPreset,
    preview?: { values: Record<string, string>; label: string },
  ) => {
    const existingSlugs = new Set(templates.map((t) => t.slug));
    let candidateSlug = preset.slug;
    let suffix = 2;
    while (existingSlugs.has(candidateSlug)) {
      candidateSlug = `${preset.slug}-${suffix}`;
      suffix += 1;
    }
    setSampleValues(preview?.values ?? (preset.slug === 'order-confirmation' ? sampleOrder : {}));
    setActiveId(undefined);
    setName(preset.name);
    setSlug(candidateSlug);
    setSlugTouched(false);
    setSubject(preset.subject);
    setPreheader(preset.preheader);
    setTargetObject(preset.targetObject);
    setSyncStatus('Local');
    setCustomText(null);
    const fresh = personalizeStarterDoc(preset.document());
    savedDoc.current = fresh;
    resetDoc(fresh);
    setSelected(null);
    setPreviewRecordLabel(preview?.label ?? null);
    setViewMode(preview ? 'desktop' : 'edit');
    setDetailsChanged(true);
    setStarterModalOpen(false);
    setEditing(true);
  };

  /** Opens the best first email for this org, already filled with a real record when there is one. */
  const handleQuickPreview = () => {
    const { example, picks } = experience;
    if (example)
      return openEditorWithStarter(picks[0], { values: example.values, label: 'Sample · ' + example.label });
    if (!sampleRecord)
      return openEditorWithStarter(STARTER_PRESETS[0], { values: sampleOrder, label: 'Sample order #1042' });
    const { objectApiName: object, label, values } = sampleRecord;
    const company = orgName?.trim() || brand.company?.trim() || 'Acme Industries';
    const forObject = (target: string, fallback: StarterPreset) =>
      STARTER_PRESETS.find((p) => p.targetObject === target) || fallback;
    if (object === 'Order')
      return openEditorWithStarter(STARTER_PRESETS[0], { values: { ...sampleOrder, ...values }, label });
    if (object === 'Case')
      return openEditorWithStarter(forObject('Case', STARTER_PRESETS[0]), {
        values: {
          update_note: 'Our team reviewed your case and posted an update below.',
          portal_url: 'https://example.com/cases',
          ...values,
        },
        label,
      });
    if (object === 'Lead')
      return openEditorWithStarter(
        starter(recipes[0], { ...brand, company, footer: orgAddress?.trim() || brand.footer }),
        { values: { ...values }, label },
      );
    openEditorWithStarter(forObject('Contact', STARTER_PRESETS[2]), {
      values: {
        app_name: company,
        action_url: 'https://example.com/dashboard',
        'Contact.Account.Name': company,
        ...values,
      },
      label,
    });
  };

  /** The website demo opens on a finished email that matches the page the visitor came from. */
  const demoOpened = useRef(false);
  useEffect(() => {
    if (loading || !isStandalone || demoOpened.current) return;
    demoOpened.current = true;
    const example = demoExample();
    if (!example) return;
    openEditorWithStarter(example);
    setViewMode('desktop');
    setDetailsChanged(false);
  });

  const openEditorWithRecord = (tpl: TemplateRecord) => {
    const parsedDoc = parseDesignJson(tpl.designJson, tpl.html);
    setSampleValues({});
    if (tpl.id) preferences(user).write('recent',tpl.id);
    setActiveId(tpl.id);
    setName(tpl.name);
    setSlug(tpl.slug);
    setSlugTouched(true);
    setSubject(tpl.subject);
    setPreheader(tpl.preheader || '');
    setTargetObject(tpl.targetObject || '');
    setSyncStatus(tpl.syncStatus);
    const auto = compileEmailText(parsedDoc);
    setCustomText(tpl.text && tpl.text.trim() !== auto.trim() ? tpl.text : null);
    savedDoc.current = parsedDoc;
    resetDoc(parsedDoc);
    setSelected(null);
    setPreviewRecordLabel(null);
    setViewMode('edit');
    setDetailsChanged(false);
    setEditing(true);
  };

  const handleSeedStarters = async () => {
    setSeeding(true);
    try {
      const { picks } = experience;
      const created: TemplateRecord[] = [];
      for (const preset of picks) {
        const d = personalizeStarterDoc(preset.document());
        const html = compileEmailHtml(d, { preheader: preset.preheader });
        const text = compileEmailText(d);
        const variables = extractVariables(preset.subject, preset.preheader, html, text);
        const saved = await salesforceBridge.saveTemplate({
          name: preset.name,
          slug: preset.slug,
          subject: preset.subject,
          preheader: preset.preheader,
          targetObject: preset.targetObject,
          designJson: JSON.stringify(d),
          html,
          text,
          variables,
          syncToFairMailer: false,
        });
        created.push(saved);
      }
      setTemplates((prev) => [...created, ...prev]);
      showBanner('success', created.length === 1 ? 'Added 1 starter.' : `Added ${created.length} starters.`);
      salesforceBridge.toast('success', 'Starters loaded', `${created.length} added to your org.`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to load starters');
    } finally {
      setSeeding(false);
    }
  };

  const handleDuplicateTemplate = (tpl: TemplateRecord) => {
    const copyName = `${tpl.name} copy`;
    const copySlug = slugifyName(`${tpl.slug}-copy-${Date.now().toString(36).slice(-3)}`);
    openEditorWithRecord({
      ...tpl,
      id: undefined,
      name: copyName,
      slug: copySlug,
      syncStatus: 'Local',
    });
    setDetailsChanged(true);
  };

  const handleDeleteTemplate = async (tpl: TemplateRecord) => {
    try {
      await salesforceBridge.deleteTemplate(tpl.id, tpl.slug, tpl.syncStatus === 'Synced');
      setTemplates((prev) => prev.filter((t) => t.id !== tpl.id && t.slug !== tpl.slug));
      showBanner('success', `Deleted ${tpl.name}.`);
      salesforceBridge.toast('success', 'Template deleted', tpl.name);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Delete failed';
      showBanner('error', msg);
      salesforceBridge.toast('error', 'Delete failed', msg);
    }
  };

  /** One template opens in the editor. Several are saved as drafts, with a list of what to check. */
  const handleConverted = async (list: ConvertedTemplate[]) => {
    const drafts = list.map((item) => {
      const design: EmailDocument = {
        version: 1,
        theme: { ...DEFAULT_THEME, brandColor: brand.color || DEFAULT_THEME.brandColor },
        blocks: [
          item.html
            ? { ...(createBlock('html') as Extract<EmailBlock, { type: 'html' }>), html: item.html }
            : { ...(createBlock('text') as Extract<EmailBlock, { type: 'text' }>), text: item.text },
        ],
      };
      const html = compileEmailHtml(design, { preheader: item.preheader });
      const text = compileEmailText(design);
      return {
        name: item.name,
        slug: slugifyName(`${item.name.slice(0, 40)}-${Math.random().toString(36).slice(2, 5)}`),
        subject: item.subject,
        preheader: item.preheader,
        targetObject: item.targetObject,
        designJson: JSON.stringify(design),
        html,
        text,
        variables: extractVariables(item.subject, item.preheader, html, text),
      };
    });
    setImportFrom(null);
    if (drafts.length === 1) {
      openEditorWithRecord({ ...drafts[0], syncStatus: 'Local' });
      setDetailsChanged(true);
      setImported({ list, saved: false });
      return;
    }
    setImporting(true);
    const saved: TemplateRecord[] = [];
    try {
      for (const draft of drafts) saved.push(await salesforceBridge.saveTemplate({ ...draft, syncToFairMailer: false }));
      setImported({ list, saved: true });
    } catch (err) {
      showBanner(
        'error',
        `${saved.length} of ${drafts.length} imported. ${err instanceof Error ? err.message : 'Salesforce could not save the rest.'}`,
      );
    } finally {
      setTemplates((prev) => [...saved, ...prev]);
      setImporting(false);
    }
  };

  const handleImportRemote = async () => {
    setImporting(true);
    try {
      const res = await salesforceBridge.importRemoteTemplates();
      setTemplates(res.templates);
      if (res.error) {
        showBanner('error', res.error);
      } else {
        showBanner(
          'success',
          res.importedCount
            ? `Imported ${res.importedCount} of ${res.totalRemote} templates from FairMailer.`
            : 'Every FairMailer template is already here.'
        );
      }
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleSave = async (syncToFairMailer: boolean) => {
    if (!name.trim()) {
      showBanner('error', 'Add a template name.');
      return;
    }
    if (!isValidSlug(slug)) {
      showBanner('error', 'Use lowercase letters, numbers, - or _ in the template ID. Start with a letter or number.');
      return;
    }
    if (!subject.trim()) {
      showBanner('error', 'Add a subject.');
      return;
    }
    setSaving(true);
    try {
      const saved = await salesforceBridge.saveTemplate({
        id: activeId,
        name: name.trim(),
        slug: slug.trim(),
        subject: subject.trim(),
        preheader: preheader.trim(),
        targetObject,
        designJson: JSON.stringify(doc),
        html: compiledHtml,
        text: finalText,
        variables: detectedVariables,
        syncToFairMailer,
      });
      if (saved.id) preferences(user).write('recent',saved.id);
      savedDoc.current = doc;
      setActiveId(saved.id);
      setSyncStatus(saved.syncStatus);
      setDetailsChanged(false);
      setTemplates((prev) => {
        const idx = prev.findIndex((t) => (saved.id && t.id === saved.id) || t.slug === saved.slug);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [saved, ...prev];
      });
      if (syncToFairMailer && saved.syncStatus === 'Error') {
        const errText = 'Draft saved in Salesforce. Check your connection before syncing again.';
        void refreshConnection();
        showBanner('error', errText);
        salesforceBridge.toast('warning', 'Saved locally (sync failed)', errText);
      } else {
        if (syncToFairMailer && saved.syncStatus === 'Synced') setMilestoneReached(true);
        const okText = syncToFairMailer
          ? `Saved and synced ${saved.name}.`
          : 'Draft saved in Salesforce.';
        showBanner('success', okText);
        salesforceBridge.toast('success', 'Template saved', okText);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save template';
      showBanner('error', msg);
      salesforceBridge.toast('error', 'Save failed', msg);
    } finally {
      setSaving(false);
    }
  };

  /** Sample links are easy to miss, so they get one question before the email can be sent. */
  const saveAndSync = () => {
    const left = unfinished(doc).filter((line) => !activeId || !line.includes('postal address'));
    if (!left.length) return void handleSave(true);
    setAsk({
      title: 'Finish this email first?',
      body: left.join(' '),
      action: 'Sync anyway',
      onConfirm: () => void handleSave(true),
    });
  };

  const mutateDoc = useCallback(
    (updater: (prev: EmailDocument) => EmailDocument) => {
      setDoc(updater);
    },
    [setDoc]
  );

  const handleAddBlock = (type: BlockType, index?: number) => {
    const nb = newBlock(type, doc.theme.brandColor, fields);
    mutateDoc((prev) => {
      const nextBlocks = [...prev.blocks];
      if (typeof index === 'number' && index >= 0 && index <= nextBlocks.length) {
        nextBlocks.splice(index, 0, nb);
      } else {
        // After the selected block, else above the footer.
        const at = prev.blocks.findIndex((b) => b.id === selected?.blockId);
        const last = prev.blocks.length - 1;
        nextBlocks.splice(at >= 0 ? at + 1 : prev.blocks[last]?.type === 'footer' ? last : last + 1, 0, nb);
      }
      return { ...prev, blocks: nextBlocks };
    });
    setSelected({ blockId: nb.id });
  };

  const handleMoveBlock = (id: string, dir: -1 | 1) => {
    mutateDoc((prev) => {
      const idx = prev.blocks.findIndex((b) => b.id === id);
      if (idx < 0) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.blocks.length) return prev;
      return { ...prev, blocks: arrayMove(prev.blocks, idx, target) };
    });
  };

  const handleDuplicateBlock = (id: string) => {
    const source = doc.blocks.find((b) => b.id === id);
    if (!source) return;
    const copy = cloneBlockWithNewIds(source);
    setSelected({ blockId: copy.id });
    mutateDoc((prev) => {
      const idx = prev.blocks.findIndex((b) => b.id === id);
      if (idx < 0) return prev;
      const next = [...prev.blocks];
      next.splice(idx + 1, 0, copy);
      return { ...prev, blocks: next };
    });
  };

  const handleDeleteBlock = (id: string) => {
    mutateDoc((prev) => ({ ...prev, blocks: prev.blocks.filter((b) => b.id !== id) }));
    if (selected?.blockId === id) setSelected(null);
  };

  const handleInlineTextUpdate = (blockId: string, newText: string) => {
    mutateDoc((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === blockId && (b.type === 'heading' || b.type === 'text')
          ? { ...b, text: newText }
          : b
      ),
    }));
  };

  const handleAddColumnChild = (
    parentId: string,
    side: 'left' | 'right',
    type: ColumnChildBlock['type']
  ) => {
    const base = createColumnChildBlock(type, doc.theme.brandColor);
    const child = base.type === 'text' ? { ...base, text: 'Write your message here.' } : base;
    mutateDoc((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => {
        if (b.id !== parentId || b.type !== 'columns') return b;
        return side === 'left'
          ? { ...b, leftBlocks: [...b.leftBlocks, child] }
          : { ...b, rightBlocks: [...b.rightBlocks, child] };
      }),
    }));
    setSelected({ blockId: parentId, columnSide: side, childId: child.id });
  };

  const handleDeleteColumnChild = (parentId: string, side: 'left' | 'right', childId: string) => {
    mutateDoc((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => {
        if (b.id !== parentId || b.type !== 'columns') return b;
        return side === 'left'
          ? { ...b, leftBlocks: b.leftBlocks.filter((c) => c.id !== childId) }
          : { ...b, rightBlocks: b.rightBlocks.filter((c) => c.id !== childId) };
      }),
    }));
    if (selected?.childId === childId) setSelected({ blockId: parentId });
  };

  const handleSelectedBlockChange = (updater: (b: EmailBlock) => EmailBlock) => {
    if (!selected) return;
    mutateDoc((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => {
        if (b.id !== selected.blockId) return b;
        if (selected.childId && selected.columnSide && b.type === 'columns') {
          const mapChild = (c: ColumnChildBlock) =>
            c.id === selected.childId ? (updater(c) as ColumnChildBlock) : c;
          return selected.columnSide === 'left'
            ? { ...b, leftBlocks: b.leftBlocks.map(mapChild) }
            : { ...b, rightBlocks: b.rightBlocks.map(mapChild) };
        }
        return updater(b);
      }),
    }));
  };

  const handleThemeChange = (patch: Partial<EmailTheme>) => {
    mutateDoc((prev) => ({ ...prev, theme: { ...prev.theme, ...patch } }));
  };

  const handleApplyBrandToAllButtons = () => {
    mutateDoc((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => {
        if (b.type === 'button') return { ...b, buttonColor: prev.theme.brandColor };
        if (b.type === 'columns') {
          const updateChild = (c: ColumnChildBlock) =>
            c.type === 'button' ? { ...c, buttonColor: prev.theme.brandColor } : c;
          return {
            ...b,
            leftBlocks: b.leftBlocks.map(updateChild),
            rightBlocks: b.rightBlocks.map(updateChild),
          };
        }
        return b;
      }),
    }));
    showBanner('info', 'All buttons use your brand color.');
  };

  const handleSearchRecords = useCallback(
    (searchTerm: string) => salesforceBridge.searchRecords(targetObject, searchTerm),
    [targetObject]
  );

  /** Drops the last record's values so an empty field never shows someone else's data. */
  const withoutRecordValues = (values: Record<string, string>) =>
    Object.fromEntries(Object.entries(values).filter(([k]) => !k.startsWith(`${targetObject}.`)));

  const handleApplyRecordPreview = async (record: RecordSearchOption) => {
    try {
      const varsToResolve = detectedVariables.length > 0 ? detectedVariables : fields.slice(0, 12).map((f) => f.mergeToken.replace(/^\{\{|\}\}$/g, ''));
      const resolved = await salesforceBridge.previewRecordVariables(record.id, varsToResolve);
      setSampleValues((prev) => ({ ...withoutRecordValues(prev), ...resolved }));
      setPreviewRecordLabel(record.label);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Unable to load record preview');
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as { fromPalette?: boolean; blockType?: BlockType } | undefined;
    if (data?.fromPalette && data.blockType) {
      setDragLabel(blockLabel(data.blockType));
    } else {
      const blk = doc.blocks.find((b) => b.id === event.active.id);
      setDragLabel(blk ? blockLabel(blk.type) : 'Block');
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDragLabel(null);
    const { active, over } = event;
    if (!over) return;
    const data = active.data.current as { fromPalette?: boolean; blockType?: BlockType } | undefined;
    if (data?.fromPalette && data.blockType) {
      const overIdx = doc.blocks.findIndex((b) => b.id === over.id);
      handleAddBlock(data.blockType, overIdx >= 0 ? overIdx : doc.blocks.length);
      return;
    }
    if (active.id !== over.id) {
      mutateDoc((prev) => {
        const oldIdx = prev.blocks.findIndex((b) => b.id === active.id);
        const newIdx = prev.blocks.findIndex((b) => b.id === over.id);
        if (oldIdx < 0 || newIdx < 0) return prev;
        return { ...prev, blocks: arrayMove(prev.blocks, oldIdx, newIdx) };
      });
    }
  };

  const handleSendTest = async (
    fromEmail: string,
    toEmail: string,
    delivery: 'test' | 'live' | 'onboarding',
    tracking: boolean,
  ) => {
    const renderedSubject = applySampleValues(subject, previewValues, false);
    const renderedHtml = compileEmailHtml(doc, { preheader, sampleValues: previewValues });
    const renderedText = applySampleValues(finalText, previewValues, false);
    const res = await salesforceBridge.sendTestEmail({
      tracking,
      delivery,
      confirmed: delivery !== 'test',
      fromEmail: delivery === 'onboarding' ? 'onboarding@fairmailer.com' : fromEmail,
      toEmail: delivery === 'onboarding' ? currentUserEmail : toEmail,
      subject: renderedSubject,
      html: renderedHtml,
      text: renderedText,
      templateSlug: syncStatus === 'Synced' && !dirty ? slug : undefined,
      variables: previewValues,
    });
    if (res.accepted) setMilestoneReached(true);
    return res;
  };

  const setSample = (key: string, value: string) => setSampleValues((prev) => ({ ...prev, [key]: value }));
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDetailsChanged(true);
    };
  const changeName = change((value: string) => {
    setName(value);
    if (!slugTouched) setSlug(slugifyName(value));
  });
  const confirmDelete = (tpl: TemplateRecord) =>
    setAsk({
      title: `Delete ${tpl.name}?`,
      body:
        tpl.syncStatus === 'Synced'
          ? `This deletes it from Salesforce and FairMailer. A Flow that uses the ID ${tpl.slug} can no longer send it.`
          : 'This deletes it from Salesforce.',
      action: 'Delete template',
      danger: true,
      onConfirm: () => void handleDeleteTemplate(tpl),
    });

  if (loading || (!templates.length && !connection && !bootError)) {
    return (
      <div className="fm-boot">
        <Logo size={72} />
        <p role="status">Opening FairMailer…</p>
        <Clouds />
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="fm-boot">
        <Logo size={72} />
        <h1>FairMailer could not open</h1>
        <p>Ask your administrator to assign you FairMailer Admin, then reload this tab.</p>
        <Clouds />
      </div>
    );
  }

  const prefs = preferences(user);
  const chooseFocus = (next: Focus) => {
    prefs.write('focus', next);
    setFocus(next);
    setFocusOpen(false);
  };
  const go = (next: Page) => {
    setIssuesOnly(false);
    setPage(next);
  };
  const first = (page === 'templates' || page === 'home') && templates.length === 0;
  const unsynced = templates.filter((t) => t.syncStatus !== 'Synced');
  const draft = unsynced.find((t) => t.id === prefs.read('recent')) || unsynced[0];
  // The first email comes before any question. The org already says which example fits.
  const welcome = first && !linked;
  return (
    <div className="fm-shell">
      {banner && (
        <div className={`fm-toast is-${banner.kind}`} role={banner.kind === 'error' ? 'alert' : 'status'}>
          {banner.text}
        </div>
      )}

      {!editing ? (
        <div className={`fm-home ${welcome ? 'is-sky' : ''}`}>
          {welcome && <Clouds />}
          <AppHeader
            page={page}
            onPage={go}
            connection={connection}
            checking={checking}
            demo={isStandalone}
            onSetup={() => setSetupOpen(true)}
          />
          {welcome ? (
            <Welcome
              example={experience.example}
              sampleRecord={sampleRecord}
              orgName={orgName}
              connection={connection}
              checking={checking}
              returning={Boolean(prefs.read('connected'))}
              progress={prefs.read('step') === '2'}
              onSetup={() => setSetupOpen(true)}
              onStart={handleQuickPreview}
              onBrowse={() => setStarterModalOpen(true)}
              onRetry={() => void refreshConnection()}
              onChangeFocus={() => setFocusOpen(true)}
            />
          ) : page === 'home' ? (
            <HomePage
              connection={connection}
              linked={Boolean(linked)}
              user={user}
              draft={draft?.name}
              onDraft={() => draft && openEditorWithRecord(draft)}
              onSetup={() => setSetupOpen(true)}
              onTemplates={() => setStarterModalOpen(true)}
              onSend={() => go('send')}
              onReview={() => {
                setIssuesOnly(true);
                setPage('activity');
              }}
              onActivity={() => go('activity')}
            />
          ) : page === 'templates' ? (
            <TemplateLibrary
              templates={templates}
              recentId={prefs.read('recent')}
              connection={connection}
              checking={checking}
              importing={importing}
              seeding={seeding}
              starters={experience.starters}
              picks={experience.picks}
              focus={focus}
              askForStar={
                prefs.read('starBannerDismissed') !== 'yes' &&
                (milestoneReached || (!isStandalone && (activitySummary?.total7d ?? 0) >= 10))
              }
              onStarDismissed={() => prefs.write('starBannerDismissed', 'yes')}
              onChangeFocus={() => setFocusOpen(true)}
              onNewTemplate={() => setStarterModalOpen(true)}
              onPickStarter={(preset) => openEditorWithStarter(preset)}
              onSeedStarters={() => void handleSeedStarters()}
              onEditTemplate={openEditorWithRecord}
              onDuplicateTemplate={handleDuplicateTemplate}
              onDeleteTemplate={confirmDelete}
              onUseInFlow={(tpl) =>
                setFlowModalData({ slug: tpl.slug, targetObject: tpl.targetObject, variables: tpl.variables })
              }
              onImportRemote={() => void handleImportRemote()}
              onImportSalesforce={() => setImportFrom('salesforce')}
              onImportFile={() => setImportFrom('file')}
              onOpenSetup={() => setSetupOpen(true)}
              onRefreshConnection={() => void refreshConnection()}
            />
          ) : page === 'automations' ? (
            <AutomationsPage
              brand={brand}
              onBrandChange={setBrand}
              templates={templates}
              objects={objects}
              connection={connection}
              standalone={isStandalone}
              primary={experience.primary}
              onDesign={(preset) => openEditorWithStarter(preset)}
              onEditTemplate={openEditorWithRecord}
            />
          ) : page === 'send' ? (
            <BulkSendPage
              templates={templates}
              objects={objects}
              connection={connection}
              standalone={isStandalone}
              defaultSender={brand.defaultSender}
              taxId={brand.taxId}
              onSetup={() => setSetupOpen(true)}
              onTemplates={() => go('templates')}
              onCampaigns={() => go('campaigns')}
              onActivity={() => go('activity')}
            />
          ) : page === 'campaigns' ? (
            <CampaignsPage templates={templates} onBack={() => go('send')} />
          ) : page === 'activity' ? (
            <ActivityPage
              issuesOnly={issuesOnly}
              lexOrigin={lexOrigin}
              standalone={isStandalone}
              onHealth={() => go('health')}
            />
          ) : page === 'health' ? (
            <HealthPage
              connection={connection}
              checking={checking}
              lexOrigin={lexOrigin}
              onRefresh={() => void refreshConnection()}
              onSetup={() => setSetupOpen(true)}
              onReview={() => {
                setIssuesOnly(true);
                setPage('activity');
              }}
            />
          ) : (
            <BrandPage brand={brand} onSaved={setBrand} />
          )}
        </div>
      ) : (
        <FieldProvider fields={fields}>
          <div className="fm-studio">
            <StudioTopBar
              name={name}
              syncStatus={syncStatus}
              dirty={dirty}
              saving={saving}
              linked={Boolean(linked)}
              canUndo={canUndo}
              canRedo={canRedo}
              viewMode={viewMode}
              onBack={() => {
                const leave = () => {
                  setEditing(false);
                };
                if (!dirty) return leave();
                setAsk({
                  title: 'Leave without saving?',
                  body: 'Your latest changes will be lost.',
                  action: 'Leave',
                  danger: true,
                  onConfirm: leave,
                });
              }}
              onNameChange={changeName}
              onUndo={undo}
              onRedo={redo}
              onViewModeChange={setViewMode}
              onOpenUseInFlow={() => setFlowModalData({ slug, targetObject, variables: detectedVariables })}
              onOpenSendTest={() => setSendTestOpen(true)}
              onOpenSetup={() => setSetupOpen(true)}
              onSaveLocal={() => void handleSave(false)}
              onSaveAndSync={() => (linked ? saveAndSync() : setSetupOpen(true))}
            />

            {viewMode === 'edit' ? (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                onDragCancel={() => setDragLabel(null)}
              >
                <div
                  className={`fm-workspace ${panelOpen ? '' : 'is-focused'}`}
                  style={{ '--panel': `${panelWidth}px` } as React.CSSProperties}
                >
                  <BlocksPalette onAddBlock={(type) => handleAddBlock(type)} />
                  <EmailCanvas
                    doc={doc}
                    subject={subject}
                    preheader={preheader}
                    selected={selected}
                    onSubjectChange={change(setSubject)}
                    onPreheaderChange={change(setPreheader)}
                    onSelect={setSelected}
                    onInsertBlockAt={(index, type) => handleAddBlock(type, index)}
                    onAddColumnChild={handleAddColumnChild}
                    onInlineTextUpdate={handleInlineTextUpdate}
                  />
                  <PanelGrip width={panelWidth} open={panelOpen} onWidth={setPanelWidth} onOpen={setPanelOpen} />
                  <InspectorPanel
                    name={name}
                    slug={slug}
                    targetObject={targetObject}
                    objects={objects}
                    subject={subject}
                    preheader={preheader}
                    theme={doc.theme}
                    selected={selected}
                    block={selectedBlock}
                    fieldsLoading={fieldsLoading}
                    onNameChange={changeName}
                    onSlugChange={change((value: string) => {
                      setSlug(value);
                      setSlugTouched(true);
                    })}
                    onTargetObjectChange={change((value: string) => {
                      setTargetObject(value);
                      setPreviewRecordLabel(null);
                    })}
                    onSubjectChange={change(setSubject)}
                    onPreheaderChange={change(setPreheader)}
                    onThemeChange={handleThemeChange}
                    onApplyBrandToAllButtons={handleApplyBrandToAllButtons}
                    onBlockChange={handleSelectedBlockChange}
                    onSelect={setSelected}
                    onMove={(dir) => selected && handleMoveBlock(selected.blockId, dir)}
                    onDuplicate={() => selected && handleDuplicateBlock(selected.blockId)}
                    onDelete={() => {
                      if (!selected) return;
                      if (selected.childId && selected.columnSide)
                        handleDeleteColumnChild(selected.blockId, selected.columnSide, selected.childId);
                      else handleDeleteBlock(selected.blockId);
                    }}
                  />
                </div>
                <DragOverlay>{dragLabel ? <div className="fm-drag">{dragLabel}</div> : null}</DragOverlay>
              </DndContext>
            ) : (
              <PreviewPane
                mode={viewMode}
                onModeChange={setViewMode}
                subject={applySampleValues(subject, previewValues, false)}
                previewHtml={previewHtml}
                html={compiledHtml}
                backdropColor={doc.theme.backdropColor}
                contentWidth={doc.theme.contentWidth}
                targetObject={targetObject}
                recordLabel={previewRecordLabel}
                variables={detectedVariables}
                values={previewValues}
                onValueChange={setSample}
                onSearchRecords={handleSearchRecords}
                onPickRecord={handleApplyRecordPreview}
                onClearRecord={() => {
                  setPreviewRecordLabel(null);
                  setSampleValues(withoutRecordValues);
                }}
                autoText={autoText}
                customText={customText}
                onCustomTextChange={change(setCustomText)}
              />
            )}
          </div>
        </FieldProvider>
      )}

      {starterModalOpen && (
        <StarterGalleryModal
          starters={experience.starters}
          focus={focus}
          onChangeFocus={() => setFocusOpen(true)}
          onClose={() => setStarterModalOpen(false)}
          onSelect={(preset) => openEditorWithStarter(preset)}
        />
      )}

      {setupOpen && (
        <SetupGuideModal
          user={user}
          checking={checking}
          lexOrigin={lexOrigin}
          connection={connection}
          onRefreshConnection={refreshConnection}
          onClose={() => setSetupOpen(false)}
          onTry={() => {
            setSetupOpen(false);
            if (!editing) {
              handleQuickPreview();
            }
            setSendTestOpen(true);
          }}
        />
      )}

      {flowModalData && (
        <UseInFlowModal
          slug={flowModalData.slug}
          targetObject={flowModalData.targetObject}
          detectedVariables={flowModalData.variables}
          sampleValues={sampleValues}
          lexOrigin={lexOrigin}
          onClose={() => setFlowModalData(null)}
        />
      )}

      {sendTestOpen && (
        <SendTestModal
          standalone={isStandalone}
          html={previewHtml}
          defaultToEmail={currentUserEmail}
          defaultSender={brand.defaultSender}
          subject={applySampleValues(subject, previewValues, false)}
          detectedVariables={detectedVariables}
          sampleValues={previewValues}
          connection={connection}
          onSampleValueChange={setSample}
          onSend={handleSendTest}
          onOpenSetup={() => {
            setSendTestOpen(false);
            setSetupOpen(true);
          }}
          onClose={() => setSendTestOpen(false)}
        />
      )}

      {focusOpen && <FocusDialog focus={focus} onChoose={chooseFocus} onClose={() => setFocusOpen(false)} />}

      {importFrom && (
        <ImportDialog
          from={importFrom}
          brand={brand}
          onClose={() => setImportFrom(null)}
          onImport={(list) => void handleConverted(list)}
        />
      )}
      {imported && (imported.saved || imported.list[0].notes.length > 0) && (
        <ImportNotes {...imported} onClose={() => setImported(null)} />
      )}

      {ask && <ConfirmDialog ask={ask} onClose={() => setAsk(null)} />}
    </div>
  );
};
