package dev.kore.lanes.github

import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.ApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.test.context.TestPropertySource
import org.springframework.beans.factory.annotation.Autowired

@SpringBootTest(webEnvironment = RANDOM_PORT)
@TestPropertySource(properties = ["lanes.github.base-url=http://localhost:9999"])
class GitHubRequestSourceConfigurationTest {
    @TestConfiguration
    class TestConfig {
        @Bean
        fun testStub(): RequestListingStub = RequestListingStub { StubAnswer(200, "[]") }
    }

    @Autowired
    private lateinit var context: ApplicationContext

    @Test
    fun `the application context holds the GitHubRequestSource as the RequestSource bean`() {
        assertThat(context.getBean(RequestSource::class.java)).isInstanceOf(GitHubRequestSource::class.java)
    }

    @Test
    fun `the reader makes no call to GitHub while the flag lanes-view is off`() {
        RequestListingStub { StubAnswer(200, "[]") }.use { stub ->
            val stubUrl = stub.baseUrl
            val source = GitHubRequestSource(
                baseUrl = stubUrl,
                repository = "test/test",
                credentials = object : dev.kore.lanes.credentials.CredentialSource {
                    override fun read(reference: String): String? = null
                },
                credentialConfigured = false,
                flags = { false },
                log = {},
                now = { java.time.Instant.now() },
            )

            assertThat(source.read()).isInstanceOfSatisfying(RequestRead.Refused::class.java) { refusal ->
                assertThat(refusal.code).isEqualTo("not-enabled")
            }
            assertThat(stub.hits).isEmpty()
        }
    }
}
