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

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).startsWith("GitHub POST /graphql: GraphQL error")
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

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).isEqualTo("GitHub POST /graphql: pull request 30 closes more than 20 issues. Link at most 20 issues to it, then read again.")
        }
    }

    @Test
    fun `refuses when a label list has more pages`() {
        GitHubStubWithCutLabelsList().use { stub ->
            val result = adapter(stub).openPullRequests()

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).isEqualTo("GitHub POST /graphql: an issue of pull request 30 has more than 50 labels. Remove labels from that issue, then read again.")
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

    @Test
    fun `respects node limit and uses 50 PRs, 20 issues, 50 labels`() {
        GitHubStubForPullRequests().use { stub ->
            val result = adapter(stub).openPullRequests()

            val testRequests = stub.testRequests()
            val graphqlRequest = testRequests.first { it.path == "/graphql" }
            assertThat(graphqlRequest.body).contains("first: 50").contains("pullRequests")
            assertThat(graphqlRequest.body).contains("first: 20").contains("closingIssuesReferences")
            assertThat(graphqlRequest.body).contains("first: 50").contains("labels")
            assertThat(result is GitHubResult.Done).isTrue()
        }
    }

    @Test
    fun `refuses with github-unavailable when node limit is exceeded`() {
        GitHubStubWithNodeLimitExceeded().use { stub ->
            val result = adapter(stub).openPullRequests()

            assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        }
    }

    @Test
    fun `refuses when data_repository_pullRequests_nodes is not an array`() {
        GitHubStubWithInvalidNodesType().use { stub ->
            val result = adapter(stub).openPullRequests()

            assertThat((result as GitHubResult.Refused).code).isEqualTo("github-unavailable")
        }
    }

    @Test
    fun `refuses when hasNextPage is true but cursor is absent`() {
        GitHubStubWithMissingCursor().use { stub ->
            val result = adapter(stub).openPullRequests()

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).isEqualTo("GitHub POST /graphql: bad cursor. GitHub reports a next page but gives no new cursor. Read again later.")
        }
    }

    @Test
    fun `sends owner and name as GraphQL variables`() {
        val stub = GitHubStubForPullRequests()
        try {
            adapter(stub).openPullRequests()

            val testRequests = stub.testRequests()
            val graphqlRequest = testRequests.first { it.path == "/graphql" }
            assertThat(graphqlRequest.body).contains("\"owner\"")
            assertThat(graphqlRequest.body).contains("\"name\"")
            assertThat(graphqlRequest.body).contains("corekraft")
            assertThat(graphqlRequest.body).contains("kore")
        } finally {
            stub.close()
        }
    }

    @Test
    fun `refuses when pageInfo is absent`() {
        GitHubStubWithAbsentPageInfo().use { stub ->
            val result = adapter(stub).openPullRequests()

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).startsWith("GitHub POST /graphql: absent pageInfo. The answer does not match the query. Compare the query with the GitHub schema, then read again.")
        }
    }

    @Test
    fun `refuses when labels is absent`() {
        GitHubStubWithAbsentLabels().use { stub ->
            val result = adapter(stub).openPullRequests()

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).startsWith("GitHub POST /graphql: absent labels. The answer does not match the query. Compare the query with the GitHub schema, then read again.")
        }
    }

    @Test
    fun `refuses with github-unavailable on GraphQL error with type`() {
        GitHubStubWithTypedGraphQLError().use { stub ->
            val result = adapter(stub).openPullRequests()

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).isEqualTo("GitHub POST /graphql: GraphQL error GRAPHQL_PARSE_FAILED \"Parse error\". Compare the query with the GitHub schema and limits, then read again.")
        }
    }

    @Test
    fun `refuses when hasNextPage is not a boolean`() {
        GitHubStubWithNonBooleanHasNextPage().use { stub ->
            val result = adapter(stub).openPullRequests()

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).startsWith("GitHub POST /graphql: hasNextPage not boolean. The answer does not match the query. Compare the query with the GitHub schema, then read again.")
        }
    }

    @Test
    fun `refuses when data is absent`() {
        GitHubStubWithAbsentData().use { stub ->
            val result = adapter(stub).openPullRequests()

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).startsWith("GitHub POST /graphql: absent data. The answer does not match the query. Compare the query with the GitHub schema, then read again.")
        }
    }

    @Test
    fun `refuses when data field is missing entirely`() {
        GitHubStubWithNoDataField().use { stub ->
            val result = adapter(stub).openPullRequests()

            val refused = result as GitHubResult.Refused
            assertThat(refused.code).isEqualTo("github-unavailable")
            assertThat(refused.message).startsWith("GitHub POST /graphql: absent data. The answer does not match the query. Compare the query with the GitHub schema, then read again.")
        }
    }
}
