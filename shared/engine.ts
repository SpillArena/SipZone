import { prompts } from "./content.ts";
import type { Prompt } from "./content.ts";
import type { Category, PromptGame } from "./catalog.ts";
import { shuffle, type Card, type Player } from "./cards.ts";
export * from "./cards.ts";
export function promptDeck(
  game: PromptGame,
  category: Category = "all",
  random = Math.random,
): Prompt[] {
  return shuffle(
    prompts[game].filter(
      (prompt) => category === "all" || prompt.category === category,
    ),
    random,
  );
}
export function voteResults(
  players: Player[],
  votes: Record<string, string>,
): { counts: Record<string, number>; winners: Player[] } {
  const ids = new Set(players.map((player) => player.id));
  const counts = Object.fromEntries(players.map((player) => [player.id, 0]));
  for (const [voter, target] of Object.entries(votes))
    if (ids.has(voter) && ids.has(target)) counts[target]++;
  const max = Math.max(0, ...Object.values(counts));
  return {
    counts,
    winners: max ? players.filter((player) => counts[player.id] === max) : [],
  };
}
export const fateRules: Record<number, { title: string; text: string }> = {
  1: { title: "Skål!", text: "Alle tar en slurk sammen." },
  2: { title: "Du velger", text: "Velg én person som tar en slurk." },
  3: { title: "Din tur", text: "Ta en slurk selv." },
  4: {
    title: "Hånd på bordet",
    text: "Siste person med hånden på bordet tar en slurk.",
  },
  5: {
    title: "Kategori",
    text: "Velg en kategori. Si ett nytt ord hver på rundgang. Den første som stopper, tar en slurk.",
  },
  6: {
    title: "På rim",
    text: "Velg et ord. Fortsett med nye rim rundt bordet. Første som stopper, tar en slurk.",
  },
  7: {
    title: "Hånden i været",
    text: "Siste person med hånden i været tar en slurk.",
  },
  8: {
    title: "Makker",
    text: "Velg en annen spiller som makker. Når et kort gir én av dere en slurk, følger makkeren med én valgfri slurk. Det utløser ingen ny kjede. Paret gjelder til en av dere velger ny makker eller spillet slutter.",
  },
  9: {
    title: "Jeg har aldri",
    text: "Si noe du aldri har gjort. De som har gjort det, tar en slurk.",
  },
  10: {
    title: "Bordets miniregel",
    text: "Bli enige om et nytt navn på glasset. Glemmer noen navnet, gir gjengen en vennlig påminnelse.",
  },
  11: {
    title: "Tommelmester",
    text: "Du er tommelmester frem til neste knekt. Sett tommelen på bordet når du vil. Siste person som følger etter tar en slurk.",
  },
  12: {
    title: "Spørsmålsmester",
    text: "Du er spørsmålsmester frem til neste dame. Svarer noen på et spørsmål fra deg, tar de en slurk.",
  },
  13: {
    title: "En ny husregel",
    text: "Finn på en husregel som gjelder resten av spillet. Den fjerde kongen avslutter runden.",
  },
};
export interface FateEffect {
  card: Card;
  player: Player;
}
export function activeFateRules(history: FateEffect[]): string[] {
  const last = (rank: number) =>
    history.findLast((effect) => effect.card.rank === rank)?.player.name;
  return [
    last(11) ? `Tommelmester: ${last(11)}` : "",
    last(12) ? `Spørsmålsmester: ${last(12)}` : "",
    history.some((effect) => effect.card.rank === 10)
      ? "Bruk gjengens nye navn på glasset."
      : "",
  ].filter(Boolean);
}
export const potatoDuration = (random = Math.random) =>
  15_000 + Math.floor(random() * 30_001);
export const potatoExpired = (deadline: number, now = Date.now()) =>
  now >= deadline;
