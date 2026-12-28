package dev.kore.bff.registration

import java.net.URI
import org.slf4j.LoggerFactory

internal const val ISSUER_SETTING = "undercurrent.registration.issuer"
internal const val JWKS_SETTING = "undercurrent.registration.jwks"
internal const val SUBJECTS_SETTING = "undercurrent.registration.subjects"

data class RegistrationSettings(
    val issuer: String?,
    val keySetUrl: String?,
    val senders: RegistrationSenders,
) {
    companion object {
        fun from(lookup: (String) -> String?): RegistrationSettings =
            RegistrationSettings(
                issuer = lookup(ISSUER_SETTING),
                keySetUrl = lookup(JWKS_SETTING),
                senders = RegistrationSenders.parse(lookup(SUBJECTS_SETTING).orEmpty()),
            )
    }
}

internal const val REGISTRATION_PATH = "/api/registration/subjects"

private val settingsLog = LoggerFactory.getLogger("dev.kore.bff.registration.Settings")

fun registrationCredentialFrom(settings: RegistrationSettings): RegistrationCredentialCheck {
    val issuer = settings.issuer?.takeIf { it.isNotBlank() }
    val address = settings.keySetUrl?.let { runCatching { URI.create(it) }.getOrNull() }
    val problem =
        when {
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

            else -> {
                null
            }
        }
    if (problem != null || issuer == null || address == null) {
        settingsLog.warn(problem)
        return RegistrationCredentialCheck(null)
    }
    val keys = CachedKeySet(keySetFetcher(address))
    return RegistrationCredentialCheck(
        registrationJwtDecoder(keys, issuer, settings.senders.subjects),
        settings.senders,
    )
}
