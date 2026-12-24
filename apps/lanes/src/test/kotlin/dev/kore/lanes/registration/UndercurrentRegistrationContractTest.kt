package dev.kore.lanes.registration

import org.junit.jupiter.api.Test

class UndercurrentRegistrationContractTest {
    @Test
    fun `the Undercurrent registration API hands back every station count and request field of a lane subject as sent`() {
        val environment = System.getenv()
        val baseUrl = RegistrationTarget.requireBaseAddress(environment)
        RegistrationKeys(
            host = RegistrationTarget.keySetHostOf(environment),
            port = RegistrationTarget.keySetPortOf(environment),
        ).use { keys ->
            println(keys.settingsForOperator())
            RegistrationContract(baseUrl, keys).verify(RegistrationFixture.text())
        }
    }
}
