/**
 * Quick checks on a draft OKR, after Google's OKR playbook (avoid
 * business-as-usual and task-like key results; keep objectives qualitative)
 * and Wodtke's advice to keep key results measurable. No AI involved.
 */

export type DraftKeyResult = { title: string; startValue: number | string; targetValue: number | string };

export type OkrCheck = {
  /** Which part it is about: the objective, or a key result by index. */
  target: "objective" | number;
  message: string;
};

// Words that usually start a task rather than an outcome.
const TASK_VERBS = [
  "launch", "build", "create", "write", "hold", "implement", "run", "do", "complete",
  "finish", "start", "set up", "setup", "organise", "organize", "plan", "draft",
  "design", "develop", "attend", "send", "call", "meet", "hire", "install", "update",
  "review", "research", "prepare", "publish", "deploy", "migrate", "introduce",
];

function startsWithTask(title: string) {
  const t = title.trim().toLowerCase();
  return TASK_VERBS.some((v) => t === v || t.startsWith(`${v} `));
}

const num = (v: number | string) => (typeof v === "number" ? v : Number(v));

export function checkDraft(draft: { title: string; keyResults: DraftKeyResult[] }): OkrCheck[] {
  const checks: OkrCheck[] = [];
  const title = draft.title.trim();
  const krs = draft.keyResults.filter((kr) => kr.title.trim() !== "");

  if (title) {
    if (/\d/.test(title)) {
      checks.push({ target: "objective", message: "The objective has a number in it. Keep numbers in the key results and make the objective say why it matters." });
    }
    if (title.split(/\s+/).length > 15) {
      checks.push({ target: "objective", message: "The objective is long. Aim for a short line people can remember." });
    }
    if (krs.length < 2) {
      checks.push({ target: "objective", message: "Two to four key results usually prove an objective. One rarely tells the whole story." });
    }
  }

  const seen = new Map<string, number>();
  krs.forEach((kr) => {
    const index = draft.keyResults.indexOf(kr);
    const key = kr.title.trim().toLowerCase();
    if (seen.has(key)) {
      checks.push({ target: index, message: `This repeats key result ${seen.get(key)! + 1}.` });
    } else {
      seen.set(key, index);
    }
    if (startsWithTask(kr.title)) {
      checks.push({ target: index, message: "This reads like a task. What result would show it worked? Put the task in your weekly plan instead." });
    }
    const start = num(kr.startValue);
    const target = num(kr.targetValue);
    if (Number.isFinite(start) && Number.isFinite(target) && Math.abs(target - start) === 1 && (start === 0 || target === 0)) {
      checks.push({ target: index, message: "This looks like a yes/no result. A number that shows how well it went says more." });
    }
  });

  return checks;
}
