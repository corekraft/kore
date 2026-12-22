package dev.kore.agentruntime.config

import dev.kore.agentruntime.credentials.SecretsPort
import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.FakeArchivePort
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean

@TestConfiguration(proxyBeanMethods = false)
class TestArchiveConfig {
    @Bean
    fun archivePort(): ArchivePort = FakeArchivePort()

    @Bean
    fun secretsPort(): SecretsPort = object : SecretsPort {
        override fun read(suborg: String, name: String): String? = null
    }
}
