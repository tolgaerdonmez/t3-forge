/** A plugin's sign in the sidebar, on its tab and its line: an icon by name, or the characters plugin.json has. */
import { TriangleAlert } from "lucide-react";
import ICONS from "../shared/icons.json" with { type: "json" };

/** With a mistake in the plugin, the warning stands in its place. */
export function PluginIcon({ plugin, className }: { plugin: { readonly icon: string; readonly error?: string }; className?: string }) {
  return plugin.error ? <TriangleAlert data-plugin-error="" role="img" aria-label={plugin.error} className={`shrink-0 text-warning ${className ?? "size-4"}`} /> : <Icon name={plugin.icon} {...(className ? { className } : {})} />;
}
/** `lucide`: T3 Code sets the width of its icons' lines by this class. */
export function Icon({ name, className = "size-4 shrink-0" }: { name: string; className?: string }) {
  const drawing = Object.hasOwn(ICONS, name) ? (ICONS as Record<string, string>)[name] : undefined;
  if (drawing === undefined) return <span aria-hidden className="shrink-0 text-center leading-none">{name}</span>;
  return <svg aria-hidden data-icon={name} className={`lucide ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: drawing }} />;
}
