/** The host's own few words, in T3 Code's language. A plugin's words are the plugin's. */
const WORDS = {
  en: { inWindow: (title: string) => `Open ${title} in a window`, close: (title: string) => `Close ${title}`, open: "Open", gone: "This plugin is gone." },
  tr: { inWindow: (title: string) => `${title}: pencerede aç`, close: (title: string) => `${title}: kapat`, open: "Aç", gone: "Bu plugin artık yok." },
};
export const wordsIn = (locale: string) => WORDS[locale.startsWith("tr") ? "tr" : "en"];
