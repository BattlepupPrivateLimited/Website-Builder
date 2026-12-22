// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NumberField } from './NumberField';

afterEach(() => cleanup());

interface HarnessProps {
  initial?: number;
  min?: number;
  max?: number;
  step?: number;
}

function Harness({ initial = 0, min, max, step }: HarnessProps) {
  const [value, setValue] = useState<number | undefined>(initial);
  return (
    <>
      <NumberField ariaLabel="Amount" value={value} onChange={setValue} min={min} max={max} step={step} />
      <output data-testid="committed">{value === undefined ? 'unset' : value}</output>
    </>
  );
}

const input = () => screen.getByLabelText('Amount') as HTMLInputElement;

describe('NumberField', () => {
  it('keeps every digit of a multi-digit entry', () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: '1' } });
    fireEvent.change(input(), { target: { value: '12' } });
    fireEvent.change(input(), { target: { value: '123' } });
    expect(input().value).toBe('123');
    expect(screen.getByTestId('committed').textContent).toBe('123');
  });

  it('allows clearing the field before typing a fresh value', () => {
    render(<Harness initial={10} />);
    fireEvent.change(input(), { target: { value: '' } });
    expect(input().value).toBe('');
    fireEvent.change(input(), { target: { value: '7' } });
    expect(input().value).toBe('7');
    expect(screen.getByTestId('committed').textContent).toBe('7');
  });

  it('preserves intermediate decimal text while committing valid numbers', () => {
    render(<Harness />);
    fireEvent.change(input(), { target: { value: '1.' } });
    expect(input().value).toBe('1.');
    fireEvent.change(input(), { target: { value: '1.5' } });
    expect(input().value).toBe('1.5');
    expect(screen.getByTestId('committed').textContent).toBe('1.5');
  });

  it('clamps out-of-range values on blur instead of dropping digits mid-type', () => {
    render(<Harness min={0} max={10} />);
    fireEvent.change(input(), { target: { value: '25' } });
    // Digits stay visible; nothing out of range reaches the document.
    expect(input().value).toBe('25');
    expect(screen.getByTestId('committed').textContent).toBe('0');
    fireEvent.blur(input());
    expect(input().value).toBe('10');
    expect(screen.getByTestId('committed').textContent).toBe('10');
  });

  it('steps with arrow keys, honouring step and shift', () => {
    render(<Harness initial={0} min={0} max={10} step={0.5} />);
    fireEvent.keyDown(input(), { key: 'ArrowUp' });
    expect(input().value).toBe('0.5');
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    expect(input().value).toBe('0');
    fireEvent.keyDown(input(), { key: 'ArrowUp', shiftKey: true });
    expect(input().value).toBe('5');
  });

  it('lets external value changes replace an in-progress draft', () => {
    function External() {
      const [value, setValue] = useState(10);
      return (
        <>
          <NumberField ariaLabel="Amount" value={value} onChange={setValue} min={0} max={100} />
          <button type="button" onClick={() => setValue(40)}>
            external
          </button>
        </>
      );
    }
    render(<External />);
    fireEvent.focus(input());
    fireEvent.change(input(), { target: { value: '56' } });
    expect(input().value).toBe('56');
    // e.g. a breakpoint switch or undo landing on another value.
    fireEvent.click(screen.getByText('external'));
    expect(input().value).toBe('40');
  });

  it('reverts live edits on Escape', () => {
    render(<Harness initial={3} />);
    fireEvent.focus(input());
    fireEvent.change(input(), { target: { value: '9' } });
    expect(screen.getByTestId('committed').textContent).toBe('9');
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(screen.getByTestId('committed').textContent).toBe('3');
    expect(input().value).toBe('3');
  });
});
