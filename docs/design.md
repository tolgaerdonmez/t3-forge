# Look like T3 Code

A plugin stands inside T3 Code. Nobody should see where one ends and the other begins. `@base.css` gives you T3 Code's own parts, measured against the real ones, so you write HTML and hardly any CSS.

```html
<link rel="stylesheet" href="@base.css">
<script src="@page.js"></script>
```

![The parts, light and dark](design.png)

## Parts

Elements without a class already look right: `button`, `input`, `textarea`, `select`, `label`, `h1` to `h4`, `p`, `small`, `a`, `code`, `pre`, `kbd`, `hr`, checkboxes and radios.

| Part | Markup |
|---|---|
| Button | `<button>Save as</button>`, for the one main action `class="primary"`, for the quiet ones `class="ghost"`, for deleting `class="danger"` (`primary danger` where that is the main action), inside a text `class="link"` |
| Its sizes | none: 32px, `small`: 28px, `tiny`: 24px. In a panel take `small`, in a row or a card's corner `tiny` |
| Icon button | `<button class="ghost square small" aria-label="Close"><i class="icon-x"></i></button>` |
| Field | `<input>`, `<textarea rows="2">`, `<select>`. Also `small`, and `tiny` for a select. Wrong: `aria-invalid="true"` |
| Switch | `<label><input type="checkbox" class="switch"> Sounds</label>` |
| One of a few | `<div class="segmented"><button aria-pressed="true">All</button><button aria-pressed="false">Mine</button></div>` |
| Tabs | `<div class="tabs" role="tablist"><button role="tab" aria-selected="true">Notes</button>…</div>` |
| Card | `<section class="card">…</section>` |
| Answers to pick | `<button class="option" aria-pressed="false"><i class="radio"></i><span>Monday<small>Everyone is back</small></span><kbd>1</kbd></button>`. Where several may be picked: `<i class="check"></i>` |
| Rows to open | `<button class="row" aria-current="true"><i class="icon-file"></i><span>Notes</span><small>2 h</small></button>` |
| Rows under each other | `<ul class="rows"><li>…</li></ul>` keeps them 4px apart, so a chosen row and the one under the pointer don't run together. With a second line: `<button class="row"><i class="icon-circle"></i><span>A question<small>January 5</small></span></button>` |
| Cards to pick | `<div class="cards"><button class="choice" aria-pressed="false"><span><kbd>1</kbd>Blue</span><small>Calm</small></button>…</div>`, where an answer needs a picture or more than a line |
| List and content | `<body class="panes"><aside>…</aside><main>…</main></body>` |
| How far | `<div class="progress" role="progressbar" aria-label="Answered" aria-valuenow="2" aria-valuemax="5"><i style="width: 40%"></i></div>` |
| What the keys do | `<footer class="keys"><span><kbd>Esc</kbd>Close</span></footer>`, the last line of a window |
| A word to an icon | `data-tip="Close"` on the button, beside its `aria-label` |
| Dialog | `<dialog><h1>Delete the branch?</h1><p>…</p><footer><button class="ghost">Cancel</button><button class="primary danger">Delete</button></footer></dialog>`, opened with `showModal()` |
| Badge | `<span class="badge">Recommended</span>`, with `info`, `success`, `warning`, `error` |
| Menu | `<button class="ghost square small" popovertarget="more" aria-label="More"><i class="icon-ellipsis"></i></button><div class="menu" id="more" popover><button><i class="icon-pencil"></i>Rename</button><hr><button class="danger">Delete</button></div>` |
| Nothing there | `<div class="empty"><i class="icon-inbox"></i><h2>Nothing waits for you</h2><p>Questions of your agents appear here.</p></div>` |
| Notice | `<div class="notice warning"><i class="icon-triangle-alert"></i><p>The server isn't running.</p></div>`, with `info`, `success`, `warning`, `error` |
| Loading | `<div class="skeleton" style="width: 60%"></div>`, or `<i class="icon-loader-circle spin"></i>` in a button |
| Only read aloud | `class="hidden-text"` |

Everything lies in a CSS layer: whatever you write yourself wins, without `!important` or a longer selector.

**Icons** are [Lucide's](https://lucide.dev), the ones T3 Code uses: `<i class="icon-check"></i>`. They take the color of the text and the size of the button. The names are in [shared/icons.json](../shared/icons.json), and `"icon"` in plugin.json takes one, too. For another one, put Lucide's drawing into your page as `<svg>` with `stroke="currentColor"` and `stroke-width="2"`.

**A thread list** draws into T3 Code's own list, without `@base.css`. Title: 14px/20px, weight 500. Everything else: 12px/16px in `--muted-foreground`. Icons as `<svg>`.

## Rules

1. **One primary button** on what is visible, and only if pressing it is the point of the page. Everything else is `ghost` or has a border.
2. **One or two words** on a button, a verb first: "Send", "Open thread". One sentence for a hint. If a button needs an explanation, its word is wrong.
3. **Sentence case**, no full stop on buttons, headings and labels, no exclamation marks.
4. **No emoji and no characters as icons**: not `✕`, `▾`, `←` or `✓`. They differ on every computer.
5. **Color says something**: the primary color for the main action and what is chosen, `--warning` for what waits, `--destructive` for what failed or deletes. Never for decoration. Pictures and faces of people or agents may be colorful.
6. **Two text sizes** carry almost everything: 14px, and 12px in `--muted-foreground` for what stands beside it. Weight 500 for titles, 600 only for a page's heading. No half pixels.
7. **Sizes in rem**, so the interface size set in T3 Code reaches your page. Space in steps of 4px: 4, 6, 8, 12, 16, 24.
8. **Colors only as variables.** A theme, more contrast, or a T3 Code update then changes your page along with the rest.
9. **Radius**: `--radius` (8px) for fields and buttons, `--radius-medium` (6px) for what lies inside them, `--radius-large` (12px) for cards.
10. **A card only for a thing of its own.** No card in a card. Often a heading and some space do.
11. **An empty page says what will appear there**, with an icon and one sentence. An error says what to do next.
12. **Keyboard and focus**: real `button`, `label` and `input` elements. Never take the focus ring away. A box that a script gives the keys, like `<main tabindex="-1">`, has none: only what is pressed next is framed.
13. **Every state counts.** Look at a row under the pointer beside the chosen one, with the focus, with long words, with none and with many. Add no hover, chosen or focus color yourself: the parts have T3 Code's.
14. **Motion**: at most 200 ms, only for what changed, and none with `prefers-reduced-motion`.

`check my-plugin` warns when a page leaves this: colors and fonts of its own, sizes between the steps, targets that are too small, characters as icons, a focus nobody sees. It also walks through all buttons, rows and scroll areas as a reader does, and warns about a color, corner, ring or scroll bar that T3 Code's parts don't have, about rows that run together, and about what doesn't change under the pointer.

## Variables

Colors: `--background`, `--foreground`, `--muted`, `--muted-foreground`, `--card`, `--popover`, `--secondary`, `--border`, `--input`, `--ring`, `--primary`, `--accent-surface` (what is hovered or chosen), `--destructive`, `--warning`, `--success`, `--info`, `--code-background`, `--placeholder`, `--secondary-label`, `--icon-muted`. Many have a partner for the text on them: `--primary-foreground`, `--warning-foreground`. `--warning-surface` and `--destructive-surface` lie under a whole notice.

Others: `--radius`, `--font-sans`, `--font-mono`, `--font-size` (what 1rem is).

Phone: T3 Code's parts are a step larger there, and so are these. For your own: `:root[data-phone] .mine { … }`.
