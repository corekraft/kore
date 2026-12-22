package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.IOException
import java.nio.file.Files
import java.util.concurrent.TimeUnit

class AteProcess(private val settings: AgentRuntimeSettings.Substrate) : AteCommand {
    override fun run(arguments: List<String>): AteResult {
        val output = Files.createTempFile("ate-", ".out")
        val errors = Files.createTempFile("ate-", ".err")
        try {
            val builder = ProcessBuilder(listOf(settings.command, "--kubeconfig", settings.kubeconfig) + arguments)
                .redirectOutput(output.toFile())
                .redirectError(errors.toFile())
            builder.environment().clear()
            builder.environment()["PATH"] = "/usr/bin:/bin"
            builder.environment()["HOME"] = System.getProperty("java.io.tmpdir")
            builder.environment()["KUBECONFIG"] = settings.kubeconfig
            val process =
                try {
                    builder.start()
                } catch (_: IOException) {
                    throw SubstrateFailed(
                        "The command ${settings.command} cannot run. " +
                            "Set agent-runtime.substrate.command to the path of kubectl-ate.",
                    )
                }
            if (!process.waitFor(settings.timeoutSeconds, TimeUnit.SECONDS)) {
                process.destroyForcibly()
                return AteResult(1, "", "Error: no answer after ${settings.timeoutSeconds} seconds")
            }
            return AteResult(process.exitValue(), Files.readString(output), Files.readString(errors))
        } finally {
            Files.deleteIfExists(output)
            Files.deleteIfExists(errors)
        }
    }
}
