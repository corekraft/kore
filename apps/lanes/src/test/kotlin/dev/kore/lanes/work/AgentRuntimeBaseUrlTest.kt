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
    fun `refuses a base URL with a user part, a query or a fragment even when its scheme and host are allowed`() {
        val refused = listOf(
            "https://user@agent-runtime.example.com",
            "https://user:secret@agent-runtime.example.com",
            "https://agent-runtime.example.com?token=abc",
            "https://agent-runtime.example.com#fragment",
            "http://localhost:8080?token=abc",
        )

        refused.forEach { url ->
            assertThat(AgentRuntimeBaseUrl.refusalOf(url)?.code).`as`(url).isEqualTo("work-base-url-invalid")
        }
    }

    @Test
    fun `every refusal names the base URL property and says to restart the service`() {
        val refusals = listOf(
            "agent-runtime.kore.svc",
            "https://user@agent-runtime.example.com",
            "http://agent-runtime.example.com",
            "ftp://agent-runtime.kore.svc",
        ).map { url -> AgentRuntimeBaseUrl.refusalOf(url) }

        refusals.forEach { refusal ->
            assertThat(refusal?.next).isNotNull()
                .contains("lanes.agent-runtime.base-url")
                .contains("restart the service")
        }
    }

    @Test
    fun `names the refused part of a base URL without echoing its value`() {
        val userPart = AgentRuntimeBaseUrl.refusalOf("https://user:secret@agent-runtime.example.com")
        val query = AgentRuntimeBaseUrl.refusalOf("https://agent-runtime.example.com?token=abc")
        val fragment = AgentRuntimeBaseUrl.refusalOf("https://agent-runtime.example.com#section-xyz")

        assertThat(userPart?.message).contains("user part").doesNotContain("secret")
        assertThat(query?.message).contains("query").doesNotContain("abc")
        assertThat(fragment?.message).contains("fragment").doesNotContain("section-xyz")
    }
}
