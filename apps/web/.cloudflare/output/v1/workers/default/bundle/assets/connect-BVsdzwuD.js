import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
// src/server/connect.ts?tss-serverfn-split
var getDiscordConfig_createServerFn_handler = createServerRpc({
	id: "110f652bd690ae2db5b9f0768ceb93e481abbcc59fdab2735ee699ce6ef1aa7d",
	name: "getDiscordConfig",
	filename: "src/server/connect.ts"
}, (opts) => getDiscordConfig.__executeServer(opts));
var getDiscordConfig = createServerFn({ method: "GET" }).handler(getDiscordConfig_createServerFn_handler, async () => {
	return { applicationId: process.env.DISCORD_APPLICATION_ID || process.env.NEXT_PUBLIC_DISCORD_APPLICATION_ID || "" };
});
export { getDiscordConfig_createServerFn_handler };
