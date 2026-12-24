package dev.kore.lanes.push

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.env.YamlPropertySourceLoader
import org.springframework.core.env.SystemEnvironmentPropertySource
import org.springframework.core.io.ClassPathResource
import org.springframework.mock.env.MockEnvironment

class UndercurrentSettingsDefaultsTest {
    private fun environment(systemEnvironment: Map<String, String> = emptyMap()): MockEnvironment {
        val environment = MockEnvironment()
        environment.propertySources.addLast(SystemEnvironmentPropertySource("systemEnvironment", systemEnvironment))
        YamlPropertySourceLoader()
            .load("application", ClassPathResource("application.yaml"))
            .forEach { environment.propertySources.addLast(it) }
        return environment
    }

    @Test
    fun `gives the base of the push its nonprod address when no environment value is set`() {
        assertThat(environment().getProperty("lanes.undercurrent.base"))
            .isEqualTo("http://undercurrent-bff.undercurrent--nonprod.svc.cluster.local")
    }

    @Test
    fun `gives the token file of the push its mounted path when no environment value is set`() {
        assertThat(environment().getProperty("lanes.undercurrent.token-file"))
            .isEqualTo("/var/run/secrets/undercurrent/token")
    }

    @Test
    fun `takes the base of the push from the LANES_UNDERCURRENT_BASE environment variable in place of its default`() {
        val environment = environment(mapOf("LANES_UNDERCURRENT_BASE" to "http://undercurrent.example.test"))

        assertThat(environment.getProperty("lanes.undercurrent.base")).isEqualTo("http://undercurrent.example.test")
    }

    @Test
    fun `takes the token file of the push from the LANES_UNDERCURRENT_TOKEN_FILE environment variable in place of its default`() {
        val environment = environment(mapOf("LANES_UNDERCURRENT_TOKEN_FILE" to "/tmp/token"))

        assertThat(environment.getProperty("lanes.undercurrent.token-file")).isEqualTo("/tmp/token")
    }
}
