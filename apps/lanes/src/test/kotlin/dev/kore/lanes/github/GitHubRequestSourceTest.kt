package dev.kore.lanes.github

import dev.kore.lanes.line.RequestRead
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubRequestSourceTest {
    private val repository = "corekraft/kore"
    private val start = Instant.parse("2026-12-24T12:00:00Z")
    private var clock = start
    private var flagOn = true
    private val logged = mutableListOf<String>()

    private fun reader(stub: RequestListingStub) =
        GitHubRequestSource(
            baseUrl = stub.baseUrl,
            repository = repository,
            credential = FakeCredential.value,
            flags = { flagOn },
            log = { logged += it },
            now = { clock },
        )

    @Test
    fun `refuses the whole read and returns no list when a later page fails`() {
        RequestListingStub { target ->
            if (pageOf(target) == 1) StubAnswer(200, issues(100)) else StubAnswer(500, """{"message":"Server Error"}""")
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("github-unavailable")
            }
        }
    }

    @Test
    fun `sends no Authorization header when no credential is set`() {
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            GitHubRequestSource(stub.baseUrl, repository, null, { flagOn }, { logged += it }, { clock }).read()

            assertThat(stub.hits).isNotEmpty()
            assertThat(stub.hits.map { it.authorization }).containsOnlyNulls()
        }
    }

    @Test
    fun `sends the credential as a bearer header when one is set`() {
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            reader(stub).read()

            assertThat(stub.hits.map { it.authorization }).containsOnly("Bearer ${FakeCredential.value}")
        }
    }

    @Test
    fun `refuses the read with no call while the flag lanes-view is off`() {
        flagOn = false
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("not-enabled")
            }
            assertThat(stub.hits).isEmpty()
        }
    }

    @Test
    fun `reads every page while a page is full`() {
        RequestListingStub { target ->
            when {
                "state=closed" in target -> StubAnswer(200, "[]")
                pageOf(target) == 1 -> StubAnswer(200, issues(100))
                else -> StubAnswer(200, issues(1, from = 101))
            }
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.requests).hasSize(101)
            }
        }
    }

    @Test
    fun `skips each pull request and each issue off the line, with one log line for each`() {
        RequestListingStub { target ->
            when {
                "state=closed" in target -> StubAnswer(200, "[]")
                else -> StubAnswer(200, "[${issueJson(8, extra = ""","pull_request":{}""")},${issueJson(9, labels = listOf("lanes:request"))}]")
            }
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.requests).isEmpty()
            }
            assertThat(logged).hasSize(2)
            assertThat(logged[0]).contains("Issue 8").contains("pull request")
            assertThat(logged[1]).contains("Issue 9").contains("product label")
        }
    }

    @Test
    fun `asks for the closed issues updated since seven days before the read`() {
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            reader(stub).read()

            assertThat(stub.hits.map { it.target }).anySatisfy { target ->
                assertThat(target).contains("state=closed").contains("since=2026-12-17T12:00:00Z")
            }
        }
    }

    @Test
    fun `takes only the issues of the one configured repository and logs each other one`() {
        RequestListingStub { target ->
            when {
                "state=closed" in target -> StubAnswer(200, "[]")
                else -> StubAnswer(200, "[${issueJson(8, repositoryName = "other/repo")},${issueJson(9)}]")
            }
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.requests.map { it.link }).containsExactly("https://github.com/corekraft/kore/issues/9")
            }
            assertThat(logged).singleElement().asString().contains("other/repo").contains("issues/8")
        }
    }

    @Test
    fun `stamps the read with the time it started`() {
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.readAt).isEqualTo(start)
            }
        }
    }

    private fun pageOf(target: String): Int = target.substringAfterLast("page=").toInt()

    private fun issues(count: Int, from: Int = 1): String =
        (from until from + count).joinToString(",", "[", "]") { issueJson(it) }

    private fun issueJson(
        number: Int,
        labels: List<String> = listOf("lanes:request", "product-lanes"),
        extra: String = "",
        repositoryName: String = repository,
    ): String {
        val names = labels.joinToString(",") { """{"name":"$it"}""" }
        return """{"number":$number,"title":"Issue $number","html_url":"https://github.com/$repositoryName/issues/$number","repository_url":"https://api.github.com/repos/$repositoryName","state":"open","labels":[$names],"created_at":"2026-12-20T09:00:00Z","sub_issues_summary":{"total":0,"completed":0}$extra}"""
    }
}
