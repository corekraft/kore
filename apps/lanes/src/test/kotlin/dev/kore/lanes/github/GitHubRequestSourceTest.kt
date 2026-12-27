package dev.kore.lanes.github

import dev.kore.lanes.credentials.CredentialSource
import dev.kore.lanes.credentials.CredentialUnreadable
import dev.kore.lanes.line.RequestRead
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import tools.jackson.databind.json.JsonMapper
import tools.jackson.databind.node.ObjectNode

class GitHubRequestSourceTest {
    private val repository = "corekraft/kore"
    private val start = Instant.parse("2026-12-24T12:00:00Z")
    private var clock = start
    private var flagOn = true
    private var credentialValue: String? = FakeCredential.value
    private var credentialConfigured = true
    private var credentialFailure: RuntimeException? = null
    private val logged = mutableListOf<String>()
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

    @ParameterizedTest
    @ValueSource(strings = ["number", "title", "html_url", "state", "created_at", "sub_issues_summary"])
    fun `refuses the read and returns no list when an issue has no field`(field: String) {
        RequestListingStub { target ->
            if ("state=closed" in target) StubAnswer(200, "[]") else StubAnswer(200, "[${issueWithout(field)}]")
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("issue-incomplete")
                assertThat(refusal.message).contains(field)
            }
        }
    }

    @Test
    fun `refuses the read and returns no list when a closed issue has no closed_at`() {
        RequestListingStub { target ->
            if ("state=closed" in target) StubAnswer(200, "[${closedIssue(without = "closed_at")}]") else StubAnswer(200, "[]")
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("issue-incomplete")
                assertThat(refusal.message).contains("closed_at")
            }
        }
    }

    @Test
    fun `leaves a closed issue with no reason off the line, as not completed`() {
        RequestListingStub { target ->
            if ("state=closed" in target) StubAnswer(200, "[${closedIssue(without = "state_reason")}]") else StubAnswer(200, "[]")
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.requests).isEmpty()
            }
            assertThat(logged).singleElement().asString().contains("not closed as completed")
        }
    }

    @Test
    fun `places an open issue whose summary counts zero sub-issues, which is not an unknown count`() {
        RequestListingStub { target ->
            if ("state=closed" in target) StubAnswer(200, "[]") else StubAnswer(200, "[${issueJson(8)}]")
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.requests).hasSize(1)
            }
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
    fun `refuses a rate limit answer with the rate-limited code`() {
        RequestListingStub { StubAnswer(403, """{"message":"rate limit"}""", mapOf("x-ratelimit-remaining" to "0")) }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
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
                pageOf(target) <= 48 -> {
                    val page = pageOf(target)
                    val from = (page - 1) * 100 + 1
                    StubAnswer(200, issues(100, from = from))
                }
                else -> StubAnswer(200, issues(1, from = 4801))
            }
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.requests).hasSize(48 * 100 + 1)
            }
            assertThat(stub.hits).hasSize(50)
        }
    }

    @Test
    fun `makes no second call when the reset time has not passed after a rate limit answer`() {
        val resetTime = start.plusSeconds(3600)
        RequestListingStub { target ->
            StubAnswer(403, """{"message":"rate limit"}""", mapOf("x-ratelimit-remaining" to "0", "x-ratelimit-reset" to "${resetTime.epochSecond}"))
        }.use { stub ->
            val source = reader(stub)

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = start.plusSeconds(1800)
            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)
        }
    }

    @Test
    fun `makes a call after the reset time has passed following a rate limit answer`() {
        val resetTime = start.plusSeconds(3600)
        var callCount = 0
        RequestListingStub { target ->
            callCount++
            when {
                callCount == 1 -> StubAnswer(403, """{"message":"rate limit"}""", mapOf("x-ratelimit-remaining" to "0", "x-ratelimit-reset" to "${resetTime.epochSecond}"))
                else -> StubAnswer(200, "[]")
            }
        }.use { stub ->
            val source = reader(stub)

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.plusSeconds(1)
            assertThat(source.read()).isInstanceOf(RequestRead.Done::class.java)
            assertThat(stub.hits).hasSize(3)
        }
    }

    @Test
    fun `refuses a 403 with retry-after as a rate limit and makes no second call before the reset time`() {
        val resetTime = start.plusSeconds(3600)
        var callCount = 0
        RequestListingStub { target ->
            callCount++
            when {
                callCount == 1 -> StubAnswer(403, """{"message":"rate limit"}""", mapOf("retry-after" to "3600"))
                else -> StubAnswer(200, "[]")
            }
        }.use { stub ->
            val source = reader(stub)

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.minusSeconds(1)
            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.plusSeconds(1)
            assertThat(source.read()).isInstanceOf(RequestRead.Done::class.java)
            assertThat(stub.hits).hasSize(3)
        }
    }

    @Test
    fun `refuses a 429 with x-ratelimit-remaining 0 as a rate limit and makes no second call before the reset time`() {
        val resetTime = start.plusSeconds(3600)
        var callCount = 0
        RequestListingStub { target ->
            callCount++
            when {
                callCount == 1 -> StubAnswer(429, """{"message":"rate limit"}""", mapOf("x-ratelimit-remaining" to "0", "x-ratelimit-reset" to "${resetTime.epochSecond}"))
                else -> StubAnswer(200, "[]")
            }
        }.use { stub ->
            val source = reader(stub)

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.minusSeconds(1)
            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.plusSeconds(1)
            assertThat(source.read()).isInstanceOf(RequestRead.Done::class.java)
            assertThat(stub.hits).hasSize(3)
        }
    }

    @Test
    fun `refuses a 429 with no headers as a rate limit with 60 second default and makes no second call before the reset time`() {
        val resetTime = start.plusSeconds(60)
        var callCount = 0
        RequestListingStub { target ->
            callCount++
            when {
                callCount == 1 -> StubAnswer(429, """{"message":"rate limit"}""")
                else -> StubAnswer(200, "[]")
            }
        }.use { stub ->
            val source = reader(stub)

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.minusSeconds(1)
            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.plusSeconds(1)
            assertThat(source.read()).isInstanceOf(RequestRead.Done::class.java)
            assertThat(stub.hits).hasSize(3)
        }
    }

    @Test
    fun `refuses a 403 with secondary rate limit message and remaining above 0 as rate-limited with 60 second default`() {
        val resetTime = start.plusSeconds(60)
        var callCount = 0
        RequestListingStub { target ->
            callCount++
            when {
                callCount == 1 -> StubAnswer(403, """{"message":"You have exceeded a secondary rate limit"}""", mapOf("x-ratelimit-remaining" to "100"))
                else -> StubAnswer(200, "[]")
            }
        }.use { stub ->
            val source = reader(stub)

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.minusSeconds(1)
            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.plusSeconds(1)
            assertThat(source.read()).isInstanceOf(RequestRead.Done::class.java)
            assertThat(stub.hits).hasSize(3)
        }
    }

    @Test
    fun `refuses a 403 without rate limit text as credential-refused`() {
        RequestListingStub { StubAnswer(403, """{"message":"Forbidden"}""") }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("credential-refused")
            }
        }
    }

    @Test
    fun `keeps one entry when an issue closes between the open and closed queries`() {
        RequestListingStub { target ->
            when {
                "state=open" in target -> StubAnswer(200, "[${issueJson(8)}]")
                "state=closed" in target -> StubAnswer(200, "[${closedIssue(without = "none")}]")
                else -> StubAnswer(200, "[]")
            }
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.requests).hasSize(1)
                assertThat(done.requests.single().key).isEqualTo("lanes-8")
            }
        }
    }

    @Test
    fun `waits 60 seconds when a 403 has x-ratelimit-remaining 0 with no x-ratelimit-reset, then makes a call after the wait`() {
        val resetTime = start.plusSeconds(60)
        var callCount = 0
        RequestListingStub { target ->
            callCount++
            when {
                callCount == 1 -> StubAnswer(403, """{"message":"rate limit"}""", mapOf("x-ratelimit-remaining" to "0"))
                else -> StubAnswer(200, "[]")
            }
        }.use { stub ->
            val source = reader(stub)

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.minusSeconds(1)
            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.plusSeconds(1)
            assertThat(source.read()).isInstanceOf(RequestRead.Done::class.java)
            assertThat(stub.hits).hasSize(3)
        }
    }

    @Test
    fun `waits 60 seconds when a 429 has x-ratelimit-remaining 0 with no x-ratelimit-reset, then makes a call after the wait`() {
        val resetTime = start.plusSeconds(60)
        var callCount = 0
        RequestListingStub { target ->
            callCount++
            when {
                callCount == 1 -> StubAnswer(429, """{"message":"rate limit"}""", mapOf("x-ratelimit-remaining" to "0"))
                else -> StubAnswer(200, "[]")
            }
        }.use { stub ->
            val source = reader(stub)

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.minusSeconds(1)
            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("rate-limited")
            }
            assertThat(stub.hits).hasSize(1)

            clock = resetTime.plusSeconds(1)
            assertThat(source.read()).isInstanceOf(RequestRead.Done::class.java)
            assertThat(stub.hits).hasSize(3)
        }
    }

    @Test
    fun `keeps one entry when the open answer holds issue 8 two times`() {
        RequestListingStub { target ->
            when {
                "state=open" in target -> StubAnswer(200, "[${issueJson(8)},${issueJson(8)}]")
                "state=closed" in target -> StubAnswer(200, "[]")
                else -> StubAnswer(200, "[]")
            }
        }.use { stub ->
            assertThat(reader(stub).read()).isInstanceOfSatisfying(RequestRead.Done::class.java) { done ->
                assertThat(done.requests).hasSize(1)
            }
        }
    }

    private val mapper = JsonMapper.builder().build()

    private fun pageOf(target: String): Int = target.substringAfterLast("page=").toInt()

    private fun issueWithout(field: String): String = (mapper.readTree(issueJson(8)) as ObjectNode).apply { remove(field) }.toString()

    private fun closedIssue(without: String): String {
        val node = mapper.readTree(issueJson(8)) as ObjectNode
        node.put("state", "closed")
        node.put("state_reason", "completed")
        node.put("closed_at", "2026-12-23T10:00:00Z")
        node.remove(without)
        return node.toString()
    }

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
