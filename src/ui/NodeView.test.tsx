// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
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

  it('edits text content inline on double click', () => {
    const onContentChange = vi.fn();
    const heading = node('heading', { text: 'Hello' });
    const { container } = render(
      <NodeView node={heading} selectedIds={[]} onSelect={vi.fn()} onContentChange={onContentChange} />,
    );
    const element = container.querySelector('h2') as HTMLElement;
    fireEvent.doubleClick(element);
    expect(element.getAttribute('contenteditable')).toBe('true');
    element.textContent = 'Changed';
    fireEvent.blur(element);
    expect(onContentChange).toHaveBeenCalledWith(heading.id, 'text', 'Changed');
  });

  it('requests the first attribute field when double-clicking an image', () => {
    const onRequestFieldEdit = vi.fn();
    const image = node('image', { src: '', alt: 'Photo' });
    const { container } = render(
      <NodeView node={image} selectedIds={[]} onSelect={vi.fn()} onRequestFieldEdit={onRequestFieldEdit} />,
    );
    fireEvent.doubleClick(container.querySelector('img') as HTMLElement);
    expect(onRequestFieldEdit).toHaveBeenCalledWith(image.id, 'src');
  });

  it('opens overflow containers while editing and clips them in preview', () => {
    const scroll = node('stack', { overflow: 'auto', height: '200px' }, [
      node('heading', { text: 'Tall content' }),
    ]);
    const { container, rerender } = render(
      <NodeView node={scroll} selectedIds={[]} onSelect={vi.fn()} />,
    );
    const editRoot = container.firstElementChild as HTMLElement;
    expect(editRoot.className).toContain('is-overflow-container');
    expect(editRoot.style.overflow).toBe('visible');

    rerender(<NodeView node={scroll} selectedIds={[]} onSelect={vi.fn()} previewMode />);
    const previewRoot = container.firstElementChild as HTMLElement;
    expect(previewRoot.className).not.toContain('is-overflow-container');
    expect(previewRoot.style.overflow).toBe('auto');
  });

  it('marks click-through nodes on the canvas from effective props (R13)', () => {
    const clicky = node('heading', { text: 'Behind', 'pointer-events': 'none' });
    const { container, rerender } = render(
      <NodeView node={clicky} selectedIds={[]} onSelect={vi.fn()} />,
    );
    expect(container.firstElementChild?.className).toContain('is-click-through');
    rerender(<NodeView node={clicky} selectedIds={[]} onSelect={vi.fn()} previewMode />);
    expect(container.firstElementChild?.className).not.toContain('is-click-through');
    const overridden = node('heading', { text: 'Behind' });
    rerender(
      <NodeView
        node={overridden}
        selectedIds={[]}
        onSelect={vi.fn()}
        effectivePropsById={new Map([[overridden.id, { ...overridden.props, 'pointer-events': 'none' }]])}
      />,
    );
    expect(container.firstElementChild?.className).toContain('is-click-through');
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
