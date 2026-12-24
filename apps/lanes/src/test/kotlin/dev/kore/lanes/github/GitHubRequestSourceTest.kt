package dev.kore.lanes.github

import dev.kore.lanes.credentials.CredentialSource
import dev.kore.lanes.line.RequestRead
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubRequestSourceTest {
    private val repository = "corekraft/kore"
    private val start = Instant.parse("2026-12-24T12:00:00Z")
    private var clock = start
    private var flagOn = true
    private var credentialValue: String? = FakeCredential.value
    private val logged = mutableListOf<String>()
    private val credentials =
        object : CredentialSource {
            override fun read(reference: String): String? = credentialValue
        }

    private fun reader(stub: RequestListingStub) =
        GitHubRequestSource(stub.baseUrl, repository, credentials, { flagOn }, { logged += it }, { clock })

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
        credentialValue = null
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            reader(stub).read()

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
    fun `makes no call before the reset time after a rate limit answer`() {
        val reset = start.epochSecond + 3600
        RequestListingStub {
            StubAnswer(403, """{"message":"rate limit"}""", mapOf("x-ratelimit-remaining" to "0", "x-ratelimit-reset" to "$reset"))
        }.use { stub ->
            val source = reader(stub)
            source.read()
            val callsBefore = stub.hits.size

            clock = start.plusSeconds(60)

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(callsBefore)
        }
    }

    @Test
    fun `reads again once the reset time has passed`() {
        val reset = start.epochSecond + 3600
        RequestListingStub {
            StubAnswer(429, """{"message":"rate limit"}""", mapOf("x-ratelimit-reset" to "$reset"))
        }.use { stub ->
            val source = reader(stub)
            source.read()
            val callsBefore = stub.hits.size

            clock = start.plusSeconds(3601)
            source.read()

            assertThat(stub.hits.size).isGreaterThan(callsBefore)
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
            val read = reader(stub).read()

            assertThat(read).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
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
            val read = reader(stub).read()

            assertThat(read).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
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

    private fun pageOf(target: String): Int = target.substringAfterLast("page=").toInt()

    private fun issues(count: Int, from: Int = 1): String =
        (from until from + count).joinToString(",", "[", "]") { issueJson(it) }

    private fun issueJson(
        number: Int,
        labels: List<String> = listOf("lanes:request", "product-lanes"),
        extra: String = "",
    ): String {
        val names = labels.joinToString(",") { """{"name":"$it"}""" }
        return """{"number":$number,"title":"Issue $number","html_url":"https://github.com/corekraft/kore/issues/$number","state":"open","labels":[$names],"created_at":"2026-12-20T09:00:00Z","sub_issues_summary":{"total":0,"completed":0}$extra}"""
    }
}
