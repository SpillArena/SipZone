import { lazy, Suspense, useEffect, useState } from "react";
import { AccountBadge, ConsentDialog, onSessionChange } from "./account";
import { useI18n } from "./i18n";
import { progress, pullProgress, recordGame } from "./lib/storage";
import { availableGames } from "../shared/catalog";
import { isLiveGame } from "../shared/live-catalog";
import type { Player } from "../shared/engine";
import { SiteFooter, SiteHeader, LobbyLink } from "./ui/SiteShell";
import { SettingsMenu } from "./ui/SettingsMenu";
import { Dialog } from "./ui/Dialog";
import logo from "./ui/sipzone-logo.svg";
import { Home } from "./features/Home";
import type { GameSettings } from "./features/Setup";
import { Live } from "./features/live/Live";
import { partyFromUrl } from "./features/live/api";
// Games on one phone are not open yet, so their code and questions stay out of the first download.
const Setup = lazy(() =>
  import("./features/Setup").then((module) => ({ default: module.Setup })),
);
const LocalGame = lazy(() =>
  import("./features/LocalGame").then((module) => ({
    default: module.LocalGame,
  })),
);
const routeFromHash = () => location.hash.replace(/^#\/?/, "").split("/");
// Opened by the lobby's party mode (?party=ABCD): go straight to the room screen, which opens or joins the room.
const firstRoute = () =>
  !location.hash && partyFromUrl() ? ["live"] : routeFromHash();
interface Session {
  id: string;
  game: string;
  settings: GameSettings;
  finished: boolean;
}
export default function App() {
  const { language, t } = useI18n();
  const [route, setRoute] = useState(firstRoute);
  const [party, setParty] = useState<Player[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [exit, setExit] = useState(false);
  // Keep existing room invitations working, with Bussruta as the only game.
  const game = availableGames.find(
    (game) => game.id === (route[0] === "live" ? "bus" : route[0]),
  );
  const isHome = !route[0] || ["en-mobil", "hver-sin-mobil"].includes(route[0]);
  const active = session && !session.finished;
  const home = () => {
    setSession(null);
    setExit(false);
    if (location.hash === "#/" || !location.hash) {
      setRoute([]);
      window.scrollTo(0, 0);
    } else location.hash = "/";
  };
  // Fetch the account's profile on start and on every sign-in, and forget the previous player's on sign-out.
  useEffect(() => {
    void pullProgress();
    return onSessionChange((next) => {
      progress.forget();
      if (next) void pullProgress();
    });
  }, []);
  useEffect(() => {
    const change = () => {
      if (
        active &&
        !window.confirm(
          t(
            "Avslutte leken? Denne runden blir ikke lagret.",
            "Finish this game? The current round will not be saved.",
          ),
        )
      ) {
        history.replaceState(null, "", `#/${session.game}`);
        return;
      }
      setSession(null);
      const next = routeFromHash();
      setRoute(next);
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, [active, session, t]);
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [active]);
  useEffect(() => {
    document.title = game
      ? `${game.name} · SipZone`
      : "SipZone · Gode venner. Dårlige unnskyldninger.";
  }, [game]);
  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        {t("Hopp til innhold", "Skip to content")}
      </a>
      <SiteHeader
        name="SipZone"
        logo={logo}
        language={language}
        onHome={(event) => {
          event.preventDefault();
          if (active) setExit(true);
          else home();
        }}
      >
        <LobbyLink language={language} />
        <AccountBadge corner="header" language={language} />
        <SettingsMenu />
      </SiteHeader>
      <main id="main" tabIndex={-1}>
        <Suspense fallback={null}>
        {isHome ? (
          <Home />
        ) : !game ? (
          <section className="arena-container page-narrow not-found">
            <h1>
              {t("Den leken fant vi ikke.", "We couldn’t find that game.")}
            </h1>
            <a className="button primary" href="#/">
              {t("Til alle leker", "All games")}
            </a>
          </section>
        ) : game.kind === "live" ? (
          <Live
            key={`${game.id}-${route[1] ?? ""}`}
            initialCode={route[1] ?? ""}
            game={isLiveGame(game.id) ? game.id : undefined}
          />
        ) : session?.game === game.id ? (
          <LocalGame
            key={session.id}
            game={game}
            players={party}
            settings={session.settings}
            onExit={() => {
              if (active) setExit(true);
              else home();
            }}
            onReplay={() =>
              setSession({
                ...session,
                id: crypto.randomUUID(),
                finished: false,
              })
            }
            onComplete={() => {
              // A finished local game counts once for XP and plays on the account.
              recordGame({
                id: session.id,
                game: session.game,
                mode: "local",
                players: party.length,
              });
              setSession({ ...session, finished: true });
            }}
          />
        ) : (
          <Setup
            key={game.id}
            game={game}
            party={party}
            onStart={(players, settings) => {
              setParty(players);
              setSession({
                id: crypto.randomUUID(),
                game: game.id,
                settings,
                finished: false,
              });
              window.scrollTo(0, 0);
            }}
          />
        )}
        </Suspense>
      </main>
      <SiteFooter game="SipZone" language={language} />
      <ConsentDialog
        language={language}
        game="SipZone"
        items={[
          {
            no: {
              title: "Språk og utseende",
              body: "Husker språk og lys eller mørk visning. Spillerlisten og lokale runder blir bare i denne fanen.",
            },
            en: {
              title: "Language and appearance",
              body: "Remembers your language and light or dark appearance. Local players and rounds stay in this tab only.",
            },
          },
          {
            no: {
              title: "Fremgangen din",
              body: "XP, nivå og hvor mange leker du har fullført, slik at du kan fortsette neste gang. Lagres på kontoen din når du er logget inn.",
            },
            en: {
              title: "Your progress",
              body: "XP, level and how many games you have finished, so you can pick up where you left off. Saved to your account when you are signed in.",
            },
          },
        ]}
      />
      {exit && (
        <Dialog
          title={t("Avslutte leken?", "Finish this game?")}
          onClose={() => setExit(false)}
        >
          <p className="muted">
            {t(
              "Denne runden blir ikke lagret. Gjengen følger med til neste lek.",
              "This round won’t be saved. Your players carry over to the next game.",
            )}
          </p>
          <div className="actions">
            <button className="button secondary" onClick={() => setExit(false)}>
              {t("Spill videre", "Keep playing")}
            </button>
            <button className="button primary" onClick={home}>
              {t("Avslutt leken", "Finish game")}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
