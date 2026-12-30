package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.FakeGitHubPort
import dev.kore.lanes.github.IssueState
import dev.kore.lanes.sandboxask.FakeSandboxAskPort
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
class ClaimsAndWeightsFlagOnSeam {
    @Bean
    @Primary
    fun claimsAndWeightsFlagOn(): FlagSource =
        { flagName -> flagName == "lanes-claims" || flagName == "lanes-weights" }
}

@TestConfiguration(proxyBeanMethods = false)
class ClaimsFlagOffSeam {
    @Bean
    @Primary
    fun claimsFlagOff(): FlagSource = { flagName -> flagName != "lanes-claims" }
}

@TestConfiguration(proxyBeanMethods = false)
class ClaimsStoreSeam {
    private val jdbc = ClaimsDatabase.migratedJdbc()

    @Bean
    fun claimStore(): ClaimStore = ClaimStore(jdbc) { flagName -> flagName == "lanes-claims" }

    @Bean
    fun testJdbc(): org.springframework.jdbc.core.JdbcTemplate = jdbc
}

@TestConfiguration(proxyBeanMethods = false)
class FakeGitHubPortSeam {
    @Bean
    @Primary
    fun fakeGitHubPort(): FakeGitHubPort = FakeGitHubPort()
}

@TestConfiguration(proxyBeanMethods = false)
class ClaimsGitHubSeam {
    @Bean
    @Primary
    fun claimsFakeGitHubPort(): FakeGitHubPort =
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

@TestConfiguration(proxyBeanMethods = false)
class SandboxAskFakeSeam {
    @Bean
    @Primary
    fun sandboxAskFakePort(): FakeSandboxAskPort = FakeSandboxAskPort()
}

