import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Check, Copy, UserMinus, Wifi, WifiOff } from "lucide-react";
import { useI18n } from "../../i18n";
import type { RoomView } from "../../../shared/rooms";
import {
  availableLiveGames,
  liveGame,
  type LiveGame,
} from "../../../shared/live-catalog";
import { LiveError, roomRequest } from "./api";
import type { Access } from "./api";
import { TurnBanner } from "../../games/GameControls";
import { LiveBoard } from "./LiveBoard";
import { Avatar, PlayerChip } from "./PlayerChip";
import { Dialog } from "../../ui/Dialog";

const scene = (room: RoomView) => {
  const bus = room.live?.kind === "bus" ? room.live : null;
  return `${room.code}:${room.phase}:${bus?.phase ?? room.game}:${bus?.phaseIntro?.id ?? "play"}`;
};

export function ConnectedRoom({
  access,
  game,
  onLeave,
}: {
  access: Access;
  /** Set the lobby to this game once, when the host opens a fresh room. */
  game?: LiveGame;
  onLeave: () => void;
}) {
  const { t } = useI18n();
  const [room, setRoom] = useState<RoomView | null>(access.room ?? null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [kicking, setKicking] = useState<string | null>(null);
  const alive = useRef(true);
  const lock = useRef(false);
  const leaving = useRef(false);
  const latestRoom = useRef<RoomView | null>(access.room ?? null);
  const transition = useRef<ViewTransition | null>(null);
  const sceneWaiting = useRef(false);
  const updateRoom = useCallback((incoming: RoomView) => {
    const current = latestRoom.current;
    if (current?.code === incoming.code && incoming.version < current.version)
      return;
    // Every move arrives twice, as the answer to the request and over the socket.
    if (current && JSON.stringify(current) === JSON.stringify(incoming)) return;
    latestRoom.current = incoming;
    // The browser is still taking its picture of the old scene. Drawing now would put the new
    // scene in that picture; the waiting change shows the latest room anyway.
    if (sceneWaiting.current) return;
    // Only scene changes use snapshots; turns and cards remain immediately interactive.
    if (
      !current ||
      scene(current) === scene(incoming) ||
      document.hidden ||
      !document.startViewTransition ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setRoom(incoming);
      return;
    }
    transition.current?.skipTransition();
    sceneWaiting.current = true;
    const next = document.startViewTransition(() => {
      sceneWaiting.current = false;
      if (alive.current) flushSync(() => setRoom(latestRoom.current));
    });
    transition.current = next;
    void next.finished
      .catch(() => {})
      .then(() => {
        if (transition.current === next) transition.current = null;
      });
  }, []);
  useEffect(() => () => transition.current?.skipTransition(), []);
  useEffect(() => {
    alive.current = true;
    let disposed = false;
    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    let failures = 0;
    // Opening or joining already returned the room. Reconnecting asks for it again.
    let fetched = Boolean(access.room);
    // Take the board away too: an open drink dialog would block the way out.
    const ended = (message: string) => {
      transition.current?.skipTransition();
      latestRoom.current = null;
      setRoom(null);
      setError(message);
    };
    const connect = async () => {
      try {
        if (!fetched) {
          const view = await roomRequest(
            access.code,
            access.token,
            undefined,
            controller.signal,
          );
          if (disposed) return;
          updateRoom(view);
        }
        fetched = false;
        const { ticket } = await roomRequest<{ ticket: string }>(
          access.code,
          access.token,
          { action: "ticket" },
          controller.signal,
        );
        if (disposed) return;
        const url = new URL(
          `${import.meta.env.BASE_URL}api/rooms/${access.code}/socket`,
          location.origin,
        );
        url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
        url.searchParams.set("ticket", ticket);
        socket = new WebSocket(url);
        socket.onopen = () => {
          if (!disposed) {
            failures = 0;
            setConnected(true);
            setError("");
          }
        };
        socket.onmessage = (event) => {
          if (event.data === "pong" || disposed) return;
          try {
            updateRoom(JSON.parse(event.data) as RoomView);
          } catch {
            socket?.close();
          }
        };
        socket.onclose = (event) => {
          if (disposed || leaving.current) return;
          setConnected(false);
          if ([4001, 4003, 4004].includes(event.code)) {
            ended(
              event.code === 4004
                ? "Rommet har utløpt."
                : event.code === 4003
                  ? "Du er ikke lenger med i rommet. Bli med igjen når gjengen er i lobbyen."
                  : "Romtilgangen er utløpt. Bli med igjen.",
            );
            return;
          }
          retry = setTimeout(
            () => void connect(),
            Math.min(1000 * 2 ** failures++, 10_000),
          );
        };
        socket.onerror = () => socket?.close();
      } catch (caught) {
        if (disposed) return;
        setConnected(false);
        const message =
          caught instanceof Error ? caught.message : "Forbindelsen ble brutt.";
        if (
          caught instanceof LiveError &&
          [401, 404, 410].includes(caught.status)
        ) {
          ended(message);
          return;
        }
        setError(message);
        retry = setTimeout(
          () => void connect(),
          Math.min(1000 * 2 ** failures++, 10_000),
        );
      }
    };
    void connect();
    const heartbeat = setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) socket.send("ping");
    }, 20_000);
    return () => {
      disposed = true;
      alive.current = false;
      controller.abort();
      clearTimeout(retry);
      clearInterval(heartbeat);
      socket?.close();
    };
  }, [access, updateRoom]);
  const action = async (input: Record<string, unknown>) => {
    if (lock.current || !room) return false;
    lock.current = true;
    leaving.current = input.action === "leave";
    setBusy(true);
    setError("");
    try {
      const view = await roomRequest(access.code, access.token, {
        version: room.version,
        round: room.round,
        ...input,
      });
      if (!alive.current) return false;
      if (input.action === "leave") onLeave();
      else updateRoom(view);
      return true;
    } catch (caught) {
      if (!alive.current) return false;
      leaving.current = false;
      setError(caught instanceof Error ? caught.message : "Prøv igjen.");
      try {
        updateRoom(await roomRequest(access.code, access.token));
      } catch {
        /* Keep the previous view while reconnecting. */
      }
      return false;
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  };
  // a room opened from a Live game's own tile starts on that game
  const preset = useRef(game);
  useEffect(() => {
    const wanted = preset.current;
    if (
      !wanted ||
      !room ||
      !connected ||
      lock.current ||
      room.you !== room.host ||
      room.phase !== "lobby"
    )
      return;
    preset.current = undefined;
    if (room.game !== wanted)
      void action({
        action: "settings",
        game: wanted,
        category: room.category,
      });
  });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `${location.origin}${import.meta.env.BASE_URL}#/live/${access.code}`,
      );
      setCopied(true);
    } catch {
      setError("Kunne ikke kopiere. Del romkoden som vises på skjermen.");
    }
  };
  const host = room?.you === room?.host;
  const info = room ? liveGame(room.game) : undefined;
  const cards = Boolean(room?.prompt);
  const kickTarget =
    host && room?.members.find((member) => member.id === kicking);
  // Someone who left matters to the table only when the round needs them.
  const missing =
    room?.phase === "playing"
      ? room.members.filter(
          (member) =>
            member.away &&
            (member.id === room.host || room.waitingFor.includes(member.id)),
        )
      : [];
  const compactDeal =
    room?.live?.kind === "bus" &&
    room.live.phase === "deal" &&
    !room.live.phaseIntro;
  return (
    <section
      className={`live-page arena-container page-narrow live-${room?.phase ?? "connecting"}${compactDeal ? " live-bus-deal" : ""}`}
    >
      <div className="play-top">
        <button
          className="back-link"
          onClick={() => {
            if (room && connected) void action({ action: "leave" });
            else onLeave();
          }}
        >
          {t("Forlat rom", "Leave room")}
        </button>
        <span className="connection-status">
          {connected ? <Wifi size={15} /> : <WifiOff size={15} />}
          {connected
            ? t("Tilkoblet", "Connected")
            : t("Kobler til …", "Connecting …")}
        </span>
      </div>
      <div className="room-heading">
        <div>
          <p className="eyebrow">SipZone Live / {t("Romkode", "Room code")}</p>
          <h1 className="room-code">{access.code}</h1>
        </div>
        <button className="button secondary" onClick={() => void copy()}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? t("Kopiert", "Copied") : t("Del rommet", "Share room")}
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!room && !error && <p role="status">{t("Henter rommet …", "Loading room …")}</p>}
      {room && (
        <>
          <details className="room-roster" open={room.phase === "lobby"}>
            <summary>
              {compactDeal && (
                <span className="bus-room-code">Rom {access.code} · </span>
              )}
              {t("Gjengen", "Players")} <span>{room.members.length} / 16</span>
            </summary>
            <ul className="room-members">
              {room.members.map((member) => (
                <li
                  key={member.id}
                  className={`${member.id === room.you ? "is-you" : ""}${member.away ? " is-away" : ""}`}
                >
                  <PlayerChip name={member.name}>
                    {(member.id === room.host || member.id === room.you) && (
                      <small>
                        {member.id === room.host && `♛ ${t("Vert", "Host")}`}
                        {member.id === room.host &&
                          member.id === room.you &&
                          " · "}
                        {member.id === room.you && t("Deg", "You")}
                      </small>
                    )}
                    {member.away && (
                      <small className="room-member-away">
                        {t("Frakoblet", "Offline")}
                      </small>
                    )}
                  </PlayerChip>
                  {host && member.id !== room.you && (
                    <button
                      type="button"
                      className="room-kick"
                      disabled={busy || !connected}
                      aria-label={t(
                        `Fjern ${member.name}`,
                        `Remove ${member.name}`,
                      )}
                      onClick={() => setKicking(member.id)}
                    >
                      <UserMinus size={14} aria-hidden="true" />
                      {t("Fjern", "Remove")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {compactDeal && (
              <button
                className="button secondary bus-room-share"
                onClick={() => void copy()}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied
                  ? t("Kopiert", "Copied")
                  : t("Del rommet", "Share room")}
              </button>
            )}
          </details>
          {missing.map((member) => (
            <div key={member.id} className="room-missing" role="status">
              <p>
                <strong>
                  {t(
                    `${member.name} er frakoblet.`,
                    `${member.name} is offline.`,
                  )}
                </strong>{" "}
                {room.waitingFor.includes(member.id)
                  ? t(
                      "Spillet går videre uten spilleren etter ett minutt.",
                      "The game goes on without them after a minute.",
                    )
                  : t(
                      "En annen blir vert etter ett minutt.",
                      "Someone else becomes host after a minute.",
                    )}
              </p>
              {host && (
                <button
                  className="button secondary"
                  disabled={busy || !connected}
                  onClick={() =>
                    void action({ action: "kick", target: member.id })
                  }
                >
                  {t("Gå videre nå", "Go on now")}
                </button>
              )}
            </div>
          ))}
          {kickTarget && (
            <Dialog
              title={t(
                `Fjerne ${kickTarget.name}?`,
                `Remove ${kickTarget.name}?`,
              )}
              onClose={() => setKicking(null)}
            >
              <p>
                {room.phase === "lobby"
                  ? t(
                      "Spilleren kan bli med igjen med romkoden.",
                      "They can join again with the room code.",
                    )
                  : room.members.length <= (info?.min ?? 2)
                    ? t(
                        "Dere blir for få til å fortsette, så runden avsluttes og dere går til lobbyen.",
                        "Too few players remain, so the round ends and you go to the lobby.",
                      )
                    : t(
                        "Runden fortsetter uten spilleren, som kan bli med igjen når dere er i lobbyen.",
                        "The round goes on without them. They can join again once you are in the lobby.",
                      )}
              </p>
              <div className="actions">
                <button
                  className="button primary"
                  disabled={busy || !connected}
                  onClick={async () => {
                    await action({ action: "kick", target: kickTarget.id });
                    setKicking(null);
                  }}
                >
                  {t("Fjern spilleren", "Remove player")}
                </button>
                <button
                  className="text-button"
                  onClick={() => setKicking(null)}
                >
                  {t("Avbryt", "Cancel")}
                </button>
              </div>
            </Dialog>
          )}
          {room.phase === "lobby" ? (
            <div className="panel live-lobby">
              <p className="eyebrow">
                {t("Lobby", "Lobby")} / {room.members.length}{" "}
                {t("spillere", "players")}
              </p>
              <h2>
                {host
                  ? t("Hva spiller vi?", "What are we playing?")
                  : t("Gjengen samles.", "Friends are gathering.")}
              </h2>
              {[
                {
                  own: true,
                  title: t("Krever hver sin mobil", "Needs a phone each"),
                  note: t(
                    "Egne kort eller hemmelige svar.",
                    "Own cards or secret answers.",
                  ),
                },
                {
                  own: false,
                  title: t("Går også på én mobil", "Works on one phone too"),
                  note: t(
                    "Ett felles objekt. Finnes også for én mobil på forsiden.",
                    "One shared object. Also on the front page for one phone.",
                  ),
                },
              ]
                .filter((group) =>
                  availableLiveGames.some(
                    (game) => game.ownPhones === group.own,
                  ),
                )
                .map((group) => (
                  <div key={String(group.own)} className="live-picker-group">
                    <p className="live-picker-title">
                      <strong>{group.title}</strong> <span>{group.note}</span>
                    </p>
                    <div
                      className="live-picker"
                      role="group"
                      aria-label={group.title}
                    >
                      {availableLiveGames
                        .filter((game) => game.ownPhones === group.own)
                        .map((game) => (
                          <button
                            type="button"
                            key={game.id}
                            className="live-pick"
                            aria-pressed={room.game === game.id}
                            disabled={!host || busy || !connected}
                            onClick={() =>
                              room.game !== game.id &&
                              void action({
                                action: "settings",
                                game: game.id,
                                category: room.category,
                              })
                            }
                          >
                            <span aria-hidden="true">{game.symbol}</span>
                            <strong>{game.name}</strong>
                            <small>{t(game.no, game.en)}</small>
                          </button>
                        ))}
                    </div>
                  </div>
                ))}
              {info?.categories && (
                <label className="field">
                  {t("Kategori", "Category")}
                  <select
                    value={room.category}
                    disabled={!host || busy || !connected}
                    onChange={(event) =>
                      void action({
                        action: "settings",
                        game: room.game,
                        category: event.target.value,
                      })
                    }
                  >
                    <option value="all">
                      {t("Litt av alt", "A bit of everything")}
                    </option>
                    <option value="vors">Vors</option>
                    <option value="hytta">Hytta</option>
                    <option value="venner">Venner</option>
                  </select>
                </label>
              )}
              {host ? (
                <>
                  <button
                    className="button primary"
                    disabled={
                      room.members.length < (info?.min ?? 2) ||
                      room.members.length > (info?.max ?? 16) ||
                      !availableLiveGames.some(
                        (game) => game.id === room.game,
                      ) ||
                      busy ||
                      !connected
                    }
                    onClick={() => void action({ action: "start" })}
                  >
                    {t("Start leken", "Start game")} →
                  </button>
                  {room.members.length < (info?.min ?? 2) && (
                    <p className="muted small">
                      {(info?.min ?? 2) === 2
                        ? t(
                            "Vent på minst én venn til.",
                            "Wait for at least one friend.",
                          )
                        : t(
                            `${info?.name} trenger minst ${info?.min} spillere.`,
                            `${info?.name} needs at least ${info?.min} players.`,
                          )}
                    </p>
                  )}
                  {room.members.length > (info?.max ?? 16) && (
                    <p className="muted small">
                      {t(
                        `${info?.name} passer for høyst ${info?.max} spillere.`,
                        `${info?.name} is for at most ${info?.max} players.`,
                      )}
                    </p>
                  )}
                </>
              ) : (
                <p className="muted">
                  {t(
                    "Verten starter når alle er klare.",
                    "The host starts when everyone is ready.",
                  )}
                </p>
              )}
            </div>
          ) : (
            <>
              {!info?.board && (
                <div className="round-meta">
                  <span>
                    {t("Runde", "Round")} {room.round}
                  </span>
                  {!info?.turns && <span>{t("Hele gjengen", "Everyone")}</span>}
                </div>
              )}
              {info?.turns && (
                <TurnBanner
                  player={
                    room.members.find(
                      (member) => member.id === room.activePlayer,
                    )?.name ?? t("Spilleren", "Player")
                  }
                  isYou={room.you === room.activePlayer}
                />
              )}
              {cards && (
                <div className="prompt-card live-prompt">
                  <p className="eyebrow">{info?.name}</p>
                  <h2>{room.prompt?.text}</h2>
                  <span className="card-brand" aria-hidden="true">
                    SIPZONE ♦
                  </span>
                </div>
              )}
              {room.game === "most-likely" && (
                <div className="vote-area">
                  {room.revealed && room.results ? (
                    <>
                      <h3>
                        {room.results.winners
                          .map((player) => player.name)
                          .join(" & ")}
                        {t(" tar en slurk!", " takes a sip!")}
                      </h3>
                      <div className="vote-results">
                        {room.members.map((member) => (
                          <div key={member.id}>
                            <span className="live-inline">
                              <Avatar name={member.name} size={28} />
                              {member.name}
                            </span>
                            <strong>
                              {room.results?.counts[member.id] ?? 0}
                            </strong>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="muted small" role="status">
                        {room.voted} / {room.members.length}{" "}
                        {t(
                          "har stemt. Stemmene er skjult til verten viser resultatet.",
                          "have voted. Votes stay private until the host reveals the result.",
                        )}
                      </p>
                      {room.hasVoted ? (
                        <h3>{t("Stemmen din er inne.", "Your vote is in.")}</h3>
                      ) : (
                        <div className="vote-options">
                          {room.members.map((member) => (
                            <button
                              className="player-pick"
                              key={member.id}
                              disabled={busy || !connected}
                              onClick={() =>
                                void action({
                                  action: "vote",
                                  target: member.id,
                                })
                              }
                            >
                              <PlayerChip name={member.name} />
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
              {(room.game === "truth" ||
                room.game === "never" ||
                room.game === "sip-dare") && (
                <p className="play-hint">
                  {room.game === "truth"
                    ? t(
                        "Svar høyt til gjengen, eller ta en slurk.",
                        "Answer out loud, or take a sip.",
                      )
                    : room.game === "sip-dare"
                      ? t(
                          "Utfør utfordringen, eller ta en slurk.",
                          "Do the dare, or take a sip.",
                        )
                      : t(
                          "Alle som har gjort det, tar en slurk.",
                          "Anyone who has done it takes a sip.",
                        )}
                </p>
              )}
              {!cards && (
                <LiveBoard
                  room={room}
                  disabled={busy || !connected}
                  send={action}
                />
              )}
              {info?.board ? (
                host &&
                !(room.live?.kind === "bus" && room.live.phase === "done") && (
                  <div className="actions centered game-actions live-actions">
                    <button
                      className="text-button"
                      disabled={busy || !connected}
                      onClick={() => void action({ action: "lobby" })}
                    >
                      {t("Tilbake til lobbyen", "Back to lobby")}
                    </button>
                  </div>
                )
              ) : host ? (
                <div className="actions centered game-actions live-actions">
                  {info?.answers && !room.revealed && (
                    <button
                      className="button primary"
                      disabled={busy || !connected || !room.voted}
                      onClick={() => void action({ action: "reveal" })}
                    >
                      {t("Vis resultatet", "Reveal results")}
                    </button>
                  )}
                  <button
                    className={
                      info?.answers && !room.revealed
                        ? "button secondary"
                        : "button primary"
                    }
                    disabled={busy || !connected}
                    onClick={() => void action({ action: "next" })}
                  >
                    {info?.answers && !room.revealed
                      ? t("Hopp over", "Skip")
                      : room.game === "hot-potato"
                        ? t("Ny potet", "New potato")
                        : t("Neste runde", "Next round")}{" "}
                    →
                  </button>
                  <button
                    className="text-button"
                    disabled={busy || !connected}
                    onClick={() => void action({ action: "lobby" })}
                  >
                    {t("Tilbake til lobbyen", "Back to lobby")}
                  </button>
                </div>
              ) : (
                <p className="play-hint">
                  {t(
                    "Verten tar dere videre.",
                    "The host takes you to the next round.",
                  )}
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
