package dev.kore.lanes.shadow

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpHandler
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class LanesShadowReadersTest {
    @Test
    fun `reads the open bd claims with the bd list read command and maps leaves and sandboxes`() {
        val runner = FakeCommandRunner(CommandResult(0, """[{"id":"kore-11","assignee":"sbx-1"},{"id":"kore-12","assignee":"sbx-2"}]""", ""))
        val claims = BdCommandClaimReader("/repo/.beads", runner).openClaims()
        assertThat(claims).containsExactly(ShadowClaim(11, "sbx-1"), ShadowClaim(12, "sbx-2"))
        assertThat(runner.calls).containsExactly(
            listOf("bd", "--db", "/repo/.beads", "list", "--status", "in_progress", "--flat", "--brief", "--json", "--limit", "0")
        )
    }

    @Test
    fun `reads the open claims from the API with GET claims open true and maps leaves and sandboxes`() {
        val transport = FakeClaimsTransport(200, """{"claims":[{"leaf":11,"sandbox":"sbx-1"},{"leaf":12,"sandbox":"sbx-2"}]}""")
        val claims = HttpClaimsApiClient("https://lanes.test/", "tok-1", transport = transport).openClaims()
        assertThat(claims).containsExactly(ShadowClaim(11, "sbx-1"), ShadowClaim(12, "sbx-2"))
        assertThat(transport.urls).containsExactly("https://lanes.test/claims?open=true")
        assertThat(transport.headers).isEqualTo(mapOf("Authorization" to "Bearer tok-1", "Accept" to "application/json"))
    }

    @Test
    fun `refuses an API refusal with its status and error and never names the token`() {
        val transport = FakeClaimsTransport(
            403,
            """{"code":"forbidden","message":"The token lacks the read scope","next":"Ask Identity for the read scope, then rerun lanes-shadow."}""",
        )
        assertThatThrownBy { HttpClaimsApiClient("https://lanes.test", "tok-secret", transport = transport).openClaims() }
            .isInstanceOf(ShadowRefusal::class.java)
            .hasMessageContaining("403")
            .hasMessageContaining("forbidden")
            .hasMessageContaining("read scope")
            .hasMessageNotContaining("tok-secret")
    }

    @Test
    fun `refuses an api address that is not https except localhost and 127 point 0 point 0 point 1`() {
        val transport = FakeClaimsTransport(200, """{"claims":[]}""")
        assertThatThrownBy { HttpClaimsApiClient("http://lanes.test", "tok-secret", transport = transport).openClaims() }
            .isInstanceOf(ShadowRefusal::class.java)
            .hasMessageContaining("--api")
            .hasMessageContaining("https")
            .hasMessageNotContaining("tok-secret")
        assertThat(transport.urls).isEmpty()
        assertThatThrownBy { parseShadowArguments(listOf("--api", "http://lanes.test", "--token-file", "/tmp/token"), { null }) }
            .isInstanceOf(ShadowRefusal::class.java)
            .hasMessageContaining("--api")
            .hasMessageContaining("https")
        for (base in listOf("http://localhost:8080", "http://127.0.0.1:8080")) {
            val allowed = FakeClaimsTransport(200, """{"claims":[]}""")
            assertThat(HttpClaimsApiClient(base, "tok-1", transport = allowed).openClaims()).isEmpty()
            assertThat(allowed.urls).containsExactly("$base/claims?open=true")
            assertThat(parseShadowArguments(listOf("--api", base, "--token-file", "/tmp/token"), { null }).apiBase).isEqualTo(base)
        }
    }

    @Test
    fun `refuses a bd item whose id has no leaf number and names only the item id`() {
        val runner = FakeCommandRunner(CommandResult(0, """[{"id":"not-a-leaf","labels":["kore-11"],"assignee":"sbx-1"}]""", ""))
        assertThatThrownBy { BdCommandClaimReader("/repo/.beads", runner).openClaims() }
            .isInstanceOf(ShadowRefusal::class.java)
            .hasMessageContaining("not-a-leaf")
            .hasMessageNotContaining("label")
    }

    @Test
    fun `returns exit code 0 and both outputs of a bd read command that ends normally`() {
        val result = runProcess(
            listOf("sh", "-c", "printf '[{\"id\":\"kore-11\",\"assignee\":\"sbx-1\"}]'; printf 'note' >&2"),
            timeoutSeconds = 1,
        )
        assertThat(result.exitCode).isEqualTo(0)
        assertThat(result.stdout).isEqualTo("""[{"id":"kore-11","assignee":"sbx-1"}]""")
        assertThat(result.stderr).isEqualTo("note")
    }

    @Test
    fun `refuses a bd read command that never ends within 1 second and ends it and its child`() {
        val pidFile = Files.createTempFile("lanes-shadow-pids", ".txt")
        try {
            val script = "echo \$\$ > '$pidFile'; sleep 60 & echo \$! >> '$pidFile'; wait"
            val started = System.nanoTime()
            assertThatThrownBy {
                runProcess(listOf("sh", "-c", script), timeoutSeconds = 1)
            }
                .isInstanceOf(ShadowRefusal::class.java)
                .hasMessageContaining("sh -c $script")
                .hasMessageContaining("1 seconds")
                .hasMessageContaining("rerun lanes-shadow")
            assertThat(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)).isLessThan(3000L)
            val pids = Files.readAllLines(pidFile).map { it.trim().toLong() }
            assertThat(pids).hasSize(2)
            for (pid in pids) {
                val handle = ProcessHandle.of(pid).orElse(null)
                if (handle != null) assertThat(awaitGone(handle)).isTrue()
            }
        } finally {
            destroyPidsIn(pidFile)
            Files.deleteIfExists(pidFile)
        }
    }

    @Test
    fun `refuses a bd read command that ends but leaves a child holding its output within 1 second`() {
        val pidFile = Files.createTempFile("lanes-shadow-child", ".pid")
        try {
            val script = "sleep 60 & echo \$! > '$pidFile'; sleep 0.3"
            val started = System.nanoTime()
            assertThatThrownBy {
                runProcess(listOf("sh", "-c", script), timeoutSeconds = 1)
            }
                .isInstanceOf(ShadowRefusal::class.java)
                .hasMessageContaining("sh -c $script")
                .hasMessageContaining("1 seconds")
                .hasMessageContaining("rerun lanes-shadow")
            assertThat(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)).isLessThan(3000L)
            val childPid = Files.readString(pidFile).trim().toLong()
            val child = ProcessHandle.of(childPid).orElse(null)
            if (child != null) assertThat(awaitGone(child)).isTrue()
        } finally {
            destroyPidsIn(pidFile)
            Files.deleteIfExists(pidFile)
        }
    }

    @Test
    fun `passes a refusal raised inside a limited action to the caller unchanged`() {
        assertThatThrownBy {
            withinLimit("a test action", 1, onTimeout = {}) { throw ShadowRefusal("the same refusal") }
        }
            .isInstanceOf(ShadowRefusal::class.java)
            .hasMessage("the same refusal")
    }

    @Test
    fun `returns the open claims from a real local claims API`() {
        val requested = AtomicReference<String>()
        val authorization = AtomicReference<String>()
        val server = TestClaimsServer { exchange ->
            requested.set(exchange.requestURI.toString())
            authorization.set(exchange.requestHeaders.getFirst("Authorization"))
            val body = """{"claims":[{"leaf":11,"sandbox":"sbx-1"}]}""".toByteArray()
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
            exchange.close()
        }
        try {
            val claims = HttpClaimsApiClient(server.baseUrl, "tok-1", timeoutSeconds = 1).openClaims()
            assertThat(claims).containsExactly(ShadowClaim(11, "sbx-1"))
            assertThat(requested.get()).isEqualTo("/claims?open=true")
            assertThat(authorization.get()).isEqualTo("Bearer tok-1")
        } finally {
            server.close()
        }
    }

    @Test
    fun `refuses a claims API that never answers within 1 second and names the URL`() {
        val release = CountDownLatch(1)
        val server = TestClaimsServer { exchange ->
            release.await()
            exchange.close()
        }
        try {
            val started = System.nanoTime()
            assertThatThrownBy { HttpClaimsApiClient(server.baseUrl, "tok-1", timeoutSeconds = 1).openClaims() }
                .isInstanceOf(ShadowRefusal::class.java)
                .hasMessageContaining(server.claimsUrl)
                .hasMessageContaining("1 seconds")
                .hasMessageContaining("rerun lanes-shadow")
            assertThat(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)).isLessThan(3000L)
        } finally {
            release.countDown()
            server.close()
        }
    }

    @Test
    fun `refuses a claims API that sends headers then stops in the middle of the body within 1 second`() {
        val release = CountDownLatch(1)
        val server = TestClaimsServer { exchange ->
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(200, 100)
            exchange.responseBody.use { body ->
                body.write("{\"claims\":[".toByteArray())
                body.flush()
                release.await()
            }
            exchange.close()
        }
        try {
            val started = System.nanoTime()
            assertThatThrownBy { HttpClaimsApiClient(server.baseUrl, "tok-1", timeoutSeconds = 1).openClaims() }
                .isInstanceOf(ShadowRefusal::class.java)
                .hasMessageContaining(server.claimsUrl)
                .hasMessageContaining("1 seconds")
                .hasMessageContaining("rerun lanes-shadow")
            assertThat(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)).isLessThan(3000L)
        } finally {
            release.countDown()
            server.close()
        }
    }

    @Test
    fun `parses the api, token file, bd database and explained file options`() {
        val settings = parseShadowArguments(
            listOf("--api", "https://lanes.test", "--token-file", "/tmp/token", "--bd", "/repo/.beads", "--explained", "/tmp/explained.txt"),
            { null },
        )
        assertThat(settings).isEqualTo(ShadowSettings("https://lanes.test", Path.of("/tmp/token"), "/repo/.beads", Path.of("/tmp/explained.txt")))
    }
}

