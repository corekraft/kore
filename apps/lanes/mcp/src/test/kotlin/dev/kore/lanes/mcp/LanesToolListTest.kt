package dev.kore.lanes.mcp

import java.nio.file.Files
import java.nio.file.Path
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class LanesToolListTest {
    @Test
    fun `lists tools without merge in any name or description and with an OpenAPI call under each`() {
        val tools = defaultTools()
        val operations = openApiOperations()

        assertThat(tools.map { it.name }).containsExactly(
            "read_weights",
            "read_queue",
            "set_weight",
            "order_queue",
            "next_claim",
            "give_back_claim",
        )
        for (tool in tools) {
            assertThat(tool.name.lowercase()).describedAs("name of ${tool.name}").doesNotContain("merge")
            assertThat(tool.description.lowercase()).describedAs("description of ${tool.name}").doesNotContain("merge")
            assertThat(operations)
                .describedAs("OpenAPI operations of Lanes, for ${tool.name} (${tool.method} ${tool.path})")
                .contains("${tool.method} ${tool.path}")
        }
    }

    private fun openApiOperations(): Set<String> {
        val operations = mutableSetOf<String>()
        Files.list(apiDirectory()).use { files ->
            files.filter { it.fileName.toString().endsWith(".openapi.yaml") }.forEach { file ->
                var path: String? = null
                for (line in Files.readAllLines(file)) {
                    Regex("^  (/\\S+):$").find(line)?.let { path = it.groupValues[1] }
                    Regex("^    (get|put|post|delete|patch):$").find(line)?.let {
                        path?.let { current -> operations += "${it.groupValues[1].uppercase()} $current" }
                    }
                }
            }
        }
        return operations
    }

    private fun apiDirectory(): Path {
        var directory: Path? = Path.of("").toAbsolutePath()
        while (directory != null) {
            val candidate = directory.resolve("api")
            if (Files.exists(candidate.resolve("weights.openapi.yaml"))) return candidate
            directory = directory.parent
        }
        error("No Lanes api folder with weights.openapi.yaml is above ${Path.of("").toAbsolutePath()}.")
    }
}
