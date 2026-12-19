// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it } from 'vitest';
import { createComponentDef, createInstance } from '../core/components';
import { createNode } from '../core/document';
import { DEFAULT_BREAKPOINTS } from '../core/breakpoints';
import type { TokenGroup } from '../core/types';
import { registerBuiltinNodes } from '../elements';
import { AssetsPanel } from './AssetsPanel';
import { ComponentInspector } from './ComponentInspector';
import { ComponentsPanel } from './ComponentsPanel';
import { ElementPalette } from './ElementPalette';
import { HierarchyPanel } from './HierarchyPanel';
import { Inspector } from './Inspector';
import { PageList } from './PageList';
import { PageMetaPanel } from './PageMetaPanel';
import { TokenPanel } from './TokenPanel';
import { Toolbar } from './Toolbar';
import { createPage, createProject } from '../core/project';
import '../styles/global.css';

registerBuiltinNodes();

afterEach(() => cleanup());

const groups: TokenGroup[] = [
  {
    id: 'color',
    name: 'Color',
    tokens: [{ id: 'color/primary', name: 'Primary', value: '#7b6cf6', type: 'color' }],
  },
];

/**
 * Accessibility gate (SPEC-0002 Q5): axe over the editor chrome including
 * the M3 panels must report zero serious/critical violations. jsdom cannot
 * compute contrast, so colour-contrast lands in "incomplete" there — it is
 * audited manually against DESIGN_SYSTEM tokens (see docs).
 */
async function expectNoSeriousAxe(container: HTMLElement) {
  const results = await axe.run(container, {
    resultTypes: ['violations'],
  });
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`),
    'serious/critical axe violations',
  ).toEqual([]);
}

describe('editor accessibility (axe)', () => {
  it('toolbar, pages, palette and hierarchy have no serious violations', async () => {
    const home = createPage({ name: 'Home', slug: '', title: 'Home' });
    const project = createProject({ name: 'Site', pages: [{ id: home.id, slug: '' }] });
    const root = {
      ...createNode('page'),
      children: [createNode('heading'), createNode('stack')],
    };
    const { container } = render(
      <div>
        <Toolbar
          canUndo canRedo
          onUndo={() => {}} onRedo={() => {}} onNew={() => {}} onSave={() => {}}
          onLoad={() => {}} onExport={() => {}} onOpenFolder={() => {}}
          onSettings={() => {}}
          folderName={null} fsaSupported dirty={false}
        />
        <PageList
          project={project}
          pages={{ [home.id]: home }}
          activePageId={home.id}
          onSwitch={() => {}}
          onAdd={() => {}}
        />
        <ElementPalette onAdd={() => {}} />
        <HierarchyPanel root={root} selectedIds={[root.id]} onSelect={() => {}} onToggleCollapsed={() => {}} />
      </div>,
    );
    await expectNoSeriousAxe(container);
  });

  it('assets and page-meta panels have no serious violations (M4)', async () => {
    const page = createPage({ name: 'Home', slug: '', title: 'Home', description: 'Desc' });
    const project = createProject({ name: 'Site', pages: [{ id: page.id, slug: '' }] });
    project.assets = [{ path: 'assets/hero.jpg', name: 'hero.jpg', size: 2048 }];
    const { container } = render(
      <div>
        <AssetsPanel
          assets={project.assets}
          presentPaths={new Set(['assets/hero.jpg'])}
          refCounts={new Map([['assets/hero.jpg', 2]])}
          canApply
          onImport={() => {}}
          onApply={() => {}}
          onDelete={() => {}}
        />
        <PageMetaPanel
          page={page}
          project={project}
          onPageField={() => {}}
          onSlugChange={() => undefined}
          onSettingsField={() => undefined}
        />
      </div>,
    );
    await expectNoSeriousAxe(container);
  });

  it('token panel has no serious violations', async () => {
    const { container } = render(
      <TokenPanel groups={groups} onUpsert={() => {}} onRemove={() => {}} usages={new Map()} />,
    );
    await expectNoSeriousAxe(container);
  });

  it('components panel and instance inspector have no serious violations', async () => {
    const root = createNode('section');
    const def = createComponentDef({
      id: 'card',
      name: 'Card',
      root: { ...root, children: [{ id: 's', type: 'component-slot', name: 'Body', props: { slot: 'body' }, children: [] }] },
      exposedProps: ['padding'],
      slots: [{ name: 'body', label: 'Body' }],
    });
    const instance = createInstance(def);
    const { container } = render(
      <div>
        <ComponentsPanel
          components={[def]}
          instanceCounts={new Map([['card', 1]])}
          capturableNode={null}
          editingComponentId={null}
          onCreateFromNode={() => {}}
          onNewBlank={() => {}}
          onInsert={() => {}}
          onOpen={() => {}}
          onRename={() => {}}
          onToggleExposed={() => {}}
          onDelete={() => {}}
        />
        <ComponentInspector
          node={instance}
          def={def}
          tokenGroups={groups}
          onRename={() => {}}
          onDelete={() => {}}
          onDetach={() => {}}
          onOverride={() => {}}
          onSlotAdd={() => {}}
          onSlotRemove={() => {}}
          onSlotClear={() => {}}
          onSelectNode={() => {}}
        />
      </div>,
    );
    await expectNoSeriousAxe(container);
  });

  it('inspector with token picker has no serious violations', async () => {
    const node = {
      ...createNode('section'),
      props: { ...createNode('section').props, 'background-color': { token: 'color/primary' } as never },
    };
    const { container } = render(
      <Inspector
        node={node}
        canDelete
        breakpoints={[...DEFAULT_BREAKPOINTS]}
        activeBreakpointId="mobile"
        tokenGroups={groups}
        onActivateBreakpoint={() => {}}
        onChange={() => {}}
        onChangeAtBreakpoint={() => {}}
        onClearOverride={() => {}}
        onRename={() => {}}
        onDelete={() => {}}
      />,
    );
    await expectNoSeriousAxe(container);
  });
});
