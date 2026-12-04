import type { WorkflowChain } from '@/lib/workflow-engine';
import type { FlowKind, FlowManifest, FlowSurface, FlowTrigger } from '@/lib/flows/manifest';

export type FlowVerifyKind = 'kylrix' | 'ecosystem' | null;

export type FlowPublisher = {
  handle: string;
  verified: FlowVerifyKind;
};

export type DiscoverFlow = WorkflowChain & {
  publisher: FlowPublisher;
  source: 'builtin' | 'community' | 'yours';
  installed?: boolean;
  /** Live plugin manifest (normalized). Absent for very old rows; derive with manifestFromRow. */
  manifest?: FlowManifest;
  kind?: FlowKind;
  surfaces?: FlowSurface[];
  triggers?: FlowTrigger[];
  installCount?: number;
  version?: number;
  contentHash?: string | null;
  reviewStatus?: string | null;
  preInstalled?: boolean;
};

export const KYLRIX_PUBLISHER: FlowPublisher = {
  handle: '@kylrix',
  verified: 'kylrix',
};