private class TestClaimsServer(handler: (HttpExchange) -> Unit) : AutoCloseable {
    private val executor = Executors.newCachedThreadPool { runnable -> Thread(runnable).apply { isDaemon = true } }
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).also { http ->
        http.executor = executor
        http.createContext("/claims", HttpHandler { exchange -> handler(exchange) })
        http.start()
    }
    val baseUrl: String = "http://127.0.0.1:${server.address.port}"
    val claimsUrl: String = "$baseUrl/claims?open=true"

    override fun close() {
        server.stop(0)
        executor.shutdownNow()
    }
}

private fun awaitGone(handle: ProcessHandle, timeoutMillis: Long = 1000L): Boolean {
    val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMillis)
    while (System.nanoTime() < deadline) {
        if (!handle.isAlive) return true
        Thread.sleep(20)
    }
    return !handle.isAlive
}

private fun destroyPidsIn(pidFile: Path) {
    val lines = runCatching { Files.readAllLines(pidFile) }.getOrNull() ?: return
    for (line in lines) {
        val pid = line.trim().toLongOrNull() ?: continue
        runCatching { ProcessHandle.of(pid).ifPresent { it.destroyForcibly() } }
    }
}

private class FakeCommandRunner(private val answer: CommandResult) : CommandRunner {
    val calls = mutableListOf<List<String>>()
    override fun run(args: List<String>): CommandResult {
        if (!args.contains("list")) throw AssertionError("lanes-shadow wrote to bd: ${args.joinToString(" ")}")
        calls.add(args)
        return answer
    }
}

private class FakeClaimsTransport(private val status: Int, private val body: String) : ClaimsHttpTransport {
    val urls = mutableListOf<String>()
    var headers: Map<String, String> = emptyMap()
    override fun get(url: String, headers: Map<String, String>): ClaimsHttpAnswer {
        urls.add(url)
        this.headers = headers
        return ClaimsHttpAnswer(status, body)
    }
}
