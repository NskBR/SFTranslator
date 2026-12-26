// Paths share a 100-unit canvas. Each part is independently paintable.
type Part = [name: string, fill: string, path: string, end?: string];
type Mark = { name: string; parts: Part[] };
export const defaultMark = "sfDialogue";
export const marks = {
  sfDialogue: {
    name: "SF Diálogo",
    parts: [
      [
        "Letra S",
        "#00eff8",
        "M61 9C68 9 68 24 60 24H35C28 24 26 32 32 32H39Q46 32 49 35Q43 40 41 47L34 67Q30 69 25 69H18L4 78Q2 79 3 76L7 68C-3 66 0 52 8 52H27C32 52 34 46 29 46H17C-7 46 4 9 32 9Z",
        "#4235ff",
      ],
      [
        "Letra F",
        "#00c8ff",
        "M99 49H71Q65 49 64 56H92L85 69H60L58 75H82Q80 82 73 85L76 91Q77 93 74 92L64 87H48Q29 87 35 69L44 46Q49 33 64 33H83Q100 33 99 49Z",
        "#a817f9",
      ],
    ],
  },
  sfLanguage: {
    name: "SF Linguagem",
    parts: [
      [
        "Letra S",
        "#00eff8",
        "M78 10L68 25H38C31 25 28 34 35 34H43Q50 34 53 40L44 62Q41 71 28 71H1L12 55H31C36 55 38 48 33 48H24C2 48 10 10 38 10Z",
        "#6430ff",
      ],
      [
        "Letra F",
        "#009bff",
        "M59 32H99L90 51H67L65 57H84L77 73H58L51 91H33Z",
        "#ae12f5",
      ],
      [
        "Ideograma",
        "#ffffff",
        "M77 34H80V37H87V39H84Q83 43 81 45L86 47L85 49Q81 48 78.5 46.5Q76 48 71 49L70 47L76 45Q73 42 73 39H70V37H77ZM76 39Q77 42 78.5 43Q80 42 81 39Z",
      ],
    ],
  },
  sfFlow: {
    name: "SF Fluxo",
    parts: [
      [
        "Letra S",
        "#00eff8",
        "M76 11V7Q76 5 78 6L94 17Q96 18 94 20L78 31Q76 32 76 29V26H38C31 26 28 34 35 34H43Q50 34 53 40L45 58Q42 67 28 67H1L10 53H31C36 53 38 47 33 47H24C2 47 10 11 38 11Z",
        "#5834ff",
      ],
      [
        "Letra F",
        "#009bff",
        "M59 36H99L92 52H69L66 58H85L78 73H60L57 89H26V93Q26 95 24 94L9 83Q7 82 9 80L24 69Q26 68 26 70V74H46Z",
        "#ad18f7",
      ],
    ],
  },
  sf: {
    name: "SF Original",
    parts: [
      [
        "Letra S",
        "#00d4ff",
        "M63 3H29C15 3 5 13 5 26C5 37 13 44 25 44H32L39 30H25C16 30 18 17 29 17H56Z",
        "#1763ff",
      ],
      [
        "Letra F",
        "#198bff",
        "M45 30H94L87 44H54L49 54H79L71 68H42L34 84L12 98Z",
        "#952eff",
      ],
      [
        "Balão",
        "#4789ff",
        "M73 2H90Q97 2 94 10L91 19Q89 25 83 25H68L57 30L66 8Q68 2 73 2Z",
        "#6722ff",
      ],
      [
        "Ideograma",
        "#ffffff",
        "M77 5H80V8H86V11H84Q83 15 81 17L85 19L84 22L78 19L71 22L70 19L76 17Q73 14 73 11H71V8H77ZM76 11Q77 14 78.5 15Q80 14 81 11Z",
      ],
    ],
  },
  chat: {
    name: "Diálogo",
    parts: [
      [
        "Balão de trás",
        "#ab7afe",
        "M5 24Q5 10 20 10H46Q60 10 60 24V49Q60 62 46 62H30L11 76 15 61Q5 59 5 49Z",
        "#5148f1",
      ],
      [
        "Letra A",
        "#ffffff",
        "M14 51 26 20H34L46 51H38L36 45H24L22 51ZM26 39H34L30 27Z",
      ],
      [
        "Balão da frente",
        "#3ff2c4",
        "M43 49Q43 35 56 35H81Q95 35 95 49V68Q95 80 83 81L87 94 66 81H56Q43 81 43 68Z",
        "#0192dd",
      ],
      [
        "Ideograma 文",
        "#102555",
        "M66 42H72V47H85V52H53V47H66Z M57 54H63Q69 66 85 70L82 75Q65 71 57 54Z M74 51H80Q76 69 55 75L52 70Q71 65 74 51Z",
      ],
    ],
  },
  world: {
    name: "Idiomas",
    parts: [
      [
        "Globo",
        "#36efdf",
        "M5 43a37 37 0 1 0 74 0a37 37 0 1 0-74 0",
        "#1363e6",
      ],
      [
        "Meridianos",
        "#d3fcff",
        "M8 40H76V46H8Z M42 6C16 6 16 80 42 80C68 80 68 6 42 6ZM42 12C59 12 59 74 42 74C25 74 25 12 42 12Z",
      ],
      [
        "Cartão",
        "#004db4",
        "M45 50Q45 42 53 42H87Q95 42 95 50V86Q95 94 87 94H53Q45 94 45 86Z",
        "#431381",
      ],
      [
        "Letra Ñ",
        "#ffffff",
        "M55 85V62H62L78 76V62H85V85H78L62 71V85Z M58 59Q58 47 69 51L74 53Q77 54 77 50H83Q83 62 72 58L67 56Q64 55 64 59Z",
      ],
    ],
  },
  swap: {
    name: "Tradução",
    parts: [
      [
        "Letra A",
        "#ffd267",
        "M5 49 21 9H31L47 49H36L33 41H19L16 49ZM22 33H30L26 20Z",
        "#ff7941",
      ],
      [
        "Seta de ida",
        "#ff9862",
        "M49 15H71Q89 15 89 33V35H96L84 49 71 35H79V33Q79 25 71 25H49Z",
      ],
      [
        "Seta de volta",
        "#88e6ff",
        "M51 85H29Q11 85 11 67V65H4L16 51 29 65H21V67Q21 75 29 75H51Z",
      ],
      [
        "Ideograma 文",
        "#7feaff",
        "M69 49H77V55H94V62H51V55H69Z M56 65H64Q72 80 95 85L91 92Q67 86 56 65Z M80 61H88Q83 85 54 92L50 85Q75 79 80 61Z",
        "#738aff",
      ],
    ],
  },
  book: {
    name: "Dicionário",
    parts: [
      ["Capa", "#ffb85c", "M4 23H96V85Q70 80 50 91Q30 80 4 85Z", "#ea3457"],
      [
        "Página esquerda",
        "#fff4ce",
        "M9 12Q32 9 48 20V81Q32 71 9 74Z",
        "#ffc981",
      ],
      [
        "Página direita",
        "#ffffff",
        "M52 20Q68 9 91 12V74Q68 71 52 81Z",
        "#ffe6af",
      ],
      [
        "Letra A",
        "#aa2049",
        "M12 61 24 28H32L44 61H36L34 54H22L20 61ZM24 48H32L28 36Z",
      ],
      [
        "Letra Я",
        "#6b2969",
        "M85 61H78V50H74L66 61H57L67 48C53 42 58 28 70 28H85ZM78 34H71C64 34 64 44 71 44H78Z",
      ],
    ],
  },
} satisfies Record<string, Mark>;
export type LogoId = keyof typeof marks;
export const markIds = Object.keys(marks) as LogoId[];
