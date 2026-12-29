package dev.kore.bff.flags

import java.nio.file.Path
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment

private const val FLAG_STATE_FILE_PROPERTY = "undercurrent.flags.state-file"

internal fun flagStatePath(environment: Environment): Path =
    Path.of(environment.getProperty(FLAG_STATE_FILE_PROPERTY, FlagStates.STATE_FILE))

@Configuration(proxyBeanMethods = false)
class FlagConfiguration {
    @Bean
    fun flagManifest(): FlagManifest {
        val text =
            javaClass.getResourceAsStream(MANIFEST)?.use { it.readBytes().decodeToString() }
                ?: error(
                    "flags.yaml is not on the classpath; the BFF build copies it from the repository root"
                )
        return FlagManifest.parse(text)
    }

    @Bean
    fun flagStates(environment: Environment): FlagStates =
        FlagStates.fromFile(flagStatePath(environment))

    private companion object {
        const val MANIFEST = "/flags.yaml"
    }
}
