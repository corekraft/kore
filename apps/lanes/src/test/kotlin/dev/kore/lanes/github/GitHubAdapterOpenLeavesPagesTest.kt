package dev.kore.lanes.github

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubAdapterOpenLeavesPagesTest {
    @Test
    fun `lists each open leaf one time when GitHub repeats an issue on the next page`() {
        val fillerWithSubIssues = (1..97).joinToString(",") { """{"number":${10000 + it},"state":"open","sub_issues_summary":{"total":1}}""" }
        val firstPage = "[$fillerWithSubIssues,${leaf(21)},${leaf(22)},${leaf(25)}]"
        val secondPage = "[${leaf(25)},${leaf(31)}]"

        val result = openLeavesAnsweredBy(200 to firstPage, 200 to secondPage)

        assertThat(numbersOf(result)).containsExactly(21, 22, 25, 31)
    }

    @Test
    fun `refuses with github-unavailable and the status when GitHub refuses the read with 401`() {
        val result = openLeavesAnsweredBy(401 to """{"message":"Bad credentials"}""")

        assertRefusedWith(result, code = "github-unavailable", messageContains = "status 401")
    }

    @Test
    fun `refuses with github-unavailable and the status when GitHub refuses the read with 403`() {
        val result = openLeavesAnsweredBy(403 to """{"message":"Forbidden"}""")

        assertRefusedWith(result, code = "github-unavailable", messageContains = "status 403")
    }

    @Test
    fun `refuses with github-unavailable when an issue has no labels field`() {
        val result = openLeavesAnsweredBy(200 to """[{"number":21,"state":"open","sub_issues_summary":{"total":0}}]""")

        assertRefusedWith(result, code = "github-unavailable", messageContains = "absent labels")
    }

    private fun leaf(number: Int): String =
        """{"number":$number,"state":"open","labels":[{"name":"product-alpha"}],"sub_issues_summary":{"total":0}}"""

    private fun openLeavesAnsweredBy(vararg pages: Pair<Int, String>): GitHubResult<List<OpenLeaf>> =
        GitHubStubForOpenLeavesPages(pages.toList()).use { stub ->
            GitHubAdapter(
                baseUrl = stub.baseUrl,
                repository = "corekraft/kore",
                credential = FakeCredential.value,
                flagSource = { flagName -> flagName == "lanes-claims" },
            ).openLeaves("alpha")
        }

    private fun numbersOf(result: GitHubResult<List<OpenLeaf>>): List<Int> =
        (result as? GitHubResult.Done)?.value?.map { it.number }
            ?: error("The read refused: ${(result as GitHubResult.Refused).message}")

    private fun assertRefusedWith(result: GitHubResult<List<OpenLeaf>>, code: String, messageContains: String) {
        assertThat(result).isInstanceOf(GitHubResult.Refused::class.java)
        val refused = result as GitHubResult.Refused
        assertThat(refused.code).isEqualTo(code)
        assertThat(refused.message).contains(messageContains)
    }
}
