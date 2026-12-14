import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { U as telegramConnections, at as eq, t as db } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
// src/server/telegram.ts?tss-serverfn-split
var BRAND = "Kylrix";
var PAIR_CODE_TTL_MS = 18e4;
function botToken() {
	return process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_API || null;
}
function botUsername() {
	return process.env.TELEGRAM_BOT_USERNAME || `${BRAND}Bot`;
}
var TELEGRAM_BOT_COMMANDS = [
	{
		command: "menu",
		description: "Open interactive workspace menu"
	},
	{
		command: "ideas",
		description: "View and manage your ideas"
	},
	{
		command: "idea",
		description: "Create idea: /idea Title | Content"
	},
	{
		command: "goals",
		description: "View and track your goals"
	},
	{
		command: "goal",
		description: "Create goal: /goal Title"
	},
	{
		command: "search",
		description: "Search items: /search <keyword>"
	},
	{
		command: "workspaces",
		description: "List and switch workspaces"
	},
	{
		command: "switch",
		description: "Switch workspace: /switch <name or id>"
	},
	{
		command: "settings",
		description: "Notification settings and status"
	},
	{
		command: "help",
		description: "Open dashboard and quick menu"
	}
];
function isValidTelegramWebhookUrl(raw) {
	if (!raw || typeof raw !== "string") return false;
	try {
		const url = new URL(raw);
		if (url.protocol !== "https:" || url.username || url.password) return false;
		if (url.port && url.port !== "443") return false;
		const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
		if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
		const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
		if (ipv4) {
			const [first, second] = ipv4.slice(1).map(Number);
			if (first === 127 || first === 10 || first === 0 || first === 172 && second >= 16 && second <= 31 || first === 192 && second === 168 || first === 169 && second === 254) return false;
		}
		if (host === "::1" || host.startsWith("fe80:") || host.startsWith("fc00:") || host.startsWith("fd00:") || host.startsWith("::ffff:")) return false;
		return url.pathname.replace(/\/+$/, "") === "/api/telegram/webhook";
	} catch {
		return false;
	}
}
async function syncTelegramBot(appUrl) {
	const token = botToken();
	if (!token) return {
		success: false,
		error: "Telegram bot token is not configured"
	};
	let commandsSynced = false;
	try {
		const json = await (await fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ commands: TELEGRAM_BOT_COMMANDS })
		})).json().catch(() => ({}));
		commandsSynced = Boolean(json.ok);
	} catch (error) {
		console.error("[telegram] setMyCommands failed:", error);
	}
	let webhook = { configured: false };
	const targetUrl = ((process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "").trim() || "").trim();
	if (targetUrl) {
		const webhookUrl = `${targetUrl.replace(/\/+$/, "")}/api/telegram/webhook`;
		if (!isValidTelegramWebhookUrl(webhookUrl)) webhook = {
			configured: false,
			error: "Disallowed or insecure webhook URL"
		};
		else {
			const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
			try {
				const json = await (await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						url: webhookUrl,
						allowed_updates: ["message", "callback_query"],
						drop_pending_updates: false,
						...secret ? { secret_token: secret } : {}
					})
				})).json().catch(() => ({}));
				webhook = json.ok ? {
					configured: true,
					url: webhookUrl
				} : {
					configured: false,
					error: json.description ?? "Failed to set webhook"
				};
			} catch (error) {
				webhook = {
					configured: false,
					error: error instanceof Error ? error.message : "Failed"
				};
			}
		}
	}
	return {
		success: commandsSynced,
		commandsSynced,
		webhook
	};
}
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
var getTelegramStatus_createServerFn_handler = createServerRpc({
	id: "2adfb8ba6e4a2981cd31aa12af1918f75b7bcc8cf2133b903c8cee41a069ba62",
	name: "getTelegramStatus",
	filename: "src/server/telegram.ts"
}, (opts) => getTelegramStatus.__executeServer(opts));
var getTelegramStatus = createServerFn({ method: "GET" }).handler(getTelegramStatus_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return {
		signedIn: false,
		configured: Boolean(botToken()),
		isVerified: false,
		tgUsername: null,
		pairCode: null,
		deepLink: null
	};
	const connection = (await db.select().from(telegramConnections).where(eq(telegramConnections.id, userId)).limit(1)).at(0);
	return {
		signedIn: true,
		configured: Boolean(botToken()),
		isVerified: Boolean(connection?.isVerified),
		tgUsername: connection?.tgUsername ?? null,
		pairCode: connection?.pairCode ?? null,
		deepLink: connection?.pairCode ? `https://t.me/${botUsername()}?start=${userId}_${connection.pairCode}` : null
	};
});
var initializeTelegramConnection_createServerFn_handler = createServerRpc({
	id: "61b42302c9bcfb1b278fa7fcfd3aeeafc7d1d469e64751129caafa3d6feae558",
	name: "initializeTelegramConnection",
	filename: "src/server/telegram.ts"
}, (opts) => initializeTelegramConnection.__executeServer(opts));
var initializeTelegramConnection = createServerFn({ method: "POST" }).handler(initializeTelegramConnection_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return {
		ok: false,
		error: "Sign in first."
	};
	const existing = (await db.select().from(telegramConnections).where(eq(telegramConnections.id, userId)).limit(1)).at(0);
	if (existing?.isVerified) return {
		ok: true,
		pairCode: "",
		deepLink: `https://t.me/${botUsername()}`,
		isVerified: true,
		tgUsername: existing.tgUsername
	};
	if (existing?.pairCode && existing.createdAt) {
		const issued = new Date(existing.createdAt).getTime();
		if (Number.isFinite(issued) && Date.now() - issued < PAIR_CODE_TTL_MS) return {
			ok: true,
			pairCode: existing.pairCode,
			deepLink: `https://t.me/${botUsername()}?start=${userId}_${existing.pairCode}`,
			isVerified: false,
			tgUsername: null
		};
	}
	const random = crypto.getRandomValues(/* @__PURE__ */ new Uint32Array(1))[0] % 9e5;
	const pairCode = String(1e5 + random);
	const now = (/* @__PURE__ */ new Date()).toISOString();
	await db.insert(telegramConnections).values({
		id: userId,
		pairCode,
		isVerified: false,
		createdAt: now
	}).onConflictDoUpdate({
		target: telegramConnections.id,
		set: {
			pairCode,
			isVerified: false,
			tgChatId: null,
			tgUsername: null,
			createdAt: now
		}
	});
	if (botToken()) syncTelegramBot().catch((error) => {
		console.error("[telegram] Bot sync failed:", error);
	});
	return {
		ok: true,
		pairCode,
		deepLink: `https://t.me/${botUsername()}?start=${userId}_${pairCode}`,
		isVerified: false,
		tgUsername: null
	};
});
var disconnectTelegram_createServerFn_handler = createServerRpc({
	id: "59c732a116640641e265b5cccffbe91557bcc4f44049d2cd8900333898297b07",
	name: "disconnectTelegram",
	filename: "src/server/telegram.ts"
}, (opts) => disconnectTelegram.__executeServer(opts));
var disconnectTelegram = createServerFn({ method: "POST" }).handler(disconnectTelegram_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return {
		ok: false,
		error: "Sign in first."
	};
	await db.delete(telegramConnections).where(eq(telegramConnections.id, userId));
	return { ok: true };
});
export { disconnectTelegram_createServerFn_handler, getTelegramStatus_createServerFn_handler, initializeTelegramConnection_createServerFn_handler };
