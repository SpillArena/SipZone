import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyRoomAction,
  AWAY_MS,
  createRoom,
  joinRoom,
  LOBBY_HOST_AWAY_MS,
  publicRoom,
  updatePresence,
  type Member,
  type Room,
} from "../shared/rooms.ts";
import { pyramidRow } from "../shared/bus.ts";

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const start = (players: number, random = seeded(7)) => {
  const room = createRoom("123A", "Spiller 0");
  for (let index = 1; index < players; index++)
    joinRoom(room, `Spiller ${index}`, "");
  const host = room.members[0];
  applyRoomAction(room, host, {
    action: "settings",
    game: "bus",
    category: "all",
    version: room.version,
  });
  applyRoomAction(
    room,
    host,
    { action: "start", version: room.version },
    0,
    random,
  );
  return room;
};
const bus = (
  room: Room,
  member: Member,
  input: Record<string, unknown>,
  random = seeded(3),
) =>
  applyRoomAction(
    room,
    member,
    { action: "bus", version: room.version, ...input },
    0,
    random,
  );
const at = (room: Room, seat: number) =>
  room.members.find((member) => member.id === room.bus!.players[seat].id)!;
const hostOf = (room: Room) =>
  room.members.find((member) => member.id === room.host)!;

/** Makes the one move the round is waiting for, as the player who must make it. */
function step(room: Room, random: () => number) {
  const state = room.bus!;
  const host = hostOf(room);
  const drink = state.pendingDrinks[0];
  if (drink)
    return bus(
      room,
      at(room, drink.player),
      { move: "confirm-drink", drinkId: drink.id },
      random,
    );
  if (state.phaseIntro) {
    const waiting = state.players.findIndex(
      (_, index) => !state.phaseIntro!.ready.includes(index),
    );
    return bus(room, at(room, waiting), {
      move: "ready-phase",
      introId: state.phaseIntro.id,
    });
  }
  if (state.phase === "deal") {
    const { player, question, stage } = state.deal;
    return stage === "guess"
      ? bus(room, at(room, player), {
          move: "deal-guess",
          guess: ["red", "higher", "inside", "♠"][question],
        })
      : bus(room, at(room, player), {
          move: "deal-award",
          recipient: state.players[(player + 1) % state.players.length].id,
        });
  }
  if (state.phase === "h") {
    if (state.table.stage === "covered")
      return bus(room, host, { move: "reveal-h" });
    // Lay one match when there is one, so some hands shrink and drinks are owed.
    const target = state.table.index;
    for (const [seat, hand] of state.hands.entries()) {
      const card = hand.find((held) => held.rank === state.h[target].rank);
      if (card)
        return bus(room, at(room, seat), {
          move: "play-card",
          ...card,
          hIndex: target,
          recipient: state.players[(seat + 1) % state.players.length].id,
        });
    }
    return bus(room, host, { move: "next-h" });
  }
  if (state.phase === "driver")
    return random() < 0.5
      ? bus(room, host, { move: "ride-together" })
      : bus(room, host, {
          move: "choose-driver",
          player: state.players[state.driverCandidates[0]].id,
        });
  const row = [...Array(15).keys()].filter(
    (index) => pyramidRow(index) === state.bus.row,
  );
  bus(
    room,
    at(room, state.drivers[0]),
    { move: "pick-pyramid", index: row[Math.floor(random() * row.length)] },
    random,
  );
}

/** Everything that points at a seat must point at a player who is still there. */
function assertSound(room: Room) {
  const state = room.bus!;
  const count = state.players.length;
  assert.equal(state.hands.length, count);
  assert.equal(state.guessHands.length, count);
  const seats = [
    state.deal.player,
    ...state.drivers,
    ...state.driverCandidates,
    ...(state.phaseIntro?.ready ?? []),
    ...state.pendingDrinks.flatMap((drink) => [drink.player, drink.from ?? 0]),
    ...state.dealResults.flatMap((r) => [r.player, r.recipient ?? 0]),
    ...room.busPlays.flatMap((play) => [play.player, play.recipient]),
  ];
  for (const seat of seats) assert.ok(seat >= 0 && seat < count);
  if (state.phaseIntro) assert.ok(state.phaseIntro.ready.length < count);
  if (state.phase === "bus") assert.ok(state.drivers.length > 0);
  for (const member of room.members) publicRoom(room, member.id);
}

test("whoever leaves, at any point of a round, the others can play it to the end", () => {
  const phases = new Set<string>();
  for (let seed = 1; seed <= 4; seed++)
    for (let leaver = 0; leaver < 4; leaver++)
      for (let moment = 0; ; moment++) {
        const random = seeded(seed * 97);
        const room = start(4, random);
        const gone = room.members[leaver];
        for (let i = 0; i < moment && room.bus!.phase !== "done"; i++)
          step(room, random);
        if (room.bus!.phase === "done") break;
        const before = room.bus!;
        const held = new Map(
          before.players.map((player, seat) => [player.id, before.hands[seat]]),
        );
        phases.add(
          `${before.phase}${before.phaseIntro ? " intro" : before.pendingDrinks.length ? " drink" : ""}`,
        );
        applyRoomAction(room, gone, { action: "leave" }, 0, random);
        assert.equal(room.phase, "playing");
        assert.equal(room.bus!.players.length, 3);
        room.bus!.players.forEach((player, seat) =>
          assert.deepEqual(room.bus!.hands[seat], held.get(player.id)),
        );
        assertSound(room);
        let moves = 0;
        while (room.bus!.phase !== "done") {
          step(room, random);
          assertSound(room);
          assert.ok(++moves < 2000, "the round never ends");
        }
      }
  assert.deepEqual([...phases].sort(), [
    "bus",
    "bus drink",
    "bus intro",
    "deal",
    "deal drink",
    "deal intro",
    "driver",
    "h",
    "h drink",
    "h intro",
  ]);
});

