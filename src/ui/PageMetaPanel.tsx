import { useState } from 'react';
import {
  COLLECTION_FIELD_TYPES,
  createCollection,
  createCollectionField,
  createCollectionItem,
} from '../core/collections';
import { printFormatLabel } from '../core/project';
import type { CollectionDef, CollectionFieldType, PageFile, ProjectFile } from '../core/types';
import { CollapsibleSection } from './CollapsibleSection';

interface PageMetaPanelProps {
  page: PageFile;
  project: ProjectFile;
  onPageField: (field: 'name' | 'title' | 'description' | 'socialImage', value: string) => void;
  /** Returns an error message when the slug is rejected (collision/invalid/home). */
  onSlugChange: (slug: string) => string | undefined;
  onSettingsField: (
    field: 'name' | 'baseUrl' | 'language' | 'favicon' | 'chromeHeader' | 'chromeFooter',
    value: string,
  ) => string | undefined;
  /** Print designs only (SPEC-0007 R8): reopen the format dialog to edit. */
  onEditPrintFormat?: () => void;
  /** Derived-navigation fields for web pages (SPEC-0006 R5). */
  onNavField?: (field: 'navLabel' | 'navHidden', value: string | boolean) => void;
  /** Create a chrome preset component from the current selection (M7.6). */
  onCreateChromePreset?: (slot: 'header' | 'footer') => void;
  /** Per-page chrome opt-outs (M7.6): false hides that slot on this page. */
  onPageChrome?: (field: 'header' | 'footer', value: boolean) => void;
  /** CMS collections (M10): replace the project's collection list. */
  onCollectionsChange?: (collections: CollectionDef[]) => void;
  /** Mark this page as a detail template for a collection ('' = off). */
  onCollectionTemplate?: (collectionId: string) => void;
}

