package dev.kore.lanes.registration

import java.net.URI
import java.net.URISyntaxException

object RegistrationTarget {
    const val VARIABLE = "LANES_UNDERCURRENT_REGISTRATION_BASE_URL"
    const val KEY_SET_HOST_VARIABLE = "LANES_UNDERCURRENT_KEY_SET_HOST"
    const val KEY_SET_PORT_VARIABLE = "LANES_UNDERCURRENT_KEY_SET_PORT"

    fun baseAddressOf(environment: Map<String, String>): String? {
        val value = environment[VARIABLE]?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val uri =
            try {
                URI(value)
            } catch (failure: URISyntaxException) {
                throw IllegalArgumentException(notABaseAddress(value), failure)
            }
        require(uri.scheme in listOf("http", "https") && uri.host != null) { notABaseAddress(value) }
        return value
    }

    private fun notABaseAddress(value: String): String =
        "$VARIABLE is \"$value\", which is not a base address. " +
            "Set it to an address with http or https and a host, such as https://undercurrent.example."

    fun skipMessage(): String =
        "No $VARIABLE is set, so the Undercurrent registration contract did not run. " +
            "Set $VARIABLE to the base address of Undercurrent, such as https://undercurrent.example. " +
            "Then run from apps/lanes: ./gradlew --no-daemon :test " +
            "--tests 'dev.kore.lanes.registration.UndercurrentRegistrationContractTest' --info. " +
            "The flag --info shows the settings the test prints. " +
            "If Gradle reports the test task as up to date, add --rerun-tasks."

    fun keySetHostOf(environment: Map<String, String>): String =
        environment[KEY_SET_HOST_VARIABLE]?.trim()?.takeIf { it.isNotEmpty() } ?: "127.0.0.1"

    fun keySetPortOf(environment: Map<String, String>): Int {
        val value = environment[KEY_SET_PORT_VARIABLE]?.trim()?.takeIf { it.isNotEmpty() } ?: return 0
        val port = value.toIntOrNull()
        require(port != null && port in 0..65535) {
            "$KEY_SET_PORT_VARIABLE is \"$value\", which is not a port number. " +
                "Set it to a number from 1 to 65535, such as 8790, or unset it for a free port."
        }
        return port
    }
}
