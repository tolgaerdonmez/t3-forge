/** T3 Code's own language. Its hook works only inside its root, and part of ours stands beside that. */
import { getLocale, onLocaleChange } from "gt-react";
import { useSyncExternalStore } from "react";

export const useLanguage = (): string => useSyncExternalStore(onLocaleChange, getLocale);
