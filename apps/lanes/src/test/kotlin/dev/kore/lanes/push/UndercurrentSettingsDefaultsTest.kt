package dev.kore.lanes.push

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.env.YamlPropertySourceLoader
import org.springframework.core.io.ClassPathResource
import org.springframework.mock.env.MockEnvironment

class UndercurrentSettingsDefaultsTest {
    private fun environment(): MockEnvironment {
        val environment = MockEnvironment()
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
    fun `takes the base of the push from an environment value in place of its default`() {
        val environment = environment()
        environment.setProperty("lanes.undercurrent.base", "http://undercurrent.example.test")

        assertThat(environment.getProperty("lanes.undercurrent.base")).isEqualTo("http://undercurrent.example.test")
    }

    @Test
    fun `takes the token file of the push from an environment value in place of its default`() {
        val environment = environment()
        environment.setProperty("lanes.undercurrent.token-file", "/tmp/token")

        assertThat(environment.getProperty("lanes.undercurrent.token-file")).isEqualTo("/tmp/token")
    }
}
