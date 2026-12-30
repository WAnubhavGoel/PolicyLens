import { z } from "zod";

export const specialistNameSchema = z.enum([
  "GLOSSARY",
  "ADVISOR",
  "COMPARISON",
  "SUPPORT",
  "CLAIMS",
]);
export type SpecialistName = z.infer<typeof specialistNameSchema>;

export const supervisorActionSchema = z.enum([
  "ANSWER",
  "CLARIFY",
  "EDIT_QUESTIONNAIRE",
  "UNSUPPORTED",
]);
export type SupervisorAction = z.infer<typeof supervisorActionSchema>;

export const supervisorTaskSchema = z.object({
  id: z.string().min(1).max(32),
  agent: specialistNameSchema,
  targets: z.array(z.string().min(1)).max(3),
  dependsOn: z.array(z.string().min(1)).max(2),
});
export type SupervisorTask = z.infer<typeof supervisorTaskSchema>;

export const supervisorPlanSchema = z.object({
  action: supervisorActionSchema,
  reason: z.string().max(300).optional(),
  tasks: z.array(supervisorTaskSchema).max(3),
});
export type SupervisorPlan = z.infer<typeof supervisorPlanSchema>;

export type ValidatedPlanResult =
  | { ok: true; plan: SupervisorPlan }
  | { ok: false; code: string; message: string };

const MAX_TOTAL_TASKS = 3;
const MAX_PARALLEL_ROOT_TASKS = 2;
const MAX_DEPENDENT_STEPS = 1;

const EDIT_PATTERNS = [
  "add a parent",
  "add parent",
  "add my father",
  "add my mother",
  "add spouse",
  "add child",
  "remove member",
  "change my age",
  "change cover",
  "increase cover",
];

const UNSUPPORTED_PATTERNS = [
  "buy this policy",
  "purchase this",
  "pay premium",
  "submit my claim",
  "file my claim now",
  "cancel my policy now",
  "approve my insurance",
  "exact quote for me",
  "guaranteed approval",
];

export function isEditRequest(query: string): boolean {
  const lowered = query.toLowerCase();
  return EDIT_PATTERNS.some((phrase) => lowered.includes(phrase));
}

function isUnsupportedRequest(query: string): boolean {
  const lowered = query.toLowerCase();
  return UNSUPPORTED_PATTERNS.some((phrase) => lowered.includes(phrase));
}

function isGeneralGlossaryQuestion(query: string): boolean {
  const text = query.toLowerCase();
  if (
    text.includes("clause") ||
    text.includes("this policy") ||
    text.includes("my policy") ||
    text.includes("these") ||
    text.includes("under ")
  ) {
    return false;
  }

  return (
    text.includes("what is a ") ||
    text.includes("what is an ") ||
    text.includes("what does ") ||
    text.includes("meaning of ") ||
    text.includes("define ")
  );
}

