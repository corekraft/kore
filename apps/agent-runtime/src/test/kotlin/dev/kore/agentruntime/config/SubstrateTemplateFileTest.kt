package dev.kore.agentruntime.config

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import dev.kore.agentruntime.substrate.withTemplateFile
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import java.nio.file.Path
import kotlin.io.path.writeText
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.context.ConfigurableApplicationContext

private const val TEMPLATE = """{"metadata":{"atespace":"trial-space","name":"sandbox-0123456789ab"}}"""

class SubstrateTemplateFileTest {
    @TempDir
    lateinit var directory: Path

    private fun file(text: String): String =
        directory.resolve("actor-template.json").apply { writeText(text) }.toString()

    private fun started(vararg settings: String): ConfigurableApplicationContext {
        val complete = arrayOf(
            "--server.port=0",
            "--agent-runtime.substrate.kubeconfig=/nonexistent/kubeconfig",
            "--agent-runtime.substrate.command=/nonexistent/kubectl-ate",
            "--agent-runtime.substrate.router=router.invalid:443",
            "--agent-runtime.substrate.endpoint=api.invalid:443",
            "--agent-runtime.substrate.token-file=build.gradle.kts",
            "--agent-runtime.substrate.router-credentials=build.gradle.kts",
            "--agent-runtime.substrate.router-ca=build.gradle.kts",
            "--agent-runtime.substrate.records=$directory",
        )
        return SpringApplicationBuilder(Application::class.java, TestArchiveConfig::class.java, SubstrateOn::class.java)
            .run(*complete, *settings)
    }

    private fun refusal(vararg settings: String): String {
        val refused = assertThrows(Exception::class.java) { started(*settings).close() }
        return generateSequence(refused as Throwable) { it.cause }.mapNotNull { it.message }.joinToString(" ")
    }

    private fun assertNames(message: String, vararg named: String) =
        named.forEach { assertTrue(it in message, "\"$it\" is not in: $message") }

    @Test
    fun `the template file gives the atespace and the name of the actor template`() {
        val read = AgentRuntimeSettings.Substrate(templateFile = file(TEMPLATE)).withTemplateFile()

        assertEquals("trial-space", read.atespace)
        assertEquals("sandbox-0123456789ab", read.template)
    }

    @Test
    fun `with only the template file for the atespace and the template, the service starts`() {
        started("--agent-runtime.substrate.template-file=${file(TEMPLATE)}").use {
            assertInstanceOf(SubstrateSandboxCluster::class.java, it.getBean(SandboxCluster::class.java))
        }
    }

    @Test
    fun `with no template file at the path, the service does not start and names the fields`() {
        val absent = directory.resolve("actor-template.json")

        val message = refusal("--agent-runtime.substrate.template-file=$absent")

        assertNames(message, "template-file names no readable file: $absent", "metadata.atespace", "metadata.name")
    }

    @Test
    fun `with a template file that is no JSON, the service does not start and names the fields`() {
        val message = refusal("--agent-runtime.substrate.template-file=${file("atespace: trial-space")}")

        assertNames(message, "is no JSON", "metadata.atespace", "metadata.name")
    }

    @Test
    fun `with an empty atespace in the template file, the service does not start and names the field`() {
        val text = """{"metadata":{"atespace":"","name":"sandbox-0123456789ab"}}"""

        val message = refusal("--agent-runtime.substrate.template-file=${file(text)}")

        assertNames(message, "gives no metadata.atespace")
    }

    @Test
    fun `with no name in the template file, the service does not start and names the field`() {
        listOf("""{"metadata":{"atespace":"trial-space","name":""}}""", """{"metadata":{"atespace":"trial-space"}}""")
            .forEach { text ->
                val message = refusal("--agent-runtime.substrate.template-file=${file(text)}")

                assertNames(message, "gives no metadata.name")
            }
    }

    @Test
    fun `with a setting that differs from the template file, the service does not start and names both values`() {
        listOf(
            Triple("atespace", "other-space", "trial-space"),
            Triple("template", "other-template", "sandbox-0123456789ab"),
        ).forEach { (setting, stated, inFile) ->
            val message = refusal(
                "--agent-runtime.substrate.template-file=${file(TEMPLATE)}",
                "--agent-runtime.substrate.$setting=$stated",
            )

            assertNames(message, "agent-runtime.substrate.$setting is $stated", inFile, "Remove")
        }
    }

    @Test
    fun `with settings that agree with the template file, the service starts`() {
        started(
            "--agent-runtime.substrate.template-file=${file(TEMPLATE)}",
            "--agent-runtime.substrate.atespace=trial-space",
            "--agent-runtime.substrate.template=sandbox-0123456789ab",
        ).use {
            assertInstanceOf(SubstrateSandboxCluster::class.java, it.getBean(SandboxCluster::class.java))
        }
    }

    @Test
    fun `with the flag off, a template file that is not there does not stop the start`() {
        val absent = directory.resolve("actor-template.json")

        SpringApplicationBuilder(Application::class.java, TestArchiveConfig::class.java)
            .run("--server.port=0", "--agent-runtime.substrate.template-file=$absent")
            .use { assertTrue(it.isActive) }
    }
}
