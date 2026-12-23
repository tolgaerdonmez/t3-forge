/** The host's own few words, in T3 Code's language. A plugin's words are the plugin's. */
const WORDS = {
  en: { inWindow: (title: string) => `Open ${title} in a window`, close: (title: string) => `Close ${title}`, open: "Open", fold: "Close", gone: "This plugin is gone.", took: "Closed: it took the keys while you wrote elsewhere.", again: "Open again", lost: "Not sent: plugins give no answer right now. Try again.", trouble: "Something is wrong with this plugin.", copy: "Copy for your agent", copied: "Copied" },
  tr: { inWindow: (title: string) => `${title}: pencerede aç`, close: (title: string) => `${title}: kapat`, open: "Aç", fold: "Kapat", gone: "Bu plugin artık yok.", took: "Kapatıldı: sen başka yere yazarken klavyeyi aldı.", again: "Yeniden aç", lost: "Gönderilmedi: plugin'ler şu an cevap vermiyor. Yeniden dene.", trouble: "Bu plugin'de bir sorun var.", copy: "Agent'ın için kopyala", copied: "Kopyalandı" },
};
export const wordsIn = (locale: string) => WORDS[locale.startsWith("tr") ? "tr" : "en"];
