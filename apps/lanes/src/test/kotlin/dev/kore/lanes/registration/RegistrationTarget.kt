package dev.kore.lanes.registration

import java.net.URI
import java.net.URISyntaxException
import org.junit.jupiter.api.Assumptions.assumeTrue

object RegistrationTarget {
    const val VARIABLE = "LANES_UNDERCURRENT_REGISTRATION_BASE_URL"
    const val KEY_SET_HOST_VARIABLE = "LANES_UNDERCURRENT_KEY_SET_HOST"
    const val KEY_SET_PORT_VARIABLE = "LANES_UNDERCURRENT_KEY_SET_PORT"
    const val NONPROD_HOST_VARIABLE = "LANES_UNDERCURRENT_NONPROD_HOST"
    private val LOOPBACK_HOSTS = setOf("localhost", "127.0.0.1", "[::1]")

    fun baseAddressOf(environment: Map<String, String>): String? {
        val value = environment[VARIABLE]?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        require(!value.contains("@")) { userInfoRefusal() }
        val uri =
            try {
                URI(value)
            } catch (failure: URISyntaxException) {
                throw IllegalArgumentException(notABaseAddress(value), failure)
            }
        val host = uri.host
        require(uri.scheme in listOf("http", "https") && host != null) { notABaseAddress(value) }
        require(uri.userInfo == null) { userInfoRefusal() }
        require(host in LOOPBACK_HOSTS || host == nonprodHostOf(environment)) { notAllowedHost(value, host, environment) }
        require(!holdsProd(host)) { notAllowedHost(value, host, environment) }
        return value
    }

    private fun nonprodHostOf(environment: Map<String, String>): String? =
        environment[NONPROD_HOST_VARIABLE]?.trim()?.takeIf { it.isNotEmpty() }

    private fun holdsProd(host: String): Boolean = host.lowercase().replace("nonprod", "").contains("prod")

    fun requireBaseAddress(environment: Map<String, String>): String {
        val baseUrl = baseAddressOf(environment)
        assumeTrue(baseUrl != null, skipMessage())
        return checkNotNull(baseUrl)
    }

    private fun notAllowedHost(value: String, host: String, environment: Map<String, String>): String {
        val named = nonprodHostOf(environment)
        val fix =
            if (holdsProd(host)) {
                "The host $host holds prod, so the contract refuses it. Set $VARIABLE to a loopback address, " +
                    "or to a host without prod that $NONPROD_HOST_VARIABLE names exactly."
            } else if (named == null) {
                "The host $host is not loopback, and $NONPROD_HOST_VARIABLE names no host. " +
                    "Use a loopback address or the nonprod host. " +
                    "Name $host there only when a person confirms that it is a nonprod host."
            } else {
                "The host $host is not loopback, and $NONPROD_HOST_VARIABLE names $named. " +
                    "Use a loopback address or the nonprod host. " +
                    "Name $host there only when a person confirms that it is a nonprod host."
            }
        return "$VARIABLE is \"$value\", which the contract refuses before it sends a request. $fix"
    }

    private fun userInfoRefusal(): String =
        "$VARIABLE has user info, which the contract refuses. " +
            "Give the address without the part before @, such as https://127.0.0.1:8080."

    private fun notABaseAddress(value: String): String =
        "$VARIABLE is \"$value\", which is not a base address. " +
            "Set it to an address with http or https and a host, such as http://127.0.0.1:8080. " +
            "For a host that is not loopback, also set $NONPROD_HOST_VARIABLE to that host exactly."

    fun skipMessage(): String =
        "No $VARIABLE is set, so the Undercurrent registration contract did not run. " +
            "Set $VARIABLE to the base address of Undercurrent, such as http://127.0.0.1:8080. " +
            "For a host that is not loopback, also set $NONPROD_HOST_VARIABLE to that host exactly. " +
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
