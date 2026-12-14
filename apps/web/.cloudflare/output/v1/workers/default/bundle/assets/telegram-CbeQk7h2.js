import { r as __exportAll } from "./rolldown-runtime-CYn-dmlW.js";
import { t as createSsrRpc } from "./createSsrRpc-ClXCqKu7.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { U as telegramConnections, at as eq, it as and, t as db } from "./client-BTpqLAng.js";
import { B as apiGetIdea, D as apiDeleteIdea, E as apiDeleteGoal, Lt as apiUpdateGoal, g as apiCreateIdea, ht as apiListWorkspaces, it as apiListIdeas, m as apiCreateGoal, o as apiBillingStatus, rt as apiListGoals } from "./api-v1-zb3c3I23.js";
// src/server/telegram.ts
var telegram_exports = /* @__PURE__ */ __exportAll({ dispatchTelegramNotification: () => dispatchTelegramNotification });
var BRAND = "Kylrix";
var PAIR_CODE_TTL_MS = 18e4;
var PAIR_ATTEMPT_LIMIT = 8;
var PAIR_ATTEMPT_WINDOW_MS = 6e5;
var pairAttempts = /* @__PURE__ */ new Map();
var activeWorkspaces = /* @__PURE__ */ new Map();
function botToken() {
	return process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_API || null;
}
function escapeHtml(value) {
	if (!value) return "";
	return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function constantTimeEqual(left, right) {
	const a = String(left ?? "");
	const b = String(right ?? "");
	if (!a || !b || a.length !== b.length) return false;
	let diff = 0;
	for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
	return diff === 0;
}
function isPairAttemptBlocked(key) {
	const entry = pairAttempts.get(key);
	if (!entry) return false;
	if (Date.now() - entry.windowStart > PAIR_ATTEMPT_WINDOW_MS) {
		pairAttempts.delete(key);
		return false;
	}
	return entry.count >= PAIR_ATTEMPT_LIMIT;
}
function recordPairAttempt(key) {
	const now = Date.now();
	const entry = pairAttempts.get(key);
	if (!entry || now - entry.windowStart > PAIR_ATTEMPT_WINDOW_MS) {
		pairAttempts.set(key, {
			count: 1,
			windowStart: now
		});
		return;
	}
	entry.count += 1;
}
var PERSISTENT_REPLY_KEYBOARD = {
	keyboard: [
		[{ text: "💡 Ideas" }, { text: "🎯 Goals" }],
		[{ text: "🔍 Search" }, { text: "⚡ Quick Capture" }],
		[{ text: "📂 Workspaces" }, { text: "⚙️ Settings" }],
		[{ text: "❓ Menu" }]
	],
	resize_keyboard: true,
	is_persistent: true
};
async function callTelegram(method, payload) {
	const token = botToken();
	if (!token) return false;
	try {
		const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(payload)
		});
		if (!response.ok) console.error(`[telegram] ${method} failed:`, await response.text().catch(() => ""));
		return response.ok;
	} catch (error) {
		console.error(`[telegram] ${method} request failed:`, error);
		return false;
	}
}
async function sendTelegramMessage(chatId, text, replyMarkup) {
	await callTelegram("sendMessage", {
		chat_id: chatId,
		text,
		parse_mode: "HTML",
		disable_web_page_preview: true,
		reply_markup: replyMarkup ?? PERSISTENT_REPLY_KEYBOARD
	});
}
async function editTelegramMessage(chatId, messageId, text, replyMarkup) {
	if (!messageId) {
		await sendTelegramMessage(chatId, text, replyMarkup);
		return;
	}
	if (!await callTelegram("editMessageText", {
		chat_id: chatId,
		message_id: messageId,
		text,
		parse_mode: "HTML",
		disable_web_page_preview: true,
		reply_markup: replyMarkup
	})) await sendTelegramMessage(chatId, text, replyMarkup);
}
async function answerCallbackQuery(callbackId, text) {
	await callTelegram("answerCallbackQuery", {
		callback_query_id: callbackId,
		...text ? { text } : {}
	});
}
function mainMenuMarkup() {
	return { inline_keyboard: [
		[{
			text: "💡 Ideas",
			callback_data: "menu_notes"
		}, {
			text: "🎯 Goals",
			callback_data: "menu_goals"
		}],
		[{
			text: "🔍 Search",
			callback_data: "search_hint"
		}, {
			text: "⚡ Quick Capture",
			callback_data: "notes_new_hint"
		}],
		[{
			text: "📂 Workspaces",
			callback_data: "menu_workspaces"
		}, {
			text: "⚙️ Settings",
			callback_data: "menu_settings"
		}],
		[{
			text: "🔄 Refresh",
			callback_data: "menu_main"
		}]
	] };
}
function getTelegramActiveWorkspace(chatId) {
	return activeWorkspaces.get(String(chatId)) ?? null;
}
function setTelegramActiveWorkspace(chatId, workspace) {
	if (!workspace || workspace.id === "personal" || workspace.id === "default") activeWorkspaces.delete(String(chatId));
	else activeWorkspaces.set(String(chatId), workspace);
}
async function dispatchTelegramNotification(targetUserId, message, context) {
	try {
		const token = botToken();
		if (!token) return false;
		const connection = (await db.select().from(telegramConnections).where(eq(telegramConnections.id, targetUserId)).limit(1)).at(0);
		if (!connection?.isVerified || !connection.tgChatId) return false;
		const appUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "").trim();
		const cta = context?.ctaUrl ?? "";
		const buttonUrl = /^https?:\/\//i.test(cta) ? cta : appUrl && cta.startsWith("/") ? `${appUrl.replace(/\/+$/, "")}${cta}` : "";
		const replyMarkup = buttonUrl ? { inline_keyboard: [[{
			text: (context?.ctaText || `Open ${BRAND}`).slice(0, 64),
			url: buttonUrl
		}]] } : void 0;
		const send = () => fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				chat_id: connection.tgChatId,
				text: message,
				parse_mode: "HTML",
				disable_web_page_preview: true,
				...replyMarkup ? { reply_markup: replyMarkup } : {}
			}),
			signal: AbortSignal.timeout(15e3)
		});
		let response;
		try {
			response = await send();
		} catch {
			await new Promise((resolve) => setTimeout(resolve, 1e3));
			response = await send();
		}
		return response.ok;
	} catch (error) {
		console.error("[telegram] Notification dispatch failed:", error);
		return false;
	}
}
async function resolveTelegramUser(chatId) {
	try {
		return (await db.select({ id: telegramConnections.id }).from(telegramConnections).where(and(eq(telegramConnections.tgChatId, String(chatId)), eq(telegramConnections.isVerified, true))).limit(1)).at(0)?.id ?? null;
	} catch (error) {
		console.error("[telegram] Failed to resolve user:", error);
		return null;
	}
}
async function renderIdeasMenu(userId, chatId) {
	try {
		const active = chatId ? getTelegramActiveWorkspace(chatId) : null;
		const ideas = await apiListIdeas(userId, {
			limit: 50,
			workspaceId: active?.id
		}).catch(() => []);
		let text = `<b>💡 ${BRAND} Ideas</b> ${active ? `(📁 ${escapeHtml(active.name)})` : ""}\n\n`;
		if (ideas.length === 0) text += "<i>No ideas found here. Send any message for quick-capture, or use /idea [title]!</i>\n";
		else {
			text += `Your ideas (${ideas.length} total):\n\n`;
			ideas.slice(0, 20).forEach((idea, index) => {
				const preview = idea.content ? idea.content.replace(/\n/g, " ").slice(0, 50) : "Empty body";
				text += `${index + 1}. <b>${escapeHtml(idea.title || "Untitled Idea")}</b>\n`;
				text += `   <i>"${escapeHtml(preview)}"</i>\n`;
				text += `   <code>${idea.id}</code>\n\n`;
			});
		}
		const inlineKeyboard = [];
		ideas.slice(0, 3).forEach((idea, index) => {
			inlineKeyboard.push([{
				text: `📖 Read #${index + 1}`,
				callback_data: `read_note:${idea.id}`
			}, {
				text: `🗑️ Delete #${index + 1}`,
				callback_data: `del_note:${idea.id}`
			}]);
		});
		inlineKeyboard.push([{
			text: "➕ Create Idea",
			callback_data: "notes_new_hint"
		}, {
			text: "🔄 Refresh",
			callback_data: "menu_notes"
		}]);
		inlineKeyboard.push([{
			text: "🏠 Main Menu",
			callback_data: "menu_main"
		}]);
		return {
			text,
			replyMarkup: { inline_keyboard: inlineKeyboard }
		};
	} catch (error) {
		return {
			text: `❌ Error loading ideas: ${escapeHtml(error instanceof Error ? error.message : "")}`,
			replyMarkup: { inline_keyboard: [[{
				text: "🏠 Main Menu",
				callback_data: "menu_main"
			}]] }
		};
	}
}
async function renderGoalsMenu(userId, chatId) {
	try {
		const active = chatId ? getTelegramActiveWorkspace(chatId) : null;
		const goals = await apiListGoals(userId, {
			limit: 50,
			workspaceId: active?.id
		}).catch(() => []);
		let text = `<b>🎯 ${BRAND} Goals</b> ${active ? `(📁 ${escapeHtml(active.name)})` : ""}\n\n`;
		if (goals.length === 0) text += "<i>No goals found. Create one with /goal [title]!</i>\n";
		else {
			text += `Your goals (${goals.length} total):\n\n`;
			goals.slice(0, 20).forEach((goal, index) => {
				text += `${index + 1}. ${goal.status === "done" ? "✅" : "⏳"} <b>${escapeHtml(goal.title)}</b>\n`;
				text += `   <code>${goal.id}</code>\n\n`;
			});
		}
		const inlineKeyboard = [];
		goals.slice(0, 4).forEach((goal, index) => {
			const done = goal.status === "done";
			inlineKeyboard.push([done ? {
				text: `✅ Done #${index + 1}`,
				callback_data: "menu_goals"
			} : {
				text: `✔️ Complete #${index + 1}`,
				callback_data: `done_goal:${goal.id}`
			}, {
				text: `🗑️ Del #${index + 1}`,
				callback_data: `del_goal:${goal.id}`
			}]);
		});
		inlineKeyboard.push([{
			text: "➕ Create Goal",
			callback_data: "goals_new_hint"
		}, {
			text: "🔄 Refresh",
			callback_data: "menu_goals"
		}]);
		inlineKeyboard.push([{
			text: "🏠 Main Menu",
			callback_data: "menu_main"
		}]);
		return {
			text,
			replyMarkup: { inline_keyboard: inlineKeyboard }
		};
	} catch (error) {
		return {
			text: `❌ Error loading goals: ${escapeHtml(error instanceof Error ? error.message : "")}`,
			replyMarkup: { inline_keyboard: [[{
				text: "🏠 Main Menu",
				callback_data: "menu_main"
			}]] }
		};
	}
}
async function renderWorkspacesMenu(userId, chatId) {
	try {
		const active = chatId ? getTelegramActiveWorkspace(chatId) : null;
		const workspaces = await apiListWorkspaces(userId).catch(() => []);
		let text = "<b>📂 Workspaces</b>\n\n";
		text += `Active target: ${active ? `🟢 <b>${escapeHtml(active.name)}</b>` : "🟢 <b>Personal Workspace</b>"}\n\n`;
		if (workspaces.length === 0) text += "<i>No shared workspaces yet. You are in your Personal Workspace.</i>\n\n";
		else {
			text += "Tap below to switch the active workspace for this chat:\n\n";
			workspaces.forEach((workspace, index) => {
				const current = active?.id === workspace.id;
				text += `${index + 1}. ${current ? "🟢" : "📁"} <b>${escapeHtml(workspace.name)}</b>\n`;
				text += `   <code>${workspace.id}</code>\n\n`;
			});
		}
		const inlineKeyboard = workspaces.map((workspace) => [{
			text: `${active?.id === workspace.id ? "🟢" : "📁"} ${workspace.name.slice(0, 25)}`,
			callback_data: `switch_ws:${workspace.id}`
		}]);
		inlineKeyboard.push([{
			text: `${active ? "👤" : "🟢"} Personal Workspace`,
			callback_data: "switch_ws:personal"
		}]);
		inlineKeyboard.push([{
			text: "🌐 Web App",
			url: "https://kylrix.space/app"
		}, {
			text: "🔄 Refresh",
			callback_data: "menu_workspaces"
		}]);
		inlineKeyboard.push([{
			text: "🏠 Main Menu",
			callback_data: "menu_main"
		}]);
		return {
			text,
			replyMarkup: { inline_keyboard: inlineKeyboard }
		};
	} catch (error) {
		return {
			text: `❌ Error loading workspaces: ${escapeHtml(error instanceof Error ? error.message : "")}`,
			replyMarkup: { inline_keyboard: [[{
				text: "🏠 Main Menu",
				callback_data: "menu_main"
			}]] }
		};
	}
}
async function renderSettingsMenu(userId, chatId) {
	try {
		const tier = (await apiBillingStatus(userId).catch(() => null))?.tier ?? "FREE";
		const active = getTelegramActiveWorkspace(chatId);
		return {
			text: `<b>⚙️ ${BRAND} Account Settings</b>\n\n👤 <b>User ID:</b> <code>${userId}</code>\n🛡️ <b>Plan:</b> <b>${escapeHtml(tier)}</b>\n📂 <b>Active Workspace:</b> ${active ? escapeHtml(active.name) : "Personal"}\n📱 <b>Telegram Bridge:</b> Connected & Verified\n\nEverything you do here syncs to your workspace instantly.`,
			replyMarkup: { inline_keyboard: [[{
				text: "🌐 Open Web Dashboard",
				url: "https://kylrix.space/app"
			}], [{
				text: "🏠 Main Menu",
				callback_data: "menu_main"
			}]] }
		};
	} catch (error) {
		return {
			text: `❌ Error loading settings: ${escapeHtml(error instanceof Error ? error.message : "")}`,
			replyMarkup: { inline_keyboard: [[{
				text: "🏠 Main Menu",
				callback_data: "menu_main"
			}]] }
		};
	}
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
async function verifyTelegramSecretToken(headerToken, secret) {
	if (!headerToken || !secret) return false;
	const encoder = new TextEncoder();
	const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", encoder.encode(headerToken)), crypto.subtle.digest("SHA-256", encoder.encode(secret))]);
	const left = new Uint8Array(a);
	const right = new Uint8Array(b);
	let diff = 0;
	for (let index = 0; index < left.length; index += 1) diff |= left[index] ^ right[index];
	return diff === 0;
}
async function handleTelegramUpdate(body) {
	try {
		if (!body || !body.message && !body.callback_query) return {
			success: false,
			status: 400,
			error: "Invalid payload or message missing"
		};
		if (body.callback_query) {
			const callback = body.callback_query;
			const chatId = callback.message?.chat?.id;
			const messageId = callback.message?.message_id;
			const data = (callback.data ?? "").trim();
			await answerCallbackQuery(callback.id);
			if (!chatId) return { success: true };
			const userId = await resolveTelegramUser(chatId);
			if (!userId) {
				await sendTelegramMessage(chatId, `⚠️ <b>Account Not Connected</b>\n\nPair your Telegram from ${BRAND} Settings first.`);
				return { success: true };
			}
			if (data === "menu_main") {
				await editTelegramMessage(chatId, messageId, `<b>⚡ ${BRAND} Workspace</b>\n\nChoose an option below, or send any text to quick-capture.`, mainMenuMarkup());
				return { success: true };
			}
			if (data === "menu_notes") {
				const { text, replyMarkup } = await renderIdeasMenu(userId, chatId);
				await editTelegramMessage(chatId, messageId, text, replyMarkup);
				return { success: true };
			}
			if (data === "menu_goals") {
				const { text, replyMarkup } = await renderGoalsMenu(userId, chatId);
				await editTelegramMessage(chatId, messageId, text, replyMarkup);
				return { success: true };
			}
			if (data === "menu_workspaces") {
				const { text, replyMarkup } = await renderWorkspacesMenu(userId, chatId);
				await editTelegramMessage(chatId, messageId, text, replyMarkup);
				return { success: true };
			}
			if (data === "menu_settings") {
				const { text, replyMarkup } = await renderSettingsMenu(userId, chatId);
				await editTelegramMessage(chatId, messageId, text, replyMarkup);
				return { success: true };
			}
			if (data.startsWith("switch_ws:")) {
				const target = data.replace("switch_ws:", "");
				if (target === "personal") {
					setTelegramActiveWorkspace(chatId, null);
					await answerCallbackQuery(callback.id, "Switched to Personal Workspace");
				} else try {
					const workspace = (await apiListWorkspaces(userId)).find((entry) => entry.id === target);
					if (!workspace) throw new Error("Workspace not found");
					setTelegramActiveWorkspace(chatId, {
						id: workspace.id,
						name: workspace.name
					});
					await answerCallbackQuery(callback.id, `Switched to ${workspace.name}`);
				} catch (error) {
					await answerCallbackQuery(callback.id, `Switch failed: ${error instanceof Error ? error.message : "Workspace not found"}`);
				}
				const { text, replyMarkup } = await renderWorkspacesMenu(userId, chatId);
				await editTelegramMessage(chatId, messageId, text, replyMarkup);
				return { success: true };
			}
			if (data === "search_hint") {
				await sendTelegramMessage(chatId, "🔍 <b>Search</b>\n\nType <code>/search &lt;keyword&gt;</code> to find ideas and goals.");
				return { success: true };
			}
			if (data === "notes_new_hint") {
				await sendTelegramMessage(chatId, "💡 <b>Create Idea</b>\n\n• Type any message to quick-capture\n• Or use <code>/idea Title | Content</code>");
				return { success: true };
			}
			if (data === "goals_new_hint") {
				await sendTelegramMessage(chatId, "🎯 <b>Create Goal</b>\n\nType <code>/goal Launch feature</code>");
				return { success: true };
			}
			if (data.startsWith("read_note:")) {
				const ideaId = data.replace("read_note:", "");
				try {
					const idea = await apiGetIdea(userId, ideaId);
					await editTelegramMessage(chatId, messageId, `💡 <b>${escapeHtml(idea.title)}</b>\n\n${escapeHtml(idea.content || "(Empty content)")}\n\n<code>ID: ${idea.id}</code>`, { inline_keyboard: [[{
						text: "🗑️ Delete Idea",
						callback_data: `del_note:${idea.id}`
					}, {
						text: "🔙 Back to Ideas",
						callback_data: "menu_notes"
					}]] });
				} catch (error) {
					await sendTelegramMessage(chatId, `❌ Could not read idea: ${escapeHtml(error instanceof Error ? error.message : "")}`);
				}
				return { success: true };
			}
			if (data.startsWith("del_note:")) {
				const ideaId = data.replace("del_note:", "");
				try {
					await apiDeleteIdea(userId, ideaId);
					await editTelegramMessage(chatId, messageId, `🗑️ <b>Idea Deleted</b>\n\nIdea <code>${ideaId}</code> was removed.`, { inline_keyboard: [[{
						text: "🔙 Back to Ideas",
						callback_data: "menu_notes"
					}]] });
				} catch (error) {
					await sendTelegramMessage(chatId, `❌ Delete failed: ${escapeHtml(error instanceof Error ? error.message : "")}`);
				}
				return { success: true };
			}
			if (data.startsWith("done_goal:")) {
				const goalId = data.replace("done_goal:", "");
				try {
					await apiUpdateGoal(userId, goalId, { status: "done" });
					await editTelegramMessage(chatId, messageId, `✅ <b>Goal Completed!</b>\n\nGoal <code>${goalId}</code> is marked done.`, { inline_keyboard: [[{
						text: "🔙 Back to Goals",
						callback_data: "menu_goals"
					}]] });
				} catch (error) {
					await sendTelegramMessage(chatId, `❌ Update failed: ${escapeHtml(error instanceof Error ? error.message : "")}`);
				}
				return { success: true };
			}
			if (data.startsWith("del_goal:")) {
				const goalId = data.replace("del_goal:", "");
				try {
					await apiDeleteGoal(userId, goalId);
					await editTelegramMessage(chatId, messageId, `🗑️ <b>Goal Deleted</b>\n\nGoal <code>${goalId}</code> was removed.`, { inline_keyboard: [[{
						text: "🔙 Back to Goals",
						callback_data: "menu_goals"
					}]] });
				} catch (error) {
					await sendTelegramMessage(chatId, `❌ Delete failed: ${escapeHtml(error instanceof Error ? error.message : "")}`);
				}
				return { success: true };
			}
			return { success: true };
		}
		const message = body.message;
		if (!message) return {
			success: false,
			status: 400,
			error: "Message payload missing"
		};
		const chatId = message.chat?.id;
		const rawText = (message.text ?? "").trim();
		const tgUsername = message.from?.username ?? "";
		if (!chatId) return {
			success: false,
			status: 400,
			error: "Chat ID missing"
		};
		const pairMatch = rawText.match(/^\/start\s+([a-zA-Z0-9_-]+)_([0-9]{6})$/);
		if (pairMatch) {
			const userId = pairMatch[1];
			const pairCode = pairMatch[2];
			const connection = (await db.select().from(telegramConnections).where(eq(telegramConnections.id, userId)).limit(1)).at(0);
			if (!connection) {
				await sendTelegramMessage(chatId, `❌ <b>Pairing Failed</b>\n\nNo active pairing request. Start one from ${BRAND} Settings.`);
				return {
					success: false,
					status: 404,
					error: "Connection record not found"
				};
			}
			if (connection.isVerified) {
				await sendTelegramMessage(chatId, "✅ <b>Already Active</b>\n\nYour account is already linked.", mainMenuMarkup());
				return {
					success: true,
					message: "Already verified"
				};
			}
			const attemptKey = `pair:${chatId}:${userId}`;
			if (isPairAttemptBlocked(attemptKey)) return {
				success: true,
				message: "Pairing throttled"
			};
			const issuedAt = connection.createdAt ? new Date(connection.createdAt).getTime() : NaN;
			const expired = Number.isFinite(issuedAt) && Date.now() - issuedAt > PAIR_CODE_TTL_MS;
			if (expired || !constantTimeEqual(connection.pairCode, pairCode)) {
				recordPairAttempt(attemptKey);
				await sendTelegramMessage(chatId, expired ? `❌ <b>Pairing Expired</b>\n\nGenerate a fresh link in ${BRAND} Settings.` : "❌ <b>Pairing Failed</b>\n\nInvalid pairing code.");
				return {
					success: false,
					status: 400,
					error: "Invalid pairing code"
				};
			}
			pairAttempts.delete(attemptKey);
			await db.update(telegramConnections).set({
				pairCode: null,
				tgChatId: String(chatId),
				tgUsername: tgUsername || null,
				isVerified: true
			}).where(eq(telegramConnections.id, userId));
			await sendTelegramMessage(chatId, "🎉 <b>Successfully Paired!</b>\n\nYour Telegram is now linked. Everything you send here syncs to your workspace.", mainMenuMarkup());
			return {
				success: true,
				message: "Verification successful"
			};
		}
		const userId = await resolveTelegramUser(chatId);
		if (!userId) {
			await sendTelegramMessage(chatId, `👋 <b>Welcome to ${BRAND}!</b>\n\nPair your account first:\n1. Open the web app\n2. Settings → Connections → Telegram\n3. Tap the pairing link`);
			return {
				success: true,
				message: "User not connected"
			};
		}
		const lower = rawText.toLowerCase();
		if ([
			"💡 ideas",
			"📝 notes",
			"/notes",
			"/note",
			"/ideas",
			"/idea",
			"/newnote",
			"/newidea"
		].includes(lower)) {
			const { text, replyMarkup } = await renderIdeasMenu(userId, chatId);
			await sendTelegramMessage(chatId, text, replyMarkup);
			return { success: true };
		}
		if ([
			"🎯 goals",
			"/goals",
			"/goal",
			"/tasks",
			"/task",
			"/newgoal",
			"/newtask"
		].includes(lower)) {
			const { text, replyMarkup } = await renderGoalsMenu(userId, chatId);
			await sendTelegramMessage(chatId, text, replyMarkup);
			return { success: true };
		}
		if ([
			"📂 workspaces",
			"/workspaces",
			"/workspace",
			"/ws"
		].includes(lower)) {
			const { text, replyMarkup } = await renderWorkspacesMenu(userId, chatId);
			await sendTelegramMessage(chatId, text, replyMarkup);
			return { success: true };
		}
		if (rawText.startsWith("/switch ") || rawText.startsWith("/workspace switch ") || rawText.startsWith("/ws switch ") || rawText.startsWith("/ws ")) {
			const query = rawText.replace(/^\/(switch|workspace switch|ws switch|ws)\s+/, "").trim();
			if (!query || ["personal", "default"].includes(query.toLowerCase())) {
				setTelegramActiveWorkspace(chatId, null);
				await sendTelegramMessage(chatId, "🟢 <b>Switched to Personal Workspace</b>");
				return { success: true };
			}
			try {
				const match = (await apiListWorkspaces(userId)).find((workspace) => workspace.id === query || workspace.name.toLowerCase() === query.toLowerCase() || workspace.name.toLowerCase().includes(query.toLowerCase()));
				if (match) {
					setTelegramActiveWorkspace(chatId, {
						id: match.id,
						name: match.name
					});
					await sendTelegramMessage(chatId, `🟢 <b>Switched to:</b> 📁 <b>${escapeHtml(match.name)}</b>`);
				} else await sendTelegramMessage(chatId, `❌ Workspace "<b>${escapeHtml(query)}</b>" not found. Use /workspaces to see options.`);
			} catch (error) {
				await sendTelegramMessage(chatId, `❌ Switch failed: ${escapeHtml(error instanceof Error ? error.message : "")}`);
			}
			return { success: true };
		}
		if (["⚙️ settings", "/settings"].includes(lower)) {
			const { text, replyMarkup } = await renderSettingsMenu(userId, chatId);
			await sendTelegramMessage(chatId, text, replyMarkup);
			return { success: true };
		}
		if (lower === "⚡ quick capture") {
			const active = getTelegramActiveWorkspace(chatId);
			await sendTelegramMessage(chatId, `⚡ <b>Quick Capture</b> ${active ? `(📁 ${escapeHtml(active.name)})` : ""}\n\nSend any thought and it saves to your workspace.`);
			return { success: true };
		}
		if ([
			"❓ help",
			"❓ menu",
			"/help",
			"/start",
			"/menu"
		].includes(lower)) {
			await sendTelegramMessage(chatId, `<b>⚡ ${BRAND} Dashboard</b>\n\nTap a menu below:`, mainMenuMarkup());
			return { success: true };
		}
		if (lower === "🔍 search" || lower === "/search") {
			await sendTelegramMessage(chatId, "🔍 <b>Search</b>\n\nType <code>/search &lt;keyword&gt;</code>");
			return { success: true };
		}
		if (rawText.startsWith("/search ")) {
			const query = rawText.replace(/^\/search\s+/, "").trim().toLowerCase();
			try {
				const [ideas, goals] = await Promise.all([apiListIdeas(userId, { limit: 50 }).catch(() => []), apiListGoals(userId, { limit: 50 }).catch(() => [])]);
				const matchedIdeas = ideas.filter((idea) => idea.title.toLowerCase().includes(query) || idea.content.toLowerCase().includes(query));
				const matchedGoals = goals.filter((goal) => goal.title.toLowerCase().includes(query) || goal.description.toLowerCase().includes(query));
				if (matchedIdeas.length + matchedGoals.length === 0) {
					await sendTelegramMessage(chatId, `🔍 No items matching "<b>${escapeHtml(query)}</b>".`);
					return { success: true };
				}
				let text = `🔍 <b>Results for "${escapeHtml(query)}"</b>\n\n`;
				const inlineKeyboard = [];
				if (matchedIdeas.length > 0) {
					text += "<b>💡 Ideas:</b>\n";
					matchedIdeas.slice(0, 5).forEach((idea, index) => {
						text += `${index + 1}. <b>${escapeHtml(idea.title || "Untitled")}</b>\n   <code>${idea.id}</code>\n`;
						inlineKeyboard.push([{
							text: `📖 ${(idea.title || "Idea").slice(0, 30)}`,
							callback_data: `read_note:${idea.id}`
						}]);
					});
					text += "\n";
				}
				if (matchedGoals.length > 0) {
					text += "<b>🎯 Goals:</b>\n";
					matchedGoals.slice(0, 5).forEach((goal, index) => {
						text += `${goal.status === "done" ? "✅" : "⏳"} ${index + 1}. <b>${escapeHtml(goal.title)}</b>\n   <code>${goal.id}</code>\n`;
						if (goal.status !== "done") inlineKeyboard.push([{
							text: `✅ ${goal.title.slice(0, 30)}`,
							callback_data: `done_goal:${goal.id}`
						}]);
					});
				}
				inlineKeyboard.push([{
					text: "🔙 Main Menu",
					callback_data: "menu_main"
				}]);
				await sendTelegramMessage(chatId, text, { inline_keyboard: inlineKeyboard });
			} catch (error) {
				await sendTelegramMessage(chatId, `❌ Search error: ${escapeHtml(error instanceof Error ? error.message : "")}`);
			}
			return { success: true };
		}
		if (/^\/(note|newnote|idea|newidea)\s+/.test(rawText)) {
			const params = rawText.replace(/^\/(note|newnote|idea|newidea)\s+/, "").trim();
			let title = "Quick Idea";
			let content = "";
			if (params.includes("|")) {
				const parts = params.split("|");
				title = parts[0].trim() || "Quick Idea";
				content = parts.slice(1).join("|").trim();
			} else title = params;
			try {
				const active = getTelegramActiveWorkspace(chatId);
				const created = await apiCreateIdea(userId, {
					title,
					content,
					...active ? { workspaceId: active.id } : {}
				});
				await sendTelegramMessage(chatId, `💡 <b>Idea Created!</b>\n\n<b>Title:</b> ${escapeHtml(title)}\n` + (active ? `<b>Workspace:</b> 📁 ${escapeHtml(active.name)}\n` : "") + (content ? `<b>Body:</b> ${escapeHtml(content)}\n` : "") + `<code>ID: ${created.id}</code>`, { inline_keyboard: [[{
					text: "📖 Read",
					callback_data: `read_note:${created.id}`
				}, {
					text: "🗑️ Delete",
					callback_data: `del_note:${created.id}`
				}], [{
					text: "💡 View Ideas",
					callback_data: "menu_notes"
				}]] });
			} catch (error) {
				await sendTelegramMessage(chatId, `❌ Failed to create idea: ${escapeHtml(error instanceof Error ? error.message : "")}`);
			}
			return { success: true };
		}
		if (/^\/(goal|task|newgoal|newtask)\s+/.test(rawText)) {
			const title = rawText.replace(/^\/(goal|task|newgoal|newtask)\s+/, "").trim();
			if (!title) {
				await sendTelegramMessage(chatId, "Usage: <code>/goal [title]</code>");
				return { success: true };
			}
			try {
				const active = getTelegramActiveWorkspace(chatId);
				const created = await apiCreateGoal(userId, {
					title,
					...active ? { workspaceId: active.id } : {}
				});
				await sendTelegramMessage(chatId, `🎯 <b>Goal Logged!</b>\n\n<b>Title:</b> ${escapeHtml(title)}\n` + (active ? `<b>Workspace:</b> 📁 ${escapeHtml(active.name)}\n` : "") + `<code>ID: ${created.id}</code>`, { inline_keyboard: [[{
					text: "✔️ Mark Completed",
					callback_data: `done_goal:${created.id}`
				}, {
					text: "🗑️ Delete",
					callback_data: `del_goal:${created.id}`
				}], [{
					text: "🎯 View Goals",
					callback_data: "menu_goals"
				}]] });
			} catch (error) {
				await sendTelegramMessage(chatId, `❌ Failed to create goal: ${escapeHtml(error instanceof Error ? error.message : "")}`);
			}
			return { success: true };
		}
		if (/^\/(agent|ask|run)\s+/.test(rawText)) {
			await sendTelegramMessage(chatId, "🤖 Agent runs are available from the web app. Open your workspace to start a task.", mainMenuMarkup());
			return { success: true };
		}
		if (!rawText.startsWith("/")) {
			const title = rawText.split("\n")[0].slice(0, 45).trim() || "Quick Thought";
			try {
				const active = getTelegramActiveWorkspace(chatId);
				const created = await apiCreateIdea(userId, {
					title,
					content: rawText,
					...active ? { workspaceId: active.id } : {}
				});
				await sendTelegramMessage(chatId, `⚡ <b>Quick Idea Captured!</b>\n\n<b>Title:</b> ${escapeHtml(title)}\n` + (active ? `<b>Workspace:</b> 📁 ${escapeHtml(active.name)}\n` : "") + `<i>"${escapeHtml(rawText.slice(0, 80))}${rawText.length > 80 ? "..." : ""}"</i>\n\n<code>ID: ${created.id}</code>`, { inline_keyboard: [[{
					text: "📖 Read",
					callback_data: `read_note:${created.id}`
				}, {
					text: "🗑️ Delete",
					callback_data: `del_note:${created.id}`
				}], [{
					text: "💡 All Ideas",
					callback_data: "menu_notes"
				}]] });
			} catch (error) {
				await sendTelegramMessage(chatId, `❌ Quick capture failed: ${escapeHtml(error instanceof Error ? error.message : "")}`);
			}
			return { success: true };
		}
		await sendTelegramMessage(chatId, "❓ Unknown command. Tap below:", mainMenuMarkup());
		return { success: true };
	} catch (error) {
		console.error("[telegram] Update handling failed:", error);
		return {
			success: false,
			status: 500,
			error: error instanceof Error ? error.message : "Server error"
		};
	}
}
var getTelegramStatus = createServerFn({ method: "GET" }).handler(createSsrRpc("2adfb8ba6e4a2981cd31aa12af1918f75b7bcc8cf2133b903c8cee41a069ba62"));
var initializeTelegramConnection = createServerFn({ method: "POST" }).handler(createSsrRpc("61b42302c9bcfb1b278fa7fcfd3aeeafc7d1d469e64751129caafa3d6feae558"));
var disconnectTelegram = createServerFn({ method: "POST" }).handler(createSsrRpc("59c732a116640641e265b5cccffbe91557bcc4f44049d2cd8900333898297b07"));
export { initializeTelegramConnection as a, verifyTelegramSecretToken as c, handleTelegramUpdate as i, disconnectTelegram as n, syncTelegramBot as o, getTelegramStatus as r, telegram_exports as s, TELEGRAM_BOT_COMMANDS as t };
