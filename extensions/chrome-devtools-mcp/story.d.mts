export interface Story {
  pathname: string;
  selectors: string[];
  expect: string;
}
export function localUrl(value: unknown): URL;
export function validateStory(value: unknown): Story;
export function playwrightDraft(recording: unknown): string;
