package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.api.refuses
import dev.kore.agentruntime.api.start
import dev.kore.agentruntime.api.withApi
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class SandboxServicesStartTest {
    private val cluster = FakeSandboxCluster()
    private val settings = AgentRuntimeSettings(
        sizes = AgentRuntimeSettings.Sizes(
            AgentRuntimeSettings.Dimensions(2, 4),
            AgentRuntimeSettings.Dimensions(4, 8),
        ),
        warmPool = 0,
        quotas = emptyMap(),
        quotasDefault = 3,
        expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
        links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
        kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
        pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    )
    private val ids = object : SandboxIds {
        override fun next() = "sbx-1"
    }
    private val service =
        SandboxService(cluster, settings, Clock.fixed(Instant.parse("2026-12-22T08:00:00Z"), ZoneOffset.UTC), ids)
    private val request = SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false)

    private fun storedServices(id: String): List<String>? = cluster.find(id)?.spec?.services

    @Test
    fun `a start with no services stores an empty list`() {
        val view = service.start(request)

        assertEquals(emptyList<String>(), storedServices(view.id))
    }

    @Test
    fun `a start with postgresql stores postgresql`() {
        val view = service.start(request.copy(services = listOf("postgresql")))

        assertEquals(listOf("postgresql"), storedServices(view.id))
    }

    @Test
    fun `a service that is named two times counts one time`() {
        val view = service.start(request.copy(services = listOf("postgresql", "postgresql")))

        assertEquals(listOf("postgresql"), storedServices(view.id))
    }

    @Test
    fun `an unknown service is refused and nothing is created`() {
        val refusal = assertThrows(UnknownService::class.java) {
            service.start(request.copy(services = listOf("postgresql", "mysql")))
        }

        assertEquals("blocked: unknown service mysql; ask for one of: postgresql", refusal.message)
        assertEquals(emptyList<SandboxRecord>(), cluster.list("factory"))
    }

    @Test
    fun `the API stores the services of the start request`() = withApi {
        start(body(""","services":["postgresql"]""")).andExpect(status().isCreated)

        assertEquals(listOf("postgresql"), this.service.records("factory").single().spec.services)
    }

    @Test
    fun `the API answers 400 UNKNOWN_SERVICE for an unknown service`() = withApi {
        start(body(""","services":["mysql"]"""))
            .refuses(400, "UNKNOWN_SERVICE", "blocked: unknown service mysql; ask for one of: postgresql")
            .andExpect(jsonPath("$.detail.service").value("mysql"))

        assertEquals(emptyList<SandboxView>(), this.service.list("factory"))
    }

    @Test
    fun `the API answers 400 FIELD_INVALID for a null in services and creates nothing`() = withApi {
        start(body(""","services":[null]"""))
            .refuses(
                400,
                "FIELD_INVALID",
                "The list services holds a null. Send only names of services, such as postgresql, or leave services out.",
            )
            .andExpect(jsonPath("$.detail.field").value("services"))

        assertEquals(emptyList<SandboxView>(), this.service.list("factory"))
    }

    private fun body(extra: String) =
        """{"suborg":"factory","lane":"a6","product":"agent-runtime","idea":"sandboxes","holder":"session-1",""" +
            """"live":false$extra}"""
}
