import { voteResults } from "./engine.ts";
import type { Card, Player } from "./engine.ts";
import type { Category } from "./catalog.ts";
import type { Prompt } from "./content.ts";
import {
  advanceRound,
  dropPlayer,
  isLiveGame,
  liveGame,
  liveView,
  passPotato,
  revealRound,
  spinWheel,
  startGame,
  submitAnswer,
} from "./live-games.ts";
import type { LiveGame, LiveView, Potato } from "./live-games.ts";
import type { BusState } from "./bus.ts";
import {
  busMove,
  busWaitingFor,
  dropBusPlayer,
  normalizeLiveBus,
  type BusPlay,
} from "./live-bus.ts";
import { dropTablePlayer, tableMove, type TableState } from "./live-table.ts";
/** A party code from the SpillArena lobby: four letters, and the room code of whatever game the party opens. */
export const PARTY_CODE = /^[ABCDEFGHJKMNPQRSTVWXYZ]{4}$/;
export const ROOM_CODE = /^(?:\d{3}[A-Z]|[ABCDEFGHJKMNPQRSTVWXYZ]{4})$/;
export const IDLE_MS = 10 * 60 * 1000;
export const ROOM_TTL = 24 * 60 * 60 * 1000;
/** How long a disconnected player may hold up the round before being removed. */
export const AWAY_MS = 60 * 1000;
/** In the lobby people switch apps to share the code, so the host gets longer. */
export const LOBBY_HOST_AWAY_MS = 3 * 60 * 1000;
export interface Member extends Player {
  account: string;
  token: string;
  ticket?: string;
  ticketExpires?: number;
  authExpires?: number;
  /** Set while none of this player's phones are connected. */
  away?: boolean;
}
export interface Room {
  code: string;
  host: string;
  members: Member[];
  version: number;
  expires: number;
  /** Last time anyone used the room over HTTP; with no socket open, a room idle for IDLE_MS is deleted. */
  activeAt?: number;
  /** Disconnected members the round waits for, and since when. */
  waits?: Record<string, number>;
  /** Since when the host has been gone while others were here. */
  hostAwaySince?: number;
  game: LiveGame;
  category: Category;
  phase: "lobby" | "playing";
  round: number;
  /** Shuffled prompts for the card games. */
  deck: Prompt[];
  cursor: number;
  /** Private answers this round, keyed by member id, in arrival order. */
  votes: Record<string, string>;
  revealed: boolean;
  /** Points for the quiz games, explosions for Hot Potato. */
  scores: Record<string, number>;
  /** Shuffled indexes into the puzzle or question list. */
  queue: number[];
  cards: Card[];
  /** The wheel's landing field this round. */
  pick: number | null;
  potato: Potato | null;
  /** H-en + Bussruta: the whole table, hands included. Never sent as is. */
  bus: BusState | null;
  /** Cards laid on revealed H targets since the host last advanced. */
  busPlays: BusPlay[];
  /** Spy, Werewolf, Bluff, Liar's dice or Two truths: their state. Never sent as is. */
  table: TableState | null;
}
export interface RoomView {
  code: string;
  host: string;
  members: (Player & { away?: boolean })[];
  /** Members the round cannot continue without right now. */
  waitingFor: string[];
  version: number;
  expires: number;
  you: string;
  game: LiveGame;
  category: Category;
  phase: "lobby" | "playing";
  round: number;
  prompt: Prompt | null;
  activePlayer: string | null;
  voted: number;
  hasVoted: boolean;
  revealed: boolean;
  results: ReturnType<typeof voteResults> | null;
  scores: Record<string, number>;
  live: LiveView | null;
}
export class RoomError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export function createRoom(
  code: string,
  account: string,
  now = Date.now(),
): Room {
  const member = {
    id: crypto.randomUUID(),
    name: account,
    account,
    token: crypto.randomUUID(),
  };
  return {
    code,
    host: member.id,
    members: [member],
    version: 0,
    expires: now + ROOM_TTL,
    activeAt: now,
    game: "most-likely",
    category: "all",
    phase: "lobby",
    round: 0,
    deck: [],
    cursor: 0,
    votes: {},
    revealed: false,
    scores: {},
    queue: [],
    cards: [],
    pick: null,
    potato: null,
    bus: null,
    busPlays: [],
    table: null,
  };
}
export function joinRoom(room: Room, account: string, token: string): Member {
  const existing = room.members.find((member) => member.account === account);
  if (existing) {
    if (existing.token !== token) {
      existing.token = crypto.randomUUID();
      delete existing.ticket;
    }
    return existing;
  }
  if (room.phase !== "lobby")
    throw new RoomError(
      "Spillet har startet. Be verten åpne lobbyen igjen.",
      409,
    );
  if (room.members.length >= 16) throw new RoomError("Rommet er fullt.", 409);
  const member = {
    id: crypto.randomUUID(),
    name: account,
    account,
    token: crypto.randomUUID(),
  };
  room.members.push(member);
  if (!room.host) room.host = member.id;
  return member;
}
export function applyRoomAction(
  room: Room,
  member: Member,
  input: Record<string, unknown>,
  now = Date.now(),
  random = Math.random,
): void {
  const action = input.action;
  if (action === "answer") submitAnswer(room, member.id, input);
  else if (action === "spin") spinWheel(room, member.id, random);
  else if (action === "pass") passPotato(room, member.id, input.target);
  else if (action === "bus") busMove(room, member, input, random);
  else if (action === "table") tableMove(room, member, input, random);
  else if (action === "vote") {
    if (
      room.phase !== "playing" ||
      room.game !== "most-likely" ||
      room.revealed ||
      input.round !== room.round
    )
      throw new RoomError("Avstemmingen er ikke åpen for denne runden.", 409);
    if (room.votes[member.id])
      throw new RoomError("Du har allerede stemt.", 409);
    if (
      typeof input.target !== "string" ||
      !room.members.some((player) => player.id === input.target)
    )
      throw new RoomError("Velg en spiller i rommet.");
    room.votes[member.id] = input.target;
  } else if (action === "leave") removeMember(room, member.id, random);
  else if (action === "kick") {
    // Names one player, so it stays valid when the room has moved on meanwhile.
    if (member.id !== room.host)
      throw new RoomError("Bare verten kan fjerne spillere.", 403);
    if (input.target === member.id)
      throw new RoomError("Bruk «Forlat rom» for å gå selv.");
    if (!room.members.some((player) => player.id === input.target))
      throw new RoomError("Spilleren er ikke i rommet lenger.", 409);
    removeMember(room, String(input.target), random);
  } else {
    const finishedBusLobby =
      action === "lobby" && room.game === "bus" && room.bus?.phase === "done";
    if (member.id !== room.host && !finishedBusLobby)
      throw new RoomError("Bare verten kan gjøre dette.", 403);
    if (input.version !== room.version)
      throw new RoomError("Rommet har endret seg. Prøv igjen.", 409);
    if (action === "settings") {
      if (room.phase !== "lobby")
        throw new RoomError("Åpne lobbyen før du endrer oppsettet.", 409);
      if (
        !isLiveGame(input.game) ||
        !["all", "vors", "hytta", "venner"].includes(String(input.category))
      )
        throw new RoomError("Ugyldig spilloppsett.");
      room.game = input.game;
      room.category = input.category as Category;
    } else if (action === "start") {
      if (room.phase !== "lobby")
        throw new RoomError("Spillet har allerede startet.", 409);
      const info = liveGame(room.game);
      const fewest = info?.min ?? 2;
      if (room.members.length < fewest)
        throw new RoomError(
          fewest === 2
            ? "Inviter minst én venn først."
            : `${info?.name} trenger minst ${fewest} spillere.`,
        );
      if (info && room.members.length > info.max)
        throw new RoomError(`${info.name} er for høyst ${info.max} spillere.`);
      startGame(room, now, random);
    } else if (action === "next") {
      if (room.phase !== "playing")
        throw new RoomError("Spillet har ikke startet.", 409);
      advanceRound(room, now, random);
    } else if (action === "reveal") {
      if (
        room.phase !== "playing" ||
        !liveGame(room.game)?.answers ||
        room.revealed
      )
        throw new RoomError("Ingen runde å vise.", 409);
      if (Object.keys(room.votes).length === 0)
        throw new RoomError("Vent på minst ett svar først.");
      revealRound(room);
    } else if (action === "lobby") {
      room.phase = "lobby";
      room.deck = [];
      room.cursor = 0;
      room.votes = {};
      room.revealed = false;
      room.scores = {};
      room.queue = [];
      room.cards = [];
      room.pick = null;
      room.potato = null;
      room.bus = null;
      room.busPlays = [];
      room.table = null;
    } else throw new RoomError("Ukjent handling.");
  }
  room.version++;
}
/** Takes a player out of the room; the others carry on where they were. */
function removeMember(room: Room, id: string, random = Math.random): void {
  room.members = room.members.filter((player) => player.id !== id);
  room.votes = Object.fromEntries(
    Object.entries(room.votes).filter(
      ([voter, target]) => voter !== id && target !== id,
    ),
  );
  if (room.host === id)
    room.host = (room.members.find((player) => !player.away) ?? room.members[0])
      ?.id ?? "";
  dropPlayer(room, id);
  dropBusPlayer(room, id, random);
  dropTablePlayer(room, id);
  if (room.members.length < 2) {
    room.phase = "lobby";
    room.votes = {};
    room.revealed = false;
    room.potato = null;
  }
}
function waitingFor(room: Room): string[] {
  if (room.phase !== "playing" || room.game !== "bus" || !room.bus) return [];
  const away = new Set(
    room.members.filter((member) => member.away).map((member) => member.id),
  );
  return busWaitingFor(room.bus, (id) => away.has(id));
}
/**
 * Compares the room with who is connected right now. Someone who is gone and
 * holds up the round is removed after AWAY_MS, and an absent host hands over
 * the room. Players the round is not waiting for keep their seat, so a locked
 * phone between turns costs nothing. While nobody is connected nothing happens.
 */
