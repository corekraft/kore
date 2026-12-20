package dev.kore.lanes.rules

object RuleSchema {
    const val MAX_TEXT_LENGTH = 160

    val fields = listOf("name", "event", "guard", "actions", "text")

    val events =
        listOf(
            "ci-finished",
            "pull-request-merged",
            "pull-request-changed",
            "issue-changed",
            "claim-made",
            "sandbox-gone",
            "claim-given-back",
            "state-too-old",
            "digest-reply",
            "slot-free",
            "daily-digest-time",
        )

    val requestStates = listOf("received", "grilling", "specced", "delivering", "live", "closed")

    val leafStates =
        listOf(
            "not-eligible",
            "eligible",
            "claimed",
            "pull-request-open",
            "merged",
            "closed-without-merge",
        )

    val workingStates = listOf("received", "grilling", "specced", "delivering")

    val actions =
        listOf(
            "move-request-state",
            "move-leaf-state",
            "end-claim",
            "wake-lane-lead",
            "write-timeline-line",
            "write-audit-entry",
            "write-digest-comment",
            "close-pull-request",
        )
}
