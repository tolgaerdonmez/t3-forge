# Inbox

A question in the chat, answered with a button. All open ones wait in the side panel, the answered ones folded below them, with a number in the sidebar and a line above the writing box.

For an agent: write `<data folder>/inbox/<id>.json` and put the card into your message. The answer appears in the file as `"answer"`.

```json
{ "question": "Which color?", "note": "Both work.", "options": ["Blue", "Green"] }
```

````
```plugin
{"plugin": "inbox", "input": {"id": "<id>"}}
```
````
