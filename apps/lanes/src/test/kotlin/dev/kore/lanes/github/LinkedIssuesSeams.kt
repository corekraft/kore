package dev.kore.lanes.github

import dev.kore.lanes.flags.FlagSource
import org.mockito.Mockito.mock
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class LinkedIssuesFlagOnSeam {
    @Bean
    @Primary
    fun linkedIssuesFlagOn(): FlagSource = { flagName -> flagName == "lanes-claims" }

    @Bean
    @Primary
    fun linkedIssuesFakePort(): GitHubPort =
        FakeGitHubPort().apply {
            hold(11, title = "Make the claim", labels = listOf("product-alpha"))
            hold(12, title = "Show the weights", labels = listOf("product-beta"))
            holdPullRequest(30, title = "Link the issues", linkedIssues = listOf(11, 12))
        }
}

@TestConfiguration(proxyBeanMethods = false)
class LinkedIssuesPortSpySeam {
    @Bean
    @Primary
    fun linkedIssuesSpyPort(): GitHubPort = mock(GitHubPort::class.java)
}
