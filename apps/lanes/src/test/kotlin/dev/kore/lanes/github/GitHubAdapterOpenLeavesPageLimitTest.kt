package dev.kore.lanes.github

import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class GitHubAdapterOpenLeavesPageLimitTest {
    private class RepeatingFullPageServer : AutoCloseable {
        private val received = mutableListOf<String>()
        private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val baseUrl: String = "http://127.0.0.1:${server.address.port}"

        val requests: List<String>
            get() = synchronized(received) { received.toList() }

        init {
            server.createContext("/") { exchange ->
                val target = exchange.requestURI.toString()
                synchronized(received) { received += target }
                val page =
                    (exchange.requestURI.rawQuery ?: "")
                        .split("&")
                        .firstOrNull { it.startsWith("page=") }
                        ?.substringAfter("page=")
                        ?.toIntOrNull()
                        ?: 1
                val (status, body) =
                    if (page <= 51) {
                        200 to fullPage()
                    } else {
                        500 to """{"message":"Server Error"}"""
                    }
                val bytes = body.toByteArray()
                exchange.responseHeaders.add("Content-Type", "application/json")
                exchange.sendResponseHeaders(status, bytes.size.toLong())
                exchange.responseBody.use { it.write(bytes) }
            }
            server.start()
        }

        private fun fullPage(): String =
            (1..100).joinToString(",", "[", "]") { number ->
                """{"number":$number,"state":"open","sub_issues_summary":{"total":1}}"""
            }

        override fun close() = server.stop(0)
    }

    @Test
    fun `refuses the open leaves read past 50 pages and returns no partial list`() {
        RepeatingFullPageServer().use { server ->
            val port =
                GitHubAdapter(
                    baseUrl = server.baseUrl,
                    repository = "corekraft/kore",
                    credential = FakeCredential.value,
                    flagSource = { flagName -> flagName == "lanes-claims" },
                )

            val result = port.openLeaves("alpha")

            assertThat(result).isInstanceOf(GitHubResult.Refused::class.java)
            val refusal = result as GitHubResult.Refused
            assertThat(refusal.code).isEqualTo("page-limit")
            assertThat(server.requests).hasSize(50)
        }
    }
}
