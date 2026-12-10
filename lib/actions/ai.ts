"use server";

import { GoogleGenerativeAI } from "@google/generative-ai";
import { AIRequestPayload, AIResponse } from "@/lib/ai/types";
import { getActor } from "@/lib/actions/secure-ops";
import { getProductName } from "@/lib/config/product";
import { hasPaidKylrixPlan } from "@/lib/utils";
import { userHasPaidAiAccess } from "@/lib/server/ai-subscription-gate";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { TelemetryService } from "@/lib/services/telemetry";
import { getAgenticUserMessage } from "@/lib/agentic/errors";
import { ulid } from "@/lib/utils/ulid";

const MODEL_NAME = process.env.GEMINI_MODEL_NAME || "gemini-2.0-flash";

export async function generateAIContent(payload: AIRequestPayload): Promise<AIResponse> {
  if (!payload || typeof payload !== 'object') {
    return { success: false, error: "Invalid request payload." };
  }
  
  const VALID_MODES = ['VAULT_ORGANIZE', 'PASSWORD_AUDIT', 'URL_SAFETY', 'GENERAL_QUERY', 'GENERIC_CHAT', 'COMMAND_INTENT'];
  if (!VALID_MODES.includes(payload.mode)) {
    return { success: false, error: "Invalid analysis mode." };
  }

  if (
    payload.localContext?.workspacePrivacyMode === true ||
    payload.localContext?.privacyMode === true ||
    (payload as any).workspacePrivacyMode === true ||
    (payload as any).privacyMode === true
  ) {
    return { success: false, error: "AI is completely disabled for this workspace because Privacy Mode is active." };
  }

  let actor: any = null;
  try {
    actor = await getActor(payload.jwt);
  } catch (e) {
    console.error('[AI getActor Exception]', e);
  }

  if (!actor?.$id) {
    return { success: false, error: "Please log in to use AI services." };
  }

  let activeKey = typeof payload.byokKey === 'string' && payload.byokKey.trim() ? payload.byokKey.trim() : null;
  let isBYOK = Boolean(activeKey);

  if (!activeKey) {
    try {
      const { getDecryptedAgentByokKey } = await import('./secure-ops/byok-convenience');
      const savedKey = (await getDecryptedAgentByokKey(actor.$id, 'gemini')) || (await getDecryptedAgentByokKey(actor.$id, 'google'));
      if (savedKey) {
        activeKey = savedKey;
        isBYOK = true;
      }
    } catch {}
  }

  if (!activeKey) {
    activeKey = process.env.GOOGLE_API_KEY || null;
  }

  if (!activeKey) {
    return { success: false, error: "AI Service not configured. Please supply your own private API Key in Settings." };
  }

  const paidLedger = await userHasPaidAiAccess(actor.$id);
  const meteredTier = paidLedger || hasPaidKylrixPlan(actor) ? 'pro' : 'free';
  const initialBalance = meteredTier === 'pro' ? 100000 : 0;

  let balanceRow: any = null;

  if (!isBYOK) {
    if (meteredTier === 'free') {
      return { success: false, error: "AI runs on Pro compute credits. Bring your own API key in Settings or upgrade to Pro to continue." };
    }
    try {
      const rows = await db
        .select()
        .from(schema.computeBalances)
        .where(eq(schema.computeBalances.userId, actor.$id))
        .limit(1);

      if (rows.length === 0) {
        const newId = ulid();
        const now = new Date().toISOString();
        await db.insert(schema.computeBalances).values({
          id: newId,
          userId: actor.$id,
          tier: meteredTier,
          balance: initialBalance,
          lastResetAt: now,
        });
        balanceRow = { id: newId, userId: actor.$id, tier: meteredTier, balance: initialBalance };
      } else {
        balanceRow = rows[0];
      }

      if (balanceRow.balance <= 0) {
        return { success: false, error: "You have exceeded your dynamic compute token allocation. Please configure your own private key in Settings or request a refill." };
      }
    } catch (err: any) {
      console.error('[AI Billing Check Exception]', err);
    }
  }

  try {
    const genAI = new GoogleGenerativeAI(activeKey);
    const model = genAI.getGenerativeModel({ 
      model: MODEL_NAME,
      systemInstruction: payload.systemInstruction || undefined
    });
    let prompt = "";

    switch (payload.mode) {
      case 'VAULT_ORGANIZE':
        prompt = `
          You are a Data Organizer. I will provide a list of website names and URLs.
          Group them into logical folders (e.g., 'Finance', 'Social', 'Streaming', 'Dev', 'Shopping', 'Work').
          Return ONLY a JSON object where keys are Folder Names and values are arrays of IDs.
          Do not include markdown formatting like \`\`\`json. Just the raw JSON string.
          Input: ${JSON.stringify(payload.data)}
        `;
        break;

      case 'PASSWORD_AUDIT':
        const passwordData = payload.data as { password?: string };
        prompt = `
          Analyze the entropy and strength of this password string. 
          Return a JSON with: 
          - score (1-10)
          - timeToCrack (estimated)
          - feedback (specific suggestions to improve)
          Do not repeat the password in the response.
          Input: "${passwordData?.password || ""}"
        `;
        break;

      case 'URL_SAFETY':
        const urlData = payload.data as { url?: string };
        prompt = `
          Analyze this URL for potential phishing or security risks.
          URL: "${urlData?.url || ""}"
          Return a JSON with:
          - safe (boolean)
          - riskLevel (Low, Medium, High)
          - reason (short explanation)
        `;
        break;
        
      case 'GENERAL_QUERY':
        prompt = payload.prompt || "";
        break;

      case 'GENERIC_CHAT':
        prompt = payload.prompt || "";
        break;

      case 'COMMAND_INTENT':
        prompt = `
          You are an AI Commander for a Password Manager.
          Interpret the user's intent and return a JSON object with a specific "action".
          
          Supported Actions:
          1. "CREATE_CREDENTIAL": User wants to add a new login. 
             Extract "name" (e.g. Netflix) and "url" (e.g. https://netflix.com) if possible.
             Return JSON: { "action": "CREATE_CREDENTIAL", "data": { "name": "...", "url": "..." } }
             
          2. "GENERATE_PASSWORD": User wants a password.
             Return JSON: { "action": "GENERATE_PASSWORD", "data": {} }

          3. "NAVIGATE": User wants to go to a page.
             Target pages: "dashboard", "settings", "import", "totp", "sharing".
             Return JSON: { "action": "NAVIGATE", "data": { "target": "..." } }
             
          4. "UNKNOWN": If the request is unclear or unrelated to app actions.
             Return JSON: { "action": "UNKNOWN", "response": "..." } (Put a friendly helpful message in response)

          Rules:
          - RETURN ONLY RAW JSON. NO MARKDOWN.
          - Never ask for secrets.
          - If the user provides a password in the prompt, IGNORE IT.
          
          User Prompt: "${payload.prompt || ""}"
        `;
        break;

      default:
        return { success: false, error: "Invalid mode" };
    }

    let finalPrompt = prompt;
    if (payload.localContext) {
      const lc = payload.localContext;
      const activeNichesStr = Array.isArray(lc.activeNiches) ? lc.activeNiches.join(', ') : 'none';
      const recentAppsStr = Array.isArray(lc.recentApps) ? lc.recentApps.join(', ') : 'none';
      const flowTransitionsStr = Array.isArray(lc.flowTransitions) ? lc.flowTransitions.join(' -> ') : 'none';
      const lastSearchStr = lc.lastSearchQuery ? `"${lc.lastSearchQuery}"` : 'none';
      const workflowTraceStr = Array.isArray(lc.activeWorkflowSteps) && lc.activeWorkflowSteps.length > 0
        ? lc.activeWorkflowSteps.join('\n  -> ')
        : 'none';

      finalPrompt = `${prompt}

[OFFLINE SYSTEM ENVIRONMENT CONTEXT]
The following anonymized offline environment state has been compiled from the user's active session:
- Active Functional Areas: ${activeNichesStr}
- Recent App Switches: ${recentAppsStr}
- Session Trajectory: ${flowTransitionsStr}
- Last Search Attempt: ${lastSearchStr}
- Recorded Workflow Chain: 
  -> ${workflowTraceStr}

Please utilize this contextual memory to optimize your recommendations if relevant. If a recorded workflow chain is active, interpret the sequence of user action IDs to construct dynamic shortcut suggestions, automated procedures, or guidance tutorials to reproduce these exact steps in ${getProductName()} while maintaining the layman-friendly posture.`;
    }

    let text = "";
    if (payload.history && payload.history.length > 0) {
      const chat = model.startChat({
        history: payload.history.map((h: any) => ({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: h.content || h.text }]
        }))
      });
      const result = await chat.sendMessage(finalPrompt);
      text = result.response.text();
    } else {
      const result = await model.generateContent(finalPrompt);
      const response = await result.response;
      text = response.text();
    }
    
    text = text.replace(/```json/g, "").replace(/```/g, "").trim();

    if (!isBYOK && balanceRow) {
      try {
        const promptLength = prompt.length || 0;
        const estimatedPromptTokens = Math.ceil(promptLength / 4) + 120;
        const estimatedCompletionTokens = Math.ceil(text.length / 4);
        const totalTokens = estimatedPromptTokens + estimatedCompletionTokens;

        const newBalance = Math.max(0, balanceRow.balance - totalTokens);
        await db
          .update(schema.computeBalances)
          .set({ balance: newBalance })
          .where(eq(schema.computeBalances.id, balanceRow.id || balanceRow.$id));

        await db.insert(schema.computeLedger).values({
          id: ulid(),
          userId: actor.$id,
          tokensConsumed: totalTokens,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        console.error('[AI Billing Debit Exception]', err);
      }
    }

    try {
      await TelemetryService.recordTelemetry({
        niche: 'intelligence',
        app: 'gemini',
        action: 'generate_content',
        intent: payload.mode,
        metadata: {
          isBYOK,
          promptLength: prompt.length,
          responseLength: text.length
        }
      });

      if (actor?.$id) {
        await TelemetryService.recordActivity({
          userId: actor.$id,
          niche: 'intelligence',
          app: 'gemini',
          action: 'generate_content',
          metadata: {
            mode: payload.mode,
            isBYOK
          }
        });
      }
    } catch (telemetryErr) {
      console.error('[AI Telemetry Recording Exception]', telemetryErr);
    }

    return { success: true, data: text };
  } catch (error: unknown) {
    console.error("AI Generation Error:", error);
    return { success: false, error: getAgenticUserMessage(error) };
  }
}

