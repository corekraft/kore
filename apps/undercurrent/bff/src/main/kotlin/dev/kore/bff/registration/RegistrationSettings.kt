package dev.kore.bff.registration

import java.net.URI
import java.net.http.HttpClient
import java.nio.file.Path
import org.slf4j.LoggerFactory

internal const val ISSUER_SETTING = "undercurrent.registration.issuer"
internal const val JWKS_SETTING = "undercurrent.registration.jwks"
internal const val SUBJECTS_SETTING = "undercurrent.registration.subjects"
internal const val CA_FILE_SETTING = "undercurrent.registration.ca.file"
internal const val TOKEN_FILE_SETTING = "undercurrent.registration.token.file"

data class RegistrationSettings(
    val issuer: String?,
    val keySetUrl: String?,
    val senders: RegistrationSenders,
    val caFile: String? = null,
    val tokenFile: String? = null,
) {
    companion object {
        fun from(lookup: (String) -> String?): RegistrationSettings =
            RegistrationSettings(
                issuer = lookup(ISSUER_SETTING),
                keySetUrl = lookup(JWKS_SETTING),
                senders = RegistrationSenders.parse(lookup(SUBJECTS_SETTING).orEmpty()),
                caFile = lookup(CA_FILE_SETTING),
                tokenFile = lookup(TOKEN_FILE_SETTING),
            )
    }
}

internal const val REGISTRATION_PATH = "/api/registration/subjects"

private val settingsLog = LoggerFactory.getLogger("dev.kore.bff.registration.Settings")

fun registrationCredentialFrom(settings: RegistrationSettings): RegistrationCredentialCheck {
    val issuer = settings.issuer?.takeIf { it.isNotBlank() }
    val address = settings.keySetUrl?.let { runCatching { URI.create(it) }.getOrNull() }
    val tokenFile = settings.tokenFile?.takeIf { it.isNotBlank() }
    val problem = registrationSettingsProblem(settings, issuer, address)
    val client = if (problem == null) keySetClientOrNull(settings.caFile) else null
    if (problem != null) {
        settingsLog.warn(problem)
    }
    if (issuer == null || address == null || client == null) {
        return RegistrationCredentialCheck(null)
    }
    val keys =
        CachedKeySet(
            keySetFetcher(
                address,
                bearer = bearerFrom(tokenFile?.let { Path.of(it) }),
                send = { sendKeySetRequest(client, it) },
            )
        )
    return RegistrationCredentialCheck(
        registrationJwtDecoder(keys, issuer, settings.senders.subjects),
        settings.senders,
    )
}

private fun registrationSettingsProblem(
    settings: RegistrationSettings,
    issuer: String?,
    address: URI?,
): String? {
    val tokenFile = settings.tokenFile?.takeIf { it.isNotBlank() }
    return when {
        issuer == null -> {
            "Set UNDERCURRENT_REGISTRATION_ISSUER to the cluster issuer. " +
                "Every request is refused until then."
        }

        settings.senders.malformed.isNotEmpty() -> {
            "UNDERCURRENT_REGISTRATION_SUBJECTS has entries with no subject or no product: " +
                "${settings.senders.malformed.joinToString(", ")}. Write each entry as " +
                "subject=product|product, as subject=* for every product, or as a subject " +
                "alone for the product of the same name. Every request is refused until then."
        }

        settings.senders.subjects.isEmpty() -> {
            "Set UNDERCURRENT_REGISTRATION_SUBJECTS to the allowed subjects. " +
                "Every request is refused until then."
        }

        address == null || !keySetAddressUsable(address) -> {
            "Set UNDERCURRENT_REGISTRATION_JWKS to an https address, or to an http address " +
                "on a loopback host. Every request is refused until then."
        }

        tokenFile != null && address.scheme != "https" -> {
            "Set UNDERCURRENT_REGISTRATION_JWKS to an https address while " +
                "UNDERCURRENT_REGISTRATION_TOKEN_FILE is set, so the token is never sent " +
                "in clear. Every request is refused until then."
        }

        else -> {
            null
        }
    }
}

private fun keySetClientOrNull(caFile: String?): HttpClient? {
    val trustFile = caFile?.takeIf { it.isNotBlank() }?.let { Path.of(it) }
    return try {
        keySetClient(trustFile)
    } catch (refused: IllegalStateException) {
        settingsLog.warn(refused.message)
        null
    }
}
