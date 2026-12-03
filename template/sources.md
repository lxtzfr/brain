---
summary: Tools and CLIs that hold live data, and the commands that read them
type: registry
tags: [tools, cli]
updated: {{date}}
---
# Sources

One section per tool: its CLI, the command that checks access, the commands an agent may run freely (read) and those
it asks before running (write). Credentials stay in the CLI's own login or the vault, never here.

<!--
## github
cli: gh
check: gh auth status
read: gh repo list, gh issue list -R <owner>/<repo>, gh pr view <n>
write (ask first): gh issue create, gh pr merge
-->
