package dev.kore.lanes.registration

import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.Test

class UndercurrentRegistrationContractTest {
    @Test
    fun `checks a lane subject against the Undercurrent registration API that the variable names`() {
        val baseUrl = RegistrationTarget.baseAddressOf(System.getenv())
        assumeTrue(baseUrl != null, RegistrationTarget.skipMessage())
        val environment = System.getenv()
        RegistrationKeys(
            advertisedHost = RegistrationTarget.keySetHostOf(environment),
            port = RegistrationTarget.keySetPortOf(environment),
        ).use { keys ->
            println(keys.settingsForOperator())
            RegistrationContract(checkNotNull(baseUrl), keys).verify(RegistrationFixture.text())
        }
    }
}
