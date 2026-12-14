// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SceneNode } from '../core/types';
import { registerBuiltinNodes } from '../elements';
import { NodeView } from './NodeView';

registerBuiltinNodes();

function node(type: string, props: SceneNode['props'], children: SceneNode[] = []): SceneNode {
  return { id: `id-${type}-${children.length}`, type, name: type, props, children };
}

describe('NodeView form and media rendering', () => {
  afterEach(() => cleanup());

  it('maps label for to htmlFor', () => {
    const { container } = render(
      <NodeView node={node('label', { text: 'Email', for: 'email-field' })} selectedIds={[]} onSelect={vi.fn()} />,
    );
    const label = container.querySelector('label');
    expect(label?.htmlFor).toBe('email-field');
    expect(label?.textContent).toBe('Email');
  });

  it('hides editor-hidden nodes on the canvas but still shows them in preview', () => {
    const hidden: SceneNode = {
      ...node('heading', { text: 'Hidden heading' }),
      editor: { hidden: true },
    };
    const { container, rerender } = render(
      <NodeView node={hidden} selectedIds={[]} onSelect={vi.fn()} />,
    );
    expect(container.querySelector('h2')).toBeNull();
    rerender(<NodeView node={hidden} selectedIds={[]} onSelect={vi.fn()} previewMode />);
    expect(container.querySelector('h2')?.textContent).toBe('Hidden heading');
  });

  it('renders a required email input read-only, and checked checkboxes checked', () => {
    const { container } = render(
      <NodeView
        node={node('input', { type: 'email', id: 'email-field', name: 'email', required: true, disabled: false })}
        selectedIds={[]}
        onSelect={vi.fn()}
      />,
    );
    const input = container.querySelector('input');
    expect(input?.required).toBe(true);
    expect(input?.disabled).toBe(false);
    expect(input?.readOnly).toBe(true);
    expect(input?.getAttribute('type')).toBe('email');
    expect(input?.id).toBe('email-field');

    const { container: checkboxBox } = render(
      <NodeView node={node('input', { type: 'checkbox', checked: true })} selectedIds={[]} onSelect={vi.fn()} />,
    );
    expect((checkboxBox.querySelector('input') as HTMLInputElement).checked).toBe(true);
  });

  it('renders textarea text via value', () => {
    const { container } = render(
      <NodeView node={node('textarea', { name: 'bio', text: 'Hello there', rows: 3 })} selectedIds={[]} onSelect={vi.fn()} />,
    );
    const textarea = container.querySelector('textarea');
    expect(textarea?.value).toBe('Hello there');
    expect(textarea?.rows).toBe(3);
  });

  it('derives the select value from the selected option, not a selected attribute', () => {
    const select = node('select', { name: 'choice' }, [
      node('option', { text: 'One', value: 'one' }),
      node('option', { text: 'Two', value: 'two', selected: true }),
    ]);
    const { container } = render(<NodeView node={select} selectedIds={[]} onSelect={vi.fn()} />);
    const shown = container.querySelector('select');
    expect((shown as HTMLSelectElement).value).toBe('two');
    expect(container.querySelectorAll('option')).toHaveLength(2);
  });

  it('renders video controls as a boolean and a divider as a bare hr', () => {
    const { container } = render(
      <NodeView node={node('video', { src: 'clip.mp4', controls: true, autoplay: false })} selectedIds={[]} onSelect={vi.fn()} />,
    );
    const video = container.querySelector('video');
    expect(video?.controls).toBe(true);
    expect(video?.autoplay).toBe(false);
    expect(video?.getAttribute('src')).toBe('clip.mp4');

    const { container: dividerBox } = render(
      <NodeView node={node('divider', {})} selectedIds={[]} onSelect={vi.fn()} />,
    );
    expect(dividerBox.querySelector('hr')).not.toBeNull();
  });

  it('applies custom-css declarations on the canvas, canonicalising camelCase names', () => {
    const { container } = render(
      <NodeView
        node={node('span', { text: 'Hi', 'custom-css': 'marginTop: 12px; letter-spacing: 2px; COLOR: red' })}
        selectedIds={[]}
        onSelect={vi.fn()}
      />,
    );
    const span = container.querySelector('span') as HTMLElement;
    expect(span.style.marginTop).toBe('12px');
    expect(span.style.letterSpacing).toBe('2px');
    expect(span.style.color).toBe('red');
  });

  it('resolves asset object URLs for images but never for iframes, and sandboxes iframes (review blocker 3)', () => {
    const assetUrlForPath = (path: string) => `blob:mock/${path}`;
    const { container: imgBox } = render(
      <NodeView
        node={node('image', { src: 'assets/hero.jpg', alt: 'Hero' })}
        selectedIds={[]}
        onSelect={vi.fn()}
        assetUrlForPath={assetUrlForPath}
      />,
    );
    expect(imgBox.querySelector('img')?.getAttribute('src')).toBe('blob:mock/assets/hero.jpg');

    const { container: frameBox } = render(
      <NodeView
        node={node('iframe', { src: 'assets/evil.html', title: 'Embed' })}
        selectedIds={[]}
        onSelect={vi.fn()}
        assetUrlForPath={assetUrlForPath}
      />,
    );
    const frame = frameBox.querySelector('iframe');
    expect(frame?.getAttribute('src')).toBe('assets/evil.html');
    expect(frame?.hasAttribute('sandbox')).toBe(true);
  });

  it('renders a button with its authored type', () => {
    const { container } = render(
      <NodeView node={node('button', { text: 'Send', type: 'submit' })} selectedIds={[]} onSelect={vi.fn()} />,
    );
    expect(container.querySelector('button')?.getAttribute('type')).toBe('submit');
  });
});
