import { availableGames } from "./catalog.ts";

/** What the Live games are called and who can play them. The rules are in live-games.ts, which phones do not need. */
export type LiveGame =
  | "most-likely"
  | "truth"
  | "never"
  | "sip-dare"
  | "roulette"
  | "higher-lower"
  | "emoji"
  | "quickfire"
  | "hot-potato"
  | "bus"
  | "spy"
  | "werewolf"
  | "bluff"
  | "liars-dice"
  | "two-truths";

export interface LiveGameInfo {
  id: LiveGame;
  name: string;
  symbol: string;
  no: string;
  en: string;
  /** Everyone answers privately, then the host (or the last answer) reveals. */
  answers: boolean;
  /** One player is up each round. */
  turns: boolean;
  /** The category filter shapes the cards. */
  categories: boolean;
  /**
   * Needs a phone per player: everyone holds their own cards or answers in
   * secret at the same time. The others are one shared object — a potato, a
   * wheel, a card read aloud — and work just as well on a single phone.
   */
  ownPhones: boolean;
  /** Fewest and most players the game works with. */
  min: number;
  max: number;
  /**
   * Draws its own board with its own controls, instead of a prompt card and the
   * host's next-round bar.
   */
  board: boolean;
}
export const LIVE_GAMES: readonly LiveGameInfo[] = [
  {
    id: "bus",
    name: "H-en + Bussruta",
    symbol: "↗",
    no: "Fire gjetninger gir deg hånden til H-en. De med flest kort igjen tar pyramiden. 2–8 spillere.",
    en: "Guess four cards, then use the same hand in the H. Most cards left means the pyramid. 2–8 players.",
    answers: false,
    turns: false,
    categories: false,
    ownPhones: true,
    min: 2,
    max: 8,
    board: true,
  },
  {
    id: "spy",
    name: "Hvem er spionen?",
    symbol: "🕵",
    no: "Alle ser stedet unntatt spionen. Still spørsmål og avslør hvem som bløffer. 3–12 spillere.",
    en: "Everyone sees the place except the spy. Ask questions and find the bluffer. 3–12 players.",
    answers: false,
    turns: false,
    categories: false,
    ownPhones: true,
    min: 3,
    max: 12,
    board: true,
  },
  {
    id: "werewolf",
    name: "Varulv",
    symbol: "🐺",
    no: "Hemmelige roller. Ulvene tar én hver natt, landsbyen stemmer ut én hver dag. 4–12 spillere.",
    en: "Secret roles. The wolves take one each night, the village votes one out each day. 4–12 players.",
    answers: false,
    turns: false,
    categories: false,
    ownPhones: true,
    min: 4,
    max: 12,
    board: true,
  },
  {
    id: "bluff",
    name: "Snyd",
    symbol: "♣",
    no: "Legg kort med bunnen opp og påstå hva de er. Tviler noen, må den som tok feil ta hele bunken. 2–6 spillere.",
    en: "Lay cards face down and claim what they are. If someone calls it, whoever is wrong takes the pile. 2–6 players.",
    answers: false,
    turns: false,
    categories: false,
    ownPhones: true,
    min: 2,
    max: 6,
    board: true,
  },
  {
    id: "liars-dice",
    name: "Løgnerdyst",
    symbol: "⚅",
    no: "Fem terninger under koppen. Byd opp hvor mange som finnes på bordet, eller kall budet løgn. 2–8 spillere.",
    en: "Five dice under a cup. Bid how many are on the table, or call the bid a lie. 2–8 players.",
    answers: false,
    turns: false,
    categories: false,
    ownPhones: true,
    min: 2,
    max: 8,
    board: true,
  },
  {
    id: "two-truths",
    name: "To sannheter og en løgn",
    symbol: "≟",
    no: "Skriv tre påstander om deg selv, hvorav én er løgn. Gjengen stemmer i skjul. 3–12 spillere.",
    en: "Write three statements about yourself, one of them a lie. Everyone votes in secret. 3–12 players.",
    answers: false,
    turns: false,
    categories: false,
    ownPhones: true,
    min: 3,
    max: 12,
    board: true,
  },
  {
    id: "most-likely",
    name: "Who’s Most Likely?",
    symbol: "☞",
    no: "Stem i skjul på hvem som passer best. Flest stemmer tar en slurk.",
    en: "Vote in secret on who fits best. Most votes takes a sip.",
    answers: true,
    turns: false,
    categories: true,
    ownPhones: true,
    min: 2,
    max: 16,
    board: false,
  },
  {
    id: "higher-lower",
    name: "Higher or Lower",
    symbol: "↕",
    no: "Alle gjetter samtidig om neste kort er høyere eller lavere. Feil gir slurk.",
    en: "Everyone guesses at once if the next card is higher or lower. Wrong takes a sip.",
    answers: true,
    turns: false,
    categories: false,
    ownPhones: true,
    min: 2,
    max: 16,
    board: false,
  },
  {
    id: "emoji",
    name: "Emoji Decoder",
    symbol: "😀",
    no: "Gjett filmen, sangen eller stedet bak emojiene. Raskest får bonus.",
    en: "Decode the emoji. The fastest correct answer earns a bonus point.",
    answers: true,
    turns: false,
    categories: false,
    ownPhones: true,
    min: 2,
    max: 16,
    board: false,
  },
  {
    id: "quickfire",
    name: "Quickfire",
    symbol: "⚡",
    no: "Quiz med fire svar. Riktig gir poeng, feil gir slurk.",
    en: "Four-choice quiz. Right earns points, wrong takes a sip.",
    answers: true,
    turns: false,
    categories: false,
    ownPhones: true,
    min: 2,
    max: 16,
    board: false,
  },
  {
    id: "hot-potato",
    name: "Hot Potato",
    symbol: "♨",
    no: "Gi poteten videre før den går av. Ingen vet når. Den som sitter igjen tar en slurk.",
    en: "Pass the potato before it goes off. Nobody knows when. Whoever holds it takes a sip.",
    answers: false,
    turns: false,
    categories: false,
    ownPhones: false,
    min: 2,
    max: 16,
    board: false,
  },
  {
    id: "roulette",
    name: "Sip Roulette",
    symbol: "✳",
    no: "Spilleren som er på tur snurrer hjulet. Alle ser utfallet.",
    en: "The player up spins the wheel. Everyone sees the result.",
    answers: false,
    turns: true,
    categories: false,
    ownPhones: false,
    min: 2,
    max: 16,
    board: false,
  },
  {
    id: "sip-dare",
    name: "Sip or Dare",
    symbol: "!",
    no: "Utfordringer for spilleren som er på tur. Utfør den eller ta en slurk.",
    en: "A dare for the player up. Do it or take a sip.",
    answers: false,
    turns: true,
    categories: true,
    ownPhones: false,
    min: 2,
    max: 16,
    board: false,
  },
  {
    id: "truth",
    name: "Truth or Sip",
    symbol: "?",
    no: "Spilleren på tur svarer ærlig, eller tar en slurk.",
    en: "The player up answers honestly, or takes a sip.",
    answers: false,
    turns: true,
    categories: true,
    ownPhones: false,
    min: 2,
    max: 16,
    board: false,
  },
  {
    id: "never",
    name: "Never Have I Ever",
    symbol: "“",
    no: "Alle som har gjort det tar en slurk.",
    en: "Anyone who has done it takes a sip.",
    answers: false,
    turns: false,
    categories: true,
    ownPhones: false,
    min: 2,
    max: 16,
    board: false,
  },
];
export const liveGame = (id: string) =>
  LIVE_GAMES.find((game) => game.id === id);
export const availableLiveGames = LIVE_GAMES.filter((game) =>
  availableGames.some((available) => available.id === game.id),
);
export const isLiveGame = (id: unknown): id is LiveGame =>
  LIVE_GAMES.some((game) => game.id === id);
