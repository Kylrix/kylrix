// src/lib/format.ts
function formatRelativeTime(value) {
	if (!value) return "";
	const time = new Date(value).getTime();
	if (!Number.isFinite(time)) return "";
	const seconds = Math.round((time - Date.now()) / 1e3);
	const abs = Math.abs(seconds);
	const formatter = new Intl.RelativeTimeFormat(void 0, { numeric: "auto" });
	if (abs < 60) return "just now";
	if (abs < 3600) return formatter.format(Math.round(seconds / 60), "minute");
	if (abs < 86400) return formatter.format(Math.round(seconds / 3600), "hour");
	if (abs < 604800) return formatter.format(Math.round(seconds / 86400), "day");
	if (abs < 2592e3) return formatter.format(Math.round(seconds / 604800), "week");
	return formatter.format(Math.round(seconds / 2592e3), "month");
}
function formatDayLabel(value) {
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return "";
	return new Intl.DateTimeFormat(void 0, {
		weekday: "short",
		month: "short",
		day: "numeric"
	}).format(date);
}
function formatTimeLabel(value, allDay = false) {
	if (allDay) return "All day";
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return "";
	return new Intl.DateTimeFormat(void 0, {
		hour: "numeric",
		minute: "2-digit"
	}).format(date);
}
function formatDateLabel(value) {
	if (!value) return "";
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return "";
	return new Intl.DateTimeFormat(void 0, {
		month: "short",
		day: "numeric",
		year: "numeric"
	}).format(date);
}
function isCiphertext(value) {
	if (!value) return false;
	const trimmed = value.trim();
	if (trimmed.length < 24 || /\s/.test(trimmed)) return false;
	return /^[A-Za-z0-9+/]+={0,2}$/.test(trimmed);
}
export { isCiphertext as a, formatTimeLabel as i, formatDayLabel as n, formatRelativeTime as r, formatDateLabel as t };