test("the round ends in the lobby when only one player is left", () => {
  const room = start(2);
  applyRoomAction(room, room.members[1], { action: "leave" });
  assert.equal(room.phase, "lobby");
  assert.equal(room.bus, null);
});

test("when the only rider leaves, the player with most cards left takes the bus", () => {
  const room = start(4);
  const state = room.bus!;
  Object.assign(state, { phase: "bus", phaseIntro: null, drivers: [0] });
  state.bus.stage = "pick";
  state.hands = [4, 1, 3, 2].map((count, seat) =>
    state.guessHands[seat].slice(0, count),
  );
  const next = state.players[2].id;
  applyRoomAction(room, room.members[0], { action: "leave" });
  assert.deepEqual(
    room.bus!.drivers.map((seat) => room.bus!.players[seat].id),
    [next],
  );
  assert.equal(room.bus!.bus.stage, "pick");
  assert.equal(room.bus!.phaseIntro?.phase, "bus");
  assert.deepEqual(room.bus!.phaseIntro?.ready, []);
});

test("a finished round keeps its result when somebody leaves", () => {
  const room = start(3);
  Object.assign(room.bus!, { phase: "done", endReason: "cleared", drivers: [2] });
  const result = structuredClone(room.bus);
  applyRoomAction(room, room.members[2], { action: "leave" });
  assert.deepEqual(room.bus, result);
  assert.equal(room.phase, "playing");
});

test("only the host can kick, never themselves, and a stale revision does not matter", () => {
  const room = start(3);
  const [host, emil, siri] = room.members;
  const kick = (by: Member, target: unknown) =>
    applyRoomAction(room, by, { action: "kick", target, version: 0 });
  assert.throws(() => kick(emil, siri.id), /Bare verten/);
  assert.throws(() => kick(host, host.id), /Forlat rom/);
  assert.throws(() => kick(host, "someone"), /ikke i rommet/);
  kick(host, emil.id);
  assert.deepEqual(room.members, [host, siri]);
  assert.equal(room.phase, "playing");
  assert.throws(() => kick(host, emil.id), /ikke i rommet/);
});

test("a disconnected player is removed only after holding up the round for a minute", () => {
  const room = start(3);
  const [host, emil, siri] = room.members;
  for (const member of [host, emil])
    bus(room, member, {
      move: "ready-phase",
      introId: room.bus!.phaseIntro!.id,
    });
  const online = new Set([host.id, emil.id]);
  assert.equal(updatePresence(room, online, 1000), "presence");
  const view = publicRoom(room, host.id);
  assert.deepEqual(view.waitingFor, [siri.id]);
  assert.equal(view.members[2].away, true);
  const version = room.version;
  assert.equal(updatePresence(room, online, 999 + AWAY_MS), "unchanged");
  assert.equal(updatePresence(room, online, 1000 + AWAY_MS), "room");
  assert.deepEqual(room.members, [host, emil]);
  assert.equal(room.version, version + 1);
  assert.equal(room.bus!.phaseIntro, null);
  assert.equal(room.phase, "playing");
});

test("coming back, or not being needed, keeps the seat", () => {
  const room = start(3);
  const [host, emil, siri] = room.members;
  const everyone = new Set(room.members.map((member) => member.id));
  const without = new Set([host.id, emil.id]);
  updatePresence(room, without, 0);
  updatePresence(room, everyone, AWAY_MS - 1);
  updatePresence(room, without, AWAY_MS);
  assert.equal(updatePresence(room, without, 2 * AWAY_MS - 1), "unchanged");
  updatePresence(room, everyone, 2 * AWAY_MS - 1);
  for (const member of [host, emil, siri])
    bus(room, member, {
      move: "ready-phase",
      introId: room.bus!.phaseIntro!.id,
    });
  // It is the host's turn: a locked phone elsewhere at the table is fine.
  updatePresence(room, without, 3 * AWAY_MS);
  assert.equal(updatePresence(room, without, 9 * AWAY_MS), "unchanged");
  assert.equal(room.members.length, 3);
});

test("nothing happens while every phone is away, and the clock starts again after", () => {
  const room = start(3);
  const nobody = new Set<string>();
  updatePresence(room, nobody, 0);
  assert.equal(updatePresence(room, nobody, 9 * AWAY_MS), "unchanged");
  const first = new Set([room.members[1].id]);
  assert.equal(updatePresence(room, first, 9 * AWAY_MS), "presence");
  assert.equal(room.members.length, 3);
  assert.equal(room.host, room.members[0].id);
});

test("an absent host hands the room to a connected player, later in the lobby", () => {
  const room = createRoom("123A", "Ada");
  const [host] = room.members;
  const emil = joinRoom(room, "Emil", "");
  const siri = joinRoom(room, "Siri", "");
  const online = new Set([siri.id]);
  updatePresence(room, online, 0);
  assert.equal(
    updatePresence(room, online, LOBBY_HOST_AWAY_MS - 1),
    "unchanged",
  );
  assert.equal(room.host, host.id);
  assert.equal(updatePresence(room, online, LOBBY_HOST_AWAY_MS), "room");
  assert.equal(room.host, siri.id);
  assert.ok(room.members.includes(host) && room.members.includes(emil));
});