export async function generateObjectAssistSchemaAction(params: {
  kind: string;
  prompt: string;
  jwt?: string;
}) {
  const { kind, prompt, jwt } = params;
  if (!prompt || !prompt.trim()) {
    return { success: false, error: "Prompt is required" };
  }

  const systemInstruction = `You are ${getProductName()} Assist, an intelligent AI generator for ${kind} creation.
When requested to generate or update a ${kind}, analyze the user prompt and generate a structured JSON object.

For kind "form":
Return JSON strictly in the format:
{
  "title": "Short Form Title",
  "description": "Brief description of the form's purpose",
  "fields": [
    {
      "id": "field_1",
      "label": "Question Label",
      "type": "text | textarea | email | number | select | radio | checkbox | file",
      "required": true,
      "options": ["Option 1", "Option 2"]
    }
  ]
}

DO NOT wrap response in markdown code blocks like \`\`\`json. Return raw JSON string only.`;

  const res = await generateAIContent({
    mode: "GENERAL_QUERY",
    prompt: `Generate a structured schema for a ${kind} based on this request: "${prompt}"`,
    systemInstruction,
    jwt,
  });

  if (!res.success || !res.data) {
    return { success: false, error: res.error || "Failed to generate schema" };
  }

  try {
    const jsonText = res.data.replace(/```json/g, "").replace(/```/g, "").trim();
    const parsed = JSON.parse(jsonText);
    return { success: true, data: parsed };
  } catch (err) {
    console.error("[generateObjectAssistSchemaAction] JSON parse error:", err);
    return { success: false, error: "Failed to parse generated schema JSON" };
  }
}

export async function getComputeBalanceAction(jwt?: string) {
  const actor = await getActor(jwt);
  if (!actor) return null;

  try {
    const isPro = hasPaidKylrixPlan(actor);
    const res = await db
      .select()
      .from(schema.computeBalances)
      .where(eq(schema.computeBalances.userId, actor.$id))
      .limit(1);

    if (res.length === 0) {
      return {
        balance: isPro ? 100000 : 0,
        maxBalance: isPro ? 100000 : 0,
        tier: isPro ? 'pro' : 'free',
        percent: isPro ? 100 : 0
      };
    }

    const row = res[0];
    const maxBalance = row.tier === 'pro' ? 100000 : 0;
    const currentBalance = maxBalance === 0 ? 0 : Number(row.balance);
    const percent = maxBalance === 0 ? 0 : Math.min(100, Math.max(0, (currentBalance / maxBalance) * 100));

    return {
      balance: currentBalance,
      maxBalance,
      tier: row.tier,
      percent
    };
  } catch (err) {
    console.error('[getComputeBalanceAction] Failed:', err);
    return null;
  }
}
