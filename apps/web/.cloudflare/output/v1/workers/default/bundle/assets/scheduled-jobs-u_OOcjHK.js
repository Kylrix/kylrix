import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { cn as cancelScheduledJob, un as listScheduledJobs } from "./api-v1-zb3c3I23.js";
// src/server/scheduled-jobs.ts?tss-serverfn-split
var TOOL_LABELS = {
	"notify.user": "Reminder",
	"notify.telegram": "Telegram message",
	"flow.run": "Flow run"
};
function toolLabel(toolId) {
	return TOOL_LABELS[toolId] ?? toolId;
}
/** Pending/running jobs for the signed-in user, soonest first. */
var listMyScheduledJobs_createServerFn_handler = createServerRpc({
	id: "5504ff0175403ea40d915b103f277f0885d0c2e34f664e7929908f013acfd6ea",
	name: "listMyScheduledJobs",
	filename: "src/server/scheduled-jobs.ts"
}, (opts) => listMyScheduledJobs.__executeServer(opts));
var listMyScheduledJobs = createServerFn({ method: "GET" }).handler(listMyScheduledJobs_createServerFn_handler, async () => {
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	if (!session) return [];
	return (await listScheduledJobs(session.user.id, 100)).filter((job) => job.status === "pending" || job.status === "running").sort((a, b) => a.nextRunAt - b.nextRunAt).slice(0, 20).map((job) => ({
		id: job.id,
		toolId: job.toolId,
		title: typeof job.params.title === "string" && job.params.title ? job.params.title : toolLabel(job.toolId),
		status: job.status === "running" ? "running" : "pending",
		nextRunAt: job.nextRunAt,
		repeats: job.intervalSeconds != null
	}));
});
var cancelMyScheduledJob_createServerFn_handler = createServerRpc({
	id: "06da575f6acd70e59e156dcf547156ba97a7813fdfff2b50769339cf9e0873e7",
	name: "cancelMyScheduledJob",
	filename: "src/server/scheduled-jobs.ts"
}, (opts) => cancelMyScheduledJob.__executeServer(opts));
var cancelMyScheduledJob = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(cancelMyScheduledJob_createServerFn_handler, async ({ data }) => {
	const session = await auth.api.getSession({ headers: getRequestHeaders() });
	if (!session) throw new Error("Sign in to cancel reminders");
	return { cancelled: await cancelScheduledJob(session.user.id, data.id) };
});
export { cancelMyScheduledJob_createServerFn_handler, listMyScheduledJobs_createServerFn_handler };
