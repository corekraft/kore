package dev.kore.lanes.shadow

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.nio.file.Path
import java.util.concurrent.TimeUnit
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
        val claims = HttpClaimsApiClient("https://lanes.test/", "tok-1", transport).openClaims()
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
        assertThatThrownBy { HttpClaimsApiClient("https://lanes.test", "tok-secret", transport).openClaims() }
            .isInstanceOf(ShadowRefusal::class.java)
            .hasMessageContaining("403")
            .hasMessageContaining("forbidden")
            .hasMessageContaining("read scope")
            .hasMessageNotContaining("tok-secret")
    }

    @Test
    fun `refuses an api address that is not https except localhost and 127 point 0 point 0 point 1`() {
        val transport = FakeClaimsTransport(200, """{"claims":[]}""")
        assertThatThrownBy { HttpClaimsApiClient("http://lanes.test", "tok-secret", transport).openClaims() }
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
            assertThat(HttpClaimsApiClient(base, "tok-1", allowed).openClaims()).isEmpty()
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
    fun `refuses a bd command that does not exit within 10 seconds and destroys it`() {
        val process = HangingProcess()
        assertThatThrownBy {
            runProcess(
                listOf("bd", "list", "--status", "in_progress", "--flat", "--brief", "--json", "--limit", "0"),
                start = { process },
            )
        }
            .isInstanceOf(ShadowRefusal::class.java)
            .hasMessageContaining("bd list")
            .hasMessageContaining("10 seconds")
            .hasMessageContaining("rerun lanes-shadow")
        assertThat(process.destroyed).isTrue()
        assertThat(process.waitedSeconds).isEqualTo(10L)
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

private class FakeCommandRunner(private val answer: CommandResult) : CommandRunner {
    val calls = mutableListOf<List<String>>()
    override fun run(args: List<String>): CommandResult {
        if (!args.contains("list")) throw AssertionError("lanes-shadow wrote to bd: ${args.joinToString(" ")}")
        calls.add(args)
        return answer
    }
}

private class HangingProcess : Process() {
    var destroyed = false
    var waitedSeconds: Long? = null

    override fun getOutputStream(): OutputStream = ByteArrayOutputStream()

    override fun getInputStream(): InputStream = ByteArrayInputStream(ByteArray(0))

    override fun getErrorStream(): InputStream = ByteArrayInputStream(ByteArray(0))

    override fun waitFor(): Int = throw AssertionError("runProcess must wait with the 10-second time limit")

    override fun waitFor(timeout: Long, unit: TimeUnit): Boolean {
        waitedSeconds = unit.toSeconds(timeout)
        return false
    }

    override fun exitValue(): Int = throw IllegalStateException("the process still runs")

    override fun destroy() {
        destroyed = true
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
