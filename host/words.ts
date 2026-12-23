/** The host's own few words, in T3 Code's language. A plugin's words are the plugin's. */
const WORDS = {
  en: { inPanel: "Open in the panel", inWindow: "Open in a window", asPage: "Open as a page", close: (title: string) => `Close ${title}`, open: "Open", gone: "This plugin is gone.", took: "Closed: it took the keys while you wrote elsewhere.", again: "Open again", lost: "Not sent: plugins give no answer right now. Try again.", trouble: "Something is wrong with this plugin.", copy: "Copy for your agent", copied: "Copied" },
  tr: { inPanel: "Sağ panelde aç", inWindow: "Pencerede aç", asPage: "Sayfa olarak aç", close: (title: string) => `${title}: kapat`, open: "Aç", gone: "Bu plugin artık yok.", took: "Kapatıldı: sen başka yere yazarken klavyeyi aldı.", again: "Yeniden aç", lost: "Gönderilmedi: plugin'ler şu an cevap vermiyor. Yeniden dene.", trouble: "Bu plugin'de bir sorun var.", copy: "Agent'ın için kopyala", copied: "Kopyalandı" },
};
export const wordsIn = (locale: string) => WORDS[locale.startsWith("tr") ? "tr" : "en"];
