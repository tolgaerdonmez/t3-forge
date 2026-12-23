/** The host's own few words, in T3 Code's language. A plugin's words are the plugin's. */
const WORDS = {
  en: { inWindow: (title: string) => `Open ${title} in a window`, close: (title: string) => `Close ${title}`, open: "Open", fold: "Close", gone: "This plugin is gone.", took: "Closed: it took the keys while you wrote elsewhere.", again: "Open again" },
  tr: { inWindow: (title: string) => `${title}: pencerede aç`, close: (title: string) => `${title}: kapat`, open: "Aç", fold: "Kapat", gone: "Bu plugin artık yok.", took: "Kapatıldı: sen başka yere yazarken klavyeyi aldı.", again: "Yeniden aç" },
};
export const wordsIn = (locale: string) => WORDS[locale.startsWith("tr") ? "tr" : "en"];
