package dev.kore.lanes.weights

import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.PullRequestView

internal class OpenPullRequestsReadOnce(
    private val port: GitHubPort,
) : GitHubPort by port {
    private var remembered: GitHubResult<List<PullRequestView>>? = null

    override fun openPullRequests(): GitHubResult<List<PullRequestView>> {
        remembered?.let { return it }
        val result = port.openPullRequests()
        remembered = result
        return result
    }
}
