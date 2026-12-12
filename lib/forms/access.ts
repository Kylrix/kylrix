/**
 * One reading of a form's access switches. The `forms` table has no dedicated
 * guest column on every deployment — `is_guest` was never in the original
 * schema — so guest access is resolved from the settings JSON and defaults to
 * "open" for published forms. Public visibility and guest responses remain
 * independently adjustable from the form's settings drawer.
 */

export function parseFormSettings(settings: unknown): Record<string, any> {
  if (!settings) return {};
  if (typeof settings === 'object') return settings as Record<string, any>;
  try {
    const parsed = JSON.parse(String(settings));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function isFormLive(form: any): boolean {
  if (!form) return false;
  if (form.isClosed === true || form.is_closed === true || String(form.isClosed ?? form.is_closed) === 'true') {
    return false;
  }
  return Boolean(
    form.isPublic ||
      form.isPublished ||
      form.status === 'published' ||
      form.visibility === 'public',
  );
}

export function isFormGuestOpen(form: any): boolean {
  if (!form) return false;
  const explicit = form.isGuest ?? form.is_guest;
  if (explicit === true || String(explicit) === 'true') return true;
  if (explicit === false || String(explicit) === 'false') return false;
  const settings = parseFormSettings(form.settings);
  if (typeof settings.allowAnonymousFill === 'boolean') return settings.allowAnonymousFill;
  return isFormLive(form);
}
