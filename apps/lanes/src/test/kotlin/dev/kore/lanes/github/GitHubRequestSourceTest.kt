package dev.kore.lanes.github

import dev.kore.lanes.credentials.CredentialSource
import dev.kore.lanes.credentials.CredentialUnreadable
import dev.kore.lanes.line.RequestRead
import java.time.Duration
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubRequestSourceTest {
    private val repository = "corekraft/kore"
    private val start = Instant.parse("2026-12-24T12:00:00Z")
    private var clock = start
    private var flagOn = true
    private var credentialValue: String? = FakeCredential.value
    private var credentialConfigured = true
    private var credentialFailure: RuntimeException? = null
    private val logged = mutableListOf<String>()
    private val pauses = mutableListOf<Duration>()
    private val credentials =
        object : CredentialSource {
            override fun read(reference: String): String? {
                credentialFailure?.let { throw it }
                return credentialValue
            }
        }

    private fun reader(stub: RequestListingStub) =
        GitHubRequestSource(
            baseUrl = stub.baseUrl,
            repository = repository,
            credentials = credentials,
            credentialConfigured = credentialConfigured,
            flags = { flagOn },
            log = { logged += it },
            now = { clock },
            pause = { pauses += it },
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
    fun `sends no Authorization header when no credential is configured`() {
        credentialValue = null
        credentialConfigured = false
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
            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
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

    @Test
    fun `takes only the issues of the one configured repository and logs each other one`() {
        RequestListingStub { target ->
            when {
                "state=closed" in target -> StubAnswer(200, "[]")
                else -> StubAnswer(200, "[${issueJson(8, repositoryName = "other/repo")},${issueJson(9)}]")
            }
        }.use { stub ->
            val read = reader(stub).read()

            assertThat(read).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.requests.map { it.link }).containsExactly("https://github.com/corekraft/kore/issues/9")
            }
            assertThat(logged).singleElement().asString().contains("other/repo").contains("issues/8")
        }
    }

    @Test
    fun `refuses the read with no call when the configured credential cannot be read`() {
        credentialFailure = CredentialUnreadable("/run/lanes/github")
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("credential-unreadable")
            }
            assertThat(stub.hits).isEmpty()
        }
    }

    @Test
    fun `refuses the read with no call when a configured credential gives no value`() {
        credentialValue = null
        credentialConfigured = true
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("credential-unreadable")
            }
            assertThat(stub.hits).isEmpty()
        }
    }

    @Test
    fun `refuses a refused or expired credential and never reads again without it`() {
        RequestListingStub { StubAnswer(401, """{"message":"Bad credentials"}""") }.use { stub ->
            val source = reader(stub)

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("credential-refused")
                assertThat(refusal.message).doesNotContain(FakeCredential.value)
            }
            assertThat(source.read()).isInstanceOf(RequestRead.Refused::class.java)

            assertThat(stub.hits).hasSize(2)
            assertThat(stub.hits.map { it.authorization }).containsOnly("Bearer ${FakeCredential.value}")
        }
    }

    @Test
    fun `waits a minute between calls when no credential is configured`() {
        credentialValue = null
        credentialConfigured = false
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            reader(stub).read()

            assertThat(stub.hits).hasSize(2)
            assertThat(pauses).containsExactly(Duration.ofMinutes(1))
        }
    }

    @Test
    fun `makes no pause when a credential is configured`() {
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            reader(stub).read()

            assertThat(stub.hits).hasSize(2)
            assertThat(pauses).isEmpty()
        }
    }

    @Test
    fun `makes the same calls with no credential as with one, and never more`() {
        val answer: (String) -> StubAnswer = { target ->
            when {
                "state=closed" in target -> StubAnswer(200, "[]")
                pageOf(target) == 1 -> StubAnswer(200, issues(100))
                else -> StubAnswer(200, issues(1, from = 101))
            }
        }
        val withCredential = RequestListingStub(answer).use { stub ->
            reader(stub).read()
            stub.hits.map { it.target }
        }

        credentialValue = null
        credentialConfigured = false
        val withoutCredential = RequestListingStub(answer).use { stub ->
            reader(stub).read()
            stub.hits.map { it.target }
        }

        assertThat(withoutCredential).isEqualTo(withCredential)
    }

    @Test
    fun `refuses the read at the page limit of 50 pages and returns no list`() {
        RequestListingStub { target ->
            if (pageOf(target) <= 60) StubAnswer(200, issues(100)) else StubAnswer(500, """{"message":"Server Error"}""")
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("page-limit")
            }
            assertThat(stub.hits).hasSize(50)
        }
    }

    @Test
    fun `reads a list that uses exactly the 50 pages of the limit`() {
        RequestListingStub { target ->
            when {
                "state=closed" in target -> StubAnswer(200, "[]")
                pageOf(target) <= 48 -> StubAnswer(200, issues(100))
                else -> StubAnswer(200, issues(1, from = 4801))
            }
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.requests).hasSize(48 * 100 + 1)
            }
            assertThat(stub.hits).hasSize(50)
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
