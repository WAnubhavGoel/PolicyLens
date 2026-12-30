import "server-only";
import { GoogleGenAI } from "@google/genai";
import type { GroundedAnswerResult } from "@/contracts/chat";
import {
  buildOfflineSupervisorPlan,
  supervisorPlanSchema,
  validateSupervisorPlan,
  type SpecialistName,
  type SupervisorPlan,
  type SupervisorTask,
} from "@/server/agents/plan";
import {
  runAdvisorSpecialist,
  runClaimsSpecialist,
  runComparisonSpecialist,
  runGlossarySpecialist,
  runSupportSpecialist,
  type SpecialistOutput,
} from "@/server/agents/specialists";
import type { PermittedScope } from "@/server/rag/search";

const REQUEST_DEADLINE_MS = 12_000;

export type SupervisorTraceEntry = {
  taskId: string;
  agent: string;
  status: "COMPLETED" | "SKIPPED" | "FAILED" | "TIMEOUT";
  elapsedMs: number;
  targetsCount: number;
  citationCount: number;
};

export type SupervisorResult = GroundedAnswerResult & {
  specialist: string;
  specialists: string[];
  trace: SupervisorTraceEntry[];
  indexVersion: string | null;
  retrievedCount: number;
};

function specialistHeading(agent: string): string {
  if (agent === "COMPARISON") return "Comparison";
  if (agent === "ADVISOR") return "Advisor";
  if (agent === "GLOSSARY") return "Glossary";
  if (agent === "CLAIMS") return "Claims";
  if (agent === "SUPPORT") return "Support";
  return agent;
}

async function generatePlan(args: {
  query: string;
  scope: PermittedScope;
  preferredCompareIds: string[];
  remainingMs: number;
}): Promise<{ plan: SupervisorPlan | null; errorCode: string | null }> {
  const allowedPolicies = args.scope.policies.map((policy) => ({
    variantId: policy.variantId,
    productName: policy.productName,
  }));
  const allowedIds = allowedPolicies.map((policy) => policy.variantId);

  const useGemini =
    process.env.AI_CHAT_PROVIDER === "gemini" &&
    Boolean(process.env.GEMINI_API_KEY?.trim()) &&
    args.remainingMs > 1500;

  if (!useGemini) {
    const offline = buildOfflineSupervisorPlan({
      query: args.query,
      allowedPolicies,
      preferredCompareIds: args.preferredCompareIds,
    });
    const check = validateSupervisorPlan(offline, allowedIds);
    return check.ok
      ? { plan: check.plan, errorCode: null }
      : { plan: null, errorCode: check.code };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const modelName =
    process.env.GEMINI_CHAT_MODEL?.trim() || "gemini-3.5-flash-lite";

  const policyList = allowedPolicies
    .map((policy) => `${policy.variantId}: ${policy.productName}`)
    .join("\n");

  const prompt = [
    "Create a bounded execution plan for this insurance assistant request.",
    "Actions: ANSWER, CLARIFY, EDIT_QUESTIONNAIRE, UNSUPPORTED.",
    "Agents: GLOSSARY, ADVISOR, COMPARISON, SUPPORT, CLAIMS.",
    "Limits: max 3 tasks, max 2 parallel root tasks (dependsOn=[]), max 1 dependent task depending only on root task IDs.",
    "For policy-scoped root tasks, pick targets ONLY from the allowed variant IDs below.",
    "For a dependent task that acts on the winning plan, set targets to [].",
    'Return JSON only matching {"action": "...", "reason": "...", "tasks": [{"id":"a","agent":"...","targets":["..."],"dependsOn":[]}]}',
    "",
    "Allowed variants:",
    policyList || "(none)",
    "",
    `User question: ${args.query}`,
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: modelName,
      contents: prompt,
      config: { responseMimeType: "application/json" },
    });

    const parsedJson = JSON.parse(response.text?.trim() ?? "{}");
    const rawCheck = supervisorPlanSchema.safeParse(parsedJson);
    if (!rawCheck.success) {
      return { plan: null, errorCode: "INVALID_PLAN_SCHEMA" };
    }

    const validated = validateSupervisorPlan(rawCheck.data, allowedIds);
    if (!validated.ok) {
      return { plan: null, errorCode: validated.code };
    }

    return { plan: validated.plan, errorCode: null };
  } catch {
    const fallback = buildOfflineSupervisorPlan({
      query: args.query,
      allowedPolicies,
      preferredCompareIds: args.preferredCompareIds,
    });
    const check = validateSupervisorPlan(fallback, allowedIds);
    return check.ok
      ? { plan: check.plan, errorCode: "PLAN_PROVIDER_FALLBACK" }
      : { plan: null, errorCode: check.code };
  }
}

