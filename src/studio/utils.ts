import { t } from "./i18n";
import type { Message } from "./types";
export const basename = (value: string) =>
  value.split(/[\\/]/).filter(Boolean).pop() || t("工作区");
export const editorDrafts = new Map<
  string,
  { text: string; version: string }
>();
export const emptyMessages: Message[] = [];
