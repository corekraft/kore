package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.GitHubPort
import dev.kore.lanes.github.IssueState
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class ClaimsFlagOnSeam {
    @Bean
    @Primary
    fun claimsFlagOn(): FlagSource = { flagName -> flagName == "lanes-claims" }
}

@TestConfiguration(proxyBeanMethods = false)
class ClaimsFlagOffSeam {
    @Bean
    @Primary
    fun claimsFlagOff(): FlagSource = { flagName -> flagName != "lanes-claims" }
}

@TestConfiguration(proxyBeanMethods = false)
class ClaimsStoreSeam {
    @Bean
    fun claimStore(): ClaimStore = ClaimStore(ClaimsDatabase.migratedJdbc()) { flagName -> flagName == "lanes-claims" }
}

@TestConfiguration(proxyBeanMethods = false)
class ClaimsGitHubSeam {
    @Bean
    @Primary
    fun claimsFakeGitHubPort(): GitHubPort =
        FakeGitHubPort().apply {
            (1..30).forEach { number ->
                hold(
                    number = number,
                    state = IssueState.OPEN,
                    labels = listOf("ready-for-agent"),
                    subIssueCount = 0,
                    openBlockers = emptyList(),
                )
            }
        }
}

