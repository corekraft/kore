# Destruction requires consent, data destruction requires more

Confirm
destructive operations; retained data needs a second opt-in. Preserve these
gates. Eval history, operation journals and the stage ledger are append-only: write
them through their owning script, never by hand. The stage ledger's `ledger archive` and `ledger restore` commands are the one exception, moving archived tool events; a real archive run needs the `ledger-archive` flag on ([The stage ledger archives tool events reversibly, behind an owner command](../../domains/factory/decisions/0221-the-stage-ledger-archives-tool-events-reversibly-behind-an-owner-command.md)). _Enforced: `destructive`, deny
rules. Audited: `append-only`._

Part of the [Safety principles](README.md).
