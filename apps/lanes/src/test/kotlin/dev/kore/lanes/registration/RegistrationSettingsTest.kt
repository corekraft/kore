package dev.kore.lanes.registration

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.opentest4j.TestAbortedException

class RegistrationSettingsTest {
    @Test
    fun `passes the fixture the contract posts through the lane subject schema check`() {
        assertThat(dev.kore.lanes.push.LaneSubjectSchemaCheck.problems(RegistrationFixture.text())).isEmpty()
    }

    @Test
    fun `prints the host and the given port in the settings for the operator`() {
        val port = java.net.ServerSocket(0).use { it.localPort }
        RegistrationKeys(host = "127.0.0.1", port = port).use { keys ->
            assertThat(keys.issuer).isEqualTo("http://127.0.0.1:$port")
            assertThat(keys.keySetAddress).isEqualTo("http://127.0.0.1:$port/.well-known/jwks.json")
            assertThat(keys.settingsForOperator()).contains(keys.keySetAddress)
        }
    }

    @Test
    fun `names the Undercurrent variables for the issuer, the key set and the subjects in the settings for the operator`() {
        RegistrationKeys().use { keys ->
            val lines = keys.settingsForOperator().lines()
            assertThat(lines)
                .contains("  UNDERCURRENT_REGISTRATION_ISSUER=${keys.issuer}")
                .contains("  UNDERCURRENT_REGISTRATION_JWKS=${keys.keySetAddress}")
                .contains("  UNDERCURRENT_REGISTRATION_SUBJECTS=lanes=pilot-product")
        }
    }

    @Test
    fun `defaults the key set host to loopback and the key set port to a free port`() {
        assertThat(RegistrationTarget.keySetHostOf(emptyMap())).isEqualTo("127.0.0.1")
        assertThat(RegistrationTarget.keySetPortOf(emptyMap())).isEqualTo(0)
    }

    @Test
    fun `reads the key set host from the environment`() {
        assertThat(
            RegistrationTarget.keySetHostOf(mapOf(RegistrationTarget.KEY_SET_HOST_VARIABLE to "lanes-contract.example")),
        ).isEqualTo("lanes-contract.example")
    }

    @Test
    fun `reads the key set port from the environment`() {
        assertThat(
            RegistrationTarget.keySetPortOf(mapOf(RegistrationTarget.KEY_SET_PORT_VARIABLE to "8790")),
        ).isEqualTo(8790)
    }

    @Test
    fun `refuses a key set port that is not a number, naming the variable and the value`() {
        assertThatThrownBy { RegistrationTarget.keySetPortOf(mapOf(RegistrationTarget.KEY_SET_PORT_VARIABLE to "eighty")) }
            .hasMessageContaining(RegistrationTarget.KEY_SET_PORT_VARIABLE)
            .hasMessageContaining("eighty")
    }

    @Test
    fun `treats a blank base address as no base address`() {
        assertThat(RegistrationTarget.baseAddressOf(mapOf(RegistrationTarget.VARIABLE to "  "))).isNull()
    }

    @Test
    fun `listens on loopback when no key set host is given`() {
        RegistrationKeys().use { keys -> assertThat(keys.listensOn.isLoopbackAddress).isTrue() }
    }

    @Test
    fun `listens on the key set host that the environment names`() {
        val host = RegistrationTarget.keySetHostOf(mapOf(RegistrationTarget.KEY_SET_HOST_VARIABLE to "127.0.0.2"))
        RegistrationKeys(host = host).use { keys -> assertThat(keys.listensOn.hostAddress).isEqualTo("127.0.0.2") }
    }

    @Test
    fun `names the host, the port, the cause, a next step and the key set variables when the host is not a local address`() {
        val port = java.net.ServerSocket(0).use { it.localPort }
        assertThatThrownBy { RegistrationKeys(host = "192.0.2.1", port = port) }
            .isInstanceOf(IllegalStateException::class.java)
            .hasCauseInstanceOf(java.net.BindException::class.java)
            .hasMessageContaining("192.0.2.1 port $port")
            .hasMessageContaining("The cause:")
            .hasMessageContaining("Pass a free port and a local host, or omit them for loopback and a free port.")
            .hasMessageContaining(RegistrationTarget.KEY_SET_HOST_VARIABLE)
            .hasMessageContaining(RegistrationTarget.KEY_SET_PORT_VARIABLE)
    }

    @Test
    fun `names the host, the cause, a next step and the key set host variable when the host does not resolve`() {
        assertThatThrownBy { RegistrationKeys(host = "no-such-host.invalid") }
            .isInstanceOf(IllegalStateException::class.java)
            .hasCauseInstanceOf(java.net.UnknownHostException::class.java)
            .hasMessageContaining("no-such-host.invalid")
            .hasMessageContaining("The cause:")
            .hasMessageContaining("Pass a free port and a local host, or omit them for loopback and a free port.")
            .hasMessageContaining(RegistrationTarget.KEY_SET_HOST_VARIABLE)
    }

    @Test
    fun `prints no token in the settings for the operator`() {
        RegistrationKeys().use { keys -> assertThat(keys.settingsForOperator()).doesNotContain("eyJ") }
    }

