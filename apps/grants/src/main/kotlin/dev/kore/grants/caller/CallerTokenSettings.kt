package dev.kore.grants.caller

import org.springframework.boot.context.properties.ConfigurationProperties

const val CALLER_CHECK_PROPERTY = "grants.caller-check.enabled"
const val WORKER_IDENTITY_PROPERTY = "grants.worker-identity.enabled"
const val EXPIRY_PROPERTY = "grants.expiry.enabled"

val CALLER_CHECK_FLAGS: List<String> = listOf(WORKER_IDENTITY_PROPERTY, EXPIRY_PROPERTY)

fun readFlag(property: String, value: String?): Boolean =
    when {
        value == null -> false
        value.equals("true", ignoreCase = true) -> true
        value.equals("false", ignoreCase = true) -> false
        else -> throw IllegalArgumentException(
            "Grants refuses to start: $property must be `true` or `false`. " +
                "Set $property to `true` or to `false`, then start Grants again.",
        )
    }

@ConfigurationProperties(prefix = "grants.caller-tokens")
data class CallerTokenSettings(
    val issuer: String = "",
    val jwkSetUri: String = "",
    val personClients: Set<String> = emptySet(),
)

fun requireCallerCheckStart(enabled: Boolean, settings: CallerTokenSettings, flagsOn: List<String>) {
    if (!enabled) {
        require(flagsOn.isEmpty()) {
            val verb = if (flagsOn.size == 1) "is" else "are"
            "Grants refuses to start: ${flagsOn.joinToString(", ")} $verb true, but $CALLER_CHECK_PROPERTY is false. " +
                "Set $CALLER_CHECK_PROPERTY to true, with grants.caller-tokens.issuer and grants.caller-tokens.jwk-set-uri, " +
                "so that Grants checks the token of each caller."
        }
        return
    }
    require(settings.issuer.isNotBlank()) {
        "Grants refuses to start: $CALLER_CHECK_PROPERTY is true, but grants.caller-tokens.issuer is empty. " +
            "Set it to the issuer of the realm platform, so that Grants can check the tokens of its callers."
    }
    require(settings.jwkSetUri.isNotBlank()) {
        "Grants refuses to start: $CALLER_CHECK_PROPERTY is true, but grants.caller-tokens.jwk-set-uri is empty. " +
            "Set it to the key set of the realm platform, so that Grants can check the signature of each token."
    }
}