async function runSingleSpecialist(args: {
  ownerId: string;
  scope: PermittedScope;
  agent: SpecialistName;
  targetVariantIds: string[];
  query: string;
}): Promise<SpecialistOutput> {
  if (args.agent === "GLOSSARY") {
    return runGlossarySpecialist({ scope: args.scope, query: args.query });
  }
  if (args.agent === "ADVISOR") {
    return runAdvisorSpecialist({
      ownerId: args.ownerId,
      scope: args.scope,
      targetVariantIds: args.targetVariantIds,
      query: args.query,
    });
  }
  if (args.agent === "COMPARISON") {
    return runComparisonSpecialist({
      ownerId: args.ownerId,
      scope: args.scope,
      targetVariantIds: args.targetVariantIds,
      query: args.query,
    });
  }
  if (args.agent === "SUPPORT") {
    return runSupportSpecialist({
      scope: args.scope,
      targetVariantIds: args.targetVariantIds,
      query: args.query,
    });
  }
  return runClaimsSpecialist({
    scope: args.scope,
    targetVariantIds: args.targetVariantIds,
    query: args.query,
  });
}

async function runTaskWithDeadline(args: {
  ownerId: string;
  scope: PermittedScope;
  task: SupervisorTask;
  targetVariantIds: string[];
  query: string;
  deadlineAt: number;
}): Promise<{ output: SpecialistOutput | null; trace: SupervisorTraceEntry }> {
  const startedAt = Date.now();
  const remainingMs = args.deadlineAt - startedAt;

  if (remainingMs <= 0) {
    return {
      output: null,
      trace: {
        taskId: args.task.id,
        agent: args.task.agent,
        status: "TIMEOUT",
        elapsedMs: 0,
        targetsCount: args.targetVariantIds.length,
        citationCount: 0,
      },
    };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const output = await Promise.race([
      runSingleSpecialist({
        ownerId: args.ownerId,
        scope: args.scope,
        agent: args.task.agent,
        targetVariantIds: args.targetVariantIds,
        query: args.query,
      }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), remainingMs);
      }),
    ]);

    const elapsedMs = Date.now() - startedAt;
    if (!output) {
      return {
        output: null,
        trace: {
          taskId: args.task.id,
          agent: args.task.agent,
          status: "TIMEOUT",
          elapsedMs,
          targetsCount: args.targetVariantIds.length,
          citationCount: 0,
        },
      };
    }

    return {
      output,
      trace: {
        taskId: args.task.id,
        agent: args.task.agent,
        status: output.ok ? "COMPLETED" : "FAILED",
        elapsedMs,
        targetsCount: args.targetVariantIds.length,
        citationCount: output.claims.length,
      },
    };
  } catch {
    return {
      output: null,
      trace: {
        taskId: args.task.id,
        agent: args.task.agent,
        status: "FAILED",
        elapsedMs: Date.now() - startedAt,
        targetsCount: args.targetVariantIds.length,
        citationCount: 0,
      },
    };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export async function runSupervisor(args: {
  ownerId: string;
  scope: PermittedScope;
  query: string;
  preferredCompareIds?: string[];
}): Promise<SupervisorResult> {
  const deadlineAt = Date.now() + REQUEST_DEADLINE_MS;
  const preferredIds = args.preferredCompareIds ?? [];
  const { plan, errorCode } = await generatePlan({
    query: args.query,
    scope: args.scope,
    preferredCompareIds: preferredIds,
    remainingMs: deadlineAt - Date.now(),
  });

  if (!plan) {
    return {
      action: "CLARIFY",
      specialist: "CLARIFY",
      specialists: ["CLARIFY"],
      trace: [],
      text: "I couldn't build a valid plan for that request. Try rephrasing it or selecting a specific plan.",
      claims: [],
      provider: "fake",
      modelName: "supervisor-v2",
      errorCode: errorCode ?? "INVALID_SUPERVISOR_PLAN",
      indexVersion: null,
      retrievedCount: 0,
    };
  }

  if (plan.action !== "ANSWER") {
    const defaultMessage =
      plan.action === "EDIT_QUESTIONNAIRE"
        ? "Changing insured members, ages, or cover requires a new submission so this result stays unchanged."
        : plan.action === "UNSUPPORTED"
          ? "PolicyLens cannot perform that action. It provides preliminary screening and document-backed explanations only."
          : "Could you clarify which policy or insurer you mean?";

    return {
      action: plan.action,
      specialist: plan.action,
      specialists: [plan.action],
      trace: [],
      text: plan.reason ?? defaultMessage,
      claims: [],
      provider: "fake",
      modelName: "supervisor-v2",
      errorCode,
      indexVersion: null,
      retrievedCount: 0,
    };
  }

  const rootTasks = plan.tasks.filter((task) => task.dependsOn.length === 0);
  const dependentTask =
    plan.tasks.find((task) => task.dependsOn.length > 0) ?? null;

  // Step 1: Run root tasks (at most 2) in parallel and keep partial successes.
  const rootSettled = await Promise.allSettled(
    rootTasks.map((task) =>
      runTaskWithDeadline({
        ownerId: args.ownerId,
        scope: args.scope,
        task,
        targetVariantIds: task.targets,
        query: args.query,
        deadlineAt,
      }),
    ),
  );

  const trace: SupervisorTraceEntry[] = [];
  const completedOutputs: SpecialistOutput[] = [];
  const outputByTaskId = new Map<string, SpecialistOutput>();

  rootSettled.forEach((result, index) => {
    const task = rootTasks[index];
    if (result.status === "rejected") {
      trace.push({
        taskId: task.id,
        agent: task.agent,
        status: "FAILED",
        elapsedMs: 0,
        targetsCount: task.targets.length,
        citationCount: 0,
      });
      return;
    }

    trace.push(result.value.trace);
    if (result.value.output && result.value.output.ok) {
      completedOutputs.push(result.value.output);
      outputByTaskId.set(task.id, result.value.output);
    }
  });

  // Step 2: Run the single dependent task only if all prerequisites succeeded
  // and resolved to one unambiguous winning variant (or explicit target).
  const notes: string[] = [];

  if (dependentTask) {
    const prereqOutputs = dependentTask.dependsOn.map(
      (depId) => outputByTaskId.get(depId) ?? null,
    );
    const missingPrereq = prereqOutputs.some((output) => output === null);

    if (missingPrereq) {
      trace.push({
        taskId: dependentTask.id,
        agent: dependentTask.agent,
        status: "SKIPPED",
        elapsedMs: 0,
        targetsCount: dependentTask.targets.length,
        citationCount: 0,
      });
      notes.push(
        `Skipped ${specialistHeading(dependentTask.agent).toLowerCase()} lookup because an earlier step did not finish.`,
      );
    } else if (dependentTask.targets.length > 0) {
      const depRun = await runTaskWithDeadline({
        ownerId: args.ownerId,
        scope: args.scope,
        task: dependentTask,
        targetVariantIds: dependentTask.targets,
        query: args.query,
        deadlineAt,
      });
      trace.push(depRun.trace);
      if (depRun.output && depRun.output.ok) {
        completedOutputs.push(depRun.output);
      }
    } else {
      const hasTie = prereqOutputs.some((output) => output?.winnerIsTie);
      const uniqueWinners = Array.from(
        new Set(
          prereqOutputs
            .map((output) => output?.resolvedWinnerVariantId ?? null)
            .filter((id): id is string => id !== null),
        ),
      );

      if (hasTie || uniqueWinners.length !== 1) {
        trace.push({
          taskId: dependentTask.id,
          agent: dependentTask.agent,
          status: "SKIPPED",
          elapsedMs: 0,
          targetsCount: 0,
          citationCount: 0,
        });
        notes.push(
          `Which specific plan should I check for ${specialistHeading(dependentTask.agent).toLowerCase()}? No single winning plan could be resolved.`,
        );
      } else {
        const depRun = await runTaskWithDeadline({
          ownerId: args.ownerId,
          scope: args.scope,
          task: dependentTask,
          targetVariantIds: uniqueWinners,
          query: args.query,
          deadlineAt,
        });
        trace.push(depRun.trace);
        if (depRun.output && depRun.output.ok) {
          completedOutputs.push(depRun.output);
        } else {
          notes.push(
            `${specialistHeading(dependentTask.agent)} details could not be completed in time.`,
          );
        }
      }
    }
  }

  if (completedOutputs.length === 0) {
    return {
      action: "ABSTAIN",
      specialist: "ADVISOR",
      specialists: [],
      trace,
      text: "The assistant could not complete this request right now. Please retry.",
      claims: [],
      provider: "fake",
      modelName: "supervisor-v2",
      errorCode: "PROVIDER_ERROR",
      indexVersion: null,
      retrievedCount: 0,
    };
  }

  const isMultiTask = completedOutputs.length > 1 || notes.length > 0;
  const sections = completedOutputs.map((output) =>
    isMultiTask
      ? `${specialistHeading(output.agent)}\n${output.text}`
      : output.text,
  );
  if (notes.length > 0) {
    sections.push(notes.join("\n"));
  }

  const allClaims = completedOutputs.flatMap((output) => output.claims);
  const specialists = completedOutputs.map((output) => output.agent);
  const retrievedCount = completedOutputs.reduce(
    (sum, output) => sum + output.retrievedCount,
    0,
  );
  const indexVersion =
    completedOutputs.find((output) => output.indexVersion !== null)
      ?.indexVersion ?? null;
  const usedGemini = completedOutputs.some(
    (output) => output.provider === "gemini",
  );
  const firstAction =
    completedOutputs.length === 1
      ? completedOutputs[0].action
      : completedOutputs.some((output) => output.action === "ANSWER")
        ? "ANSWER"
        : completedOutputs[0].action;

  return {
    action: firstAction,
    specialist: specialists[0] ?? "ADVISOR",
    specialists,
    trace,
    text: sections.join("\n\n"),
    claims: allClaims,
    provider: usedGemini ? "gemini" : "fake",
    modelName:
      completedOutputs.length === 1
        ? completedOutputs[0].modelName
        : "supervisor-v2",
    errorCode,
    indexVersion,
    retrievedCount,
  };
}
