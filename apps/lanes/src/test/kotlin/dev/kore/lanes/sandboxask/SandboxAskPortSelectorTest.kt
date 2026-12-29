package dev.kore.lanes.sandboxask

import dev.kore.lanes.flags.FlagSource
import java.time.Duration
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class SandboxAskPortSelectorTest {
    private val flagOn: FlagSource = { flagName -> flagName == "lanes-claims" }
    private val flagOff: FlagSource = { false }
    private val ask = SandboxAskRequest("factory", "lanes", "lanes", "leaf-31", "caller", false)
    private val connectTimeout = Duration.ofSeconds(2)
    private val requestTimeout = Duration.ofSeconds(10)

    @Test
    fun `uses the REST client when the flag is on and the base URL is set`() {
        val built = mutableListOf<String>()
        val port = SandboxAskPortSelector(
            flagOn,
            "http://agent-runtime.test",
            {},
            connectTimeout,
            requestTimeout,
            portFor = { baseUrl, _, _ ->
                built += baseUrl
                SandboxAskRestClient(baseUrl, java.net.http.HttpClient.newHttpClient(), requestTimeout)
            },
        ).select()

        assertThat(port).isInstanceOf(SandboxAskRestClient::class.java)
        assertThat(built).containsExactly("http://agent-runtime.test")
    }

    @Test
    fun `passes the connect and request timeouts to the port builder`() {
        val seen = mutableListOf<Pair<Duration, Duration>>()
        val configuredConnect = Duration.ofSeconds(3)
        val configuredRequest = Duration.ofSeconds(7)
        SandboxAskPortSelector(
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
    fun `uses the fake port and reads nothing when the flag is off`() {
        val built = mutableListOf<String>()
        val port = SandboxAskPortSelector(
            flagOff,
            "http://agent-runtime.test",
            {},
            connectTimeout,
            requestTimeout,
            portFor = { baseUrl, _, _ ->
                built += baseUrl
                SandboxAskRestClient(baseUrl, java.net.http.HttpClient.newHttpClient(), requestTimeout)
            },
        ).select()

        assertThat(port).isInstanceOf(FakeSandboxAskPort::class.java)
        assertThat(built).isEmpty()
    }
}