export function updatePresence(
  room: Room,
  online: ReadonlySet<string>,
  now = Date.now(),
  random = Math.random,
): "unchanged" | "presence" | "room" {
  let presence = false;
  for (const member of room.members) {
    const away = !online.has(member.id);
    if (away === Boolean(member.away)) continue;
    presence = true;
    if (away) member.away = true;
    else delete member.away;
  }
  if (!room.members.some((member) => !member.away)) {
    room.waits = {};
    delete room.hostAwaySince;
    return presence ? "presence" : "unchanged";
  }
  let changed = false;
  const host = room.members.find((member) => member.id === room.host);
  if (host?.away) {
    room.hostAwaySince ??= now;
    if (now >= hostDeadline(room)!) {
      room.host = room.members.find((member) => !member.away)!.id;
      changed = true;
    }
  }
  if (!host?.away || changed) delete room.hostAwaySince;
  const track = () => {
    const before = room.waits ?? {};
    const blocking = new Set(waitingFor(room));
    room.waits = Object.fromEntries(
      room.members
        .filter((member) => member.away && blocking.has(member.id))
        .map((member) => [member.id, before[member.id] ?? now]),
    );
  };
  track();
  for (const [id, since] of Object.entries(room.waits ?? {}))
    // An earlier removal in this loop may already have ended the round.
    if (now - since >= AWAY_MS && waitingFor(room).includes(id)) {
      removeMember(room, id, random);
      changed = true;
    }
  if (changed) {
    track();
    room.version++;
    return "room";
  }
  return presence ? "presence" : "unchanged";
}
const hostDeadline = (room: Room) =>
  room.hostAwaySince === undefined
    ? undefined
    : room.hostAwaySince +
      (room.phase === "lobby" ? LOBBY_HOST_AWAY_MS : AWAY_MS);
