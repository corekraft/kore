package dev.kore.lanes.registration

import org.junit.jupiter.api.Test

class UndercurrentRegistrationContractTest {
    @Test
    fun `checks a lane subject against the Undercurrent registration API that the variable names`() {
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
