import fs from "node:fs";
import path from "node:path";

let cachedWords: {
  adjectives: string[];
  nouns: string[];
  verbs: string[];
} | null = null;

function loadWordList(filename: string): string[] {
  const filePath = path.join(process.cwd(), "words", filename);
  return fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .map((w) => w.trim())
    .filter(Boolean);
}

function getWords() {
  if (!cachedWords) {
    cachedWords = {
      adjectives: loadWordList("adjectives.txt"),
      nouns: loadWordList("nouns.txt"),
      verbs: loadWordList("verbs.txt"),
    };
  }
  return cachedWords;
}

function pick(list: string[]): string {
  return list[Math.floor(Math.random() * list.length)];
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function makeRoomName(): string {
  const { adjectives, nouns, verbs } = getWords();
  return `${pick(adjectives)}-${pick(nouns)}-${pick(verbs)}`;
}

export function makeUserName(): string {
  const { adjectives, nouns } = getWords();
  return `${capitalize(pick(adjectives))} ${capitalize(pick(nouns))}`;
}
