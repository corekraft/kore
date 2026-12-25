package dev.kore.lanes.registration

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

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
                .contains("  UNDERCURRENT_REGISTRATION_SUBJECTS=lanes")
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
    fun `names the host, the port, the cause and a next step when the host is not a local address`() {
        val port = java.net.ServerSocket(0).use { it.localPort }
        assertThatThrownBy { RegistrationKeys(host = "192.0.2.1", port = port) }
            .isInstanceOf(IllegalStateException::class.java)
            .hasCauseInstanceOf(java.net.BindException::class.java)
            .hasMessageContaining("192.0.2.1 port $port")
            .hasMessageContaining("The cause:")
            .hasMessageContaining("Pass a free port and a local host, or omit them for loopback and a free port.")
    }

    @Test
    fun `names the host, the cause and a next step when the host does not resolve`() {
        assertThatThrownBy { RegistrationKeys(host = "no-such-host.invalid") }
            .isInstanceOf(IllegalStateException::class.java)
            .hasCauseInstanceOf(java.net.UnknownHostException::class.java)
            .hasMessageContaining("no-such-host.invalid")
            .hasMessageContaining("The cause:")
            .hasMessageContaining("Pass a free port and a local host, or omit them for loopback and a free port.")
    }

    @Test
    fun `prints no token in the settings for the operator`() {
        RegistrationKeys().use { keys -> assertThat(keys.settingsForOperator()).doesNotContain("eyJ") }
    }
}
