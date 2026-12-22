package dev.kore.agentruntime.substrate

import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.io.IOException
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import tools.jackson.databind.json.JsonMapper

private const val LOOPBACK = "127.0.0.1"
private const val ACTOR_PORT = 80
private const val CONNECT_MILLIS = 500
private const val RETRY_MILLIS = 200L
private const val OPEN_SECONDS = 20L

class AteProxyChannel(private val settings: AgentRuntimeSettings.Substrate) : ActorChannel {
    private val json = JsonMapper.builder().build()
    private val client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build()

    override fun run(actor: String, command: String): CommandResult {
        val port = ServerSocket(0).use { it.localPort }
        val arguments = listOf(
            settings.command, "--kubeconfig", settings.kubeconfig,
            "proxy", "actor", actor, "-a", settings.atespace, "--address", LOOPBACK, "$port:$ACTOR_PORT",
        )
        val builder = ProcessBuilder(arguments)
            .redirectOutput(ProcessBuilder.Redirect.DISCARD)
            .redirectError(ProcessBuilder.Redirect.DISCARD)
        builder.environment().clear()
        builder.environment()["PATH"] = "/usr/bin:/bin"
        builder.environment()["HOME"] = System.getProperty("java.io.tmpdir")
        builder.environment()["KUBECONFIG"] = settings.kubeconfig
        val proxy = try {
            builder.start()
        } catch (_: IOException) {
            throw SubstrateFailed("The command ${settings.command} cannot run. Set agent-runtime.substrate.command.")
        }
        try {
            awaitOpen(port, proxy, actor)
            return send(port, actor, command)
        } finally {
            proxy.destroy()
        }
    }

    private fun awaitOpen(port: Int, proxy: Process, actor: String) {
        val deadline = System.nanoTime() + Duration.ofSeconds(OPEN_SECONDS).toNanos()
        while (System.nanoTime() < deadline && proxy.isAlive) {
            try {
                Socket().use { it.connect(InetSocketAddress(LOOPBACK, port), CONNECT_MILLIS) }
                return
            } catch (_: IOException) {
                Thread.sleep(RETRY_MILLIS)
            }
        }
        throw SubstrateFailed("No proxy to the actor $actor opened. Run kubectl-ate get actor $actor to see its state.")
    }

    private fun send(port: Int, actor: String, command: String): CommandResult {
        val body = json.writeValueAsString(mapOf("command" to listOf("sh", "-c", command)))
        val request = HttpRequest.newBuilder(URI.create("http://$LOOPBACK:$port/process"))
            .timeout(Duration.ofSeconds(settings.timeoutSeconds))
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body))
            .build()
        val answer = try {
            client.send(request, HttpResponse.BodyHandlers.ofString())
        } catch (error: IOException) {
            throw SubstrateFailed(
                "The actor $actor gave no answer (${error.javaClass.simpleName}). The command may have run; " +
                    "check before you send it again.",
            )
        }
        if (answer.statusCode() != 200) {
            throw SubstrateFailed("The actor $actor answered ${answer.statusCode()} to the command.")
        }
        val result = json.readTree(answer.body())
        return CommandResult(
            result.path("stdout").asString(""),
            result.path("stderr").asString(""),
            result.path("exitCode").asInt(-1),
        )
    }
}
