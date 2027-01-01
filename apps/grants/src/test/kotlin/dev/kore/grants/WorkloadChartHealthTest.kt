package dev.kore.grants

import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean
import org.springframework.core.io.ClassPathResource
import tools.jackson.databind.json.JsonMapper

class WorkloadChartHealthTest {
    private val template = Path.of("charts/workload/templates/grants.yaml").toFile().readText()
    private val settings =
        YamlPropertiesFactoryBean()
            .apply { setResources(ClassPathResource("application.yaml")) }
            .`object`!!

    @Test
    fun `the readiness probe asks the readiness path`() {
        assertEquals(
            "/actuator/health/readiness",
            probePath("readinessProbe"),
            "The readiness probe does not ask /actuator/health/readiness. Read apps/grants/charts/workload/templates/grants.yaml and set the readinessProbe httpGet path to /actuator/health/readiness.",
        )
    }

    @Test
    fun `the liveness probe asks the liveness path`() {
        assertEquals(
            "/actuator/health/liveness",
            probePath("livenessProbe"),
            "The liveness probe does not ask /actuator/health/liveness. Read apps/grants/charts/workload/templates/grants.yaml and set the livenessProbe httpGet path to /actuator/health/liveness.",
        )
    }

    @Test
    fun `the readiness group includes readinessState and db`() {
        val include = groupInclude("readiness")

        assertEquals(
            setOf("readinessState", "db"),
            include.split(",").map(String::trim).toSet(),
            "The readiness group does not include readinessState and db: $include. Read apps/grants/src/main/resources/application.yaml and set management.endpoint.health.group.readiness.include to readinessState,db.",
        )
    }

    @Test
    fun `the liveness group includes livenessState and not db`() {
        val include = groupInclude("liveness").split(",").map(String::trim)

        assertTrue(
            "livenessState" in include,
            "The liveness group does not include livenessState: $include. Read apps/grants/src/main/resources/application.yaml and set management.endpoint.health.group.liveness.include to livenessState.",
        )
        assertFalse(
            "db" in include,
            "The liveness group includes db: $include. Read apps/grants/src/main/resources/application.yaml and remove db from management.endpoint.health.group.liveness.include.",
        )
    }

    @Test
    fun `probes are enabled`() {
        assertEquals(
            "true",
            settings.getProperty("management.endpoint.health.probes.enabled"),
            "Kubernetes probes are not enabled. Read apps/grants/src/main/resources/application.yaml and set management.endpoint.health.probes.enabled to true.",
        )
    }

    @Test
    fun `the grants-service flag gates the Grants app folder`() {
        val flags = JsonMapper().readTree(Path.of("../../infra/catalog/flags.yaml").toFile().readText())
        val flag = flags.get("flags").first { it.get("name").asString() == "grants-service" }

        assertEquals(
            1,
            flag.get("gates").size(),
            "The grants-service flag must gate exactly one path. Read infra/catalog/flags.yaml and set the grants-service gates list to the single entry apps/grants/**.",
        )
        assertEquals(
            "apps/grants/**",
            flag.get("gates").get(0).asString(),
            "The grants-service flag does not gate apps/grants/**. Read infra/catalog/flags.yaml and set the grants-service gates entry to apps/grants/**.",
        )
    }

    private fun probePath(probe: String): String {
        val match =
            Regex("""(?m)^[ \t]*${Regex.escape(probe)}:[ \t]*\n[ \t]+httpGet: \{[^}]*\bpath: ([^,}\s]+)""")
                .find(template)

        return checkNotNull(match) {
            "The chart has no httpGet path in $probe. Read apps/grants/charts/workload/templates/grants.yaml and set $probe to an httpGet probe with a path."
        }
            .groupValues[1]
    }

    private fun groupInclude(group: String): String {
        val name = "management.endpoint.health.group.$group.include"

        return checkNotNull(settings.getProperty(name)) {
            "application.yaml gives no $name. Read apps/grants/src/main/resources/application.yaml and set $name to the probe states the test names."
        }
    }
}
