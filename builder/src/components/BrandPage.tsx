import { useEffect, useMemo, useState } from 'react';
import type { Brand } from '../bridge/salesforceBridge';
import { salesforceBridge } from '../bridge/salesforceBridge';
import { compileEmailHtml } from '../compiler/compileEmail';
import { recipes, starter } from '../data/automations';
import { ColorField } from './InspectorPanel';
import { EmailThumb } from './ui';

const sample = recipes.find((r) => r.slug === 'order-active')!;

export function BrandPage({ brand: saved, onSaved }: { brand: Brand; onSaved: (brand: Brand) => void }) {
  const [brand, setBrand] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setBrand(saved), [saved]);
  const html = useMemo(() => compileEmailHtml(starter(sample, brand).document()), [brand]);
  const patch = (change: Partial<Brand>) => {
    setBrand({ ...brand, ...change });
    setStatus(null);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brand.company.trim()) return setStatus({ ok: false, text: 'Enter a company name.' });
    if (brand.logo && !/^https:\/\/[^\s"<>]+$/i.test(brand.logo))
      return setStatus({ ok: false, text: 'Use a logo URL that starts with https://' });
    if (!/^#[0-9a-f]{6}$/i.test(brand.color))
      return setStatus({ ok: false, text: 'Use a six-digit color, like #2563eb.' });
    const next = { ...brand, defaultSender: (brand.defaultSender || '').trim() };
    if (next.defaultSender && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(next.defaultSender))
      return setStatus({ ok: false, text: 'Enter a valid sender address, or leave it blank.' });
    setBusy(true);
    try {
      await salesforceBridge.saveBrand(next);
      onSaved(next);
      setStatus({ ok: true, text: 'Brand saved.' });
    } catch {
      setStatus({ ok: false, text: 'Could not save. Check your FairMailer Admin permissions.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="fm-page">
      <div className="fm-page-head">
        <h1>Brand</h1>
      </div>
      <div className="fm-brand">
        <form className="fm-form" noValidate onSubmit={(e) => void save(e)}>
          <label className="fm-field">
            <span>Company</span>
            <input type="text" maxLength={80} value={brand.company} onChange={(e) => patch({ company: e.target.value })} />
          </label>
          <label className="fm-field">
            <span>Default sender</span>
            <input
              type="email"
              maxLength={254}
              placeholder="noreply@example.org"
              value={brand.defaultSender || ''}
              onChange={(e) => patch({ defaultSender: e.target.value })}
            />
            <small>Fills in the From address across Studio and record pages.</small>
          </label>
          <ColorField label="Color" value={brand.color} onChange={(color) => patch({ color })} />
          <label className="fm-field">
            <span>Logo URL</span>
            <input
              type="text"
              inputMode="url"
              maxLength={255}
              placeholder="https://"
              value={brand.logo || ''}
              onChange={(e) => patch({ logo: e.target.value.trim() })}
            />
            <small>Use a public image that email apps can load.</small>
          </label>
          <label className="fm-field">
            <span>Footer address</span>
            <input type="text" maxLength={255} value={brand.footer || ''} onChange={(e) => patch({ footer: e.target.value })} />
          </label>
          <label className="fm-field">
            <span>Tax ID or EIN</span>
            <input
              type="text"
              maxLength={40}
              placeholder="12-3456789"
              value={brand.taxId || ''}
              onChange={(e) => patch({ taxId: e.target.value })}
            />
            <small>Optional. Used in donation receipts and tax statements.</small>
          </label>
          <p className="fm-note">Everyone in your org shares this brand. New automation emails use it. Existing emails stay the same.</p>
          <div className="fm-actions">
            <button type="submit" className="fm-btn fm-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save brand'}
            </button>
            <span role="status" className={status && !status.ok ? 'is-warning' : ''}>
              {status?.text}
            </span>
          </div>
        </form>
        <EmailThumb html={html} title="Brand preview" />
      </div>
    </main>
  );
}
