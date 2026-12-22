package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.IOException
import java.nio.file.Files
import java.util.concurrent.TimeUnit

class AteProcess(
    private val settings: AgentRuntimeSettings.Substrate,
    private val program: String = settings.command,
) : AteCommand {
    override fun run(arguments: List<String>): AteResult {
        val output = Files.createTempFile("ate-", ".out")
        val errors = Files.createTempFile("ate-", ".err")
        try {
            val builder = ProcessBuilder(listOf(program, "--kubeconfig", settings.kubeconfig) + arguments)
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
                        "The command $program cannot run. " +
                            "Set agent-runtime.substrate.command and agent-runtime.substrate.kubectl to the paths of the tools.",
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
