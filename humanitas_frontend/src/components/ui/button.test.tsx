import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Button } from './button';

describe('Button (AGENTS.md rule 24.28)', () => {
  it('shows an icon-only button\'s aria-label as its hover tooltip', () => {
    render(<Button size="icon" aria-label="Scan a barcode"><svg /></Button>);
    expect(screen.getByRole('button', { name: 'Scan a barcode' }).getAttribute('title')).toBe('Scan a barcode');
  });

  it('keeps a title that was given, and adds none to buttons with text', () => {
    render(<Button size="icon-sm" aria-label="More" title="More actions (M)"><svg /></Button>);
    expect(screen.getByRole('button', { name: 'More' }).getAttribute('title')).toBe('More actions (M)');
    render(<Button aria-label="Save changes">Save</Button>);
    expect(screen.getByRole('button', { name: 'Save changes' }).getAttribute('title')).toBeNull();
  });
});
