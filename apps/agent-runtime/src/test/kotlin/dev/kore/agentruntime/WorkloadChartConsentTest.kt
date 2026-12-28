package dev.kore.agentruntime

import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.yaml.snakeyaml.Yaml

private const val CONSENT_VALUES = """consent:
  number: 1
  person: made-up-person
  sandbox: sbx-1
  clients: [agent-nonprod-lane]
  queue: made-up-queue
  start: "2027-01-10T09:00:00Z"
  end: "2027-01-11T09:00:00Z"
  maxTickets: 25
"""

class WorkloadChartConsentTest {
    private val command = listOf(
        "mise", "exec", "helm@4.3.1", "--",
        "helm", "template", "agent-runtime", "charts/workload", "--namespace", "agent-runtime",
    )

    @Test
    fun `renders the consent in its own ConfigMap, mounts it read only, and runs one replica`(@TempDir folder: Path) {
        val values = folder.resolve("values.yaml")
        Files.writeString(values, CONSENT_VALUES)
        val output = folder.resolve("render.yaml")
        val errors = folder.resolve("errors.txt")

        val helm = ProcessBuilder(command + listOf("--values", values.toString()))
            .redirectOutput(output.toFile())
            .redirectError(errors.toFile())
            .start()

        assertTrue(helm.waitFor(5, TimeUnit.MINUTES), "helm did not end in 5 minutes. Run the command by hand.")
        assertEquals(0, helm.exitValue(), "helm failed: ${Files.readString(errors)}")
        val documents = Yaml().loadAll(Files.readString(output)).mapNotNull { it as? Map<*, *> }
        val deployment = documents.single { it["kind"] == "Deployment" }
        val consent = documents.single { it["kind"] == "ConfigMap" && it.at("metadata", "name") == "agent-runtime-consent" }

        assertEquals(1, deployment.at("spec", "replicas"))
        assertTrue(checkNotNull(consent.at("data", "consent.json")).toString().contains("made-up-person"))
        val container = (deployment.at("spec", "template", "spec", "containers") as List<*>).single() as Map<*, *>
        assertTrue((container["env"] as List<*>).any { it.at("name") == "AGENTRUNTIME_CONSENTFILE" })
        assertTrue((container["volumeMounts"] as List<*>).any { it.at("name") == "consent" && it.at("readOnly") == true })
        assertTrue((deployment.at("spec", "template", "spec", "volumes") as List<*>).any { it.at("name") == "consent" })
    }

    @Test
    fun `a chart without a consent renders no consent part`(@TempDir folder: Path) {
        val values = folder.resolve("values.yaml")
        Files.writeString(values, "")
        val output = folder.resolve("render.yaml")
        val errors = folder.resolve("errors.txt")

        val helm = ProcessBuilder(command + listOf("--values", values.toString()))
            .redirectOutput(output.toFile())
            .redirectError(errors.toFile())
            .start()

        assertTrue(helm.waitFor(5, TimeUnit.MINUTES), "helm did not end in 5 minutes. Run the command by hand.")
        assertEquals(0, helm.exitValue(), "helm failed: ${Files.readString(errors)}")
        val render = Files.readString(output)
        val documents = Yaml().loadAll(render).mapNotNull { it as? Map<*, *> }

        assertTrue(documents.any { it["kind"] == "Deployment" }, "The render has no Deployment, so the check below would pass on an empty render. Run the command by hand.")
        assertFalse(render.contains("consent", ignoreCase = true), "The render without a consent value still names consent. Search the render for consent and remove each part that renders it.")
    }

    private fun Any?.at(vararg keys: String): Any? = keys.fold(this) { node, key -> (node as? Map<*, *>)?.get(key) }
}
