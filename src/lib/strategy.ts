/**
 * The strategy core. Built on public frameworks, credited here and in the UI:
 * - Richard Rumelt, Good Strategy/Bad Strategy (2011) and The Crux (2022):
 *   diagnosis, crux, guiding policy, coherent actions.
 * - A.G. Lafley and Roger Martin, Playing to Win (2013): winning aspiration,
 *   where to play, how to win, capabilities, management systems.
 * - Jim Collins, Good to Great (2001): the economic engine and the
 *   self-reinforcing loop, under generic names.
 */

export type ElementKind =
  | "coherent_action"
  | "where_to_play"
  | "how_to_win"
  | "capability"
  | "management_system"
  | "momentum_step";

export const elementKinds: Record<
  ElementKind,
  { label: string; singular: string; hint: string; max: number }
> = {
  coherent_action: {
    label: "Coherent actions",
    singular: "Coherent action",
    hint: "The few co-ordinated moves that carry out the guiding policy",
    max: 7,
  },
  where_to_play: {
    label: "Where to play",
    singular: "Where to play",
    hint: "The customers, markets, offerings and channels you choose, and by implication the ones you don't",
    max: 5,
  },
  how_to_win: {
    label: "How to win",
    singular: "How to win",
    hint: "Why customers there will choose you over the alternatives",
    max: 5,
  },
  capability: {
    label: "Capabilities",
    singular: "Capability",
    hint: "What you must be excellent at for the choices above to work",
    max: 5,
  },
  management_system: {
    label: "Management systems",
    singular: "Management system",
    hint: "The routines, measures and structures that build and sustain those capabilities",
    max: 5,
  },
  momentum_step: {
    label: "Momentum loop",
    singular: "Step",
    hint: "Each step drives the next, and the last feeds the first",
    max: 8,
  },
};

/** The elements an annual goal can serve, in the order they appear in the strategy. */
export const linkableKinds: ElementKind[] = [
  "where_to_play",
  "how_to_win",
  "capability",
  "management_system",
  "coherent_action",
];

export type ElementRow = { id?: string; text: string };

/**
 * Works out how to save an edited list of elements while keeping the ids of
 * those that remain, so goals stay linked to them.
 */
export function planElementChanges(existingIds: string[], rows: ElementRow[]) {
  const known = new Set(existingIds);
  const kept = new Set<string>();
  const update: { id: string; text: string; position: number }[] = [];
  const insert: { text: string; position: number }[] = [];

  rows.forEach((row, position) => {
    if (row.id && known.has(row.id) && !kept.has(row.id)) {
      kept.add(row.id);
      update.push({ id: row.id, text: row.text, position });
    } else {
      insert.push({ text: row.text, position });
    }
  });

  const remove = existingIds.filter((id) => !kept.has(id));
  return { update, insert, remove };
}

/**
 * Where the strategy and the goals don't meet: choices that no active
 * annual goal serves, and active annual goals that serve no choice.
 */
export function strategyGaps<
  C extends { id: string; kind: ElementKind },
  G extends { id: string; level: string; choiceId: string | null },
>(elements: C[], goals: G[]) {
  const choices = elements.filter((e) => linkableKinds.includes(e.kind));
  const choiceIds = new Set(choices.map((c) => c.id));
  const annual = goals.filter((g) => g.level === "annual");
  const served = new Set(annual.map((g) => g.choiceId).filter(Boolean));
  return {
    unservedChoices: choices.filter((c) => !served.has(c.id)),
    goalsWithoutChoice:
      choices.length === 0 ? [] : annual.filter((g) => !g.choiceId || !choiceIds.has(g.choiceId)),
  };
}
