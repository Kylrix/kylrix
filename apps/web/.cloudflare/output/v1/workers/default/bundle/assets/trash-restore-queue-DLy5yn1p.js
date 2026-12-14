import { At as restoreTrashItem, Lt as readCache, Rt as writeCache } from "./router-CiT7hlJn.js";
// src/lib/offline/trash-restore-queue.ts
var KEY = "trash-restores";
async function readPending() {
	return readCache(KEY);
}
async function queueTrashRestore(kind, id) {
	const rows = await readPending();
	if (rows.some((row) => row.kind === kind && row.trashId === id)) return;
	await writeCache(KEY, [...rows, {
		kind,
		trashId: id
	}]);
}
async function settleTrashRestore(kind, id) {
	const rows = await readPending();
	const remaining = rows.filter((row) => !(row.kind === kind && row.trashId === id));
	if (remaining.length !== rows.length) await writeCache(KEY, remaining);
}
async function flushPendingTrashRestores() {
	const rows = await readPending();
	if (rows.length === 0) return 0;
	let restored = 0;
	for (const row of rows) try {
		await restoreTrashItem({ data: {
			kind: row.kind,
			id: row.trashId
		} });
		await settleTrashRestore(row.kind, row.trashId);
		restored += 1;
	} catch {}
	return restored;
}
export { queueTrashRestore as n, settleTrashRestore as r, flushPendingTrashRestores as t };
