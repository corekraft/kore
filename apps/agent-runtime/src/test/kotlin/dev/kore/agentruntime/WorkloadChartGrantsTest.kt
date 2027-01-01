package dev.kore.agentruntime

import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.yaml.snakeyaml.Yaml

private const val GRANTS_VALUES = """features:
  agent-runtime-grants: true
grants:
  baseUrl: https://grants.example
  caFile: /var/run/secrets/grants/ca.pem
"""

private const val GRANTS_OFF_VALUES = """features:
  agent-runtime-grants: false
grants:
  baseUrl: https://grants.example
  caFile: /var/run/secrets/grants/ca.pem
"""

private const val GRANTS_WITHOUT_BASE_URL_VALUES = """features:
  agent-runtime-grants: true
grants:
  caFile: /var/run/secrets/grants/ca.pem
"""

private const val GRANTS_WITHOUT_CA_FILE_VALUES = """features:
  agent-runtime-grants: true
grants:
  baseUrl: https://grants.example
"""

class WorkloadChartGrantsTest {
    private val command = listOf(
        "mise", "exec", "helm@4.3.1", "--",
        "helm", "template", "agent-runtime", "charts/workload", "--namespace", "agent-runtime",
    )
    private val golden = Path.of("src/test/resources/workload-chart-default.golden.yaml")

    @Test
    fun `renders no grants variable while the flag is off, and the same manifests as before`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_OFF_VALUES)

        assertEquals(0, result.exit, "helm failed: ${result.errors}")

        val env = deploymentEnv(result.output)

        val grantsEnv = env.filter { it.at("name").toString().startsWith("AGENTRUNTIME_GRANTS_") }

        assertTrue(grantsEnv.isEmpty(), "The render with the flag off still has grants variables: $grantsEnv")

        assertEquals(
            manifests(Files.readString(golden)),
            manifests(result.output),
            "The render with the flag off changed. Compare it with main's chart and keep the flag off render unchanged.",
        )
    }

    @Test
    fun `renders the grants base address and CA file while the flag is on`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_VALUES)

        assertEquals(0, result.exit, "helm failed: ${result.errors}")

        val grantsEnv = deploymentEnv(result.output)
            .filter { it.at("name").toString().startsWith("AGENTRUNTIME_GRANTS_") }
            .map { it.at("name") to it.at("value") }

        assertEquals(
            listOf(
                "AGENTRUNTIME_GRANTS_BASEURL" to "https://grants.example",
                "AGENTRUNTIME_GRANTS_CAFILE" to "/var/run/secrets/grants/ca.pem",
            ),
            grantsEnv,
        )
    }

    @Test
    fun `refuses the flag on without a base address, naming the value`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_WITHOUT_BASE_URL_VALUES)

        assertNotEquals(0, result.exit, "helm accepted the flag on without grants.baseUrl")

        assertTrue(result.errors.contains("The feature agent-runtime-grants is on, and grants.baseUrl is empty."), "helm failed without naming grants.baseUrl.")

        assertTrue(result.errors.contains("Set grants.baseUrl to the base address of Grants in the values file of kore-agent-runtime, or keep the feature off."))
    }

    @Test
    fun `refuses the flag on without a CA file, naming the value`(@TempDir folder: Path) {
        val result = render(folder, GRANTS_WITHOUT_CA_FILE_VALUES)

        assertNotEquals(0, result.exit, "helm accepted the flag on without grants.caFile")

        assertTrue(result.errors.contains("The feature agent-runtime-grants is on, and grants.caFile is empty."), "helm failed without naming grants.caFile.")

        assertTrue(result.errors.contains("Set grants.caFile to the PEM file of the certificate authority of Grants in the values file of kore-agent-runtime, or keep the feature off."))

        assertFalse(result.output.contains("AGENTRUNTIME_GRANTS_"), "helm rendered grants variables: ${result.output}")
    }

    private data class Render(val exit: Int, val output: String, val errors: String)

    private fun render(folder: Path, valuesText: String): Render {
        val values = folder.resolve("values.yaml")

        Files.writeString(values, valuesText)

        val output = folder.resolve("render.yaml")

        val errors = folder.resolve("errors.txt")

        val helm = ProcessBuilder(command + listOf("--values", values.toString()))
            .redirectOutput(output.toFile())
            .redirectError(errors.toFile())
            .start()

        assertTrue(helm.waitFor(5, TimeUnit.MINUTES), "helm did not end in 5 minutes. Run the command by hand.")

        return Render(helm.exitValue(), Files.readString(output), Files.readString(errors))
    }

    private fun deploymentEnv(render: String): List<Map<*, *>> {
        val documents = Yaml().loadAll(render).mapNotNull { it as? Map<*, *> }

        val deployment = documents.single { it["kind"] == "Deployment" }

        val container = (deployment.at("spec", "template", "spec", "containers") as List<*>).single() as Map<*, *>

        return (container["env"] as List<*>).map { it as Map<*, *> }
    }

    private fun manifests(text: String): List<Any?> = Yaml().loadAll(text).toList()

    private fun Any?.at(vararg keys: String): Any? = keys.fold(this) { node, key -> (node as? Map<*, *>)?.get(key) }
}
