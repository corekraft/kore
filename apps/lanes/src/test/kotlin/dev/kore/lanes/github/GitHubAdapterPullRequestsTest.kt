package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubAdapterPullRequestsTest {
    private val credential = FakeCredential.value
    private val flagOn = { flagName: String -> flagName == "lanes-claims" }

    private fun adapter(stub: GitHubTestServer, flagSource: (String) -> Boolean = flagOn) =
        GitHubAdapter(stub.baseUrl, "corekraft/kore", credential, flagSource)

    @Test
    fun `reads open pull requests with their linked issues from GitHub`() {
        GitHubStubForPullRequests().use { stub ->
            val result = adapter(stub).openPullRequests()

            val pullRequests = (result as GitHubResult.Done).value
            assertThat(pullRequests).hasSize(2)
            assertThat(pullRequests.first { it.number == 30 })
                .isEqualTo(
                    PullRequestView(
                        number = 30,
                        title = "Link the issues",
                        link = "https://github.com/corekraft/kore/pull/30",
                        issues =
                            listOf(
                                LinkedIssue(11, "Make the claim", "https://github.com/corekraft/kore/issues/11", listOf("product-alpha")),
                                LinkedIssue(12, "Show the weights", "https://github.com/corekraft/kore/issues/12", listOf("product-beta")),
                            ),
                    ),
                )
            assertThat(pullRequests.first { it.number == 31 }.issues).isEmpty()
        }
    }

    @Test
    fun `reads multiple pages of pull requests`() {
        GitHubStubForPullRequestsWithPagination().use { stub ->
            val result = adapter(stub).openPullRequests()

            val pullRequests = (result as GitHubResult.Done).value
            assertThat(pullRequests).hasSize(3)
            assertThat(pullRequests.map { it.number }).containsExactlyInAnyOrder(30, 31, 32)
        }
    }

    @Test
    fun `makes no request to GitHub while lanes-claims is off`() {
        GitHubStubForPullRequests().use { stub ->
            val flagOff = { _: String -> false }
            val result = adapter(stub, flagOff).openPullRequests()

            assertThat((result as GitHubResult.Refused).code).isEqualTo("not-enabled")
            assertThat(stub.requests).isEmpty()
        }
    }

    @Test
    fun `refuses with github-unavailable when GraphQL response has errors`() {
        GitHubStubWithGraphQLError().use { stub ->
            val result = adapter(stub).openPullRequests()

            assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        }
    }

    @Test
    fun `refuses with github-unavailable when data_repository is absent`() {
        GitHubStubWithMissingRepository().use { stub ->
            val result = adapter(stub).openPullRequests()

            assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        }
    }

    @Test
    fun `refuses when a linked issue list has more pages`() {
        GitHubStubWithCutIssuesList().use { stub ->
            val result = adapter(stub).openPullRequests()

            assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        }
    }

    @Test
    fun `refuses when a label list has more pages`() {
        GitHubStubWithCutLabelsList().use { stub ->
            val result = adapter(stub).openPullRequests()

            assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        }
    }

    @Test
    fun `parses valid GraphQL JSON variables from request`() {
        val stub = GitHubStubForPullRequests()
        try {
            adapter(stub).openPullRequests()

            val testRequests = stub.testRequests()
            assertThat(testRequests).isNotEmpty()
            val graphqlRequest = testRequests.first { it.path == "/graphql" }
            assertThat(graphqlRequest.body).contains("\"query\"")
            assertThat(graphqlRequest.body).contains("\"variables\"")
        } finally {
            stub.close()
        }
    }
}
