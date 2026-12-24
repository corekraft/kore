package dev.kore.lanes.registration

object RegistrationTarget {
    const val VARIABLE = "LANES_UNDERCURRENT_REGISTRATION_BASE_URL"
    const val KEY_SET_HOST_VARIABLE = "LANES_UNDERCURRENT_KEY_SET_HOST"
    const val KEY_SET_PORT_VARIABLE = "LANES_UNDERCURRENT_KEY_SET_PORT"

    fun baseAddressOf(environment: Map<String, String>): String? =
        environment[VARIABLE]?.trim()?.takeIf { it.isNotEmpty() }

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
