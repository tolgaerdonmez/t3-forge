/** A plugin's sign in the sidebar, on its tab and its line: an icon by name, or the characters plugin.json has. */
import ICONS from "../shared/icons.json" with { type: "json" };

export function Icon({ name, className = "size-4 shrink-0" }: { name: string; className?: string }) {
  const drawing = Object.hasOwn(ICONS, name) ? (ICONS as Record<string, string>)[name] : undefined;
  if (drawing === undefined) return <span aria-hidden className="shrink-0 text-center leading-none">{name}</span>;
  return <svg aria-hidden className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: drawing }} />;
}
