package dev.kore.lanes.flags

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.time.Instant

fun mountedStateFile(path: Path): () -> String? = {
    try {
        Files.readString(path)
    } catch (failure: NoSuchFileException) {
        null
    }
}

@Configuration(proxyBeanMethods = false)
class FlagConfiguration {
    @Bean
    fun flagSource(
        @Value("\${lanes.flags.state-file:/etc/kore/flags/flags.json}") stateFile: String,
    ): FlagSource {
        val log = LoggerFactory.getLogger("dev.kore.lanes.flags")
        val states =
            MountedFlagStates(
                manifest = FlagManifest.bundled(),
                stateFile = stateFile,
                now = { Instant.now() },
                readStateFile = mountedStateFile(Path.of(stateFile)),
                log = { message -> log.warn(message) },
            )
        return { flagName -> states.isOn(flagName) }
    }
}
