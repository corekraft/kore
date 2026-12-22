package dev.kore.agentruntime.settings

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.source.ConfigurationPropertySource
import org.springframework.boot.context.properties.source.ConfigurationPropertySources
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource
import org.springframework.boot.env.YamlPropertySourceLoader
import org.springframework.core.io.ClassPathResource

class AgentRuntimeSettingsTest {
    private val defaults: List<ConfigurationPropertySource> =
        ConfigurationPropertySources
            .from(YamlPropertySourceLoader().load("application", ClassPathResource("application.yaml")))
            .toList()

    private fun bind(vararg overrides: Pair<String, String>): AgentRuntimeSettings {
        val replacing = MapConfigurationPropertySource(overrides.toMap())
        return Binder(listOf(replacing) + defaults)
            .bind("agent-runtime", AgentRuntimeSettings::class.java)
            .get()
    }

    @Test
    fun `standard size is 4 vCPU and 4 GiB`() {
        assertEquals(SandboxSize("standard", 4, 4), bind().sizes.standard)
    }

    @Test
    fun `live size is 4 vCPU and 6 GiB`() {
        assertEquals(SandboxSize("live", 4, 6), bind().sizes.live)
    }

    @Test
    fun `the warm pool is 2`() {
        assertEquals(2, bind().warmPool)
    }

    @Test
    fun `the factory quota is 8 and any other suborg quota is 0`() {
        val settings = bind()

        assertEquals(8, settings.quotaOf("factory"))
        assertEquals(0, settings.quotaOf("a-suborg-with-no-entry"))
    }

    @Test
    fun `a held agent sandbox ends after 2 hours idle or 24 hours alive`() {
        val expiry = bind().expiry

        assertEquals(2, expiry.idleHours)
        assertEquals(24, expiry.aliveHours)
    }

    @Test
    fun `the default RuntimeClass is kata-clh-runtime-rs-writer-4gi`() {
        assertEquals("kata-clh-runtime-rs-writer-4gi", bind().pod.runtimeClassName)
    }

    @Test
    fun `a shape has 2 to 7 vCPU, 4 to 6 GiB, 1 to 24 hours and at most 20 names in a list`() {
        val expected =
            AgentRuntimeSettings.ShapeLimits(
                vcpu = AgentRuntimeSettings.Bounds(2, 7),
                memoryGiB = AgentRuntimeSettings.Bounds(4, 6),
                timeLimitHours = AgentRuntimeSettings.Bounds(1, 24),
                maxNames = 20,
            )

        assertEquals(expected, bind().shapeLimits)
        assertEquals(expected, AgentRuntimeSettings.ShapeLimits())
    }

    @Test
    fun `a shape limit in the properties replaces its default with no code change`() {
        val limits =
            bind(
                "agent-runtime.shape-limits.memory-gib.max" to "8",
                "agent-runtime.shape-limits.max-names" to "5",
            ).shapeLimits

        assertEquals(AgentRuntimeSettings.Bounds(4, 8), limits.memoryGiB)
        assertEquals(5, limits.maxNames)
    }

    @Test
    fun `the service images come from the cloudnative-pg repository unless a setting names a mirror`() {
        assertEquals("ghcr.io/cloudnative-pg", bind().serviceImageRepository)
        assertEquals(
            "registry.invalid/mirror",
            bind("agent-runtime.service-image-repository" to "registry.invalid/mirror").serviceImageRepository,
        )
    }

    @Test
    fun `the default RuntimeClass is kata-clh-runtime-rs-writer-4gi`() {
        assertEquals("kata-clh-runtime-rs-writer-4gi", bind().pod.runtimeClassName)
    }

    @Test
    fun `a shape has 2 to 7 vCPU, 4 to 6 GiB, 1 to 24 hours and at most 20 names in a list`() {
        val expected =
            AgentRuntimeSettings.ShapeLimits(
                vcpu = AgentRuntimeSettings.Bounds(2, 7),
                memoryGiB = AgentRuntimeSettings.Bounds(4, 6),
                timeLimitHours = AgentRuntimeSettings.Bounds(1, 24),
                maxNames = 20,
            )

        assertEquals(expected, bind().shapeLimits)
        assertEquals(expected, AgentRuntimeSettings.ShapeLimits())
    }

    @Test
    fun `a shape limit in the properties replaces its default with no code change`() {
        val limits =
            bind(
                "agent-runtime.shape-limits.memory-gib.max" to "8",
                "agent-runtime.shape-limits.max-names" to "5",
            ).shapeLimits

        assertEquals(AgentRuntimeSettings.Bounds(4, 8), limits.memoryGiB)
        assertEquals(5, limits.maxNames)
    }

    @Test
    fun `a value in the properties replaces a default with no code change`() {
        val settings =
            bind(
                "agent-runtime.sizes.standard.vcpu" to "3",
                "agent-runtime.warm-pool" to "5",
                "agent-runtime.quotas.factory" to "12",
                "agent-runtime.quotas-default" to "1",
                "agent-runtime.expiry.idle-hours" to "4",
            )

        assertEquals(SandboxSize("standard", 3, 4), settings.sizes.standard)
        assertEquals(5, settings.warmPool)
        assertEquals(12, settings.quotaOf("factory"))
        assertEquals(1, settings.quotaOf("a-suborg-with-no-entry"))
        assertEquals(4, settings.expiry.idleHours)
        assertEquals(24, settings.expiry.aliveHours)
    }
}
