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
import { Braces, Layers } from 'lucide-react';
import { salesforceBridge } from './bridge/salesforceBridge';
import { BlocksPalette } from './components/BlocksPalette';
import { EmailCanvas, type SelectedTarget } from './components/EmailCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import { MergeFieldsPanel } from './components/MergeFieldsPanel';
import { PreviewPane } from './components/PreviewPane';
import { SendTestModal } from './components/SendTestModal';
import { SetupGuideModal } from './components/SetupGuideModal';
import { StarterGalleryModal } from './components/StarterGalleryModal';
import { StudioTopBar, type StudioViewMode } from './components/StudioTopBar';
import { TemplateLibrary } from './components/TemplateLibrary';
import { UseInFlowModal } from './components/UseInFlowModal';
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
import { OrderPreview } from './components/Welcome';
import { preferences, sampleOrder } from './state/onboarding';
import { useHistory } from './state/useHistory';
import type {
  BlockType,
  ColumnChildBlock,
  ConnectionInfo,
  EmailBlock,
  EmailDocument,
  EmailTheme,
  MergeFieldOption,
  RecordSearchOption,
  SObjectOption,
  SyncStatus,
  TemplateRecord,
} from './types/template';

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
      : STARTER_PRESETS[5].document().blocks,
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

export const App: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [lexOrigin, setLexOrigin] = useState<string | undefined>(undefined);
  const [currentUserEmail, setCurrentUserEmail] = useState('');
  const [objects, setObjects] = useState<SObjectOption[]>([]);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [connection, setConnection] = useState<ConnectionInfo | null>(null);
  const [user, setUser] = useState('');
  const [checking, setChecking] = useState(false);
  const inFlight = useRef(false);
  const linked = connection?.connected && !connection.needsManageScope;
  const [importing, setImporting] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Navigation & modals
  const [screen, setScreen] = useState<'library' | 'editor'>('library');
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
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Studio UI state
  const [leftTab, setLeftTab] = useState<'blocks' | 'merge'>('blocks');
  const [viewMode, setViewMode] = useState<StudioViewMode>('edit');
  const [useSamplePreview, setUseSamplePreview] = useState(false);
  const [previewRecordLabel, setPreviewRecordLabel] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedTarget | null>(null);
  const [fields, setFields] = useState<MergeFieldOption[]>([]);
  const [fieldsLoading, setFieldsLoading] = useState(false);
  const [sampleValues, setSampleValues] = useState<Record<string, string>>({});
  const [dragLabel, setDragLabel] = useState<string | null>(null);

  const activeInputInserterRef = useRef<((token: string) => void) | null>(null);

  const {
    state: doc,
    set: setDoc,
    reset: resetDoc,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useHistory<EmailDocument>(STARTER_PRESETS[5].document());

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
        setUser(boot.userId || '');
        setLexOrigin(boot.lexOrigin);
        setObjects(boot.objects);
        setTemplates(boot.templates);
        setCurrentUserEmail(boot.currentUserEmail);
        setIsStandalone(boot.isStandalone);
        setLoading(false);
        void refreshConnection();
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
    if (screen !== 'editor') return;
    setPreviewRecordLabel(null);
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
  }, [screen, targetObject]);

  const compiledHtml = useMemo(() => compileEmailHtml(doc, { preheader }), [doc, preheader]);

  const compiledPreviewHtml = useMemo(
    () =>
      compileEmailHtml(doc, {
        preheader,
        sampleValues: useSamplePreview ? sampleValues : undefined,
      }),
    [doc, preheader, useSamplePreview, sampleValues]
  );

  const autoText = useMemo(() => compileEmailText(doc), [doc]);
  const finalText = customText !== null ? customText : autoText;

  const detectedVariables = useMemo(
    () => extractVariables(subject, preheader, compiledHtml, finalText),
    [subject, preheader, compiledHtml, finalText]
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

  const openEditorWithStarter = (preset: StarterPreset) => {
    const existingSlugs = new Set(templates.map((t) => t.slug));
    let candidateSlug = preset.slug;
    let suffix = 2;
    while (existingSlugs.has(candidateSlug)) {
      candidateSlug = `${preset.slug}-${suffix}`;
      suffix += 1;
    }
    setSampleValues(preset.slug === 'order-confirmation' ? sampleOrder : {});
    setActiveId(undefined);
    setName(preset.name);
    setSlug(candidateSlug);
    setSlugTouched(false);
    setSubject(preset.subject);
    setPreheader(preset.preheader);
    setTargetObject(preset.targetObject);
    setSyncStatus('Local');
    setCustomText(null);
    resetDoc(preset.document());
    setSelected(null);
    setPreviewRecordLabel(null);
    setUseSamplePreview(false);
    setViewMode('edit');
    setDirty(true);
    setStarterModalOpen(false);
    setScreen('editor');
  };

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
    resetDoc(parsedDoc);
    setSelected(null);
    setPreviewRecordLabel(null);
    setUseSamplePreview(false);
    setViewMode('edit');
    setDirty(false);
    setScreen('editor');
  };

  const handleSeedStarters = async () => {
    setSeeding(true);
    try {
      const picks = [STARTER_PRESETS[0], STARTER_PRESETS[2], STARTER_PRESETS[3]];
      const created: TemplateRecord[] = [];
      for (const preset of picks) {
        const d = preset.document();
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
      showBanner('success', `Loaded ${created.length} recommended Salesforce starter templates.`);
      salesforceBridge.toast('success', 'Starters loaded', '3 templates added to your org.');
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Failed to load starters');
    } finally {
      setSeeding(false);
    }
  };

  const handleDuplicateTemplate = (tpl: TemplateRecord) => {
    const copyName = `${tpl.name} Copy`;
    const copySlug = slugifyName(`${tpl.slug}-copy-${Date.now().toString(36).slice(-3)}`);
    openEditorWithRecord({
      ...tpl,
      id: undefined,
      name: copyName,
      slug: copySlug,
      syncStatus: 'Local',
    });
    setDirty(true);
  };

  const handleDeleteTemplate = async (tpl: TemplateRecord) => {
    if (!window.confirm(`Delete template "${tpl.name}"?`)) return;
    try {
      await salesforceBridge.deleteTemplate(tpl.id, tpl.slug, tpl.syncStatus === 'Synced');
      setTemplates((prev) => prev.filter((t) => t.id !== tpl.id && t.slug !== tpl.slug));
      showBanner('success', `Deleted "${tpl.name}".`);
      salesforceBridge.toast('success', 'Template deleted', tpl.name);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Delete failed';
      showBanner('error', msg);
      salesforceBridge.toast('error', 'Delete failed', msg);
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
          `Imported ${res.importedCount} new template(s) (${res.totalRemote} total on FairMailer).`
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
      showBanner('error', 'Template name is required.');
      return;
    }
    if (!isValidSlug(slug)) {
      showBanner('error', 'Slug must start with a lowercase letter/number and contain only a-z, 0-9, -, _.');
      return;
    }
    if (!subject.trim()) {
      showBanner('error', 'Subject line is required.');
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
      setActiveId(saved.id);
      setSyncStatus(saved.syncStatus);
      setDirty(false);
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
        const okText = syncToFairMailer
          ? `Saved & synced "${saved.slug}" to FairMailer.`
          : `Saved draft "${saved.name}" in Salesforce.`;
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

  const mutateDoc = useCallback(
    (updater: (prev: EmailDocument) => EmailDocument) => {
      setDoc(updater);
      setDirty(true);
    },
    [setDoc]
  );

  const handleAddBlock = (type: BlockType, index?: number) => {
    const nb = createBlock(type, doc.theme.brandColor);
    mutateDoc((prev) => {
      const nextBlocks = [...prev.blocks];
      if (typeof index === 'number' && index >= 0 && index <= nextBlocks.length) {
        nextBlocks.splice(index, 0, nb);
      } else {
        nextBlocks.push(nb);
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
    mutateDoc((prev) => {
      const idx = prev.blocks.findIndex((b) => b.id === id);
      if (idx < 0) return prev;
      const copy = cloneBlockWithNewIds(prev.blocks[idx]);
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
    const child = createColumnChildBlock(type, doc.theme.brandColor);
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
    showBanner('info', `Applied brand color ${doc.theme.brandColor} to all buttons.`);
  };

  const handleSearchRecords = useCallback(
    (searchTerm: string) => salesforceBridge.searchRecords(targetObject, searchTerm),
    [targetObject]
  );

  const handleApplyRecordPreview = async (record: RecordSearchOption) => {
    try {
      const varsToResolve = detectedVariables.length > 0 ? detectedVariables : fields.slice(0, 12).map((f) => f.mergeToken.replace(/^\{\{|\}\}$/g, ''));
      const resolved = await salesforceBridge.previewRecordVariables(record.id, varsToResolve);
      setSampleValues((prev) => ({ ...prev, ...resolved }));
      setPreviewRecordLabel(record.label);
      setUseSamplePreview(true);
      showBanner('success', `Live preview populated from ${targetObject}: ${record.label}`);
    } catch (err) {
      showBanner('error', err instanceof Error ? err.message : 'Unable to load record preview');
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as { fromPalette?: boolean; blockType?: BlockType } | undefined;
    if (data?.fromPalette && data.blockType) {
      setDragLabel(`Add ${data.blockType}`);
    } else {
      const blk = doc.blocks.find((b) => b.id === event.active.id);
      setDragLabel(blk ? `Move ${blk.type}` : 'Move block');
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

  const handleInsertMergeToken = (token: string) => {
    if (activeInputInserterRef.current) {
      activeInputInserterRef.current(token);
      showBanner('info', `Inserted ${token}`);
    } else {
      showBanner('info', `Copied ${token} — click a text field or use its {{ }} button to insert.`);
    }
  };

  const handleSendTest = async (fromEmail: string, toEmail: string, delivery: 'test' | 'live') => {
    const renderedSubject = applySampleValues(subject, sampleValues, false);
    const renderedHtml = compileEmailHtml(doc, { preheader, sampleValues });
    const renderedText = applySampleValues(finalText, sampleValues, false);
    return salesforceBridge.sendTestEmail({
      delivery,
      confirmed: delivery === 'live',
      fromEmail,
      toEmail,
      subject: renderedSubject,
      html: renderedHtml,
      text: renderedText,
      templateSlug: syncStatus === 'Synced' && !dirty ? slug : undefined,
      variables: sampleValues,
    });
  };

  if (loading) {
    return (
      <div className="fm-loading-screen">
        <OrderPreview/>
        <p>Loading FairMailer Email Template Studio...</p>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="fm-loading-screen">
        <h2>Unable to load studio</h2>
        <p>Check that your administrator assigned FairMailer Admin. Then reload this tab.</p>
      </div>
    );
  }

  return (
    <div className="fm-shell">
      {banner && (
        <div className={`fm-floating-banner is-${banner.kind}`} role="status">
          {banner.text}
        </div>
      )}

      {screen === 'library' ? (
        <TemplateLibrary user={user} checking={checking}
          templates={templates}
          connection={connection}
          importing={importing}
          seeding={seeding}
          isStandalone={isStandalone}
          onNewTemplate={() => setStarterModalOpen(true)}
          onPickStarter={openEditorWithStarter}
          onSeedStarters={() => void handleSeedStarters()}
          onEditTemplate={openEditorWithRecord}
          onDuplicateTemplate={handleDuplicateTemplate}
          onDeleteTemplate={handleDeleteTemplate}
          onUseInFlow={(tpl) =>
            setFlowModalData({
              slug: tpl.slug,
              targetObject: tpl.targetObject,
              variables: tpl.variables,
            })
          }
          onImportRemote={handleImportRemote}
          onOpenSetup={() => setSetupOpen(true)}
          onRefreshConnection={() => void refreshConnection()}
        />
      ) : (
        <div className="fm-studio">
          <StudioTopBar
            name={name}
            slug={slug}
            targetObject={targetObject}
            objects={objects}
            syncStatus={syncStatus}
            dirty={dirty}
            saving={saving}
            canUndo={canUndo}
            canRedo={canRedo}
            viewMode={viewMode}
            useSamplePreview={useSamplePreview}
            connection={connection}
            onBack={() => {
              if (dirty && !window.confirm('Discard unsaved changes and return to template library?')) {
                return;
              }
              setScreen('library');
            }}
            onNameChange={(val) => {
              setName(val);
              if (!slugTouched) setSlug(slugifyName(val));
              setDirty(true);
            }}
            onSlugChange={(val) => {
              setSlug(val);
              setSlugTouched(true);
              setDirty(true);
            }}
            onTargetObjectChange={(val) => {
              setTargetObject(val);
              setDirty(true);
            }}
            onUndo={undo}
            onRedo={redo}
            onViewModeChange={setViewMode}
            onToggleSamplePreview={() => setUseSamplePreview((v) => !v)}
            onOpenUseInFlow={() =>
              setFlowModalData({
                slug,
                targetObject,
                variables: detectedVariables,
              })
            }
            onOpenSendTest={() => linked ? setSendTestOpen(true) : setSetupOpen(true)}
            onSaveLocal={() => void handleSave(false)}
            onSaveAndSync={() => linked ? void handleSave(true) : setSetupOpen(true)}
          />

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <div className="fm-workspace">
              <aside className="fm-left-sidebar">
                <div className="fm-sidebar-tabs">
                  <button
                    type="button"
                    className={leftTab === 'blocks' ? 'is-active' : ''}
                    onClick={() => setLeftTab('blocks')}
                  >
                    <Layers size={14} /> Blocks
                  </button>
                  <button
                    type="button"
                    className={leftTab === 'merge' ? 'is-active' : ''}
                    onClick={() => setLeftTab('merge')}
                  >
                    <Braces size={14} /> Merge Fields
                  </button>
                </div>

                <div className="fm-sidebar-scroll">
                  {leftTab === 'blocks' ? (
                    <BlocksPalette onAddBlock={(t) => handleAddBlock(t)} />
                  ) : (
                    <MergeFieldsPanel
                      targetObject={targetObject}
                      fields={fields}
                      loading={fieldsLoading}
                      detectedVariables={detectedVariables}
                      sampleValues={sampleValues}
                      previewRecordLabel={previewRecordLabel}
                      onSearchRecords={handleSearchRecords}
                      onApplyRecordPreview={handleApplyRecordPreview}
                      onClearRecordPreview={() => {
                        setPreviewRecordLabel(null);
                        setUseSamplePreview(false);
                      }}
                      onSampleValueChange={(k, v) =>
                        setSampleValues((prev) => ({ ...prev, [k]: v }))
                      }
                      onInsertToken={handleInsertMergeToken}
                    />
                  )}
                </div>
              </aside>

              <main className="fm-center-pane">
                {viewMode === 'edit' ? (
                  <EmailCanvas
                    doc={doc}
                    subject={subject}
                    preheader={preheader}
                    fields={fields}
                    selected={selected}
                    sampleValues={useSamplePreview ? sampleValues : undefined}
                    onSubjectChange={(val) => {
                      setSubject(val);
                      setDirty(true);
                    }}
                    onPreheaderChange={(val) => {
                      setPreheader(val);
                      setDirty(true);
                    }}
                    onSelect={setSelected}
                    onMoveBlock={handleMoveBlock}
                    onDuplicateBlock={handleDuplicateBlock}
                    onDeleteBlock={handleDeleteBlock}
                    onInsertBlockAt={(idx, type) => handleAddBlock(type, idx)}
                    onAddColumnChild={handleAddColumnChild}
                    onDeleteColumnChild={handleDeleteColumnChild}
                    onInlineTextUpdate={handleInlineTextUpdate}
                    onRegisterActiveInput={(fn) => {
                      activeInputInserterRef.current = fn;
                    }}
                  />
                ) : (
                  <PreviewPane
                    mode={viewMode}
                    subject={useSamplePreview ? applySampleValues(subject, sampleValues, false) : subject}
                    html={compiledPreviewHtml}
                    autoText={autoText}
                    customText={customText}
                    onCustomTextChange={(val) => {
                      setCustomText(val);
                      setDirty(true);
                    }}
                  />
                )}
              </main>

              <InspectorPanel
                theme={doc.theme}
                selectedBlock={selectedBlock}
                fields={fields}
                onThemeChange={handleThemeChange}
                onApplyBrandToAllButtons={handleApplyBrandToAllButtons}
                onBlockChange={handleSelectedBlockChange}
                onRegisterActiveInput={(fn) => {
                  activeInputInserterRef.current = fn;
                }}
              />
            </div>

            <DragOverlay>
              {dragLabel ? <div className="fm-drag-pill">{dragLabel}</div> : null}
            </DragOverlay>
          </DndContext>
        </div>
      )}

      <StarterGalleryModal
        open={starterModalOpen}
        onClose={() => setStarterModalOpen(false)}
        onSelect={openEditorWithStarter}
      />

      {setupOpen && <SetupGuideModal
        user={user} checking={checking}
        onTry={() => {
          setSetupOpen(false);
          if (screen === 'library') {
            openEditorWithStarter(STARTER_PRESETS[0]);
            setUseSamplePreview(true);
            setViewMode('desktop');
          }
          setSendTestOpen(true);
        }}
        lexOrigin={lexOrigin}
        connection={connection}
        onRefreshConnection={refreshConnection}
        onClose={() => setSetupOpen(false)}
      />}

      <UseInFlowModal
        open={Boolean(flowModalData)}
        slug={flowModalData?.slug || ''}
        targetObject={flowModalData?.targetObject || ''}
        detectedVariables={flowModalData?.variables || []}
        sampleValues={sampleValues}
        lexOrigin={lexOrigin}
        onClose={() => setFlowModalData(null)}
      />

      {sendTestOpen && <SendTestModal
        standalone={isStandalone}
        html={compileEmailHtml(doc,{preheader,sampleValues})}
        defaultToEmail={currentUserEmail}
        subject={applySampleValues(subject, sampleValues, false)}
        detectedVariables={detectedVariables}
        sampleValues={sampleValues}
        connection={connection}
        onSampleValueChange={(k, v) => setSampleValues((prev) => ({ ...prev, [k]: v }))}
        onSend={handleSendTest}
        onClose={() => setSendTestOpen(false)}
      />}
    </div>
  );
};
