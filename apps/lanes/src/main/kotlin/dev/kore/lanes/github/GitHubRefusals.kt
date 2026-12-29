package dev.kore.lanes.github

import dev.kore.lanes.api.ErrorBody

fun githubRefusalBody(result: GitHubResult.Refused) = ErrorBody(
    code = result.code,
    message = result.message,
    next =
        when (result.code) {
            "credential-absent" -> "Set the credential lanes-github, restart the service, then call this route again."
            "issue-not-found" ->
                "Call this route again. If it still fails, check that the credential lanes-github can read the issue that the message names."
            "github-unavailable" ->
                "Read the message. Do the fix that it names, then call this route again. If GitHub did not answer, retry later."
            "too-many-blockers" -> "Shorten the blocker list of the issue on GitHub, then call this route again."
            else -> "Read the issue on GitHub until Lanes reads it, then call this route again."
        },
)
