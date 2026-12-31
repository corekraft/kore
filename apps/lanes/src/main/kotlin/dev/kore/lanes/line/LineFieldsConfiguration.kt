package dev.kore.lanes.line

import dev.kore.lanes.credentials.ChartCredentialSource
import dev.kore.lanes.credentials.chartCredentialConfigured
import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.github.GitHubPortSelector
import java.time.Instant
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class LineFieldsConfiguration {
    @Bean
    fun lineFieldsReader(
        flags: FlagSource,
        @Value("\${lanes.github.credential-file:}") credentialFile: String,
        @Value("\${lanes.github.base-url:https://api.github.com}") baseUrl: String,
        @Value("\${lanes.github.repository:corekraft/kore}") repository: String,
        @Value("\${lanes.line.fields:false}") fieldsEnabled: Boolean,
    ): LineFieldsReader {
        val credentials = ChartCredentialSource(credentialFile, environment = System::getenv)
        val credentialConfigured =
            chartCredentialConfigured(credentialFile, System::getenv, GitHubPortSelector.REFERENCE)
        val log = LoggerFactory.getLogger("dev.kore.lanes.line")
        val rest =
            GitHubLineRest(
                baseUrl = baseUrl,
                repository = repository,
                credential = {
                    if (credentialConfigured) credentials.read(GitHubPortSelector.REFERENCE) else null
                },
            )
        return LineFieldsReader(
            rest = rest,
            flags = flags,
            now = Instant::now,
            repository = repository,
            fieldsEnabled = fieldsEnabled,
            log = { message -> log.warn(message) },
        )
    }
}
