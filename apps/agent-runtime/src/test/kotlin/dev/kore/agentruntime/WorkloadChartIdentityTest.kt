package dev.kore.agentruntime

import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.yaml.snakeyaml.Yaml

class WorkloadChartIdentityTest {
    private val command = listOf(
        "mise", "exec", "helm@4.3.1", "--",
        "helm", "template", "agent-runtime", "charts/workload", "--namespace", "agent-runtime",
    )
    private val golden = Path.of("src/test/resources/workload-chart-default.golden.yaml")

    @Test
    fun `renders the same manifests with the default values as before the startup probe value`(@TempDir folder: Path) {
        val output = folder.resolve("render.yaml")
        val errors = folder.resolve("errors.txt")

        val helm = ProcessBuilder(command)
            .redirectOutput(output.toFile())
            .redirectError(errors.toFile())
            .start()

        assertTrue(helm.waitFor(5, TimeUnit.MINUTES), "`${command.joinToString(" ")}` did not end in 5 minutes. Run it by hand.")
        assertEquals(0, helm.exitValue(), "`${command.joinToString(" ")}` failed: ${Files.readString(errors)}")
        assertEquals(
            manifests(golden),
            manifests(output),
            "The default render of the chart changed. If you mean the change, run these in apps/agent-runtime: " +
                "`${command.joinToString(" ")} > $golden`, then `sed -i '/^# Source: /d' $golden`. " +
                "Then run `mise run lint:yaml-flow --fix apps/agent-runtime/$golden`. " +
                "mise runs that task at the repository root, so its path starts there.",
        )
    }

    private fun manifests(file: Path): List<Any?> = Yaml().loadAll(Files.readString(file)).toList()
}
