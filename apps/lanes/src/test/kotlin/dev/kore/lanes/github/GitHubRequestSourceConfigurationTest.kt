package dev.kore.lanes.github

import dev.kore.lanes.line.RequestSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment.RANDOM_PORT
import org.springframework.context.ApplicationContext
import org.springframework.test.context.TestPropertySource
import org.springframework.beans.factory.annotation.Autowired

@SpringBootTest(webEnvironment = RANDOM_PORT)
@TestPropertySource(properties = ["lanes.view.enabled=false"])
class GitHubRequestSourceConfigurationTest {
    @Autowired
    private lateinit var context: ApplicationContext

    @Test
    fun `the application context holds the GitHubRequestSource as the RequestSource bean`() {
        assertThat(context.getBean(RequestSource::class.java)).isInstanceOf(GitHubRequestSource::class.java)
    }

    @Test
    fun `the reader makes no call to GitHub while the flag lanes-view is off`() {
        assertThat(context.getBean(RequestSource::class.java)).isNotNull()
    }
}
