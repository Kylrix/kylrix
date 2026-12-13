export const FEEDBACK_CATEGORY_VALUES = [
  'Bug Report',
  'Feature Request',
  'General Feedback',
  'Performance Issue',
] as const;

export const MCP_FEEDBACK_SUBMIT_INPUT = {
  type: 'object',
  properties: {
    details: {
      type: 'string',
      description: 'What went wrong or what you want to see: steps, expected vs actual, context. Required.',
    },
    title: { type: 'string', description: 'Short one-line summary (derived from details when omitted)' },
    category: {
      type: 'string',
      enum: FEEDBACK_CATEGORY_VALUES,
      description: 'Bug Report, Feature Request, General Feedback, or Performance Issue',
    },
    module: { type: 'string', description: 'Affected area, e.g. Vault, Sync, CLI, Agents, Forms' },
    metadata: {
      type: 'object',
      description: 'Optional environment details (versions, surface, repro context)',
    },
  },
  required: ['details'],
} as const;

export const MCP_FEEDBACK_SUBMIT_OUTPUT = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    formId: { type: 'string' },
  },
} as const;
