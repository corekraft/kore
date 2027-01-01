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
class GitHubPortConfiguration {
    @Bean
    fun gitHubPort(
        flags: FlagSource,
        @Value("\${lanes.github.credential-file:}") credentialFile: String,
        @Value("\${lanes.github.base-url:https://api.github.com}") baseUrl: String,
        @Value("\${lanes.github.repository:corekraft/kore}") repository: String,
    ): GitHubPort {
        val log = LoggerFactory.getLogger("dev.kore.lanes.github")
        val selector =
            GitHubPortSelector(
                flags = flags,
                credentials = ChartCredentialSource(credentialFile, environment = System::getenv),
                log = log::info,
                adapterFor = { credential -> GitHubAdapter(baseUrl, repository, credential, flags) },
                anonymousAdapter = { GitHubAdapter(baseUrl, repository, null, flags) },
            )
        return FlagGatedGitHubPort(flags, selector::select)
    }

    @Bean
    fun requestSource(
        flags: FlagSource,
        @Value("\${lanes.github.credential-file:}") credentialFile: String,
        @Value("\${lanes.github.base-url:https://api.github.com}") baseUrl: String,
        @Value("\${lanes.github.repository:corekraft/kore}") repository: String,
    ): RequestSource = requestSourceFor(flags, credentialFile, baseUrl, repository, System::getenv)

    internal fun requestSourceFor(
        flags: FlagSource,
        credentialFile: String,
        baseUrl: String,
        repository: String,
        environment: (String) -> String?,
    ): RequestSource {
        val log = LoggerFactory.getLogger("dev.kore.lanes.github")
        val credentialConfigured = chartCredentialConfigured(credentialFile, environment, GitHubPortSelector.REFERENCE)
        return GitHubRequestSource(
            baseUrl = baseUrl,
            repository = repository,
            credentials = ChartCredentialSource(credentialFile, environment = environment),
            credentialConfigured = credentialConfigured,
            flags = flags,
            log = log::info,
            now = Instant::now,
        )
    }
}
