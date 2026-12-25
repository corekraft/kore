package dev.kore.lanes.github

import dev.kore.lanes.credentials.ChartCredentialSource
import dev.kore.lanes.credentials.chartCredentialConfigured
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.line.RequestSource
import java.time.Instant
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class GitHubRequestSourceConfiguration {
    @Bean
    fun requestSource(
        flags: FlagSource,
        @Value("\${lanes.github.credential-file:}") credentialFile: String,
        @Value("\${lanes.github.base-url:https://api.github.com}") baseUrl: String,
        @Value("\${lanes.github.repository:corekraft/kore}") repository: String,
    ): RequestSource {
        val log = LoggerFactory.getLogger("dev.kore.lanes.github")
        return GitHubRequestSource(
            baseUrl = baseUrl,
            repository = repository,
            credentials = ChartCredentialSource(credentialFile, environment = System::getenv),
            credentialConfigured = chartCredentialConfigured(credentialFile, System::getenv, GitHubPortSelector.REFERENCE),
            flags = flags,
            log = log::info,
            now = { Instant.now() },
            pause = { Thread.sleep(it.toMillis()) },
        )
    }
}
