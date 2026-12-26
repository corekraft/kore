package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.File
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class AteProcessTest {
    private fun process(command: String, endpoint: String = "", tokenFile: String = "") = AteProcess(
        AgentRuntimeSettings.Substrate(
            command = command,
            kubeconfig = "/trial/kubeconfig",
            endpoint = endpoint,
            tokenFile = tokenFile,
        ),
    )

    @Test
    fun `each call names the kubeconfig of Substrate, never the default one`() {
        val answer = process("/bin/echo").run(listOf("get", "actor"))

        assertEquals(AteResult(0, "--kubeconfig /trial/kubeconfig get actor\n", ""), answer)
    }

    @Test
    fun `a set endpoint and token file go with each call`() {
        val answer = process("/bin/echo", "api.invalid:443", "/run/token").run(listOf("get"))

        assertEquals(
            "--kubeconfig /trial/kubeconfig --endpoint api.invalid:443 --token-file /run/token get\n",
            answer.stdout,
        )
    }

    @Test
    fun `a command that cannot run is a failure that says what to set`() {
        val failed = assertThrows(SubstrateFailed::class.java) { process("/nonexistent/kubectl-ate").run(listOf("get")) }

        assertTrue("agent-runtime.substrate.command" in failed.message.orEmpty(), failed.message)
        assertTrue("No such file or directory" in failed.message.orEmpty(), failed.message)
        assertEquals(false, failed.retry)
    }

    @TempDir
    lateinit var folder: Path

    private fun script(body: String): String {
        val file = File(folder.toFile(), "kubectl-ate")
        file.writeText("#!/bin/sh\n$body\n")
        file.setExecutable(true)
        return file.path
    }

    @Test
    fun `a call with no answer in the time limit is ended and is a failure`() {
        val started = File(folder.toFile(), "pid")
        val command = script("echo \$\$ > ${started.path}\nexec sleep 30")
        val settings = AgentRuntimeSettings.Substrate(command = command, timeoutSeconds = 1)

        assertEquals(
            AteResult(1, "", "Error: no answer after 1 seconds", timedOut = true),
            AteProcess(settings).run(listOf("get")),
        )
        ProcessHandle.of(started.readText().trim().toLong()).ifPresent { it.onExit().get(5, TimeUnit.SECONDS) }
    }

    @Test
    fun `the environment of the service does not reach kubectl-ate`() {
        val names = process(script("exec env")).run(emptyList()).stdout.lines()
            .filter { it.isNotBlank() }
            .map { it.substringBefore('=') }
            .toSet()

        assertEquals(setOf("HOME", "KUBECONFIG", "PATH"), names - setOf("PWD", "SHLVL", "_", "OLDPWD"))
    }
}
