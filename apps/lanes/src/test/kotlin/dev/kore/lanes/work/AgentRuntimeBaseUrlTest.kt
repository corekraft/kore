package dev.kore.lanes.work

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class AgentRuntimeBaseUrlTest {
    @Test
    fun `refuses a base URL that is http to any host but localhost, loopback or a cluster-internal name, or is not https`() {
        val refused = listOf(
            "http://agent-runtime.example.com",
            "http://agent-runtime.svc.evil.com",
            "http://agent-runtime",
            "http://localhost.evil.com",
            "http://10.0.0.5:8080",
            "ftp://agent-runtime.kore.svc",
        )

        refused.forEach { url ->
            assertThat(AgentRuntimeBaseUrl.refusalOf(url)?.code).`as`(url).isEqualTo("work-base-url-not-https")
        }
    }

    @Test
    fun `accepts http for localhost, loopback, a name ending in svc and a name ending in the full cluster-internal suffix`() {
        val accepted = listOf(
            "http://localhost:8080",
            "http://127.0.0.1:8080",
            "http://[::1]:8080",
            "http://agent-runtime.kore.svc",
            "http://agent-runtime.kore.svc.cluster.local:8080",
        )

        accepted.forEach { url ->
            assertThat(AgentRuntimeBaseUrl.refusalOf(url)).`as`(url).isNull()
        }
    }

    @Test
    fun `accepts https to any host`() {
        listOf("https://agent-runtime.example.com", "https://agent-runtime").forEach { url ->
            assertThat(AgentRuntimeBaseUrl.refusalOf(url)).`as`(url).isNull()
        }
    }

    @Test
    fun `refuses a base URL that has no scheme or no host with work-base-url-invalid`() {
        assertThat(AgentRuntimeBaseUrl.refusalOf("agent-runtime.kore.svc")?.code).isEqualTo("work-base-url-invalid")
        assertThat(AgentRuntimeBaseUrl.refusalOf("http://a b")?.code).isEqualTo("work-base-url-invalid")
    }

    @Test
    fun `names the setting lanes-agent-runtime-base-url in the refusal of a base URL with no scheme or host`() {
        val refusal = AgentRuntimeBaseUrl.refusalOf("agent-runtime.kore.svc")

        assertThat(refusal?.message).isEqualTo(
            "The setting lanes.agent-runtime.base-url is not a URL with a scheme and a host, so Lanes makes no call.",
        )
        assertThat(refusal?.next).isEqualTo(
            "Set lanes.agent-runtime.base-url to a full https URL, such as https://agent-runtime.kore.svc, then send the call again.",
        )
    }

    @Test
    fun `names the setting lanes-agent-runtime-base-url in the refusal of http to a host that is not cluster-internal`() {
        val refusal = AgentRuntimeBaseUrl.refusalOf("http://agent-runtime.example.com")

        assertThat(refusal?.message).isEqualTo(
            "The setting lanes.agent-runtime.base-url uses http for host agent-runtime.example.com, " +
                "which is not localhost, 127.0.0.1, ::1, or a name that ends in .svc or .svc.cluster.local. " +
                "The bearer token goes along with each call, so Lanes makes no call.",
        )
        assertThat(refusal?.next).isEqualTo(
            "Set lanes.agent-runtime.base-url to an https URL. " +
                "Use http only for localhost, 127.0.0.1, ::1, or a name that ends in .svc or .svc.cluster.local. " +
                "Then send the call again.",
        )
    }

    @Test
    fun `names the setting lanes-agent-runtime-base-url in the refusal of a scheme other than https or http`() {
        val refusal = AgentRuntimeBaseUrl.refusalOf("ftp://agent-runtime.kore.svc")

        assertThat(refusal?.message).isEqualTo(
            "The setting lanes.agent-runtime.base-url uses the scheme ftp, and Lanes allows only https. " +
                "The bearer token goes along with each call, so Lanes makes no call.",
        )
        assertThat(refusal?.next).isEqualTo(
            "Set lanes.agent-runtime.base-url to an https URL, then send the call again.",
        )
    }
}