// Validate every task boundary before running any specialist so a model cannot
// widen document scope, create dependency cycles, or exceed execution limits.
export function validateSupervisorPlan(
  rawPlan: unknown,
  allowedVariantIds: string[],
): ValidatedPlanResult {
  const parsed = supervisorPlanSchema.safeParse(rawPlan);
  if (!parsed.success) {
    return {
      ok: false,
      code: "INVALID_PLAN_SCHEMA",
      message: parsed.error.issues.map((issue) => issue.message).join("; "),
    };
  }

  const plan = parsed.data;
  const allowedSet = new Set(allowedVariantIds);

  if (plan.action !== "ANSWER") {
    if (plan.tasks.length > 0) {
      return {
        ok: false,
        code: "NON_ANSWER_WITH_TASKS",
        message: "Non-ANSWER plans must not schedule specialist tasks.",
      };
    }
    return { ok: true, plan };
  }

  if (plan.tasks.length === 0 || plan.tasks.length > MAX_TOTAL_TASKS) {
    return {
      ok: false,
      code: "INVALID_TASK_COUNT",
      message: `ANSWER plans must have between 1 and ${MAX_TOTAL_TASKS} tasks.`,
    };
  }

  const taskById = new Map<string, SupervisorTask>();
  for (const task of plan.tasks) {
    if (taskById.has(task.id)) {
      return {
        ok: false,
        code: "DUPLICATE_TASK_ID",
        message: `Duplicate task id "${task.id}".`,
      };
    }
    taskById.set(task.id, task);
  }

  const rootTasks = plan.tasks.filter((task) => task.dependsOn.length === 0);
  const dependentTasks = plan.tasks.filter((task) => task.dependsOn.length > 0);

  if (rootTasks.length > MAX_PARALLEL_ROOT_TASKS) {
    return {
      ok: false,
      code: "TOO_MANY_PARALLEL_TASKS",
      message: `At most ${MAX_PARALLEL_ROOT_TASKS} parallel root tasks are allowed.`,
    };
  }

  if (dependentTasks.length > MAX_DEPENDENT_STEPS) {
    return {
      ok: false,
      code: "TOO_MANY_DEPENDENT_STEPS",
      message: `At most ${MAX_DEPENDENT_STEPS} dependent step is allowed.`,
    };
  }

  const rootIds = new Set(rootTasks.map((task) => task.id));

  for (const task of plan.tasks) {
    for (const depId of task.dependsOn) {
      if (depId === task.id) {
        return {
          ok: false,
          code: "SELF_DEPENDENCY",
          message: `Task "${task.id}" cannot depend on itself.`,
        };
      }
      if (!taskById.has(depId)) {
        return {
          ok: false,
          code: "MISSING_DEPENDENCY",
          message: `Task "${task.id}" references missing task "${depId}".`,
        };
      }
      // Requiring dependent tasks to depend only on root tasks prevents cycles
      // and caps execution depth at exactly one dependent step.
      if (!rootIds.has(depId)) {
        return {
          ok: false,
          code: "DEPENDENCY_DEPTH_EXCEEDED",
          message: `Task "${task.id}" can only depend on root parallel tasks.`,
        };
      }
    }

    for (const targetId of task.targets) {
      if (!allowedSet.has(targetId)) {
        return {
          ok: false,
          code: "UNAUTHORIZED_TARGET",
          message: `Target "${targetId}" is outside the permitted scope.`,
        };
      }
    }

    // Never allow an empty target list to mean unrestricted policy access on a root task.
    if (
      task.dependsOn.length === 0 &&
      task.agent !== "GLOSSARY" &&
      task.targets.length === 0
    ) {
      return {
        ok: false,
        code: "EMPTY_TARGETS",
        message: `Task "${task.id}" (${task.agent}) must name explicit target variants.`,
      };
    }

    if (task.agent === "COMPARISON" && task.targets.length < 2) {
      return {
        ok: false,
        code: "COMPARISON_REQUIRES_TWO",
        message: `Comparison task "${task.id}" requires at least 2 target variants.`,
      };
    }
  }

  return { ok: true, plan };
}

