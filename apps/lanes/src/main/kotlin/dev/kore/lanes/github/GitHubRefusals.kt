package dev.kore.lanes.github

import dev.kore.lanes.api.ErrorBody

fun githubRefusalBody(
    result: GitHubResult.Refused,
    leafNext: ((Int?) -> String)? = null,
) = ErrorBody(
    code = result.code,
    message = result.message,
    next =
        when (result.code) {
            "credential-absent" -> "Set the credential lanes-github, restart the service, then call this route again."
            "issue-not-found" ->
                leafNext?.invoke(result.leaf)
                    ?: "No issue has this leaf number. Correct the leaf number, then call this route again."
            "github-unavailable" ->
                "Read the message. Do the fix that it names, then call this route again. If GitHub did not answer, retry later."
            "too-many-blockers" -> "Shorten the blocker list of the issue on GitHub, then call this route again."
            "no-durable-store" ->
                "Set the setting spring.datasource.url to the claim database, restart the service, then call this route again."
            "not-enabled" ->
                "Turn on the flag lanes-claims. It turns on only after its proof is recorded, through `harness flag activate`. Then call this route again."
            "page-limit" -> "Close or relabel the finished leaves of the product on GitHub, then call this route again."
            "bad-request" -> "Send the product as a lower-case slug such as lanes, then call this route again."
            else -> "Read the issue on GitHub until Lanes reads it, then call this route again."
        },
)

fun missingLeafNextStep(leaf: Int?): String =
    if (leaf == null) {
        "The leaf has no issue on GitHub. End its claim, or have the envoy remove it from the queue, then call this route again."
    } else {
        "Leaf $leaf has no issue on GitHub. End its claim, or have the envoy remove it from the queue, then call this route again."
    }
