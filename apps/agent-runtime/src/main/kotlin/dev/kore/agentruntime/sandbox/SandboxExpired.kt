package dev.kore.agentruntime.sandbox

class SandboxExpired(person: Boolean = false) : RuntimeException(
    "blocked: agent sandbox expired" + if (person) {
        ". The agent client that held it $NEW_MARKED_SANDBOX"
    } else {
        "; start a new one with harness session spawn"
    },
)
