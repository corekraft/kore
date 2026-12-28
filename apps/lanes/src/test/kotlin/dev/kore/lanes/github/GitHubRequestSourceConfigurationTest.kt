package dev.kore.lanes.github

import dev.kore.lanes.credentials.CredentialSource
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.context.ApplicationContext
import org.springframework.beans.factory.annotation.Autowired

@SpringBootTest(webEnvironment = RANDOM_PORT)
class GitHubRequestSourceConfigurationTest {
    @Autowired
    private lateinit var context: ApplicationContext

    private val configuration = GitHubPortConfiguration()

    @Test
    fun `the application context holds the GitHubRequestSource as the RequestSource bean`() {
        assertThat(context.getBean(RequestSource::class.java)).isInstanceOf(GitHubRequestSource::class.java)
    }

    @Test
    fun `sends the credential from the environment when no credential file is configured`() {
        val testCredential = "env-test-credential"
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            val environment: (String) -> String? = { key ->
                when (key) {
                    "LANES_GITHUB" -> testCredential
                    else -> null
                }
            }

            val source = configuration.requestSourceFor(
                flags = { true },
                credentialFile = "",
                baseUrl = stub.baseUrl,
                repository = "test/test",
                environment = environment,
            )

            assertThat(source.read()).isInstanceOf(RequestRead.Done::class.java)
            assertThat(stub.hits).isNotEmpty()
            assertThat(stub.hits[0].authorization).isEqualTo("Bearer $testCredential")
        }
    }

    @Test
    fun `refuses to read while the flag lanes-view is off with no network call`() {
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            val source = configuration.requestSourceFor(
                flags = { false },
                credentialFile = "",
                baseUrl = stub.baseUrl,
                repository = "test/test",
                environment = { null },
            )

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("not-enabled")
            }
            assertThat(stub.hits).isEmpty()
        }
    }
}