export function buildOfflineSupervisorPlan(args: {
  query: string;
  allowedPolicies: Array<{ variantId: string; productName: string }>;
  preferredCompareIds: string[];
}): SupervisorPlan {
  if (isEditRequest(args.query)) {
    return {
      action: "EDIT_QUESTIONNAIRE",
      reason:
        "Changing insured members, ages, or cover requires a new submission so this result stays unchanged.",
      tasks: [],
    };
  }

  if (isUnsupportedRequest(args.query)) {
    return {
      action: "UNSUPPORTED",
      reason:
        "PolicyLens cannot purchase policies, submit claims, cancel coverage, approve insurance, or issue personalised quotes.",
      tasks: [],
    };
  }

  const text = args.query.toLowerCase();
  const allowedIds = args.allowedPolicies.map((policy) => policy.variantId);
  const compareTargets = args.preferredCompareIds
    .filter((id) => allowedIds.includes(id))
    .slice(0, 3);
  const fallbackTargets =
    compareTargets.length > 0 ? compareTargets : allowedIds.slice(0, 3);

  const wantsCompare =
    text.includes("compare") ||
    text.includes("difference") ||
    text.includes(" vs ");
  const wantsAdvisor =
    text.includes("rank") ||
    text.includes("first") ||
    text.includes("best") ||
    text.includes("score") ||
    text.includes("suits") ||
    text.includes("better") ||
    text.includes("recommend");
  const wantsClaims =
    text.includes("claim") ||
    text.includes("reimburse") ||
    text.includes("cashless");
  const wantsSupport =
    text.includes("nominee") ||
    text.includes("renew") ||
    text.includes("cancel") ||
    text.includes("contact") ||
    text.includes("customer care") ||
    text.includes("address");

  // Detect any policies named explicitly in the question (case-insensitive substring).
  const mentionedIds = args.allowedPolicies
    .filter((policy) => {
      const cleaned = policy.productName
        .replace(/\s*\(synthetic fixture\)\s*/i, "")
        .trim()
        .toLowerCase();
      return cleaned.length >= 4 && text.includes(cleaned);
    })
    .map((policy) => policy.variantId);

  const scopedTargets =
    mentionedIds.length > 0 ? mentionedIds.slice(0, 3) : fallbackTargets;

  // Compound intent: Compare + Advisor in parallel, followed by Claims or Support
  // bound strictly to the single winning variant resolved from the root step.
  if (wantsCompare && (wantsClaims || wantsSupport)) {
    if (scopedTargets.length < 2) {
      return {
        action: "CLARIFY",
        reason:
          "At least two matching plans are needed in scope for a comparison.",
        tasks: [],
      };
    }

    const followUpAgent: SpecialistName = wantsClaims ? "CLAIMS" : "SUPPORT";
    return {
      action: "ANSWER",
      tasks: [
        { id: "a", agent: "COMPARISON", targets: scopedTargets, dependsOn: [] },
        { id: "b", agent: "ADVISOR", targets: scopedTargets, dependsOn: [] },
        { id: "c", agent: followUpAgent, targets: [], dependsOn: ["a", "b"] },
      ],
    };
  }

  // Compound 2-step intent: Advisor recommendation followed by Claims or Support.
  if (
    wantsAdvisor &&
    (wantsClaims || wantsSupport) &&
    scopedTargets.length > 0
  ) {
    const followUpAgent: SpecialistName = wantsClaims ? "CLAIMS" : "SUPPORT";
    return {
      action: "ANSWER",
      tasks: [
        { id: "a", agent: "ADVISOR", targets: scopedTargets, dependsOn: [] },
        { id: "b", agent: followUpAgent, targets: [], dependsOn: ["a"] },
      ],
    };
  }

  if (wantsCompare) {
    if (scopedTargets.length >= 2) {
      return {
        action: "ANSWER",
        tasks: [
          {
            id: "a",
            agent: "COMPARISON",
            targets: scopedTargets,
            dependsOn: [],
          },
        ],
      };
    }
    return {
      action: "CLARIFY",
      reason:
        "Select or search at least two plans in this session to compare them side by side.",
      tasks: [],
    };
  }

  if (wantsClaims) {
    if (allowedIds.length === 0) {
      return {
        action: "CLARIFY",
        reason: "Choose a specific policy first so I can check claim steps.",
        tasks: [],
      };
    }
    const boundId =
      mentionedIds.length === 1
        ? [mentionedIds[0]]
        : allowedIds.length === 1
          ? [allowedIds[0]]
          : [];
    if (boundId.length === 0) {
      return {
        action: "CLARIFY",
        reason:
          "Which specific plan do you want claim details for? Mention a plan name or ask me to compare them first.",
        tasks: [],
      };
    }
    return {
      action: "ANSWER",
      tasks: [{ id: "a", agent: "CLAIMS", targets: boundId, dependsOn: [] }],
    };
  }

  if (wantsSupport) {
    if (allowedIds.length === 0) {
      return {
        action: "CLARIFY",
        reason: "Choose a policy or insurer first so I can check support info.",
        tasks: [],
      };
    }
    const boundId =
      mentionedIds.length === 1
        ? [mentionedIds[0]]
        : allowedIds.length === 1
          ? [allowedIds[0]]
          : [];
    if (boundId.length === 0) {
      return {
        action: "CLARIFY",
        reason:
          "Which insurer or plan do you need servicing or nominee instructions for?",
        tasks: [],
      };
    }
    return {
      action: "ANSWER",
      tasks: [{ id: "a", agent: "SUPPORT", targets: boundId, dependsOn: [] }],
    };
  }

  if (isGeneralGlossaryQuestion(args.query)) {
    return {
      action: "ANSWER",
      tasks: [{ id: "a", agent: "GLOSSARY", targets: [], dependsOn: [] }],
    };
  }

  if (scopedTargets.length === 0) {
    return {
      action: "CLARIFY",
      reason:
        "Choose a policy first so I can answer from its official wording.",
      tasks: [],
    };
  }

  return {
    action: "ANSWER",
    tasks: [
      { id: "a", agent: "ADVISOR", targets: scopedTargets, dependsOn: [] },
    ],
  };
}
