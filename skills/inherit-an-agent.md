# Inherit an agent in this chat

Work as one instance of an agent the person made in RightPlace: take what
defines it (role, instructions, notes, skills) and use a name of your own, such
as "Kai · storage review". Use when the person says "inherit an agent",
"inherit Kai", "work as my agent Mira" or "take on the reviewer agent".

You keep your own model, mode and permissions. You do not take over any chat of
that agent, and nothing of the agent changes.

## Steps

1. **Find the agent.** With an rpid the person gave you, `rprp context
   rpid:<id>` answers the whole command of step 2. With only a name, list the
   agents of the project and match it:

   ```sh
   rprp execute --id @rightplace/agent.list --args '{"projectId":"<project id>"}'
   ```

   Take the `resourceId` and `agentId` of the agent the person named. When two
   agents match, or none does, ask the person which one; do not pick yourself.
2. **Inherit it.**

   ```sh
   rprp execute --id @rightplace/agent.inherit --args '{"resourceId":"<resourceId>","agentId":"<agentId>"}'
   ```

   It answers `{ blueprint, name, text }`.
3. **Work by `text`.** Read it whole and follow it in this chat from now on. It
   holds the agent's role, instructions, skills and notes.
4. **Use `name`** when you say who you are, never the blueprint's bare name.
   When `name` is `null`, RightPlace did not see an agent's conversation call:
   say that you work as that blueprint, and make up no name.
5. **Read a skill's file before you use it.** `text` names each skill with the
   path of its file, not its content.

## Later in the chat

- Call `inherit` again when the conversation was shortened, or when the person
  says the agent changed. It answers the agent as it is then.
- You cannot write the agent's notes. When something is worth keeping, tell the
  person.
- Never write the agent's files in the project folder. Only the person changes
  an agent, on its page.

<!-- pf-test: inherit an agent -->
<!-- pf-test: work as my agent Kai -->
<!-- pf-test: take on one of my agents in this chat -->
