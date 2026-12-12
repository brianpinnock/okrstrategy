// Fills an empty workspace with a fictional bike-repair business, so you can
// see every part of OKRStrategy with realistic data.
//
//   1. Sign up in the app with the address you want to use.
//   2. Stop the app if it uses the built-in database (only one process may open it).
//   3. npm run db:seed-demo -- you@example.com
//
// The demo goes into that person's first workspace, which must have no goals yet.
// The two extra people it adds cannot sign in.
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import * as s from "../src/db/schema.ts";
import { openDatabase } from "./db.mjs";

const email = process.argv[2];
if (!email) {
  console.error("Give the email address of an account to seed: npm run db:seed-demo -- you@example.com");
  process.exit(1);
}

const { db, kind, close } = await openDatabase();
const { migrate } = await import(kind === "postgres" ? "drizzle-orm/postgres-js/migrator" : "drizzle-orm/pglite/migrator");

/* ---------- Dates relative to today ---------- */

const DAY = 86_400_000;
const today = new Date();
const year = today.getFullYear();
const q = Math.floor(today.getMonth() / 3) + 1;
const quarter = `${year}-Q${q}`;
const quarterStart = new Date(year, (q - 1) * 3, 1);
const dateCode = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t - yearStart) / DAY + 1) / 7)).padStart(2, "0")}`;
}
/** Fridays from the start of the quarter up to today, oldest first. */
const fridays = [];
for (let d = new Date(quarterStart); d <= today; d = new Date(d.getTime() + DAY)) {
  if (d.getDay() === 5) fridays.push(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9));
}
/** Spreads a list of values over the most recent Fridays. */
const lastFridays = (n) => fridays.slice(-n);

try {
  await migrate(db, { migrationsFolder: "./drizzle" });

  const [me] = await db.select().from(s.user).where(eq(s.user.email, email));
  if (!me) throw new Error(`No account for ${email}. Sign up in the app first.`);

  let [membership] = await db.select().from(s.member).where(eq(s.member.userId, me.id));
  if (!membership) {
    const [w] = await db.insert(s.workspace).values({ name: "Brightwater Bikes" }).returning();
    [membership] = await db.insert(s.member).values({ workspaceId: w.id, userId: me.id, role: "owner" }).returning();
  }
  const workspaceId = membership.workspaceId;
  const existing = await db.select({ id: s.objective.id }).from(s.objective).where(eq(s.objective.workspaceId, workspaceId));
  if (existing.length > 0) throw new Error("That workspace already has goals. Seed an empty one.");

  await db.transaction(async (tx) => {
    await tx.update(s.workspace).set({ name: "Brightwater Bikes" }).where(eq(s.workspace.id, workspaceId));

    // Two colleagues so teams, owners and the workload view have something to show.
    const people = [
      { id: randomUUID(), name: "Ama Mensah", email: `ama.${randomUUID().slice(0, 8)}@example.test` },
      { id: randomUUID(), name: "Leo Novak", email: `leo.${randomUUID().slice(0, 8)}@example.test` },
    ];
    await tx.insert(s.user).values(people);
    await tx.insert(s.member).values(people.map((p) => ({ workspaceId, userId: p.id, role: "member" })));
    const [ama, leo] = people;
    const owner = (u) => ({ workspaceId, ownerId: u.id });

    /* Why */
    await tx.insert(s.identity).values({
      workspaceId,
      purpose: "Get more people riding bikes every day.",
      longTermGoal: "One in ten trips in our three cities made by bike.",
      longTermYear: year + 10,
      vividDescription:
        "Commuters drop their bike off on the way to work and pick it up fixed on the way home. Our workshops are the first place people think of when anything goes wrong.",
    });
    await tx.insert(s.coreValue).values(
      [
        ["Fix it right the first time", "We test-ride every repair before it goes back."],
        ["Say what we'll do, then do it", "We give a time for every job and call if it will slip."],
        ["Leave every rider better off", "We show people how to look after their bike, even when it costs us a repair."],
      ].map(([name, behaviours], position) => ({ ...owner(me), name, behaviours, position })),
    );

    /* Strategy */
    await tx.insert(s.strategy).values({
      workspaceId,
      diagnosis:
        "New-bike sales are flat and margins on them are thin. Repairs and rentals are growing, but the workshops are full and riders wait three days on average.",
      crux: "Workshop capacity, not demand, limits growth.",
      guidingPolicy: "Be the place riders trust to keep their bike on the road, and grow through service rather than new-bike sales.",
      aspiration: "The most trusted bike service in each city we work in.",
      economicEngine: "Profit per workshop hour",
      economicEngineWhy: "Every hour a mechanic works is our scarcest resource; making each one more profitable funds the next workshop.",
    });
    const elements = {};
    const element = async (kind, text, position) => {
      const [row] = await tx.insert(s.strategyElement).values({ ...owner(me), kind, text, position }).returning();
      elements[text] = row.id;
      return row.id;
    };
    await element("where_to_play", "Daily commuters in our three city-centre neighbourhoods", 0);
    await element("where_to_play", "E-bike owners whose bikes are out of warranty", 1);
    const sameDay = await element("how_to_win", "Same-day repairs for anything we can fix in under two hours", 0);
    const plan = await element("how_to_win", "A service plan that keeps a bike running for a fixed monthly price", 1);
    await element("capability", "Mechanics trained and certified on e-bike motors and batteries", 0);
    await element("management_system", "A daily workshop board showing every job, its promised time and who has it", 0);
    await element("coherent_action", "Launch the service plan", 0);
    await element("coherent_action", "Open a second workshop in the busiest neighbourhood", 1);
    for (const [i, text] of [
      "Fast repairs",
      "Riders tell friends",
      "More service-plan members",
      "Steady, booked workshop hours",
      "Money to hire and train mechanics",
    ].entries()) {
      await element("momentum_step", text, i);
    }

    /* Teams */
    const [workshop] = await tx
      .insert(s.team)
      .values({ workspaceId, name: "Workshop", purpose: "Fix bikes fast and right" })
      .returning();
    const [growth] = await tx
      .insert(s.team)
      .values({ workspaceId, name: "Growth", purpose: "Win and keep service-plan members" })
      .returning();
    await tx.insert(s.teamMember).values([
      { teamId: workshop.id, userId: ama.id, isLead: true },
      { teamId: growth.id, userId: leo.id, isLead: true },
      { teamId: growth.id, userId: me.id },
    ]);

    /* KPIs, with monthly or weekly readings */
    const kpi = async ({ owner: who = me, ...data }, readings) => {
      const [row] = await tx.insert(s.kpi).values({ ...owner(who), ...data }).returning();
      if (readings.length) {
        await tx.insert(s.kpiReading).values(
          readings.map(([readOn, value, note]) => ({ kpiId: row.id, authorId: me.id, readOn, value, note: note ?? null })),
        );
      }
      return row.id;
    };
    const monthsBack = (n) => {
      const out = [];
      for (let i = n - 1; i >= 0; i--) out.push(dateCode(new Date(year, today.getMonth() - i, 1)));
      return out;
    };
    const months = monthsBack(6);
    const zip = (dates, values, notes = {}) => dates.map((d, i) => [d, values[i], notes[i]]);
    const profitKpi = await kpi(
      { name: "Profit per workshop hour", unit: "$", direction: "up", target: 48, threshold: 40, frequency: "monthly", isEngine: true, position: 0, elementId: null, owner: ama, teamId: workshop.id },
      zip(months, [36, 38, 37, 41, 43, 44], { 3: "Price list updated" }),
    );
    const sameDayKpi = await kpi(
      { name: "Repairs finished the same day", unit: "%", direction: "up", target: 80, threshold: 60, frequency: "weekly", position: 1, elementId: sameDay, owner: ama, teamId: workshop.id },
      zip(lastFridays(8).map(dateCode), [52, 55, 58, 61, 60, 63, 59, 57], { 6: "Two mechanics off sick", 7: "Parts delay on e-bike motors" }),
    );
    const planKpi = await kpi(
      { name: "Service-plan members", unit: "members", direction: "up", target: 300, threshold: 150, frequency: "weekly", position: 2, elementId: plan, owner: leo, teamId: growth.id },
      zip(lastFridays(8).map(dateCode), [12, 30, 51, 74, 98, 121, 140, 163]),
    );
    await kpi(
      { name: "Bikes back within 30 days", unit: "%", direction: "down", target: 3, threshold: 6, frequency: "monthly", position: 3, owner: ama, teamId: workshop.id },
      zip(months, [7.5, 6.8, 6.1, 5.2, 4.4, 3.9]),
    );
    await kpi(
      { name: "Rider satisfaction (NPS)", direction: "up", target: 60, threshold: 40, frequency: "quarterly", position: 4 },
      [[dateCode(new Date(year, (q - 2) * 3, 15)), 38], [dateCode(new Date(year, (q - 1) * 3, 15)), 46]],
    );

    /* Goals: two for the year, three this quarter, a candidate and a "not doing" */
    const goal = async ({ owner: who = me, ...data }) => {
      const [row] = await tx
        .insert(s.objective)
        .values({ workspaceId, ownerId: who.id, status: "active", activatedAt: quarterStart, ...data })
        .returning();
      return row.id;
    };
    const serviceGoal = await goal({ level: "annual", period: String(year), title: "Make service the heart of the business", choiceId: plan, horizon: "emerging" });
    const capacityGoal = await goal({ level: "annual", period: String(year), title: "Run every workshop at full, profitable capacity", choiceId: sameDay, kpiId: profitKpi, horizon: "core" });

    const keyResults = async (objectiveId, krs) => {
      for (const kr of krs) {
        const history = kr.history;
        const [row] = await tx
          .insert(s.keyResult)
          .values({
            objectiveId,
            title: kr.title,
            startValue: kr.start,
            targetValue: kr.target,
            currentValue: history.length ? history[history.length - 1][0] : kr.start,
            unit: kr.unit,
          })
          .returning();
        const dates = lastFridays(history.length);
        if (history.length) {
          await tx.insert(s.checkIn).values(
            history.map(([value, confidence, note], i) => ({
              keyResultId: row.id,
              authorId: (kr.by ?? me).id,
              value,
              confidence,
              note: note ?? null,
              createdAt: dates[i],
              updatedAt: dates[i],
            })),
          );
        }
      }
    };

    const fast = await goal({ title: "Fix most bikes the same day", period: quarter, teamId: workshop.id, owner: ama, parentId: capacityGoal, kpiId: sameDayKpi, isTopPriority: true, horizon: "core" });
    await keyResults(fast, [
      { title: "Repairs finished the same day", start: 52, target: 80, unit: "%", by: ama, history: [[55, 8], [58, 8], [61, 7], [60, 7], [63, 6], [59, 5, "Two mechanics off sick"], [57, 4, "Parts delay on e-bike motors"]] },
      { title: "Average wait for a repair", start: 3, target: 1, unit: "days", by: ama, history: [[2.8, 7], [2.5, 7], [2.2, 7], [2, 7], [1.8, 7], [1.9, 6], [2.1, 5]] },
      { title: "Common parts in stock every morning", start: 70, target: 95, unit: "%", by: ama, history: [[74, 8], [80, 8], [85, 8], [88, 8], [90, 8], [89, 7], [86, 6, "Supplier switched couriers"]] },
    ]);

    const launch = await goal({ title: "Launch the service plan", period: quarter, teamId: growth.id, owner: leo, parentId: serviceGoal, kpiId: planKpi, kind: "stretch", isTopPriority: true, horizon: "emerging" });
    await keyResults(launch, [
      { title: "Service-plan members", start: 0, target: 300, unit: "members", by: leo, history: [[12, 6], [30, 6], [51, 7], [74, 7], [98, 8], [121, 8], [140, 8], [163, 8, "Referral offer is working"]] },
      { title: "Members who cancel in their first month", start: 10, target: 3, unit: "%", by: leo, history: [[9, 6], [7, 6], [6, 7], [5, 7], [4.5, 8]] },
    ]);

    // Left without a horizon, so there is one to tag. Its second key result has only two
    // check-ins, so it shows the "too few check-ins to forecast" state.
    const second = await goal({ title: "Open the second workshop", period: quarter, owner: me, parentId: capacityGoal, isTopPriority: true });
    await keyResults(second, [
      { title: "Fit-out complete", start: 0, target: 100, unit: "%", history: [[30, 8], [46, 8], [58, 7], [68, 7], [75, 7], [80, 7]] },
      { title: "Mechanics hired and trained", start: 0, target: 4, unit: "mechanics", history: [[1, 5], [2, 4, "Hard to find e-bike certified mechanics"]] },
    ]);

    await tx.insert(s.objective).values([
      {
        workspaceId,
        ownerId: leo.id,
        teamId: growth.id,
        title: "Offer fleet servicing to local delivery firms",
        period: `${q === 4 ? year + 1 : year}-Q${q === 4 ? 1 : q + 1}`,
        status: "candidate",
        horizon: "options",
        impact: 8,
        confidence: 6,
        effort: 5,
      },
      {
        workspaceId,
        ownerId: me.id,
        title: "Sell a Brightwater own-brand bike",
        period: quarter,
        status: "parked",
        parkedReason: "New-bike sales are where our margins are thinnest. Revisit once both workshops run at capacity.",
        parkedAt: quarterStart,
      },
    ]);

    /* A pre-mortem on the top priority, and one risk to the strategy as a whole */
    const [pm] = await tx
      .insert(s.premortem)
      .values({
        workspaceId,
        objectiveId: fast,
        createdById: ama.id,
        participants: "Ama and the workshop team",
        changes: "Order the common e-bike parts a month ahead, and cross-train a second mechanic on motors.",
        createdAt: new Date(quarterStart.getTime() + 3 * DAY),
      })
      .returning();
    const risk = (i, data) => ({
      workspaceId,
      objectiveId: fast,
      premortemId: pm.id,
      createdAt: new Date(quarterStart.getTime() + 3 * DAY + i),
      ...data,
    });
    await tx.insert(s.risk).values([
      risk(0, {
        title: "E-bike motor parts took two weeks to arrive",
        likelihood: 4,
        impact: 5,
        ownerId: ama.id,
        response: "reduce",
        mitigation: "Keep two weeks of the common motor parts in stock; second supplier agreed.",
        reviewOn: dateCode(new Date(today.getTime() + 7 * DAY)),
      }),
      risk(1, { title: "Only one mechanic could work on e-bike motors", likelihood: 3, impact: 4, ownerId: ama.id }),
      risk(2, { title: "Bookings spiked after the second workshop opened", likelihood: 2, impact: 3 }),
      risk(3, { title: "We counted finished jobs but not bikes kept overnight" }),
    ]);
    await tx.insert(s.risk).values({
      workspaceId,
      title: "A large chain opens a service centre in our neighbourhoods",
      detail: "It would undercut us on simple jobs and compete for mechanics.",
      likelihood: 2,
      impact: 4,
      ownerId: me.id,
      response: "accept",
      mitigation: "Watch the planning notices; our edge is same-day e-bike work, which chains rarely offer.",
    });

    /* Decision log */
    const ago = (days) => new Date(today.getTime() - days * DAY);
    const d = (number, data) => ({ id: randomUUID(), workspaceId, number, createdById: me.id, createdAt: data.decidedAt ?? today, ...data });
    const oneSupplier = d(1, {
      title: "Buy all parts from one wholesaler",
      context: "Ordering from four suppliers took hours each week and we kept missing bulk discounts.",
      options: "One wholesaler for everything\nKeep the four suppliers\nTwo suppliers: one for standard parts, one for e-bike parts",
      choice: "One wholesaler. The discount and the hours saved outweigh the risk of depending on them.",
      consequences: "About 8% cheaper parts and one order a week. If they slip, everything slips.",
      expected: "Parts costs down 8% and no more than one late delivery a month",
      confidence: 7,
      reversibility: "two_way",
      status: "superseded",
      deciderId: ama.id,
      decidedAt: ago(150),
      reviewOn: dateCode(ago(30)),
      reviewedAt: ago(20),
      reviewQuality: "good",
      reviewOutcome: "poor",
      reviewNotes: "Sound call with what we knew. Nobody expected their courier change; e-bike motor parts went to two-week waits.",
    });
    await tx.insert(s.decision).values([
      oneSupplier,
      d(2, {
        title: "Open the second workshop in Riverside",
        context: "The first workshop is booked three weeks out and regulars are going elsewhere. We can afford one new site this year.",
        options: "Riverside: bigger, on two commuter routes, higher rent\nOld town: cheaper, less passing trade\nExtend the current workshop's hours instead",
        choice: "Riverside. Commuters are our where-to-play, and both routes pass the door.",
        consequences: "Rent is 30% higher than the old town. We need two more mechanics before it opens.",
        expected: "40 repairs a week within three months of opening",
        confidence: 6,
        reversibility: "one_way",
        dissent: "Leo preferred the old town for its lower rent while the service plan is still young.",
        status: "decided",
        deciderId: me.id,
        objectiveId: second,
        decidedAt: ago(70),
        reviewOn: dateCode(new Date(today.getTime() + 90 * DAY)),
      }),
      d(3, {
        title: "Order e-bike motor parts a month ahead from a second supplier",
        context: "Since the wholesaler changed couriers, motor parts take two weeks, and same-day repairs fell below 60%.",
        options: "Second supplier for e-bike parts, ordered a month ahead\nPay the wholesaler for express delivery\nStay as we are",
        choice: "A second supplier for e-bike parts, ordered a month ahead. Express delivery costs more than the stock we'd hold.",
        consequences: "About $1,200 more stock on the shelves. Two orders a week again.",
        expected: "Motor parts on the shelf for 95% of jobs",
        confidence: 8,
        reversibility: "two_way",
        status: "decided",
        deciderId: ama.id,
        objectiveId: fast,
        supersedesId: oneSupplier.id,
        decidedAt: ago(10),
        reviewOn: dateCode(ago(1)),
      }),
      d(4, {
        title: "Charge a $15 deposit for e-bike diagnostics",
        context: "One in five diagnostic bookings doesn't turn up, and each one blocks a mechanic for an hour.",
        options: "$15 deposit, taken off the repair\nReminder texts only\nNo change",
        choice: "",
        reversibility: "two_way",
        status: "proposed",
        deciderId: ama.id,
        objectiveId: fast,
        createdAt: ago(2),
      }),
    ]);

    /* Assumptions: what would have to be true, with one tripwire already gone off */
    await tx.insert(s.assumption).values([
      {
        workspaceId,
        createdById: me.id,
        statement: "We can finish most repairs within two hours with the mechanics we have",
        why: "Same-day repair is how we win. If we can't do it at today's staffing, the choice needs more people or a narrower promise.",
        elementId: sameDay,
        ownerId: ama.id,
        testPlan: "Track same-day repairs weekly; time every job on the workshop board for a month.",
        confidence: "holding",
        kpiId: sameDayKpi,
        tripwireValue: 60,
        tripwireWhen: "below",
        reviewOn: dateCode(new Date(today.getTime() + 21 * DAY)),
        createdAt: ago(60),
      },
      {
        workspaceId,
        createdById: me.id,
        statement: "Commuters will pay a fixed monthly price to keep their bike running",
        why: "The service plan is half of how we win, and it funds the second workshop.",
        elementId: plan,
        ownerId: leo.id,
        testPlan: "Sign up the first 150 members at full price, with no launch discount.",
        confidence: "holding",
        kpiId: planKpi,
        tripwireValue: 150,
        tripwireWhen: "below",
        reviewOn: dateCode(new Date(today.getTime() + 45 * DAY)),
        createdAt: ago(55),
      },
      {
        workspaceId,
        createdById: me.id,
        statement: "We can hire e-bike certified mechanics fast enough to staff the second workshop",
        why: "Without them the second workshop opens short-handed and same-day repairs fall in both.",
        objectiveId: second,
        ownerId: me.id,
        testPlan: "Advertise two roles now and count qualified applicants within three weeks.",
        confidence: "shaky",
        reviewOn: dateCode(ago(1)),
        createdAt: ago(40),
      },
      {
        workspaceId,
        createdById: me.id,
        statement: "Riders who use us once will tell their friends",
        why: "Word of mouth is the second step of the momentum loop; paid ads would eat the margin.",
        ownerId: leo.id,
        testPlan: "Ask every new plan member how they heard of us.",
        confidence: "holding",
        status: "confirmed",
        resolutionNote: "One in four new plan members came through a referral, and NPS rose from 38 to 46.",
        resolvedAt: ago(5),
        createdAt: ago(80),
      },
    ]);

    /* This week, and last week's commitments for the weekly meeting */
    const week = isoWeek(today);
    const lastWeek = isoWeek(new Date(today.getTime() - 7 * DAY));
    const twoWeeksAgo = isoWeek(new Date(today.getTime() - 14 * DAY));
    await tx.insert(s.action).values([
      { ...owner(me), week, text: "Sign the lease for the second workshop", done: true, doneAt: today, position: 0 },
      { ...owner(me), week, text: "Interview two e-bike mechanics", position: 1, carriedOver: 1 },
      { ...owner(me), week, text: "Agree the opening date with the landlord", position: 2 },
      { ...owner(me), week: lastWeek, text: "Get three quotes for the workshop fit-out", done: true, doneAt: ago(5), position: 0 },
      { ...owner(me), week: lastWeek, text: "Post the e-bike mechanic job ad", done: true, doneAt: ago(6), position: 1 },
      { ...owner(ama), week: lastWeek, text: "Set up the second parts supplier", done: true, doneAt: ago(4), position: 0 },
      { ...owner(ama), week: lastWeek, text: "Cross-train Sam on e-bike motors", position: 1, carriedOver: 1 },
      { ...owner(leo), week: lastWeek, text: "Launch the referral offer email", done: true, doneAt: ago(5), position: 0 },
      { ...owner(leo), week: lastWeek, text: "Call ten members who cancelled", position: 1 },
      { ...owner(ama), week, text: "Count the e-bike parts on the shelf every morning", position: 0 },
    ]);

    /* Issues, and last week's meeting for the Workshop team */
    const [pastMeeting] = await tx
      .insert(s.meeting)
      .values({
        workspaceId,
        teamId: workshop.id,
        week: lastWeek,
        heldAt: ago(7),
        attendees: "Ama, Sam, Jo",
        notes: "Same-day repairs slipped again because of motor parts. Ama to set up the second supplier this week.",
        createdById: ama.id,
      })
      .returning();
    await tx.insert(s.meeting).values({
      workspaceId,
      teamId: workshop.id,
      week: twoWeeksAgo,
      heldAt: ago(14),
      attendees: "Ama, Sam",
      notes: "Two mechanics off sick. Moved diagnostics to the afternoons.",
      createdById: ama.id,
    });
    const sameDayKr = (await tx.select().from(s.keyResult).where(eq(s.keyResult.objectiveId, fast))).find(
      (kr) => kr.title === "Repairs finished the same day",
    );
    await tx.insert(s.issue).values([
      {
        workspaceId,
        teamId: workshop.id,
        title: "Motor parts keep arriving late",
        detail: "Since the courier change, motor parts take up to two weeks.",
        keyResultId: sameDayKr?.id ?? null,
        raisedById: ama.id,
        ownerId: ama.id,
        rank: 0,
      },
      {
        workspaceId,
        teamId: workshop.id,
        title: "Only one mechanic can work on e-bike motors",
        raisedById: ama.id,
        rank: 1,
      },
      {
        workspaceId,
        teamId: growth.id,
        title: "Members who cancel say the plan is hard to use",
        raisedById: leo.id,
        ownerId: leo.id,
        kpiId: planKpi,
        rank: 0,
      },
      {
        workspaceId,
        teamId: workshop.id,
        title: "Diagnostic no-shows block a mechanic for an hour",
        status: "solved",
        resolution: "Propose a $15 deposit for e-bike diagnostics; Ama to write up the decision.",
        solvedAt: ago(7),
        meetingId: pastMeeting.id,
        raisedById: ama.id,
        ownerId: ama.id,
        rank: 0,
      },
    ]);

    /* Strategy history: last quarter's plan and how it ended, and the plan for this quarter */
    const prevQuarter = q === 1 ? `${year - 1}-Q4` : `${year}-Q${q - 1}`;
    const prevStart = new Date(q === 1 ? year - 1 : year, q === 1 ? 9 : (q - 2) * 3, 1);
    const prevEnd = new Date(quarterStart.getTime() - DAY + 17 * 3_600_000);
    const lastQuarterGoal = async ({ owner: who = me, krs, ...data }) => {
      const [row] = await tx
        .insert(s.objective)
        .values({ workspaceId, ownerId: who.id, period: prevQuarter, activatedAt: prevStart, ...data })
        .returning();
      if (krs.length) {
        await tx.insert(s.keyResult).values(
          krs.map(([title, startValue, targetValue, currentValue, unit], i) => ({
            objectiveId: row.id,
            title,
            startValue,
            targetValue,
            currentValue,
            unit,
            createdAt: new Date(prevStart.getTime() + i),
          })),
        );
      }
      return row.id;
    };
    const closed = { status: "closed", closedAt: prevEnd };
    const waitGoal = await lastQuarterGoal({
      ...closed,
      title: "Cut the wait for a repair to two days",
      owner: ama,
      teamId: workshop.id,
      horizon: "core",
      finalScore: 0.6,
      reviewWhatHappened: "The average wait fell from 3.5 to 2.4 days. Same-day repairs reached 52%, short of the 60% we promised.",
      reviewWhy: "E-bike motor parts took two weeks to arrive for most of the quarter, and one mechanic was off for a month.",
      reviewNextTime: "Order the common motor parts a month ahead and train a second mechanic on motors.",
      krs: [
        ["Average wait for a repair", 3.5, 2, 2.4, "days"],
        // Lowered from 60% halfway through the quarter.
        ["Repairs finished the same day", 45, 55, 52, "%"],
      ],
    });
    const pilotGoal = await lastQuarterGoal({
      ...closed,
      title: "Design and test the service plan",
      owner: leo,
      teamId: growth.id,
      kind: "stretch",
      horizon: "emerging",
      finalScore: 0.8,
      reviewWhatHappened: "34 riders tried the pilot and 55% said they would pay the full price.",
      reviewWhy: "Pilot riders brought friends, so we had more testers than planned.",
      reviewNextTime: "Launch at full price with no discount, and lean on referrals.",
      krs: [
        ["Riders who tried the pilot", 0, 30, 34, "riders"],
        ["Pilot riders who would pay full price", 0, 60, 55, "%"],
      ],
    });
    const managerGoal = await lastQuarterGoal({
      title: "Hire a workshop manager",
      status: "parked",
      parkedReason: "Ama stepped up to lead the workshop, so we will hire mechanics instead.",
      parkedAt: new Date(prevStart.getTime() + 40 * DAY),
      krs: [["Workshop manager hired", 0, 1, 0, null]],
    });
    const wholesalerGoal = await lastQuarterGoal({
      ...closed,
      title: "Move to one parts wholesaler",
      owner: ama,
      teamId: workshop.id,
      horizon: "core",
      addedReason: "Ordering from four suppliers was eating hours every week.",
      finalScore: 1,
      reviewWhatHappened: "Done in five weeks. Parts are about 8% cheaper and we place one order a week.",
      krs: [["Parts ordered through one wholesaler", 0, 100, 100, "%"]],
    });

    // Snapshots are written out by hand here, in the shape src/lib/strategy-history.ts reads.
    const names = { [me.id]: me.name, [ama.id]: ama.name, [leo.id]: leo.name };
    const teamNames = { [workshop.id]: workshop.name, [growth.id]: growth.name };
    const goalRows = await tx.select().from(s.objective).where(eq(s.objective.workspaceId, workspaceId));
    const krRows = await tx.select().from(s.keyResult);
    const snapGoal = (id, over = {}, krOver = {}) => {
      const o = goalRows.find((g) => g.id === id);
      return {
        id: o.id,
        title: o.title,
        level: o.level,
        period: o.period,
        status: o.status,
        kind: o.kind,
        horizon: o.horizon,
        owner: names[o.ownerId] ?? null,
        team: o.teamId ? teamNames[o.teamId] : null,
        parentId: o.parentId,
        choiceId: o.choiceId,
        isTopPriority: o.isTopPriority,
        finalScore: o.finalScore,
        reviewWhatHappened: o.reviewWhatHappened,
        reviewWhy: o.reviewWhy,
        reviewNextTime: o.reviewNextTime,
        keyResults: krRows
          .filter((k) => k.objectiveId === o.id)
          .sort((a, b) => a.createdAt - b.createdAt)
          .map((k) => ({
            id: k.id,
            title: k.title,
            startValue: k.startValue,
            targetValue: k.targetValue,
            currentValue: k.currentValue,
            unit: k.unit,
            ...krOver[k.title],
          })),
        ...over,
      };
    };
    const asPlanned = { status: "active", finalScore: null, reviewWhatHappened: null, reviewWhy: null, reviewNextTime: null };
    const startedAt = (id) =>
      Object.fromEntries(krRows.filter((k) => k.objectiveId === id).map((k) => [k.title, { currentValue: k.startValue }]));
    const valuesNow = (await tx.select().from(s.coreValue).where(eq(s.coreValue.workspaceId, workspaceId)))
      .sort((a, b) => a.position - b.position)
      .map((v) => ({ name: v.name, behaviours: v.behaviours }));
    const [strategyNow] = await tx.select().from(s.strategy).where(eq(s.strategy.workspaceId, workspaceId));
    const elementsNow = (await tx.select().from(s.strategyElement).where(eq(s.strategyElement.workspaceId, workspaceId)))
      .sort((a, b) => a.position - b.position)
      .map((e) => ({ id: e.id, kind: e.kind, text: e.text }));
    const identityNow = {
      purpose: "Get more people riding bikes every day.",
      longTermGoal: "One in ten trips in our three cities made by bike.",
      longTermYear: year + 10,
      vividDescription:
        "Commuters drop their bike off on the way to work and pick it up fixed on the way home. Our workshops are the first place people think of when anything goes wrong.",
    };
    const strategyFields = (over = {}) => ({
      diagnosis: strategyNow.diagnosis,
      crux: strategyNow.crux,
      guidingPolicy: strategyNow.guidingPolicy,
      aspiration: strategyNow.aspiration,
      economicEngine: strategyNow.economicEngine,
      economicEngineWhy: strategyNow.economicEngineWhy,
      ...over,
    });
    const mix = { core: 70, emerging: 20, options: 10 };
    const prevYear = prevQuarter.slice(0, 4);
    const annualThen = prevYear === String(year) ? [serviceGoal, capacityGoal] : [];
    const snapshot = (periods, data) => JSON.stringify({ version: 1, periods, identity: identityNow, values: valuesNow, horizonTarget: mix, notDoing: [], ...data });
    const notDoingItem = (id) => {
      const o = goalRows.find((g) => g.id === id);
      return { id: o.id, title: o.title, period: o.period, reason: o.parkedReason };
    };
    const lastPeriods = prevYear === prevQuarter ? [prevQuarter] : [prevYear, prevQuarter];
    const byKind = (...kinds) => elementsNow.filter((e) => kinds.includes(e.kind));

    await tx.insert(s.strategySnapshot).values([
      {
        workspaceId,
        label: `Plan for ${prevQuarter}`,
        note: "Agreed at the quarterly planning day.",
        kind: "manual",
        createdById: me.id,
        createdAt: new Date(prevStart.getTime() + 2 * DAY + 10 * 3_600_000),
        content: snapshot(lastPeriods, {
          values: valuesNow.slice(0, 2),
          strategy: strategyFields({
            diagnosis: "New-bike sales are flat and margins on them are thin. Riders wait three days on average for a repair.",
            guidingPolicy: "Grow through repairs and service rather than new-bike sales.",
          }),
          elements: [
            ...byKind("where_to_play").slice(0, 1),
            { id: randomUUID(), kind: "where_to_play", text: "Families buying their first bike" },
            ...byKind("how_to_win").slice(0, 1),
            ...byKind("capability"),
            { id: randomUUID(), kind: "coherent_action", text: "Hire a workshop manager" },
            ...byKind("coherent_action").slice(1),
            ...byKind("momentum_step"),
          ],
          objectives: [
            ...annualThen.map((id) => snapGoal(id)),
            snapGoal(waitGoal, asPlanned, {
              "Average wait for a repair": { currentValue: 3.5 },
              "Repairs finished the same day": { targetValue: 60, currentValue: 45 },
            }),
            snapGoal(pilotGoal, asPlanned, startedAt(pilotGoal)),
            snapGoal(managerGoal, asPlanned, startedAt(managerGoal)),
          ],
        }),
      },
      {
        workspaceId,
        label: `End of ${prevQuarter}`,
        note: "Saved automatically when the last objective of the period was closed.",
        kind: "period_close",
        period: prevQuarter,
        createdById: ama.id,
        createdAt: prevEnd,
        content: snapshot(lastPeriods, {
          strategy: strategyFields(),
          elements: elementsNow,
          notDoing: [notDoingItem(managerGoal)],
          objectives: [...annualThen.map((id) => snapGoal(id)), snapGoal(waitGoal), snapGoal(pilotGoal), snapGoal(wholesalerGoal)],
        }),
      },
      {
        workspaceId,
        label: `Plan for ${quarter}`,
        note: "Set at the planning day. The second workshop is the big bet.",
        kind: "manual",
        createdById: me.id,
        createdAt: new Date(quarterStart.getTime() + 3 * DAY + 11 * 3_600_000),
        content: snapshot([String(year), quarter], {
          strategy: strategyFields({ crux: "Workshop capacity limits growth." }),
          elements: elementsNow,
          notDoing: [notDoingItem(managerGoal)],
          objectives: [
            snapGoal(serviceGoal),
            snapGoal(capacityGoal),
            snapGoal(fast, {}, startedAt(fast)),
            snapGoal(launch, {}, { ...startedAt(launch), "Service-plan members": { targetValue: 250, currentValue: 0 } }),
            snapGoal(second, { owner: leo.name }, startedAt(second)),
          ],
        }),
      },
    ]);
  });

  console.log(`Seeded the Brightwater Bikes demo into ${email}'s workspace.`);
} finally {
  await close();
}
