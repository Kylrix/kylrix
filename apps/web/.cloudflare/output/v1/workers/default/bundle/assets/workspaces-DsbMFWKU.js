import { t as createServerRpc } from "./createServerRpc-DhK9xKJ8.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { o as getRequestHeaders } from "./internal-request-response-9K0C6mxS.js";
import { $ as workspaceMembers, at as eq, et as workspaceObjects, it as and, lt as inArray, nt as asc, q as user, t as db, tt as workspaces, u as collaborators, vt as or } from "./client-BTpqLAng.js";
import { n as auth } from "./auth-Yf8khZfg.js";
import { t as createNotification } from "./notifications-DW3sIAFL.js";
// src/server/workspaces.ts?tss-serverfn-split
async function currentUserId() {
	return (await auth.api.getSession({ headers: getRequestHeaders() }))?.user.id ?? null;
}
var listWorkspaces_createServerFn_handler = createServerRpc({
	id: "f3f569de876d7930c6127d93db4dea8349e499b5c5f4a08bc1135b0a3addf022",
	name: "listWorkspaces",
	filename: "src/server/workspaces.ts"
}, (opts) => listWorkspaces.__executeServer(opts));
var listWorkspaces = createServerFn({ method: "GET" }).handler(listWorkspaces_createServerFn_handler, async () => {
	const userId = await currentUserId();
	if (!userId) return [];
	const memberIds = (await db.select({ workspaceId: workspaceMembers.workspaceId }).from(workspaceMembers).where(eq(workspaceMembers.userId, userId))).map((row) => row.workspaceId);
	const owned = await db.select({
		id: workspaces.id,
		name: workspaces.name,
		description: workspaces.description,
		isAgentic: workspaces.isAgentic,
		creatorId: workspaces.creatorId,
		ownerId: workspaces.ownerId
	}).from(workspaces).where(or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)));
	const ownedIds = new Set(owned.map((row) => row.id));
	const sharedIds = memberIds.filter((id) => !ownedIds.has(id));
	const shared = sharedIds.length > 0 ? await db.select({
		id: workspaces.id,
		name: workspaces.name,
		description: workspaces.description,
		isAgentic: workspaces.isAgentic
	}).from(workspaces).where(inArray(workspaces.id, sharedIds)) : [];
	return [...owned.map((row) => ({
		id: row.id,
		name: row.name,
		description: row.description ?? "",
		isAgentic: Boolean(row.isAgentic),
		role: "owner"
	})), ...shared.map((row) => ({
		id: row.id,
		name: row.name,
		description: row.description ?? "",
		isAgentic: Boolean(row.isAgentic),
		role: "member"
	}))].sort((a, b) => a.name.localeCompare(b.name));
});
async function canWriteToWorkspace(userId, workspaceId) {
	if ((await db.select({ id: workspaces.id }).from(workspaces).where(and(eq(workspaces.id, workspaceId), or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)))).limit(1)).length > 0) return true;
	return (await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId))).limit(1)).length > 0;
}
var createWorkspace_createServerFn_handler = createServerRpc({
	id: "fad1afbdf8d35bb33153b793665529eec304103ee4e16ab09def2eb279b86d4d",
	name: "createWorkspace",
	filename: "src/server/workspaces.ts"
}, (opts) => createWorkspace.__executeServer(opts));
var createWorkspace = createServerFn({ method: "POST" }).validator((input) => ({
	name: String(input.name ?? "").trim().slice(0, 120),
	description: String(input.description ?? "").trim().slice(0, 500)
})).handler(createWorkspace_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to create a workspace");
	if (!data.name) throw new Error("Give the workspace a name");
	const now = (/* @__PURE__ */ new Date()).toISOString();
	const id = crypto.randomUUID();
	await db.insert(workspaces).values({
		id,
		creatorId: userId,
		ownerId: userId,
		name: data.name,
		description: data.description,
		slug: null,
		inviteCode: mintInviteCode(),
		isPublic: false,
		isAgentic: false,
		isLocked: false,
		createdAt: now,
		updatedAt: now
	});
	await db.insert(workspaceMembers).values({
		id: crypto.randomUUID(),
		workspaceId: id,
		userId,
		role: "owner",
		createdAt: now
	});
	return {
		id,
		name: data.name
	};
});
async function canManageWorkspace(userId, workspaceId) {
	if ((await db.select({ id: workspaces.id }).from(workspaces).where(and(eq(workspaces.id, workspaceId), or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)))).limit(1)).length > 0) return true;
	return (await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId), inArray(workspaceMembers.role, ["owner", "admin"]))).limit(1)).length > 0;
}
var listWorkspaceMembers_createServerFn_handler = createServerRpc({
	id: "b6b9c2ffcf101127a6cbb1b6907cb961c67804b633ae642ebbefabae6afe5cb6",
	name: "listWorkspaceMembers",
	filename: "src/server/workspaces.ts"
}, (opts) => listWorkspaceMembers.__executeServer(opts));
var listWorkspaceMembers = createServerFn({ method: "GET" }).validator((input) => ({ workspaceId: String(input.workspaceId) })).handler(listWorkspaceMembers_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) return [];
	if (!await canWriteToWorkspace(userId, data.workspaceId)) return [];
	return (await db.select({
		userId: workspaceMembers.userId,
		role: workspaceMembers.role,
		name: user.name,
		email: user.email,
		username: user.username
	}).from(workspaceMembers).innerJoin(user, eq(user.id, workspaceMembers.userId)).where(eq(workspaceMembers.workspaceId, data.workspaceId)).orderBy(asc(workspaceMembers.createdAt))).map((row) => ({
		userId: row.userId,
		name: row.name,
		email: row.email,
		username: row.username ?? null,
		role: row.role,
		isYou: row.userId === userId
	}));
});
var addWorkspaceMember_createServerFn_handler = createServerRpc({
	id: "969fb1765696ea70042e3823bdd54d9b87cf4e9f646a12d060695244d08b9c91",
	name: "addWorkspaceMember",
	filename: "src/server/workspaces.ts"
}, (opts) => addWorkspaceMember.__executeServer(opts));
var addWorkspaceMember = createServerFn({ method: "POST" }).validator((input) => ({
	workspaceId: String(input.workspaceId),
	identifier: String(input.identifier).trim().slice(0, 320)
})).handler(addWorkspaceMember_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to manage members");
	if (!data.identifier) throw new Error("Enter an email or username");
	if (!await canManageWorkspace(userId, data.workspaceId)) throw new Error("Only workspace owners can add members");
	const identifier = data.identifier;
	const found = (await db.select({
		id: user.id,
		name: user.name,
		email: user.email,
		username: user.username
	}).from(user).where(or(eq(user.email, identifier), eq(user.username, identifier), eq(user.username, identifier.toLowerCase()))).limit(1)).at(0);
	if (!found) throw new Error("No Kylrix account matches that email or username");
	if (found.id === userId) throw new Error("You are already in this workspace");
	if ((await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, data.workspaceId), eq(workspaceMembers.userId, found.id))).limit(1)).length > 0) throw new Error("That person is already a member");
	try {
		const workspaceRows = await db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, data.workspaceId)).limit(1);
		await createNotification({
			userId: found.id,
			originatorId: userId,
			title: "Added to a workspace",
			body: `You now have access to ${workspaceRows.at(0)?.name ?? "a workspace"}.`,
			type: "workspace",
			pointer: `workspace:${data.workspaceId}`
		});
	} catch {}
	await db.insert(workspaceMembers).values({
		id: crypto.randomUUID(),
		workspaceId: data.workspaceId,
		userId: found.id,
		role: "member",
		createdAt: (/* @__PURE__ */ new Date()).toISOString()
	});
	return {
		userId: found.id,
		name: found.name,
		email: found.email,
		username: found.username ?? null,
		role: "member",
		isYou: false
	};
});
var removeWorkspaceMember_createServerFn_handler = createServerRpc({
	id: "2f369ef706ca54c79828f8c94aa35918b6f95e1184618ff807d6b52f739779b3",
	name: "removeWorkspaceMember",
	filename: "src/server/workspaces.ts"
}, (opts) => removeWorkspaceMember.__executeServer(opts));
var removeWorkspaceMember = createServerFn({ method: "POST" }).validator((input) => ({
	workspaceId: String(input.workspaceId),
	userId: String(input.userId)
})).handler(removeWorkspaceMember_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to manage members");
	if (!await canManageWorkspace(userId, data.workspaceId)) throw new Error("Only workspace owners can remove members");
	const workspace = (await db.select({
		creatorId: workspaces.creatorId,
		ownerId: workspaces.ownerId
	}).from(workspaces).where(eq(workspaces.id, data.workspaceId)).limit(1)).at(0);
	if (!workspace) throw new Error("Workspace not found");
	if (data.userId === workspace.creatorId || data.userId === workspace.ownerId) throw new Error("The workspace owner cannot be removed");
	await db.delete(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, data.workspaceId), eq(workspaceMembers.userId, data.userId)));
	return { ok: true };
});
function mintInviteCode() {
	return crypto.randomUUID().replace(/-/g, "");
}
var getWorkspaceInvite_createServerFn_handler = createServerRpc({
	id: "3fe2e46ced712235a1c4206b626db6d77fd85a70b05e85abc9ca8c13294547f1",
	name: "getWorkspaceInvite",
	filename: "src/server/workspaces.ts"
}, (opts) => getWorkspaceInvite.__executeServer(opts));
var getWorkspaceInvite = createServerFn({ method: "GET" }).validator((input) => ({ workspaceId: String(input.workspaceId) })).handler(getWorkspaceInvite_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to view an invite link");
	if (!await canManageWorkspace(userId, data.workspaceId)) throw new Error("Only workspace owners can share an invite link");
	const row = (await db.select({
		name: workspaces.name,
		code: workspaces.inviteCode
	}).from(workspaces).where(eq(workspaces.id, data.workspaceId)).limit(1)).at(0);
	if (!row) throw new Error("Workspace not found");
	let code = row.code;
	if (!code) {
		code = mintInviteCode();
		await db.update(workspaces).set({
			inviteCode: code,
			updatedAt: (/* @__PURE__ */ new Date()).toISOString()
		}).where(eq(workspaces.id, data.workspaceId));
	}
	return {
		workspaceId: data.workspaceId,
		name: row.name,
		code
	};
});
var getWorkspaceJoinPreview_createServerFn_handler = createServerRpc({
	id: "333e7e9af27f531ef9072df4aebe4b94f890005e601e70162091eea35d956f76",
	name: "getWorkspaceJoinPreview",
	filename: "src/server/workspaces.ts"
}, (opts) => getWorkspaceJoinPreview.__executeServer(opts));
var getWorkspaceJoinPreview = createServerFn({ method: "GET" }).validator((input) => ({ code: String(input.code).trim() })).handler(getWorkspaceJoinPreview_createServerFn_handler, async ({ data }) => {
	if (!data.code) return null;
	const row = (await db.select({
		id: workspaces.id,
		name: workspaces.name,
		description: workspaces.description
	}).from(workspaces).where(eq(workspaces.inviteCode, data.code)).limit(1)).at(0);
	if (!row) return null;
	const userId = await currentUserId();
	const alreadyMember = userId ? await canWriteToWorkspace(userId, row.id) : false;
	return {
		workspaceId: row.id,
		name: row.name,
		description: row.description ?? "",
		signedIn: Boolean(userId),
		alreadyMember
	};
});
var joinWorkspaceByCode_createServerFn_handler = createServerRpc({
	id: "8dec3c9632793ab810d61170e6fa159624ee3c2526b82a8873eaa3e4050f43e2",
	name: "joinWorkspaceByCode",
	filename: "src/server/workspaces.ts"
}, (opts) => joinWorkspaceByCode.__executeServer(opts));
var joinWorkspaceByCode = createServerFn({ method: "POST" }).validator((input) => ({ code: String(input.code).trim() })).handler(joinWorkspaceByCode_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to join this workspace");
	if (!data.code) throw new Error("This invite link is not valid");
	const workspace = (await db.select({
		id: workspaces.id,
		name: workspaces.name,
		creatorId: workspaces.creatorId,
		ownerId: workspaces.ownerId
	}).from(workspaces).where(eq(workspaces.inviteCode, data.code)).limit(1)).at(0);
	if (!workspace) throw new Error("This invite link is no longer valid");
	if (await canWriteToWorkspace(userId, workspace.id)) return {
		workspaceId: workspace.id,
		name: workspace.name,
		joined: false,
		alreadyMember: true
	};
	const now = (/* @__PURE__ */ new Date()).toISOString();
	await db.insert(workspaceMembers).values({
		id: crypto.randomUUID(),
		workspaceId: workspace.id,
		userId,
		role: "member",
		createdAt: now
	});
	try {
		const ownerId = workspace.ownerId ?? workspace.creatorId;
		if (ownerId && ownerId !== userId) await createNotification({
			userId: ownerId,
			originatorId: userId,
			title: "Someone joined your workspace",
			body: `A new member joined ${workspace.name}.`,
			type: "workspace",
			pointer: `workspace:${workspace.id}`
		});
	} catch {}
	return {
		workspaceId: workspace.id,
		name: workspace.name,
		joined: true,
		alreadyMember: false
	};
});
async function isWorkspaceOwner(userId, workspaceId) {
	return (await db.select({ id: workspaces.id }).from(workspaces).where(and(eq(workspaces.id, workspaceId), or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)))).limit(1)).length > 0;
}
var updateWorkspace_createServerFn_handler = createServerRpc({
	id: "a837a9f8f17ac66be531e504b05488d55490258485bf3f9060684dc0047dd039",
	name: "updateWorkspace",
	filename: "src/server/workspaces.ts"
}, (opts) => updateWorkspace.__executeServer(opts));
var updateWorkspace = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	name: typeof input.name === "string" ? input.name.trim().slice(0, 120) : void 0,
	description: typeof input.description === "string" ? input.description.trim().slice(0, 500) : void 0
})).handler(updateWorkspace_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to update a workspace");
	if (!await isWorkspaceOwner(userId, data.id)) throw new Error("Only the workspace owner can change its details");
	const patch = { updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
	if (data.name !== void 0) {
		if (!data.name) throw new Error("Give the workspace a name");
		patch.name = data.name;
	}
	if (data.description !== void 0) patch.description = data.description;
	await db.update(workspaces).set(patch).where(eq(workspaces.id, data.id));
	return { id: data.id };
});
var deleteWorkspace_createServerFn_handler = createServerRpc({
	id: "5a7fde8a23f839abe1d1973354b118fdde3e4c529a5e327d246ca9d44e4e1210",
	name: "deleteWorkspace",
	filename: "src/server/workspaces.ts"
}, (opts) => deleteWorkspace.__executeServer(opts));
var deleteWorkspace = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(deleteWorkspace_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to delete a workspace");
	if (!await isWorkspaceOwner(userId, data.id)) throw new Error("Only the workspace owner can delete it");
	await db.delete(workspaceObjects).where(eq(workspaceObjects.workspaceId, data.id));
	await db.delete(workspaceMembers).where(eq(workspaceMembers.workspaceId, data.id));
	await db.delete(collaborators).where(eq(collaborators.resourceId, data.id));
	await db.delete(workspaces).where(eq(workspaces.id, data.id));
	return { id: data.id };
});
var leaveWorkspace_createServerFn_handler = createServerRpc({
	id: "59a94c5c7f4cf56947b73195ace3faa5fdf5f94022f21a15103d2d04f71f7770",
	name: "leaveWorkspace",
	filename: "src/server/workspaces.ts"
}, (opts) => leaveWorkspace.__executeServer(opts));
var leaveWorkspace = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(leaveWorkspace_createServerFn_handler, async ({ data }) => {
	const userId = await currentUserId();
	if (!userId) throw new Error("Sign in to leave a workspace");
	if (await isWorkspaceOwner(userId, data.id)) throw new Error("Owners must delete the workspace instead of leaving it");
	await db.delete(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, data.id), eq(workspaceMembers.userId, userId)));
	return { id: data.id };
});
export { addWorkspaceMember_createServerFn_handler, createWorkspace_createServerFn_handler, deleteWorkspace_createServerFn_handler, getWorkspaceInvite_createServerFn_handler, getWorkspaceJoinPreview_createServerFn_handler, joinWorkspaceByCode_createServerFn_handler, leaveWorkspace_createServerFn_handler, listWorkspaceMembers_createServerFn_handler, listWorkspaces_createServerFn_handler, removeWorkspaceMember_createServerFn_handler, updateWorkspace_createServerFn_handler };
