package dev.kore.agentruntime

import java.nio.file.Files
import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class ImageBuildTest {
    private fun images(): List<JsonNode> {
        val file = Path.of("images.json")
        assertTrue(Files.exists(file), "No images.json in apps/agent-runtime. Add the list of the images of the service.")
        return JsonMapper.builder().build().readTree(Files.readString(file)).values().toList()
    }

    @Test
    fun `the app declares two public images, the service that Jib builds and the agent sandbox from its Dockerfile`() {
        val declared =
            JsonMapper.builder().build().readTree(
                """
                [
                  {"name": "service", "builder": "jib", "context": ".", "visibility": "public", "carriesPlan": false},
                  {"name": "agent-sandbox", "context": "image", "dockerfile": "image/Dockerfile", "visibility": "public", "carriesPlan": false}
                ]
                """,
            )

        assertEquals(declared.values().toList(), images())
    }

    @Test
    fun `the context of the service image holds an executable gradlew, its wrapper and the build file`() {
        val context = Path.of(images().single { it.path("name").asString() == "service" }.path("context").asString())

        assertTrue(Files.isExecutable(context.resolve("gradlew")), "Add an executable gradlew to apps/agent-runtime.")
        listOf("build.gradle.kts", "gradle/wrapper/gradle-wrapper.jar", "gradle/wrapper/gradle-wrapper.properties")
            .forEach { assertTrue(Files.isRegularFile(context.resolve(it)), "Add $it to apps/agent-runtime.") }
    }

    @Test
    fun `VERSION holds one semver line, which the publish of the image needs`() {
        val file = Path.of("VERSION")

        assertTrue(Files.exists(file), "No VERSION in apps/agent-runtime. Add one line with a semver such as 0.1.0.")
        val text = Files.readString(file)
        assertTrue(Regex("\\d+\\.\\d+\\.\\d+\n").matches(text), "VERSION holds $text. Write one line with a semver such as 0.1.0.")
    }
}
