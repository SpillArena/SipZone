/** Cards, names and shuffling. Apart from engine.ts so Bussruta loads without the other games' questions. */
export interface Player {
  id: string;
  name: string;
}
export const MAX_PLAYERS = 16;
export function validateNames(
  names: string[],
  min = 1,
  max = MAX_PLAYERS,
): string | null {
  if (names.length < min || names.length > max)
    return `Velg ${min}–${max} spillere.`;
  if (names.some((name) => !name.trim() || name.trim().length > 24))
    return "Navn må ha 1–24 tegn.";
  if (
    new Set(names.map((name) => name.trim().toLocaleLowerCase("nb"))).size !==
    names.length
  )
    return "Bruk forskjellige navn på spillerne.";
  return null;
}
export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export type Suit = "♠" | "♥" | "♣" | "♦";
export interface Card {
  rank: number;
  suit: Suit;
}
export const cardLabel = (rank: number) =>
  ({ 1: "A", 11: "J", 12: "Q", 13: "K" })[rank] ?? String(rank);
export function cardDeck(random = Math.random): Card[] {
  return shuffle(
    (["♠", "♥", "♣", "♦"] as const).flatMap((suit) =>
      Array.from({ length: 13 }, (_, i) => ({ rank: i + 1, suit })),
    ),
    random,
  );
}
export interface CardRules {
  ace: "low" | "high";
  ties: "safe" | "lose";
}
export const defaultCardRules: CardRules = { ace: "low", ties: "safe" };
export function compareCards(
  current: Card,
  next: Card,
  guess: "higher" | "lower",
  rules: CardRules = defaultCardRules,
): "correct" | "wrong" | "tie" {
  if (current.rank === next.rank)
    return rules.ties === "lose" ? "wrong" : "tie";
  const value = (card: Card) =>
    card.rank === 1 && rules.ace === "high" ? 14 : card.rank;
  return (
    guess === "higher"
      ? value(next) > value(current)
      : value(next) < value(current)
  )
    ? "correct"
    : "wrong";
}
