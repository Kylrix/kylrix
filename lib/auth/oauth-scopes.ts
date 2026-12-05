import { PAT_SCOPES } from '@/lib/api/scopes';

export const KYLRIX_OAUTH_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'phone',
  ...PAT_SCOPES,
] as const;
