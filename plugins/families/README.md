# Families

Draws a lead thread as a card in the sidebar, with the threads that work for it folded under it, and adds menus to filter and sort.

A thread keeps its own title; the family's name stands below it.

Say who belongs together in `<data folder>/families/families.json`:

```json
{ "Release": { "lead": "<thread id>", "members": ["<thread id>", "<thread id>"] } }
```

A thread's id: right-click it in the sidebar, **Copy**, **Thread ID**. An agent finds its own in `T3CODE_THREAD_ID`, and with T3 Code's tools it can list the others.
