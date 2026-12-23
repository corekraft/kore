package dev.kore.lanes.flags

import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant

@Configuration(proxyBeanMethods = false)
class FlagConfiguration {
    @Bean
    fun flagSource(
        @Value("\${lanes.flags.state-file:/etc/kore/flags/flags.json}") stateFile: String,
    ): FlagSource {
        val path = Path.of(stateFile)
        val states =
            MountedFlagStates(
                manifest = FlagManifest.bundled(),
                now = { Instant.now() },
                readStateFile = { if (Files.exists(path)) Files.readString(path) else null },
            )
        return { flagName -> states.isOn(flagName) }
    }
}
