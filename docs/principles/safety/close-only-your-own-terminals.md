# Close only your own terminals

A session closes only the terminals it created, once their report is recorded. The one exception is the scheduled reboot window: while the `kernel-reboot-in-window` flag is on, the reboot-window stop may stop other sessions' live agent terminals, after a notice and a grace period, as [The scheduled reboot window stops other sessions' terminals after a notice and a grace period](../../domains/factory/decisions/0234-the-scheduled-reboot-window-stops-other-sessions-terminals-after-a-notice-and-a-grace-period.md) records. Outside that window, including when the reboot playbook passes `--yes`, a session closes only its own terminals.

Part of the [Safety principles in `AGENTS.md`](../../../AGENTS.md).
