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
    fun `listens on loopback when no key set host is given`() {
        RegistrationKeys().use { keys -> assertThat(keys.listensOn.isLoopbackAddress).isTrue() }
    }

    @Test
    fun `listens on the host that the run is given`() {
        RegistrationKeys(host = "127.0.0.2").use { keys -> assertThat(keys.listensOn.hostAddress).isEqualTo("127.0.0.2") }
    }

    @Test
    fun `names the host, the port and the cause when the host is not a local address`() {
        val port = java.net.ServerSocket(0).use { it.localPort }
        assertThatThrownBy { RegistrationKeys(host = "192.0.2.1", port = port) }
            .isInstanceOf(IllegalStateException::class.java)
            .hasCauseInstanceOf(java.net.BindException::class.java)
            .hasMessageContaining("192.0.2.1 port $port")
            .hasMessageContaining("The cause:")
            .hasMessageNotContaining("Set ")
    }

    @Test
    fun `names the host and the cause when the host does not resolve`() {
        assertThatThrownBy { RegistrationKeys(host = "no-such-host.invalid") }
            .isInstanceOf(IllegalStateException::class.java)
            .hasCauseInstanceOf(java.net.UnknownHostException::class.java)
            .hasMessageContaining("no-such-host.invalid")
            .hasMessageContaining("The cause:")
            .hasMessageNotContaining("Set ")
    }

    @Test
    fun `prints no token in the settings for the operator`() {
        RegistrationKeys().use { keys -> assertThat(keys.settingsForOperator()).doesNotContain("eyJ") }
    }
}
