package dev.kore.lanes.mcp

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class HttpLanesApiTest {
    private val route = ApiRoute("GET", "/claims/7")

    @Test
    fun `sends the token in the Authorization header as a bearer token, unchanged`() {
        val request = HttpLanesApi("https://lanes.test").httpRequestFor(route, authorizationHeaders("tok-1"))

        assertThat(request.headers().firstValue("Authorization")).contains("Bearer tok-1")
    }

    @Test
    fun `sends no Authorization header when the call holds no token`() {
        val request = HttpLanesApi("https://lanes.test").httpRequestFor(route, authorizationHeaders(null))

        assertThat(request.headers().firstValue("Authorization")).isEmpty()
    }

    @Test
    fun `joins lanesApiBase and the route path into the request address`() {
        val request = HttpLanesApi("https://lanes.test/").httpRequestFor(route, emptyMap())

        assertThat(request.uri().toString()).isEqualTo("https://lanes.test/claims/7")
    }

    @Test
    fun `refuses a token with a line break, and the error does not name the token`() {
        assertThatThrownBy { HttpLanesApi("https://lanes.test").httpRequestFor(route, authorizationHeaders("tok-line\nbreak")) }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("Authorization")
            .hasMessageNotContaining("tok-line")
    }

    @Test
    fun `refuses a token with a non-ASCII character, and the error does not name the token`() {
        assertThatThrownBy { HttpLanesApi("https://lanes.test").httpRequestFor(route, authorizationHeaders("tok\u200Bsecret-7f3a")) }
            .isInstanceOf(LanesMcpException::class.java)
            .hasMessageContaining("Authorization")
            .hasMessageNotContaining("secret-7f3a")
    }

    @Test
    fun `refuses a call while lanesApiBase is blank, and names the setting`() {
        assertThatThrownBy { HttpLanesApi("").httpRequestFor(route, emptyMap()) }
            .isInstanceOf(IllegalStateException::class.java)
            .hasMessageContaining("lanesApiBase")
    }
}