    @Test
    fun `refuses a prod host, a second nonprod host, and a name that only begins like the allowed one`() {
        assertThatThrownBy { baseAddress("https://undercurrent-prod.example", "undercurrent-prod.example") }
            .hasMessageContaining("holds prod")
        assertThatThrownBy { baseAddress("https://other-nonprod.example", "undercurrent-nonprod.example") }
            .hasMessageContaining(RegistrationTarget.NONPROD_HOST_VARIABLE)
        assertThatThrownBy { baseAddress("https://undercurrent-nonprod.example.org", "undercurrent-nonprod.example") }
            .hasMessageContaining(RegistrationTarget.NONPROD_HOST_VARIABLE)
    }

    @Test
    fun `reads no base address when the variable is unset`() {
        assertThat(baseAddress(value = null)).isNull()
    }

    @Test
    fun `allows a loopback base address with no nonprod host named`() {
        assertThat(baseAddress("http://127.0.0.1:8080")).isEqualTo("http://127.0.0.1:8080")
    }

    @Test
    fun `refuses a host that no variable names, with the advice and without a ready assignment of that host`() {
        assertThatThrownBy { baseAddress("https://undercurrent.platform.example") }
            .hasMessageContaining(RegistrationTarget.NONPROD_HOST_VARIABLE)
            .hasMessageContaining("undercurrent.platform.example")
            .hasMessageContaining("Use a loopback address or the nonprod host.")
            .hasMessageContaining("Name undercurrent.platform.example there only when a person confirms that it is a nonprod host.")
            .hasMessageNotContaining("${RegistrationTarget.NONPROD_HOST_VARIABLE}=undercurrent.platform.example")
    }

    @Test
    fun `refuses a base address with user info, without the value in the message`() {
        val password = "sec" + "ret"
        val url = "https://user:$password@127.0.0.1:8080"
        assertThatThrownBy { baseAddress(url) }
            .hasMessageContaining(RegistrationTarget.VARIABLE)
            .hasMessageContaining("user info")
            .hasMessageNotContaining(password)
            .hasMessageNotContaining(url)
    }

    @Test
    fun `allows the host that the nonprod host variable names exactly`() {
        assertThat(baseAddress("https://undercurrent-nonprod.example", "undercurrent-nonprod.example"))
            .isEqualTo("https://undercurrent-nonprod.example")
    }

    @Test
    fun `refuses another host than the one the nonprod host variable names`() {
        assertThatThrownBy { baseAddress("https://other.example", "undercurrent-nonprod.example") }
            .hasMessageContaining(RegistrationTarget.NONPROD_HOST_VARIABLE)
            .hasMessageContaining("undercurrent-nonprod.example")
            .hasMessageContaining("Use a loopback address or the nonprod host.")
            .hasMessageNotContaining("${RegistrationTarget.NONPROD_HOST_VARIABLE}=other.example")
    }

    @Test
    fun `refuses a host that holds prod, even when the nonprod host variable names it`() {
        assertThatThrownBy { baseAddress("https://undercurrent-prod.example", "undercurrent-prod.example") }
            .hasMessageContaining("holds prod")
            .hasMessageContaining(RegistrationTarget.VARIABLE)
    }

    @Test
    fun `refuses a nonprod mirror whose host still holds prod once nonprod is removed`() {
        assertThatThrownBy { baseAddress("https://nonprod-mirror.prod.example", "nonprod-mirror.prod.example") }
            .hasMessageContaining("holds prod")
            .hasMessageContaining(RegistrationTarget.VARIABLE)
    }

    @Test
    fun `refuses a value that is not a base address, naming the variable, the value and the fix`() {
        for (value in listOf("http://[bad", "ftp://127.0.0.1:8080", "http:///path")) {
            assertThatThrownBy { baseAddress(value) }
                .hasMessageContaining(RegistrationTarget.VARIABLE)
                .hasMessageContaining(value)
                .hasMessageContaining("with http or https and a host, such as http://127.0.0.1:8080")
        }
    }

    @Test
    fun `refuses a URL with wrong scheme and user info, without printing the password`() {
        val password = "secret" + "pass"
        val url = "ftp://user:$password@127.0.0.1"
        assertThatThrownBy { baseAddress(url) }
            .hasMessageContaining("user info")
            .hasMessageNotContaining(password)
    }

    @Test
    fun `refuses a URL with unknown host and user info, without printing the password`() {
        val password = "my" + "secret"
        val url = "https://user:$password@some_host"
        assertThatThrownBy { baseAddress(url) }
            .hasMessageContaining("user info")
            .hasMessageNotContaining(password)
    }

    @Test
    fun `refuses a URL that does not parse and has user info, without printing the password`() {
        val password = "pass" + "word"
        val url = "http://user:$password@[invalid"
        assertThatThrownBy { baseAddress(url) }
            .hasMessageContaining("user info")
            .hasMessageNotContaining(password)
    }

    @Test
    fun `skips the contract when no base address variable is set, naming the variable`() {
        assertThatThrownBy { RegistrationTarget.requireBaseAddress(emptyMap()) }
            .isInstanceOf(TestAbortedException::class.java)
            .hasMessageContaining(RegistrationTarget.VARIABLE)
    }

    private fun baseAddress(value: String?, nonprodHost: String? = null): String? =
        RegistrationTarget.baseAddressOf(
            listOfNotNull(
                value?.let { RegistrationTarget.VARIABLE to it },
                nonprodHost?.let { RegistrationTarget.NONPROD_HOST_VARIABLE to it },
            ).toMap(),
        )
}
