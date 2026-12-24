package dev.kore.agentruntime.api

import dev.kore.agentruntime.access.Caller
import dev.kore.agentruntime.admission.Admission
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.AdmissionRequest
import dev.kore.agentruntime.config.TestArchiveConfig
import dev.kore.agentruntime.flags.CALLER_TOKENS
import dev.kore.agentruntime.flags.FlagManifest
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.sandbox.CommandResult
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxActions
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.RouterChannel
import jakarta.servlet.http.HttpServletRequest
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.time.Duration
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTimeoutPreemptively
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary

private const val KEY = "dGhlIHNhbXBsZSBub25jZQ=="
private const val ACCEPT = "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
private const val PERSON_HEADER = "X-Test-Person"

private class RoutedCluster(private val channel: RouterChannel) :
    SandboxCluster by FakeSandboxCluster(), SandboxActions {
    override fun suspend(id: String) = Unit

    override fun resume(id: String) = Unit

    override fun run(id: String, command: String): CommandResult = throw SandboxActionUnavailable()

    override fun terminal(id: String, name: String, key: String, rows: Int, cols: Int, person: Boolean) =
        channel.terminal("sandbox-$id", name, key, rows, cols, person)
}

@TestConfiguration
class RoutedSandboxes {
    companion object {
        val router: ServerSocket = ServerSocket(0, 1, InetAddress.getLoopbackAddress())
    }

    @Bean
    @Primary
    fun routedSandboxCluster(): SandboxCluster = RoutedCluster(
        RouterChannel(
            { Socket(router.inetAddress, router.localPort) },
            "router.invalid",
            AgentRuntimeSettings.Substrate(atespace = "trial-space", terminalIdleSeconds = 2, terminalSessions = 3),
        ),
    )

    @Bean
    @Primary
    fun routedCallerResolver(): CallerResolver = object : CallerResolver {
        override fun resolve(request: HttpServletRequest) = Caller("session-1", "factory", emptySet())

        override fun isPerson(request: HttpServletRequest) = request.getHeader(PERSON_HEADER) != null

        override fun isFromPersonClient(request: HttpServletRequest) = isPerson(request)
    }

    @Bean
    @Primary
    fun flagsThatAdmitThePerson(): FlagSource =
        FlagSource { flag, subject -> flag == CALLER_TOKENS || FlagManifest.bundled().isOn(flag, subject) }

    @Bean
    @Primary
    fun openAdmission(): AdmissionPort = object : AdmissionPort {
        override fun admit(request: AdmissionRequest) = Admission.Start

        override fun release(sandboxId: String) = Unit
    }
}

private const val SWITCHED = "HTTP/1.1 101 Switching Protocols\r\nSec-WebSocket-Accept: $ACCEPT\r\n\r\n"

private fun upgrade(id: String) = "GET /api/v1/agent-sandboxes/$id/terminal HTTP/1.1\r\nHost: localhost\r\n" +
    "Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: $KEY\r\n\r\n"

private fun readHead(input: InputStream): String {
    val head = StringBuilder()
    while (!head.endsWith("\r\n\r\n")) head.append(input.read().toChar())
    return head.toString()
}

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ExtendWith(OutputCaptureExtension::class)
@Import(RoutedSandboxes::class, TestArchiveConfig::class)
class TerminalSocketPortTest {
    @LocalServerPort
    var port = 0

    @Autowired
    lateinit var service: SandboxService

    private fun routed(): CompletableFuture<Socket> = CompletableFuture.supplyAsync {
        RoutedSandboxes.router.accept().also {
            readHead(it.getInputStream())
            it.getOutputStream().write(SWITCHED.toByteArray())
        }
    }

    private fun attachAsThePerson(id: String): Pair<Socket, String> {
        val client = Socket("localhost", port)
        client.soTimeout = 5000
        val head = "GET /api/v1/agent-sandboxes/$id/terminal HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\n" +
            "Upgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: $KEY\r\n$PERSON_HEADER: yes\r\n\r\n"
        client.getOutputStream().write(head.toByteArray())
        return client to readHead(client.getInputStream()).substringBefore('\r')
    }

    @Test
    fun `the person attaches again after the router closed, while the first caller still holds its connection`() {
        val request = SandboxRequest("factory", "a6", "agent-runtime", "trial", "lane-writer", false, signIn = true)
        val id = service.start(request).id
        val first = routed()
        val (hanging, opened) = attachAsThePerson(id)

        hanging.use {
            assertTrue(opened.startsWith("HTTP/1.1 101"), opened)
            val (second, refused) = attachAsThePerson(id)
            second.close()
            assertTrue(refused.startsWith("HTTP/1.1 409"), refused)

            first.get(5, TimeUnit.SECONDS).close()
            val next = routed()
            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
            var attempt = attachAsThePerson(id)
            while (attempt.second.startsWith("HTTP/1.1 409") && System.nanoTime() < deadline) {
                attempt.first.close()
                Thread.sleep(20)
                attempt = attachAsThePerson(id)
            }

            assertTrue(attempt.second.startsWith("HTTP/1.1 101"), attempt.second)
            attempt.first.close()
            next.get(5, TimeUnit.SECONDS).close()
        }
    }

