'use client';

import { useSyncExternalStore } from 'react';
import { flowRuntime, type FlowUiItem, type FlowRuntimeEvent } from '@/lib/flows/runtime';
import type { FlowSurface, FlowSlot } from '@/lib/flows/manifest';
import type { FlowBindingTarget } from '@/lib/flows/binding-resolve';
import type { DiscoverFlow } from '@/lib/flows/types';

/** Re-renders the caller whenever the live catalog / bindings change. */
export function useFlowVersion(): number {
  return useSyncExternalStore(flowRuntime.subscribe, flowRuntime.getVersion, () => 0);
}

export function useFlowRuntime() {
  useFlowVersion();
  return flowRuntime;
}

export function useInstalledFlows(): DiscoverFlow[] {
  useFlowVersion();
  return flowRuntime.listInstalledFlows();
}

export function useFlowsReady(): boolean {
  useFlowVersion();
  return flowRuntime.isInitialized();
}

export function useFlowUi(slot: FlowSlot, surface: FlowSurface = 'web'): FlowUiItem[] {
  useFlowVersion();
  return flowRuntime.getUiContributions(slot, surface);
}

export function useFlowEnabled(flowId: string, target?: FlowBindingTarget): boolean {
  useFlowVersion();
  return flowRuntime.isEnabled(flowId, target);
}

/** Fire a product event through every matching installed flow. */
export function dispatchFlowEvent(event: FlowRuntimeEvent): void {
  flowRuntime.dispatch(event);
}
