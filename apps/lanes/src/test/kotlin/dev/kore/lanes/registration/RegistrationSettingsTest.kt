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
    fun `prints the advertised host and the given port in the settings for the operator`() {
        val port = java.net.ServerSocket(0).use { it.localPort }
        RegistrationKeys(advertisedHost = "lanes-contract.example", port = port).use { keys ->
            assertThat(keys.issuer).isEqualTo("http://lanes-contract.example:$port")
            assertThat(keys.keySetAddress).isEqualTo("http://lanes-contract.example:$port/.well-known/jwks.json")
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
    fun `tells the operator which variable to set and which test to run when no base address is given`() {
        assertThat(RegistrationTarget.skipMessage())
            .contains(RegistrationTarget.VARIABLE)
            .contains("UndercurrentRegistrationContractTest")
    }

    @Test
    fun `refuses a base address with no scheme, naming the variable, the value and the form to give`() {
        assertThatThrownBy { RegistrationTarget.baseAddressOf(mapOf(RegistrationTarget.VARIABLE to "undercurrent.example")) }
            .hasMessageContaining(RegistrationTarget.VARIABLE)
            .hasMessageContaining("undercurrent.example")
            .hasMessageContaining("https://")
    }
}
