package dev.kore.grants

import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean
import org.springframework.core.io.ClassPathResource

class WorkloadChartHealthTest {
    private val template = Path.of("charts/workload/templates/grants.yaml").toFile().readText()
    private val settings =
        YamlPropertiesFactoryBean()
            .apply { setResources(ClassPathResource("application.yaml")) }
            .`object`!!

    @Test
    fun `the readiness probe asks the readiness path`() {
        assertEquals("/actuator/health/readiness", probePath("readinessProbe"))
    }

    @Test
    fun `the liveness probe asks the liveness path`() {
        assertEquals("/actuator/health/liveness", probePath("livenessProbe"))
    }

    @Test
    fun `the readiness group includes readinessState and db`() {
        val include = groupInclude("readiness")

        assertEquals(setOf("readinessState", "db"), include.split(",").map(String::trim).toSet(), include)
    }

    @Test
    fun `the liveness group includes livenessState and not db`() {
        val include = groupInclude("liveness").split(",").map(String::trim)

        assertTrue("livenessState" in include, "The liveness group does not include livenessState: $include")
        assertFalse("db" in include, "The liveness group includes db: $include")
    }

    @Test
    fun `probes are enabled`() {
        assertEquals("true", settings.getProperty("management.endpoint.health.probes.enabled"))
    }

    private fun probePath(probe: String): String {
        val match =
            Regex("""(?m)^[ \t]*${Regex.escape(probe)}:[ \t]*\n[ \t]+httpGet: \{[^}]*\bpath: ([^,}\s]+)""")
                .find(template)

        return checkNotNull(match) { "The chart has no httpGet path in $probe. Read apps/grants/charts/workload/templates/grants.yaml." }
            .groupValues[1]
    }

    private fun groupInclude(group: String): String {
        val name = "management.endpoint.health.group.$group.include"

        return checkNotNull(settings.getProperty(name)) { "application.yaml gives no $name. Read apps/grants/src/main/resources/application.yaml." }
    }
}