/** When updatePresence next has something to do on its own. */
export function presenceWake(room: Room): number {
  return Math.min(
    hostDeadline(room) ?? Infinity,
    ...Object.values(room.waits ?? {}).map((since) => since + AWAY_MS),
  );
}
/** Fills fields that rooms saved before a game was added do not have. */
export function normalizeRoom(room: Room): Room {
  room.scores ??= {};
  room.queue ??= [];
  room.cards ??= [];
  room.pick ??= null;
  room.potato ??= null;
  room.bus ??= null;
  if (room.bus) room.bus = normalizeLiveBus(room.bus);
  room.busPlays ??= [];
  room.table ??= null;
  return room;
}
export function publicRoom(room: Room, memberId: string): RoomView {
  const members = room.members.map(({ id, name }) => ({ id, name }));
  return {
    code: room.code,
    host: room.host,
    members: room.members.map(({ id, name, away }) => ({
      id,
      name,
      ...(away ? { away } : {}),
    })),
    waitingFor: waitingFor(room),
    version: room.version,
    expires: room.expires,
    you: memberId,
    game: room.game,
    category: room.category,
    phase: room.phase,
    round: room.round,
    prompt: room.phase === "playing" ? (room.deck[room.cursor] ?? null) : null,
    activePlayer:
      room.phase === "playing" && liveGame(room.game)?.turns
        ? (members[(room.round - 1) % members.length]?.id ?? null)
        : null,
    voted: Object.keys(room.votes).length,
    hasVoted: Boolean(room.votes[memberId]),
    revealed: room.revealed,
    results:
      room.revealed && room.game === "most-likely"
        ? voteResults(members, room.votes)
        : null,
    scores: room.scores,
    live: liveView(room, memberId),
  };
}
