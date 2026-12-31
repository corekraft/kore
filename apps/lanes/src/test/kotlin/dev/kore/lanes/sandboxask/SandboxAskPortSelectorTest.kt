package dev.kore.lanes.sandboxask

import dev.kore.lanes.flags.FlagSource
import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class SandboxAskPortSelectorTest {
    private val flagOn: FlagSource = { flagName -> flagName == "lanes-claims" }
    private val flagOff: FlagSource = { false }
    private val ask = SandboxAskRequest("lanes", "lanes", "leaf-31", false)
    private val connectTimeout = Duration.ofSeconds(2)
    private val requestTimeout = Duration.ofSeconds(10)

    @Test
    fun `selects the real port on the first ask when the flag is on and the base URL is set`() {
        val built = mutableListOf<String>()
        val port = SandboxAskPortSelector(
            flagOn,
            "http://agent-runtime.test",
            {},
            connectTimeout,
            requestTimeout,
            portFor = { baseUrl, _, _ ->
                built += baseUrl
                FakeSandboxAskPort()
            },
        ).select()

        assertThat(port).isInstanceOf(FlagGatedSandboxAskPort::class.java)
        assertThat(built).isEmpty()
        val result = port.ask("c-1", ask)
        assertThat(result).isInstanceOf(SandboxAskResult.Done::class.java)
        assertThat(built).containsExactly("http://agent-runtime.test")
    }

    @Test
    fun `passes the connect and request timeouts to the port builder`() {
        val seen = mutableListOf<Pair<Duration, Duration>>()
        val configuredConnect = Duration.ofSeconds(3)
        val configuredRequest = Duration.ofSeconds(7)
        val port = SandboxAskPortSelector(
            flagOn,
            "http://agent-runtime.test",
            {},
            connectTimeout = configuredConnect,
            requestTimeout = configuredRequest,
            portFor = { _, connect, request ->
                seen += connect to request
                FakeSandboxAskPort()
            },
        ).select()

        port.ask("c-1", ask)

        assertThat(seen).containsExactly(configuredConnect to configuredRequest)
    }

    @Test
    fun `refuses every ask and logs one line when the flag is on and the base URL is absent`() {
        val lines = mutableListOf<String>()
        val port = SandboxAskPortSelector(flagOn, "", lines::add, connectTimeout, requestTimeout).select()

        val refusal = port.ask("c-1", ask) as SandboxAskResult.Refused
        assertThat(refusal.code).isEqualTo("agent-runtime-base-url-absent")
        assertThat(refusal.message).contains("lanes.agent-runtime.base-url")
        assertThat(lines).hasSize(1)
        assertThat(lines.single()).contains("lanes.agent-runtime.base-url")
    }

    @Test
    fun `refuses an ask with not-enabled and reads nothing while the flag is off, then selects the real port when the flag turns on`() {
        var on = false
        val flag: FlagSource = { flagName -> on && flagName == "lanes-claims" }
        val built = mutableListOf<String>()
        val port = SandboxAskPortSelector(
            flag,
            "http://agent-runtime.test",
            {},
            connectTimeout,
            requestTimeout,
            portFor = { baseUrl, _, _ ->
                built += baseUrl
                FakeSandboxAskPort()
            },
        ).select()

        val refusal = port.ask("c-1", ask) as SandboxAskResult.Refused
        assertThat(refusal.code).isEqualTo("not-enabled")
        assertThat(refusal.next).contains("Turn the flag lanes-claims on")
        val release = port.release("sbx-1") as SandboxReleaseResult.Refused
        assertThat(release.code).isEqualTo("not-enabled")
        assertThat(release.next).contains("Turn the flag lanes-claims on")
        assertThat(built).isEmpty()

        on = true
        val result = port.ask("c-1", ask)
        assertThat(result).isInstanceOf(SandboxAskResult.Done::class.java)
        assertThat(port.release("sbx-1")).isEqualTo(SandboxReleaseResult.Done)
        assertThat(built).containsExactly("http://agent-runtime.test")
    }
}