const ITEM_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function CollectionsEditor({
  project,
  onCollectionsChange,
}: {
  project: ProjectFile;
  onCollectionsChange: (collections: CollectionDef[]) => void;
}) {
  const collections = project.collections ?? [];
  const [nameDraft, setNameDraft] = useState('');
  const [fieldDrafts, setFieldDrafts] = useState<Record<string, string>>({});
  const [fieldTypes, setFieldTypes] = useState<Record<string, CollectionFieldType>>({});
  const [itemDrafts, setItemDrafts] = useState<Record<string, string>>({});

  const update = (next: CollectionDef[]) => onCollectionsChange(next);
  const patch = (id: string, fn: (c: CollectionDef) => CollectionDef) =>
    update(collections.map((c) => (c.id === id ? fn(c) : c)));

  return (
    <div className="collections-editor">
      {collections.map((collection) => (
        <div key={collection.id} className="collection-card">
          <div className="field">
            <label className="field-label" htmlFor={`collection-name-${collection.id}`}>
              Collection
            </label>
            <div className="field-control">
              <input
                id={`collection-name-${collection.id}`}
                value={collection.name}
                onChange={(e) => patch(collection.id, (c) => ({ ...c, name: e.target.value }))}
              />
            </div>
            <button
              type="button"
              className="button ghost"
              onClick={() => update(collections.filter((c) => c.id !== collection.id))}
            >
              Delete collection
            </button>
          </div>
          <p className="field-hint">Fields</p>
          {collection.fields.map((field) => (
            <div key={field.id} className="collection-field-row">
              <span>
                {field.label} · {field.type}
              </span>
              <button
                type="button"
                className="button ghost"
                aria-label={`Delete field ${field.label}`}
                onClick={() =>
                  patch(collection.id, (c) => ({
                    ...c,
                    fields: c.fields.filter((f) => f.id !== field.id),
                    items: c.items.map((item) => {
                      const fields = { ...item.fields };
                      delete fields[field.id];
                      return { ...item, fields };
                    }),
                  }))
                }
              >
                ×
              </button>
            </div>
          ))}
          <div className="collection-add-row">
            <input
              aria-label={`New field label for ${collection.name}`}
              placeholder="Field label e.g. Title"
              value={fieldDrafts[collection.id] ?? ''}
              onChange={(e) => setFieldDrafts((d) => ({ ...d, [collection.id]: e.target.value }))}
            />
            <select
              aria-label={`New field type for ${collection.name}`}
              value={fieldTypes[collection.id] ?? 'text'}
              onChange={(e) =>
                setFieldTypes((t) => ({ ...t, [collection.id]: e.target.value as CollectionFieldType }))
              }
            >
              {COLLECTION_FIELD_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="button ghost"
              disabled={!(fieldDrafts[collection.id] ?? '').trim()}
              onClick={() => {
                const label = (fieldDrafts[collection.id] ?? '').trim();
                patch(collection.id, (c) => ({
                  ...c,
                  fields: [...c.fields, createCollectionField(label, fieldTypes[collection.id] ?? 'text')],
                }));
                setFieldDrafts((d) => ({ ...d, [collection.id]: '' }));
              }}
            >
              Add field
            </button>
          </div>
          <p className="field-hint">Items</p>
          {collection.items.map((item) => (
            <div key={item.id} className="collection-item">
              <div className="field">
                <label className="field-label" htmlFor={`collection-item-${item.id}`}>
                  Item slug
                </label>
                <div className="field-control">
                  <input
                    id={`collection-item-${item.id}`}
                    value={item.slug}
                    onChange={(e) =>
                      patch(collection.id, (c) => ({
                        ...c,
                        items: c.items.map((it) => (it.id === item.id ? { ...it, slug: e.target.value } : it)),
                      }))
                    }
                  />
                </div>
              </div>
              {collection.fields.map((field) => (
                <div key={field.id} className="field">
                  <label className="field-label" htmlFor={`collection-item-${item.id}-${field.id}`}>
                    {field.label}
                  </label>
                  <div className="field-control">
                    <input
                      id={`collection-item-${item.id}-${field.id}`}
                      value={String(item.fields[field.id] ?? '')}
                      onChange={(e) =>
                        patch(collection.id, (c) => ({
                          ...c,
                          items: c.items.map((it) =>
                            it.id === item.id
                              ? { ...it, fields: { ...it.fields, [field.id]: e.target.value } }
                              : it,
                          ),
                        }))
                      }
                    />
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="button ghost"
                aria-label={`Delete item ${item.slug}`}
                onClick={() =>
                  patch(collection.id, (c) => ({ ...c, items: c.items.filter((it) => it.id !== item.id) }))
                }
              >
                Delete item
              </button>
            </div>
          ))}
          <div className="collection-add-row">
            <input
              aria-label={`New item slug for ${collection.name}`}
              placeholder="Item slug e.g. hello-world"
              value={itemDrafts[collection.id] ?? ''}
              onChange={(e) => setItemDrafts((d) => ({ ...d, [collection.id]: e.target.value }))}
            />
            <button
              type="button"
              className="button ghost"
              disabled={
                !ITEM_SLUG.test(itemDrafts[collection.id] ?? '') ||
                collection.items.some((it) => it.slug === itemDrafts[collection.id])
              }
              onClick={() => {
                const slug = (itemDrafts[collection.id] ?? '').trim();
                patch(collection.id, (c) => ({ ...c, items: [...c.items, createCollectionItem(slug)] }));
                setItemDrafts((d) => ({ ...d, [collection.id]: '' }));
              }}
            >
              Add item
            </button>
          </div>
        </div>
      ))}
      <div className="collection-add-row">
        <input
          aria-label="New collection name"
          placeholder="Collection name e.g. Blog posts"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
        />
        <button
          type="button"
          className="button ghost"
          disabled={!nameDraft.trim()}
          onClick={() => {
            update([...collections, createCollection(nameDraft.trim())]);
            setNameDraft('');
          }}
        >
          Add collection
        </button>
      </div>
      <p className="field-hint">
        Mark a page as a collection template below, then bind its text/image nodes to fields (Advanced → Bind
        Field in the inspector). Export generates one page per item.
      </p>
    </div>
  );
}

function isValidBaseUrl(value: string): boolean {
  if (value.trim() === '') return true;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Page metadata + project settings for the active page (M4, Q21/Q22): the
 * values the site export writes into each page's <head> and the sitemap.
 * Slug commits on blur/Enter with inline errors; the home slug is fixed.
 * Print designs (SPEC-0007 R8) swap URL fields for format summary + edit.
 */
export function PageMetaPanel({ page, project, onPageField, onSlugChange, onSettingsField, onEditPrintFormat, onNavField, onCreateChromePreset, onPageChrome, onCollectionsChange, onCollectionTemplate }: PageMetaPanelProps) {
  const [slugDraft, setSlugDraft] = useState(page.slug);
  const [slugError, setSlugError] = useState<string | undefined>(undefined);
  const [baseUrlDraft, setBaseUrlDraft] = useState(project.settings.baseUrl ?? '');
  const [baseUrlError, setBaseUrlError] = useState<string | undefined>(undefined);

  const commitSlug = () => {
    const next = slugDraft.trim();
    if (next === page.slug) {
      setSlugError(undefined);
      return;
    }
    const error = onSlugChange(next);
    if (error) {
      setSlugError(error);
      setSlugDraft(page.slug);
    } else {
      setSlugError(undefined);
    }
  };

  const commitBaseUrl = () => {
    const next = baseUrlDraft.trim();
    if (!isValidBaseUrl(next)) {
      setBaseUrlError('Enter an http(s) URL, e.g. https://example.com');
      setBaseUrlDraft(project.settings.baseUrl ?? '');
      return;
    }
    setBaseUrlError(undefined);
    onSettingsField('baseUrl', next);
  };

  const isHome = page.slug === '';
  const isPrint = page.kind === 'print';
  const navEntry = project.pages.find((entry) => entry.id === page.id);
  const format = page.printFormat;

  return (
    <>
      <CollapsibleSection id="page-meta-page" title="Page" className="page-meta-panel" ariaLabel="Page metadata">
      <div className="field">
        <label className="field-label" htmlFor="page-meta-name">
          {isPrint ? 'Name' : 'Page name'}
        </label>
        <div className="field-control">
          <input
            id="page-meta-name"
            type="text"
            value={page.name}
            onChange={(e) => onPageField('name', e.target.value)}
          />
        </div>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="page-meta-title">
          Title (browser tab)
        </label>
        <div className="field-control">
          <input
            id="page-meta-title"
            type="text"
            value={page.title}
            placeholder={page.name}
            onChange={(e) => onPageField('title', e.target.value)}
          />
        </div>
      </div>
      {isPrint ? (
        <div className="field">
          <span className="field-label" id="page-meta-print-format-label">Sheet</span>
          <div className="field-control">
            <span aria-labelledby="page-meta-print-format-label">
              {format
                ? `${printFormatLabel(format)} · ${format.widthMm}×${format.heightMm}mm · safe margin ${format.marginMm}mm`
                : 'Print design'}
            </span>{' '}
            {onEditPrintFormat && (
              <button type="button" className="button ghost" onClick={onEditPrintFormat}>
                Edit format…
              </button>
            )}
          </div>
          <p className="field-hint">Print designs are not published to the website, navigation or sitemap.</p>
        </div>
      ) : (
        <>
      <div className="field">
        <label className="field-label" htmlFor="page-meta-slug">
          Slug (URL path)
        </label>
        <div className="field-control">
          <input
            id="page-meta-slug"
            type="text"
            value={slugDraft}
            disabled={isHome}
            placeholder={isHome ? 'Home page — always /' : 'about, blog/post'}
            onChange={(e) => setSlugDraft(e.target.value)}
            onBlur={commitSlug}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
          />
        </div>
        {slugError ? (
          <p className="field-error" role="alert">
            {slugError}
          </p>
        ) : isHome ? (
          <p className="field-hint">The home page always lives at /</p>
        ) : (
          <p className="field-hint">Lowercase words joined by - and /</p>
        )}
      </div>
      {onNavField && (
        <>
          <div className="field">
            <label className="field-label" htmlFor="page-meta-navlabel">
              Navigation label
            </label>
            <div className="field-control">
              <input
                id="page-meta-navlabel"
                type="text"
                value={navEntry?.navLabel ?? ''}
                placeholder={page.name}
                onChange={(e) => onNavField('navLabel', e.target.value)}
              />
            </div>
            <p className="field-hint">Leave empty to use the page name in derived navigation.</p>
          </div>
          <label className="anim-check">
            <input
              type="checkbox"
              checked={navEntry?.navHidden ?? false}
              onChange={(e) => onNavField('navHidden', e.target.checked)}
            />{' '}
            Hide from navigation
          </label>
        </>
      )}
      {onPageChrome && (project.chrome?.headerId || project.chrome?.footerId) && (
        <>
          {project.chrome?.headerId && (
            <label className="anim-check">
              <input
                type="checkbox"
                checked={page.chrome?.header !== false}
                onChange={(e) => onPageChrome('header', e.target.checked)}
              />{' '}
              Show header on this page
            </label>
          )}
          {project.chrome?.footerId && (
            <label className="anim-check">
              <input
                type="checkbox"
                checked={page.chrome?.footer !== false}
                onChange={(e) => onPageChrome('footer', e.target.checked)}
              />{' '}
              Show footer on this page
            </label>
          )}
        </>
      )}
      {!isPrint && onCollectionTemplate && (
        <div className="field">
          <label className="field-label" htmlFor="page-meta-template">
            Collection template
          </label>
          <div className="field-control">
            <select
              id="page-meta-template"
              value={page.collectionTemplate?.collectionId ?? ''}
              onChange={(e) => onCollectionTemplate(e.target.value)}
            >
              <option value="">None — normal page</option>
              {(project.collections ?? []).map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.name}
                </option>
              ))}
            </select>
          </div>
          <p className="field-hint">
            Template pages are not exported directly: export generates one page per collection item under this
            page’s slug, with bound fields replaced. Add collections in Project settings.
          </p>
        </div>
      )}
      <div className="field">
        <label className="field-label" htmlFor="page-meta-description">
          Description
        </label>
        <div className="field-control">
          <textarea
            id="page-meta-description"
            rows={2}
            value={page.description}
            placeholder="Shown in search results and previews"
            onChange={(e) => onPageField('description', e.target.value)}
          />
        </div>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="page-meta-social">
          Social image
        </label>
        <div className="field-control">
          <input
            id="page-meta-social"
            type="text"
            value={page.socialImage ?? ''}
            placeholder="assets/share.jpg or https://…"
            onChange={(e) => onPageField('socialImage', e.target.value)}
          />
        </div>
      </div>
        </>
      )}

      </CollapsibleSection>
      <CollapsibleSection id="page-meta-project" title="Project" className="page-meta-panel" ariaLabel="Project settings">
      <div className="field">
        <label className="field-label" htmlFor="project-meta-name">
          Site name
        </label>
        <div className="field-control">
          <input
            id="project-meta-name"
            type="text"
            value={project.name}
            onChange={(e) => onSettingsField('name', e.target.value)}
          />
        </div>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="project-meta-baseurl">
          Base URL (for sitemap)
        </label>
        <div className="field-control">
          <input
            id="project-meta-baseurl"
            type="text"
            value={baseUrlDraft}
            placeholder="https://example.com"
            onChange={(e) => setBaseUrlDraft(e.target.value)}
            onBlur={commitBaseUrl}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
          />
        </div>
        {baseUrlError ? (
          <p className="field-error" role="alert">
            {baseUrlError}
          </p>
        ) : (
          <p className="field-hint">Leave empty to skip sitemap.xml</p>
        )}
      </div>
      <div className="field">
        <label className="field-label" htmlFor="project-meta-language">
          Language
        </label>
        <div className="field-control">
          <input
            id="project-meta-language"
            type="text"
            value={project.settings.language}
            onChange={(e) => onSettingsField('language', e.target.value)}
          />
        </div>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="project-meta-favicon">
          Favicon
        </label>
        <div className="field-control">
          <input
            id="project-meta-favicon"
            type="text"
            value={project.settings.favicon ?? ''}
            placeholder="assets/favicon.ico or https://…"
            onChange={(e) => onSettingsField('favicon', e.target.value)}
          />
        </div>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="project-chrome-header">
          Header component
        </label>
        <div className="field-control">
          <select
            id="project-chrome-header"
            value={project.chrome?.headerId ?? ''}
            onChange={(e) => onSettingsField('chromeHeader', e.target.value)}
          >
            <option value="">None</option>
            {project.components.map((def) => (
              <option key={def.id} value={def.id}>{def.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label className="field-label" htmlFor="project-chrome-footer">
          Footer component
        </label>
        <div className="field-control">
          <select
            id="project-chrome-footer"
            value={project.chrome?.footerId ?? ''}
            onChange={(e) => onSettingsField('chromeFooter', e.target.value)}
          >
            <option value="">None</option>
            {project.components.map((def) => (
              <option key={def.id} value={def.id}>{def.name}</option>
            ))}
          </select>
        </div>
        {project.components.length === 0 && (
          <p className="field-hint">Create a component first (hierarchy ⋯ menu) to use it as site chrome.</p>
        )}
        {onCreateChromePreset && (
          <div className="token-inspector-actions">
            <button type="button" className="button ghost" onClick={() => onCreateChromePreset('header')}>
              Create header from selection
            </button>
            <button type="button" className="button ghost" onClick={() => onCreateChromePreset('footer')}>
              Create footer from selection
            </button>
          </div>
        )}
      </div>
      {onCollectionsChange && (
        <CollapsibleSection id="project-meta-collections" title="Collections" ariaLabel="Collections">
          <CollectionsEditor project={project} onCollectionsChange={onCollectionsChange} />
        </CollapsibleSection>
      )}
      </CollapsibleSection>
    </>
  );
}
