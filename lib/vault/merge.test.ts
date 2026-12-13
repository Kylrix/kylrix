import { describe, it, expect } from 'vitest';
import { analyzeVaultMerge, type VaultMergeCandidate } from './merge';

function candidate(overrides: Partial<VaultMergeCandidate> = {}): VaultMergeCandidate {
  return {
    id: 'a',
    name: 'Secret A',
    username: '',
    password: '',
    url: '',
    notes: '',
    customFields: [],
    cardNumber: '',
    cardholderName: '',
    cardExpiry: '',
    cardCVV: '',
    cardPIN: '',
    itemType: 'login',
    isEnv: false,
    tags: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('analyzeVaultMerge', () => {
  it('merges disjoint core fields without conflicts', () => {
    const analysis = analyzeVaultMerge([
      candidate({ id: 'a', username: 'alice', updatedAt: '2026-01-01T00:00:00.000Z' }),
      candidate({ id: 'b', password: 'hunter2', updatedAt: '2026-01-02T00:00:00.000Z' }),
    ]);

    expect(analysis.mergeable).toBe(true);
    expect(analysis.conflicts).toHaveLength(0);
    expect(analysis.draft.username).toBe('alice');
    expect(analysis.draft.password).toBe('hunter2');
    expect(analysis.draft.mergedFromIds).toEqual(['a', 'b']);
  });

  it('flags competing core values and keeps the newest', () => {
    const analysis = analyzeVaultMerge([
      candidate({ id: 'old', password: 'old-pass', updatedAt: '2026-01-01T00:00:00.000Z' }),
      candidate({ id: 'new', password: 'new-pass', updatedAt: '2026-03-01T00:00:00.000Z' }),
    ]);

    expect(analysis.mergeable).toBe(false);
    expect(analysis.conflicts.map((conflict) => conflict.key)).toContain('core:password');
    expect(analysis.draft.password).toBe('new-pass');
    expect(analysis.conflictingIds).toEqual(['old', 'new']);
  });

  it('unions custom fields when labels differ and dedupes identical labels', () => {
    const analysis = analyzeVaultMerge([
      candidate({
        id: 'a',
        customFields: [
          { id: '1', label: 'REGION', value: 'eu-west-1' },
          { id: '2', label: 'TOKEN', value: 'same' },
        ],
      }),
      candidate({
        id: 'b',
        customFields: [
          { id: '3', label: 'BUCKET', value: 'assets' },
          { id: '4', label: 'TOKEN', value: 'same' },
        ],
      }),
    ]);

    expect(analysis.mergeable).toBe(true);
    expect(analysis.draft.customFields.map((field) => field.label)).toEqual([
      'REGION',
      'TOKEN',
      'BUCKET',
    ]);
    expect(analysis.draft.customFields.find((field) => field.label === 'TOKEN')?.value).toBe('same');
  });

  it('flags competing custom field values and resolves newest-wins', () => {
    const analysis = analyzeVaultMerge([
      candidate({
        id: 'old',
        updatedAt: '2026-01-01T00:00:00.000Z',
        customFields: [{ id: '1', label: 'DATABASE_URL', value: 'postgres://old' }],
      }),
      candidate({
        id: 'new',
        updatedAt: '2026-05-01T00:00:00.000Z',
        customFields: [{ id: '2', label: 'DATABASE_URL', value: 'postgres://new' }],
      }),
    ]);

    expect(analysis.mergeable).toBe(false);
    expect(analysis.conflicts).toHaveLength(1);
    expect(analysis.conflicts[0]).toMatchObject({
      key: 'field:DATABASE_URL',
      kind: 'customField',
      winnerId: 'new',
    });
    expect(analysis.draft.customFields).toEqual([
      { id: '1', label: 'DATABASE_URL', value: 'postgres://new' },
    ]);
  });

  it('treats mixed secret types as a conflict', () => {
    const analysis = analyzeVaultMerge([
      candidate({ id: 'a', itemType: 'login' }),
      candidate({ id: 'b', itemType: 'card', cardNumber: '4242' }),
    ]);

    expect(analysis.mergeable).toBe(false);
    expect(analysis.conflicts.some((conflict) => conflict.kind === 'type')).toBe(true);
  });

  it('joins unique notes and unions tags', () => {
    const analysis = analyzeVaultMerge([
      candidate({ id: 'a', notes: 'alpha', tags: ['prod'] }),
      candidate({ id: 'b', notes: 'beta', tags: ['prod', 'ops'] }),
      candidate({ id: 'c', notes: 'alpha', tags: [] }),
    ]);

    expect(analysis.draft.notes).toBe('alpha\n\n---\n\nbeta');
    expect(analysis.draft.tags).toEqual(['prod', 'ops']);
  });

  it('marks the result as env only when every candidate is env', () => {
    expect(
      analyzeVaultMerge([
        candidate({ id: 'a', isEnv: true }),
        candidate({ id: 'b', isEnv: true }),
      ]).draft.isEnv,
    ).toBe(true);

    expect(
      analyzeVaultMerge([
        candidate({ id: 'a', isEnv: true }),
        candidate({ id: 'b', isEnv: false }),
      ]).draft.isEnv,
    ).toBe(false);
  });

  it('keeps the newest non-empty name', () => {
    const analysis = analyzeVaultMerge([
      candidate({ id: 'a', name: 'Old name', updatedAt: '2026-01-01T00:00:00.000Z' }),
      candidate({ id: 'b', name: 'New name', updatedAt: '2026-02-01T00:00:00.000Z' }),
    ]);

    expect(analysis.draft.name).toBe('New name');
    expect(analysis.conflicts).toHaveLength(0);
  });
});
