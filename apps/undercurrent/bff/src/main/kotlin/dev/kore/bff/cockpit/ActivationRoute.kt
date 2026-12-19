package dev.kore.bff.cockpit

import dev.kore.bff.flags.FlagManifest
import dev.kore.bff.flags.FlagStates
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

internal const val ACTIVATION_PATH = "/api/cockpit/activation"

private const val APP_PREFIX = "undercurrent."

data class ActivationAnswer(
    val flag: String,
    val stage: Int,
    val proofs: List<StageProof>,
)

@Configuration(proxyBeanMethods = false)
class ActivationConfiguration {
    @Bean
    fun serviceActivationSource(states: FlagStates): ServiceActivationSource =
        ServiceActivationSource(states)
}

@RestController
class ActivationRoute(
    private val source: ServiceActivationSource,
    private val states: FlagStates,
    private val manifest: FlagManifest,
) {
    @GetMapping(ACTIVATION_PATH)
    fun read(): List<ActivationAnswer> =
        if (ACTIVATION_SOURCE_FLAG in states.onNames()) {
            answerOf(manifest.names.map { it.removePrefix(APP_PREFIX) })
        } else {
            emptyList()
        }

    private fun answerOf(flags: List<String>): List<ActivationAnswer> {
        val proofs = source.proofs(flags)
        return source.stages(flags).map {
            ActivationAnswer(it.flag, it.stage, proofs[it.flag].orEmpty())
        }
    }
}
