// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BREAKPOINTS } from '../core/breakpoints';
import { exportedProp } from '../core/properties';
import { registerNode } from '../core/registry';
import type { SceneNode } from '../core/types';
import { Inspector } from './Inspector';

registerNode({
  type: 'test/heading',
  label: 'Heading',
  category: 'Test',
  tag: 'h2',
  properties: [
    exportedProp({ name: 'font-size', label: 'Font Size', type: 'string', default: '16px', css: 'font-size' }),
    exportedProp({ name: 'padding', label: 'Padding', type: 'string', default: '8px', css: 'padding' }),
    exportedProp({ name: 'color', label: 'Color', type: 'string', default: 'black', css: 'color' }),
  ],
});

const node: SceneNode = {
  id: 'n1',
  type: 'test/heading',
  name: 'Title',
  props: { 'font-size': '16px', padding: '8px', color: 'black' },
  overrides: {
    mobile: { color: 'red' },
    tablet: { 'font-size': '20px', padding: '12px' },
  },
  children: [],
};

function setup(activeBreakpointId: string | null = 'tablet') {
  const handlers = {
    onChange: vi.fn(),
    onChangeAtBreakpoint: vi.fn(),
    onClearOverride: vi.fn(),
    onActivateBreakpoint: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
  };
  render(
    <Inspector
      node={node}
      canDelete
      breakpoints={[...DEFAULT_BREAKPOINTS]}
      activeBreakpointId={activeBreakpointId}
      {...handlers}
    />,
  );
  return handlers;
}

describe('Inspector breakpoint editing', () => {
  afterEach(() => cleanup());
  it('shows effective values at the active breakpoint with source badges', () => {
    setup('tablet');
    expect((screen.getByLabelText('Font Size') as HTMLInputElement).value).toBe('20px');
    expect(screen.getByText('Inherited from Mobile')).toBeTruthy();
    // Font Size and Padding are both overridden at tablet.
    expect(screen.getAllByText('Overridden here')).toHaveLength(2);
  });

  it('writes overrides at the active breakpoint and resets them', () => {
    const handlers = setup('tablet');
    fireEvent.change(screen.getByLabelText('Font Size'), { target: { value: '99px' } });
    expect(handlers.onChangeAtBreakpoint).toHaveBeenCalledWith('tablet', 'font-size', '99px');
    expect(handlers.onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByLabelText('Reset Font Size override')[0]);
    expect(handlers.onClearOverride).toHaveBeenCalledWith('tablet', 'font-size');
  });

  it('shows per-breakpoint override counts and jumps to a breakpoint on click', () => {
    const handlers = setup('tablet');
    expect(screen.getByRole('button', { name: /Mobile 1/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Tablet 2/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Desktop 0/ }));
    expect(handlers.onActivateBreakpoint).toHaveBeenCalledWith('desktop');
  });

  it('filters to overridden fields only', () => {
    setup('tablet');
    fireEvent.click(screen.getByLabelText('Overrides only'));
    expect(screen.queryByLabelText('Color')).toBeNull();
    expect(screen.getByLabelText('Font Size')).toBeTruthy();
    expect(screen.getByLabelText('Padding')).toBeTruthy();
  });

  it('edits base props in base mode through onChange', () => {
    const handlers = setup(null);
    expect((screen.getByLabelText('Font Size') as HTMLInputElement).value).toBe('16px');
    expect(screen.queryByText('Overridden here')).toBeNull();
    fireEvent.change(screen.getByLabelText('Font Size'), { target: { value: '18px' } });
    expect(handlers.onChange).toHaveBeenCalledWith('font-size', '18px');
    expect(handlers.onChangeAtBreakpoint).not.toHaveBeenCalled();
  });
});
