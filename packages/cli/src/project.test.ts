import { describe, expect, it } from 'vitest';
import {
  parseProjectManifest,
  resolveManifestEnvironment,
  serializeProjectManifest,
} from './project';

describe('kylrix.json manifest', () => {
  it('normalizes legacy workspace fields and multiple secret shapes', () => {
    const manifest = parseProjectManifest({
      workspace: { id: 'ws_1', name: 'kylrix' },
      environments: {
        development: { secretId: 'sec_1' },
        prod: { secrets: ['sec_1,sec_2', { id: 'sec_3' }, 'sec_2'] },
        preview: ['sec_4', 'sec_5'],
        staging: 'sec_6, sec_7',
      },
      custom: true,
    });

    expect(manifest.workspaceId).toBe('ws_1');
    expect(manifest.workspaceName).toBe('kylrix');
    expect(manifest.env.development.secretIds).toEqual(['sec_1']);
    expect(manifest.env.prod.secretIds).toEqual(['sec_1', 'sec_2', 'sec_3']);
    expect(manifest.env.preview.secretIds).toEqual(['sec_4', 'sec_5']);
    expect(manifest.env.staging.secretIds).toEqual(['sec_6', 'sec_7']);
    expect(manifest.extra).toEqual({ custom: true });
  });

  it('serializes singular and plural secret IDs in canonical form', () => {
    const parsed = parseProjectManifest({
      workspaceId: 'ws_1',
      workspaceName: 'old',
      env: {
        development: { secretId: 'sec_1', region: 'us' },
        prod: { secretIds: ['sec_2', 'sec_3'] },
      },
    });
    const output = JSON.parse(
      serializeProjectManifest({ ...parsed, workspaceName: 'new' }),
    );

    expect(output.workspaceName).toBe('new');
    expect(output.env.development).toEqual({ region: 'us', secretId: 'sec_1' });
    expect(output.env.prod).toEqual({ secretIds: ['sec_2', 'sec_3'] });
  });

  it('selects defaults and rejects ambiguous multi-environment manifests', () => {
    const devDefault = parseProjectManifest({
      workspaceId: 'ws_1',
      env: {
        development: { secretId: 'sec_dev' },
        prod: { secretId: 'sec_prod' },
      },
    });
    expect(resolveManifestEnvironment(devDefault).secretIds).toEqual(['sec_dev']);
    expect(resolveManifestEnvironment(devDefault, 'prod').secretIds).toEqual(['sec_prod']);

    const noDefault = parseProjectManifest({
      workspaceId: 'ws_1',
      env: {
        staging: { secretId: 'sec_staging' },
        prod: { secretId: 'sec_prod' },
      },
    });
    expect(() => resolveManifestEnvironment(noDefault)).toThrow(/multiple environments/);
  });
});
