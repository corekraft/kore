package dev.kore.agentruntimedemo

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.File
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.boot.context.properties.bind.BindHandler
import org.springframework.boot.context.properties.bind.Bindable
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.bind.handler.NoUnboundElementsBindHandler
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource
import org.yaml.snakeyaml.Yaml

class TrialManifestTest {
    private val containers: List<Map<*, *>> = Yaml()
        .loadAll(File("demo/substrate/service.yaml").readText())
        .filterIsInstance<Map<*, *>>()
        .single { it["kind"] == "Deployment" }
        .let { ((it["spec"] as Map<*, *>)["template"] as Map<*, *>)["spec"] as Map<*, *> }
        .let { (it["containers"] as List<*>).map { container -> container as Map<*, *> } }

    @Test
    fun `the trial runs one container that drops each capability`() {
        val context = containers.single()["securityContext"] as Map<*, *>

        assertEquals(listOf("ALL"), (context["capabilities"] as Map<*, *>)["drop"])
    }

    @Test
    fun `each Substrate setting that the trial gives is a setting of the service`() {
        val prefix = "--agent-runtime.substrate."
        val given = (containers.single()["args"] as List<*>).map { it as String }.filter { it.startsWith(prefix) }
        val source = MapConfigurationPropertySource(
            given.associate { it.removePrefix("--").substringBefore('=') to it.substringAfter('=') },
        )

        assertEquals(9, given.size)
        assertDoesNotThrow {
            Binder(source).bind(
                "agent-runtime.substrate",
                Bindable.of(AgentRuntimeSettings.Substrate::class.java),
                NoUnboundElementsBindHandler(BindHandler.DEFAULT),
            )
        }
    }
}
