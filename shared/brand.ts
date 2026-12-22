/** The one place in the code that knows the project's name. A check keeps it that way. */
export const NAME = "t3-plugins";
/** Beside the page's index.html: where the hub is and the key it wants. */
export const CONNECTION_FILE = `${NAME}.json`;
export const storageKey = (what: string) => `${NAME}:${what}:v1`;
export const envName = (what: string) => `${NAME.toUpperCase().replaceAll("-", "_")}_${what}`;
