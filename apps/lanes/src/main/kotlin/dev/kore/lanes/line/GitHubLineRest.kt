package dev.kore.lanes.line

import dev.kore.lanes.credentials.CredentialUnreadable
import dev.kore.lanes.github.GitHubRequestFailed
import dev.kore.lanes.github.GitHubRestClient
import dev.kore.lanes.github.GitHubResult
import dev.kore.lanes.github.defaultGitHubHttpClient
import java.net.http.HttpClient
import java.time.Duration
import tools.jackson.databind.JsonNode

class GitHubLineRest(
    private val baseUrl: String,
    private val repository: String,
    private val credential: () -> String?,
    private val client: HttpClient = defaultGitHubHttpClient(),
    private val requestTimeout: Duration = Duration.ofSeconds(10),
) : LineRest {
    override fun get(path: String): GitHubResult<JsonNode> =
        try {
            val rest = GitHubRestClient(baseUrl, repository, credential(), client, requestTimeout)
            GitHubResult.Done(rest.required(path))
        } catch (failure: GitHubRequestFailed) {
            GitHubResult.Refused("github-unavailable", failure.message.orEmpty())
        } catch (failure: CredentialUnreadable) {
            GitHubResult.Refused("credential-unreadable", failure.message.orEmpty())
        }
}
