# Agents for OpenBot

**Unofficial.** Not made, endorsed or supported by [OpenBot](https://github.com/openbot-hub/openbot). It holds none of OpenBot's code or pictures, and talks to the OpenBot you have through its documented [Local scripts API](https://github.com/openbot-hub/openbot/blob/main/docs/automation.md). The idea to have OpenBot's agents in T3 Code is [Mateusz Juszczyk's](https://github.com/MateuszJuszczyk/t3-openbot).

- Your agents as tiles above the threads: who waits for you, who works, who has a new answer.
- Write to an agent beside your chat or on a page of its own. It goes into the agent's main chat in OpenBot.
- Answer its questions and permission requests.
- `@` names one of your T3 Code threads. The agent gets a link, and needs T3 Code's tools to read it.

## Set up

1. You need OpenBot on the same computer. By its notes the API is complete since 0.43; written against the documents of 0.73 and 0.95.
2. In OpenBot, open the agent's settings, choose **Permissions**, and turn on **Local scripts**. Do this for each agent you want here.
3. It appears within seconds. To take an agent away, turn the switch off.

There is no key to copy. OpenBot writes an address and a token into its own folder at every start; the plugin's server part reads them there for each request. They are never stored, printed or given to a page.

## Before you turn it on

- **OpenBot's agents may run commands and change files on this computer**, as far as you allowed it in OpenBot. A message from here starts such work.
- **Local scripts opens an agent to every program that runs as you**, not only to this plugin: they can write to it, answer for you and allow what it asks. An agent that runs commands is such a program, too.
- The plugin sends, answers and allows only when you press a button.
- What you write here and the answers are kept in `~/.t3-plugins/data/openbot/chats.json`, the last 200 messages per agent, readable by you alone.
- What an agent wrote is shown as text. Pictures and web addresses in it are not loaded.

## What it can't do

OpenBot's API doesn't tell it, so the plugin doesn't know:

- what else stands in the agent's chat. You see what you wrote here and the answers to it.
- the answer while it is being written, or an agent that works on something you started elsewhere.
- agents on other computers, channels, files, and secret questions. Those stay in OpenBot.

It can't stop an agent either. OpenBot takes 30 messages an hour per agent; you can raise that in its settings.

## Try it without OpenBot

`sample/stand-in.js` plays an OpenBot with invented agents. It says at its top how to start it.
