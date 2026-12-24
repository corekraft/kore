package dev.kore.agentruntime.sandbox

class QuotaExceeded(val suborg: String, val quota: Int, unreadable: List<String> = emptyList()) :
    RuntimeException(
        "blocked: quota of $quota agent sandboxes reached for suborg $suborg; " +
            "archive a sandbox of the suborg or raise the quota in the settings" +
            if (unreadable.isEmpty()) {
                ""
            } else {
                ". It counts each record that cannot be read: ${unreadable.joinToString()}. " +
                    "Restore its record file. Only if it does not parse, delete it and its actor with kubectl-ate."
            },
    )
