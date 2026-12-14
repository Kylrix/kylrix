import { t as createSsrRpc } from "./createSsrRpc-ClXCqKu7.js";
import { t as createServerFn } from "./createServerFn-BK54modF.js";
import { $ as workspaceMembers, at as eq, it as and, lt as inArray, t as db, tt as workspaces, vt as or } from "./client-BTpqLAng.js";
// src/server/workspaces.ts
var listWorkspaces = createServerFn({ method: "GET" }).handler(createSsrRpc("f3f569de876d7930c6127d93db4dea8349e499b5c5f4a08bc1135b0a3addf022"));
async function myWorkspaceIds(userId) {
	const memberships = await db.select({ workspaceId: workspaceMembers.workspaceId }).from(workspaceMembers).where(eq(workspaceMembers.userId, userId));
	const owned = await db.select({ id: workspaces.id }).from(workspaces).where(or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)));
	return [.../* @__PURE__ */ new Set([...memberships.map((row) => row.workspaceId), ...owned.map((row) => row.id)])];
}
async function canWriteToWorkspace(userId, workspaceId) {
	if ((await db.select({ id: workspaces.id }).from(workspaces).where(and(eq(workspaces.id, workspaceId), or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)))).limit(1)).length > 0) return true;
	return (await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId))).limit(1)).length > 0;
}
var createWorkspace = createServerFn({ method: "POST" }).validator((input) => ({
	name: String(input.name ?? "").trim().slice(0, 120),
	description: String(input.description ?? "").trim().slice(0, 500)
})).handler(createSsrRpc("fad1afbdf8d35bb33153b793665529eec304103ee4e16ab09def2eb279b86d4d"));
async function canManageWorkspace(userId, workspaceId) {
	if ((await db.select({ id: workspaces.id }).from(workspaces).where(and(eq(workspaces.id, workspaceId), or(eq(workspaces.creatorId, userId), eq(workspaces.ownerId, userId)))).limit(1)).length > 0) return true;
	return (await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId), inArray(workspaceMembers.role, ["owner", "admin"]))).limit(1)).length > 0;
}
var listWorkspaceMembers = createServerFn({ method: "GET" }).validator((input) => ({ workspaceId: String(input.workspaceId) })).handler(createSsrRpc("b6b9c2ffcf101127a6cbb1b6907cb961c67804b633ae642ebbefabae6afe5cb6"));
var addWorkspaceMember = createServerFn({ method: "POST" }).validator((input) => ({
	workspaceId: String(input.workspaceId),
	identifier: String(input.identifier).trim().slice(0, 320)
})).handler(createSsrRpc("969fb1765696ea70042e3823bdd54d9b87cf4e9f646a12d060695244d08b9c91"));
var removeWorkspaceMember = createServerFn({ method: "POST" }).validator((input) => ({
	workspaceId: String(input.workspaceId),
	userId: String(input.userId)
})).handler(createSsrRpc("2f369ef706ca54c79828f8c94aa35918b6f95e1184618ff807d6b52f739779b3"));
var getWorkspaceInvite = createServerFn({ method: "GET" }).validator((input) => ({ workspaceId: String(input.workspaceId) })).handler(createSsrRpc("3fe2e46ced712235a1c4206b626db6d77fd85a70b05e85abc9ca8c13294547f1"));
var getWorkspaceJoinPreview = createServerFn({ method: "GET" }).validator((input) => ({ code: String(input.code).trim() })).handler(createSsrRpc("333e7e9af27f531ef9072df4aebe4b94f890005e601e70162091eea35d956f76"));
var joinWorkspaceByCode = createServerFn({ method: "POST" }).validator((input) => ({ code: String(input.code).trim() })).handler(createSsrRpc("8dec3c9632793ab810d61170e6fa159624ee3c2526b82a8873eaa3e4050f43e2"));
var updateWorkspace = createServerFn({ method: "POST" }).validator((input) => ({
	id: String(input.id),
	name: typeof input.name === "string" ? input.name.trim().slice(0, 120) : void 0,
	description: typeof input.description === "string" ? input.description.trim().slice(0, 500) : void 0
})).handler(createSsrRpc("a837a9f8f17ac66be531e504b05488d55490258485bf3f9060684dc0047dd039"));
var deleteWorkspace = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("5a7fde8a23f839abe1d1973354b118fdde3e4c529a5e327d246ca9d44e4e1210"));
var leaveWorkspace = createServerFn({ method: "POST" }).validator((input) => ({ id: String(input.id) })).handler(createSsrRpc("59a94c5c7f4cf56947b73195ace3faa5fdf5f94022f21a15103d2d04f71f7770"));
export { deleteWorkspace as a, joinWorkspaceByCode as c, listWorkspaces as d, myWorkspaceIds as f, createWorkspace as i, leaveWorkspace as l, updateWorkspace as m, canManageWorkspace as n, getWorkspaceInvite as o, removeWorkspaceMember as p, canWriteToWorkspace as r, getWorkspaceJoinPreview as s, addWorkspaceMember as t, listWorkspaceMembers as u };