    @Test
    fun `a refused attach of the person writes an audit line`(output: CapturedOutput) {
        val id = service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "lane-writer", false)).id

        val (client, answer) = attachAsThePerson(id)
        client.close()

        assertTrue(answer.startsWith("HTTP/1.1 403"), answer)
        val line = "caller=person refused call=GET /api/v1/agent-sandboxes/$id/terminal cause=SANDBOX_NOT_MARKED"
        assertTimeoutPreemptively(Duration.ofSeconds(5)) { while (line !in output.all) Thread.sleep(20) }
    }

    @Test
    fun `the bytes of a terminal pass both ways over the port`() {
        val id = service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)).id
        val peer = CompletableFuture.supplyAsync {
            RoutedSandboxes.router.accept().use { routed ->
                val input = routed.getInputStream()
                val request = readHead(input)
                routed.getOutputStream().write(SWITCHED.toByteArray())
                val typed = input.readNBytes(5).decodeToString()
                routed.getOutputStream().write("screen".toByteArray())
                input.readAllBytes()
                request to typed
            }
        }

        val (answer, shown) = Socket("localhost", port).use { client ->
            client.soTimeout = 5000
            client.getOutputStream().write(upgrade(id).toByteArray())
            val answer = readHead(client.getInputStream())
            client.getOutputStream().write("typed".toByteArray())
            answer to client.getInputStream().readNBytes(6).decodeToString()
        }

        val (request, typed) = peer.get(10, TimeUnit.SECONDS)
        assertTrue(answer.startsWith("HTTP/1.1 101") && "Sec-WebSocket-Accept: $ACCEPT" in answer, answer)
        assertEquals("screen", shown)
        assertEquals("typed", typed)
        assertTrue(request.startsWith("GET /terminal?name=main&rows=24&cols=80 HTTP/1.1\r\n"), request)
        assertTrue("ate-target-actor: trial-space/sandbox-$id\r\n" in request, request)
    }

    @Test
    fun `the service closes its router connection after the router ends the terminal, also while the caller types`() {
        val id = service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)).id
        val sandbox = sandbox(ends = { it.shutdownOutput() })

        Socket("localhost", port).use { client ->
            open(client, id)
            val typing = thread {
                while (!sandbox.isDone) {
                    client.getOutputStream().write('x'.code)
                    Thread.sleep(20)
                }
            }

            sandbox.get(10, TimeUnit.SECONDS)
            typing.join()
        }
    }

    @Test
    fun `a marker typed after the idle limit ended the terminal is not in the sandbox`(output: CapturedOutput) {
        val id = service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)).id
        val ended = CountDownLatch(1)
        val sandbox = sandbox(atEnd = ended::countDown)

        Socket("localhost", port).use { client ->
            open(client, id)
            ended.await(4, TimeUnit.SECONDS)
            client.getOutputStream().write("marker".toByteArray())

            assertEquals("x", sandbox.get(15, TimeUnit.SECONDS))
        }
        assertTrue("the router sent nothing" in output.all)
    }

    @Test
    fun `an ended terminal frees its place while its caller still holds the connection`() {
        val id = service.start(SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)).id
        val held = mutableListOf<Socket>()

        repeat(3) {
            val sandbox = sandbox()
            val answer = open(Socket("localhost", port).also(held::add), id)

            assertTrue(answer.startsWith("HTTP/1.1 101"), answer)
            sandbox.get(10, TimeUnit.SECONDS)
        }
        held.forEach(Socket::close)
    }

    private fun open(client: Socket, id: String): String {
        client.soTimeout = 5000
        client.getOutputStream().write(upgrade(id).toByteArray())
        val answer = readHead(client.getInputStream())
        client.getOutputStream().write('x'.code)
        return answer
    }

    private fun sandbox(atEnd: () -> Unit = {}, ends: (Socket) -> Unit = {}) = CompletableFuture.supplyAsync {
        RoutedSandboxes.router.accept().use { routed ->
            routed.soTimeout = 5000
            val input = routed.getInputStream()
            readHead(input)
            routed.getOutputStream().write(SWITCHED.toByteArray())
            val received = ByteArrayOutputStream()
            received.write(input.read())
            ends(routed)
            input.transferTo(received)
            atEnd()
            received.toString()
        }
    }
}
